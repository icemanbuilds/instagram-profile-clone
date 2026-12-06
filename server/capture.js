'use strict';
// Renders one public page in headless Chromium and returns crops for a profile:
// a header from the top of the page, and posts (image crops, or full-width page
// slices grouped into carousels by section). Deterministic code only.
const {settlePage, measurePage} = require('./regions');
const {fetchResource, parseTarget} = require('./network');

const PHONE = {width: 390, height: 844, scale: 2};
const MAX_HEIGHT = 6500;
const MOBILE_UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36';
const ALLOWED_TYPES = new Set(['document', 'stylesheet', 'image', 'font', 'script', 'fetch', 'xhr', 'manifest', 'other']);

// Errors about the target site carry a kind so the server can answer with a
// specific, non-gateway status (gateways and tunnels replace 502/503/504 bodies).
class CaptureError extends Error {
  constructor(kind, message, siteStatus) {
    super(message);
    this.kind = kind;
    if (siteStatus) this.siteStatus = siteStatus;
  }
}
const BLOCKING_STATUS = new Set([401, 403, 429, 999]);
const WALLED_HOSTS = /(^|\.)(instagram\.com|facebook\.com|threads\.net|x\.com|twitter\.com|linkedin\.com|tiktok\.com)$/i;

let chromium;
function loadPlaywright() {
  if (!chromium) chromium = require(process.env.PLAYWRIGHT_CORE || 'playwright-core').chromium;
  return chromium;
}

let browserPromise = null;
function getBrowser() {
  if (!browserPromise) {
    browserPromise = loadPlaywright().launch({
      executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
      headless: true,
      chromiumSandbox: process.env.CHROMIUM_SANDBOX === '1',
      args: ['--disable-dev-shm-usage', '--disable-gpu', '--no-first-run', '--mute-audio', '--disable-extensions']
    }).then(browser => {
      browser.on('disconnected', () => { browserPromise = null; });
      return browser;
    }, error => { browserPromise = null; throw error; });
  }
  return browserPromise;
}
async function closeBrowser() {
  const pending = browserPromise;
  browserPromise = null;
  if (pending) await (await pending).close().catch(() => {});
}

function toDataUrl(body, type) {
  return 'data:' + type + ';base64,' + body.toString('base64');
}

async function fetchAvatar(candidates, budget, signal, read) {
  for (const href of candidates) {
    if (!href || href.startsWith('data:')) continue;
    try {
      const res = await read(href, budget, signal, MOBILE_UA);
      const type = (res.headers['content-type'] || '').split(';')[0].trim();
      if (res.status !== 200 || !/^image\/(png|jpeg|gif|webp|svg\+xml|x-icon|vnd\.microsoft\.icon)$/.test(type)) continue;
      if (res.body.length < 200 || res.body.length > 1.5 * 1024 * 1024) continue;
      return toDataUrl(res.body, type);
    } catch { /* try the next candidate */ }
  }
  return '';
}

function buildPosts(info) {
  const posts = [];
  const highlights = [];
  if (info.images.length >= 4) {
    for (const img of info.images) {
      const slides = [{box: img.box}];
      if (img.cardBox) slides.push({box: img.cardBox});
      posts.push({label: img.caption.split('\n')[0].slice(0, 80), caption: img.caption, y: img.box.y, slides});
    }
  } else {
    let current = null;
    for (const band of info.bands) {
      const perPost = info.sections.length >= 2 ? 5 : 2;
      if (!current || current.section !== band.section || current.slides.length >= perPost) {
        const label = band.section >= 0 ? info.sections[band.section].label : (band.caption.split('\n')[0] || info.title);
        current = {label: label.slice(0, 80), caption: '', y: band.y, section: band.section, slides: []};
        posts.push(current);
      }
      current.slides.push({box: {x: 0, y: band.y, w: info.width, h: band.h}, pad: true});
      current.caption = (current.caption + '\n' + band.caption).trim().slice(0, 1200);
    }
  }
  const used = new Set();
  info.sections.forEach((section, n) => {
    const index = posts.findIndex(p => p.section === undefined ? p.y >= section.y - 2 : p.section === n);
    if (index < 0 || used.has(index) || highlights.length >= 8) return;
    used.add(index);
    highlights.push({label: section.label.slice(0, 40), post: index});
  });
  return {posts: posts.slice(0, 36), highlights, mode: info.images.length >= 4 ? 'images' : 'sections'};
}

