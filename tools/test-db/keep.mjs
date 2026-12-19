// The test copy lives in memory. This carries the admin's courses, groups' settings, their curators and accepted admins over a restart:
//   node tools/test-db/keep.mjs save <file>     before the restart
//   node tools/test-db/keep.mjs load <file>     after it
// New groups, new accounts, students' answers are not carried over.
import fs from 'node:fs'; import { PASSWORD, siteTab } from './seed.mjs';
const [, , what, file] = process.argv, H = 'http://127.0.0.1:8793', h = { 'content-type': 'application/json', apikey: 'test-key' };
const post = async (path, body, token) => {
  const r = await fetch(H + path, { method: 'POST', headers: { ...h, ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: JSON.stringify(body || {}) });
  const text = await r.text(), data = text ? JSON.parse(text) : null;
  if (!r.ok) throw Object.assign(new Error(data?.message || r.status), { code: data?.code });
  return data;
};
const { access_token } = await post('/auth/v1/token?grant_type=password', { email: 'admin@test.local', password: PASSWORD });
const call = (who, name, args) => post('/rest/v1/rpc/' + name, args, access_token);
if (what === 'save') fs.writeFileSync(file, JSON.stringify(await call(0, 'prototype_state')));
else if (what === 'load') {
  const old = JSON.parse(fs.readFileSync(file, 'utf8'));
  for (const q of (await call(0, 'prototype_state')).requests) if (old.admins.some(a => a.id === q.id)) await call(0, 'prototype_admin_answer', { p_user: q.id, p_yes: true });
  const g = siteTab(call, {}); await g.start(); g.__old = old;
  await g.run(`courses(); for (const [id, l] of Object.entries(__old.lessons)) if (!S.lessons[id]) S.lessons[id] = structuredClone(l);
    for (const m of __old.materials) if (!S.materials.some(x => x.id === m.id)) S.materials.push(structuredClone(m));
    S.course = structuredClone(__old.course);
    for (const c of S.classes) { const o = __old.classes.find(x => x.id === c.id); if (o) Object.assign(c, { title: o.title, color: o.color, lessons: structuredClone(o.lessons) }); }
    courseApply(); Cloud.persist()`);
  const now = await call(0, 'prototype_state');
  for (const c of now.classes) { const o = old.classes.find(x => x.id === c.id); if (o && o.curator?.email !== c.curator?.email) await call(0, 'prototype_set_curator', { p_class: c.id, p_email: o.curator?.email || null }); }
}
const s = await call(0, 'prototype_state');
console.log(JSON.stringify({ courses: s.course.map(c => [c.title, c.lessons.length]), groups: s.classes.map(c => [c.title, c.students.length, c.curator?.email]), materials: s.materials.map(m => [m.title, m.lessons.length]), admins: s.admins.map(a => a.email), curators: s.curators?.map(c => c.email), requests: s.requests.length, users: s.users.length }));
