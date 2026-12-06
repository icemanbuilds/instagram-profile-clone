'use strict';
// Capture failures must never use gateway codes (502/503/504): the HTTPS tunnel
// replaces those bodies with its own page that has no CORS headers, and the
// browser then reports "service unreachable" instead of the real reason.
const test = require('node:test');
const assert = require('node:assert/strict');

process.env.ALLOWED_ORIGINS = 'https://icemanbuilds.github.io';
process.env.RATE_PER_MINUTE = '100';
process.env.RATE_PER_HOUR = '1000';
const {createServer} = require('../server/server');
const {CaptureError} = require('../server/capture');

const ORIGIN = 'https://icemanbuilds.github.io';
let failWith;
let base, server;
test.before(async () => {
  server = createServer({capture: async () => { throw failWith; }});
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = 'http://127.0.0.1:' + server.address().port;
});
test.after(() => server.close());

async function attempt(url, error) {
  failWith = error;
  const res = await fetch(base + '/api/capture', {method: 'POST', headers: {'Content-Type': 'application/json', Origin: ORIGIN}, body: JSON.stringify({url})});
  return {status: res.status, cors: res.headers.get('access-control-allow-origin'), body: await res.json()};
}

const cases = [
  ['instagram answering 429', 'https://www.instagram.com/someone/', new CaptureError('blocked', 'The site refused the capture (HTTP 429).', 429), 422, 'blocked'],
  ['login wall', 'https://example.com/private', new CaptureError('blocked', 'The site shows a login page instead of its content.', 200), 422, 'blocked'],
  ['site error', 'https://example.com/missing', new CaptureError('site-error', 'The site answered with HTTP 404.', 404), 422, 'site-error'],
  ['unreachable', 'https://no-such-host.example/', new CaptureError('unreachable', 'That site name does not resolve.'), 424, 'unreachable'],
  ['timeout', 'https://slow.example/', new CaptureError('timeout', 'The site took too long to load.'), 408, 'timeout'],
  ['internal failure', 'https://example.org/', new Error('boom'), 500, 'internal']
];

for (const [name, url, error, status, kind] of cases) {
  test('capture error, ' + name + ': ' + status + ' JSON with CORS, never a gateway code', async () => {
    const r = await attempt(url, error);
    assert.ok(![502, 503, 504].includes(r.status), 'gateway status ' + r.status);
    assert.equal(r.status, status);
    assert.equal(r.cors, ORIGIN);
    assert.equal(r.body.kind, kind);
    assert.ok(r.body.error);
  });
}

test('instagram block is flagged as login-walled with the site status', async () => {
  const r = await attempt('https://www.instagram.com/someone/', new CaptureError('blocked', 'The site refused the capture (HTTP 429).', 429));
  assert.equal(r.body.loginWalled, true);
  assert.equal(r.body.siteStatus, 429);
  assert.equal(r.body.host, 'www.instagram.com');
});
