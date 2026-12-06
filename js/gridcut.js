/* Finds the three-column post grid in a screenshot of a profile, using plain
   pixel analysis (no models). Works on {width, height, data} like ImageData,
   so it runs in the browser and in tests.
   Steps: estimate the background colour; find the band of rows that is mostly
   picture (the grid); within it find the background-coloured gutter columns
   that split the width into three equal columns; then find the gutter rows.
   Partial rows cut off by the screen edge are dropped. */
(function (root) {
  'use strict';

  function px(img, x, y) {
    const i = (y * img.width + x) * 4;
    return [img.data[i], img.data[i + 1], img.data[i + 2]];
  }
  function near(a, b, tol) {
    return Math.abs(a[0] - b[0]) <= tol && Math.abs(a[1] - b[1]) <= tol && Math.abs(a[2] - b[2]) <= tol;
  }

  // Most common colour (quantised) in the top 35% of the image: the page background.
  function background(img) {
    const counts = new Map();
    const yEnd = Math.floor(img.height * .35), step = Math.max(1, Math.floor(img.width / 120));
    for (let y = 0; y < yEnd; y += step) for (let x = 0; x < img.width; x += step) {
      const [r, g, b] = px(img, x, y);
      const key = (r >> 3) << 10 | (g >> 3) << 5 | (b >> 3);
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    let best = 0, key = 0;
    for (const [k, n] of counts) if (n > best) { best = n; key = k; }
    return [((key >> 10) & 31) * 8 + 4, ((key >> 5) & 31) * 8 + 4, (key & 31) * 8 + 4];
  }

  function runs(flags, minLen) {
    const out = [];
    let start = -1;
    for (let i = 0; i <= flags.length; i++) {
      if (i < flags.length && flags[i]) { if (start < 0) start = i; }
      else if (start >= 0) { if (i - start >= minLen) out.push([start, i]); start = -1; }
    }
    return out;
  }

  function detect(img, opts = {}) {
    const W = img.width, H = img.height;
    const tol = opts.tolerance || 14;
    const bg = background(img);
    const xs = Math.max(1, Math.floor(W / 200));

    // 1. Rows that are mostly not background are picture rows.
    const pictureRow = new Array(H);
    for (let y = 0; y < H; y++) {
      let n = 0, t = 0;
      for (let x = 0; x < W; x += xs) { t++; if (!near(px(img, x, y), bg, tol)) n++; }
      pictureRow[y] = n / t > .45;
    }
    // Merge picture rows across thin gutters (up to ~2% of the width).
    const maxGap = Math.max(3, Math.round(W * .02));
    const merged = pictureRow.slice();
    for (let y = 0, last = -1e9; y < H; y++) {
      if (pictureRow[y]) { if (y - last > 1 && y - last <= maxGap + 1) for (let k = last + 1; k < y; k++) merged[k] = true; last = y; }
    }
    const bands = runs(merged, Math.round(W * .2));
    if (!bands.length) return {found: false, reason: 'No block of pictures found.', bg};
    // The grid is the lowest tall band (the header above it is mostly background).
    const band = bands.reduce((a, b) => (b[1] - b[0] >= (a[1] - a[0]) * .6 && b[0] > a[0] ? b : a));
    const [gy0, gy1] = band;

    // 2. Columns that stay background through the band are gutters or margins.
    const ys = Math.max(1, Math.floor((gy1 - gy0) / 300));
    const colBg = new Array(W);
    for (let x = 0; x < W; x++) {
      let n = 0, t = 0;
      for (let y = gy0; y < gy1; y += ys) { t++; if (near(px(img, x, y), bg, tol)) n++; }
      colBg[x] = n / t > .93;
    }
    const content = runs(colBg.map(v => !v), Math.round(W * .08));
    let cols;
    if (content.length >= 3) {
      // Pick three neighbouring segments of near-equal width.
      let best = null;
      for (let i = 0; i + 2 < content.length; i++) {
        const seg = content.slice(i, i + 3);
        const widths = seg.map(([a, b]) => b - a);
        const spread = (Math.max(...widths) - Math.min(...widths)) / Math.max(...widths);
        const span = seg[2][1] - seg[0][0];
        if (spread < .12 && (!best || span > best.span)) best = {seg, span};
      }
      if (best) cols = best.seg.map(([a, b]) => ({x: a, w: b - a}));
    }
    let approximate = false;
    if (!cols) {
      // No clean gutters (white tiles, zero gaps): assume an edge-to-edge grid.
      approximate = true;
      const left = content.length ? content[0][0] : 0, right = content.length ? content[content.length - 1][1] : W;
      const gap = Math.max(1, Math.round((right - left) * .005));
      const w = Math.round((right - left - 2 * gap) / 3);
      cols = [0, 1, 2].map(i => ({x: left + i * (w + gap), w}));
    }
    const gapX = Math.max(0, cols[1].x - (cols[0].x + cols[0].w));

    // 3. Gutter rows: background across all three columns.
    const sepRow = new Array(gy1 - gy0);
    for (let y = gy0; y < gy1; y++) {
      let n = 0, t = 0;
      for (const c of cols) for (let x = c.x + 2; x < c.x + c.w - 2; x += xs) { t++; if (near(px(img, x, y), bg, tol)) n++; }
      sepRow[y - gy0] = n / t > .96;
    }
    const tileW = Math.round(cols.reduce((s, c) => s + c.w, 0) / 3);
    let rows = runs(sepRow.map(v => !v), Math.round(tileW * .25)).map(([a, b]) => ({y: gy0 + a, h: b - a}));
    // Rows taller than ~1.5 tiles hide gutters (white photos): split them evenly.
    const expected = guessTileHeight(rows, tileW);
    rows = rows.flatMap(r => {
      const k = Math.round(r.h / (expected + gapX));
      if (k <= 1) return [r];
      const h = (r.h - (k - 1) * gapX) / k;
      return Array.from({length: k}, (_, i) => ({y: Math.round(r.y + i * (h + gapX)), h: Math.round(h)}));
    });
    // Drop partial rows cut by the screen edge or a bottom bar.
    const full = rows.filter(r => r.h >= expected * .9);
    if (!full.length) return {found: false, reason: 'The grid rows are cut off.', bg};
    const tileH = Math.round(full.reduce((s, r) => s + r.h, 0) / full.length);

    // 4. Header: everything above the tab bar line that sits just above the grid.
    let headerBottom = gy0;
    for (let y = gy0 - 1; y > Math.max(0, gy0 - tileW * .6); y--) {
      let n = 0, t = 0;
      for (let x = 0; x < W; x += xs) { t++; if (!near(px(img, x, y), bg, tol)) n++; }
      if (n / t > .85) { headerBottom = y; break; }   // the thin divider above the tabs
    }
    const tabsHeight = Math.round(tileW * .38);
    headerBottom = Math.max(Math.round(H * .08), Math.min(headerBottom, gy0 - tabsHeight));

    return {
      found: true, approximate, bg,
      grid: {left: cols[0].x, top: full[0].y, tileW, tileH, gapX, gapY: full.length > 1 ? Math.max(0, full[1].y - full[0].y - full[0].h) : gapX, rows: full.length, cols: 3},
      header: {top: 0, bottom: headerBottom},
      avatar: findAvatar(img, bg, tol, headerBottom)
    };
  }

  function guessTileHeight(rows, tileW) {
    const plausible = rows.map(r => r.h).filter(h => h > tileW * .9 && h < tileW * 1.45).sort((a, b) => a - b);
    if (plausible.length) return plausible[Math.floor(plausible.length / 2)];
    return Math.round(tileW * 4 / 3);
  }

  // The profile photo: the largest squarish, disc-shaped blob of non-background
  // pixels in the header (connected components on a downsampled mask).
  function findAvatar(img, bg, tol, headerBottom) {
    const W = img.width;
    const f = Math.max(1, Math.round(W / 300));
    const w = Math.floor(W / f), h = Math.floor(headerBottom / f);
    const mask = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) mask[y * w + x] = near(px(img, x * f, y * f), bg, tol) ? 0 : 1;
    const seen = new Uint8Array(w * h);
    let best = null;
    const stack = [];
    for (let i = 0; i < mask.length; i++) {
      if (!mask[i] || seen[i]) continue;
      let minX = w, maxX = 0, minY = h, maxY = 0, n = 0;
      stack.push(i); seen[i] = 1;
      while (stack.length) {
        const j = stack.pop(), x = j % w, y = (j / w) | 0;
        n++;
        if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y;
        for (const k of [j - 1, j + 1, j - w, j + w]) {
          if (k < 0 || k >= mask.length || seen[k] || !mask[k]) continue;
          if ((k === j - 1 && x === 0) || (k === j + 1 && x === w - 1)) continue;
          seen[k] = 1; stack.push(k);
        }
      }
      const bw = maxX - minX + 1, bh = maxY - minY + 1;
      const size = Math.max(bw, bh) * f;
      const squareness = Math.min(bw, bh) / Math.max(bw, bh);
      const fill = n / (bw * bh);
      // A disc fills about 79% of its box; a ring around a pale photo fills less.
      if (squareness < .85 || size < W * .07 || size > W * .42 || fill < .2 || fill > .92 || minX * f > W * .7) continue;
      const score = size * (1 - Math.abs(fill - .785));
      if (!best || score > best.score) best = {x: minX * f, y: minY * f, size: Math.round((bw + bh) / 2 * f), score};
    }
    if (best) return {x: best.x, y: best.y, size: best.size};
    return {x: Math.round(W * .04), y: Math.round(headerBottom * .45), size: Math.round(W * .22), guessed: true};
  }

  function cells(grid) {
    const out = [];
    for (let r = 0; r < grid.rows; r++) for (let c = 0; c < grid.cols; c++) {
      out.push({x: Math.round(grid.left + c * (grid.tileW + grid.gapX)), y: Math.round(grid.top + r * (grid.tileH + grid.gapY)), w: grid.tileW, h: grid.tileH});
    }
    return out;
  }

  // Colour thumbnail (8x8 RGB, each cell averaged over 4x4 samples) for spotting
  // the same tile in overlapping screenshots. Compare with thumbDistance.
  function thumb(img, box) {
    const out = [];
    for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) {
      let r = 0, g = 0, b = 0;
      for (let v = 0; v < 4; v++) for (let u = 0; u < 4; u++) {
        const x = Math.min(img.width - 1, Math.max(0, Math.floor(box.x + (i + (u + .5) / 4) * box.w / 8)));
        const y = Math.min(img.height - 1, Math.max(0, Math.floor(box.y + (j + (v + .5) / 4) * box.h / 8)));
        const p = px(img, x, y);
        r += p[0]; g += p[1]; b += p[2];
      }
      out.push(r / 16, g / 16, b / 16);
    }
    return out;
  }
  // Mean absolute channel difference, 0 to 255. Same tile: under ~6. Different photos: usually over 15.
  const thumbDistance = (a, b) => a.reduce((s, x, i) => s + Math.abs(x - b[i]), 0) / a.length;

  const api = {detect, cells, thumb, thumbDistance, background};
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.GridCut = api;
})(typeof window !== 'undefined' ? window : globalThis);
