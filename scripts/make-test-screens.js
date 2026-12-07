/* Note: renders the profile preview as it was before REFINE_2 (commit c110ab4); the
   committed fixtures came from that version. Kept for reference.
 Renders profile screenshots of the bundled sample profile (phone top, phone
   scrolled to the grid, desktop, phone in dark mode) for the grid-detection
   tests. Needs the app running locally. Run: node scripts/make-test-screens.js [base] */
const path = require('node:path');
const {chromium} = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const base = process.argv[2] || 'http://127.0.0.1:4173/';
const out = path.join(__dirname, '..', 'tests', 'fixtures', 'screens');
(async () => {
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium'});
  const shots = [
    ['phone-top', {width: 390, height: 844}, 3, 'light', 0],
    ['phone-grid', {width: 390, height: 844}, 3, 'light', 430],
    ['phone-dark', {width: 390, height: 844}, 3, 'dark', 0],
    ['desktop', {width: 1440, height: 1000}, 1, 'light', 0]
  ];
  for (const [name, viewport, scale, scheme, scroll] of shots) {
    const context = await browser.newContext({viewport, deviceScaleFactor: scale, colorScheme: scheme});
    const page = await context.newPage();
    await page.goto(new URL('profile.html', base).href, {waitUntil: 'networkidle'});
    await page.evaluate(() => Promise.all([...document.images].map(i => { i.loading = 'eager'; return i.decode().catch(() => {}); })));
    // Hide the capture bar: a real profile screenshot has no such bar.
    await page.addStyleTag({content: '.capture-bar,.service-note,.toast{display:none!important}'});
    await page.evaluate(y => scrollTo(0, y), scroll);
    await page.waitForTimeout(400);
    await page.screenshot({path: path.join(out, name + '.jpg'), type: 'jpeg', quality: 85});
    await context.close();
  }
  await browser.close();
  console.log('wrote', shots.length, 'screenshots to', out);
})();
