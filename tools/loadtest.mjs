// Level Line load test: N virtual students take a lesson at the same time against the live Supabase project.
//
//   $env:SUPABASE_SECRET_KEY = "<secret key from Supabase → Project Settings → API Keys>"
//   node tools/loadtest.mjs --students 5 --minutes 1      # short check first
//   node tools/loadtest.mjs --students 300 --minutes 8    # the real test
//
// What it does:
//   1. Creates test accounts loadtest-<run>-N@example.com (confirmed, no emails are sent) and one test teacher
//      with a copy of the real class and its lessons.
//   2. All students sign in at the same moment, open the lesson, poll for changes every 20 s like the site,
//      and send answers every 15–45 s. Midway everyone sends an answer in the same second (a timer running out),
//      and later the teacher "saves the lesson", so every student downloads the lesson again.
//   3. Prints response times and errors, saves a JSON report, and ALWAYS deletes every test account and its data.
// Real students and lessons are never touched.

import { randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';

const BASE = 'https://izquloyftswhpxkkdvoa.supabase.co';
const PUBLISHABLE = 'sb_publishable_iVCJtrzRSt8ggVwy4_zpdg_gC3b6v0D';
const SECRET = process.env.SUPABASE_SECRET_KEY?.trim();
const arg = (name, def) => { const i = process.argv.indexOf('--' + name); return i > 0 ? Number(process.argv[i + 1]) : def; };
const STUDENTS = arg('students', 300), MINUTES = arg('minutes', 8);
const POLL_MS = 20000, FULL_MS = 300000;
const AUTO = new Set(['gap_input', 'gap_select', 'gap_drag', 'test', 'truefalse', 'match', 'order_sentence', 'order_text',
  'unscramble', 'columns', 'test_timed', 'video_quiz', 'diagram']);

if (!SECRET) { console.error('Set SUPABASE_SECRET_KEY first (Supabase → Project Settings → API Keys → secret key).'); process.exit(1); }
if (!/^(sb_secret_|eyJ)/.test(SECRET.trim())) { console.error('This does not look like a secret key: it should start with sb_secret_ (or eyJ for the legacy service_role key). Check that you copied the whole key, not the masked one.'); process.exit(1); }
if (!(STUDENTS >= 1 && STUDENTS <= 1000) || !(MINUTES > 0 && MINUTES <= 30)) { console.error('Bad --students or --minutes'); process.exit(1); }

const run = Date.now().toString(36);
const password = randomBytes(18).toString('base64url');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const rand = (a, b) => a + Math.random() * (b - a);

/* ---------- measurements ---------- */
const stats = {};
let inFlight = 0, peakInFlight = 0;
const perSecond = new Map();
function record(op, ms, bytes, error, countRequest = true) {
  const s = stats[op] ||= { lat: [], errors: {}, bytes: 0 };
  s.lat.push(ms); s.bytes += bytes;
  if (error) s.errors[error] = (s.errors[error] || 0) + 1;
  if (!countRequest) return;
  const sec = Math.floor(Date.now() / 1000); perSecond.set(sec, (perSecond.get(sec) || 0) + 1);
}
async function call(op, path, { key = PUBLISHABLE, token, body } = {}) {
  const t0 = performance.now(); inFlight++; peakInFlight = Math.max(peakInFlight, inFlight);
  try {
    // New-style keys (sb_secret_…, sb_publishable_…) go only in `apikey`; Authorization carries a user's JWT
    // (or a legacy service_role JWT key).
    const bearer = token || (/^eyJ/.test(key) ? key : null);
    const res = await fetch(BASE + path, { method: 'POST', body: JSON.stringify(body ?? {}),
      headers: { apikey: key, ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}), 'Content-Type': 'application/json' } });
    const text = await res.text();
    let json = null; try { json = JSON.parse(text); } catch {}
    const error = res.ok ? null : `${res.status} ${json?.code || json?.error_code || json?.error || ''}`.trim();
    record(op, performance.now() - t0, text.length, error);
    const detail = res.ok ? null : `${error} ${json?.msg || json?.message || json?.error_description || text.slice(0, 120)}`;
    return { ok: res.ok, json, error: detail };
  } catch (e) {
    record(op, performance.now() - t0, 0, 'network ' + (e.cause?.code || e.message));
    return { ok: false, error: 'network' };
  } finally { inFlight--; }
}
const admin = (op, path, body) => call(op, path, { key: SECRET, body });
const rpc = (user, fn, body) => call(fn, '/rest/v1/rpc/' + fn, { token: user.token, body });

async function pool(items, size, fn) {
  const queue = [...items.entries()];
  await Promise.all(Array.from({ length: size }, async () => { for (let next; (next = queue.shift());) await fn(next[1], next[0]); }));
}

