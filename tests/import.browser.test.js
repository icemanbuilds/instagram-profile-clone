'use strict';
// The three import routes, run through the real pages in headless Chromium.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const browserPath = process.env.CHROMIUM_PATH || '/usr/bin/chromium';
const skip = fs.existsSync(browserPath) ? false : 'no Chromium at ' + browserPath;
const fixtures = path.join(__dirname, 'fixtures');

let server, base, browser;
test.before(async () => {
  if (skip) return;
  process.env.STATIC_DIR = path.join(__dirname, '..', 'public');
  const {createServer} = require('../server/server');
  server = createServer({capture: async () => { throw new Error('capture must not be called'); }});
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = 'http://127.0.0.1:' + server.address().port + '/';
  const {chromium} = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
  browser = await chromium.launch({executablePath: browserPath});
});
test.after(async () => { if (browser) await browser.close(); if (server) server.close(); });

async function freshPage(viewport = {width: 390, height: 844}) {
  const context = await browser.newContext({viewport});
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  return {context, page, errors};
}
async function workspace(page) {
  return page.evaluate(async () => {
    const d = await Store.load();
    return {username: d.profile.username, name: d.profile.name, followers: d.profile.followers, header: !!d.profile.header, avatar: !!d.profile.avatar,
      posts: d.posts.map(p => [p.type, p.slides.length]), remote: d.posts.filter(p => p.slides[0].startsWith('remote:')).length};
  });
}

test('grid detection finds three columns in phone, dark and desktop screenshots', {skip, timeout: 60000}, async () => {
  const {context, page} = await freshPage();
  await page.goto(base + 'import.html');
  for (const [file, minRows, tileW] of [['phone-top.jpg', 2, 387], ['phone-grid.jpg', 3, 387], ['phone-dark.jpg', 2, 387], ['desktop.jpg', 1, 310]]) {
    const src = 'data:image/jpeg;base64,' + fs.readFileSync(path.join(fixtures, 'screens', file)).toString('base64');
    const r = await page.evaluate(async src => {
      const i = new Image(); i.src = src; await i.decode();
      const c = document.createElement('canvas'); c.width = i.width; c.height = i.height;
      const g = c.getContext('2d'); g.drawImage(i, 0, 0);
      return GridCut.detect(g.getImageData(0, 0, c.width, c.height));
    }, src);
    assert.ok(r.found, file + ': ' + r.reason);
    assert.equal(r.grid.cols, 3);
    assert.ok(r.grid.rows >= minRows, file + ' rows ' + r.grid.rows);
    assert.ok(Math.abs(r.grid.tileW - tileW) <= 4, file + ' tileW ' + r.grid.tileW);
    assert.ok(Math.abs(r.grid.tileH / r.grid.tileW - 4 / 3) < .03, file + ' tiles are 3:4');
    assert.equal(r.avatar.guessed, undefined, file + ' avatar found');
  }
  await context.close();
});

test('screenshot import cuts the grid, skips repeated tiles, keeps header and avatar', {skip, timeout: 60000}, async () => {
  const {context, page, errors} = await freshPage();
  await page.goto(base + 'import.html');
  await page.setInputFiles('#shotFiles', [path.join(fixtures, 'screens', 'phone-top.jpg'), path.join(fixtures, 'screens', 'phone-grid.jpg')]);
  await page.locator('.shot').nth(1).waitFor();
  await page.fill('#shotUsername', 'shots.test');
  await page.click('#shotImport');
  await page.waitForURL(u => !/import\.html/.test(String(u)));
  const w = await workspace(page);
  assert.equal(w.username, 'shots.test');
  assert.ok(w.header && w.avatar);
  // Six tiles in the first screenshot, nine in the second; the six repeats are skipped.
  assert.equal(w.posts.length, 9);
  assert.deepEqual(errors, []);
  await context.close();
});

