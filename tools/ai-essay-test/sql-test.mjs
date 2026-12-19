import { open, call, T, S1, S2, X } from './db.mjs';
import assert from 'node:assert/strict'; import { randomUUID as id } from 'node:crypto';
const db = await open(), A = 'authenticated', R = 'service_role';
const begin = (who, text, ex = 'e1', cls = 'c1', key = id()) => call(db, A, who, 'prototype_ai_begin', { p_id: key, p_class: cls, p_lesson: 'l1', p_exercise: ex, p_text: text, p_lang: 'kk' });
const take = k => call(db, R, null, 'prototype_ai_take', { p_id: k }), look = (who, k) => call(db, A, who, 'prototype_ai_look', { p_id: k });
const res = { criteria: {}, mistakes: [{ wrong: 'She have', right: 'She has', why: 'w', hint: 'h' }, { wrong: 'We likes', right: 'We like', why: 'w', hint: 'h' }], improved: 'FULL' };
const finish = (k, r = res, e = null) => call(db, R, null, 'prototype_ai_finish', { p_id: k, p_result: r && JSON.stringify(r), p_error: e, p_usage: null });
const no = (p, re) => assert.rejects(p, e => re.test(e.message) || assert.fail(e.message));
const t = async (n, f) => { await f(); console.log('ok  ' + n); };