/* ---------- setup ---------- */
const users = [];
async function createUser(i, teacher) {
  const email = `loadtest-${run}-${teacher ? 'teacher' : i}@example.com`;
  const r = await admin('setup_create_user', '/auth/v1/admin/users',
    { email, password, email_confirm: true, user_metadata: { display_name: teacher ? 'Load Teacher' : `Load Student ${i}` } });
  if (!r.ok) throw new Error(`Could not create ${email}: ${r.error}`);
  return { id: r.json.id, email };
}

async function cleanup() {
  console.log('\nCleaning up test accounts…');
  for (let attempt = 1; attempt <= 3; attempt++) {
    const r = await admin('cleanup', '/rest/v1/rpc/loadtest_cleanup', {});
    if (r.ok) { console.log('Removed:', JSON.stringify(r.json)); return; }
    console.log('Cleanup failed:', r.error, attempt < 3 ? '— retrying' : '— ask Claude to run loadtest_cleanup()');
    await sleep(2000);
  }
}
let cleaning = false;
process.on('SIGINT', async () => { if (cleaning) return; cleaning = true; await cleanup(); process.exit(130); });

/* ---------- one virtual person ---------- */
// Same as the site: on "too many requests" (429) wait a few random seconds and try again.
// Busy answers are recorded as `sign_in_busy`, so `sign_in` shows the final outcome only.
let signInRetries = 0;
async function signIn(user) {
  const t0 = performance.now();
  for (let attempt = 0; ; attempt++) {
    const r = await call('sign_in_try', '/auth/v1/token?grant_type=password', { body: { email: user.email, password } });
    const busy = !r.ok && /^429/.test(r.error || '');
    if (!busy || attempt >= 6) {
      // Time until the person is in, waits included.
      record('sign_in', performance.now() - t0, 0, r.ok ? null : r.error?.split(' ').slice(0, 2).join(' '), false);
      user.token = r.json?.access_token;
      return r.ok;
    }
    signInRetries++;
    await new Promise(res => setTimeout(res, 3000 + attempt * 2000 + Math.random() * 5000));
  }
}
async function boot(user) {
  const v = await rpc(user, 'prototype_version');
  const s = await fetchState(user);
  if (!s.ok) return false;
  user.mark = v.json; user.lastFull = Date.now();
  if (!user.teacher) {
    const cls = s.json.classes?.[0];
    user.cls = cls?.id;
    user.todo = [];
    for (const { id } of cls?.lessons || []) for (const sec of s.json.lessons?.[id]?.sections || []) for (const ex of sec.ex || []) {
      if (AUTO.has(ex.type)) user.todo.push({ lesson: id, ex: ex.id, value: {} });
      else if (ex.type === 'essay') user.todo.push({ lesson: id, ex: ex.id, value: { text: 'Load test answer. I like English.' } });
      else if (ex.type === 'game') user.todo.push({ lesson: id, ex: ex.id, value: { score: 3, total: 4 } });
    }
  }
  return true;
}
const fetchState = user => call(user.teacher ? 'teacher_state' : 'prototype_state', '/rest/v1/rpc/prototype_state', { token: user.token });
async function poll(user) {
  const v = await rpc(user, 'prototype_version');
  if (Date.now() - user.lastFull > FULL_MS || (v.ok && v.json !== user.mark)) {
    const s = await fetchState(user);
    if (s.ok) { user.mark = v.json; user.lastFull = Date.now(); }
  }
}
async function submit(user) {
  const item = user.todo?.shift(); if (!item) return;
  await rpc(user, 'prototype_submit', { p_class: user.cls, p_lesson: item.lesson, p_exercise: item.ex, p_value: item.value });
}

