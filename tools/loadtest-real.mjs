// Level Line long load test on a copy of the real A2 class (19 lessons): N virtual students do the exercises
// the way the site does (gap by gap, item by item), teachers keep the class open and write comments.
// No secret key is needed: test accounts loadtest-<run>-sN / -tN@example.com are prepared by SQL beforehand
// and the password comes from LOADTEST_PASSWORD. Real accounts are never touched.
//
//   node tools/loadtest-real.mjs --run abc --students 1000 --teachers 10 --minutes 150 --arrive 10
//
// Voice and photo answers and the final tests are skipped. The run stops by itself when every fifth
// request fails for three minutes in a row.
import { writeFileSync } from 'node:fs';

const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const BASE = arg('base', 'https://izquloyftswhpxkkdvoa.supabase.co');
const KEY = 'sb_publishable_iVCJtrzRSt8ggVwy4_zpdg_gC3b6v0D';
const RUN = arg('run'), PASSWORD = process.env.LOADTEST_PASSWORD;
const STUDENTS = +arg('students', 5), TEACHERS = +arg('teachers', 1), MINUTES = +arg('minutes', 2), ARRIVE = +arg('arrive', 0.2);
const PACE = +arg('pace', 10) * 1000;                  // average pause between two actions of one student
const POLL = 20000, FULL = 300000, WINDOW = +arg('window', 5) * 60000; // same as the site: check every 20 s, full reload every 5 min
if (!RUN || !PASSWORD) { console.error('Need --run and LOADTEST_PASSWORD'); process.exit(1); }

const sleep = ms => new Promise(r => setTimeout(r, ms));
const rand = (a, b) => a + Math.random() * (b - a);
const t0 = Date.now(), begin = t0, end = t0 + MINUTES * 60000;
let stop = null, inFlight = 0, peakInFlight = 0;
const stats = {}, windows = [], perSecond = new Map(), minutes = [], errorSamples = {};

function record(op, ms, bytes, error) {
  const at = Date.now() - t0;
  for (const box of [stats, windows[Math.floor(at / WINDOW)] ||= {}]) {
    const s = box[op] ||= { lat: [], errors: {}, bytes: 0 };
    s.lat.push(ms); s.bytes += bytes; if (error) s.errors[error] = (s.errors[error] || 0) + 1;
  }
}
async function call(op, path, body, token) {
  const s = performance.now(); inFlight++; peakInFlight = Math.max(peakInFlight, inFlight);
  const sec = Math.floor(Date.now() / 1000); perSecond.set(sec, (perSecond.get(sec) || 0) + 1);
  const min = minutes[Math.floor((Date.now() - t0) / 60000)] ||= { n: 0, bad: 0 }; min.n++;
  try {
    const res = await fetch(BASE + path, { method: 'POST', body: JSON.stringify(body ?? {}), signal: AbortSignal.timeout(60000),
      headers: { apikey: KEY, ...(token ? { Authorization: 'Bearer ' + token } : {}), 'Content-Type': 'application/json' } });
    const text = await res.text(); let json = null; try { json = JSON.parse(text); } catch {}
    const error = res.ok ? null : `${res.status} ${json?.code || json?.error_code || ''}`.trim();
    record(op, performance.now() - s, text.length, error);
    if (error && res.status !== 429) { min.bad++; errorSamples[`${op} ${error}`] ||= (json?.message || json?.msg || text).slice(0, 160); }
    return { ok: res.ok, status: res.status, json };
  } catch (e) {
    min.bad++; record(op, performance.now() - s, 0, 'network ' + (e.cause?.code || e.name));
    return { ok: false, status: 0 };
  } finally { inFlight--; }
}
async function rpc(u, fn, body, op = fn.replace('prototype_', '')) {
  let r = await call(op, '/rest/v1/rpc/' + fn, body, u.token);
  if (r.status === 401 && await refresh(u)) r = await call(op, '/rest/v1/rpc/' + fn, body, u.token);
  return r;
}
async function refresh(u) {
  for (let i = 0; i < 4; i++) {
    const r = await call('token_refresh', '/auth/v1/token?grant_type=refresh_token', { refresh_token: u.refresh });
    if (r.ok) { u.token = r.json.access_token; u.refresh = r.json.refresh_token; u.next.refresh = Date.now() + rand(30, 52) * 60000; return true; }
    if (r.status !== 429) return false;
    await sleep(rand(3000, 10000));
  }
  return false;
}
async function signIn(u) {
  const s = performance.now();
  for (let i = 0; ; i++) {
    const r = await call('sign_in_try', '/auth/v1/token?grant_type=password', { email: u.email, password: PASSWORD });
    if (r.ok || r.status !== 429 || i >= 6) {
      record('sign_in', performance.now() - s, 0, r.ok ? null : String(r.status));
      if (r.ok) Object.assign(u, { token: r.json.access_token, refresh: r.json.refresh_token, id: r.json.user.id });
      return r.ok;
    }
    await sleep(3000 + i * 2000 + rand(0, 5000));
  }
}
async function load(u) {
  const v = await rpc(u, 'prototype_version'); const s = await rpc(u, 'prototype_state', {}, u.teacher ? 'teacher_state' : 'state');
  if (s.ok) { u.mark = v.json; u.full = Date.now(); u.cls = s.json.classes?.[0]?.id; if (!u.teacher) u.order ||= s.json.classes[0].lessons.filter(l => l.open).map(l => l.id); }
  return s.ok;
}
async function poll(u) {
  if (Date.now() - u.full > FULL) return load(u);
  const v = await rpc(u, 'prototype_version'); if (v.ok && v.json !== u.mark) await load(u);
}

