// Lessons of staff in their own rows (20261225000200_staff_lessons.sql): node tools/test-db/staff-lessons-test.mjs
// The same made-up school in two databases, with and without the change: every person must get exactly the same.
import assert from 'node:assert/strict';
import { openDb } from './db.mjs'; import { seed, PEOPLE } from './seed.mjs';
const who = n => ({ id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, email: PEOPLE.find(p => p[0] === n)[1] });
const [a, b] = await Promise.all([openDb({ until: '20261225000100_lesson_percent.sql' }), openDb()]);
await seed(a); await seed(b);
const TIME = /^(at|finished_at|created_at|added|since)$/;
const norm = v => Array.isArray(v) ? v.map(norm).sort((x, y) => JSON.stringify(x) < JSON.stringify(y) ? -1 : 1)
  : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).sort(([x], [y]) => x < y ? -1 : 1).map(([k, x]) => [k, TIME.test(k) || (k !== 'lessons' && typeof x === 'number' && x > 1e12) ? 0 : norm(x)])) : typeof v === 'number' && v > 1e12 ? 0
  : typeof v === 'string' && /^(?!00000000)[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(v) ? 'random id' : v;
const both = async (n, f, args) => { const run = x => x.call(who(n), f, args).then(r => ({ r: norm(r) }), e => ({ e: e.code })); return Promise.all([run(a), run(b)]); };
let checks = 0;
// Names the first places that differ instead of printing two whole states.
const gap = (x, y, at = '') => JSON.stringify(x) === JSON.stringify(y) ? [] : x && y && typeof x === 'object' && typeof y === 'object' ? [...new Set([...Object.keys(x), ...Object.keys(y)])].flatMap(k => gap(x[k], y[k], `${at}/${k}`)) : [`${at}: ${JSON.stringify(x)?.slice(0, 120)} -> ${JSON.stringify(y)?.slice(0, 120)}`];
const equal = (y, x, name) => { const d = gap(x, y); if (d.length) { console.log('FAIL', name, d.slice(0, 6)); process.exit(1); } };
async function same(when) {
  for (const [n] of PEOPLE) {
    for (const [f, args] of [['prototype_state', {}], ['prototype_state_lean', { p_have: {} }], ['prototype_state_lean', { p_have: { '#lite': '1' } }], ['prototype_answers_light', {}], ['prototype_answers_part', { p_groups: ['grpA'] }],
      ['prototype_lesson_answers', { p_class: 'grpA', p_lesson: 'les1' }], ['prototype_lesson_answers', { p_class: 'grpA', p_lesson: 'nothing' }]]) {
      const [x, y] = await both(n, f, args); equal(y, x, `${when}: ${f} person ${n}`); checks++;
    }
    // The browser has some lessons, one of them outdated, one deleted.
    const full = await b.call(who(n), 'prototype_state_lean', { p_have: {} }).catch(() => null); if (!full?.lessonHash) continue;
    const have = { ...full.lessonHash, gone: 'x', '#lite': '1' }, ids = Object.keys(full.lessonHash); if (ids[0]) have[ids[0]] = 'old';
    const [x, y] = await both(n, 'prototype_state_lean', { p_have: have }); equal(y, x, `${when}: have, person ${n}`); checks++;
    if (ids[0]) { assert.deepEqual(Object.keys(y.r.lessons), [ids[0]]); assert.equal(y.r.lessonsKept.length, ids.length - 1); }
  }
  // The pieces are exactly the workspace.
  const { rows: [d] } = await b.db.query(`select (select count(*)::int from pilot_private.prototype_workspaces w cross join lateral jsonb_each(w.content->'lessons') l
      full join pilot_private.workspace_full f on f.teacher_id = w.teacher_id and f.lesson_id = l.key where f.body is distinct from l.value or f.hash is distinct from md5(l.value::text)) as lessons,
    (select count(*)::int from pilot_private.prototype_workspaces w left join pilot_private.workspace_rest r using (teacher_id) where r.content is distinct from w.content - array['lessons','keys','publicLessons','classes']) as rest`);
  assert.deepEqual(d, { lessons: 0, rest: 0 }, when); console.log('ok  ', when);
}
await same('as filled');
const admin = who(1), each = async work => { await work(a); await work(b); };
const save = patch => each(async x => { const s = await x.call(admin, 'prototype_state', {}); const { rows: [w] } = await x.db.query(`select content->'format' f from pilot_private.prototype_workspaces where teacher_id = $1`, [s.desk]);
  await x.call(admin, 'prototype_save_part', { p_revision: s.revision, p_patch: { ...(w.f == null ? {} : { format: w.f }), ...patch(s) } }); });
const cut = l => ({ id: l.id, title: l.title, sections: l.sections });
await save(s => { const l = { ...s.lessons.les1, title: 'Новое имя «урока»' }; return { lessons: { les1: l }, keys: { les1: {} }, publicLessons: { les1: cut(l) } }; }); await same('one lesson renamed');
await save(s => { const l = { id: 'lesNew', materialId: s.materials[0].id, title: 'Ещё', sections: [{ id: 's', title: 'S', ex: [{ id: 'nx1', type: 'note', title: '', data: { text: 'x' } }, { id: 'nx2', type: 'note', title: '', hidden: true, data: {} }] }] };
  return { lessons: { lesNew: l }, keys: { lesNew: {} }, publicLessons: { lesNew: cut(l) }, materials: s.materials.map((m, i) => i ? m : { ...m, lessons: [...m.lessons, 'lesNew'] }) }; }); await same('a lesson added');
await save(s => ({ removed: ['lesNew'], materials: s.materials.map(m => ({ ...m, lessons: m.lessons.filter(x => x !== 'lesNew') })) })); await same('a lesson deleted');
await each(x => x.call(admin, 'prototype_admin_first', { p_user: who(2).id })); await same('another main admin: the workspace has moved');
await each(x => x.db.query(`update pilot_private.prototype_responses set answer = answer || '{"at":1000}', comment = null`)); await each(x => x.db.query(`update pilot_private.prototype_completions set finished_at = '2020-01-01'`)); await same('everything older than 30 days');
// Nobody from outside can read the pieces.
for (const t of ['workspace_full', 'workspace_rest']) for (const n of [1, 21, null]) await assert.rejects(b.as(n && who(n), tx => tx.query(`select * from pilot_private.${t}`)), e => e.code === '42501');
console.log('ok   the new tables are closed'); console.log(`ALL OK (${checks} comparisons)`);
