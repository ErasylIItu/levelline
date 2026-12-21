// Builds deploy/ for Cloudflare Pages: deploy/lesson-media/<teacher>/<file> for every PICTURE in list.txt,
// with the GIFs that gif2webp.py turned into WebP (map.json) swapped for the WebP. Also deploy/_headers
// (files never change: cache for a year; any site may show them) and paths.json: old name -> new name.
// Audio and video stay on the database server: Cloudflare Pages ignores Range requests (checked 2026-12-21: 200, not 206),
// and Safari on iPhone does not play video without them. They load only when a student presses play.
//   node tools/kz-media/build.mjs
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), deploy = path.join(here, 'deploy');
const rows = fs.readFileSync(path.join(here, 'list.txt'), 'utf8').trim().split('\n').map(l => l.trim().split('|'))
  .filter(([name, , type]) => /^image\//.test(type) && /\.(jpe?g|png|webp|gif)$/i.test(name));
const webp = JSON.parse(fs.readFileSync(path.join(here, 'map.json'), 'utf8'));
fs.rmSync(deploy, { recursive: true, force: true });
const paths = {}; let bytes = 0;
for (const [name] of rows) {
  const swap = webp[name], from = swap ? path.join(here, 'out', swap) : path.join(here, 'files', name), to = swap || name;
  const target = path.join(deploy, 'lesson-media', to);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(from, target);
  bytes += fs.statSync(target).size; paths[name] = to;
}
fs.writeFileSync(path.join(deploy, '_headers'), '/lesson-media/*\n  Cache-Control: public, max-age=31536000, immutable\n  Access-Control-Allow-Origin: *\n  X-Content-Type-Options: nosniff\n');
fs.writeFileSync(path.join(here, 'paths.json'), JSON.stringify(paths, null, 1) + '\n');
console.log(`deploy/: ${rows.length} files, ${(bytes / 1048576).toFixed(1)} MB`);
