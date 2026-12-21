// Checks a NEW server from outside, over HTTPS, the way a browser and an attacker would reach it.
//   API=https://213-148-5-185.sslip.io PUBLISHABLE=sb_publishable_... SECRET=sb_secret_... node tools/server/check-api.mjs
// It makes three invented people (check-<run>-a/s/o@example.com), checks what each may do, and deletes them at the end.
// "a" becomes a teacher through the SSH command printed below (TEACHER_SQL), because only the database can do that.
// Never point it at the live project: it refuses supabase.co.
import { execFileSync } from 'node:child_process';

const API = (process.env.API || '').replace(/\/$/, ''), PUB = process.env.PUBLISHABLE || '', SECRET = process.env.SECRET || '';
const SSH = process.env.SSH || '';   // e.g. "deploy@213.148.5.185" with key ~/.ssh/levelline_servercore
if (!API || !PUB || !SECRET) { console.error('API, PUBLISHABLE and SECRET are needed'); process.exit(2); }
if (/supabase\.co/.test(API)) { console.error('This is the live project. Refused.'); process.exit(2); }

const run = Date.now().toString(36), pass = `Ck-${crypto.randomUUID()}`;
let bad = 0;
const check = (name, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : more); };
const req = async (path, { method = 'GET', token, key = PUB, body, type = 'application/json', headers = {} } = {}) => {
  const h = { apikey: key, ...headers };
  if (token) h.authorization = `Bearer ${token}`;
  if (body !== undefined) h['content-type'] = type;
  const r = await fetch(API + path, { method, headers: h, body: body === undefined ? undefined : type === 'application/json' ? JSON.stringify(body) : body });
  const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch { /* not json */ }
  return { status: r.status, json, text, type: r.headers.get('content-type') || '' };
};
const rpc = (name, args, token) => req(`/rest/v1/rpc/${name}`, { method: 'POST', token, body: args || {} });
const admin = { apikey: SECRET };

