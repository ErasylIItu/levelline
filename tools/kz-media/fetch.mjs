// Downloads every lesson file listed in list.txt ("name|size|type", made from storage.objects of the TEST server)
// into files/<name>. Files already there with the right size are skipped.
//   node tools/kz-media/fetch.mjs https://213-148-5-185.sslip.io
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), base = process.argv[2];
if (!base) { console.error('Need the server address'); process.exit(1); }
const rows = fs.readFileSync(path.join(here, 'list.txt'), 'utf8').trim().split('\n').map(l => l.trim().split('|'));
let next = 0, done = 0, bad = 0, bytes = 0;
async function worker() {
  while (next < rows.length) {
    const [name, size] = rows[next++], file = path.join(here, 'files', name);
    if (fs.existsSync(file) && fs.statSync(file).size === +size) { done++; continue; }
    try {
      const res = await fetch(`${base}/storage/v1/object/public/lesson-media/${name}`, { signal: AbortSignal.timeout(180000) });
      if (!res.ok) throw new Error(String(res.status));
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length !== +size) throw new Error(`size ${buf.length} != ${size}`);
      fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, buf); bytes += buf.length; done++;
    } catch (e) { bad++; console.error('failed', name, e.message); }
  }
}
await Promise.all(Array.from({ length: 8 }, worker));
console.log(`files ${done}/${rows.length}, failed ${bad}, downloaded ${(bytes / 1048576).toFixed(1)} MB`);
process.exit(bad ? 1 : 0);
