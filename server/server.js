'use strict';
// One stateless endpoint: POST /api/capture {url, wide}. No database, no
// accounts, no stored user data. Optionally serves the static app too.
const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const {capture, closeBrowser} = require('./capture');
const {parseTarget} = require('./network');

const VERSION = '2.0.0';
const env = process.env;
const PORT = Number(env.PORT || 4173);
const HOST = env.HOST || '127.0.0.1';
const STATIC_DIR = env.STATIC_DIR === '' ? null : path.resolve(env.STATIC_DIR || path.join(__dirname, '..', 'public'));
const TRUST_PROXY = env.TRUST_PROXY === '1';
const MAX_CONCURRENT = Math.max(1, Number(env.MAX_CONCURRENT || 1));
const MAX_QUEUE = Number(env.MAX_QUEUE || 4);
const PER_MINUTE = Number(env.RATE_PER_MINUTE || 4);
const PER_HOUR = Number(env.RATE_PER_HOUR || 30);
const GLOBAL_PER_HOUR = Number(env.RATE_GLOBAL_PER_HOUR || 240);
const allowedOrigins = new Set((env.ALLOWED_ORIGINS || `http://127.0.0.1:${PORT},http://localhost:${PORT}`)
  .split(',').map(s => s.trim().replace(/\/$/, '')).filter(Boolean));

const TYPES = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8'};

// ---- rate limiting (in memory, per client address) ----
const hits = new Map();
let globalHits = [];
function clientAddress(req) {
  if (TRUST_PROXY) {
    const forwarded = req.headers['cf-connecting-ip'] || String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    if (forwarded) return forwarded;
  }
  return req.socket.remoteAddress || 'unknown';
}
function allowRequest(address, now = Date.now()) {
  globalHits = globalHits.filter(t => now - t < 3600e3);
  const list = (hits.get(address) || []).filter(t => now - t < 3600e3);
  if (list.filter(t => now - t < 60e3).length >= PER_MINUTE) return 'Too many captures in a minute. Wait a moment and try again.';
  if (list.length >= PER_HOUR) return 'Hourly capture limit reached for your connection. Try again later.';
  if (globalHits.length >= GLOBAL_PER_HOUR) return 'The capture service is busy this hour. Try again later.';
  list.push(now); globalHits.push(now); hits.set(address, list);
  return null;
}
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of hits) if (!v.some(t => now - t < 3600e3)) hits.delete(k);
}, 600e3).unref();

// ---- concurrency queue and a short memory cache of rendered public pages ----
let running = 0;
const waiting = [];
function slot() {
  if (running < MAX_CONCURRENT) { running++; return Promise.resolve(); }
  if (waiting.length >= MAX_QUEUE) return Promise.reject(Object.assign(Error('The capture service is busy. Try again in a minute.'), {status: 503}));
  return new Promise(resolve => waiting.push(resolve));
}
function release() {
  const next = waiting.shift();
  if (next) next(); else running--;
}
const cache = new Map();
const CACHE_MS = 10 * 60e3;

