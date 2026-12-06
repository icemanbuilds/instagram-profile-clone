'use strict';
// Every request the headless browser makes goes through fetchResource: the
// host is resolved here, checked against private ranges, and the connection
// is pinned to that checked address, so DNS rebinding cannot reach the LAN.
const http = require('node:http');
const https = require('node:https');
const dns = require('node:dns/promises');
const net = require('node:net');
const os = require('node:os');

const MiB = 1024 * 1024;
const LIMITS = {perResource: 8 * MiB, perCapture: 30 * MiB, requests: 180, redirects: 5, timeoutMs: 9000};

const denied = new net.BlockList();
for (const [prefix, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
  ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
  ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24],
  ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4]
]) denied.addSubnet(prefix, bits, 'ipv4');
for (const nic of Object.values(os.networkInterfaces()).flat()) {
  if (nic.family === 'IPv4') denied.addAddress(nic.address, 'ipv4');
}
// The host's own public address (behind NAT it is not on any interface).
for (const address of (process.env.DENY_ADDRESSES || '').split(',').map(s => s.trim()).filter(Boolean)) {
  if (net.isIPv4(address)) denied.addAddress(address, 'ipv4');
}

function publicAddress(address) {
  return net.isIPv4(address) && !denied.check(address, 'ipv4');
}

function parseTarget(value) {
  let url;
  try { url = new URL(String(value)); } catch { throw Error('Enter a full web address, starting with https://'); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password ||
      (url.port && !['80', '443'].includes(url.port)) || url.hostname.startsWith('[') ||
      (!url.hostname.includes('.') && !net.isIP(url.hostname)) ||
      /(?:^|\.)(?:localhost|local|internal|lan|home|arpa)\.?$/i.test(url.hostname)) {
    throw Error('Enter a public http or https website on the standard port.');
  }
  if (net.isIP(url.hostname) && !publicAddress(url.hostname)) throw Error('That address is private or reserved.');
  return url;
}

async function resolvePublic(hostname, resolver = dns.lookup) {
  if (net.isIP(hostname)) {
    if (!publicAddress(hostname)) throw Error('That address is private or reserved.');
    return hostname;
  }
  const records = await resolver(hostname, {family: 4, all: true});
  if (!records.length || records.some(({address}) => !publicAddress(address))) throw Error('That address is private or reserved.');
  return records[0].address;
}

const PASS_HEADERS = ['content-type', 'cache-control', 'last-modified', 'access-control-allow-origin'];

function readResource(url, address, budget, signal, userAgent) {
  const client = url.protocol === 'https:' ? https : http;
  return new Promise((resolve, reject) => {
    const req = client.get(url, {
      agent: false, signal, family: 4, servername: net.isIP(url.hostname) ? undefined : url.hostname,
      lookup: (_host, _opts, done) => done(null, address, 4),
      headers: {'User-Agent': userAgent, 'Accept-Encoding': 'identity', Accept: '*/*', 'Accept-Language': 'en-US,en;q=0.8'}
    }, res => {
      const location = res.headers.location;
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && location) {
        res.destroy();
        return resolve({location});
      }
      let length = 0;
      const chunks = [];
      res.on('error', reject);
      res.on('data', part => {
        length += part.length;
        budget.bytes += part.length;
        if (length > LIMITS.perResource || budget.bytes > LIMITS.perCapture) res.destroy(Error('The page is larger than the capture limit.'));
        else chunks.push(part);
      });
      res.on('end', () => {
        const headers = {};
        for (const name of PASS_HEADERS) if (typeof res.headers[name] === 'string') headers[name] = res.headers[name];
        // Cookies and refresh headers are never forwarded. The page may not open sockets or frames.
        headers['content-security-policy'] = "connect-src 'none'; worker-src 'none'; frame-src 'none'; object-src 'none'; form-action 'none'";
        resolve({url: url.href, status: res.statusCode, headers, body: Buffer.concat(chunks)});
      });
    });
    req.setTimeout(LIMITS.timeoutMs, () => req.destroy(Error('The site took too long to answer.')));
    req.on('error', reject);
  });
}

async function fetchResource(input, budget, signal, userAgent = 'Mozilla/5.0 (profile-preview capture)', resolver) {
  let target = parseTarget(input);
  for (let hop = 0; hop <= LIMITS.redirects; hop++) {
    signal?.throwIfAborted();
    if (++budget.requests > LIMITS.requests || budget.bytes > LIMITS.perCapture) throw Error('The page asked for too many resources.');
    const pinned = await resolvePublic(target.hostname, resolver);
    const response = await readResource(target, pinned, budget, signal, userAgent);
    if (!response.location) return response;
    target = parseTarget(new URL(response.location, target));
  }
  throw Error('Too many redirects.');
}

module.exports = {LIMITS, publicAddress, parseTarget, resolvePublic, fetchResource};
