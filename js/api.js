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

  // Sites that show a login page or refuse requests from servers.
  const WALLED = /(^|\.)(instagram\.com|facebook\.com|threads\.net|x\.com|twitter\.com|linkedin\.com|tiktok\.com)$/i;
  const SITE_NAMES = {'instagram.com': 'Instagram', 'facebook.com': 'Facebook', 'threads.net': 'Threads', 'x.com': 'X', 'twitter.com': 'X', 'linkedin.com': 'LinkedIn', 'tiktok.com': 'TikTok'};

  function siteName(host) {
    const bare = String(host || '').replace(/^(www\.|m\.)/, '');
    return SITE_NAMES[bare] || bare || 'The site';
  }

  // Turn a service answer into {title, message, kind} the page can show as is.
  function explain(status, data, url) {
    const host = (data && data.host) || new URL(url).hostname;
    const name = siteName(host);
    const kind = data && data.kind;
    if (kind === 'blocked') {
      if (data.loginWalled || WALLED.test(host)) {
        return {kind, title: name + ' blocks automated capture',
          message: name + ' shows a login page or refuses requests that come from servers, so its profiles cannot be captured. Add your own photos instead, or paste the address of a public website.'};
      }
      return {kind, title: 'This site blocks automated capture',
        message: name + ' refused the capture' + (data.siteStatus ? ' (HTTP ' + data.siteStatus + ')' : '') + '. Some sites turn away requests from servers. Try another page, or add your own photos instead.'};
    }
    if (kind === 'unreachable') return {kind, title: 'Site not reachable', message: name + ' could not be reached. ' + (data.error || '') + ' Check the address and try again.'};
    if (kind === 'timeout') return {kind, title: 'Site too slow', message: name + ' took too long to load. Try again, or try a lighter page.'};
    if (kind === 'site-error') return {kind, title: 'The site answered with an error', message: name + ' answered with HTTP ' + (data.siteStatus || status) + '. Check that the address opens in your browser.'};
    if (kind === 'rate-limit' || kind === 'busy') return {kind, title: 'Capture service busy', message: data.error};
    if (data && data.error) return {kind: kind || 'error', title: 'Capture failed', message: data.error};
    return {kind: 'service', title: 'Capture failed', message: 'The capture service returned an unexpected answer (HTTP ' + status + '). Try again in a minute; you can still add photos in Settings.'};
  }

  function fail(info) {
    return Object.assign(Error(info.message), info);
  }

  async function capture(url, {wide = false} = {}) {
    let res;
    try {
      res = await fetch(base() + '/api/capture', {
        method: 'POST', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({url, wide}), signal: AbortSignal.timeout(90000)
      });
    } catch (error) {
      if (error.name === 'TimeoutError') throw fail({kind: 'timeout', title: 'Capture took too long', message: 'The capture took longer than 90 seconds. Try again, or try a lighter page.'});
      throw fail({kind: 'offline', title: 'Capture service unreachable', message: 'The capture service could not be reached. Check your connection. You can still add photos in Settings.'});
    }
    let data = null;
    try { data = JSON.parse(await res.text()); } catch { /* not JSON: handled by explain */ }
    if (!res.ok || !data || !Array.isArray(data.posts)) throw fail(explain(res.status, data, url));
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

  window.Api = {base, health, capture, normaliseUrl, explain};
})();
