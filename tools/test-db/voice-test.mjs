// Deleting voice recordings by their age: node tools/test-db/voice-test.mjs. A database in memory, nothing goes to the internet.
import { openDb } from './db.mjs'; import { seed, PEOPLE } from './seed.mjs'; import { makeHandler } from '../../supabase/functions/voice-cleanup/handler.mjs';
const b = await openDb(); await seed(b); const { db, call } = b;
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, who = n => ({ id: id(n), email: PEOPLE.find(p => p[0] === n)[1] });
let bad = 0; const check = (name, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : JSON.stringify(more)); };
const refused = async (name, n, fn, args = {}) => { let e; try { await call(typeof n === 'number' ? who(n) : n, fn, args); } catch (x) { e = x; } check(name, e?.code === '42501', e?.message || 'was allowed'); };
const one = async (sql, args = []) => Object.values((await db.query(sql, args)).rows[0])[0];
const [ADMIN, ADMIN2, CUR, S1, S2, S3, S4, S5, S6] = [1, 2, 11, 21, 22, 23, 24, 25, 26];

// --- the date
const due = t => one(`select pilot_private.voice_due($1::text::jsonb)::text`, [JSON.stringify(t)]);
for (const [name, t, want] of [['course + 3 months', { start: '2026-01-01' }, '2026-08-01'], ['30 frozen days move it', { start: '2026-01-01', freezes: [{ from: '2026-02-01', to: '2026-03-03' }] }, '2026-08-31'],
  ['a short extension changes nothing', { start: '2026-01-01', until: '2026-07-01' }, '2026-08-01'], ['a long extension holds the recordings', { start: '2026-01-01', until: '2026-12-31' }, '2026-12-31'],
  ['closed early: still from the course end', { start: '2026-01-01', closed: true }, '2026-08-01'], ['the end of a short month', { start: '2026-10-31' }, '2027-05-28'], ['no start date', {}, null]]) { const got = await due(t); check(`date: ${name}`, got === want, got); }

// --- recordings
let broken = false;
const files = async (n, like = '%') => +(await one(`select count(*) from storage.objects where bucket_id = 'answers' and name like $1`, [`${id(n)}/${like}`]));
const put = (n, name, mime = 'audio/webm') => db.query(`insert into storage.objects (bucket_id, name, metadata) values ('answers', $1, $2::text::jsonb)`, [`${id(n)}/${name}`, JSON.stringify({ mimetype: mime, size: 100 })]);
const day = n => one(`select (pilot_private.kz_today() - $1::integer)::text`, [n]);
const term = async (n, t) => call(who(ADMIN), 'prototype_term_save', { p_student: id(n), p_term: t });
for (const n of [S1, S2, S3, S4, S5]) {
  await put(n, 'voice-one.webm'); await put(n, 'draft-one.webm'); await put(n, 'photo-one.jpg', 'image/jpeg');
  await db.query(`insert into pilot_private.prototype_responses (teacher_id, class_id, exercise_id, student_id, answer, comment) values ($1, 'grpA', 'ex1_9', $2, $3::text::jsonb, '{"text":"Хорошо","mark":5,"at":1}')`,
    [id(ADMIN), id(n), JSON.stringify({ v: { audio: `storage:answers/${id(n)}/voice-one.webm` }, at: 1, review: true, n: 2 })]);
}
await put(S1, 'try-one.webm'); await put(S1, 'ai-one.webm');
await db.query(`insert into pilot_private.answer_attempts (teacher_id, class_id, exercise_id, student_id, n, answer) values ($1, 'grpA', 'ex1_9', $2, 1, $3::text::jsonb)`, [id(ADMIN), id(S1), JSON.stringify({ v: { audio: `storage:answers/${id(S1)}/try-one.webm` }, at: 1 })]);
await db.query(`insert into pilot_private.ai_checks (id, teacher_id, student_id, class_id, lesson_id, exercise_id, step, state, job, answer, result, speaking) values (gen_random_uuid(), $1, $2, 'grpA', 'les1', 'ex1_9', 1, 'done', '{}', $3, '{"said":"I like English"}', true)`, [id(ADMIN), id(S1), `storage:answers/${id(S1)}/ai-one.webm`]);
await term(S1, { start: await day(400) }); await term(S2, { start: await day(30) }); await term(S4, { start: await day(400), until: await day(-10) }); await term(S5, { start: await day(400), freezes: [{ from: await day(380), to: await day(100) }] });

const HERE = 'http://test', KEY = 'secret';
const net = async (url, { method, body }) => { const p = url.slice(HERE.length), a = JSON.parse(body);
  if (p === '/storage/v1/object/answers' && method === 'DELETE') { if (broken) return new Response('{}', { status: 500 });
    const { rows } = await db.query(`delete from storage.objects where bucket_id = 'answers' and name = any(select jsonb_array_elements_text($1::text::jsonb)) returning name`, [JSON.stringify(a.prefixes)]); return Response.json(rows); }
  return Response.json(await call('service', p.split('/').pop(), a)); };
const run = async () => (await makeHandler({ url: HERE, secretKey: KEY, fetch: net })(new Request(HERE, { method: 'POST' }))).json();
const again = () => db.query('update pilot_private.voice_cleanup set checked_at = null');
const audio = (n, table = 'prototype_responses') => one(`select answer->'v'->>'audio' from pilot_private.${table} where student_id = $1 and answer->'v' ? 'audio'`, [id(n)]);

