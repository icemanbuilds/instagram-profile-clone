'use strict';
// ZIP reader and Instagram export parser, run in Node (no browser needed for JSON exports).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
globalThis.Zip = require('../public/js/zip.js');
const IgExport = require('../public/js/igexport.js');

const fixture = name => new Blob([fs.readFileSync(path.join(__dirname, 'fixtures', name))]);

test('zip reader lists and inflates entries', async () => {
  const zip = await Zip.open(fixture('instagram-export-synthetic.zip'));
  assert.equal(zip.entries.length, 15);
  const posts = zip.entries.find(e => e.name.endsWith('posts_1.json'));
  assert.equal(posts.method, 8);
  assert.ok(JSON.parse(await zip.text(posts)).length === 5);
  const jpg = zip.entries.find(e => e.name.endsWith('fields.jpg'));
  const bytes = new Uint8Array(await (await zip.read(jpg)).arrayBuffer());
  assert.deepEqual([...bytes.slice(0, 3)], [0xff, 0xd8, 0xff], 'JPEG magic');
});

test('zip reader rejects files that are not ZIPs', async () => {
  await assert.rejects(Zip.open(new Blob(['hello, this is not a zip archive at all'])), /not a ZIP/);
});

test('mojibake from Instagram exports is repaired', () => {
  assert.equal(IgExport.fixText('cafÃ©'), 'café');
  assert.equal(IgExport.fixText('â\u0098\u0080ï¸\u008f'), '☀️');
  assert.equal(IgExport.fixText('plain text'), 'plain text');
  assert.equal(IgExport.fixText('already ok café'), 'already ok café');
});

test('synthetic JSON export becomes a profile with typed posts, newest first', async () => {
  const r = await IgExport.readExport(fixture('instagram-export-synthetic.zip'));
  assert.equal(r.format, 'json');
  assert.equal(r.profile.username, 'clear.day.synthetic');
  assert.equal(r.profile.name, 'Clear Day Café');
  assert.match(r.profile.bio, /not a real account/);
  assert.equal(r.profile.link, 'https://example.com/');
  assert.equal(r.followers, '128');
  assert.equal(r.following, '77');
  assert.ok(r.avatarEntry && r.avatarEntry.name.endsWith('profile_pic.jpg'));
  assert.deepEqual(r.posts.map(p => [p.type, p.media.length]), [['reel', 1], ['carousel', 2], ['video', 1], ['photo', 1], ['carousel', 3], ['photo', 1]]);
  assert.equal(r.posts[4].caption, 'Three looks at the lake, café stop after');
  assert.equal(r.posts[5].caption, 'First light on the ridge ☀️');
  assert.deepEqual(r.notes, []);
});

test('posts_N.json variants: single media with caption on the media item', () => {
  const posts = IgExport.parsePostsJson([{media: [{uri: 'media/posts/a.jpg', title: 'Hi', creation_timestamp: 5}]}, {media: []}]);
  assert.deepEqual(posts, [{uris: ['media/posts/a.jpg'], caption: 'Hi', time: 5}]);
});
