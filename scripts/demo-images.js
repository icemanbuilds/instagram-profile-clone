/* Captures the bundled fixture article and saves the crops used on the landing page.
   Run: node scripts/demo-images.js */
const fs = require('node:fs');
const path = require('node:path');
const {capture, closeBrowser} = require('../server/capture');
const {fixtureReader, FIXTURE_URL} = require('../tests/fixture-reader');

(async () => {
  const result = await capture(FIXTURE_URL, {read: fixtureReader});
  const out = path.join(__dirname, '..', 'public', 'img', 'demo');
  fs.mkdirSync(out, {recursive: true});
  const save = (name, src) => fs.writeFileSync(path.join(out, name), Buffer.from(src.split(',')[1], 'base64'));
  save('header.jpg', result.header.src);
  const slides = result.posts.flatMap(p => p.slides.map(s => ({s, label: p.label})));
  slides.slice(0, 3).forEach((x, i) => save('slice-' + (i + 1) + '.jpg', x.s));
  console.log(result.mode, result.posts.map(p => p.label + ':' + p.slides.length).join(', '), 'highlights:', result.highlights.map(h => h.label).join(', '));
  await closeBrowser();
})();
