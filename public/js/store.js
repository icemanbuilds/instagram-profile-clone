/* Browser-local workspace: photos in IndexedDB, small preferences in localStorage.
   Nothing here talks to a server. */
(function () {
  'use strict';
  const DB_NAME = 'clearday';
  const DB_VERSION = 1;
  const PREFS_KEY = 'clearday.prefs.v1';
  const TYPES = ['carousel', 'photo', 'video', 'reel'];
  const DEFAULT_TYPE = 'carousel';

  let dbPromise = null;
  const memory = {doc: null, images: new Map()};   // fallback when IndexedDB is blocked
  let usingMemory = false;

  function openDb() {
    if (!dbPromise) {
      dbPromise = new Promise((resolve, reject) => {
        if (!('indexedDB' in window)) return reject(Error('IndexedDB unavailable'));
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          req.result.createObjectStore('docs');
          req.result.createObjectStore('images');
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
        req.onblocked = () => reject(Error('IndexedDB blocked'));
      }).catch(error => { usingMemory = true; throw error; });
    }
    return dbPromise;
  }

  function tx(stores, mode, work) {
    return openDb().then(db => new Promise((resolve, reject) => {
      const t = db.transaction(stores, mode);
      let result;
      Promise.resolve(work(t)).then(r => { result = r; });
      t.oncomplete = () => resolve(result);
      t.onabort = t.onerror = () => reject(t.error || Error('Storage is full. Export your setup, then remove some photos.'));
    }));
  }
  function reqValue(req) {
    return new Promise((resolve, reject) => { req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); });
  }

  function uid(prefix) {
    const rand = crypto.getRandomValues(new Uint32Array(2));
    return prefix + Date.now().toString(36) + rand[0].toString(36) + rand[1].toString(36);
  }

  // ---- prefs (localStorage, wrapped: private windows may throw) ----
  function readPrefs() {
    try { return JSON.parse(localStorage.getItem(PREFS_KEY)) || {}; } catch { return {}; }
  }
  function writePrefs(change) {
    const next = Object.assign(readPrefs(), change);
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(next)); } catch { /* not persisted */ }
    return next;
  }

  // ---- images ----
  async function putImage(blob, id) {
    id = id || uid('img_');
    if (usingMemory) { memory.images.set(id, blob); return id; }
    try {
      await tx(['images'], 'readwrite', t => { t.objectStore('images').put(blob, id); });
    } catch {
      usingMemory = true; memory.images.set(id, blob);
    }
    return id;
  }
  async function getImage(id) {
    if (!id) return null;
    if (memory.images.has(id)) return memory.images.get(id);
    if (usingMemory) return null;
    try { return await tx(['images'], 'readonly', t => reqValue(t.objectStore('images').get(id))); } catch { return null; }
  }
  const urlCache = new Map();
  async function imageUrl(id) {
    if (!id) return '';
    if (id.startsWith('sample:')) return 'img/sample/' + id.slice(7) + '.jpg';
    // Links kept by the bookmarklet when a picture could not be copied (they expire).
    if (id.startsWith('remote:')) return id.slice(7);
    if (urlCache.has(id)) return urlCache.get(id);
    const blob = await getImage(id);
    if (!blob) return '';
    const url = URL.createObjectURL(blob);
    urlCache.set(id, url);
    return url;
  }
  async function dataUrlToBlob(dataUrl) {
    return (await fetch(dataUrl)).blob();
  }
  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = () => reject(r.error);
      r.readAsDataURL(blob);
    });
  }
  // Downscale large uploads so a phone's storage quota lasts.
  async function prepareUpload(file, maxSide = 1440) {
    if (!/^image\//.test(file.type)) throw Error(file.name + ' is not an image.');
    if (file.type === 'image/gif' || file.type === 'image/svg+xml') return file;
    const bitmap = await createImageBitmap(file).catch(() => null);
    if (!bitmap) return file;
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.size < 1.5e6) return file;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return new Promise(resolve => canvas.toBlob(b => resolve(b || file), 'image/jpeg', .86));
  }

  // ---- the workspace document ----
  function sampleDoc() {
    const captions = [
      'First light over the ridge, before the valley wakes up.',
      'The lake holds the whole sky this morning.',
      'Clouds stacking up over the hills by noon.',
      'Long shadows on the meadow path.',
      'A field of sunflowers turning east.',
      'Harbour, low tide, late afternoon.',
      'The last orange band before dusk.',
      'Fog lifting off the river.',
      'Clear sky, one kite, a lot of wind.'
    ];
    const posts = captions.map((caption, i) => ({
      id: 'sample-' + (i + 1), type: i === 2 ? 'reel' : DEFAULT_TYPE, caption, label: caption.split(',')[0],
      slides: i % 3 === 0 ? ['sample:' + (i + 1), 'sample:' + (((i + 4) % 9) + 1)] : ['sample:' + (i + 1)],
      saved: false, tagged: false
    }));
    return {
      version: 2, sample: true,
      source: {url: '', mode: 'sample', capturedAt: ''},
      profile: {username: 'clear.day.sample', name: 'Sample profile', bio: 'Drawn skies for trying the editor.\nReplace these with your own photos.',
        link: '', followers: '', following: '', avatar: 'sample:1', header: null, wideHeader: null, showHeader: true, background: '#ffffff'},
      posts,
      highlights: [
        {id: 'h1', label: 'Mornings', cover: 'sample:1'},
        {id: 'h2', label: 'Water', cover: 'sample:6'},
        {id: 'h3', label: 'Fields', cover: 'sample:5'}
      ]
    };
  }

  async function load() {
    if (!usingMemory) {
      try {
        const doc = await tx(['docs'], 'readonly', t => reqValue(t.objectStore('docs').get('current')));
        if (doc) return normalise(doc);
      } catch { usingMemory = true; }
    }
    return normalise(memory.doc ? structuredClone(memory.doc) : sampleDoc());
  }

  function normalise(doc) {
    doc.posts = (doc.posts || []).filter(p => p && Array.isArray(p.slides) && p.slides.length);
    for (const p of doc.posts) {
      if (!TYPES.includes(p.type)) p.type = DEFAULT_TYPE;
      p.caption = p.caption || '';
      p.id = p.id || uid('post_');
    }
    doc.highlights = doc.highlights || [];
    doc.profile = Object.assign({username: 'profile', name: '', bio: '', link: '', followers: '', following: '', avatar: null, header: null, wideHeader: null, showHeader: true}, doc.profile);
    return doc;
  }

  const listeners = new Set();
  // Images still needed by something outside the doc (an undo step) are kept.
  const held = new Set();
  function hold(ids) { held.clear(); for (const id of ids) held.add(id); }
  async function save(doc) {
    doc.updatedAt = new Date().toISOString();
    memory.doc = structuredClone(doc);
    if (!usingMemory) {
      try { await tx(['docs'], 'readwrite', t => { t.objectStore('docs').put(doc, 'current'); }); } catch { usingMemory = true; }
    }
    for (const fn of listeners) fn(doc);
    await collectGarbage(doc).catch(() => {});
    return doc;
  }
  function onSave(fn) { listeners.add(fn); return () => listeners.delete(fn); }

  function referencedImages(doc) {
    const ids = new Set();
    const p = doc.profile;
    for (const id of [p.avatar, p.header, p.wideHeader]) if (id) ids.add(id);
    for (const post of doc.posts) for (const s of post.slides) ids.add(s);
    for (const h of doc.highlights || []) if (h.cover) ids.add(h.cover);
    return ids;
  }
  async function collectGarbage(doc) {
    const keep = referencedImages(doc);
    for (const id of held) keep.add(id);
    for (const id of [...memory.images.keys()]) if (!keep.has(id)) memory.images.delete(id);
    if (usingMemory) return;
    const keys = await tx(['images'], 'readonly', t => reqValue(t.objectStore('images').getAllKeys()));
    const stale = keys.filter(k => !keep.has(k));
    if (stale.length) await tx(['images'], 'readwrite', t => { for (const k of stale) t.objectStore('images').delete(k); });
    for (const k of stale) { if (urlCache.has(k)) { URL.revokeObjectURL(urlCache.get(k)); urlCache.delete(k); } }
  }

  async function reset() {
    memory.doc = null;
    return save(sampleDoc());
  }

  // ---- export / import as one JSON file with embedded images ----
  async function exportSetup() {
    const doc = await load();
    const images = {};
    for (const id of referencedImages(doc)) {
      if (id.startsWith('sample:') || id.startsWith('remote:')) continue;
      const blob = await getImage(id);
      if (blob) images[id] = await blobToDataUrl(blob);
    }
    return new Blob([JSON.stringify({format: 'clearday-setup', version: 2, exportedAt: new Date().toISOString(), doc, images})], {type: 'application/json'});
  }
  async function importSetup(file) {
    let data;
    try { data = JSON.parse(await file.text()); } catch { throw Error('That file is not a Clearday setup (it is not JSON).'); }
    if (!data || data.format !== 'clearday-setup' || !data.doc) throw Error('That file is not a Clearday setup export.');
    for (const [id, url] of Object.entries(data.images || {})) {
      if (typeof url !== 'string' || !/^data:image\/(png|jpeg|gif|webp|svg\+xml|x-icon|vnd\.microsoft\.icon);base64,/.test(url)) continue;
      await putImage(await dataUrlToBlob(url), id);
    }
    return save(normalise(data.doc));
  }

  // ---- turn a capture response into a workspace ----
  async function fromCapture(result) {
    const store = async src => src ? putImage(await dataUrlToBlob(src)) : null;
    const posts = [];
    for (const p of result.posts || []) {
      const slides = [];
      for (const s of p.slides) slides.push(await store(s));
      posts.push({id: uid('post_'), type: DEFAULT_TYPE, caption: p.caption || p.label || '', label: p.label || '', slides, saved: false, tagged: false});
    }
    const highlights = (result.highlights || []).filter(h => posts[h.post]).map(h => ({id: uid('hl_'), label: h.label, cover: posts[h.post].slides[0]}));
    return {
      version: 2, sample: false,
      source: {url: result.url, mode: result.mode, capturedAt: new Date().toISOString()},
      profile: {
        username: result.username, name: result.name || '', bio: result.bio || '', link: result.url, followers: '', following: '',
        avatar: await store(result.avatar), header: await store(result.header && result.header.src),
        wideHeader: await store(result.wideHeader && result.wideHeader.src), showHeader: true, background: result.background || '#ffffff'
      },
      posts, highlights
    };
  }

  window.Store = {TYPES, DEFAULT_TYPE, load, save, hold, referencedImages, onSave, reset, putImage, getImage, imageUrl, prepareUpload, uid,
    exportSetup, importSetup, fromCapture, readPrefs, writePrefs, sampleDoc, get persistent() { return !usingMemory; }};
})();
