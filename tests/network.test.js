'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {parseTarget, publicAddress, resolvePublic, fetchResource} = require('../server/network');

test('accepts ordinary public web addresses', () => {
  assert.equal(parseTarget('https://example.com/a?b=1').hostname, 'example.com');
  assert.equal(parseTarget('http://example.org:80/').hostname, 'example.org');
});

test('rejects schemes, credentials, odd ports and local names', () => {
  for (const bad of ['file:///etc/passwd', 'ftp://example.com/', 'javascript:alert(1)', 'https://user:pw@example.com/',
    'https://example.com:8080/', 'http://localhost/', 'http://printer.local/', 'http://intranet/', 'http://[::1]/',
    'http://metadata.google.internal/', 'not a url']) {
    assert.throws(() => parseTarget(bad), undefined, bad);
  }
});

test('rejects private, loopback, link-local and metadata IP literals', () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.9', '192.168.1.1', '169.254.169.254', '100.64.1.1', '0.0.0.0']) {
    assert.equal(publicAddress(ip), false, ip);
    assert.throws(() => parseTarget('http://' + ip + '/'), undefined, ip);
  }
  assert.equal(publicAddress('93.184.215.14'), true);
});

test('DNS answers pointing at private space are refused', async () => {
  const fake = answers => async () => answers.map(address => ({address, family: 4}));
  await assert.rejects(resolvePublic('evil.example', fake(['10.0.0.5'])), /private/);
  await assert.rejects(resolvePublic('mixed.example', fake(['93.184.215.14', '127.0.0.1'])), /private/);
  assert.equal(await resolvePublic('ok.example', fake(['93.184.215.14'])), '93.184.215.14');
});

test('fetchResource never connects to a host that resolves privately', async () => {
  const resolver = async () => [{address: '127.0.0.1', family: 4}];
  await assert.rejects(fetchResource('http://rebind.example/', {bytes: 0, requests: 0}, undefined, 'test', resolver), /private/);
});
