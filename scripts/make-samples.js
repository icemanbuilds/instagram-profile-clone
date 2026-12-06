/* Draws the nine sample images (original artwork: gradient skies, a sun,
   layered hills, halftone dots). Run: node scripts/make-samples.js */
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');

// Palettes from the design references noted in DESIGN.md (sky, sun and land stops).
const scenes = [
  {sky: ['#FEE2CE', '#FCA3A4', '#E78DA5'], sun: '#FFF6E5', hills: ['#8A7FA9', '#463D62', '#19213D'], sunY: .52},
  {sky: ['#B7E3FB', '#ABE0FD', '#B7CAFA'], sun: '#FFD38A', hills: ['#87AEDE', '#3E60BC', '#19213D'], sunY: .3, water: true},
  {sky: ['#64C5FC', '#B7E3FB', '#FFFFFF'], sun: '#FFF6E5', hills: ['#A4C9B0', '#4F897A', '#153E3B'], sunY: .2, clouds: true},
  {sky: ['#FFF6E5', '#FFD38A', '#F59E3B'], sun: '#FFFFFF', hills: ['#D7BE94', '#AB8665', '#654E40'], sunY: .45},
  {sky: ['#B8E2E6', '#EFF8F9', '#FFF6E5'], sun: '#FFD38A', hills: ['#F4C779', '#C47B36', '#57342C'], sunY: .28, field: true},
  {sky: ['#C9CBF2', '#EFF8F9', '#B8E2E6'], sun: '#FFF6E5', hills: ['#4FB3BF', '#1B6F7E', '#0A2A33'], sunY: .4, water: true},
  {sky: ['#3B6BE0', '#E78DA5', '#F59E3B'], sun: '#FFD38A', hills: ['#BE4155', '#552438', '#1D164D'], sunY: .6},
  {sky: ['#E4E8E4', '#DDE2B7', '#B7CAFA'], sun: '#FFFFFF', hills: ['#AAB771', '#637549', '#283C32'], sunY: .35, clouds: true},
  {sky: ['#59BEFD', '#ABE0FD', '#EFF8F9'], sun: '#FFD38A', hills: ['#B7E3FB', '#4B9EF4', '#0D306F'], sunY: .22, kite: true}
];

const draw = scenes => scenes.map((s, n) => {
  const W = 1080, H = 1440, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  let seed = n * 977 + 13;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const sky = g.createLinearGradient(0, 0, 0, H * .75);
  s.sky.forEach((col, i) => sky.addColorStop(i / (s.sky.length - 1), col));
  g.fillStyle = sky; g.fillRect(0, 0, W, H);
  // halftone sun: dots shrink towards the rim
  const cx = W * (.3 + rnd() * .4), cy = H * s.sunY, R = 170 + rnd() * 60;
  g.fillStyle = s.sun;
  for (let y = cy - R * 1.6; y < cy + R * 1.6; y += 14) for (let x = cx - R * 1.6; x < cx + R * 1.6; x += 14) {
    const d = Math.hypot(x - cx, y - cy) / R;
    const r = d < 1 ? 6.4 : Math.max(0, 6.4 * (1.6 - d) / .6) * .7;
    if (r > .4) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); }
  }
  if (s.clouds) {
    g.fillStyle = 'rgba(255,255,255,.88)';
    for (let k = 0; k < 4; k++) {
      const x0 = rnd() * W, y0 = H * (.12 + rnd() * .25);
      for (let b = 0; b < 7; b++) { g.beginPath(); g.arc(x0 + b * 46 - 140, y0 + Math.sin(b) * 18, 46 + rnd() * 40, 0, Math.PI * 2); g.fill(); }
    }
  }
  // three hill layers
  s.hills.forEach((col, i) => {
    const base = H * (.55 + i * .14);
    g.fillStyle = col;
    g.beginPath(); g.moveTo(0, H);
    const f = .002 + rnd() * .003, ph = rnd() * 9, amp = 50 + rnd() * 70;
    for (let x = 0; x <= W; x += 8) g.lineTo(x, base + Math.sin(x * f + ph) * amp + Math.sin(x * f * 2.7 + ph) * amp * .3);
    g.lineTo(W, H); g.fill();
  });
  if (s.water) {
    const wy = H * .7;
    const water = g.createLinearGradient(0, wy, 0, H);
    water.addColorStop(0, s.sky[1]); water.addColorStop(1, s.hills[1]);
    g.fillStyle = water; g.fillRect(0, wy, W, H - wy);
    g.fillStyle = s.sun;
    for (let y = wy + 12; y < H; y += 22) { const w = 160 * (1 - (y - wy) / (H - wy)) + 20; g.fillRect(cx - w / 2 + Math.sin(y) * 20, y, w, 4); }
  }
  if (s.field) {
    for (let k = 0; k < 140; k++) {
      const x = rnd() * W, y = H * .78 + rnd() * H * .22, r = 6 + (y - H * .78) / 18;
      g.fillStyle = '#FFD38A'; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#57342C'; g.beginPath(); g.arc(x, y, r * .35, 0, Math.PI * 2); g.fill();
    }
  }
  if (s.kite) {
    g.fillStyle = '#F59E3B';
    g.beginPath(); g.moveTo(W * .7, H * .2); g.lineTo(W * .76, H * .28); g.lineTo(W * .7, H * .38); g.lineTo(W * .64, H * .28); g.fill();
    g.strokeStyle = '#19213D'; g.lineWidth = 3; g.beginPath(); g.moveTo(W * .7, H * .38);
    g.bezierCurveTo(W * .6, H * .55, W * .5, H * .6, W * .35, H * .95); g.stroke();
  }
  // grain
  const img = g.getImageData(0, 0, W, H);
  for (let i = 0; i < img.data.length; i += 4) { const v = (rnd() - .5) * 14; img.data[i] += v; img.data[i + 1] += v; img.data[i + 2] += v; }
  g.putImageData(img, 0, 0);
  return c.toDataURL('image/jpeg', .84);
});

(async () => {
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium'});
  const page = await browser.newPage();
  const urls = await page.evaluate(draw, scenes);
  const out = path.join(__dirname, '..', 'public', 'img', 'sample');
  fs.mkdirSync(out, {recursive: true});
  urls.forEach((u, i) => fs.writeFileSync(path.join(out, (i + 1) + '.jpg'), Buffer.from(u.split(',')[1], 'base64')));
  await browser.close();
  console.log('wrote', urls.length, 'images to', out);
})();
