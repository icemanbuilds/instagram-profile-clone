/* Settings: edit posts, profile, highlights; export/import; capture service address. */
(function () {
  'use strict';
  const $ = s => document.querySelector(s);
  let doc = null;
  let editing = -1;
  const TYPE_LABEL = {carousel: 'Carousel', photo: 'Photo', video: 'Video', reel: 'Reel'};

  function toast(message) {
    const t = $('#toast');
    t.textContent = message;
    t.hidden = false;
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => { t.hidden = true; }, 2800);
  }
  async function commit(message) {
    try {
      await Store.save(doc);
      $('#saveState').textContent = message || 'Saved.';
      clearTimeout(commit.timer);
      commit.timer = setTimeout(() => { $('#saveState').textContent = ''; }, 2500);
    } catch (e) {
      toast(e.message || 'Could not save. Storage may be full.');
    }
  }
  async function setImg(img, id) {
    const url = await Store.imageUrl(id);
    if (url) img.src = url; else img.removeAttribute('src');
    return !!url;
  }
  async function storeFiles(files) {
    const ids = [];
    for (const file of files) {
      try { ids.push(await Store.putImage(await Store.prepareUpload(file))); } catch (e) { toast(e.message); }
    }
    return ids;
  }

  // ---------- posts grid ----------
  function renderPosts() {
    const grid = $('#postGrid');
    grid.innerHTML = '';
    $('#postsEmpty').hidden = doc.posts.length > 0;
    doc.posts.forEach((post, i) => {
      const li = document.createElement('li');
      li.className = 'post-card';
      li.id = 'post-' + post.id;
      const thumb = document.createElement('button');
      thumb.type = 'button';
      thumb.className = 'post-thumb';
      thumb.setAttribute('aria-label', 'Edit post ' + (i + 1) + ' (' + TYPE_LABEL[post.type] + ', ' + post.slides.length + (post.slides.length === 1 ? ' photo)' : ' photos)'));
      const img = document.createElement('img');
      img.alt = '';
      img.loading = 'lazy';
      thumb.append(img);
      setImg(img, post.slides[0]);
      const badge = post.type === 'video' ? 'video' : post.type === 'reel' ? 'reel' : post.type === 'carousel' && post.slides.length > 1 ? 'carousel' : '';
      if (badge) thumb.insertAdjacentHTML('beforeend', '<span class="badge">' + Icons.svg(badge) + '</span>');
      if (post.slides.length > 1) thumb.insertAdjacentHTML('beforeend', '<span class="count">1/' + post.slides.length + '</span>');
      thumb.addEventListener('click', () => openEditor(i));

      const meta = document.createElement('div');
      meta.className = 'meta';
      const select = document.createElement('select');
      select.setAttribute('aria-label', 'Type of post ' + (i + 1));
      for (const t of Store.TYPES) select.add(new Option(TYPE_LABEL[t], t, false, post.type === t));
      select.addEventListener('change', () => { post.type = select.value; commit('Post ' + (i + 1) + ' is now a ' + TYPE_LABEL[post.type].toLowerCase() + '.'); renderPosts(); });
      const swap = document.createElement('label');
      swap.className = 'icon-btn';
      swap.title = 'Replace photo';
      swap.innerHTML = Icons.svg('swap') + '<span class="visually-hidden">Replace photo of post ' + (i + 1) + '</span>';
      const file = document.createElement('input');
      file.type = 'file'; file.accept = 'image/*'; file.className = 'visually-hidden';
      swap.append(file);
      file.addEventListener('change', async () => {
        const [id] = await storeFiles(file.files);
        if (id) { post.slides[0] = id; await commit('Photo replaced.'); renderPosts(); }
      });
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'icon-btn';
      del.innerHTML = Icons.svg('trash') + '<span class="visually-hidden">Remove post ' + (i + 1) + '</span>';
      del.addEventListener('click', () => removePost(i));
      meta.append(select, swap, del);

      const cap = document.createElement('p');
      cap.className = 'cap';
      cap.textContent = post.caption || 'No caption';
      li.append(thumb, meta, cap);
      grid.append(li);
    });
  }
  async function removePost(i) {
    const [removed] = doc.posts.splice(i, 1);
    await commit('Post removed.');
    renderPosts();
    toast('Post removed. Undo by importing an export, or add the photo again.');
    return removed;
  }
  async function addPosts(files, asCarousel) {
    const ids = await storeFiles(files);
    if (!ids.length) return;
    const fresh = asCarousel ? [{slides: ids}] : ids.map(id => ({slides: [id]}));
    const posts = fresh.map(f => ({id: Store.uid('post_'), type: Store.DEFAULT_TYPE, caption: '', label: '', slides: f.slides, saved: false, tagged: false}));
    doc.posts.unshift(...posts);
    doc.sample = false;
    await commit(asCarousel ? 'Added a carousel of ' + ids.length + '.' : 'Added ' + ids.length + (ids.length === 1 ? ' post.' : ' posts.'));
    renderPosts();
  }

  // ---------- post editor ----------
  async function openEditor(i) {
    editing = i;
    renderEditor();
    const dlg = $('#editor');
    if (!dlg.open) dlg.showModal();
  }
  function renderEditor() {
    const post = doc.posts[editing];
    if (!post) { $('#editor').close(); return; }
    $('#editorTitle').textContent = 'Edit post ' + (editing + 1);
    $('#editorPos').textContent = 'Post ' + (editing + 1) + ' of ' + doc.posts.length;
    for (const r of document.querySelectorAll('input[name=ptype]')) r.checked = r.value === post.type;
    $('#eCaption').value = post.caption || '';
    $('#eSaved').checked = !!post.saved;
    $('#eTagged').checked = !!post.tagged;
    $('#moveEarlier').disabled = editing === 0;
    $('#moveLater').disabled = editing === doc.posts.length - 1;
    const strip = $('#slideStrip');
    strip.innerHTML = '';
    post.slides.forEach((id, n) => {
      const box = document.createElement('div');
      box.className = 'slide';
      box.innerHTML = '<figure><img alt=""><figcaption></figcaption></figure><div class="tools"></div>';
      box.querySelector('img').alt = 'Photo ' + (n + 1);
      box.querySelector('figcaption').textContent = (n + 1) + '/' + post.slides.length;
      setImg(box.querySelector('img'), id);
      const tools = box.querySelector('.tools');
      const tool = (icon, label, fn, disabled) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.innerHTML = Icons.svg(icon) + '<span class="visually-hidden">' + label + '</span>';
        b.title = label;
        b.disabled = !!disabled;
        b.addEventListener('click', fn);
        tools.append(b);
      };
      tool('left', 'Move photo ' + (n + 1) + ' earlier', () => moveSlide(n, -1), n === 0);
      const swap = document.createElement('label');
      swap.title = 'Replace photo ' + (n + 1);
      swap.innerHTML = Icons.svg('swap') + '<span class="visually-hidden">Replace photo ' + (n + 1) + '</span><input type="file" accept="image/*" class="visually-hidden">';
      swap.querySelector('input').addEventListener('change', async e => {
        const [nid] = await storeFiles(e.target.files);
        if (nid) { post.slides[n] = nid; await commit('Photo replaced.'); renderEditor(); renderPosts(); }
      });
      tools.append(swap);
      tool('trash', 'Remove photo ' + (n + 1), () => removeSlide(n));
      tool('right', 'Move photo ' + (n + 1) + ' later', () => moveSlide(n, 1), n === post.slides.length - 1);
      strip.append(box);
    });
  }
  async function moveSlide(n, delta) {
    const s = doc.posts[editing].slides;
    [s[n], s[n + delta]] = [s[n + delta], s[n]];
    await commit('Photo moved.');
    renderEditor(); renderPosts();
  }
  async function removeSlide(n) {
    const post = doc.posts[editing];
    if (post.slides.length === 1) {
      if (!confirm('This is the only photo in the post. Delete the whole post?')) return;
      await removePost(editing);
      $('#editor').close();
      return;
    }
    post.slides.splice(n, 1);
    await commit('Photo removed.');
    renderEditor(); renderPosts();
  }
  async function movePost(delta) {
    const j = editing + delta;
    if (j < 0 || j >= doc.posts.length) return;
    [doc.posts[editing], doc.posts[j]] = [doc.posts[j], doc.posts[editing]];
    editing = j;
    await commit('Post moved to position ' + (j + 1) + '.');
    renderEditor(); renderPosts();
  }

  // ---------- profile ----------
  async function renderProfile() {
    const p = doc.profile;
    $('#fUsername').value = p.username || '';
    $('#fName').value = p.name || '';
    $('#fBio').value = p.bio || '';
    $('#fLink').value = p.link || '';
    $('#fFollowers').value = p.followers || '';
    $('#fFollowing').value = p.following || '';
    $('#showHeader').checked = p.showHeader !== false;
    const a = await setImg($('#avatarPreview'), p.avatar);
    $('#avatarPreview').hidden = !a; $('#avatarNone').hidden = a; $('#avatarRemove').disabled = !a;
    const h = await setImg($('#headerPreview'), p.header);
    $('#headerPreview').hidden = !h; $('#headerNone').hidden = h; $('#headerRemove').disabled = !h;
  }
  function wireProfile() {
    const fields = {fUsername: 'username', fName: 'name', fBio: 'bio', fLink: 'link', fFollowers: 'followers', fFollowing: 'following'};
    for (const [id, key] of Object.entries(fields)) {
      $('#' + id).addEventListener('change', e => {
        let v = e.target.value.trim();
        if (key === 'username') v = v.replace(/^@/, '').replace(/\s+/g, '.') || 'profile';
        if ((key === 'followers' || key === 'following') && v && !/^[\d.,]+\s*[kKmM]?$/.test(v)) { toast('Use a number, like 1200 or 12.5K.'); e.target.value = doc.profile[key]; return; }
        if (key === 'link' && v && !/^https?:\/\//.test(v)) v = 'https://' + v;
        doc.profile[key] = v;
        e.target.value = v;
        commit();
      });
    }
    $('#profileForm').addEventListener('submit', e => e.preventDefault());
    $('#showHeader').addEventListener('change', e => { doc.profile.showHeader = e.target.checked; commit(); });
    const media = (inputId, key, removeId, extra) => {
      $(inputId).addEventListener('change', async e => {
        const [id] = await storeFiles(e.target.files);
        e.target.value = '';
        if (!id) return;
        doc.profile[key] = id;
        if (extra) doc.profile[extra] = null;
        await commit('Replaced.');
        renderProfile();
      });
      $(removeId).addEventListener('click', async () => {
        doc.profile[key] = null;
        if (extra) doc.profile[extra] = null;
        await commit('Removed.');
        renderProfile();
      });
    };
    media('#avatarFile', 'avatar', '#avatarRemove');
    media('#headerFile', 'header', '#headerRemove', 'wideHeader');
  }

  // ---------- highlights ----------
  function renderHighlights() {
    const list = $('#hlList');
    list.innerHTML = '';
    doc.highlights.forEach((h, i) => {
      const li = document.createElement('li');
      li.className = 'hl-item';
      li.innerHTML = '<img alt=""><input type="text" maxlength="40"><label class="icon-btn"><input type="file" accept="image/*" class="visually-hidden"></label><button type="button" class="icon-btn"></button>';
      setImg(li.querySelector('img'), h.cover);
      const name = li.querySelector('input[type=text]');
      name.value = h.label;
      name.setAttribute('aria-label', 'Name of highlight ' + (i + 1));
      name.addEventListener('change', () => { h.label = name.value.trim() || 'Highlight'; name.value = h.label; commit(); });
      const swap = li.querySelector('label');
      swap.insertAdjacentHTML('afterbegin', Icons.svg('swap') + '<span class="visually-hidden">Replace cover of ' + h.label + '</span>');
      swap.querySelector('input').addEventListener('change', async e => {
        const [id] = await storeFiles(e.target.files);
        if (id) { h.cover = id; await commit('Cover replaced.'); renderHighlights(); }
      });
      const del = li.querySelector('button');
      del.innerHTML = Icons.svg('trash') + '<span class="visually-hidden">Remove highlight ' + h.label + '</span>';
      del.addEventListener('click', async () => { doc.highlights.splice(i, 1); await commit('Highlight removed.'); renderHighlights(); });
      list.append(li);
    });
  }

  // ---------- capture service ----------
  async function testService() {
    const status = $('#serviceStatus');
    status.className = 'service-status';
    status.textContent = 'Checking ' + (Api.base() || location.origin) + ' …';
    const h = await Api.health();
    status.className = 'service-status ' + (h.ok ? 'ok' : 'bad');
    status.textContent = h.ok ? 'Connected to ' + (Api.base() || location.origin) + ' (version ' + h.version + ').' : h.error + ' Uploads and editing still work.';
  }

  function wire() {
    $('#addSeparate').addEventListener('change', e => { addPosts(e.target.files, false); e.target.value = ''; });
    $('#addCarousel').addEventListener('change', e => { addPosts(e.target.files, true); e.target.value = ''; });
    for (const r of document.querySelectorAll('input[name=ptype]')) r.addEventListener('change', () => {
      doc.posts[editing].type = r.value;
      commit('Now a ' + TYPE_LABEL[r.value].toLowerCase() + '.');
      renderPosts();
    });
    $('#eCaption').addEventListener('change', e => { doc.posts[editing].caption = e.target.value; commit(); renderPosts(); });
    $('#eSaved').addEventListener('change', e => { doc.posts[editing].saved = e.target.checked; commit(); });
    $('#eTagged').addEventListener('change', e => { doc.posts[editing].tagged = e.target.checked; commit(); });
    $('#slideAdd').addEventListener('change', async e => {
      const ids = await storeFiles(e.target.files);
      e.target.value = '';
      if (!ids.length) return;
      doc.posts[editing].slides.push(...ids);
      await commit('Added ' + ids.length + (ids.length === 1 ? ' photo.' : ' photos.'));
      renderEditor(); renderPosts();
    });
    $('#moveEarlier').addEventListener('click', () => movePost(-1));
    $('#moveLater').addEventListener('click', () => movePost(1));
    $('#deletePost').addEventListener('click', async () => {
      if (!confirm('Delete this post and its photos?')) return;
      await removePost(editing);
      $('#editor').close();
    });
    $('#editor').addEventListener('close', () => {
      // Pick up a caption typed but not yet blurred.
      const post = doc.posts[editing];
      if (post && $('#eCaption').value !== post.caption) { post.caption = $('#eCaption').value; commit(); renderPosts(); }
    });

    $('#hlAdd').addEventListener('change', async e => {
      const [id] = await storeFiles(e.target.files);
      e.target.value = '';
      if (!id) return;
      doc.highlights.push({id: Store.uid('hl_'), label: 'Highlight', cover: id});
      await commit('Highlight added. Give it a name.');
      renderHighlights();
      $('#hlList li:last-child input[type=text]').select();
    });

    $('#exportBtn').addEventListener('click', async () => {
      const blob = await Store.exportSetup();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'clearday-setup-' + new Date().toISOString().slice(0, 10) + '.json';
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      toast('Exported ' + doc.posts.length + ' posts to ' + a.download + '.');
    });
    $('#importFile').addEventListener('change', async e => {
      const file = e.target.files[0];
      e.target.value = '';
      if (!file) return;
      if (!confirm('Importing replaces the posts in this browser. Continue?')) return;
      try { doc = await Store.importSetup(file); renderAll(); toast('Imported ' + doc.posts.length + ' posts.'); } catch (err) { toast(err.message); }
    });
    $('#resetBtn').addEventListener('click', async () => {
      if (!confirm('Replace everything with the sample profile? Export first if you want to keep your posts.')) return;
      doc = await Store.reset(); renderAll(); toast('Sample profile restored.');
    });
    $('#clearBtn').addEventListener('click', async () => {
      if (!confirm('Remove every post? Export first if you want to keep them.')) return;
      doc.posts = []; doc.highlights = []; doc.sample = false;
      await commit('All posts removed.'); renderAll();
    });

    $('#fEndpoint').value = Store.readPrefs().endpoint || '';
    $('#serviceForm').addEventListener('submit', e => {
      e.preventDefault();
      let v = $('#fEndpoint').value.trim();
      if (v && !/^https?:\/\//.test(v)) v = 'https://' + v;
      if (v) { try { v = new URL(v).origin; } catch { toast('That is not a web address.'); return; } }
      $('#fEndpoint').value = v;
      Store.writePrefs({endpoint: v});
      testService();
    });

    addEventListener('scroll', () => $('.bar').classList.toggle('scrolled', scrollY > 4), {passive: true});
  }

  function renderAll() {
    renderPosts();
    renderProfile();
    renderHighlights();
  }

  async function init() {
    doc = await Store.load();
    wireProfile();
    wire();
    renderAll();
    $('#storageWarning').hidden = Store.persistent;
    testService();
    const hash = decodeURIComponent(location.hash.slice(1));
    if (hash.startsWith('post-')) {
      const i = doc.posts.findIndex(p => p.id === hash.slice(5));
      if (i >= 0) openEditor(i);
    } else if (hash === 'add') {
      document.getElementById('posts').scrollIntoView();
    }
  }
  init();
})();
