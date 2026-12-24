// Light answers for staff (20261222000500_answers_light.sql): node tools/test-db/light-test.mjs
// The light state must say the same as the full one, and the full answers must come lesson by lesson.
import assert from 'node:assert/strict';
import { openDb } from './db.mjs'; import { seed, PEOPLE } from './seed.mjs';
const b = await openDb(); await seed(b); const { db, call } = b;
const who = n => ({ id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, email: PEOPLE.find(p => p[0] === n)[1] });
const lite = a => { const { v, gaps, attempts, shown, ...rest } = a; return rest; };
const unpack = d => { const out = {}; for (const [c, p] of Object.entries(d.lite)) for (const [sid, l] of Object.entries(p)) for (const [e, a] of Object.entries(l)) out[`${sid}|${c}|${e}`] = open(a); return out; };
const open = a => { const x = { ...a }; if (typeof x.i === 'string') { x.items = [...x.i].map(i => i === '1'); delete x.i; } return x; };
const doneOf = d => { const out = {}; for (const [c, p] of Object.entries(d.done)) for (const [sid, l] of Object.entries(p)) for (const [id, at] of Object.entries(l)) out[`${sid}|${c}|${id}`] = { at }; return out; };
const PARTS = ['answers', 'comments', 'lessonCompletions', 'coldLessons', 'lessonSummary', 'scores'];
const drop = (s, ...keys) => Object.fromEntries(Object.entries(s).filter(([k]) => !keys.includes(k)));
const sorted = s => ({ ...s, users: [...s.users].sort((x, y) => x.id < y.id ? -1 : 1) });
async function same(name, n) {
  const full = await call(who(n), 'prototype_state_lean', { p_have: {} }), small = await call(who(n), 'prototype_state_lean', { p_have: { '#lite': '1' } });
  const d = await call(who(n), 'prototype_answers_light', {});
  assert.ok(small.light && !('light' in full)); assert.deepEqual([small.answers, small.comments, small.lessonCompletions, small.coldLessons, small.lessonSummary], [{}, {}, {}, [], {}]);
  assert.deepEqual(unpack(d), Object.fromEntries(Object.entries(full.answers).map(([k, a]) => [k, lite(a)])));
  assert.deepEqual(d.scores, full.scores);
  assert.deepEqual(d.comments, full.comments); assert.deepEqual(doneOf(d), full.lessonCompletions);
  assert.deepEqual([...d.coldLessons].sort(), [...full.coldLessons].sort()); assert.deepEqual(d.lessonSummary, full.lessonSummary);
  assert.deepEqual(sorted(drop(small, 'light', ...PARTS)), sorted(drop(full, ...PARTS)));
  const got = {};
  for (const c of small.classes) for (const l of c.lessons) Object.assign(got, (await call(who(n), 'prototype_lesson_answers', { p_class: c.id, p_lesson: l.id })).answers);
  for (const [k, a] of Object.entries(full.answers)) assert.deepEqual(got[k], a);
  console.log('ok  ', name, Object.keys(full.answers).length, 'answers');
}
await same('admin', 1); await same('curator', 11); await same('curator without a group', 12);
const st = await call(who(21), 'prototype_state_lean', { p_have: { '#lite': '1' } });
assert.ok(!('light' in st) && Object.keys(st.answers).length); console.log('ok   a student gets the full answers');
for (const n of [21, 3]) await assert.rejects(call(who(n), 'prototype_answers_light', {}), e => e.code === '42501'); console.log('ok   students and waiting admins are refused');
// Only what has changed since.
await db.query(`alter table pilot_private.prototype_responses disable trigger response_changed`); await db.query(`update pilot_private.prototype_responses set changed_at = now() - interval '1 hour'`); await db.query(`alter table pilot_private.prototype_responses enable trigger response_changed`);
await db.query(`update pilot_private.prototype_completions set finished_at = now() - interval '1 hour'`);
const t0 = (await call(who(1), 'prototype_answers_light', {})), ask = n => call(who(n), 'prototype_answers_light', { p_since: t0.at });
let d = await ask(1); assert.deepEqual([d.lite, d.done, d.count], [{}, {}, t0.count]);
await call(who(23), 'prototype_submit', { p_class: 'grpA', p_lesson: 'les1', p_exercise: 'ex1_8', p_value: { text: 'secret text' } });
d = await ask(1); assert.deepEqual(Object.keys(d.lite), [`${who(23).id}|grpA|ex1_8`]); assert.equal(d.count, t0.count + 1); assert.ok(!JSON.stringify(d).includes('secret'));
await call(who(26), 'prototype_submit', { p_class: 'grpB', p_lesson: 'les1', p_exercise: 'ex1_3', p_value: {} }).catch(() => {});
await call(who(1), 'prototype_comment', { p_class: 'grpB', p_exercise: 'ex1_8', p_student: who(26).id, p_text: 'for group B' });
d = await ask(1); assert.ok(d.comments[`${who(26).id}|grpB|ex1_8`]);
d = await ask(11); assert.ok(!JSON.stringify(d).includes('grpB')); console.log('ok   only the changes, a curator only of their group');
const f = async a => (await db.query('select pilot_private.answer_lite($1::text::jsonb) x', [JSON.stringify(a)])).rows[0].x;
assert.deepEqual(await f({ v: { g: 1 }, items: [true, false, true], ok: false, at: 5, gaps: [] }), { i: '101', ok: false, at: 5 });
assert.deepEqual(await f({ items: [] }), { i: '' }); assert.deepEqual(await f({ items: [null, true] }), { items: [null, true] });
assert.deepEqual(await f({ review: true, v: { text: 'x' } }), { review: true }); assert.deepEqual(await f({ final: true, attempts: [1], best: 3, total: 5, tries: 2 }), { final: true, best: 3, total: 5, tries: 2 });
// Lessons without activity for 30 days: still only a summary.
await db.query(`update pilot_private.prototype_responses set answer = answer || '{"at":1000}'`); await db.query(`update pilot_private.prototype_completions set finished_at = '2020-01-01'`);
await db.query('update pilot_private.prototype_responses set comment = null');
await same('admin, everything old', 1);
console.log('ALL OK');
