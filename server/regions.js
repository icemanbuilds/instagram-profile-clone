'use strict';
// Both functions run inside the captured page (page.evaluate), so they must be
// self-contained. They return geometry and text only, never source markup.

// Pin sticky and fixed chrome so it appears once at the top instead of on every
// slice, and remove fixed overlays (cookie banners, chat bubbles, modals).
function settlePage() {
  const vw = innerWidth, vh = innerHeight;
  for (const el of document.querySelectorAll('body *')) {
    const style = getComputedStyle(el);
    if (style.position !== 'fixed' && style.position !== 'sticky') continue;
    const r = el.getBoundingClientRect();
    const topBar = r.top <= 4 && r.height < Math.min(160, vh * .3) && r.width > vw * .6;
    if (style.position === 'sticky') el.style.setProperty('position', 'relative', 'important');
    else if (topBar && scrollY < 2) el.style.setProperty('position', 'absolute', 'important');
    else el.style.setProperty('display', 'none', 'important');
  }
  // Consent banners that sit in the page flow rather than floating over it.
  const consent = /(^|[-_ ])(cookie|cookies|consent|gdpr|cmp|onetrust|cookiebanner)([-_ ]|$)/i;
  for (const el of document.querySelectorAll('body [id],body [class],body [aria-label]')) {
    if (el === document.body || el.matches('main,article') || !el.isConnected) continue;
    const name = [el.id, typeof el.className === 'string' ? el.className : '', el.getAttribute('aria-label') || ''].join(' ');
    if (!consent.test(name)) continue;
    const text = (el.innerText || '').trim();
    if (text.length > 1600 || !el.querySelector('button,a,input')) continue;
    if (!/cookie|consent|privacy/i.test(text)) continue;
    el.style.setProperty('display', 'none', 'important');
  }
  document.documentElement.style.setProperty('scroll-behavior', 'auto', 'important');
}

