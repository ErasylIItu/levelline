// Tiny local server for listen.html (port 8795). Serves only this folder, never the .env key file.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, join, normalize, extname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mp3': 'audio/mpeg', '.json': 'application/json' };
const port = Number(process.env.PORT || 8795);

createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const rel = normalize(path === '/' ? 'listen.html' : path.slice(1));
  if (rel.startsWith('..') || basename(rel).startsWith('.') || !types[extname(rel)]) { res.writeHead(404).end(); return; }
  try {
    const body = await readFile(join(here, rel));
    res.writeHead(200, { 'content-type': types[extname(rel)] }).end(body);
  } catch { res.writeHead(404).end(); }
}).listen(port, '127.0.0.1', () => console.log(`voice test on http://127.0.0.1:${port}`));