function send(res, status, body, headers = {}) {
  res.writeHead(status, {'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', ...headers});
  res.end(body);
}
function json(res, status, value, headers) {
  send(res, status, JSON.stringify(value), {'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers});
}

async function readBody(req, limit) {
  let body = '';
  for await (const part of req) {
    body += part;
    if (body.length > limit) throw Object.assign(Error('Request too large.'), {status: 413});
  }
  return body;
}

async function handleApi(req, res, url) {
  const origin = req.headers.origin;
  const cors = {};
  if (origin) {
    // Allowed: the configured origins (GitHub Pages) and the app served by this same host.
    const sameHost = origin === 'https://' + req.headers.host || origin === 'http://' + req.headers.host;
    if (!allowedOrigins.has(origin) && !sameHost) return json(res, 403, {error: 'This origin may not use the capture service.'});
    Object.assign(cors, {'Access-Control-Allow-Origin': origin, Vary: 'Origin'});
  }
  if (req.method === 'OPTIONS') {
    return send(res, 204, '', {...cors, 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '600'});
  }
  if (url.pathname === '/api/health' && req.method === 'GET') {
    return json(res, 200, {ok: true, version: VERSION, busy: running >= MAX_CONCURRENT, queue: waiting.length}, cors);
  }
  if (url.pathname !== '/api/capture') return json(res, 404, {error: 'Not found.'}, cors);
  if (req.method !== 'POST') return json(res, 405, {error: 'Use POST.'}, cors);
  if (!String(req.headers['content-type'] || '').startsWith('application/json')) return json(res, 415, {error: 'Send JSON.'}, cors);

  let input;
  try { input = JSON.parse(await readBody(req, 4096)); } catch (e) { return json(res, e.status || 400, {error: e.status ? e.message : 'Send JSON like {"url": "https://example.com"}.'}, cors); }
  let target;
  try { target = parseTarget(input && input.url); } catch (e) { return json(res, 400, {error: e.message}, cors); }
  const wide = input.wide === true;
  const key = (wide ? 'w ' : 'p ') + target.href;
  const cached = cache.get(key);
  if (cached && Date.now() - cached.at < CACHE_MS) return send(res, 200, cached.body, {'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...cors});

  const limited = allowRequest(clientAddress(req));
  if (limited) return json(res, 429, {error: limited}, {...cors, 'Retry-After': '60'});
  try { await slot(); } catch (e) { return json(res, 503, {error: e.message}, {...cors, 'Retry-After': '30'}); }
  const started = Date.now();
  try {
    const result = await capture(target.href, {wide});
    const body = JSON.stringify(result);
    cache.set(key, {at: Date.now(), body});
    while (cache.size > 8) cache.delete(cache.keys().next().value);
    console.log(`capture ok ${target.hostname} ${Date.now() - started}ms ${Math.round(body.length / 1024)}KB`);
    return send(res, 200, body, {'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...cors});
  } catch (e) {
    const message = String(e && e.message || 'Capture failed.').split('\n')[0].replace(/^page\.goto: /, '').slice(0, 200);
    console.log(`capture failed ${target.hostname} ${Date.now() - started}ms ${message}`);
    if (/browserType\.launch|Executable doesn't exist|Target page, context or browser has been closed/.test(message)) await closeBrowser();
    const friendly = /net::ERR_NAME_NOT_RESOLVED|ENOTFOUND/.test(message) ? 'That site name does not resolve.'
      : /Timeout|timed out|too long/i.test(message) ? 'The site took too long to load.'
      : /net::ERR_/.test(message) ? 'The site could not be loaded (' + (message.match(/net::ERR_\w+/) || [''])[0] + ').' : message;
    return json(res, 502, {error: friendly}, cors);
  } finally {
    release();
  }
}

async function handleStatic(req, res, url) {
  if (!STATIC_DIR || !['GET', 'HEAD'].includes(req.method)) return send(res, 404, 'Not found', {'Content-Type': 'text/plain'});
  let pathname = decodeURIComponent(url.pathname);
  if (pathname.endsWith('/')) pathname += 'index.html';
  const file = path.resolve(STATIC_DIR, '.' + pathname);
  if (!file.startsWith(STATIC_DIR + path.sep)) return send(res, 404, 'Not found', {'Content-Type': 'text/plain'});
  try {
    const body = await fs.readFile(file);
    send(res, 200, req.method === 'HEAD' ? '' : body, {'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache'});
  } catch {
    send(res, 404, 'Not found', {'Content-Type': 'text/plain'});
  }
}

function createServer() {
  return http.createServer((req, res) => {
    const url = new URL(req.url, 'http://local');
    const handler = url.pathname.startsWith('/api/') ? handleApi : handleStatic;
    handler(req, res, url).catch(e => {
      console.error(e);
      if (!res.headersSent) json(res, 500, {error: 'Server error.'});
    });
  });
}

if (require.main === module) {
  const server = createServer();
  server.requestTimeout = 90e3;
  server.listen(PORT, HOST, () => console.log(`capture service ${VERSION} on http://${HOST}:${PORT} (origins: ${[...allowedOrigins].join(', ')})`));
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, async () => { server.close(); await closeBrowser(); process.exit(0); });
}

module.exports = {createServer, allowRequest};
