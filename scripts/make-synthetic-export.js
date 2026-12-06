/* Builds synthetic Instagram "Download your information" exports for tests:
     tests/fixtures/instagram-export-synthetic.zip       (JSON layout, current folders)
     tests/fixtures/instagram-export-synthetic-html.zip  (HTML layout, older folders)
   The layout follows Instagram's documented export structure. It is NOT a real
   export; all names, captions and images are made up (images are scaled copies
   of the project's own drawn samples, the video is an ffmpeg test pattern).
   Run: node scripts/make-synthetic-export.js   (needs ffmpeg) */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const {execFileSync} = require('node:child_process');

const root = path.join(__dirname, '..');
const out = path.join(root, 'tests', 'fixtures');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'igexport-'));

// ---- tiny ZIP writer (stored + deflate, no ZIP64) ----
const crcTable = Array.from({length: 256}, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = buf => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function zip(files) {
  const locals = [], centrals = [];
  let offset = 0;
  for (const [name, data] of files) {
    const raw = Buffer.isBuffer(data) ? data : Buffer.from(data);
    const deflate = !/\.(jpg|mp4)$/.test(name);
    const body = deflate ? zlib.deflateRawSync(raw) : raw;
    const nameBuf = Buffer.from(name);
    const crc = crc32(raw);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x800, 6); local.writeUInt16LE(deflate ? 8 : 0, 8);
    local.writeUInt32LE(crc, 14); local.writeUInt32LE(body.length, 18); local.writeUInt32LE(raw.length, 22); local.writeUInt16LE(nameBuf.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(0x800, 8);
    central.writeUInt16LE(deflate ? 8 : 0, 10); central.writeUInt32LE(crc, 16); central.writeUInt32LE(body.length, 20); central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(nameBuf.length, 28); central.writeUInt32LE(offset, 42);
    locals.push(local, nameBuf, body);
    centrals.push(central, nameBuf);
    offset += 30 + nameBuf.length + body.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

// Instagram escapes UTF-8 bytes one by one; reproduce that in the JSON text.
const mojibake = s => Buffer.from(s, 'utf8').toString('latin1');
const json = v => JSON.stringify(v, null, 2).replace(/[\u0080-ÿ]/g, c => '\\u00' + c.charCodeAt(0).toString(16).padStart(2, '0'));

function jpeg(sample, w = 360) {
  const file = path.join(tmp, `s${sample}-${w}.jpg`);
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', path.join(root, 'public/img/sample', sample + '.jpg'), '-vf', `scale=${w}:-2`, '-q:v', '6', file]);
  return fs.readFileSync(file);
}
function video() {
  const file = path.join(tmp, 'clip.mp4');
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=360x640:rate=15:duration=1', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', file]);
  return fs.readFileSync(file);
}

const t0 = 1764500000;   // late November 2025
const posts = [
  {media: [{uri: 'media/posts/202511/first_light.jpg', sample: 1}], caption: 'First light on the ridge ☀️', t: t0},
  {media: [{uri: 'media/posts/202511/lake_a.jpg', sample: 2}, {uri: 'media/posts/202511/lake_b.jpg', sample: 6}, {uri: 'media/posts/202511/lake_c.jpg', sample: 8}], caption: 'Three looks at the lake, café stop after', t: t0 + 86400},
  {media: [{uri: 'media/posts/202511/fields.jpg', sample: 5}], caption: 'Sunflowers facing east', t: t0 + 2 * 86400},
  {media: [{uri: 'media/posts/202512/dusk_clip.mp4', video: true}], caption: 'Ten seconds of dusk', t: t0 + 3 * 86400},
  {media: [{uri: 'media/posts/202512/kite.jpg', sample: 9}, {uri: 'media/posts/202512/hills.jpg', sample: 3}], caption: 'Windy day, one kite', t: t0 + 4 * 86400}
];
const reels = [{uri: 'media/reels/202512/reel_clip.mp4', caption: 'Reel: clouds rolling in', t: t0 + 5 * 86400}];
const clip = video();
const mediaFiles = [];
for (const p of posts) for (const m of p.media) mediaFiles.push([m.uri, m.video ? clip : jpeg(m.sample)]);
mediaFiles.push([reels[0].uri, clip]);
mediaFiles.push(['media/profile/202501/profile_pic.jpg', jpeg(4, 320)]);

const personal = {profile_user: [{
  media_map_data: {'Profile Photo': {uri: 'media/profile/202501/profile_pic.jpg', creation_timestamp: t0 - 9e6, title: ''}},
  string_map_data: {
    Email: {href: '', value: 'synthetic@example.invalid', timestamp: 0},
    Name: {href: '', value: mojibake('Clear Day Café'), timestamp: 0},
    Username: {href: '', value: 'clear.day.synthetic', timestamp: 0},
    Bio: {href: '', value: mojibake('Synthetic export for tests, not a real account.\nSkies, fields, water.'), timestamp: 0},
    Website: {href: '', value: 'https://example.com/', timestamp: 0},
    Gender: {href: '', value: 'prefer not to say', timestamp: 0}
  }
}]};
const postsJson = posts.map(p => p.media.length > 1
  ? {media: p.media.map(m => ({uri: m.uri, creation_timestamp: p.t, media_metadata: {}, title: ''})), title: mojibake(p.caption), creation_timestamp: p.t}
  : {media: [{uri: p.media[0].uri, creation_timestamp: p.t, media_metadata: {}, title: mojibake(p.caption)}]});
const reelsJson = {ig_reels_media: reels.map(r => ({media: [{uri: r.uri, creation_timestamp: r.t, media_metadata: {}, title: mojibake(r.caption)}]}))};
const followers = Array.from({length: 128}, (_, i) => ({title: '', media_list_data: [], string_list_data: [{href: 'https://www.instagram.com/synthetic' + i, value: 'synthetic' + i, timestamp: t0}]}));
const following = {relationships_following: Array.from({length: 77}, (_, i) => ({title: '', string_list_data: [{href: '', value: 'f' + i, timestamp: t0}]}))};

fs.writeFileSync(path.join(out, 'instagram-export-synthetic.zip'), zip([
  ['personal_information/personal_information/personal_information.json', json(personal)],
  ['your_instagram_activity/content/posts_1.json', json(postsJson)],
  ['your_instagram_activity/content/reels.json', json(reelsJson)],
  ['connections/followers_and_following/followers_1.json', json(followers)],
  ['connections/followers_and_following/following.json', json(following)],
  ...mediaFiles
]));

// Older HTML layout: content/posts_1.html with one block per post.
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const date = t => new Date(t * 1000).toLocaleString('en-US', {month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'UTC'}).replace(' at ', ' ');
const html = `<html><head><meta charset="utf-8"><title>Posts</title></head><body><div class="_a705"><main class="_a706" role="main">
${posts.map(p => `<div class="pam _3-95 _2ph- _a6-g uiBoxWhite noborder"><h2 class="_3-95 _2pim _a6-h _a6-i">${esc(p.caption)}</h2><div class="_3-95 _a6-p"><div>${p.media.map(m => m.video
    ? `<div><a target="_blank" href="${m.uri}"><video src="${m.uri}" controls="1"></video></a></div>`
    : `<div><a target="_blank" href="${m.uri}"><img src="${m.uri}" class="_a6_o _3-96"></a></div>`).join('')}</div></div><div class="_3-94 _a6-o">${date(p.t)}</div></div>`).join('\n')}
</main></div></body></html>`;
fs.writeFileSync(path.join(out, 'instagram-export-synthetic-html.zip'), zip([
  ['account_information/personal_information.json', json(personal)],
  ['content/posts_1.html', html],
  ...mediaFiles.filter(([n]) => !n.startsWith('media/reels'))
]));
fs.rmSync(tmp, {recursive: true, force: true});
for (const f of ['instagram-export-synthetic.zip', 'instagram-export-synthetic-html.zip']) console.log(f, fs.statSync(path.join(out, f)).size, 'bytes');
