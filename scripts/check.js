/* Syntax check every JS file, and enforce two copy rules in the shipped app:
   no em dash characters, and no links to the platform the layout imitates. */
const {execFileSync} = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const walk = dir => fs.readdirSync(dir, {withFileTypes: true}).flatMap(e =>
  e.name === 'node_modules' || e.name.startsWith('.') ? [] : e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]);
const files = walk(root);
let failed = 0;
for (const f of files.filter(f => f.endsWith('.js'))) {
  try { execFileSync(process.execPath, ['--check', f], {stdio: 'pipe'}); } catch (e) { failed++; console.error(String(e.stderr)); }
}
for (const f of walk(path.join(root, 'public')).filter(f => /\.(html|js|css)$/.test(f))) {
  const text = fs.readFileSync(f, 'utf8');
  if (text.includes('—')) { failed++; console.error('em dash in', path.relative(root, f)); }
  if (/https?:\/\/(www\.)?instagram\.com/.test(text)) { failed++; console.error('platform link in', path.relative(root, f)); }
}
console.log(failed ? failed + ' problem(s)' : 'check ok: ' + files.filter(f => f.endsWith('.js')).length + ' JS files');
process.exitCode = failed ? 1 : 0;
