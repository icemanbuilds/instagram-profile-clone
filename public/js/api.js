/* The only network calls the app makes: a health check and an explicit capture. */
(function () {
  'use strict';
  // Public capture endpoint used when the app is served from GitHub Pages.
  // Any other host (the Oracle service, localhost) serves the API itself.
  const PUBLIC_ENDPOINT = window.CLEARDAY_ENDPOINT || '';

  function base() {
    const custom = (Store.readPrefs().endpoint || '').trim();
    if (custom) return custom.replace(/\/$/, '');
    if (location.hostname.endsWith('github.io')) return PUBLIC_ENDPOINT.replace(/\/$/, '');
    return '';   // same origin
  }

  async function health(timeoutMs = 6000) {
    const b = base();
    if (location.hostname.endsWith('github.io') && !b) return {ok: false, error: 'No capture service is configured.'};
    try {
      const res = await fetch(b + '/api/health', {signal: AbortSignal.timeout(timeoutMs), cache: 'no-store'});
      if (!res.ok) return {ok: false, error: 'Capture service answered ' + res.status + '.'};
      return Object.assign({ok: true}, await res.json());
    } catch {
      return {ok: false, error: 'Capture service unreachable.'};
    }
  }

  async function capture(url, {wide = false} = {}) {
    let res;
    try {
      res = await fetch(base() + '/api/capture', {
        method: 'POST', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({url, wide}), signal: AbortSignal.timeout(90000)
      });
    } catch (error) {
      throw Error(error.name === 'TimeoutError' ? 'The capture took longer than 90 seconds.' : 'The capture service could not be reached. You can still add photos in Settings.');
    }
    const text = await res.text();
    let data;
    try { data = JSON.parse(text); } catch { throw Error('The capture service sent an unexpected answer (' + res.status + ').'); }
    if (!res.ok) throw Error(data.error || 'Capture failed (' + res.status + ').');
    return data;
  }

  function normaliseUrl(value) {
    value = String(value || '').trim();
    if (!value) throw Error('Paste a web address first.');
    if (!/^[a-z][a-z0-9+.-]*:/i.test(value)) value = 'https://' + value;
    const url = new URL(value);
    if (!/^https?:$/.test(url.protocol)) throw Error('Only http and https addresses can be captured.');
    return url.href;
  }

  window.Api = {base, health, capture, normaliseUrl};
})();