// --- off by default, and what the admin sees
const a = await call(who(ADMIN), 'prototype_voice_admin');
check('off by default', a.on === false && !a.log.length);
check('the admin sees whose recordings would go and how many', a.now.length === 1 && a.now[0].id === id(S1) && a.now[0].n === 4, a.now);
check('no start date is shown, with the number', a.nodate.some(x => x.id === id(S3) && x.n === 2) && !a.nodate.some(x => [S1, S2, S4, S5].map(id).includes(x.id)), a.nodate);
check('the rest waits', a.later.n === 6 && a.later.next, a.later);
check('switched off: nothing is deleted', (await run()).files === 0 && await files(S1) === 5);

// --- who may
for (const [name, n] of [['a curator', CUR], ['a student', S1]]) { await refused(`${name} cannot look`, n, 'prototype_voice_admin'); await refused(`${name} cannot turn it on`, n, 'prototype_voice_set', { p_on: true }); await refused(`${name} cannot take`, n, 'prototype_voice_take'); await refused(`${name} cannot mark`, n, 'prototype_voice_done', { p_desk: id(1), p_student: id(S2), p_removed: 0 }); }
await refused('an admin cannot take either', ADMIN, 'prototype_voice_take'); await refused('without signing in: no', null, 'prototype_voice_admin'); await refused('without signing in: cannot take', null, 'prototype_voice_take');

// --- a broken storage, then a real run
await call(who(ADMIN2), 'prototype_voice_set', { p_on: true }); check('the second admin can turn it on for the workspace', (await call(who(ADMIN), 'prototype_voice_admin')).on);
broken = true; const r0 = await run(); check('the storage does not answer: nothing is marked', r0.students === 0 && await files(S1) === 5 && (await audio(S1)).startsWith('storage:'), r0);
broken = false; const before = await one(`select comment::text || (answer - 'v')::text from pilot_private.prototype_responses where student_id = $1 and exercise_id = 'ex1_9'`, [id(S1)]);
const r1 = await run(); check('the four recordings are deleted', r1.files === 4 && r1.students === 1, r1);
check('the photo stays', await files(S1) === 1 && await files(S1, 'photo%') === 1);
check('answer, earlier attempt and AI check say "gone"', await audio(S1) === 'gone' && await audio(S1, 'answer_attempts') === 'gone' && await one(`select answer from pilot_private.ai_checks where student_id = $1`, [id(S1)]) === 'gone');
check('mark, review and the AI text stay', before === await one(`select comment::text || (answer - 'v')::text from pilot_private.prototype_responses where student_id = $1 and exercise_id = 'ex1_9'`, [id(S1)]) && await one(`select result->>'said' from pilot_private.ai_checks`) === 'I like English');
check('the written answer stays', (await one(`select answer->'v'->>'text' from pilot_private.prototype_responses where student_id = $1 and exercise_id = 'ex1_8'`, [id(S1)])).startsWith('I get up'));
check('still studying, no date, extended, frozen: untouched', (await Promise.all([S2, S3, S4, S5].map(n => files(n)))).join() === '3,3,3,3' && (await audio(S3)).startsWith('storage:'));
const l = await call(who(ADMIN), 'prototype_voice_admin'); check('the journal: one line, no names', l.log.length === 1 && l.log[0].files === 4 && l.log[0].students === 1 && !l.now.length, l.log);
await again(); check('a second run finds nothing', (await run()).files === 0 && (await call(who(ADMIN), 'prototype_voice_admin')).log[0].files === 4);

// --- more than one portion, and somebody who studies in another live workspace
await call(who(ADMIN), 'prototype_voice_set', { p_on: false }); await term(S2, { start: await day(400) }); check('switched off again: stops', (await run()).files === 0 && await files(S2) === 3);
await call(who(ADMIN), 'prototype_voice_set', { p_on: true });
await db.query(`insert into auth.users (id, email) values ($1, 'other@test.local')`, [id(90)]); await db.query('insert into pilot_private.teachers (user_id) values ($1)', [id(90)]);
await db.query(`insert into pilot_private.prototype_roster (teacher_id, class_id, student_id) values ($1, 'x', $2)`, [id(90), id(S2)]);
check('studies in another live workspace: left alone', (await run()).files === 0 && await files(S2) === 3);
await db.query('update pilot_private.teachers set desk_id = $2 where user_id = $1', [id(90), id(ADMIN)]); await again(); check('an old closed workspace does not hold them', (await run()).files === 2 && await files(S2) === 1);
const many = 25; for (let i = 0; i < many; i++) { const s = id(500 + i); await db.query(`insert into auth.users (id, email) values ($1, $2)`, [s, `m${i}@test.local`]); await db.query(`insert into pilot_private.student_terms (teacher_id, student_id, term) values ($1, $2, $3::text::jsonb)`, [id(ADMIN), s, JSON.stringify({ start: '2025-01-01' })]); await put(500 + i, 'v-one.webm'); }
await again(); const r2 = await run(); check('25 students who left the groups go in one call', r2.students === many && r2.files === many, r2);

// --- the first place goes to another admin (the handover)
await call(who(ADMIN), 'prototype_admin_first', { p_user: id(ADMIN2) });
const t = await call(who(ADMIN2), 'prototype_terms'), m = await call(who(ADMIN2), 'prototype_voice_admin');
check('dates, attempts and the switch move to the new first admin', t[id(S1)]?.start && m.on && m.log.length === 1 && +(await one('select count(*) from pilot_private.answer_attempts where teacher_id = $1', [id(ADMIN2)])) === 1, m);
console.log(bad ? `\n${bad} FAILED` : '\nALL OK'); process.exit(bad ? 1 : 0);
