// Points the lesson pictures of every workspace at Cloudflare (paths.json from build.mjs), in one pass per workspace.
// Input: JSON from  select json_agg(json_build_object('t',teacher_id,'r',revision,'c',content::text)) from pilot_private.prototype_workspaces
// Output: SQL on stdout (one update per changed workspace, the trigger re-splits the lessons); counts on stderr.
//   node tools/kz-media/relink.mjs <workspaces.json> <old base> <new base>  > relink.sql
// Old base example: https://213-148-5-185.sslip.io/storage/v1/object/public/lesson-media/
// New base example: https://kz-media.levelline.pages.dev/lesson-media/
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const [input, oldBase, newBase] = process.argv.slice(2);
if (!newBase) { console.error('Need: <workspaces.json> <old base> <new base>'); process.exit(1); }
const paths = JSON.parse(fs.readFileSync(path.join(here, 'paths.json'), 'utf8'));
const rows = JSON.parse(fs.readFileSync(input, 'utf8')) || [];
const esc = s => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
const find = new RegExp(esc(oldBase) + '([0-9a-f-]{36}/[0-9a-z]+\\.[a-z0-9]+)', 'gi');
let total = 0, left = 0;
console.log('begin;');
for (const w of rows) {
  let n = 0;
  const text = w.c.replace(find, (all, name) => { if (!paths[name]) return all; n++; return newBase + paths[name]; });
  left += (text.match(find) || []).length;
  if (!n) continue;
  JSON.parse(text);   // still valid JSON
  if (text.includes('$kzm$')) throw new Error('quote tag inside the content');
  total += n;
  console.log(`update pilot_private.prototype_workspaces set content = $kzm$${text}$kzm$::jsonb where teacher_id = '${w.t}' and revision = ${Number(w.r)};`);
  console.error(`${w.t}: ${n} links`);
}
console.log('commit;');
console.error(`changed ${total} links; left on the server (audio, video, unknown): ${left}`);