test('data export import (JSON layout) keeps carousels, reels, videos and counts', {skip, timeout: 60000}, async () => {
  const {context, page, errors} = await freshPage();
  await page.goto(base + 'import.html');
  await page.setInputFiles('#exportFile', path.join(fixtures, 'instagram-export-synthetic.zip'));
  await page.waitForURL(u => !/import\.html/.test(String(u)), {timeout: 30000});
  const w = await workspace(page);
  assert.equal(w.username, 'clear.day.synthetic');
  assert.equal(w.name, 'Clear Day Café');
  assert.equal(w.followers, '128');
  assert.ok(w.avatar);
  assert.deepEqual(w.posts, [['reel', 1], ['carousel', 2], ['video', 1], ['photo', 1], ['carousel', 3], ['photo', 1]]);
  assert.equal(await page.locator('#grid .tile').count(), 6);
  assert.deepEqual(errors, []);
  await context.close();
});

test('data export import (HTML layout) finds the posts', {skip, timeout: 60000}, async () => {
  const {context, page} = await freshPage();
  await page.goto(base + 'import.html');
  await page.setInputFiles('#exportFile', path.join(fixtures, 'instagram-export-synthetic-html.zip'));
  await page.waitForURL(u => !/import\.html/.test(String(u)), {timeout: 30000});
  const w = await workspace(page);
  assert.equal(w.username, 'clear.day.synthetic');
  assert.deepEqual(w.posts.map(p => p[1]).sort(), [1, 1, 1, 2, 3]);
  await context.close();
});

test('an instagram.com link does not call the server and points to Import from Instagram', {skip, timeout: 30000}, async () => {
  const {context, page} = await freshPage();
  let calls = 0;
  page.on('request', r => { if (r.url().includes('/api/capture')) calls++; });
  await page.goto(base);
  await page.click('#linkToggle');
  await page.fill('#linkUrl', 'https://www.instagram.com/natgeo/');
  await page.click('#linkForm button[type=submit]');
  await page.waitForSelector('#startMsg:not([hidden])');
  assert.match(await page.textContent('#startMsg'), /Instagram doesn't let other sites read its pages/);
  assert.equal(await page.getAttribute('#startMsg a', 'href'), 'import.html');
  assert.equal(calls, 0);
  await context.close();
});

test('bookmarklet hands a profile from an instagram.com tab to Clearday', {skip, timeout: 60000}, async () => {
  const {context, page} = await freshPage({width: 1280, height: 900});
  const mock = fs.readFileSync(path.join(fixtures, 'instagram-profile-mock.html'));
  const sample = n => fs.readFileSync(path.join(__dirname, '..', 'public', 'img', 'sample', n + '.jpg'));
  await context.route('https://www.instagram.com/**', route => route.fulfill({status: 200, contentType: 'text/html', body: mock}));
  await context.route('https://scontent.cdninstagram.com/**', route => {
    const u = new URL(route.request().url());
    const n = (u.pathname.match(/post(\d)/) || [0, 1])[1];
    const headers = u.searchParams.get('cors') ? {'access-control-allow-origin': '*'} : {};
    route.fulfill({status: 200, contentType: 'image/jpeg', headers, body: sample(n)});
  });
  await page.goto(base + 'import.html');
  const code = await page.evaluate(() => CleardayImport.bookmarkletUrl());
  await page.goto('https://www.instagram.com/clear.day.mock/');
  // Interception does not enforce CORS, so refuse the reads a real browser would block.
  await page.evaluate(() => {
    const real = window.fetch;
    window.fetch = (url, opts) => /cors=1/.test(String(url)) ? real(url, opts) : Promise.reject(new TypeError('Failed to fetch'));
  });
  const popupPromise = context.waitForEvent('page');
  // Running a bookmark is the same as evaluating its javascript: body in the tab.
  await page.evaluate(src => { (0, eval)(src); }, code.replace(/^javascript:/, ''));
  const popup = await popupPromise;
  await popup.waitForURL(u => !/import\.html/.test(String(u)), {timeout: 30000});
  const w = await workspace(popup);
  assert.equal(w.username, 'clear.day.mock');
  assert.equal(w.name, 'Clear Day Mock');
  assert.equal(w.followers, '2,345');
  assert.equal(w.posts.length, 9);
  assert.deepEqual(w.posts.map(p => p[0]), ['carousel', 'photo', 'reel', 'photo', 'video', 'photo', 'carousel', 'photo', 'photo']);
  assert.equal(w.remote, 4, 'pictures without CORS are kept as links');
  await context.close();
});
