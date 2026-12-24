// Ready results of the groups (20261225000300_answers_ready.sql): node tools/test-db/ready-test.mjs
// Runs the site's own code (cut out of cloud.js): the kept result + the news must be exactly what is counted from nothing.
import assert from 'node:assert/strict'; import fs from 'node:fs';
import { openDb, root } from './db.mjs'; import { seed, PEOPLE } from './seed.mjs';
const b = await openDb(); await seed(b); const { db, call } = b;
const who = n => ({ id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, email: PEOPLE.find(p => p[0] === n)[1] });
const src = fs.readFileSync(`${root}/prototype-r21/cloud.js`, 'utf8'), cut = (from, to) => { const i = src.indexOf(from), j = src.indexOf(to, i); assert.ok(i >= 0 && j > i, from); return src.slice(i, j); };
const site = new Function('rpc', [cut('  const openLite =', '  async function readLight'), cut('  function eachIn(', '  function wantGroup'), cut('  let readyOk = true;', '  async function loadRest'),
  cut('  function takeNews(', '  const lessonKeys ='), cut('  const sameAnswer =', '  // Do the full answers'), 'return { addPart, readyPart, takeNews };'].join('\n'));
const blank = lessons => ({ answers: {}, comments: {}, done: {}, scores: {}, cold: [], summary: {}, at: Infinity, count: 0, doneCount: 0, lessons });
const sorted = la => ({ answers: la.answers, comments: la.comments, done: la.done, scores: la.scores, cold: [...la.cold].sort(), summary: la.summary, count: la.count, doneCount: la.doneCount });
let asked = [];
async function load(n) {
  const s = await call(who(n), 'prototype_state_lean', { p_have: { '#lite': '1' } }), ids = s.classes.map(c => c.id); asked = [];
  const rpc = async (f, a) => { const r = await call(who(n), f, a); asked.push(...r.map(p => `${p.id}:${a.p_fresh ? 'fresh' : p.news ? 'kept' : 'counted'}`)); return r; };
  const la = blank(s.lessons); assert.ok(await site(rpc).readyPart(la, ids));
  const whole = blank(s.lessons); site().addPart(whole, await call(who(n), 'prototype_answers_light', {}));
  assert.deepEqual(sorted(la), sorted(whole)); return la;
}
async function step(name, work, expect) { await work?.(); for (const n of [1, 11, 12]) { const la = await load(n); if (n === 1) { if (expect) assert.match(asked.join(' '), expect, name); console.log('ok  ', name, '|', asked.join(' '), '|', la.count, 'answers'); } } }
await step('the first admin counts', null, /^grpA:counted.*grpB:counted/);
await step('the second time it is ready', null, /^grpA:kept.*grpB:kept/);
await step('a new answer', () => call(who(23), 'prototype_submit', { p_class: 'grpA', p_lesson: 'les1', p_exercise: 'ex1_8', p_value: { text: 'secret text' } }), /^grpA:kept/);
await step('a comment', () => call(who(1), 'prototype_comment', { p_class: 'grpA', p_exercise: 'ex1_8', p_student: who(23).id, p_text: 'good', p_mark: 4 }), /^grpA:kept/);
await step('a comment is taken back', () => db.query(`update pilot_private.prototype_responses set comment = null where student_id = $1 and exercise_id = 'ex1_8'`, [who(23).id]), /^grpA:kept/);
await step('an answer is deleted', () => db.query(`delete from pilot_private.prototype_responses where student_id = $1 and exercise_id = 'ex1_8'`, [who(23).id]), /^grpA:counted grpB:kept/);
await step('a finished lesson is deleted', () => db.query(`delete from pilot_private.prototype_completions where ctid in (select ctid from pilot_private.prototype_completions where class_id = 'grpA' limit 1)`), /^grpA:counted grpB:kept/);
await step('a student moves to another group', () => call(who(1), 'prototype_move_student', { p_from: 'grpA', p_to: 'grpB', p_student: who(22).id }), /^grpA:counted grpB:counted/);
await step('older than 15 minutes', () => db.query(`update pilot_private.answers_ready set at = now() - interval '16 minutes'`), /^grpA:counted grpB:counted/);
await step('kept for 14 minutes, changes of the last 14 minutes', async () => { await db.exec(`alter table pilot_private.prototype_responses disable trigger response_changed; update pilot_private.prototype_responses set changed_at = now() - interval '1 hour'; alter table pilot_private.prototype_responses enable trigger response_changed; update pilot_private.answers_ready set at = now() - interval '14 minutes'`);
  await call(who(23), 'prototype_submit', { p_class: 'grpA', p_lesson: 'les1', p_exercise: 'ex1_8', p_value: { text: 'again' } }); }, /^grpA:kept grpB:kept/);
await step('an exercise is hidden', () => db.query(`update pilot_private.prototype_workspaces set content = jsonb_set(content, '{lessons,les1,sections,0,ex,0,hidden}', 'true')`), /^grpA:counted grpB:counted/);
await step('a lesson is renamed: nothing to count', () => db.query(`update pilot_private.prototype_workspaces set content = jsonb_set(content, '{lessons,les1,title}', '"X"')`), /^grpA:kept grpB:kept/);
await step('everything is old', () => db.exec(`delete from pilot_private.prototype_responses where exercise_id = 'ex1_8' and class_id = 'grpA'; update pilot_private.prototype_responses set answer = answer || '{"at":1000}', comment = null; alter table pilot_private.prototype_responses disable trigger response_changed; update pilot_private.prototype_responses set changed_at = now() - interval '40 days'; alter table pilot_private.prototype_responses enable trigger response_changed; update pilot_private.prototype_completions set finished_at = '2020-01-01'; delete from pilot_private.answers_ready`), /counted/);
await step('an old lesson is in use again', () => call(who(23), 'prototype_submit', { p_class: 'grpA', p_lesson: 'les1', p_exercise: 'ex1_8', p_value: { text: 'today' } }), /^grpA:kept grpB:kept grpA:fresh$/);
await step('after that it is ready again', null, /^grpA:kept grpB:kept$/);
await db.query(`update pilot_private.answers_ready set body = (body::jsonb || '{"count": 999}')::json`); await step('a wrong kept result is noticed', null, /grpA:fresh.*grpB:fresh/);
await step('the workspace gets another main admin', () => call(who(1), 'prototype_admin_first', { p_user: who(2).id }), /counted/);
// Rights
const all = (await call(who(1), 'prototype_state_lean', { p_have: { '#lite': '1' } })).classes.map(c => c.id), mine = (await call(who(11), 'prototype_answers_ready', { p_groups: all })).map(p => p.id);
assert.ok(mine.length && mine.length < all.length); assert.deepEqual(await call(who(1), 'prototype_answers_ready', { p_groups: [] }), []); console.log('ok   a curator gets only their groups');
for (const n of [21, 3]) await assert.rejects(call(who(n), 'prototype_answers_ready', { p_groups: all }), e => e.code === '42501');
for (const n of [1, 21, null]) await assert.rejects(b.as(n && who(n), tx => tx.query('select * from pilot_private.answers_ready')), e => e.code === '42501'); console.log('ok   students are refused, the table is closed');
assert.ok(!(await db.query('select body::text t from pilot_private.answers_ready')).rows.some(r => r.t.includes('today') || r.t.includes('secret'))); console.log('ok   no texts of answers are kept');
console.log('ALL OK');