/* ---------- a student works through the exercises ---------- */
let PLAN = null; // lesson -> exercise -> marking rules of the test copy, shared by everyone
const list = x => Array.isArray(x) ? x : [x];
function* work(u) {
  for (const lesson of u.order) for (const [ex, m] of Object.entries(PLAN[lesson] || {})) {
    if (m.final === true) continue;
    const rules = m.rules || [], r0 = rules[0] || {}, base = { p_class: u.cls, p_lesson: lesson, p_exercise: ex };
    const perItem = r0.field === 'g' ? 'gap_text_try' : r0.field === 'p' ? 'gap_try'
      : r0.field === 'm' || (r0.field === 's' && r0.mode === 'equal') ? 'item_try' : null;
    let touched = true;
    if (m.kind === 'review') { if (m.field !== 'text') continue; yield ['submit', { ...base, p_value: { text: 'My name is Aruzhan. I usually get up at seven and go to school by bus. '.repeat(12) } }]; }
    else if (m.kind === 'game') yield ['submit', { ...base, p_value: { score: 3, total: 4 } }];
    else if (perItem) {
      let used = {};
      for (let i = 0; i < rules.length; i++) for (let t = 0; t < 3; t++) {
        const want = list(rules[i].expected), right = Math.random() < 0.7; let body;
        if (perItem === 'gap_text_try') body = { p_gap: i, p_text: right ? String(want[0] ?? 'answer') || 'answer' : 'wrong word' };
        else if (perItem === 'gap_try') { const free = want.find(w => !Object.values(used).includes(w)); body = { p_gap: i, p_word: right && free != null ? free : 450 }; }
        else if (r0.field === 's') body = { p_item: i, p_value: right ? (want[0] === 'ns' ? 2 : +want[0]) : (want[0] === true ? 0 : 1) };
        else {
          const taken = Object.values(used), free = rules.map((_, n) => n).filter(n => !taken.includes(n));
          const good = free.filter(n => want.includes(n)), bad = free.filter(n => !want.includes(n));
          const pick = (right || !bad.length ? good[0] : bad[0]) ?? free[0]; if (pick == null) break;
          body = { p_item: i, p_value: pick };
        }
        const r = yield [perItem, { ...base, ...body }];
        if (!r.ok) break;
        used = r.json?.v?.[r0.field] || used;
        if (!r.json?.partial) { i = rules.length; break; }
        const g = r.json.gaps?.[i]; if (g?.ok || g?.shown) break;
      }
    } else if (r0.field === 'o' || r0.field === 'b') { for (let t = 0; t < 3; t++) { const r = yield ['retry_try', { ...base, p_value: {} }]; if (!r.ok || !r.json?.partial) break; } }
    else if (rules.length) yield ['submit', { ...base, p_value: {} }];
    else touched = false;
    if (touched) { u.done++; u.teacherOf.answered.push({ p_exercise: ex, p_student: u.id }); yield ['save_personal', { p_content: { activity: { [new Date().toISOString().slice(0, 10)]: u.done } } }]; }
  }
}
async function person(u, arriveAt) {
  await sleep(arriveAt);
  u.next = { refresh: Infinity };
  while (!(await signIn(u))) { if (stop || Date.now() > end) return; await sleep(rand(10000, 20000)); }
  u.next.refresh = Date.now() + rand(30, 52) * 60000;
  while (!(await load(u))) { if (stop || Date.now() > end) return; await sleep(5000); }
  if (!PLAN) { const p = await rpc(u, 'loadtest_plan', {}, 'setup_plan'); if (p.ok) PLAN ||= p.json; }
  u.in = true; u.next.poll = Date.now() + rand(0, POLL); u.next.act = Date.now() + rand(0.5, 1.5) * (u.teacher ? 60000 : PACE); u.next.save = Date.now() + 15 * 60000;
  const steps = u.teacher ? null : work(u); let last;
  while (!stop && Date.now() < end) {
    const now = Date.now();
    if (now >= u.next.refresh) { if (!await refresh(u)) u.next.refresh = Date.now() + 30000; }
    if (now >= u.next.poll) { u.next.poll = now + POLL; await poll(u); }
    if (now >= u.next.act) {
      if (u.teacher) {
        u.next.act = now + rand(30000, 90000);
        const a = u.answered[Math.floor(Math.random() * u.answered.length)];
        if (a) await rpc(u, 'prototype_comment', { p_class: u.cls, ...a, p_text: 'Good job! Check the second sentence.' });
      } else if (PLAN) {
        const step = steps.next(last);
        if (step.done) u.next.act = Infinity; // everything is done: the page just stays open
        else { last = await rpc(u, 'prototype_' + step.value[0], step.value[1]); u.next.act = step.value[0] === 'save_personal' ? Date.now() : Date.now() + rand(0.5, 1.5) * PACE; if (step.value[0] !== 'save_personal') u.acts++; }
      }
    }
    if (u.teacher && now >= u.next.save) { u.next.save = now + 15 * 60000; await rpc(u, 'loadtest_touch', {}, 'teacher_saves_lesson'); }
    await sleep(250);
  }
}