/* ---------- main ---------- */
const started = Date.now();
let teacher;
try {
  console.log(`Run ${run}: ${STUDENTS} students, ${MINUTES} min`);
  console.log('Creating test accounts…');
  teacher = { ...(await createUser(0, true)), teacher: true };
  await pool(Array.from({ length: STUDENTS }, (_, i) => i + 1), 10, async i => users.push(await createUser(i, false)));
  const setup = await admin('setup', '/rest/v1/rpc/loadtest_setup', { p_teacher: teacher.id, p_students: users.map(u => u.id) });
  if (!setup.ok) throw new Error('Setup failed: ' + setup.error);
  for (const k of Object.keys(stats)) if (k.startsWith('setup')) delete stats[k];

  console.log(`All ${STUDENTS} students sign in at the same moment…`);
  const tSign = performance.now();
  const signed = await Promise.all([teacher, ...users].map(signIn));
  console.log(`  signed in: ${signed.filter(Boolean).length}/${signed.length} in ${((performance.now() - tSign) / 1000).toFixed(1)} s, busy retries: ${signInRetries}`);
  const active = [teacher, ...users].filter(u => u.token);

  console.log('Everyone opens the lesson…');
  const tBoot = performance.now();
  const booted = await Promise.all(active.map(boot));
  console.log(`  opened: ${booted.filter(Boolean).length}/${active.length} in ${((performance.now() - tBoot) / 1000).toFixed(1)} s`);
  const exercises = users.find(u => u.todo)?.todo.length || 0;
  console.log(`  exercises to answer per student: ${exercises}`);

  const end = Date.now() + MINUTES * 60000;
  const burstAt = Date.now() + MINUTES * 60000 * 0.4, touchAt = Date.now() + MINUTES * 60000 * 0.6;
  let burstDone = false, touchDone = false;
  const progress = setInterval(() => {
    const left = Math.max(0, Math.round((end - Date.now()) / 1000));
    const sub = stats.prototype_submit?.lat.length || 0;
    console.log(`  ${left}s left · answers sent ${sub} · in flight ${inFlight}`);
  }, 30000);

  await Promise.all([
    ...active.map(async user => {
      let nextPoll = Date.now() + rand(0, POLL_MS), nextSubmit = Date.now() + rand(15000, 45000);
      while (Date.now() < end) {
        const now = Date.now();
        if (!user.teacher && now >= burstAt && !user.burst) { user.burst = true; await submit(user); }
        if (now >= nextPoll) { nextPoll = now + POLL_MS; await poll(user); }
        if (!user.teacher && now >= nextSubmit) { nextSubmit = now + rand(15000, 45000); await submit(user); }
        await sleep(250);
      }
    }),
    (async () => {
      while (Date.now() < end) {
        if (!burstDone && Date.now() >= burstAt) { burstDone = true; console.log('  ⚡ everyone sends an answer at the same second'); }
        if (!touchDone && Date.now() >= touchAt) { touchDone = true; console.log('  ✏️  teacher saves the lesson — every student reloads it'); await admin('teacher_save', '/rest/v1/rpc/loadtest_touch', { p_teacher: teacher.id }); }
        await sleep(200);
      }
    })(),
  ]);
  clearInterval(progress);
} catch (e) {
  console.error('\nTest stopped:', e.message);
} finally {
  cleaning = true;
  report();
  await cleanup();
}

function report() {
  const pct = (a, p) => a.length ? a[Math.min(a.length - 1, Math.floor(a.length * p))] : 0;
  const names = { sign_in: 'Вход', prototype_version: 'Есть изменения?', prototype_state: 'Загрузка урока (ученик)',
    teacher_state: 'Загрузка (учитель)', prototype_submit: 'Отправка ответа', teacher_save: 'Учитель сохранил урок', cleanup: 'Очистка' };
  const rows = [];
  console.log('\n=============== RESULTS ===============');
  console.log('operation                 count   ok%    p50    p95    p99    max   MB   errors');
  for (const [op, s] of Object.entries(stats)) {
    if (op === 'cleanup') continue;
    const lat = [...s.lat].sort((a, b) => a - b), errs = Object.values(s.errors).reduce((a, b) => a + b, 0);
    const row = { op, name: names[op] || op, count: lat.length, okPct: +(100 * (lat.length - errs) / (lat.length || 1)).toFixed(2),
      p50: Math.round(pct(lat, 0.5)), p95: Math.round(pct(lat, 0.95)), p99: Math.round(pct(lat, 0.99)), max: Math.round(lat.at(-1) || 0),
      mb: +(s.bytes / 1048576).toFixed(1), errors: s.errors };
    rows.push(row);
    console.log(`${row.name.padEnd(25)} ${String(row.count).padStart(5)} ${String(row.okPct).padStart(6)} ${String(row.p50).padStart(6)} ${String(row.p95).padStart(6)} ${String(row.p99).padStart(6)} ${String(row.max).padStart(6)} ${String(row.mb).padStart(5)}  ${JSON.stringify(row.errors)}`);
  }
  const peakRps = Math.max(0, ...perSecond.values());
  console.log(`(times in ms) · peak requests in one second: ${peakRps} · peak in flight: ${peakInFlight} · total ${((Date.now() - started) / 60000).toFixed(1)} min`);
  const file = `loadtest-report-${run}.json`;
  writeFileSync(file, JSON.stringify({ run, students: STUDENTS, minutes: MINUTES, peakRps, peakInFlight, rows }, null, 2));
  console.log('Report saved to', file);
}
