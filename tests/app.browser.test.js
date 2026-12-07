'use strict';
// The main screen: add photos, edit the profile in place, reorder, tile options, undo.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const browserPath = process.env.CHROMIUM_PATH || '/usr/bin/chromium';
const skip = fs.existsSync(browserPath) ? false : 'no Chromium at ' + browserPath;
const sample = n => path.join(__dirname, '..', 'public', 'img', 'sample', n + '.jpg');

let server, base, browser;
test.before(async () => {
  if (skip) return;
  process.env.STATIC_DIR = path.join(__dirname, '..', 'public');
  const {createServer} = require('../server/server');
  server = createServer({capture: async () => { throw Object.assign(new Error('nope'), {kind: 'timeout'}); }});
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = 'http://127.0.0.1:' + server.address().port + '/';
  const {chromium} = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
  browser = await chromium.launch({executablePath: browserPath});
});
test.after(async () => { if (browser) await browser.close(); if (server) server.close(); });

async function withPhotos(n = 6, viewport = {width: 390, height: 844}, extra = {}) {
  const context = await browser.newContext({viewport, ...extra});
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(base);
  assert.ok(await page.isVisible('#start'), 'first visit shows the start screen');
  await page.setInputFiles('#addFiles', Array.from({length: n}, (_, i) => sample(i + 1)));
  await page.waitForSelector(`#grid li:nth-child(${n}) img[src]`);
  return {context, page, errors};
}
const order = page => page.evaluate(() => [...document.querySelectorAll('#grid li')].map(l => l.dataset.id));
const saved = page => page.evaluate(async () => { const d = await Store.load(); return {ids: d.posts.map(p => p.id), profile: d.profile, posts: d.posts}; });

test('start screen has one main action and adding photos shows the grid at once', {skip, timeout: 30000}, async () => {
  const {context, page, errors} = await withPhotos(5);
  assert.ok(await page.isVisible('#work'));
  assert.equal(await page.locator('#grid .tile').count(), 5);
  assert.equal(await page.textContent('#postCount'), '5');
  // Survives a reload: the grid, not the start screen.
  await page.reload();
  await page.waitForSelector('#grid li:nth-child(5)');
  assert.ok(await page.isVisible('#work'));
  assert.deepEqual(errors, []);
  await context.close();
});

test('name, username, bio and counts are edited in place and saved', {skip, timeout: 30000}, async () => {
  const {context, page} = await withPhotos(3);
  await page.click('#igUser'); await page.keyboard.type('Asha Rao!'); await page.keyboard.press('Enter');
  await page.click('[data-field=name]'); await page.keyboard.type('Asha Rao'); await page.keyboard.press('Enter');
  await page.click('[data-field=followers]'); await page.keyboard.type('12500'); await page.keyboard.press('Enter');
  await page.click('[data-field=bio]'); await page.keyboard.type('Morning light.'); await page.click('#postCount');
  const {profile} = await saved(page);
  assert.equal(profile.username, 'asharao');
  assert.equal(profile.name, 'Asha Rao');
  assert.equal(profile.followers, '12500');
  assert.equal(profile.bio, 'Morning light.');
  assert.equal(await page.textContent('[data-field=followers]'), '12.5K');
  await context.close();
});

test('drag with a mouse reorders, and Undo puts it back', {skip, timeout: 30000}, async () => {
  const {context, page} = await withPhotos(6, {width: 1440, height: 1000});
  const before = await order(page);
  const a = await page.locator('#grid .tile').nth(0).boundingBox();
  const b = await page.locator('#grid .tile').nth(4).boundingBox();
  await page.mouse.move(a.x + 20, a.y + 20);
  await page.mouse.down();
  await page.mouse.move(a.x + 40, a.y + 40, {steps: 3});
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, {steps: 10});
  await page.mouse.up();
  const after = await order(page);
  assert.equal(after.indexOf(before[0]), 4);
  assert.deepEqual((await saved(page)).ids, after);
  assert.equal(await page.isVisible('#tileSheet'), false, 'a drag does not open the options');
  await page.click('.tools [data-undo]');
  await page.waitForFunction(ids => JSON.stringify([...document.querySelectorAll('#grid li')].map(l => l.dataset.id)) === ids, JSON.stringify(before));
  await context.close();
});

