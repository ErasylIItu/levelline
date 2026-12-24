// The next lesson opens by the percent of the whole lesson (20261225000100_lesson_percent.sql): node tools/test-db/percent-test.mjs
import assert from 'node:assert/strict';
import { openDb } from './db.mjs'; import { seed, siteTab, PEOPLE } from './seed.mjs';
const b = await openDb(); await seed(b); const { db, call } = b;
const who = n => ({ id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, email: PEOPLE.find(p => p[0] === n)[1] });
const ok = name => console.log('ok  ', name);
const refused = (p, text) => assert.rejects(p, e => e.message.includes(text));
const A = 23, C = 'grpA';   // student 3 of group A; lesson 3 is the last open one, 4 waits for it
const sub = (e, v, n = A) => call(who(n), 'prototype_submit', { p_class: C, p_lesson: 'les3', p_exercise: 'ex3_' + e, p_value: v });
const score = (n = A) => call(who(n), 'prototype_lesson_score', { p_class: C, p_lesson: 'les3' });
const entry = async (l = 'les4', n = A) => (await call(who(n), 'prototype_state')).classes[0].lessons.find(x => x.id === l);
const redo = (e, n = A) => call(who(n), 'prototype_redo', { p_class: C, p_lesson: 'les3', p_exercise: 'ex3_' + e });
const finish = (n = A) => call(who(n), 'prototype_finish', { p_class: C, p_lesson: 'les3', p_allow_incomplete: true });
const tab = siteTab(call, who(1)); await tab.start();
const setting = code => tab.run(`${code}; courseApply(); Cloud.persist()`);

// 3 gaps + 2 gaps + 2 sentences + 3 pairs + 2 true/false = 12 questions, an essay and a recording 5 each = 22
assert.deepEqual(await score(), { ...(await score()), got: 0, total: 22, need: 80, passed: false }); ok('0 of 22 points, 80 % is needed without any setting');
assert.equal((await entry()).locked, true);
await refused(finish(), 'percent is too low'); ok('a lesson below the percent cannot be finished');
await sub(2, { g: ['am', 'is', 'wrong'] }); await sub(3, { g: ['is', 'are'] }); await sub(8, { text: 'My day.' });
let s = await score(); assert.equal(s.got, 9); assert.deepEqual([s.ex.ex3_2, s.ex.ex3_8, s.ex.ex3_9], [[2, 3], [5, 5], [0, 5]]); ok('right answers and a sent essay give points, a mistake does not');
await sub(9, { audio: `storage:answers/${who(A).id}/abcdefgh1.webm` });
s = await score(); assert.equal(s.got, 14);
const t = await call(who(1), 'prototype_state'), keys = (await db.query(`select keys from pilot_private.workspace_lessons where lesson_id = 'les3'`)).rows[0].keys;
// pairs: every try is checked at once
for (const [i, r] of keys.ex3_6.rules.entries()) await call(who(A), 'prototype_item_try', { p_class: C, p_lesson: 'les3', p_exercise: 'ex3_6', p_item: i, p_value: [r.expected].flat()[0] });
assert.equal((await score()).got, 17); assert.equal((await entry()).locked, true); ok('17 of 22 = 77 %: the next lesson stays closed');

