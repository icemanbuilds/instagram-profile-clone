'use strict';
// Serves tests/fixtures and the sample images for the host fixture.test, so
// captures can run in tests and CI without touching the network.
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, 'fixtures');
const images = path.join(__dirname, '..', 'public', 'img', 'sample');
const types = {'.html': 'text/html; charset=utf-8', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml'};

async function fixtureReader(href, budget) {
  const url = new URL(href);
  if (url.hostname !== 'fixture.test') throw Error('blocked in tests: ' + url.hostname);
  budget.requests++;
  let file = url.pathname.startsWith('/img/') ? path.join(images, path.basename(url.pathname))
    : url.pathname === '/icon.svg' ? path.join(__dirname, '..', 'public', 'img', 'icon.svg')
    : path.join(root, path.basename(url.pathname) || 'field-notes.html');
  if (!fs.existsSync(file)) return {url: href, status: 404, headers: {'content-type': 'text/plain'}, body: Buffer.from('missing')};
  const body = fs.readFileSync(file);
  budget.bytes += body.length;
  return {url: href, status: 200, headers: {'content-type': types[path.extname(file)] || 'application/octet-stream'}, body};
}
module.exports = {fixtureReader, FIXTURE_URL: 'https://fixture.test/field-notes.html'};
