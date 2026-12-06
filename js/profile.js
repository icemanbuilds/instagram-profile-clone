/* Profile preview: renders the browser workspace, runs captures, opens posts. */
(function () {
  'use strict';
  const $ = s => document.querySelector(s);
  const $$ = s => [...document.querySelectorAll(s)];
  let doc = null;
  let tab = 'posts';
  let visible = [];           // posts in the current tab
  let current = -1, slide = 0;
  let lastUrl = '';
  const liked = new Set();
  const wideQuery = matchMedia('(min-width: 768px)');

  function compact(value) {
    const n = Number(String(value).replace(/[, ]/g, ''));
    if (value === '' || value == null || !Number.isFinite(n)) return String(value || '');
    if (n >= 1e6) return (n / 1e6).toFixed(n >= 1e7 ? 0 : 1).replace(/\.0$/, '') + 'M';
    if (n >= 1e4) return (n / 1e3).toFixed(n >= 1e5 ? 0 : 1).replace(/\.0$/, '') + 'K';
    return n.toLocaleString('en-US');
  }
  function toast(message) {
    const t = $('#toast');
    t.textContent = message;
    t.hidden = false;
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => { t.hidden = true; }, 2600);
  }
  async function setImg(img, id) {
    const url = await Store.imageUrl(id);
    if (url) img.src = url; else img.removeAttribute('src');
    return !!url;
  }

  // ---------- render ----------
  async function render() {
    const p = doc.profile;
    document.title = (p.name || p.username) + ' (@' + p.username + ') · Clearday preview';
    $('#topName').textContent = p.username;
    $('#username').textContent = p.username;
    $('#displayName').textContent = p.name || '';
    $('#displayName').hidden = !p.name;
    $('#bioText').textContent = p.bio || '';
    const link = $('#bioLink');
    if (p.link && /^https?:\/\//.test(p.link)) {
      link.href = p.link;
      link.textContent = p.link.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
      link.hidden = false;
    } else link.hidden = true;

    const stats = [['posts', doc.posts.length]];
    if (p.followers !== '') stats.push(['followers', p.followers]);
    if (p.following !== '') stats.push(['following', p.following]);
    $('#stats').innerHTML = '';
    for (const [label, value] of stats) {
      const li = document.createElement('li');
      const b = document.createElement('b');
      b.textContent = compact(value);
      li.append(b, ' ' + label);
      $('#stats').append(li);
    }

    const hasAvatar = await setImg($('#avatar'), p.avatar);
    $('#avatar').hidden = !hasAvatar;
    const initials = $('#avatarInitials');
    initials.hidden = hasAvatar;
    initials.textContent = (p.name || p.username || '?').replace(/[^\p{L}\p{N} ]/gu, '').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '?';
    $('#avatarBtn').classList.toggle('no-story', !doc.highlights.length);
    for (const img of $$('.mini-avatar')) { if (hasAvatar) await setImg(img, p.avatar); }

    const coverId = wideQuery.matches && p.wideHeader ? p.wideHeader : p.header;
    const showCover = p.showHeader && coverId && await setImg($('#coverImg'), coverId);
    $('#cover').hidden = !showCover;
    $('#coverImg').alt = showCover ? 'Top of ' + (doc.source.url || 'the page') : '';

    renderHighlights();
    renderGrid();
    const src = doc.source;
    const line = $('#sourceLine');
    line.textContent = '';
    if (doc.sample) line.textContent = 'Sample profile with drawn images. Paste an address above or add your own photos in Settings.';
    else if (src.url) {
      line.append('Captured from ');
      const a = document.createElement('a');
      a.href = src.url; a.target = '_blank'; a.rel = 'noopener noreferrer nofollow';
      a.textContent = src.url;
      line.append(a, src.capturedAt ? ' on ' + new Date(src.capturedAt).toLocaleString() : '', '. ' +
        (src.mode === 'images' ? 'Posts are the page\'s own images; carousels add the surrounding card.' : 'Posts are slices of the page cut between lines of text; each section is a carousel.'));
    }
  }

  async function renderHighlights() {
    const box = $('#highlights');
    box.innerHTML = '';
    box.hidden = !doc.highlights.length;
    doc.highlights.forEach((h, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'hl';
      b.innerHTML = '<span class="hl-ring"><img alt=""></span><span class="hl-label"></span>';
      b.querySelector('.hl-label').textContent = h.label;
      b.setAttribute('aria-label', 'Highlight: ' + h.label);
      setImg(b.querySelector('img'), h.cover);
      b.addEventListener('click', () => openStory(i));
      box.append(b);
    });
  }

  function postsFor(name) {
    if (name === 'reels') return doc.posts.filter(p => p.type === 'reel');
    if (name === 'saved') return doc.posts.filter(p => p.saved);
    if (name === 'tagged') return doc.posts.filter(p => p.tagged);
    return doc.posts;
  }
  const EMPTY = {
    posts: ['create', 'No posts yet', 'Add photos in Settings, or paste a page address above.', 'settings.html#add', 'Add photos'],
    reels: ['reels', 'No reels', 'Mark a post as a reel in Settings and it shows up here.', 'settings.html', 'Open Settings'],
    saved: ['bookmark', 'Nothing saved', 'Open a post and tap the bookmark to keep it here. Saved posts stay in this browser.'],
    tagged: ['tagged', 'No tagged posts', 'Open a post and tap the tag button to list it here.']
  };
  function renderGrid() {
    visible = postsFor(tab);
    const grid = $('#grid');
    grid.innerHTML = '';
    grid.classList.toggle('reels', tab === 'reels');
    grid.setAttribute('aria-labelledby', 'tab-' + tab);
    visible.forEach((post, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'tile';
      const label = (post.label || post.caption || 'Post').split('\n')[0].slice(0, 90);
      b.setAttribute('aria-label', 'Open post ' + (i + 1) + ': ' + label + (post.slides.length > 1 ? ' (' + post.slides.length + ' photos)' : ''));
      const img = document.createElement('img');
      img.alt = '';
      img.loading = i > 8 ? 'lazy' : 'eager';
      img.decoding = 'async';
      b.append(img);
      setImg(img, post.slides[0]);
      const badge = post.type === 'video' ? 'video' : post.type === 'reel' && tab !== 'reels' ? 'reel' : post.type === 'carousel' && post.slides.length > 1 ? 'carousel' : '';
      if (badge) b.insertAdjacentHTML('beforeend', '<span class="badge">' + Icons.svg(badge) + '</span>');
      b.addEventListener('click', () => openPost(i));
      grid.append(b);
    });
    const empty = $('#empty');
    empty.hidden = visible.length > 0;
    if (!visible.length) {
      const [icon, title, text, href, cta] = EMPTY[tab];
      empty.innerHTML = '<div class="empty-icon">' + Icons.svg(icon) + '</div><h3></h3><p></p>' + (href ? '<a></a>' : '');
      empty.querySelector('h3').textContent = title;
      empty.querySelector('p').textContent = text;
      if (href) { const a = empty.querySelector('a'); a.href = href; a.textContent = cta; }
    }
  }

  function selectTab(name, focus) {
    tab = name;
    for (const b of $$('.tabs [role=tab]')) b.setAttribute('aria-selected', String(b.dataset.tab === name));
    renderGrid();
    if (focus) $('.tabs').scrollIntoView({behavior: 'smooth', block: 'start'});
  }

  // ---------- post viewer ----------
  async function openPost(i) {
    current = i; slide = 0;
    await showPost();
    const dlg = $('#viewer');
    if (!dlg.open) dlg.showModal();
  }
  async function showPost() {
    const post = visible[current];
    if (!post) return;
    const p = doc.profile;
    $('#viewerUser').textContent = p.username;
    $('.cap-user').textContent = p.username;
    $('#viewerCaption').textContent = post.caption || '';
    $('#typeChip').textContent = post.type === 'carousel' && post.slides.length > 1 ? 'Carousel · ' + post.slides.length : post.type === 'carousel' ? 'Post' : post.type;
    const slides = $('#slides');
    slides.innerHTML = '';
    const urls = await Promise.all(post.slides.map(id => Store.imageUrl(id)));
    // Size the media box to the first slide so the dialog has no empty bands.
    const first = await new Promise(resolve => { const im = new Image(); im.onload = () => resolve(im); im.onerror = () => resolve(null); im.src = urls[0]; });
    const ratio = first ? first.naturalWidth / first.naturalHeight : .75;
    const media = $('#viewerMedia');
    if (wideQuery.matches) {
      const side = innerWidth <= 1000 ? 335 : 405;
      const maxH = innerHeight - 48, maxW = innerWidth - 128 - side;
      let h = Math.min(maxH, Math.max(450, maxW / ratio)), w = h * ratio;
      if (w > maxW) { w = maxW; h = w / ratio; }
      media.style.width = Math.round(w) + 'px';
      media.style.height = Math.round(h) + 'px';
    } else {
      media.style.width = '100%';
      media.style.height = Math.round(Math.min(innerWidth / ratio, innerHeight * .8)) + 'px';
    }
    urls.forEach((url, n) => {
      const img = document.createElement('img');
      img.src = url;
      img.alt = 'Photo ' + (n + 1) + ' of ' + urls.length + (post.label ? ': ' + post.label : '');
      slides.append(img);
    });
    const badge = $('#mediaBadge');
    badge.hidden = !['video', 'reel'].includes(post.type);
    badge.innerHTML = badge.hidden ? '' : Icons.svg(post.type === 'video' ? 'video' : 'reel');
    $('#saveBtn').setAttribute('aria-pressed', String(!!post.saved));
    $('#saveBtn').setAttribute('aria-label', post.saved ? 'Remove from saved' : 'Save');
    $('#tagBtn').setAttribute('aria-pressed', String(!!post.tagged));
    $('#tagBtn').setAttribute('aria-label', post.tagged ? 'Remove tag' : 'Tag this post');
    $('#likeBtn').setAttribute('aria-pressed', String(liked.has(post.id)));
    $('#editBtn').href = 'settings.html#post-' + encodeURIComponent(post.id);
    $('#viewerMeta').textContent = 'Post ' + (current + 1) + ' of ' + visible.length;
    $('#postPrev').hidden = current === 0;
    $('#postNext').hidden = current === visible.length - 1;
    showSlide();
  }
  function showSlide() {
    const n = visible[current].slides.length;
    slide = Math.max(0, Math.min(n - 1, slide));
    $('#slides').style.transform = 'translateX(' + (-100 * slide) + '%)';
    $('#slidePrev').hidden = slide === 0;
    $('#slideNext').hidden = slide >= n - 1;
    $('#dots').innerHTML = n > 1 ? Array.from({length: n}, (_, i) => '<i class="' + (i === slide ? 'on' : '') + '"></i>').join('') : '';
  }
  function step(delta) {
    const next = current + delta;
    if (next < 0 || next >= visible.length) return;
    current = next; slide = 0;
    showPost();
  }
  async function toggle(field) {
    const post = visible[current];
    post[field] = !post[field];
    await Store.save(doc);
    showPost();
    toast(field === 'saved' ? (post.saved ? 'Saved. Find it under the Saved tab.' : 'Removed from saved.') : (post.tagged ? 'Tagged. Find it under the Tagged tab.' : 'Tag removed.'));
    if (tab === 'saved' || tab === 'tagged') { renderGrid(); if (!visible[current]) $('#viewer').close(); }
  }

  // ---------- highlights as stories ----------
  let storyTimer = 0, storyIndex = 0;
  async function openStory(i) {
    storyIndex = i;
    const h = doc.highlights[i];
    if (!h) { $('#story').close(); return; }
    $('#storyLabel').textContent = h.label;
    await setImg($('#storyImg'), h.cover);
    $('#storyImg').alt = h.label;
    const dlg = $('#story');
    if (!dlg.open) dlg.showModal();
    const bar = $('#storyProgress');
    bar.style.transition = 'none'; bar.style.width = '0';
    requestAnimationFrame(() => requestAnimationFrame(() => { bar.style.transition = 'width 5s linear'; bar.style.width = '100%'; }));
    clearTimeout(storyTimer);
    storyTimer = setTimeout(() => openStory(storyIndex + 1), 5000);
  }

  // ---------- capture ----------
  function showState(name) {
    $('#loading').hidden = name !== 'loading';
    $('#error').hidden = name !== 'error';
    $('#walled').hidden = name !== 'walled';
    $('#profile').hidden = name !== 'profile';
  }
  const INSTAGRAM = /(^|\.)instagram\.com$/i;
  async function runCapture(raw) {
    let url;
    try { url = Api.normaliseUrl(raw); } catch (e) { toast(e.message); $('#captureUrl').focus(); return; }
    lastUrl = url;
    $('#captureUrl').value = url;
    // Instagram always refuses server captures: skip the request and show the other routes.
    if (INSTAGRAM.test(new URL(url).hostname)) {
      showState('walled');
      history.replaceState(null, '', 'profile.html');
      return;
    }
    $('#captureBtn').disabled = true;
    $('#loadingText').textContent = 'Capturing ' + new URL(url).hostname + '. This takes 5 to 40 seconds.';
    showState('loading');
    try {
      const result = await Api.capture(url, {wide: wideQuery.matches});
      doc = await Store.save(await Store.fromCapture(result));
      tab = 'posts';
      selectTab('posts');
      await render();
      showState('profile');
      history.replaceState(null, '', 'profile.html');
      toast(doc.posts.length + ' posts from ' + doc.profile.username + '. Edit them in Settings.');
    } catch (e) {
      $('#errorTitle').textContent = e.title || 'Capture failed';
      $('#errorText').textContent = e.message;
      // Retrying a site that blocks capture cannot help, so offer it only for passing problems.
      $('#retryBtn').hidden = e.kind === 'blocked' || e.kind === 'site-error';
      showState('error');
    } finally {
      $('#captureBtn').disabled = false;
    }
  }
  async function checkService() {
    const h = await Api.health();
    const note = $('#serviceNote');
    if (h.ok) { note.hidden = true; return; }
    note.innerHTML = '';
    note.append(h.error + ' Captures will not work right now; ');
    const a = document.createElement('a');
    a.href = 'settings.html#add';
    a.textContent = 'add photos in Settings';
    note.append(a, ' instead.');
    note.hidden = false;
  }

  // ---------- wiring ----------
  function wire() {
    $('#captureForm').addEventListener('submit', e => { e.preventDefault(); runCapture($('#captureUrl').value); });
    $('#retryBtn').addEventListener('click', () => runCapture(lastUrl));
    $('#dismissBtn').addEventListener('click', () => showState('profile'));
    document.querySelector('[data-dismiss-walled]').addEventListener('click', () => showState('profile'));
    for (const b of $$('.tabs [role=tab]')) b.addEventListener('click', () => selectTab(b.dataset.tab));
    $('.tabs').addEventListener('keydown', e => {
      if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
      const tabs = $$('.tabs [role=tab]');
      const i = tabs.findIndex(t => t.dataset.tab === tab) + (e.key === 'ArrowRight' ? 1 : -1);
      const t = tabs[(i + tabs.length) % tabs.length];
      selectTab(t.dataset.tab); t.focus();
    });
    for (const b of $$('[data-go]')) b.addEventListener('click', () => {
      const go = b.dataset.go;
      if (go === 'capture') { scrollTo({top: 0, behavior: 'smooth'}); $('#captureUrl').focus(); }
      else if (go === 'top') scrollTo({top: 0, behavior: 'smooth'});
      else selectTab(go, true);
    });
    const follow = btn => {
      const on = btn.getAttribute('aria-pressed') !== 'true';
      for (const f of $$('#followBtn,[data-follow]')) { f.setAttribute('aria-pressed', String(on)); f.textContent = on ? 'Following' : 'Follow'; }
    };
    for (const f of $$('#followBtn,[data-follow]')) f.addEventListener('click', () => follow(f));
    const share = async () => {
      const link = doc.source.url ? new URL('profile.html?url=' + encodeURIComponent(doc.source.url), location.href).href : new URL('profile.html', location.href).href;
      try {
        if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({title: doc.profile.username, url: link});
        else { await navigator.clipboard.writeText(link); toast('Link copied. It re-captures the same page; your edits stay here.'); }
      } catch { /* share sheet dismissed */ }
    };
    for (const s of $$('#shareBtn,[data-share]')) s.addEventListener('click', share);
    $('#avatarBtn').addEventListener('click', () => doc.highlights.length ? openStory(0) : toast('No highlights yet. Add them in Settings.'));

    const viewer = $('#viewer');
    for (const c of viewer.querySelectorAll('[data-close]')) c.addEventListener('click', () => viewer.close());
    viewer.addEventListener('click', e => { if (e.target === viewer) viewer.close(); });
    $('#slidePrev').addEventListener('click', () => { slide--; showSlide(); });
    $('#slideNext').addEventListener('click', () => { slide++; showSlide(); });
    $('#postPrev').addEventListener('click', () => step(-1));
    $('#postNext').addEventListener('click', () => step(1));
    $('#saveBtn').addEventListener('click', () => toggle('saved'));
    $('#tagBtn').addEventListener('click', () => toggle('tagged'));
    $('#likeBtn').addEventListener('click', () => {
      const id = visible[current].id;
      if (liked.has(id)) liked.delete(id); else liked.add(id);
      $('#likeBtn').setAttribute('aria-pressed', String(liked.has(id)));
    });
    viewer.addEventListener('keydown', e => {
      if (e.key === 'ArrowLeft') { if (slide > 0) { slide--; showSlide(); } else step(-1); }
      if (e.key === 'ArrowRight') { if (slide < visible[current].slides.length - 1) { slide++; showSlide(); } else step(1); }
    });
    // Swipe between slides on touch screens.
    let startX = null;
    const media = $('#viewerMedia');
    media.addEventListener('pointerdown', e => { startX = e.clientX; });
    media.addEventListener('pointerup', e => {
      if (startX == null) return;
      const dx = e.clientX - startX;
      startX = null;
      if (Math.abs(dx) > 40) { slide += dx < 0 ? 1 : -1; showSlide(); }
    });

    const story = $('#story');
    story.querySelector('[data-close]').addEventListener('click', () => story.close());
    story.addEventListener('close', () => clearTimeout(storyTimer));
    story.addEventListener('click', e => { if (!e.target.closest('[data-close]')) openStory(storyIndex + 1); });
    wideQuery.addEventListener('change', render);
    addEventListener('resize', () => { if (viewer.open) showPost(); });
  }

  async function init() {
    wire();
    doc = await Store.load();
    await render();
    showState('profile');
    const params = new URLSearchParams(location.search);
    const url = params.get('url');
    checkService();
    if (url) runCapture(url);
    const imported = params.get('imported');
    if (imported) {
      history.replaceState(null, '', 'profile.html');
      let notes = [];
      try { notes = JSON.parse(sessionStorage.getItem('clearday.importNotes') || '[]'); sessionStorage.removeItem('clearday.importNotes'); } catch { /* none */ }
      toast('Imported ' + imported + '.' + (notes.length ? ' ' + notes[0] : ''));
    }
    if (!Store.persistent) toast('This browser blocks storage, so edits last until you close the tab.');
  }
  init();
})();