// --- people
const people = {};
for (const n of ['a', 's', 'o']) {
  const email = `check-${run}-${n}@example.com`;
  const r = await req('/auth/v1/admin/users', { method: 'POST', key: SECRET, body: { email, password: pass, email_confirm: true, user_metadata: { display_name: `Проверка ${n}` } } });
  if (r.status !== 200) { console.error('cannot create', email, r.status, r.text); process.exit(1); }
  people[n] = { id: r.json.id, email };
}
if (SSH) {
  execFileSync('ssh', ['-i', `${process.env.HOME || process.env.USERPROFILE}/.ssh/levelline_servercore`, '-o', 'BatchMode=yes', SSH,
    `docker exec supabase-db psql -U postgres -d postgres -qAt -c "insert into pilot_private.teachers (user_id) values ('${people.a.id}')"`], { stdio: ['ignore', 'ignore', 'ignore'] });
}
for (const n in people) {
  const r = await req('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: people[n].email, password: pass } });
  check(`sign-in works (${n})`, r.status === 200 && r.json?.access_token, r.text.slice(0, 200));
  people[n].token = r.json?.access_token;
}
const { a, s, o } = people;

try {
  // --- the doors that must stay shut
  check('wrong password is refused', (await req('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: s.email, password: 'wrong' } })).status === 400);
  check('the admin list of users needs the secret key', [401, 403].includes((await req('/auth/v1/admin/users')).status));
  check('the admin list of users refuses a student token', [401, 403].includes((await req('/auth/v1/admin/users', { token: s.token })).status));
  check('anonymous sign-in is off', (await req('/auth/v1/signup', { method: 'POST', body: {} })).status >= 400);
  const signup = await req('/auth/v1/signup', { method: 'POST', body: { email: `check-${run}-new@example.com`, password: pass } });
  check('sign-up gives no session before the email is confirmed', !signup.json?.access_token, signup.text.slice(0, 200));
  console.log('     (sign-up answered', signup.status, (signup.json?.msg || signup.json?.message || signup.json?.error_code || '').toString().slice(0, 80) + ')');
  check('a visitor cannot open the state', (await rpc('prototype_state', {})).status >= 400);
  check('a visitor reads no profiles', JSON.stringify((await req('/rest/v1/pilot_profiles?select=*')).json || []) === '[]' || (await req('/rest/v1/pilot_profiles?select=*')).status >= 400);
  for (const t of ['teachers', 'prototype_workspaces', 'letters', 'student_words'])
    check(`private table ${t} is not reachable`, (await req(`/rest/v1/${t}?select=*`, { token: s.token, headers: { 'accept-profile': 'pilot_private' } })).status >= 400);
  check('the database schema list is not open (graphql/openapi)', !(await req('/rest/v1/', { token: s.token })).text.includes('prototype_save'));
  for (const p of ['/', '/project/default', '/pg/tables', '/api/platform/profile', '/analytics/v1/', '/realtime/v1/api/tenants'])
    check(`${p} is not open`, [401, 403, 404].includes((await req(p, { key: '' })).status));

  // --- a student without an invitation only waits
  const prof = await rpc('pilot_setup_profile', {}, s.token);
  check('a student gets a profile', prof.status === 200, prof.text.slice(0, 200));
  const st = await rpc('prototype_access_status', {}, s.token);
  check('a student without a link waits for an admin', st.status === 200 && /wait|request|pending/i.test(st.text), st.text.slice(0, 200));
  check('a student cannot save lessons', (await rpc('prototype_save', { p_revision: 1, p_content: { classes: [] } }, s.token)).status >= 400);
  check('a student cannot make a curator', (await rpc('prototype_curator_add', { p_email: o.email }, s.token)).status >= 400);
  check('a student cannot read another student\'s words', (await rpc('prototype_student_words', { p_student: o.id }, s.token)).status >= 400);

  // --- files
  const audio = new Uint8Array(2048).fill(7);
  const up = (bucket, path, token, type = 'audio/webm') => req(`/storage/v1/object/${bucket}/${path}`, { method: 'POST', token, body: audio, type });
  check('a student uploads into their own folder', (await up('answers', `${s.id}/${run}.webm`, s.token)).status === 200);
  check('a student cannot upload into another folder', (await up('answers', `${o.id}/${run}.webm`, s.token)).status >= 400);
  check('a student hears their own recording', (await req(`/storage/v1/object/authenticated/answers/${s.id}/${run}.webm`, { token: s.token })).status === 200);
  check('another person cannot hear it', (await req(`/storage/v1/object/authenticated/answers/${s.id}/${run}.webm`, { token: o.token })).status >= 400);
  check('a visitor cannot hear it', (await req(`/storage/v1/object/public/answers/${s.id}/${run}.webm`, { key: '' })).status >= 400);
  check('a visitor cannot list the recordings', JSON.stringify((await req('/storage/v1/object/list/answers', { method: 'POST', body: { prefix: s.id } })).json || {}).indexOf(run) < 0);
  check('a student cannot upload lesson files', (await up('lesson-media', `${s.id}/${run}.mp4`, s.token, 'video/mp4')).status >= 400);
  check('a script file is refused', (await up('answers', `${s.id}/${run}.html`, s.token, 'text/html')).status >= 400);
  if (SSH) {
    check('a teacher uploads a lesson video', (await up('lesson-media', `${a.id}/${run}.mp4`, a.token, 'video/mp4')).status === 200);
    const pub = await req(`/storage/v1/object/public/lesson-media/${a.id}/${run}.mp4`, { key: '' });
    check('anyone can watch a lesson video', pub.status === 200 && pub.type.startsWith('video/mp4'), `${pub.status} ${pub.type}`);
  }

  // --- functions
  check('delete-account needs a session', (await req('/functions/v1/delete-account', { method: 'POST', body: {} })).status === 401);
  check('delete-account needs the right password', (await req('/functions/v1/delete-account', { method: 'POST', token: o.token, body: { password: 'wrong' } })).status >= 400);
  check('ai-essay needs a session', (await req('/functions/v1/ai-essay', { method: 'POST', body: {} })).status === 401);
  check('the example function is gone', (await req('/functions/v1/hello', { method: 'POST', body: {} })).status === 404);
} finally {
  // --- clean up: files first, then the people
  for (const p of [`answers/${s.id}/${run}.webm`, `lesson-media/${a.id}/${run}.mp4`]) await req(`/storage/v1/object/${p}`, { method: 'DELETE', key: SECRET });
  for (const n in people) await req(`/auth/v1/admin/users/${people[n].id}`, { method: 'DELETE', key: SECRET });
  const left = await req(`/auth/v1/admin/users?per_page=1000`, { key: SECRET });
  for (const u of left.json?.users || []) if (u.email?.startsWith(`check-${run}-`)) await req(`/auth/v1/admin/users/${u.id}`, { method: 'DELETE', key: SECRET });
  if (SSH) execFileSync('ssh', ['-i', `${process.env.HOME || process.env.USERPROFILE}/.ssh/levelline_servercore`, '-o', 'BatchMode=yes', SSH,
    `docker exec supabase-db psql -U postgres -d postgres -qAt -c "delete from pilot_private.teachers where user_id = '${a.id}'"`], { stdio: ['ignore', 'ignore', 'ignore'] });
}
console.log(bad ? `${bad} FAILED` : 'ALL OK');
process.exit(bad ? 1 : 0);
