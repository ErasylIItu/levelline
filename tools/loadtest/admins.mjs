// How long an admin waits at the first opening of a big workspace: everything in one request (as in r82) or group by group.
//   LOADTEST_PASSWORD=... node tools/loadtest/admins.mjs --base https://SERVER --key <publishable key> --run k1 --admins 10
// Test servers only. First one admin alone, then all of them in the same moment; both ways, the answers are compared.
import { createHash } from 'node:crypto';
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const BASE = arg('base'), KEY = arg('key'), RUN = arg('run'), ADMINS = +arg('admins', 10), SIZE = 120, PASSWORD = process.env.LOADTEST_PASSWORD;
if (!BASE || !KEY || !RUN || !PASSWORD) { console.error('Need --base --key --run and LOADTEST_PASSWORD'); process.exit(1); }
if (/supabase\.co/.test(BASE)) { console.error('Test servers only.'); process.exit(1); }
async function post(path, body, token) {
  const s = performance.now(), res = await fetch(BASE + path, { method: 'POST', body: JSON.stringify(body), signal: AbortSignal.timeout(60000),
    headers: { apikey: KEY, 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) } });
  const text = await res.text();
  return { ok: res.ok, status: res.status, ms: performance.now() - s, size: text.length, text };
}
const rpc = (u, fn, body) => post('/rest/v1/rpc/' + fn, body, u.token);
const sec = ms => (ms / 1000).toFixed(2);
const mid = a => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
const people = [];
for (let i = 1; i <= ADMINS; i++) {
  const r = await post('/auth/v1/token?grant_type=password', { email: `loadtest-${RUN}-t${i}@example.com`, password: PASSWORD });
  if (!r.ok) throw new Error('sign in ' + r.status);
  people.push({ token: JSON.parse(r.text).access_token });
}
const state = JSON.parse((await rpc(people[0], 'prototype_state_lean', { p_have: { '#lite': '1' } })).text);
const batches = [];
let size = Infinity;
for (const c of state.classes) { if (size + c.students.length > SIZE) { batches.push([]); size = 0; } batches.at(-1).push(c.id); size += c.students.length; }
console.log(`${state.classes.length} groups, ${state.classes.reduce((n, c) => n + c.students.length, 0)} students, ${batches.length} parts`);

async function whole(u) { const r = await rpc(u, 'prototype_answers_light', {}); return { total: r.ms, slowest: r.ms, bad: r.ok ? 0 : 1, texts: [r.text] }; }
// 20261225000300_answers_ready.sql: what the site does since then
async function ready(u) {
  const out = { total: 0, slowest: 0, bad: 0, texts: [], size: 0 };
  const one = await rpc(u, 'prototype_answers_ready', { p_groups: [state.classes[0].id] }); out.first = one.ms; if (!one.ok) out.bad++;
  for (const ids of batches) { const r = await rpc(u, 'prototype_answers_ready', { p_groups: ids }); out.total += r.ms; out.size += r.size; out.slowest = Math.max(out.slowest, r.ms); if (!r.ok) out.bad++; }
  return out;
}
async function parts(u) {
  const out = { total: 0, slowest: 0, bad: 0, texts: [] };
  const one = await rpc(u, 'prototype_answers_part', { p_groups: [state.classes[0].id] });   // a group page waits only for this
  out.first = one.ms; if (!one.ok) out.bad++;
  for (const ids of batches) {
    const r = await rpc(u, 'prototype_answers_part', { p_groups: ids });
    out.total += r.ms; out.slowest = Math.max(out.slowest, r.ms); out.texts.push(r.text); if (!r.ok) out.bad++;
  }
  return out;
}
function print(name, list) {
  const col = k => list.map(x => x[k]);
  console.log(`${name}: ${list[0].first ? `one group ${sec(mid(col('first')))} s (longest ${sec(Math.max(...col('first')))}), ` : ''}everything ${sec(mid(col('total')))} s (longest ${sec(Math.max(...col('total')))}), slowest single request ${sec(Math.max(...col('slowest')))} s, errors ${list.reduce((n, x) => n + x.bad, 0)}`);
}
// The same numbers both ways: every answer, comment, finished lesson and summary.
function print5(texts) {
  const all = {}, cold = []; let count = 0, done = 0;
  for (const t of texts) {
    const d = JSON.parse(t); count += d.count; done += d.doneCount; cold.push(...d.coldLessons);
    for (const k of ['lite', 'done', 'comments', 'lessonSummary']) Object.assign(all[k] ||= {}, d[k]);
  }
  const sorted = x => JSON.stringify(x, (_, v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a < b ? -1 : 1)) : v);
  return `${count} answers, ${done} finished lessons, ${createHash('md5').update(sorted(all) + cold.sort().join()).digest('hex')}`;
}
const only = arg('only', 'both');
if (only === 'ready') {   // the first line: nothing is kept yet (empty the table before), then everything is ready
  print(`${ADMINS} admins, first time `, await Promise.all(people.map(ready))); print('one admin, ready       ', [await ready(people[0])]);
  print(`${ADMINS} admins, ready      `, await Promise.all(people.map(ready))); process.exit(0);
}
let a, b;
if (only !== 'parts') { a = await whole(people[0]); print('one admin, one request ', [a]); }
if (only !== 'whole') { b = await parts(people[0]); print('one admin, by groups   ', [b]); }
if (a && b && !a.bad && !b.bad) { const x = print5(a.texts), y = print5(b.texts); console.log(x === y ? 'SAME: ' + x : `DIFFERENT:\n  ${x}\n  ${y}`); }
if (only !== 'parts') print(`${ADMINS} admins, one request`, await Promise.all(people.map(whole)));
if (only !== 'whole') print(`${ADMINS} admins, by groups  `, await Promise.all(people.map(parts)));