test('long press and move on a touch screen reorders', {skip, timeout: 30000}, async () => {
  const {context, page} = await withPhotos(6, {width: 390, height: 844}, {hasTouch: true, isMobile: true});
  const before = await order(page);
  const a = await page.locator('#grid .tile').nth(0).boundingBox();
  const b = await page.locator('#grid .tile').nth(2).boundingBox();
  const cdp = await context.newCDPSession(page);
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', {type, touchPoints: type === 'touchEnd' ? [] : [{x, y}]});
  await touch('touchStart', a.x + 30, a.y + 30);
  await page.waitForTimeout(500);   // long press
  for (let i = 1; i <= 10; i++) await touch('touchMove', a.x + 30 + (b.x - a.x) * i / 10, a.y + 30);
  await touch('touchEnd');
  const after = await order(page);
  assert.equal(after.indexOf(before[0]), 2, 'moved to the third place');
  await context.close();
});

test('keyboard: Space picks up, arrows move, Space drops', {skip, timeout: 30000}, async () => {
  const {context, page} = await withPhotos(6);
  const before = await order(page);
  await page.locator('#grid .tile').nth(0).focus();
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Space');
  const after = await order(page);
  assert.equal(after.indexOf(before[0]), 4);
  assert.equal(await page.isVisible('#tileSheet'), false);
  await context.close();
});

test('tile options: move, crop, show as reel, remove with undo', {skip, timeout: 30000}, async () => {
  const {context, page} = await withPhotos(4);
  const before = await order(page);
  await page.locator('#grid .tile').nth(1).click();
  await page.waitForSelector('#tileSheet[open]');
  assert.equal(await page.textContent('#tileTitle'), 'Photo 2 of 4');
  await page.click('[data-move="1"]');
  await page.waitForFunction(() => document.querySelector('#tileTitle').textContent === 'Photo 3 of 4');
  await page.locator('#zoom').fill('2');
  await page.check('input[name=kind][value=reel]', {force: true});
  await page.click('#tileSheet .btn-ink[data-close]');
  let s = await saved(page);
  assert.equal(s.ids.indexOf(before[1]), 2);
  assert.equal(s.posts[2].type, 'reel');
  assert.equal(s.posts[2].crop.zoom, 2);
  assert.equal(await page.locator('#grid li:nth-child(3) .badge').count(), 1, 'reel badge');
  // One undo step for everything done in the sheet.
  await page.click('[data-undo] >> visible=true');
  await page.waitForFunction(ids => JSON.stringify([...document.querySelectorAll('#grid li')].map(l => l.dataset.id)) === ids, JSON.stringify(before));
  await page.locator('#grid .tile').nth(0).click();
  await page.click('#removeBtn');
  await page.waitForFunction(() => document.querySelectorAll('#grid .tile').length === 3);
  assert.match(await page.textContent('#toast'), /Photo removed/);
  await page.click('#toastUndo');
  await page.waitForFunction(() => document.querySelectorAll('#grid .tile').length === 4);
  // The removed photo's image survived (held for undo), so it still shows.
  await page.waitForSelector('#grid li:nth-child(1) img[src]');
  await context.close();
});

test('a web page that fails shows one line with the next step', {skip, timeout: 30000}, async () => {
  const context = await browser.newContext({viewport: {width: 390, height: 844}});
  const page = await context.newPage();
  await page.route('**/api/capture', r => r.fulfill({status: 408, contentType: 'application/json', body: JSON.stringify({error: 'slow', kind: 'timeout', host: 'example.com'})}));
  await page.goto(base);
  await page.click('#linkToggle');
  await page.fill('#linkUrl', 'example.com');
  await page.click('#linkForm button[type=submit]');
  await page.waitForSelector('#startMsg:not([hidden])');
  assert.equal(await page.textContent('#startMsg'), 'That page took too long to open. Try again, or try a lighter page.');
  assert.ok(await page.isVisible('#start'), 'back on the start screen');
  await context.close();
});
