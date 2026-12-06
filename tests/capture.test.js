'use strict';
// Renders the bundled fixture article in headless Chromium. Skipped when no browser is installed.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {capture, closeBrowser} = require('../server/capture');
const {fixtureReader, FIXTURE_URL} = require('./fixture-reader');

const browser = process.env.CHROMIUM_PATH || '/usr/bin/chromium';
const skip = fs.existsSync(browser) ? false : 'no Chromium at ' + browser;

function jpegSize(dataUrl) {
  const b = Buffer.from(dataUrl.split(',')[1], 'base64');
  for (let i = 2; i < b.length;) {
    const marker = b[i + 1], len = b.readUInt16BE(i + 2);
    if (marker >= 0xc0 && marker <= 0xc3) return {h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7)};
    i += 2 + len;
  }
  throw Error('no SOF marker');
}

test('fixture article becomes a header plus one carousel per section', {skip, timeout: 60000}, async () => {
  const result = await capture(FIXTURE_URL, {read: fixtureReader});
  await closeBrowser();
  assert.equal(result.mode, 'sections');
  assert.equal(result.username, 'fixture.test');
  assert.equal(result.name, 'Field Notes');
  assert.match(result.bio, /reading the sky/);
  assert.ok(result.avatar.startsWith('data:image/svg+xml'), 'SVG icon used as avatar');
  assert.deepEqual(result.posts.map(p => p.label), ['Morning', 'Noon', 'Evening']);
  assert.deepEqual(result.highlights.map(h => h.label), ['Morning', 'Noon', 'Evening']);
  assert.ok(result.posts.every(p => p.slides.length >= 1 && p.slides.length <= 5));
  // Header ends before the first section heading.
  assert.ok(result.header.h < 357 && result.header.h > 200, 'header height ' + result.header.h);
  // Every page slice is padded to exactly 3:4 at 2x scale.
  for (const post of result.posts) for (const s of post.slides) {
    const {w, h} = jpegSize(s);
    assert.equal(w, 780);
    assert.equal(h, 1040);
  }
  assert.match(result.posts[0].caption, /first hour after sunrise/);
});
