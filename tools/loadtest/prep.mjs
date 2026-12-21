// Prepares a load test on a TEST server (the Servercore trial or the local test copy), never on the live site:
// makes loadtest-<run>-sN / -tN@example.com accounts with the secret key and gives each teacher a copy of a real
// workspace (all lessons of --source) with its students in class --class. tools/loadtest/setup.sql must be in the database.
//
//   LOADTEST_SERVICE_KEY=... LOADTEST_PASSWORD=... node tools/loadtest/prep.mjs --base http://SERVER:8000 --run k3 \
//     --students 1000 --teachers 10 --source <teacher uuid> --class <class id>
//
// For the local test copy add --test-copy: setup.sql is loaded through the copy's /__sql door first.
import { readFileSync } from 'node:fs';

const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const BASE = arg('base'), RUN = arg('run'), SOURCE = arg('source'), CLASS = arg('class');
const STUDENTS = +arg('students', 5), TEACHERS = +arg('teachers', 1);
const KEY = process.env.LOADTEST_SERVICE_KEY, PASSWORD = process.env.LOADTEST_PASSWORD;
if (!BASE || !RUN || !SOURCE || !CLASS || !KEY || !PASSWORD) {
  console.error('Need --base --run --source --class, LOADTEST_SERVICE_KEY and LOADTEST_PASSWORD'); process.exit(1);
}
if (/supabase\.co/.test(BASE)) { console.error('This is the live database. The load test goes to a test server only.'); process.exit(1); }

const headers = { apikey: KEY, ...(KEY.startsWith('sb_') ? {} : { Authorization: 'Bearer ' + KEY }), 'Content-Type': 'application/json' };   // a new sb_secret key is not a token
async function post(path, body, raw) {
  const res = await fetch(BASE + path, { method: 'POST', headers: { ...headers, ...(raw ? { 'Content-Type': 'text/plain' } : {}) }, body: raw ?? JSON.stringify(body) });
  const text = await res.text();
  if (!res.ok) throw new Error(`${path}: ${res.status} ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}
if (process.argv.includes('--test-copy')) await post('/__sql', null, readFileSync(new URL('./setup.sql', import.meta.url), 'utf8'));

async function account(email, name) {
  const u = await post('/auth/v1/admin/users', { email, password: PASSWORD, email_confirm: true, user_metadata: { display_name: name } });
  return u.id ?? u.user?.id;
}
async function many(n, make) {   // 20 at a time: enough to be quick, not a load test of its own
  const out = [];
  for (let i = 0; i < n; i += 20) out.push(...await Promise.all(Array.from({ length: Math.min(20, n - i) }, (_, k) => make(i + k + 1))));
  return out;
}
const t0 = Date.now();
const teachers = await many(TEACHERS, i => account(`loadtest-${RUN}-t${i}@example.com`, `Нагрузка учитель ${i}`));
const students = await many(STUDENTS, i => account(`loadtest-${RUN}-s${i}@example.com`, `Нагрузка ученик ${i}`));
// Student N goes to teacher N mod T, the same way tools/loadtest-real.mjs pairs them.
for (const [t, teacher] of teachers.entries()) {
  const mine = students.filter((_, i) => i % TEACHERS === t);
  const r = await post('/rest/v1/rpc/loadtest_setup', { p_source: SOURCE, p_class: CLASS, p_teacher: teacher, p_students: mine });
  console.log(`teacher ${t + 1}:`, r);
}
console.log(`Ready in ${((Date.now() - t0) / 1000).toFixed(0)} s: ${TEACHERS} teachers, ${STUDENTS} students, run ${RUN}`);
