// Runs the site from this folder against the Servercore TRIAL server instead of the live Supabase in Seoul:
//   node tools/server/site-on-trial.mjs  ->  http://127.0.0.1:8796
// The files on disk are not changed: the Seoul address and key are swapped only in what this server sends.
// Only invented people live on the trial server (loadtest-*@example.com, source-teacher@example.com).
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), PORT = +(process.env.PORT || 8796);
const LIVE = 'https://izquloyftswhpxkkdvoa.supabase.co', LIVE_KEY = /sb_publishable_iVCJtrzRSt8ggVwy4_zpdg_gC3b6v0D/g;
const TRIAL = process.env.TRIAL_API || 'https://213-148-5-185.sslip.io';
const TRIAL_KEY = process.env.TRIAL_KEY || 'sb_publishable_7k4Wlyt29VMwj-JKa6mzf1_93b86sRB';
const T = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json',
  '.ttf': 'font/ttf', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.mp3': 'audio/mpeg', '.mp4': 'video/mp4' };
http.createServer((q, r) => {
  const p = decodeURIComponent(new URL(q.url, 'http://x').pathname);
  const f = path.join(root, p === '/' ? 'index.html' : p);
  if (!path.resolve(f).startsWith(root) || /[\\/](backups|tools|supabase|docs)[\\/]/.test(path.resolve(f).slice(root.length) + '/') || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  const ext = path.extname(f);
  r.writeHead(200, { 'content-type': T[ext] || 'application/octet-stream', 'cache-control': 'no-store' });
  if (ext === '.html' || ext === '.js') return r.end(fs.readFileSync(f, 'utf8').replaceAll(LIVE, TRIAL).replace(LIVE_KEY, TRIAL_KEY));
  fs.createReadStream(f).pipe(r);
}).listen(PORT, '127.0.0.1', () => console.log(`Level Line on http://127.0.0.1:${PORT} -> TRIAL server ${TRIAL}`));