function measurePage(options) {
  const width = innerWidth;
  const maxHeight = options.maxHeight;
  const height = Math.min(maxHeight, Math.max(document.documentElement.scrollHeight, document.body?.scrollHeight || 0));
  const clean = value => (value || '').replace(/\s+/g, ' ').trim();
  const meta = name => clean(document.querySelector(`meta[name="${name}"],meta[property="${name}"]`)?.content);
  const visible = el => el.checkVisibility ? el.checkVisibility({checkOpacity: true, checkVisibilityCSS: true}) : true;

  // 1. Text line boxes. A cut is safe only between lines, never through one.
  const lines = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
    acceptNode: node => node.textContent.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT
  });
  const range = document.createRange();
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.parentElement || !visible(node.parentElement)) continue;
    range.selectNodeContents(node);
    for (const r of range.getClientRects()) {
      if (r.width < 1 || r.height < 1 || r.right < 0 || r.left > width) continue;
      const top = r.top + scrollY, bottom = r.bottom + scrollY;
      if (top < height) lines.push([Math.floor(top), Math.ceil(Math.min(bottom, height))]);
    }
  }
  // Media and form controls are atomic too: never slice through a button or a short image.
  for (const el of document.querySelectorAll('img,svg,video,canvas,button,input,select,textarea,iframe')) {
    const r = el.getBoundingClientRect();
    if (r.height < 4 || r.height > 260 || r.width < 4 || !visible(el)) continue;
    lines.push([Math.floor(r.top + scrollY), Math.ceil(r.bottom + scrollY)]);
  }
  lines.sort((a, b) => a[0] - b[0]);
  const busy = [];
  for (const [a, b] of lines) {
    const last = busy[busy.length - 1];
    if (last && a <= last[1] + 1) last[1] = Math.max(last[1], b); else busy.push([a, b]);
  }
  // Gaps between busy rows. A cut is chosen inside a gap in [min, target],
  // preferring wide gaps (between cards or paragraphs) near the target.
  const gaps = [];
  let prev = 0;
  for (const [a, b] of busy) { if (a > prev) gaps.push([prev, a]); prev = Math.max(prev, b); }
  if (prev < height) gaps.push([prev, height]);
  function safeCut(min, target) {
    target = Math.min(target, height);
    if (target >= height) return height;
    const inWindow = gaps.filter(([a, b]) => b > min && a < target);
    if (!inWindow.length) return null;
    const wide = inWindow.filter(([a, b]) => b - a >= 14 && Math.min(b, target) > min + (target - min) * .35);
    const [a, b] = (wide.length ? wide : inWindow).at(-1);
    const top = Math.max(a, min), bottom = Math.min(b, target);
    return Math.round(Math.min(bottom, top + Math.min(20, (b - a) / 2)));
  }

  // 2. Header: the top of the page, cut in a gap between lines.
  const headMin = Math.round(width * options.headMin), headMax = Math.round(width * options.headMax);
  // If a section heading starts inside the header window, end the header just above it.
  const firstHeading = [...document.querySelectorAll('main h1,main h2,h2')]
    .map(h => Math.floor(h.getBoundingClientRect().top + scrollY))
    .find(y => y > headMin * .55 && y < headMax);
  const headTarget = firstHeading ? firstHeading - 2 : headMax;
  const headFloor = firstHeading ? Math.round(headMin * .5) : headMin;
  const header = Math.max(80, Math.min(height, safeCut(headFloor, headTarget) ?? headTarget));

  // 3. Section starts: headings below the header.
  const main = document.querySelector('main,[role=main],#main,#content,article') || document.body;
  let headingEls = [...main.querySelectorAll('h1,h2')];
  if (headingEls.length < 3) headingEls = [...main.querySelectorAll('h1,h2,h3')];
  const sections = [];
  for (const h of headingEls) {
    if (!visible(h) || h.closest('nav,footer')) continue;
    const r = h.getBoundingClientRect();
    const y = Math.floor(r.top + scrollY);
    const label = clean(h.innerText).slice(0, 60);
    if (r.height < 4 || !label || y < header - 4 || y >= height) continue;
    sections.push({y, label});
  }

  // 4. Images: used as posts when the page is image-led.
  const images = [], seen = new Set();
  const cardSel = 'article,figure,li,[class*=card],[class*=product],[class*=item]';
  for (const img of document.images) {
    const r = img.getBoundingClientRect();
    const src = img.currentSrc || img.src;
    if (!img.complete || img.naturalWidth < 100 || r.width < Math.min(110, width * .25) || r.height < 90 || seen.has(src) || !visible(img)) continue;
    const y = Math.floor(r.top + scrollY);
    if (y < 0 || r.bottom + scrollY > height || r.left < -2 || r.right > width + 2) continue;
    seen.add(src);
    const box = {x: Math.max(0, Math.floor(r.left)), y, w: Math.min(width, Math.ceil(r.right)) - Math.max(0, Math.floor(r.left)), h: Math.ceil(r.height)};
    const card = img.parentElement?.closest(cardSel);
    let cardBox = null, caption = clean(img.alt || img.title);
    if (card && card !== main && card !== document.body) {
      const c = card.getBoundingClientRect();
      const cy = Math.floor(c.top + scrollY);
      if (c.height > r.height + 24 && c.height < width * 1.8 && cy >= 0 && c.bottom + scrollY <= height) {
        cardBox = {x: Math.max(0, Math.floor(c.left)), y: cy, w: Math.min(width, Math.ceil(c.right)) - Math.max(0, Math.floor(c.left)), h: Math.ceil(c.height)};
      }
      caption = clean(card.innerText).slice(0, 600) || caption;
    }
    images.push({box, cardBox, caption: caption || clean(document.title)});
    if (images.length >= 30) break;
  }

  // 5. Page bands: full-width slices with a 3:4 shape, cut only between lines
  //    and before a heading when one starts in the lower half of a slice.
  const slideH = Math.round(width * 4 / 3);
  const bands = [];
  const sectionAt = y => { let s = -1; sections.forEach((sec, i) => { if (sec.y <= y + 2) s = i; }); return s; };
  let y = header;
  while (y < height - 40 && bands.length < 60) {
    let end = y + slideH;
    const next = sections.find(s => s.y > y + slideH * .45 && s.y < end);
    if (next) end = safeCut(y + slideH * .45, next.y - 2) ?? next.y;
    else end = safeCut(y + slideH * .55, end) ?? end;
    end = Math.min(end, height);
    if (end - y < 40) break;
    bands.push({y, h: end - y, section: sectionAt(y + (end - y) * .45)});
    y = end;
  }
  // A last sliver joins the slice before it so no post is nearly empty.
  const tail = bands[bands.length - 1];
  if (bands.length > 1 && tail.h < slideH * .3) { bands.pop(); bands[bands.length - 1].h += tail.h; }

  const text = (y0, y1) => {
    const parts = [];
    for (const el of main.querySelectorAll('h1,h2,h3,h4,p,li,blockquote,figcaption,td,dt,dd,pre')) {
      const r = el.getBoundingClientRect(), top = r.top + scrollY;
      if (top >= y0 && top < y1 && !el.parentElement.closest('p,li,blockquote,td,dd,pre')) parts.push(clean(el.innerText));
      if (parts.join(' ').length > 700) break;
    }
    return parts.filter(Boolean).join('\n').slice(0, 900);
  };
  for (const b of bands) b.caption = text(b.y, b.y + b.h);

  const background = getComputedStyle(document.body).backgroundColor;
  // Avatar candidates: icons big enough for a 150px circle (or SVG). Tiny favicons are skipped.
  const icons = [...document.querySelectorAll('link[rel~="apple-touch-icon"],link[rel~="apple-touch-icon-precomposed"],link[rel~="icon"]')]
    .map(l => {
      const declared = Math.max(0, ...String(l.getAttribute('sizes') || '').split(/\s+/).map(v => parseInt(v, 10) || 0));
      const svg = /svg/.test(l.type) || /\.svg(\?|$)/i.test(l.href);
      const size = svg ? 512 : declared || (/apple/.test(l.rel) ? 180 : 0);
      return {href: l.href, size};
    })
    .filter(i => i.size >= 64).sort((a, b) => b.size - a.size).map(i => i.href);
  return {
    url: location.href,
    width, height, header,
    title: clean(document.title).slice(0, 140) || location.hostname,
    siteName: meta('og:site_name').slice(0, 60),
    bio: (meta('description') || meta('og:description')).slice(0, 220),
    icon: icons[0] || '',
    ogImage: meta('og:image'),
    background: background && background !== 'rgba(0, 0, 0, 0)' ? background : '#ffffff',
    sections, images, bands, slideH
  };
}

module.exports = {settlePage, measurePage};
