'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

process.env.ALLOWED_ORIGINS = 'https://allowed.example';
process.env.RATE_PER_MINUTE = '2';
process.env.STATIC_DIR = require('node:path').join(__dirname, '..', 'public');
const {createServer, allowRequest} = require('../server/server');

let base, server;
test.before(async () => {
  server = createServer();
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = 'http://127.0.0.1:' + server.address().port;
});
test.after(() => server.close());

test('health answers with CORS for the allowed origin only', async () => {
  const ok = await fetch(base + '/api/health', {headers: {Origin: 'https://allowed.example'}});
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get('access-control-allow-origin'), 'https://allowed.example');
  assert.equal((await ok.json()).ok, true);
  const bad = await fetch(base + '/api/health', {headers: {Origin: 'https://other.example'}});
  assert.equal(bad.status, 403);
  assert.equal(bad.headers.get('access-control-allow-origin'), null);
});

test('preflight lists POST for the allowed origin', async () => {
  const res = await fetch(base + '/api/capture', {method: 'OPTIONS', headers: {Origin: 'https://allowed.example'}});
  assert.equal(res.status, 204);
  assert.match(res.headers.get('access-control-allow-methods'), /POST/);
});

test('capture validates input before doing any work', async () => {
  const post = body => fetch(base + '/api/capture', {method: 'POST', headers: {'Content-Type': 'application/json'}, body});
  assert.equal((await post('{"url":"http://127.0.0.1:22/"}')).status, 400);
  assert.equal((await post('{"url":"http://169.254.169.254/latest/meta-data"}')).status, 400);
  assert.equal((await post('not json')).status, 400);
  assert.equal((await post(JSON.stringify({url: 'https://example.com/' + 'a'.repeat(5000)}))).status, 413);
  const wrongType = await fetch(base + '/api/capture', {method: 'POST', body: '{}', headers: {'Content-Type': 'text/plain'}});
  assert.equal(wrongType.status, 415);
});

test('rate limit: per-minute cap per address', () => {
  const now = Date.now();
  assert.equal(allowRequest('198.51.100.7', now), null);
  assert.equal(allowRequest('198.51.100.7', now + 1), null);
  assert.match(allowRequest('198.51.100.7', now + 2), /Too many/);
  assert.equal(allowRequest('198.51.100.8', now + 3), null);
});

test('serves the static app and refuses path traversal', async () => {
  const index = await fetch(base + '/');
  assert.equal(index.status, 200);
  assert.match(await index.text(), /Clearday/);
  const escape = await fetch(base + '/..%2Fpackage.json');
  assert.equal(escape.status, 404);
});
