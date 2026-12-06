/* End-to-end check in headless Chromium: open the landing page, paste each URL,
   wait for the profile grid, open a post, visit settings; screenshots at 390 and 1440.
   Usage: node scripts/verify.js <base-url> <out-dir> [url ...] */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');

const [base, outDir, ...urls] = process.argv.slice(2);
if (!base || !outDir) { console.error('usage: node scripts/verify.js <base-url> <out-dir> [url ...]'); process.exit(2); }
const targets = urls.length ? urls : ['https://books.toscrape.com/', 'https://quotes.toscrape.com/', 'https://en.wikipedia.org/wiki/Sunrise', 'https://www.gov.uk/'];
const name = u => new URL(u).hostname.replace(/^www\./, '').split('.')[0];

async function settle(page) {
  await page.evaluate(() => Promise.all([...document.images].map(i => { i.loading = 'eager'; return i.complete ? 0 : i.decode().catch(() => {}); })));
  await page.waitForTimeout(400);
}

(async () => {
  fs.mkdirSync(outDir, {recursive: true});
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium'});
  const report = [];
  try {
    for (const [size, width, height] of [['phone', 390, 844], ['desktop', 1440, 1000]]) {
      const context = await browser.newContext({viewport: {width, height}, deviceScaleFactor: size === 'phone' ? 2 : 1});
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.goto(base, {waitUntil: 'networkidle'});
      await settle(page);
      await page.screenshot({path: path.join(outDir, `landing-${size}.jpg`), quality: 80, fullPage: true});
      for (const url of targets) {
        const started = Date.now();
        // The public service rate-limits captures; wait out a limit instead of failing.
        for (let attempt = 1; ; attempt++) {
          await page.goto(base, {waitUntil: 'domcontentloaded'});
          await page.fill('#tryUrl', url);
          await page.click('.try button[type=submit]');
          await page.waitForURL(/profile\.html/);
          await page.waitForFunction(() => !document.querySelector('#loading') || document.querySelector('#loading').hidden, null, {timeout: 120000});
          if (!(await page.isVisible('#error'))) break;
          const message = await page.textContent('#errorText');
          if (!/Too many|busy|limit/i.test(message) || attempt >= 6) throw Error(`${url} at ${size}: ${message}`);
          console.log(`  rate limited (${message.trim()}), waiting 65s`);
          await page.waitForTimeout(65000);
        }
        const tiles = await page.locator('#grid .tile').count();
        assert.ok(tiles > 0, 'no tiles for ' + url);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width, 'horizontal overflow');
        await settle(page);
        const n = name(url);
        await page.screenshot({path: path.join(outDir, `${n}-${size}.jpg`), quality: 80});
        await page.locator('.tabs').evaluate(el => el.scrollIntoView());
        await settle(page);
        await page.screenshot({path: path.join(outDir, `${n}-${size}-grid.jpg`), quality: 80});
        await page.locator('#grid .tile').first().click();
        await page.locator('#viewer[open]').waitFor();
        await settle(page);
        await page.screenshot({path: path.join(outDir, `${n}-${size}-post.jpg`), quality: 80});
        await page.keyboard.press('Escape');
        const line = `${size} ${url}: ${tiles} posts in ${((Date.now() - started) / 1000).toFixed(1)}s`;
        console.log(line);
        report.push(line);
      }
      await page.goto(new URL('settings.html', base).href, {waitUntil: 'networkidle'});
      await page.locator('.post-card').first().waitFor();
      await settle(page);
      await page.screenshot({path: path.join(outDir, `settings-${size}.jpg`), quality: 80, fullPage: true});
      await page.locator('.post-thumb').first().click();
      await page.locator('#editor[open]').waitFor();
      await page.check('input[name=ptype][value=reel]', {force: true});
      await settle(page);
      await page.screenshot({path: path.join(outDir, `settings-${size}-editor.jpg`), quality: 80});
      await page.keyboard.press('Escape');
      assert.deepEqual(errors, [], 'page errors: ' + errors.join(' | '));
      await context.close();
    }
    fs.writeFileSync(path.join(outDir, 'verify-log.txt'), `base ${base}\n${new Date().toISOString()}\n` + report.join('\n') + '\n');
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