await t('who may: stranger, class without AI, other types, noAi, short', async () => {
  await no(begin(X, 'one two three'), /access denied/); await no(begin(null, 'one two three'), /access denied/);
  await no(begin(S1, 'one two three', 'e1', 'c2'), /check is off/); for (const e of ['e2', 'zz']) await no(begin(S1, 'one two three', e), /check is off/);
  await no(begin(S1, 'hi'), /too short/); await no(begin(S1, 'a '.repeat(5000)), /too long/);
});
await t('a student cannot call the server functions or read tables', async () => {
  const k = id(); for (const [f, a] of [['prototype_ai_take', { p_id: k }], ['prototype_ai_again', { p_id: k }], ['prototype_ai_finish', { p_id: k, p_result: '{}', p_error: null, p_usage: null }]])
    for (const role of [A, 'anon']) await no(call(db, role, S1, f, a), /permission denied/);
  await no(call(db, 'anon', null, 'prototype_ai_begin', { p_id: k, p_class: 'c1', p_lesson: 'l1', p_exercise: 'e1', p_text: 'a b c', p_lang: 'kk' }), /permission denied/);
  await no(db.transaction(async tx => { await tx.exec('set local role authenticated'); await tx.query('select * from pilot_private.ai_checks'); }), /permission denied/);
});
let k1 = id();
await t('queue, work, hints only at step 1', async () => {
  const s = await begin(S1, 'She have a cat', 'e1', 'c1', k1); assert.equal(s.state, 'queue'); assert.equal(s.place, 1);
  await no(begin(S1, 'another text here'), /one check at a time/);
  const j = await take(k1); assert.equal(j.go, true); assert.equal(j.level, 'A1'); assert.equal(j.task, 'My friend\nWrite about your best friend.'); assert.equal(j.minWords, 30);
  assert.equal((await take(k1)).go, undefined); assert.equal((await look(S1, k1)).state, 'work'); await no(look(S2, k1), /denied/);
  await finish(k1); const d = await look(S1, k1); assert.equal(d.state, 'done');
  assert.deepEqual(Object.keys(d.result.mistakes[0]).sort(), ['hint', 'wrong']); assert.equal(d.result.improved, 'FULL');
  assert.equal((await begin(S1, 'x', 'e1', 'c1', k1)).state, 'done');
});
await t('same text refused; failed check is free; step 2 shows right versions', async () => {
  await no(begin(S1, ' She  have a cat '), /nothing changed/);
  let k = id(); await begin(S1, 'She has a cat', 'e1', 'c1', k); await take(k); await finish(k, null, 'language'); assert.equal((await look(S1, k)).error, 'language');
  k = id(); await begin(S1, 'She has a cat', 'e1', 'c1', k); await take(k); await finish(k); const r = (await look(S1, k)).result;
  assert.equal(r.step, 2); assert.equal(r.mistakes[0].right, 'She has'); assert.equal(r.improved, 'FULL');
});
await t('third check in the lesson (other essay) opens all; fourth refused', async () => {
  const k = id(); await begin(S1, 'one two three', 'e4', 'c1', k); await take(k); await finish(k); assert.equal((await look(S1, k)).result.improved, 'FULL');
  await no(begin(S1, 'new text again'), /no checks left/);
});
await t('teacher sees all, takes back a mistake; student no longer sees it', async () => {
  const list = (who, p = null) => call(db, A, who, 'prototype_ai_checks', { p_class: 'c1', p_lesson: 'l1', p_student: p });
  const all = await list(T, S1); assert.equal(all.checks.length, 3); assert.equal(all.checks[0].result.mistakes[0].right, 'She has'); assert.equal(all.checks[0].result.improved, 'FULL');
  assert.equal((await list(S2, S1)).checks.length, 0); assert.equal((await list(S2)).checks.length, 0); assert.equal((await list(S2)).allowed, true); assert.equal((await list(X)).allowed, false);
  const mark = (who, i, off) => call(db, A, who, 'prototype_ai_mark', { p_id: k1, p_index: i, p_off: off });
  await no(mark(S1, 0, true), /denied/); await no(mark(T, 9, true), /denied/); await mark(T, 0, true);
  const mine = await list(S1); assert.equal(mine.checks[0].result.mistakes.length, 1); assert.equal(mine.checks[0].result.mistakes[0].right, undefined); await mark(T, 0, false); assert.equal((await list(S1)).checks[0].result.mistakes.length, 2);
});
await t('voice: own file only, 3 checks apart from essays', async () => {
  const f = n => `storage:answers/${S1}/${n}`;
  for (const bad of ['one two three', f('none.webm'), f('pic.jpg'), f('../x.webm'), `storage:answers/${S2}/a1.webm`, 'https://evil.example/a.webm']) await no(begin(S1, bad, 'e3'), /no recording/);
  await no(begin(S2, f('a1.webm'), 'e3'), /no recording/); await no(begin(S1, f('big.webm'), 'e3'), /too long/);
  for (const [i, n] of ['a1', 'a2', 'a3'].entries()) {
    const k = id(); await begin(S1, f(n + '.webm'), 'e3', 'c1', k); const j = await take(k);
    assert.equal(j.kind, 'speaking'); assert.equal(j.mime, n === 'a3' ? 'audio/mp4' : 'audio/webm'); assert.equal(j.text, f(n + '.webm')); assert.equal(j.advice.length, i ? 2 : 0);
    await finish(k, { ...res, kind: 'speaking', said: 'x' }); assert.equal((await look(S1, k)).result.step, i + 1);
    if (!i) await no(begin(S1, f('a1.webm'), 'e3'), /nothing changed/);
  }
  await no(begin(S1, f('quiet.webm'), 'e3'), /no checks left/);
  await db.exec(`update pilot_private.workspace_core set content = jsonb_set(content, '{classes,0,settings,ai,voice}', 'false')`); await no(begin(S1, f('quiet.webm'), 'e3'), /check is off/);
});
await t('repeat after "overloaded": once', async () => {
  const k = id(); await begin(S2, 'one two three', 'e1', 'c1', k); await take(k); assert.equal(await call(db, R, null, 'prototype_ai_again', { p_id: k }), true);
  let s = await look(S2, k); assert.equal(s.state, 'again'); assert.equal(s.queued, true); assert.ok(s.wait >= 2 && s.wait <= 4); assert.equal((await take(k)).go, undefined);
  await db.exec(`update pilot_private.ai_checks set not_before = now() - interval '1 second' where id = '${k}'`); assert.equal((await take(k)).sent, 2);
  assert.equal(await call(db, R, null, 'prototype_ai_again', { p_id: k }), false); await finish(k, null, 'busy');
});
await t('no answer for 90 s: given up, free', async () => {
  const k = id(); await begin(S2, 'one two three', 'e1', 'c1', k); await take(k); await db.exec(`update pilot_private.ai_checks set started_at = now() - interval '2 minutes' where id = '${k}'`);
  assert.equal((await look(S2, k)).error, 'timeout'); await finish(k); assert.equal((await look(S2, k)).state, 'failed');
});
await t('20 at once: 14 go, the others get a place and a time', async () => {
  await db.exec(`delete from pilot_private.ai_sends; delete from pilot_private.ai_checks`);
  const ks = []; for (let i = 0; i < 20; i++) { const s = `10000000-0000-4000-8000-0000000000${String(10 + i)}`; await db.exec(`insert into auth.users values ('${s}'); insert into pilot_private.prototype_roster values ('${T}','c1','${s}')`); const k = id(); await begin(s, 'one two three', 'e1', 'c1', k); ks.push(k); }
  const out = []; for (const k of ks) out.push(await take(k)); assert.equal(out.filter(x => x.go).length, 14); const w = out.filter(x => !x.go); assert.deepEqual(w.map(x => x.place), [1, 2, 3, 4, 5, 6]); assert.ok(w.every(x => x.wait > 50 && x.wait <= 60));
  await db.exec(`update pilot_private.ai_sends set at = at - interval '61 seconds'`); assert.equal((await take(ks[19])).go, true);
});
await t('level: of the lesson, then of the class', async () => {
  const lv = async (lesson, cls) => { await db.query(`update pilot_private.workspace_lessons set public = case when $1::text is null then public - 'level' else public || jsonb_build_object('level', $1::text) end`, [lesson]);
    await db.query(`update pilot_private.workspace_core set content = jsonb_set(content, '{classes,0,settings,ai,level}', to_jsonb($1::text))`, [cls]);
    await db.exec('delete from pilot_private.ai_checks'); const k = id(); await begin(S2, 'one two three', 'e4', 'c1', k); const j = await take(k); await finish(k); return j.level; };
  assert.deepEqual([await lv('B2', 'A2'), await lv(null, 'A2'), await lv('Z9', 'B1'), await lv(null, 'zz')], ['B2', 'A2', 'B1', 'A1']); await lv(null, 'A1'); await db.exec('delete from pilot_private.ai_checks');
});
await t('day limit; switch off; deleted class forgets', async () => {
  await db.exec(`update pilot_private.ai_settings set per_day = 1`); const k = id(); await begin(S1, 'one two three', 'e1', 'c1', k); assert.equal((await take(k)).error, 'day');
  await db.exec(`update pilot_private.ai_settings set enabled = false`); await no(begin(S1, 'one two three'), /check is off/);
  await db.exec(`update pilot_private.workspace_core set content = '{"classes":[]}'`); assert.equal((await db.query('select count(*)::int as n from pilot_private.ai_checks')).rows[0].n, 0);
});