/* ---------- report ---------- */
const pct = (a, p) => a.length ? Math.round(a[Math.min(a.length - 1, Math.floor(a.length * p))]) : 0;
const table = box => Object.entries(box || {}).map(([op, s]) => {
  const lat = [...s.lat].sort((a, b) => a - b), bad = Object.values(s.errors).reduce((a, b) => a + b, 0);
  return { op, count: lat.length, bad, p50: pct(lat, .5), p95: pct(lat, .95), p99: pct(lat, .99), max: Math.round(lat.at(-1) || 0), mb: +(s.bytes / 1048576).toFixed(1), errors: s.errors };
});
function save(final) {
  const people = [...teachers, ...students];
  writeFileSync(`loadtest-report-${arg('report', RUN)}.json`, JSON.stringify({ run: RUN, final, stopped: stop, students: STUDENTS, teachers: TEACHERS, minutes: +((Date.now() - begin) / 60000).toFixed(1),
    cameIn: students.filter(u => u.in).length, peakRps: Math.max(0, ...perSecond.values()), peakInFlight, exercisesDone: people.reduce((a, u) => a + (u.done || 0), 0), actions: people.reduce((a, u) => a + (u.acts || 0), 0),
    rows: table(stats), byWindow: windows.map((w, i) => ({ from: i * WINDOW / 60000, ops: table(w) })), errorSamples }, null, 1));
}
const teachers = Array.from({ length: TEACHERS }, (_, i) => ({ teacher: true, email: `loadtest-${RUN}-t${i + 1}@example.com`, answered: [] }));
const students = Array.from({ length: STUDENTS }, (_, i) => ({ email: `loadtest-${RUN}-s${i + 1}@example.com`, teacherOf: teachers[i % TEACHERS], done: 0, acts: 0 }));
process.on('SIGINT', () => { stop ||= 'stopped by hand'; });
let shown = 0;
const tick = setInterval(() => {
  const m = Math.floor((Date.now() - t0) / 60000), done = minutes.slice(Math.max(0, m - 3), m).filter(Boolean);
  if (done.length === 3 && done.every(x => x.n > 20 && x.bad / x.n > 0.2)) stop ||= 'too many errors';
  for (; shown < Math.floor((Date.now() - t0) / WINDOW); shown++) {
    console.log(`[${shown * WINDOW / 60000}-${(shown + 1) * WINDOW / 60000} min] in ${students.filter(u => u.in).length} | ` + table(windows[shown]).map(r => `${r.op} ${r.count} ${r.p50}/${r.p95}/${r.max}ms${r.bad ? ' ERR ' + r.bad : ''}`).join(' | '));
    save(false);
  }
}, 5000);
console.log(`Run ${RUN}: ${STUDENTS} students, ${TEACHERS} teachers, ${MINUTES} min, arriving over ${ARRIVE} min`);
await Promise.all([...teachers.map(u => person(u, rand(0, 5000))), ...students.map(u => person(u, rand(0, ARRIVE * 60000)))]);
clearInterval(tick); save(true);
console.log('DONE', stop || 'time is up'); console.table(table(stats).map(({ errors, ...r }) => ({ ...r, errors: JSON.stringify(errors) }))); console.log(errorSamples);
