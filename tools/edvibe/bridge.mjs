// Local CORS bridge between the browser and the folder: node bridge.mjs <folder>  -> http://127.0.0.1:8765/?name=<file> (GET reads, POST saves)
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const dir = process.argv[2];
const H = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Private-Network': 'true' };
http.createServer((req, res) => {
  if (req.method === 'OPTIONS') { res.writeHead(204, H); return res.end(); }
  const u = new URL(req.url, 'http://x'); const name = path.basename(u.searchParams.get('name') || 'x');
  if (req.method === 'POST') { const chunks = []; req.on('data', c => chunks.push(c)); req.on('end', () => { fs.writeFileSync(path.join(dir, name), Buffer.concat(chunks)); res.writeHead(200, H); res.end('saved ' + name); }); return; }
  const f = path.join(dir, name); if (!fs.existsSync(f)) { res.writeHead(404, H); return res.end('no'); }
  res.writeHead(200, H); fs.createReadStream(f).pipe(res);
}).listen(8765, '127.0.0.1', () => console.log('bridge on 8765'));
