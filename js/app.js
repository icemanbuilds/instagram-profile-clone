/* Clearday's one screen: add photos, see them as a profile grid, arrange them.
   Everything is stored in this browser (Store); the only network call is
   "make a grid from a web page" (Api.capture). */
(function () {
  'use strict';
  const $ = s => document.querySelector(s);
  const $$ = s => [...document.querySelectorAll(s)];
  const EXAMPLE_FLAG = 'clearday.example';
  const WALLED = /(^|\.)(instagram\.com|facebook\.com|threads\.net|x\.com|twitter\.com|linkedin\.com|tiktok\.com)$/i;
  const NAMES = {instagram: 'Instagram', facebook: 'Facebook', threads: 'Threads', x: 'X', twitter: 'X', linkedin: 'LinkedIn', tiktok: 'TikTok'};

  let doc = null;
  let busy = false;
  const undoStack = [];

  // ---------- small helpers ----------
  function flag(name, value) {
    try { if (value === undefined) return sessionStorage.getItem(name) === '1'; if (value) sessionStorage.setItem(name, '1'); else sessionStorage.removeItem(name); } catch { /* storage blocked */ }
    return false;
  }
  function compact(value) {
    const raw = String(value == null ? '' : value).trim();
    if (!raw) return '';
    if (/[kKmM]$/.test(raw)) return raw.toUpperCase();
    const n = Number(raw.replace(/[, ]/g, ''));
    if (!Number.isFinite(n)) return raw;
    if (n >= 1e6) return (n / 1e6).toFixed(n >= 1e7 ? 0 : 1).replace(/\.0$/, '') + 'M';
    if (n >= 1e4) return (n / 1e3).toFixed(n >= 1e5 ? 0 : 1).replace(/\.0$/, '') + 'K';
    return n.toLocaleString('en-US');
  }
  const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  function announce(text) { const a = $('#announce'); a.textContent = ''; setTimeout(() => { a.textContent = text; }, 30); }

  let toastTimer = 0;
  function toast(text, undoable) {
    $('#toastText').textContent = text;
    $('#toastUndo').hidden = !undoable;
    $('#toast').hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { $('#toast').hidden = true; }, undoable ? 6000 : 3500);
  }
  function lineMsg(where, text, link) {
    const el = $(where);
    el.textContent = text;
    if (link) {
      el.append(' ');
      const a = document.createElement('a');
      a.href = link.href; a.textContent = link.text;
      el.append(a);
    }
    el.hidden = !text;
  }

  function blankDoc() {
    return {version: 2, sample: false, source: {url: '', mode: 'photos', capturedAt: ''},
      profile: {username: '', name: '', bio: '', link: '', followers: '', following: '', avatar: null, header: null, wideHeader: null, showHeader: false, background: '#ffffff'},
      posts: [], highlights: []};
  }

  // ---------- saving and undo ----------
  function holdUndoImages() {
    const ids = new Set();
    for (const snap of undoStack) for (const id of Store.referencedImages(snap)) ids.add(id);
    Store.hold(ids);
  }
  function remember() {
    if (doc.sample && !flag(EXAMPLE_FLAG)) return;
    undoStack.push(structuredClone(doc));
    if (undoStack.length > 30) undoStack.shift();
    holdUndoImages();
    updateUndo();
  }
  function updateUndo() { for (const b of $$('[data-undo]')) b.disabled = !undoStack.length; }
  async function persist() {
    try { await Store.save(doc); } catch (e) { toast(e.message || 'Could not save. This device may be out of space.'); }
  }
  async function undo() {
    if (!undoStack.length) return;
    doc = undoStack.pop();
    holdUndoImages();
    updateUndo();
    await persist();
    show();
    toast('Undone.');
  }

  // ---------- views ----------
  function startVisible() { return (doc.sample && !flag(EXAMPLE_FLAG)) || doc.blank === true; }
  function show() {
    const start = startVisible() && !busy;
    $('#start').hidden = !start;
    $('#work').hidden = start;
    document.body.classList.toggle('is-work', !start);
    if (!start) render();
  }

  async function setImg(img, id) {
    const url = await Store.imageUrl(id);
    if (url) img.src = url; else img.removeAttribute('src');
    return !!url;
  }
  function applyCrop(img, post) {
    const c = post.crop || {x: 50, y: 50, zoom: 1};
    img.style.objectPosition = c.x + '% ' + c.y + '%';
    img.style.transformOrigin = c.x + '% ' + c.y + '%';
    img.style.transform = c.zoom > 1 ? 'scale(' + c.zoom + ')' : '';
  }

  function fillField(el, value) {
    if (document.activeElement === el) return;
    el.textContent = el.hasAttribute('data-count') ? compact(value) : (value || '');
  }
  async function render() {
    const p = doc.profile;
    for (const el of $$('[data-field]')) fillField(el, p[el.dataset.field]);
    $('#postCount').textContent = compact(doc.posts.length) || '0';
    const hasAvatar = await setImg($('#avatar'), p.avatar);
    $('#avatar').hidden = !hasAvatar;
    $('#avatarEmpty').hidden = hasAvatar;

    const hl = $('#highlights');
    hl.innerHTML = '';
    hl.hidden = !doc.highlights.length;
    for (const h of doc.highlights) {
      const d = document.createElement('span');
      d.className = 'hl';
      d.innerHTML = '<span class="hl-ring"><img alt=""></span><span class="hl-label"></span>';
      d.querySelector('.hl-label').textContent = h.label;
      setImg(d.querySelector('img'), h.cover);
      hl.append(d);
    }
    renderGrid();
  }

  function renderGrid() {
    const grid = $('#grid');
    const focusedId = document.activeElement && document.activeElement.closest('#grid') ? document.activeElement.closest('li').dataset.id : null;
    grid.innerHTML = '';
    doc.posts.forEach((post, i) => {
      const li = document.createElement('li');
      li.dataset.id = post.id;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'tile';
      b.setAttribute('aria-label', 'Photo ' + (i + 1) + ' of ' + doc.posts.length + (post.type === 'reel' ? ', reel' : post.type === 'video' ? ', video' : post.slides.length > 1 ? ', ' + post.slides.length + ' photos' : ''));
      const img = document.createElement('img');
      img.alt = '';
      img.draggable = false;
      img.decoding = 'async';
      applyCrop(img, post);
      setImg(img, post.slides[0]);
      b.append(img);
      const badge = post.type === 'reel' ? 'reel' : post.type === 'video' ? 'video' : post.slides.length > 1 ? 'carousel' : '';
      if (badge) b.insertAdjacentHTML('beforeend', '<span class="badge">' + BADGES[badge] + '</span>');
      li.append(b);
      grid.append(li);
    });
    $('#gridEmpty').hidden = doc.posts.length > 0 || busy;
    $('#grid').hidden = busy;
    $('#gridWait').hidden = !busy;
    $('#postCount').textContent = compact(doc.posts.length) || '0';
    if (focusedId) { const t = grid.querySelector('li[data-id="' + focusedId + '"] .tile'); if (t) t.focus(); }
  }
  const BADGES = {
    carousel: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" stroke="none" d="M8 3h11a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M4 7v12a2 2 0 0 0 2 2h12"/></svg>',
    video: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" stroke="none" d="M3 7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM18 9.5l3.5-2.3v9.6L18 14.5z"/></svg>',
    reel: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" stroke="none" fill-rule="evenodd" d="M7.5 3h9A4.5 4.5 0 0 1 21 7.5v9a4.5 4.5 0 0 1-4.5 4.5h-9A4.5 4.5 0 0 1 3 16.5v-9A4.5 4.5 0 0 1 7.5 3zM10 10v6.6l5.5-3.3z"/></svg>'
  };

  // ---------- adding photos ----------
  async function addFiles(fileList) {
    const files = [...fileList];
    if (!files.length) return;
    const images = files.filter(f => /^image\//.test(f.type));
    const skipped = files.length - images.length;
    if (!images.length) { toast(files.length === 1 ? 'That file is not a photo.' : 'None of those files are photos.'); return; }
    if (startVisible()) {
      if (!doc.sample && !doc.blank) remember();
      doc = blankDoc();
      flag(EXAMPLE_FLAG, false);
    } else remember();
    delete doc.blank;
    toast(images.length === 1 ? 'Adding 1 photo…' : 'Adding ' + images.length + ' photos…');
    const added = [];
    let failed = 0;
    for (const file of images) {
      try {
        const id = await Store.putImage(await Store.prepareUpload(file));
        added.push({id: Store.uid('post_'), type: Store.DEFAULT_TYPE, caption: '', label: '', slides: [id], saved: false, tagged: false});
      } catch { failed++; }
    }
    doc.posts = added.concat(doc.posts);   // newest first, like a real profile
    await persist();
    show();
    const extra = skipped + failed;
    toast((added.length === 1 ? 'Added 1 photo.' : 'Added ' + added.length + ' photos.') + (extra ? ' ' + extra + (extra === 1 ? ' file was' : ' files were') + ' not a photo and was skipped.' : ''));
  }

  // ---------- inline profile editing ----------
  function cleanField(field, text) {
    text = text.replace(/ /g, ' ');
    if (field === 'username') return text.toLowerCase().replace(/[^a-z0-9._]/g, '').slice(0, 30);
    if (field === 'followers' || field === 'following') {
      const t = text.replace(/\s/g, '');
      return /^[\d.,]*[kKmM]?$/.test(t) ? t.slice(0, 12) : doc.profile[field];
    }
    if (field === 'bio') return text.trim().slice(0, 150);
    return text.trim().slice(0, 60);
  }
  function wireFields() {
    for (const el of $$('[data-field]')) {
      el.contentEditable = 'plaintext-only';
      if (el.contentEditable !== 'plaintext-only') el.contentEditable = 'true';
      el.tabIndex = 0;
      const field = el.dataset.field;
      el.addEventListener('focus', () => {
        if (el.hasAttribute('data-count')) el.textContent = doc.profile[field] || '';
      });
      el.addEventListener('keydown', e => {
        if (e.key === 'Enter' && field !== 'bio') { e.preventDefault(); el.blur(); }
        if (e.key === 'Escape') { el.textContent = doc.profile[field] || ''; el.blur(); }
      });
      el.addEventListener('paste', e => {
        e.preventDefault();
        document.execCommand('insertText', false, (e.clipboardData || window.clipboardData).getData('text/plain'));
      });
      el.addEventListener('blur', async () => {
        const value = cleanField(field, el.textContent);
        if (value !== (doc.profile[field] || '')) {
          remember();
          doc.profile[field] = value;
          await persist();
          toast(LABELS[field] + ' updated.', true);
        }
        fillField(el, doc.profile[field]);
        if (!el.textContent.trim()) el.textContent = '';
      });
    }
  }
  const LABELS = {username: 'Username', name: 'Name', bio: 'Bio', followers: 'Followers', following: 'Following'};

  // ---------- reordering ----------
  function movePost(from, to, how) {
    to = Math.max(0, Math.min(doc.posts.length - 1, to));
    if (from === to) return false;
    remember();
    const [post] = doc.posts.splice(from, 1);
    doc.posts.splice(to, 0, post);
    persist();
    renderGrid();
    announce('Moved to position ' + (to + 1) + ' of ' + doc.posts.length + '.');
    if (how !== 'quiet') toast('Moved to position ' + (to + 1) + '.', true);
    return true;
  }

  // Pointer drag: mouse starts after a small move, touch after a long press.
  let drag = null, suppressClick = false;
  function wireDrag() {
    const grid = $('#grid');
    grid.addEventListener('pointerdown', e => {
      const tile = e.target.closest('.tile');
      if (!tile || e.button > 0 || busy) return;
      const li = tile.parentElement;
      const pending = {li, x: e.clientX, y: e.clientY, id: e.pointerId, touch: e.pointerType !== 'mouse', started: false};
      drag = pending;
      if (pending.touch) pending.timer = setTimeout(() => { if (drag === pending) beginDrag(e.clientX, e.clientY); }, 380);
    });
    addEventListener('pointermove', e => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.started) {
        if (drag.touch) { if (Math.hypot(dx, dy) > 10) { clearTimeout(drag.timer); drag = null; } return; }
        if (Math.hypot(dx, dy) > 6) beginDrag(e.clientX, e.clientY); else return;
      }
      moveDrag(e.clientX, e.clientY);
    });
    const end = e => {
      if (!drag || (e && e.pointerId !== drag.id)) return;
      clearTimeout(drag.timer);
      if (drag.started) finishDrag(e && e.type === 'pointercancel');
      drag = null;
    };
    addEventListener('pointerup', end);
    addEventListener('pointercancel', end);
    // Once a touch drag has started, stop the page from scrolling under it.
    grid.addEventListener('touchmove', e => { if (drag && drag.started) e.preventDefault(); }, {passive: false});
    grid.addEventListener('contextmenu', e => { if (drag) e.preventDefault(); });
    grid.addEventListener('click', e => {
      const tile = e.target.closest('.tile');
      if (!tile) return;
      if (suppressClick) { suppressClick = false; e.preventDefault(); return; }
      if (keyGrab) return;
      openTile(indexOf(tile.parentElement));
    });
  }
  const indexOf = li => [...li.parentElement.children].indexOf(li);
  function beginDrag(x, y) {
    const li = drag.li;
    drag.started = true;
    drag.from = indexOf(li);
    const r = li.getBoundingClientRect();
    drag.offX = x - r.left; drag.offY = y - r.top;
    const ghost = li.cloneNode(true);
    ghost.className = 'drag-ghost';
    ghost.style.width = r.width + 'px';
    ghost.style.height = r.height + 'px';
    document.body.append(ghost);
    drag.ghost = ghost;
    li.classList.add('lifted');
    document.body.classList.add('dragging');
    if (navigator.vibrate && drag.touch) try { navigator.vibrate(12); } catch { /* not allowed */ }
    moveDrag(x, y);
  }
  function moveDrag(x, y) {
    const g = drag.ghost;
    g.style.transform = 'translate(' + (x - drag.offX) + 'px,' + (y - drag.offY) + 'px)';
    const under = document.elementFromPoint(x, y);
    const target = under && under.closest('#grid > li');
    if (target && target !== drag.li) {
      const grid = $('#grid');
      const items = [...grid.children];
      const ti = items.indexOf(target), si = items.indexOf(drag.li);
      grid.insertBefore(drag.li, ti > si ? target.nextSibling : target);
    }
    // Scroll when the finger nears the top or bottom edge.
    const edge = 70;
    if (y < edge) scrollBy(0, -12); else if (y > innerHeight - edge - 70) scrollBy(0, 12);
  }
  function finishDrag(cancelled) {
    const li = drag.li;
    drag.ghost.remove();
    li.classList.remove('lifted');
    document.body.classList.remove('dragging');
    suppressClick = true;
    setTimeout(() => { suppressClick = false; }, 50);
    const to = indexOf(li);
    if (cancelled || to === drag.from) { renderGrid(); return; }
    movePost(drag.from, to);
  }

  // Keyboard: Space picks a photo up, arrows move it, Space drops, Escape cancels.
  let keyGrab = null;
  function wireKeys() {
    const grid = $('#grid');
    grid.addEventListener('keydown', e => {
      const tile = e.target.closest('.tile');
      if (!tile) return;
      const i = indexOf(tile.parentElement);
      if (e.key === ' ') {
        e.preventDefault();
        if (!keyGrab) { keyGrab = {from: i}; tile.parentElement.classList.add('grabbed'); announce('Picked up photo ' + (i + 1) + '. Use the arrow keys to move it, Space to drop, Escape to cancel.'); }
        else { const from = keyGrab.from; keyGrab = null; tile.parentElement.classList.remove('grabbed'); dropKeyGrab(from, i); }
        return;
      }
      if (e.key === 'Escape' && keyGrab) { e.preventDefault(); keyGrab = null; renderGrid(); announce('Move cancelled.'); return; }
      const step = {ArrowLeft: -1, ArrowRight: 1, ArrowUp: -3, ArrowDown: 3}[e.key];
      if (step === undefined) return;
      e.preventDefault();
      const items = [...grid.children];
      const to = Math.max(0, Math.min(items.length - 1, i + step));
      if (keyGrab) {
        const li = tile.parentElement;
        grid.insertBefore(li, to > i ? items[to].nextSibling : items[to]);
        tile.focus();
        announce('Position ' + (to + 1) + ' of ' + items.length + '.');
      } else items[to].querySelector('.tile').focus();
    });
    grid.addEventListener('keyup', e => { if (e.key === ' ') e.preventDefault(); });
  }
  function dropKeyGrab(from, to) {
    if (from === to) { announce('Dropped in the same place.'); renderGrid(); return; }
    movePost(from, to);
  }

  // ---------- tile options ----------
  let sheetIndex = -1, sheetSnapshot = null, sheetChanged = false;
  async function openTile(i) {
    sheetIndex = i;
    sheetSnapshot = structuredClone(doc);
    sheetChanged = false;
    await fillSheet();
    const d = $('#tileSheet');
    if (!d.open) d.showModal();
  }
  async function fillSheet() {
    const post = doc.posts[sheetIndex];
    if (!post) return;
    $('#tileTitle').textContent = 'Photo ' + (sheetIndex + 1) + ' of ' + doc.posts.length;
    const img = $('#cropImg');
    await setImg(img, post.slides[0]);
    applyCrop(img, post);
    $('#zoom').value = (post.crop && post.crop.zoom) || 1;
    for (const r of $$('input[name=kind]')) r.checked = r.value === (post.type === 'photo' ? 'carousel' : post.type);
    $('[data-move="-1"]').disabled = sheetIndex === 0;
    $('[data-move="1"]').disabled = sheetIndex === doc.posts.length - 1;
  }
  function sheetEdit() {
    if (!sheetChanged) {
      // One undo step for everything changed while the sheet is open.
      undoStack.push(sheetSnapshot);
      if (undoStack.length > 30) undoStack.shift();
      holdUndoImages();
      updateUndo();
      sheetChanged = true;
    }
  }
  function setCrop(change) {
    const post = doc.posts[sheetIndex];
    const c = Object.assign({x: 50, y: 50, zoom: 1}, post.crop, change);
    c.x = Math.max(0, Math.min(100, c.x)); c.y = Math.max(0, Math.min(100, c.y));
    c.zoom = Math.max(1, Math.min(3, c.zoom));
    sheetEdit();
    post.crop = c;
    applyCrop($('#cropImg'), post);
    const tileImg = $('#grid').children[sheetIndex] && $('#grid').children[sheetIndex].querySelector('img');
    if (tileImg) applyCrop(tileImg, post);
  }
  function wireSheet() {
    const sheet = $('#tileSheet');
    for (const d of $$('dialog.sheet')) {
      for (const c of d.querySelectorAll('[data-close]')) c.addEventListener('click', () => d.close());
      d.addEventListener('click', e => { if (e.target === d) d.close(); });
    }
    sheet.addEventListener('close', async () => {
      if (sheetChanged) { await persist(); toast('Photo updated.', true); }
      sheetChanged = false;
      const tile = $('#grid').children[sheetIndex];
      if (tile) tile.querySelector('.tile').focus();
    });
    // Crop by dragging the photo inside the frame.
    const crop = $('#crop');
    let pan = null;
    crop.addEventListener('pointerdown', e => {
      const post = doc.posts[sheetIndex];
      const c = Object.assign({x: 50, y: 50, zoom: 1}, post.crop);
      pan = {x: e.clientX, y: e.clientY, cx: c.x, cy: c.y, w: crop.clientWidth, h: crop.clientHeight};
      crop.setPointerCapture(e.pointerId);
    });
    crop.addEventListener('pointermove', e => {
      if (!pan) return;
      setCrop({x: pan.cx - (e.clientX - pan.x) / pan.w * 140, y: pan.cy - (e.clientY - pan.y) / pan.h * 140});
    });
    const stop = () => { pan = null; };
    crop.addEventListener('pointerup', stop);
    crop.addEventListener('pointercancel', stop);
    crop.addEventListener('keydown', e => {
      const d = {ArrowLeft: [-5, 0], ArrowRight: [5, 0], ArrowUp: [0, -5], ArrowDown: [0, 5]}[e.key];
      if (!d) return;
      e.preventDefault();
      const c = Object.assign({x: 50, y: 50}, doc.posts[sheetIndex].crop);
      setCrop({x: c.x + d[0], y: c.y + d[1]});
    });
    $('#zoom').addEventListener('input', e => setCrop({zoom: Number(e.target.value)}));
    for (const b of $$('[data-move]')) b.addEventListener('click', async () => {
      const to = sheetIndex + Number(b.dataset.move);
      if (to < 0 || to >= doc.posts.length) return;
      sheetEdit();
      const [post] = doc.posts.splice(sheetIndex, 1);
      doc.posts.splice(to, 0, post);
      sheetIndex = to;
      await persist();
      renderGrid();
      await fillSheet();
      announce('Moved to position ' + (to + 1) + ' of ' + doc.posts.length + '.');
    });
    for (const r of $$('input[name=kind]')) r.addEventListener('change', async () => {
      sheetEdit();
      doc.posts[sheetIndex].type = r.value;
      await persist();
      renderGrid();
    });
    $('#removeBtn').addEventListener('click', async () => {
      if (!sheetChanged) { undoStack.push(sheetSnapshot); holdUndoImages(); updateUndo(); }
      sheetChanged = false;
      doc.posts.splice(sheetIndex, 1);
      sheet.close();
      await persist();
      renderGrid();
      toast('Photo removed.', true);
    });
    $('#replaceFile').addEventListener('change', async e => {
      const file = e.target.files[0];
      e.target.value = '';
      if (!file) return;
      if (!/^image\//.test(file.type)) { toast('That file is not a photo.'); return; }
      sheetEdit();
      const post = doc.posts[sheetIndex];
      post.slides[0] = await Store.putImage(await Store.prepareUpload(file));
      delete post.crop;
      await persist();
      renderGrid();
      await fillSheet();
    });
  }

  // ---------- web page link ----------
  function friendlyError(e, host) {
    const bare = host.replace(/^(www\.|m\.)/, '');
    const name = NAMES[bare.split('.')[0]] || bare;
    if (WALLED.test(host)) return [name + ' doesn\'t let other sites read its pages.', name === 'Instagram' ? {href: 'import.html', text: 'Import from Instagram instead'} : null];
    switch (e.kind) {
      case 'blocked': return [bare + ' turned the request away. Try another page, or add your photos.'];
      case 'unreachable': return ['That page couldn\'t be found. Check the link and try again.'];
      case 'timeout': return ['That page took too long to open. Try again, or try a lighter page.'];
      case 'site-error': return ['That page showed an error. Check that it opens in your browser.'];
      case 'rate-limit': case 'busy': return ['Too many pages at once. Wait a minute, then try again.'];
      case 'offline': return ['Couldn\'t connect to make the grid. Check your internet, or add photos instead.'];
      default: return ['Something went wrong making the grid. Try again in a minute.'];
    }
  }
  async function makeFromLink(raw, where) {
    lineMsg('#startMsg', ''); lineMsg('#workMsg', '');
    let url;
    try { url = Api.normaliseUrl(raw); } catch (e) { lineMsg(where, e.message === 'Paste a web address first.' ? 'Paste a link first.' : 'That doesn\'t look like a web page link.'); return; }
    const host = new URL(url).hostname;
    if (WALLED.test(host)) { const [text, link] = friendlyError({}, host); lineMsg(where, text, link); return; }
    $('#linkSheet').open && $('#linkSheet').close();
    const before = doc, wasStart = startVisible();
    busy = true;
    $('#waitText').textContent = 'Making posts from ' + host.replace(/^www\./, '') + '. This takes up to 40 seconds.';
    flag(EXAMPLE_FLAG, true);   // keep the workspace showing while we wait
    show();
    try {
      const result = await Api.capture(url, {wide: false});
      const next = await Store.fromCapture(result);
      if (!wasStart) remember();
      doc = next;
      busy = false;
      await persist();
      show();
      toast('Made ' + doc.posts.length + ' posts from ' + host.replace(/^www\./, '') + '.', !wasStart);
    } catch (e) {
      busy = false;
      doc = before;
      if (wasStart) flag(EXAMPLE_FLAG, false);
      show();
      const [text, link] = friendlyError(e, host);
      lineMsg(startVisible() ? '#startMsg' : '#workMsg', text, link);
    }
  }

  // ---------- more actions ----------
  async function act(name) {
    $('#moreSheet').open && $('#moreSheet').close();
    if (name === 'link') { $('#linkSheet').showModal(); $('#linkUrl2').focus(); return; }
    if (name === 'save') {
      const blob = await Store.exportSetup();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'clearday-grid-' + new Date().toISOString().slice(0, 10) + '.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      toast('Saved a copy to your downloads.');
      return;
    }
    if (name === 'example') {
      remember();
      flag(EXAMPLE_FLAG, true);
      doc = Store.sampleDoc();
      await persist();
      show();
      toast('Showing the example.', undoStack.length > 0);
      return;
    }
    if (name === 'clear') {
      remember();
      doc = blankDoc();
      doc.blank = true;
      flag(EXAMPLE_FLAG, false);
      await persist();
      show();
      toast('Started over.', undoStack.length > 0);
    }
  }

  // ---------- wiring ----------
  function wire() {
    $('#addFiles').addEventListener('change', e => { addFiles(e.target.files); e.target.value = ''; });
    $('#addMore').addEventListener('change', e => { addFiles(e.target.files); e.target.value = ''; });
    $('#avatarBtn').addEventListener('click', () => $('#avatarFile').click());
    $('#avatarFile').addEventListener('change', async e => {
      const file = e.target.files[0];
      e.target.value = '';
      if (!file || !/^image\//.test(file.type)) { if (file) toast('That file is not a photo.'); return; }
      remember();
      doc.profile.avatar = await Store.putImage(await Store.prepareUpload(file, 640));
      await persist();
      render();
      toast('Profile photo updated.', true);
    });
    $('#openCopy').addEventListener('change', async e => {
      const file = e.target.files[0];
      e.target.value = '';
      if (!file) return;
      $('#moreSheet').open && $('#moreSheet').close();
      try {
        remember();
        doc = await Store.importSetup(file);
        flag(EXAMPLE_FLAG, true);
        show();
        toast('Opened your saved copy.', true);
      } catch (err) { undoStack.pop(); updateUndo(); toast(err.message.replace('Clearday setup export', 'Clearday copy').replace('Clearday setup', 'Clearday copy')); }
    });
    for (const b of $$('[data-undo]')) b.addEventListener('click', undo);
    $('#toastUndo').addEventListener('click', () => { $('#toast').hidden = true; undo(); });
    for (const b of $$('[data-act]')) b.addEventListener('click', () => act(b.dataset.act));
    $('#moreBtn').addEventListener('click', () => $('#moreSheet').showModal());
    $('#exampleBtn').addEventListener('click', () => { flag(EXAMPLE_FLAG, true); doc = doc.sample ? doc : Store.sampleDoc(); show(); });

    $('#linkToggle').addEventListener('click', () => {
      const form = $('#linkForm');
      form.hidden = !form.hidden;
      $('#linkToggle').setAttribute('aria-expanded', String(!form.hidden));
      if (!form.hidden) { $('#linkUrl').focus(); checkService(); }
    });
    $('#linkForm').addEventListener('submit', e => { e.preventDefault(); makeFromLink($('#linkUrl').value, '#startMsg'); });
    $('#linkForm2').addEventListener('submit', e => { e.preventDefault(); makeFromLink($('#linkUrl2').value, '#workMsg'); });
    $('#linkUrl').addEventListener('input', () => lineMsg('#startMsg', ''));

    // Drop photos anywhere on the page.
    let depth = 0;
    addEventListener('dragenter', e => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) { depth++; document.body.classList.add('dropping'); } });
    addEventListener('dragleave', () => { depth = Math.max(0, depth - 1); if (!depth) document.body.classList.remove('dropping'); });
    addEventListener('dragover', e => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
    addEventListener('drop', e => {
      if (!e.dataTransfer || !e.dataTransfer.files.length) return;
      e.preventDefault();
      depth = 0;
      document.body.classList.remove('dropping');
      addFiles(e.dataTransfer.files);
    });
    $('#brand').addEventListener('click', e => { if (!startVisible()) { e.preventDefault(); scrollTo({top: 0, behavior: reduceMotion() ? 'auto' : 'smooth'}); } });
    wireFields();
    wireDrag();
    wireKeys();
    wireSheet();
  }

  let serviceChecked = false;
  async function checkService() {
    if (serviceChecked) return;
    serviceChecked = true;
    const h = await Api.health(5000);
    if (!h.ok) lineMsg('#startMsg', 'Making grids from web pages is unavailable right now. Adding photos still works.');
  }

  async function init() {
    wire();
    doc = await Store.load();
    const params = new URLSearchParams(location.search);
    const imported = params.get('imported');
    if (imported) flag(EXAMPLE_FLAG, true);
    show();
    if (imported) {
      let notes = [];
      try { notes = JSON.parse(sessionStorage.getItem('clearday.importNotes') || '[]'); sessionStorage.removeItem('clearday.importNotes'); } catch { /* none */ }
      toast('Imported ' + imported + '.' + (notes.length ? ' ' + notes[0] : ''));
    }
    const url = params.get('url');
    if (url || imported) history.replaceState(null, '', location.pathname);
    if (url) makeFromLink(url, startVisible() ? '#startMsg' : '#workMsg');
    if (!Store.persistent) toast('This browser blocks storage, so your grid lasts until you close the tab.');
  }
  init();
})();
