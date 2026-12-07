/* Renders public/img/sample-phone.jpg: the example profile in the app's phone
   preview, used beside the start screen on wide screens.
   Needs the app running locally. Run: node scripts/make-phone-shot.js [base] */
const path = require('node:path');
const {chromium} = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const base = process.argv[2] || 'http://127.0.0.1:4173/';
(async () => {
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium'});
  const context = await browser.newContext({viewport: {width: 390, height: 844}, deviceScaleFactor: 2, colorScheme: 'light'});
  const page = await context.newPage();
  await page.goto(base);
  await page.evaluate(() => sessionStorage.setItem('clearday.example', '1'));
  await page.reload({waitUntil: 'networkidle'});
  await page.addStyleTag({content: '.appbar,.thumbbar,.toast{display:none!important} .work{padding:0!important} .stage{max-width:none} .phone{border:0!important;border-radius:0!important}'});
  await page.evaluate(() => Promise.all([...document.images].map(i => i.decode().catch(() => {}))));
  await page.waitForTimeout(300);
  await page.screenshot({path: path.join(__dirname, '..', 'public', 'img', 'sample-phone.jpg'), type: 'jpeg', quality: 82});
  await browser.close();
  console.log('wrote public/img/sample-phone.jpg');
})();