async function capture(input, {wide = false, read = fetchResource, timeoutMs = 50000} = {}) {
  const target = parseTarget(input);
  const controller = new AbortController();
  const budget = {bytes: 0, requests: 0};
  let documentError = null;
  let documentStatus = 0;
  const browser = await getBrowser();
  const context = await browser.newContext({
    viewport: {width: PHONE.width, height: PHONE.height}, deviceScaleFactor: PHONE.scale,
    isMobile: false, hasTouch: true, userAgent: MOBILE_UA, locale: 'en-US',
    reducedMotion: 'reduce', serviceWorkers: 'block', acceptDownloads: false
  });
  const timer = setTimeout(() => { controller.abort(); context.close().catch(() => {}); }, timeoutMs);
  try {
    await context.routeWebSocket('**/*', socket => socket.close());
    await context.route('**/*', async route => {
      const req = route.request();
      const url = req.url();
      if (url.startsWith('data:') || url.startsWith('blob:')) return route.continue();
      if (req.method() !== 'GET' || !ALLOWED_TYPES.has(req.resourceType())) return route.abort();
      try {
        const res = await read(url, budget, controller.signal, MOBILE_UA);
        if (req.isNavigationRequest() && req.frame() === req.frame().page().mainFrame()) documentStatus = res.status;
        await route.fulfill({status: res.status, headers: res.headers, body: res.body});
      } catch (error) {
        // Remember why the page itself failed; Chromium only reports net::ERR_FAILED.
        if (req.isNavigationRequest() && !documentError) documentError = error;
        await route.abort().catch(() => {});
      }
    });
    const page = await context.newPage();
    const response = await page.goto(target.href, {waitUntil: 'domcontentloaded', timeout: 22000});
    if (!response) throw new CaptureError('unreachable', 'The site did not answer.');
    const status = response.status();
    if (BLOCKING_STATUS.has(status)) throw new CaptureError('blocked', 'The site refused the capture (HTTP ' + status + ').', status);
    if (status >= 400) throw new CaptureError('site-error', 'The site answered with HTTP ' + status + '.', status);
    // Login walls answer 200: a login URL, or a password box on a site known to require one.
    const landed = new URL(page.url());
    const loginUrl = /(^|\/)(accounts\/login|login|signin|sign-in|authwall|checkpoint)(\/|$|\?)/i.test(landed.pathname);
    const passwordBox = await page.locator('input[type=password]').first().isVisible().catch(() => false);
    // Login-walled platforms answer logged-out servers with a login or "not found" page.
    const wallTitle = WALLED_HOSTS.test(landed.hostname) && /page not found|log ?in|sign ?up|sign ?in|not available|something went wrong/i.test(await page.title().catch(() => ''));
    if (loginUrl || wallTitle || (passwordBox && WALLED_HOSTS.test(landed.hostname))) {
      throw new CaptureError('blocked', 'The site shows a login page instead of its content.', status);
    }
    await page.waitForLoadState('load', {timeout: 6000}).catch(() => {});
    await page.waitForLoadState('networkidle', {timeout: 2500}).catch(() => {});
    // Scroll once through the page so lazy images load, then return to the top.
    await page.evaluate(async max => {
      const step = innerHeight * .8;
      for (let y = 0; y < Math.min(max, document.documentElement.scrollHeight); y += step) {
        scrollTo(0, y);
        await new Promise(r => setTimeout(r, 110));
      }
      scrollTo(0, 0);
    }, MAX_HEIGHT);
    await page.waitForTimeout(500);
    await page.evaluate(settlePage);
    await page.evaluate(async () => {
      await Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 1500))]);
      await Promise.all([...document.images].filter(i => !i.complete).map(i => Promise.race([i.decode().catch(() => {}), new Promise(r => setTimeout(r, 1500))])));
    });
    const info = await page.evaluate(measurePage, {maxHeight: MAX_HEIGHT, headMin: .62, headMax: 1.05});
    // Single-page apps set their title late, so check for a login wall again once settled.
    const settledHost = new URL(info.url).hostname;
    const walledNow = WALLED_HOSTS.test(settledHost) && (/page not found|log ?in|sign ?up|sign ?in|not available|something went wrong/i.test(info.title) ||
      /(^|\/)(accounts\/login|login|signin|authwall|checkpoint)(\/|$|\?)/i.test(new URL(info.url).pathname) ||
      await page.locator('input[type=password]').first().isVisible().catch(() => false));
    if (walledNow) throw new CaptureError('blocked', 'The site shows a login page instead of its content.', documentStatus || 200);
    const cdp = await context.newCDPSession(page);
    const shot = await cdp.send('Page.captureScreenshot', {format: 'png', captureBeyondViewport: true, fromSurface: true,
      clip: {x: 0, y: 0, width: info.width, height: info.height, scale: PHONE.scale}});

    let wideShot = null;
    if (wide) {
      await page.setViewportSize({width: 1280, height: 900});
      await page.waitForTimeout(600);
      const wideInfo = await page.evaluate(measurePage, {maxHeight: 1400, headMin: .2, headMax: .36});
      const shotWide = await cdp.send('Page.captureScreenshot', {format: 'jpeg', quality: 86, captureBeyondViewport: true, fromSurface: true,
        clip: {x: 0, y: 0, width: 1280, height: wideInfo.header, scale: .75}});
      wideShot = {src: 'data:image/jpeg;base64,' + shotWide.data, w: 960, h: Math.round(wideInfo.header * .75)};
    }

    const {posts, highlights, mode} = buildPosts(info);
    const editor = await context.newPage();
    const crops = await editor.evaluate(async ({png, info, posts, scale}) => {
      const img = new Image();
      img.src = 'data:image/png;base64,' + png;
      await img.decode();
      // pad: page slices are shown in 3:4 tiles, so a short slice gets the page
      // background below it instead of being cropped at the sides.
      const out = (box, maxW, quality, pad) => {
        const sw = box.w * scale, sh = box.h * scale;
        const w = Math.min(sw, maxW), h = Math.max(1, Math.round(sh * w / sw));
        const c = document.createElement('canvas');
        c.width = w; c.height = pad ? Math.max(h, Math.round(w * 4 / 3)) : h;
        const g = c.getContext('2d');
        g.fillStyle = info.background; g.fillRect(0, 0, w, c.height);
        g.drawImage(img, box.x * scale, box.y * scale, sw, sh, 0, 0, w, h);
        return c.toDataURL('image/jpeg', quality);
      };
      return {
        header: out({x: 0, y: 0, w: info.width, h: info.header}, 780, .88),
        posts: posts.map(p => p.slides.map(s => out(s.box, 780, .82, s.pad)))
      };
    }, {png: shot.data, info, posts, scale: PHONE.scale});

    const avatar = await fetchAvatar([info.icon, info.ogImage], budget, controller.signal, read);
    const host = new URL(info.url).hostname.replace(/^www\./, '');
    return {
      url: info.url,
      title: info.title,
      name: info.siteName || info.title.split(/\s[|\-–:]\s/)[0].slice(0, 60),
      username: host,
      bio: info.bio,
      avatar,
      background: info.background,
      mode,
      header: {src: crops.header, w: info.width, h: info.header},
      wideHeader: wideShot,
      posts: posts.map((p, i) => ({label: p.label, caption: p.caption, slides: crops.posts[i]})),
      highlights
    };
  } catch (error) {
    if (error instanceof CaptureError) throw error;
    let message = String(error && error.message || '');
    // Chromium aborts navigation on an error status with an empty body; use the status we saw.
    if (/ERR_HTTP_RESPONSE_CODE_FAILURE|ERR_INVALID_RESPONSE/.test(message) && documentStatus >= 400) {
      if (BLOCKING_STATUS.has(documentStatus)) throw new CaptureError('blocked', 'The site refused the capture (HTTP ' + documentStatus + ').', documentStatus);
      throw new CaptureError('site-error', 'The site answered with HTTP ' + documentStatus + '.', documentStatus);
    }
    if (documentError && /net::ERR_FAILED|net::ERR_ABORTED/.test(message)) {
      const reason = String(documentError.message || documentError.code || '');
      if (/private or reserved/.test(reason)) throw new CaptureError('unreachable', 'That address is private or reserved.');
      if (/too long/.test(reason)) throw new CaptureError('timeout', 'The site took too long to load.');
      message = (documentError.code || '') + ' ' + reason;
    }
    if (controller.signal.aborted || /Timeout|timed out|took too long/i.test(message)) throw new CaptureError('timeout', 'The site took too long to load.');
    if (/net::ERR_NAME_NOT_RESOLVED|ENOTFOUND|EAI_AGAIN/.test(message)) throw new CaptureError('unreachable', 'That site name does not resolve.');
    if (/net::ERR_(BLOCKED_BY_RESPONSE|ACCESS_DENIED)/.test(message)) throw new CaptureError('blocked', 'The site refused the capture.');
    if (/net::ERR_\w+|ECONNREFUSED|ECONNRESET|EHOSTUNREACH|certificate|SSL/i.test(message)) {
      throw new CaptureError('unreachable', 'The site could not be loaded (' + ((message.match(/net::ERR_\w+|E[A-Z]+/) || ['connection error'])[0]) + ').');
    }
    throw error;
  } finally {
    clearTimeout(timer);
    await context.close().catch(() => {});
  }
}

module.exports = {capture, closeBrowser, buildPosts, CaptureError, WALLED_HOSTS};
