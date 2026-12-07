/* REFINE_2 screenshots of the simplified app, on a deployed copy.
   Usage: node scripts/verify-refine2.js <base-url> <out-dir>
   390 wide: start, photos added, tile options, inline header edit, Instagram
   import, error line; 1440 wide: start and the grid; plus the grid in dark mode.
   Waits for every image and for toasts to clear, so no shot shows a loading state. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');

const [base, out] = process.argv.slice(2);
const photos = Array.from({length: 9}, (_, i) => path.join(__dirname, '..', 'public', 'img', 'sample', (i + 1) + '.jpg'));
const settle = async page => {
  await page.evaluate(() => Promise.all([...document.images].filter(i => i.src).map(i => i.decode().catch(() => {}))));
  await page.waitForFunction(() => document.querySelector('#toast') ? document.querySelector('#toast').hidden : true, null, {timeout: 10000});
  await page.waitForTimeout(250);
};
const shot = (page, name) => page.screenshot({path: path.join(out, name + '.jpg'), type: 'jpeg', quality: 82});

(async () => {
  fs.mkdirSync(out, {recursive: true});
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium'});
  const log = [];
  const run = async (label, viewport, scale, scheme, steps) => {
    const context = await browser.newContext({viewport, deviceScaleFactor: scale, colorScheme: scheme, hasTouch: viewport.width < 900});
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(base, {waitUntil: 'networkidle'});
    await steps(page);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), viewport.width, label + ': horizontal overflow');
    assert.deepEqual(errors, [], label + ': ' + errors.join(' | '));
    await context.close();
  };
  const addPhotos = async page => {
    await page.setInputFiles('#addFiles', photos);
    await page.waitForSelector('#grid li:nth-child(9) img[src]');
    await settle(page);
  };

  await run('phone', {width: 390, height: 844}, 2, 'light', async page => {
    await settle(page);
    await shot(page, '01-start-390');
    await page.click('#linkToggle');
    await page.fill('#linkUrl', 'instagram.com/natgeo');
    await page.click('#linkForm button[type=submit]');
    await page.waitForSelector('#startMsg:not([hidden])');
    await page.locator('#startMsg').scrollIntoViewIfNeeded();
    await shot(page, '06-error-390');
    log.push('390 error line: ' + (await page.textContent('#startMsg')).trim());
    await addPhotos(page);
    await shot(page, '02-photos-added-390');
    log.push('390 photos added: ' + await page.locator('#grid .tile').count() + ' tiles');
    await page.locator('#grid .tile').nth(4).click();
    await page.waitForSelector('#tileSheet[open]');
    await settle(page);
    await shot(page, '03-tile-options-390');
    await page.keyboard.press('Escape');
    await page.click('[data-field=name]'); await page.keyboard.type('Asha Rao'); await page.keyboard.press('Enter');
    await page.click('[data-field=followers]'); await page.keyboard.type('12500'); await page.keyboard.press('Enter');
    await page.click('#igUser'); await page.keyboard.type('asha.rao'); await page.keyboard.press('Enter');
    await page.click('[data-field=bio]'); await page.keyboard.type('Morning light, mostly.');
    await settle(page);
    await page.evaluate(() => scrollTo(0, 0));
    await shot(page, '04-header-edit-390');
    await page.click('#postCount');
    log.push('390 header edit saved: ' + JSON.stringify(await page.evaluate(async () => { const p = (await Store.load()).profile; return [p.username, p.name, p.followers, p.bio]; })));
    await page.goto(new URL('import.html', base).href, {waitUntil: 'networkidle'});
    await settle(page);
    await shot(page, '05-import-390');
  });
  await run('desktop', {width: 1440, height: 1000}, 1, 'light', async page => {
    await settle(page);
    await shot(page, '07-start-1440');
    await addPhotos(page);
    await shot(page, '08-grid-1440');
    log.push('1440 grid: ' + await page.locator('#grid .tile').count() + ' tiles, phone preview beside the actions');
  });
  await run('dark', {width: 390, height: 844}, 2, 'dark', async page => {
    await addPhotos(page);
    await shot(page, '09-grid-dark-390');
  });
  await browser.close();
  fs.writeFileSync(path.join(out, 'verify-log.txt'), `base ${base}\n${new Date().toISOString()}\n${log.join('\n')}\n`);
  console.log(log.join('\n'));
})().catch(e => { console.error(e); process.exitCode = 1; });
