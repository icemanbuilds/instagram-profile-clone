/* Reads an Instagram "Download your information" export (JSON or HTML) from a
   ZIP entirely in the browser and turns it into a Clearday workspace.
   Known layouts (both handled):
     your_instagram_activity/content/posts_1.json   (current)
     content/posts_1.json                          (older)
     personal_information/personal_information/personal_information.json
     account_information/personal_information.json  (older)
     your_instagram_activity/content/reels.json or content/reels.json
     connections/followers_and_following/followers_1.json, following.json
   Media paths inside those files ("media/posts/2024..."), resolved against the
   archive root or the folder that holds them. */
(function (root) {
  'use strict';

  // Instagram writes UTF-8 bytes as \u00XX escapes ("cafÃ©"); undo that when it is valid UTF-8.
  function fixText(value) {
    if (typeof value !== 'string' || !/[\u0080-ÿ]/.test(value) || /[^\u0000-ÿ]/.test(value)) return value || '';
    try {
      const bytes = Uint8Array.from(value, c => c.charCodeAt(0));
      return new TextDecoder('utf-8', {fatal: true}).decode(bytes);
    } catch { return value; }
  }

  const VIDEO = /\.(mp4|mov|m4v|webm)$/i;
  const IMAGE = /\.(jpe?g|png|webp|gif|heic|avif)$/i;
  const typeOf = path => /\.png$/i.test(path) ? 'image/png' : /\.webp$/i.test(path) ? 'image/webp' : /\.gif$/i.test(path) ? 'image/gif'
    : /\.heic$/i.test(path) ? 'image/heic' : /\.avif$/i.test(path) ? 'image/avif' : VIDEO.test(path) ? 'video/mp4' : 'image/jpeg';

  function findEntry(index, wanted) {
    return wanted.map(w => index.get(w)).find(Boolean) || null;
  }
  function endsWith(index, suffixes) {
    for (const [name, entry] of index) if (suffixes.some(s => name === s || name.endsWith('/' + s))) return entry;
    return null;
  }
  // A media uri is relative to the archive root; exports split into parts or
  // re-zipped by users can add a top folder, so match by suffix as a fallback.
  function resolveMedia(index, uri) {
    if (!uri || /^https?:/i.test(uri)) return null;
    const clean = uri.replace(/^\.?\//, '');
    if (index.has(clean)) return index.get(clean);
    for (const [name, entry] of index) if (name.endsWith('/' + clean)) return entry;
    const base = clean.split('/').pop();
    for (const [name, entry] of index) if (name.split('/').pop() === base) return entry;
    return null;
  }

  function stringMap(obj, key) {
    const v = obj && obj.string_map_data && obj.string_map_data[key];
    return v ? fixText(v.value || '') : '';
  }

  function parsePostsJson(data) {
    const list = Array.isArray(data) ? data : (data && (data.ig_posts || data.posts)) || [];
    return list.map(p => {
      const media = (p.media || []).filter(m => m && m.uri);
      const caption = fixText(p.title || (media[0] && media[0].title) || '');
      const time = p.creation_timestamp || (media[0] && media[0].creation_timestamp) || 0;
      return {uris: media.map(m => m.uri), caption, time};
    }).filter(p => p.uris.length);
  }
  function parseReelsJson(data) {
    const list = (data && (data.ig_reels_media || data.reels)) || (Array.isArray(data) ? data : []);
    return list.map(r => {
      const media = (r.media || [r]).filter(m => m && m.uri);
      return {uris: media.map(m => m.uri), caption: fixText((media[0] && media[0].title) || r.title || ''), time: (media[0] && media[0].creation_timestamp) || 0, reel: true};
    }).filter(p => p.uris.length);
  }
  // HTML exports: each post is a block holding media links and a caption div.
  function parsePostsHtml(html, DOMParserImpl) {
    const doc = new DOMParserImpl().parseFromString(html, 'text/html');
    const mediaOf = el => [...el.querySelectorAll('img[src],video[src],a[href]')]
      .map(m => m.getAttribute('src') || m.getAttribute('href'))
      .filter(u => u && /(^|\/)media\//.test(u) && (IMAGE.test(u) || VIDEO.test(u)));
    const blocks = [];
    const seen = new Set();
    for (const el of doc.querySelectorAll('[class*="uiBox"], .pam, article, main > div')) {
      const uris = [...new Set(mediaOf(el))];
      if (!uris.length || uris.some(u => seen.has(u))) continue;
      // Skip wrappers that contain several post blocks.
      if (el.querySelectorAll('[class*="uiBox"], .pam, article').length > 0 && uris.length > 10) continue;
      uris.forEach(u => seen.add(u));
      const captionEl = [...el.querySelectorAll('div,h2,p')].find(d => !d.querySelector('img,video,a,div') && d.textContent.trim() && !/^\w{3} \d{1,2}, \d{4}/.test(d.textContent.trim()));
      const dateText = [...el.querySelectorAll('div')].map(d => d.textContent.trim()).find(t => /^\w{3} \d{1,2}, \d{4}/.test(t));
      blocks.push({uris, caption: captionEl ? captionEl.textContent.trim() : '', time: dateText ? Date.parse(dateText.replace(/(\d)(am|pm)/i, '$1 $2')) / 1000 || 0 : 0});
    }
    return blocks;
  }

  async function count(zip, entry) {
    if (!entry) return '';
    try {
      const data = JSON.parse(await zip.text(entry));
      const list = Array.isArray(data) ? data : Object.values(data).find(Array.isArray) || [];
      return String(list.length);
    } catch { return ''; }
  }

  // Returns a plain description; the caller stores images and builds the doc.
  async function readExport(file, {DOMParserImpl = root.DOMParser} = {}) {
    const zip = await root.Zip.open(file);
    const index = new Map(zip.entries.map(e => [e.name.replace(/\\/g, '/'), e]));
    const notes = [];

    let profile = {username: '', name: '', bio: '', link: '', avatarUri: ''};
    const personal = endsWith(index, ['personal_information/personal_information.json', 'account_information/personal_information.json', 'personal_information.json']);
    if (personal) {
      try {
        const data = JSON.parse(await zip.text(personal));
        const user = (data.profile_user || [])[0] || data;
        profile = {
          username: stringMap(user, 'Username'), name: stringMap(user, 'Name'), bio: stringMap(user, 'Bio'), link: stringMap(user, 'Website'),
          avatarUri: user.media_map_data && user.media_map_data['Profile Photo'] ? user.media_map_data['Profile Photo'].uri : ''
        };
      } catch { notes.push('Profile details could not be read.'); }
    } else notes.push('No profile file found; username and bio are empty.');

    let posts = [];
    const jsonParts = [...index.keys()].filter(n => /(^|\/)(content\/)?posts_\d+\.json$/.test(n)).sort();
    const htmlParts = [...index.keys()].filter(n => /(^|\/)(content\/)?posts_\d+\.html$/.test(n)).sort();
    for (const name of jsonParts) {
      try { posts.push(...parsePostsJson(JSON.parse(await zip.text(index.get(name))))); } catch { notes.push(name + ' could not be read.'); }
    }
    if (!jsonParts.length && htmlParts.length) {
      if (!DOMParserImpl) throw Error('This export is in HTML format, which needs a browser to read.');
      for (const name of htmlParts) posts.push(...parsePostsHtml(await zip.text(index.get(name)), DOMParserImpl));
    }
    const reelsEntry = endsWith(index, ['content/reels.json', 'reels.json']);
    if (reelsEntry) {
      try { posts.push(...parseReelsJson(JSON.parse(await zip.text(reelsEntry)))); } catch { notes.push('Reels could not be read.'); }
    }
    if (!posts.length) {
      // Last resort: the media/posts folder itself, one post per file.
      const files = [...index.keys()].filter(n => /(^|\/)media\/(posts|reels)\//.test(n) && (IMAGE.test(n) || VIDEO.test(n)));
      posts = files.map(n => ({uris: [n], caption: '', time: 0, reel: /\/reels\//.test(n)}));
      if (files.length) notes.push('No post list found; each file in media/posts became a post.');
    }
    posts.sort((a, b) => b.time - a.time);

    const followers = await count(zip, endsWith(index, ['followers_and_following/followers_1.json', 'followers_1.json']));
    const following = await count(zip, endsWith(index, ['followers_and_following/following.json', 'following.json']));

    const missing = [];
    const resolved = posts.map(p => {
      const entries = p.uris.map(u => {
        const e = resolveMedia(index, u);
        if (!e) missing.push(u);
        return e ? {entry: e, uri: u, video: VIDEO.test(u), type: typeOf(u)} : null;
      }).filter(Boolean);
      const allVideo = entries.length > 0 && entries.every(x => x.video);
      return {
        caption: p.caption, time: p.time, media: entries,
        type: p.reel ? 'reel' : entries.length > 1 ? 'carousel' : allVideo ? 'video' : 'photo'
      };
    }).filter(p => p.media.length);
    if (missing.length) notes.push(missing.length + ' media file(s) listed in the export were not in the ZIP. Exports can come in several parts; import the part that holds the media folder.');

    return {
      zip, profile, posts: resolved, followers, following, notes,
      avatarEntry: profile.avatarUri ? resolveMedia(index, profile.avatarUri) : null,
      format: jsonParts.length ? 'json' : htmlParts.length ? 'html' : 'media-only'
    };
  }

  const api = {readExport, fixText, parsePostsJson, parseReelsJson, parsePostsHtml};
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.IgExport = api;
})(typeof window !== 'undefined' ? window : globalThis);
