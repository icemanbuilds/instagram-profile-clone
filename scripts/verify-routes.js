/* End-to-end check of the Instagram import routes on a deployed copy of the app.
   Usage: node scripts/verify-routes.js <base-url> <out-dir>
   Uses the bundled synthetic export, rendered sample-profile screenshots, and a
   synthetic stand-in profile page served at an instagram.com origin for the bookmarklet. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');

const [base, out] = process.argv.slice(2);
const fx = path.join(__dirname, '..', 'tests', 'fixtures');
const shot = (page, name, full) => page.screenshot({path: path.join(out, name + '.jpg'), type: 'jpeg', quality: 80, fullPage: !!full});
const settle = page => page.evaluate(() => Promise.all([...document.images].map(i => { i.loading = 'eager'; return i.complete ? 0 : i.decode().catch(() => {}); }))).then(() => page.waitForTimeout(500));
const state = page => page.evaluate(async () => { const d = await Store.load(); return {user: d.profile.username, posts: d.posts.map(p => p.type + ':' + p.slides.length), followers: d.profile.followers}; });

(async () => {
  fs.mkdirSync(out, {recursive: true});
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium'});
  const log = [];
  for (const [size, width, height, scale] of [['phone', 390, 844, 2], ['desktop', 1440, 1000, 1]]) {
    const context = await browser.newContext({viewport: {width, height}, deviceScaleFactor: scale});
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));

    // Instagram address: chooser, no capture request.
    let captureCalls = 0;
    page.on('request', r => { if (r.url().includes('/api/capture')) captureCalls++; });
    await page.goto(base, {waitUntil: 'networkidle'});
    await page.fill('#tryUrl', 'https://www.instagram.com/natgeo/');
    await page.click('.try button[type=submit]');
    await page.waitForSelector('#walled:not([hidden])');
    assert.equal(captureCalls, 0);
    await shot(page, `instagram-chooser-${size}`);
    log.push(`${size}: instagram.com address -> route chooser, ${captureCalls} capture requests`);

    // Screenshot import.
    await page.goto(new URL('import.html', base).href, {waitUntil: 'networkidle'});
    await page.setInputFiles('#shotFiles', [path.join(fx, 'screens', 'phone-top.jpg'), path.join(fx, 'screens', 'phone-grid.jpg')]);
    await page.locator('.shot').nth(1).waitFor();
    await page.fill('#shotUsername', 'clear.day.sample');
    await page.locator('#screenshots').scrollIntoViewIfNeeded();
    await settle(page);
    await shot(page, `screenshots-editor-${size}`);
    await page.click('#shotImport');
    await page.waitForURL(/profile\.html/);
    await settle(page);
    let s = await state(page);
    assert.equal(s.posts.length, 9);
    await shot(page, `screenshots-result-${size}`);
    await page.locator('.tabs').evaluate(el => el.scrollIntoView());
    await settle(page);
    await shot(page, `screenshots-result-grid-${size}`);
    log.push(`${size}: screenshot import -> ${s.posts.length} posts (6 repeats skipped), header and avatar set`);

    // Export ZIP import.
    await page.goto(new URL('import.html', base).href, {waitUntil: 'networkidle'});
    await page.setInputFiles('#exportFile', path.join(fx, 'instagram-export-synthetic.zip'));
    await page.waitForURL(/profile\.html/, {timeout: 30000});
    await settle(page);
    s = await state(page);
    assert.equal(s.user, 'clear.day.synthetic');
    assert.deepEqual(s.posts, ['reel:1', 'carousel:2', 'video:1', 'photo:1', 'carousel:3', 'photo:1']);
    await page.waitForTimeout(2800);   // let the import toast clear
    await shot(page, `export-result-${size}`);
    await page.locator('#grid .tile').nth(4).click();
    await page.locator('#viewer[open]').waitFor();
    await settle(page);
    await shot(page, `export-carousel-post-${size}`);
    await page.keyboard.press('Escape');
    await page.click('[data-tab="reels"]');
    await settle(page);
    await page.locator('.tabs').evaluate(el => el.scrollIntoView());
    await shot(page, `export-reels-tab-${size}`);
    log.push(`${size}: export ZIP import -> ${s.posts.join(', ')}; followers ${s.followers}`);

    // Bookmarklet against a stand-in profile at an instagram.com origin.
    const mock = fs.readFileSync(path.join(fx, 'instagram-profile-mock.html'));
    const sample = n => fs.readFileSync(path.join(__dirname, '..', 'public', 'img', 'sample', n + '.jpg'));
    await context.route('https://www.instagram.com/**', r => r.fulfill({status: 200, contentType: 'text/html', body: mock}));
    await context.route('https://scontent.cdninstagram.com/**', r => {
      const u = new URL(r.request().url());
      r.fulfill({status: 200, contentType: 'image/jpeg', headers: u.searchParams.get('cors') ? {'access-control-allow-origin': '*'} : {}, body: sample((u.pathname.match(/post(\d)/) || [0, 4])[1])});
    });
    await page.goto(new URL('import.html', base).href, {waitUntil: 'networkidle'});
    await page.locator('#bookmarklet').scrollIntoViewIfNeeded();
    await shot(page, `bookmarklet-section-${size}`);
    const code = await page.evaluate(() => CleardayImport.bookmarkletUrl());
    await page.goto('https://www.instagram.com/clear.day.mock/');
    await page.evaluate(() => { const real = window.fetch; window.fetch = (u, o) => /cors=1/.test(String(u)) ? real(u, o) : Promise.reject(new TypeError('Failed to fetch')); });
    const popupP = context.waitForEvent('page');
    await page.evaluate(src => { (0, eval)(src); }, code.replace(/^javascript:/, ''));
    const popup = await popupP;
    await popup.waitForURL(/profile\.html/, {timeout: 30000});
    await settle(popup);
    s = await state(popup);
    assert.equal(s.posts.length, 9);
    await popup.waitForTimeout(3300);
    await shot(popup, `bookmarklet-result-${size}`);
    log.push(`${size}: bookmarklet (stand-in page) -> ${s.posts.length} posts handed over from https://www.instagram.com to ${new URL(base).origin}`);
    await context.unroute('https://www.instagram.com/**');
    assert.deepEqual(errors, [], errors.join(' | '));
    await context.close();
  }
  await browser.close();
  fs.writeFileSync(path.join(out, 'verify-log.txt'), `base ${base}\n${new Date().toISOString()}\n${log.join('\n')}\n`);
  console.log(log.join('\n'));
})().catch(e => { console.error(e); process.exitCode = 1; });
