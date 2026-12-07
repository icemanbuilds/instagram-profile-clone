/* Import routes: screenshots (grid detection + manual adjust), Instagram data
   export ZIP, and the experimental bookmarklet handoff. All in the browser. */
(function () {
  'use strict';
  const $ = s => document.querySelector(s);

  function toast(message) {
    const t = $('#toast');
    t.textContent = message;
    t.hidden = false;
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => { t.hidden = true; }, 3200);
  }
  function canvasBlob(canvas, quality = .88) {
    return new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
  }
  function crop(source, box, maxW = 1080) {
    const scale = Math.min(1, maxW / box.w);
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(box.w * scale));
    c.height = Math.max(1, Math.round(box.h * scale));
    c.getContext('2d').drawImage(source, box.x, box.y, box.w, box.h, 0, 0, c.width, c.height);
    return canvasBlob(c);
  }
  async function finish(doc, message) {
    await Store.save(doc);
    location.href = './?imported=' + encodeURIComponent(message);
  }
  function emptyDoc(sourceMode) {
    return {
      version: 2, sample: false, source: {url: '', mode: sourceMode, capturedAt: new Date().toISOString()},
      profile: {username: 'my.profile', name: '', bio: '', link: '', followers: '', following: '', avatar: null, header: null, wideHeader: null, showHeader: true, background: '#ffffff'},
      posts: [], highlights: []
    };
  }
  function post(slides, type, caption) {
    return {id: Store.uid('post_'), type: type || Store.DEFAULT_TYPE, caption: caption || '', label: (caption || '').split('\n')[0].slice(0, 80), slides, saved: false, tagged: false};
  }

  // =====================================================================
  // 1. Screenshots
  // =====================================================================
  const shots = [];   // {name, img, data, mode, grid, header, avatar, canvas, view}

  async function loadShot(file) {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.src = url;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    const g = c.getContext('2d', {willReadFrequently: true});
    g.drawImage(img, 0, 0);
    const data = g.getImageData(0, 0, c.width, c.height);
    const det = GridCut.detect(data);
    const W = c.width, H = c.height;
    const shot = {name: file.name, img, data, found: det.found, approximate: !!det.approximate};
    if (det.found) {
      shot.mode = 'grid';
      shot.grid = det.grid;
      shot.header = det.header;
      shot.avatar = det.avatar;
    } else {
      // No grid: offer the whole screenshot as one post, with a starting grid to drag into place.
      shot.mode = 'post';
      const tileW = Math.round(W / 3) - 2;
      shot.grid = {left: 0, top: Math.round(H * .45), tileW, tileH: Math.round(tileW * 4 / 3), gapX: 3, gapY: 3, rows: 2, cols: 3};
      shot.header = {top: 0, bottom: Math.round(H * .3)};
      shot.avatar = {x: Math.round(W * .04), y: Math.round(H * .12), size: Math.round(W * .22)};
    }
    return shot;
  }

  function fitGrid(shot) {
    const g = shot.grid, W = shot.data.width, H = shot.data.height;
    g.tileW = Math.max(20, Math.min(g.tileW, W));
    g.tileH = Math.max(20, g.tileH);
    g.left = Math.max(-g.tileW, Math.min(g.left, W - 20));
    g.top = Math.max(0, Math.min(g.top, H - 20));
    g.rows = Math.max(1, Math.min(g.rows, 20));
    // Rows that run off the bottom are not cut.
    while (g.rows > 1 && g.top + g.rows * g.tileH + (g.rows - 1) * g.gapY > H + 2) g.rows--;
    shot.header.bottom = Math.max(10, Math.min(shot.header.bottom, H));
    const a = shot.avatar;
    a.size = Math.max(16, Math.min(a.size, W));
    a.x = Math.max(0, Math.min(a.x, W - a.size));
    a.y = Math.max(0, Math.min(a.y, H - a.size));
  }

  function draw(shot) {
    const {canvas, img} = shot;
    const W = img.naturalWidth, H = img.naturalHeight;
    const g = canvas.getContext('2d');
    g.drawImage(img, 0, 0, W, H, 0, 0, canvas.width, canvas.height);
    const k = canvas.width / W;
    const first = shot === shots[0];
    g.save();
    g.scale(k, k);
    const lw = 2 / k;
    if (shot.mode === 'grid') {
      if (first) {
        g.fillStyle = 'rgba(59, 107, 224, .14)';
        g.fillRect(0, 0, W, shot.header.bottom);
        g.strokeStyle = '#3b6be0'; g.lineWidth = lw * 2;
        g.beginPath(); g.moveTo(0, shot.header.bottom); g.lineTo(W, shot.header.bottom); g.stroke();
        const a = shot.avatar;
        g.strokeStyle = '#f59e3b'; g.lineWidth = lw * 2;
        g.beginPath(); g.arc(a.x + a.size / 2, a.y + a.size / 2, a.size / 2, 0, Math.PI * 2); g.stroke();
      }
      const cells = GridCut.cells(shot.grid);
      g.lineWidth = lw;
      for (const c of cells) {
        g.strokeStyle = 'rgba(255,255,255,.95)'; g.strokeRect(c.x + lw, c.y + lw, c.w - 2 * lw, c.h - 2 * lw);
        g.strokeStyle = 'rgba(25,33,61,.9)'; g.strokeRect(c.x, c.y, c.w, c.h);
      }
      const last = cells[cells.length - 1];
      const hx = last.x + last.w, hy = last.y + last.h, r = 12 / k;
      g.fillStyle = '#19213d'; g.beginPath(); g.arc(hx, hy, r, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#fff'; g.lineWidth = lw; g.stroke();
    } else if (shot.mode === 'post') {
      g.strokeStyle = '#19213d'; g.lineWidth = lw * 3; g.strokeRect(0, 0, W, H);
    } else {
      g.fillStyle = 'rgba(255,255,255,.7)'; g.fillRect(0, 0, W, H);
    }
    g.restore();
    const n = shot.mode === 'grid' ? shot.grid.rows * 3 : shot.mode === 'post' ? 1 : 0;
    shot.view.querySelector('.shot-count').textContent = n === 1 ? '1 post' : n + ' posts';
    updateCount();
  }

  // What an import would produce: whole-screenshot posts plus grid tiles, minus
  // tiles already seen in an earlier screenshot (overlapping scroll positions).
  function plan() {
    const items = [], seen = [];
    let skipped = 0;
    for (const shot of shots) {
      if (shot.mode === 'post') items.push({shot, box: {x: 0, y: 0, w: shot.img.naturalWidth, h: shot.img.naturalHeight}, whole: true});
      if (shot.mode !== 'grid') continue;
      for (const cell of GridCut.cells(shot.grid)) {
        const box = {x: Math.max(0, cell.x), y: Math.max(0, cell.y), w: Math.min(cell.w, shot.img.naturalWidth - Math.max(0, cell.x)), h: Math.min(cell.h, shot.img.naturalHeight - cell.y)};
        if (box.w < 10 || box.h < 10) continue;
        const t = GridCut.thumb(shot.data, box);
        if (seen.some(h => GridCut.thumbDistance(h, t) < 8)) { skipped++; continue; }
        seen.push(t);
        items.push({shot, box});
      }
    }
    return {items, skipped};
  }

  function updateCount() {
    const {items, skipped} = plan();
    $('#shotCount').textContent = items.length;
    $('#shotImport').disabled = items.length === 0;
    $('#shotImport').title = skipped ? skipped + ' repeated tiles will be skipped' : '';
  }

  function attachDrag(shot) {
    const canvas = shot.canvas;
    let drag = null;
    const toImage = e => {
      const r = canvas.getBoundingClientRect();
      const k = shot.img.naturalWidth / r.width;
      return {x: (e.clientX - r.left) * k, y: (e.clientY - r.top) * k, k};
    };
    canvas.addEventListener('pointerdown', e => {
      if (shot.mode !== 'grid') return;
      const p = toImage(e);
      const g = shot.grid, a = shot.avatar;
      const cells = GridCut.cells(g), last = cells[cells.length - 1];
      const hx = last.x + last.w, hy = last.y + last.h;
      const first = shot === shots[0];
      const grab = 22 * p.k;
      if (Math.hypot(p.x - hx, p.y - hy) < grab) drag = {kind: 'resize', start: p, w: g.tileW, h: g.tileH};
      else if (first && Math.hypot(p.x - (a.x + a.size / 2), p.y - (a.y + a.size / 2)) < a.size / 2) drag = {kind: 'avatar', start: p, x: a.x, y: a.y};
      else if (first && Math.abs(p.y - shot.header.bottom) < grab && p.y < g.top) drag = {kind: 'header', start: p, b: shot.header.bottom};
      else if (p.x >= g.left && p.x <= hx && p.y >= g.top && p.y <= hy) drag = {kind: 'move', start: p, left: g.left, top: g.top};
      if (drag) { canvas.setPointerCapture(e.pointerId); e.preventDefault(); }
    });
    canvas.addEventListener('pointermove', e => {
      if (!drag) return;
      const p = toImage(e), dx = p.x - drag.start.x, dy = p.y - drag.start.y;
      const g = shot.grid;
      if (drag.kind === 'move') { g.left = Math.round(drag.left + dx); g.top = Math.round(drag.top + dy); }
      if (drag.kind === 'resize') {
        const ratio = drag.h / drag.w;
        g.tileW = Math.round(drag.w + dx / 3);
        g.tileH = Math.round(g.tileW * ratio + (dy - dx / 3 * ratio) / Math.max(1, g.rows));
      }
      if (drag.kind === 'avatar') { shot.avatar.x = Math.round(drag.x + dx); shot.avatar.y = Math.round(drag.y + dy); }
      if (drag.kind === 'header') shot.header.bottom = Math.round(drag.b + dy);
      fitGrid(shot);
      draw(shot);
    });
    const end = () => { drag = null; };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
  }

  function editorFor(shot, index) {
    const box = document.createElement('figure');
    box.className = 'shot';
    box.innerHTML = `
      <div class="shot-canvas"><canvas></canvas></div>
      <figcaption>
        <div class="shot-head"><b class="shot-name"></b><span class="shot-count"></span></div>
        <p class="shot-note"></p>
        <label class="field"><span class="label">Use this screenshot as</span>
          <select class="shot-mode"><option value="grid">Profile grid</option><option value="post">One post</option><option value="skip">Skip it</option></select></label>
        <div class="nudges" role="group" aria-label="Adjust the grid">
          <span>Grid</span>
          <button type="button" data-n="up" aria-label="Move grid up">${Icons.svg('up')}</button>
          <button type="button" data-n="down" aria-label="Move grid down"><span style="display:inline-block;transform:rotate(180deg)">${Icons.svg('up')}</span></button>
          <button type="button" data-n="left" aria-label="Move grid left">${Icons.svg('left')}</button>
          <button type="button" data-n="right" aria-label="Move grid right">${Icons.svg('right')}</button>
          <button type="button" data-n="smaller" aria-label="Smaller tiles">−</button>
          <button type="button" data-n="larger" aria-label="Larger tiles">+</button>
        </div>
        <div class="nudges" role="group" aria-label="Rows and header">
          <span>Rows</span>
          <button type="button" data-n="rows-" aria-label="One row fewer">−</button>
          <button type="button" data-n="rows+" aria-label="One row more">+</button>
          <span class="first-only">Header</span>
          <button type="button" class="first-only" data-n="head-" aria-label="Shorter header">−</button>
          <button type="button" class="first-only" data-n="head+" aria-label="Taller header">+</button>
        </div>
      </figcaption>`;
    shot.view = box;
    shot.canvas = box.querySelector('canvas');
    const W = shot.img.naturalWidth, H = shot.img.naturalHeight;
    const displayW = Math.min(W, 520);
    shot.canvas.width = displayW;
    shot.canvas.height = Math.round(H * displayW / W);
    shot.canvas.setAttribute('aria-label', 'Screenshot ' + (index + 1) + ' with the detected grid drawn on top');
    box.querySelector('.shot-name').textContent = 'Screenshot ' + (index + 1);
    box.querySelector('.shot-note').textContent = !shot.found
      ? 'No grid found automatically. It will be imported as one post, or switch to "Profile grid" and drag the grid into place.'
      : shot.approximate ? 'Grid found, but the gaps between tiles were unclear. Check the boxes and adjust if needed.'
        : index === 0 ? 'Grid found. The blue area becomes the header; the orange circle is the profile photo.' : 'Grid found. Tiles already imported from an earlier screenshot are skipped.';
    const select = box.querySelector('.shot-mode');
    select.value = shot.mode;
    select.addEventListener('change', () => { shot.mode = select.value; draw(shot); });
    for (const el of box.querySelectorAll('.first-only')) el.hidden = index !== 0;
    box.querySelector('.nudges').parentElement.addEventListener('click', e => {
      const b = e.target.closest('[data-n]');
      if (!b) return;
      const step = Math.max(1, Math.round(W / 390));
      const g = shot.grid;
      const n = b.dataset.n;
      if (shot.mode !== 'grid') { shot.mode = 'grid'; select.value = 'grid'; }
      if (n === 'up') g.top -= step; if (n === 'down') g.top += step;
      if (n === 'left') g.left -= step; if (n === 'right') g.left += step;
      if (n === 'smaller' || n === 'larger') { const d = n === 'larger' ? step : -step; const ratio = g.tileH / g.tileW; g.tileW += d; g.tileH = Math.round(g.tileW * ratio); }
      if (n === 'rows-') g.rows--; if (n === 'rows+') g.rows++;
      if (n === 'head-') shot.header.bottom -= step * 4; if (n === 'head+') shot.header.bottom += step * 4;
      fitGrid(shot);
      draw(shot);
    });
    attachDrag(shot);
    draw(shot);
    return box;
  }

  async function pickShots(files) {
    const list = [...files].filter(f => /^image\//.test(f.type));
    if (!list.length) return;
    $('#shotStatus').textContent = 'Looking for the grid in ' + list.length + (list.length === 1 ? ' screenshot…' : ' screenshots…');
    for (const file of list) {
      try { shots.push(await loadShot(file)); } catch { toast(file.name + ' could not be read as an image.'); }
    }
    renderShots();
    const found = shots.filter(s => s.found).length;
    $('#shotStatus').textContent = found === shots.length ? 'Grid found in ' + (found === 1 ? 'the screenshot' : 'all ' + found + ' screenshots') + '. Check the boxes, then import.'
      : 'Grid found in ' + found + ' of ' + shots.length + ' screenshots. Adjust or change the others below.';
  }
  function renderShots() {
    const box = $('#shotEditors');
    box.innerHTML = '';
    shots.forEach((s, i) => box.append(editorFor(s, i)));
    $('#shotActions').hidden = !shots.length;
    updateCount();
  }

  async function importShots() {
    const doc = emptyDoc('screenshots');
    $('#shotImport').disabled = true;
    $('#shotStatus').textContent = 'Cutting posts…';
    const first = shots[0];
    if (first && first.mode === 'grid') {
      const W = first.img.naturalWidth;
      doc.profile.header = await Store.putImage(await crop(first.img, {x: 0, y: first.header.top, w: W, h: first.header.bottom - first.header.top}));
      const a = first.avatar;
      doc.profile.avatar = await Store.putImage(await crop(first.img, {x: a.x, y: a.y, w: a.size, h: a.size}, 480));
    }
    const {items, skipped} = plan();
    for (const item of items) doc.posts.push(post([await Store.putImage(await crop(item.shot.img, item.box, item.whole ? 1440 : 1080))]));
    const name = $('#shotUsername').value.trim().replace(/^@/, '');
    if (name) doc.profile.username = name;
    await finish(doc, doc.posts.length + ' posts from ' + shots.length + (shots.length === 1 ? ' screenshot' : ' screenshots') + (skipped ? ' (' + skipped + ' repeated tiles skipped)' : ''));
  }

  // =====================================================================
  // 2. Data export ZIP
  // =====================================================================
  // A still frame for a video post; falls back to a drawn poster if the browser cannot decode it.
  async function posterFor(blob) {
    const url = URL.createObjectURL(blob);
    try {
      const v = document.createElement('video');
      v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = url;
      await new Promise((resolve, reject) => {
        v.onloadeddata = resolve; v.onerror = () => reject(Error('video')); setTimeout(() => reject(Error('timeout')), 6000);
      });
      v.currentTime = Math.min(.5, (v.duration || 1) / 3);
      await new Promise(resolve => { v.onseeked = resolve; setTimeout(resolve, 2000); });
      const c = document.createElement('canvas');
      c.width = v.videoWidth; c.height = v.videoHeight;
      if (!c.width) throw Error('no frame');
      c.getContext('2d').drawImage(v, 0, 0);
      return await canvasBlob(c);
    } catch {
      const c = document.createElement('canvas');
      c.width = 720; c.height = 1280;
      const g = c.getContext('2d');
      const grad = g.createLinearGradient(0, 0, 0, 1280);
      grad.addColorStop(0, '#b7e3fb'); grad.addColorStop(1, '#19213d');
      g.fillStyle = grad; g.fillRect(0, 0, 720, 1280);
      g.fillStyle = 'rgba(255,255,255,.9)';
      g.beginPath(); g.moveTo(300, 540); g.lineTo(300, 740); g.lineTo(460, 640); g.closePath(); g.fill();
      return canvasBlob(c);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  async function importExport(file) {
    const status = $('#exportStatus');
    const notes = $('#exportNotes');
    notes.innerHTML = '';
    status.textContent = 'Opening ' + file.name + '…';
    let data;
    try {
      data = await IgExport.readExport(file);
    } catch (e) {
      status.textContent = e.message + ' Pick the file Instagram sent you as it is, not a folder or one file from inside it.';
      return;
    }
    if (!data.posts.length) {
      status.textContent = 'No posts were found in this file. If Instagram sent several parts, pick the part that holds your photos.';
      for (const n of data.notes) notes.insertAdjacentHTML('beforeend', '<li></li>'), notes.lastChild.textContent = n;
      return;
    }
    const doc = emptyDoc('instagram-export');
    const p = data.profile;
    Object.assign(doc.profile, {username: p.username || 'my.profile', name: p.name, bio: p.bio, link: p.link, followers: data.followers, following: data.following, showHeader: false});
    if (data.avatarEntry) {
      try { doc.profile.avatar = await Store.putImage(await Store.prepareUpload(await data.zip.read(data.avatarEntry, 'image/jpeg'), 640)); } catch { data.notes.push('The profile photo could not be read.'); }
    }
    let n = 0;
    for (const item of data.posts) {
      n++;
      if (n % 3 === 1) status.textContent = 'Reading post ' + n + ' of ' + data.posts.length + '…';
      const slides = [];
      for (const m of item.media) {
        try {
          const blob = await data.zip.read(m.entry, m.type);
          if (m.video) slides.push(await Store.putImage(await posterFor(blob)));
          else if (m.type === 'image/heic') {
            data.notes.push(m.uri + ' is a HEIC photo, which some browsers cannot show.');
            slides.push(await Store.putImage(blob));
          } else slides.push(await Store.putImage(await Store.prepareUpload(blob)));
        } catch { data.notes.push(m.uri + ' could not be read.'); }
      }
      if (slides.length) doc.posts.push(post(slides, item.type, item.caption));
    }
    const kinds = doc.posts.reduce((acc, x) => (acc[x.type] = (acc[x.type] || 0) + 1, acc), {});
    const summary = doc.posts.length + ' posts from your Instagram export (' + Object.entries(kinds).map(([k, v]) => v + ' ' + k + (v > 1 ? 's' : '')).join(', ') + ')';
    if (data.notes.length) sessionStorage.setItem('clearday.importNotes', JSON.stringify(data.notes.slice(0, 8)));
    await finish(doc, summary);
  }

  // =====================================================================
  // 3. Bookmarklet
  // =====================================================================
  // Runs on instagram.com, in the user's own logged-in tab. Reads what is on screen.
  function bookmarklet(TARGET) {
    var origin = new URL(TARGET).origin;
    if (!/(^|\.)instagram\.com$/.test(location.hostname)) { alert('Open your Instagram profile page first, then run Send to Clearday.'); return; }
    var win = window.open(TARGET + 'import.html#from-bookmarklet', 'clearday-import');
    if (!win) { alert('Your browser blocked the Clearday tab. Allow pop-ups for instagram.com and run the bookmark again.'); return; }
    var note = document.createElement('div');
    note.style.cssText = 'position:fixed;z-index:2147483647;left:50%;top:16px;transform:translateX(-50%);background:#19213d;color:#fff;font:14px/1.4 system-ui,sans-serif;padding:10px 16px;border-radius:8px';
    note.textContent = 'Clearday: reading your profile…';
    document.body.appendChild(note);
    var all = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
    var meta = function (p) { var m = document.querySelector('meta[property="' + p + '"]'); return m ? m.content : ''; };
    var user = location.pathname.split('/').filter(Boolean)[0] || '';
    var header = document.querySelector('main header') || document.querySelector('header');
    var avatar = header && (header.querySelector('img[alt*="profile picture" i]') || header.querySelector('img'));
    var desc = meta('og:description');
    var nums = desc.match(/([\d.,]+[KkMm]?)\s+Followers,\s+([\d.,]+[KkMm]?)\s+Following/i) || [];
    var fullName = (desc.match(/from (.+?) \(@/) || [])[1] || '';
    var skip = /^(edit profile|view archive|follow|following|message|share profile|ad tools|more|options|posts|reels|saved|tagged|followers|following)$/i;
    var lines = header ? header.innerText.split('\n').map(function (l) { return l.trim(); }).filter(Boolean) : [];
    var bio = lines.filter(function (l) { return l !== user && l !== fullName && !skip.test(l) && !/^[\d.,]+[KkMm]?\s+(posts|followers|following)$/i.test(l) && !/^[\d.,]+[KkMm]?$/.test(l); }).join('\n');
    var seen = {};
    var posts = all('a[href*="/p/"],a[href*="/reel/"]').filter(function (a) {
      var key = a.getAttribute('href'); if (seen[key] || !a.querySelector('img')) return false; seen[key] = 1; return true;
    }).slice(0, 60).map(function (a) {
      var img = a.querySelector('img');
      var label = function (re) { return all('svg[aria-label]', a).some(function (s) { return re.test(s.getAttribute('aria-label')); }); };
      var type = /\/reel\//.test(a.getAttribute('href')) ? 'reel' : label(/carousel/i) ? 'carousel' : label(/clip|reel|video/i) ? 'video' : 'photo';
      return {src: img.currentSrc || img.src, alt: img.alt || '', type: type, href: a.href};
    });
    function asData(src) {
      return fetch(src, {mode: 'cors', credentials: 'omit'}).then(function (r) { if (!r.ok) throw 0; return r.blob(); }).then(function (b) {
        return new Promise(function (res) { var f = new FileReader(); f.onload = function () { res(f.result); }; f.readAsDataURL(b); });
      }).catch(function () { return ''; });
    }
    var jobs = posts.map(function (p) { return asData(p.src).then(function (d) { p.data = d; }); });
    var avatarData = '';
    if (avatar) jobs.push(asData(avatar.currentSrc || avatar.src).then(function (d) { avatarData = d; }));
    Promise.all(jobs).then(function () {
      var payload = {type: 'clearday-profile', version: 1, username: user, name: fullName, bio: bio,
        followers: nums[1] || '', following: nums[2] || '', avatar: avatarData, avatarSrc: avatar ? (avatar.currentSrc || avatar.src) : '', posts: posts, page: location.href};
      var copied = posts.filter(function (p) { return p.data; }).length;
      note.textContent = 'Clearday: sending ' + posts.length + ' posts (' + copied + ' copied, ' + (posts.length - copied) + ' as links)…';
      var tries = 0;
      var done = false;
      window.addEventListener('message', function (e) { if (e.origin === origin && e.data && e.data.type === 'clearday-received') { done = true; note.textContent = 'Clearday: sent. Switch to the Clearday tab.'; setTimeout(function () { note.remove(); }, 4000); } });
      (function send() {
        if (done) return;
        if (++tries > 60 || win.closed) { note.textContent = 'Clearday: could not reach the Clearday tab. It may have been closed, or this browser blocks the handoff.'; return; }
        try { win.postMessage(payload, origin); } catch (err) { /* tab still loading */ }
        setTimeout(send, 500);
      })();
    });
  }

  function bookmarkletUrl() {
    const target = new URL('./', location.href).href;
    return 'javascript:(' + bookmarklet.toString() + ')(' + JSON.stringify(target) + ');void 0';
  }

  const IG_ORIGIN = /^https:\/\/([a-z0-9-]+\.)?instagram\.com$/;
  const IMAGE_HOST = /(^|\.)(cdninstagram\.com|fbcdn\.net)$/;
  const cleanText = (v, max) => String(v || '').replace(/[\u0000-\u0008\u000b-\u001f]/g, '').slice(0, max);

  async function storeRemoteOrData(data, src) {
    if (typeof data === 'string' && /^data:image\/(jpeg|png|webp|gif|avif);base64,/.test(data) && data.length < 8e6) {
      return Store.putImage(await (await fetch(data)).blob());
    }
    try {
      const u = new URL(src);
      if (u.protocol === 'https:' && IMAGE_HOST.test(u.hostname)) return 'remote:' + u.href;
    } catch { /* invalid */ }
    return null;
  }

  async function receiveBookmarklet(payload) {
    const status = $('#bmStatus');
    status.textContent = 'Received ' + payload.posts.length + ' posts from Instagram. Saving…';
    const doc = emptyDoc('bookmarklet');
    Object.assign(doc.profile, {
      username: cleanText(payload.username, 60).replace(/[^\w.]/g, '') || 'my.profile', name: cleanText(payload.name, 80), bio: cleanText(payload.bio, 400),
      followers: /^[\d.,]+[KkMm]?$/.test(payload.followers) ? payload.followers : '', following: /^[\d.,]+[KkMm]?$/.test(payload.following) ? payload.following : '',
      link: '', showHeader: false
    });
    doc.profile.avatar = await storeRemoteOrData(payload.avatar, payload.avatarSrc);
    let remote = 0;
    for (const p of payload.posts.slice(0, 60)) {
      const id = await storeRemoteOrData(p.data, p.src);
      if (!id) continue;
      if (id.startsWith('remote:')) remote++;
      doc.posts.push(post([id], ['reel', 'video', 'carousel', 'photo'].includes(p.type) ? p.type : Store.DEFAULT_TYPE, cleanText(p.alt, 600)));
    }
    if (!doc.posts.length) { status.textContent = 'No pictures arrived. Scroll your Instagram grid so the posts load, then press the button again.'; return; }
    if (remote) sessionStorage.setItem('clearday.importNotes', JSON.stringify([remote + ' pictures could not be copied from Instagram and are kept as links. Those links stop working after a few days; replace these posts in Settings before then.']));
    await finish(doc, doc.posts.length + ' posts from your Instagram tab' + (remote ? ' (' + remote + ' as links)' : ''));
  }

  function listenForBookmarklet() {
    let handled = false;
    addEventListener('message', e => {
      if (!IG_ORIGIN.test(e.origin) || !e.data || e.data.type !== 'clearday-profile' || !Array.isArray(e.data.posts)) return;
      try { e.source.postMessage({type: 'clearday-received'}, e.origin); } catch { /* opener gone */ }
      if (handled) return;
      handled = true;
      receiveBookmarklet(e.data).catch(err => { $('#bmStatus').textContent = 'The import stopped: ' + err.message; handled = false; });
    });
    $('#bmStatus').textContent = 'Waiting for your Instagram tab…';
    document.getElementById('bookmarklet').scrollIntoView();
  }

  // =====================================================================
  function init() {
    $('#shotFiles').addEventListener('change', e => { pickShots(e.target.files); e.target.value = ''; });
    $('#shotImport').addEventListener('click', () => importShots().catch(err => { $('#shotStatus').textContent = 'The import stopped: ' + err.message; $('#shotImport').disabled = false; }));
    $('#shotClear').addEventListener('click', () => { shots.length = 0; renderShots(); $('#shotStatus').textContent = ''; });
    $('#exportFile').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (f) importExport(f); });

    const link = $('#bmLink');
    link.href = bookmarkletUrl();
    link.addEventListener('click', e => { e.preventDefault(); toast('Drag this button to your bookmarks bar, or use Copy on a phone. It runs on your Instagram profile tab.'); });
    $('#bmCopy').addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(bookmarkletUrl()); toast('Button code copied. Paste it as the address of a new bookmark.'); }
      catch { prompt('Copy this code and paste it as the address of a new bookmark:', bookmarkletUrl()); }
    });
    // Open the route named in the address (#screenshots, #export, #bookmarklet).
    const openRoute = () => {
      const id = location.hash === '#from-bookmarklet' ? 'bookmarklet' : location.hash.slice(1);
      const el = id && document.getElementById(id);
      if (el && el.tagName === 'DETAILS') { el.open = true; el.scrollIntoView(); }
    };
    openRoute();
    addEventListener('hashchange', openRoute);
    if (location.hash === '#from-bookmarklet') listenForBookmarklet();
    addEventListener('scroll', () => $('.bar').classList.toggle('scrolled', scrollY > 4), {passive: true});
  }
  init();
  window.CleardayImport = {bookmarkletUrl, bookmarklet};
})();