// once more
assert.equal(await redo(6), false); ok('an exercise without mistakes is not opened again');
assert.equal(await redo(2), true); assert.equal((await score()).got, 17); ok('while the exercise is done again the best result stays');
await sub(2, { g: ['x', 'y', 'z'] }); assert.equal((await score()).got, 17); ok('a worse attempt takes nothing away');
await redo(2); await sub(2, { g: ['am', 'is', 'are'] });
s = await score(); assert.equal(s.got, 18); assert.equal(s.passed, true); ok('18 of 22 = 81 %: passed');
assert.equal((await entry()).open, true); assert.equal((await entry('les3')).won, true); assert.deepEqual((await entry('les3')).score, [18, 22, 1]); ok('the next lesson is open without the button');
// two kinds of exercises that show the answer after mistakes
for (const v of [0, 1]) await call(who(A), 'prototype_item_try', { p_class: C, p_lesson: 'les3', p_exercise: 'ex3_7', p_item: v, p_value: v });
assert.equal((await score()).got, 18); await redo(7);
for (const v of [0, 1]) await call(who(A), 'prototype_item_try', { p_class: C, p_lesson: 'les3', p_exercise: 'ex3_7', p_item: v, p_value: 1 - v });
assert.equal((await score()).got, 20); ok('true / false can be done again');
const wrong = { b: { 0: [], 1: [] } }, retry = v => call(who(A), 'prototype_retry_try', { p_class: C, p_lesson: 'les3', p_exercise: 'ex3_4', p_value: v });
for (let i = 0; i < 3; i++) await retry(wrong);
await redo(4); assert.equal((await retry(wrong)).tries, 1); ok('sentences after three tries can be done again from the first try');

// settings: a course, one group
await setting(`course(S.classes[0].course || 'course').pass = 95`);
assert.equal((await score()).need, 95); assert.equal((await entry()).open, true); ok('a higher percent does not close what is open');
assert.equal((await score(24)).need, 95); await setting(`S.classes.find(c => c.id === 'grpA').pass = 30`);
assert.equal((await score(24)).need, 30); assert.equal((await call(who(26), 'prototype_lesson_score', { p_class: 'grpB', p_lesson: 'les1' })).need, 95); ok('a group has its own percent, the other follows the course');
await sub(8, { text: 'x' }, 24); await sub(2, { g: ['am', 'is', 'are'] }, 24); assert.equal((await entry('les4', 24)).open, true); ok('8 of 22 is enough for 30 %');
await setting(`S.classes.find(c => c.id === 'grpA').pass = 0`);
assert.equal((await entry('les4', 25)).locked, true); await finish(25); assert.equal((await entry('les4', 25)).open, true); ok('without a percent the button opens the next lesson, as before');
await refused(redo(2, 25), 'already completed');

// a final test inside the lesson must still be passed; old results stay
await setting(`delete S.classes.find(c => c.id === 'grpA').pass; delete course('course').pass`);
assert.equal((await entry('les2', 22)).won, false); ok('a failed final test does not let through');
assert.equal((await entry('les1', 21)).won, true); ok('a lesson finished earlier stays passed');
await refused(call(who(26), 'prototype_lesson_score', { p_class: C, p_lesson: 'les3' }), 'denied'); await refused(redo(2, 26), 'denied'); ok('a student of another group is refused');

// what the staff gets
const full = await call(who(1), 'prototype_state_lean', { p_have: {} }), light = await call(who(11), 'prototype_answers_light', {});
assert.deepEqual(full.scores.grpA[who(A).id].les3, [20, 22, 1]); assert.deepEqual(light.scores.grpA, full.scores.grpA); assert.ok(!light.scores.grpB); ok('admin and curator see the points, a curator only of their group');
assert.deepEqual((await call(who(11), 'prototype_answers_light', { p_since: Date.now() })).scores.grpA[who(A).id].les3, [20, 22, 1]); ok('and the changes since');
// the admin removes an exercise
await setting(`const l = S.lessons.les3; l.sections[0].ex = l.sections[0].ex.filter(e => e.id !== 'ex3_3')`);
assert.deepEqual([(await score()).got, (await score()).total], [18, 20]); ok('questions removed from the lesson leave the count');
await call(who(1), 'prototype_move_student', { p_from: 'grpA', p_to: 'grpB', p_student: who(A).id });
assert.deepEqual((await call(who(1), 'prototype_state')).scores.grpB[who(A).id].les3, [18, 20, 1]); ok('the points go to the new group');
await assert.rejects(b.as(who(A), x => x.query('select * from pilot_private.lesson_scores')), e => e.code === '42501'); ok('the table is closed');
console.log('ALL OK');
