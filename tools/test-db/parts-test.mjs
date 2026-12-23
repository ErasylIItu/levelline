// Answers group by group (20261223000100_answers_part.sql): node tools/test-db/parts-test.mjs
// The parts together must be exactly the whole, for an admin and a curator, for fresh and for old lessons.
import assert from 'node:assert/strict';
import { openDb } from './db.mjs'; import { seed, PEOPLE } from './seed.mjs';
const b = await openDb(); await seed(b); const { db, call } = b;
const who = n => ({ id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, email: PEOPLE.find(p => p[0] === n)[1] });
const groupsOf = async n => (await call(who(n), 'prototype_state_lean', { p_have: { '#lite': '1' } })).classes.map(c => c.id);
async function same(name, n) {
  const ids = await groupsOf(n), whole = await call(who(n), 'prototype_answers_light', {});
  const sum = { lite: {}, done: {}, comments: {}, lessonSummary: {}, coldLessons: [], count: 0, doneCount: 0 };
  for (const id of ids) {
    const d = await call(who(n), 'prototype_answers_part', { p_groups: [id] });
    assert.ok([...Object.keys(d.lite), ...Object.keys(d.done)].every(x => x === id));
    for (const k of ['lite', 'done', 'comments', 'lessonSummary']) Object.assign(sum[k], d[k]);
    sum.coldLessons.push(...d.coldLessons); sum.count += d.count; sum.doneCount += d.doneCount;
  }
  for (const k of ['lite', 'done', 'comments', 'lessonSummary', 'count', 'doneCount']) assert.deepEqual(sum[k], whole[k], k);
  assert.deepEqual(sum.coldLessons.sort(), whole.coldLessons.sort());
  const all = await call(who(n), 'prototype_answers_part', { p_groups: ids });
  assert.deepEqual([all.lite, all.count], [whole.lite, whole.count]);
  console.log('ok  ', name, ids.length, 'groups', whole.count, 'answers', whole.coldLessons.length, 'old lessons');
}
await same('admin', 1); await same('curator', 11); await same('curator without a group', 12);
const mine = await groupsOf(11), foreign = (await groupsOf(1)).filter(x => !mine.includes(x));
assert.ok(foreign.length);
const d = await call(who(11), 'prototype_answers_part', { p_groups: foreign });
assert.deepEqual([d.lite, d.done, d.comments, d.count], [{}, {}, {}, 0]); console.log('ok   a curator gets nothing from a foreign group');
assert.equal((await call(who(1), 'prototype_answers_part', { p_groups: [] })).count, 0);
assert.equal((await call(who(1), 'prototype_answers_part', {}).catch(() => ({ count: 0 }))).count, 0); console.log('ok   no groups named: nothing, not everything');
for (const n of [21, 3]) await assert.rejects(call(who(n), 'prototype_answers_part', { p_groups: foreign }), e => e.code === '42501'); console.log('ok   students and waiting admins are refused');
await assert.rejects(b.as(who(21), tx => tx.query('select pilot_private.answers_light(null, null)')), e => e.code === '42501'); console.log('ok   the inner function is closed');
// Half of the answers become old: these lessons come as a summary only.
await db.query(`update pilot_private.prototype_responses set answer = answer || '{"at":1000}', comment = null where class_id = 'grpA'`);
await db.query(`update pilot_private.prototype_completions set finished_at = '2020-01-01' where class_id = 'grpA'`);
await same('admin, one group old', 1);
console.log('ALL OK');
