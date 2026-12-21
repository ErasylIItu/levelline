// Tries to break the database rules on the in-memory test copy (nothing goes to the internet).
// node tools/test-db/attack-test.mjs   — lines with BROKEN are holes. Report: docs/ПРОВЕРКА-КОДА-2026-12-21.md
import { openDb } from './db.mjs'; import { seed, PEOPLE } from './seed.mjs';
const b = await openDb(); await seed(b); const { db, call } = b;
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const who = n => ({ id: id(n), email: PEOPLE.find(p => p[0] === n)[1] });
const [ADMIN, NEW, CUR, S1, S2, S6] = [1, 3, 11, 21, 22, 26];
const out = [];
const res = (name, broken, note = '') => { out.push(`${broken ? 'BROKEN' : 'held  '} ${name}${note ? ' — ' + note : ''}`); };
const tryCall = async (w, fn, args) => { try { return { ok: true, v: await call(w, fn, args) }; } catch (e) { return { ok: false, e: `${e.code} ${e.message}`.slice(0, 120) }; } };
const asUser = (w, sql, params) => b.as(w, tx => tx.query(sql, params));

// 1. Words: how many bytes can one student push into the database? (r80: 200 KB a word, 10 MB a person)
{
  const big = 'x'.repeat(290000), put = Array.from({ length: 30 }, (_, i) => ({ id: 'w' + i, en: 'a', pic: 'data:image/png;base64,' + big }));
  const r = await tryCall(who(S1), 'prototype_words_save', { p_put: put, p_drop: [] });
  res('words: one word of 290 KB', r.ok, r.ok ? 'accepted' : r.e);
  const mid = 'x'.repeat(190000); let saved = 0, last = '';
  for (let i = 0; i < 6; i++) {
    const x = await tryCall(who(S1), 'prototype_words_save', { p_put: Array.from({ length: 10 }, (_, j) => ({ id: `m${i}_${j}`, pic: mid })), p_drop: [] });
    if (x.ok) saved++; else { last = x.e; break; }
  }
  const { rows: [x] } = await db.query(`select count(*) n, coalesce(sum(octet_length(data::text)), 0) bytes from pilot_private.student_words where user_id = $1`, [id(S1)]);
  res('words: one student stores more than 10 MB (60 x 190 KB)', x.bytes > 10 * 1048576, `${x.n} words, ${(x.bytes / 1048576).toFixed(1)} MB stored ${last}`);
  const small = await tryCall(who(S1), 'prototype_words_save', { p_put: [{ id: 'ok1', en: 'cat', kk: 'мысық' }], p_drop: [] });
  res('words: a normal word still saves', !small.ok, small.ok ? 'saved' : small.e);
}
// 2. Personal settings size
{
  const r = await tryCall(who(S1), 'prototype_save_personal', { p_content: { junk: 'y'.repeat(2400000) } });
  res('settings: 2.4 MB of junk per student (bounded: one row per person)', false, r.ok ? 'accepted (cap 2.5 MB, one row per person: bounded)' : r.e);
}
// 3. Storage: a person waiting for approval (no group) uploads voice files
{
  let e1 = null; try { await asUser(who(NEW), `insert into storage.objects (bucket_id, name, metadata) values ('answers', $1, '{"size": 15000000}')`, [`${id(NEW)}/a1.webm`]); } catch (e) { e1 = e.message; }
  res('storage: account waiting for approval uploads to answers/', !e1, e1 || 'allowed: any signed-in account, approved or not');
  let n = 0; for (let i = 0; i < 200; i++) { try { await asUser(who(S2), `insert into storage.objects (bucket_id, name, metadata) values ('answers', $1, '{"size": 15000000}')`, [`${id(S2)}/f${i}.webm`]); n++; } catch { break; } }
  res('storage: student uploads 200 files of 15 MB (3 GB)', n === 200, `${n} accepted (cap 300 MB / 60 a day)`);
  let e5 = null; try { await asUser(who(S2), `delete from storage.objects where bucket_id = 'answers' and name = $1 returning name`, [`${id(S2)}/f0.webm`]).then(r => { if (!r.rows.length) e5 = 'nothing deleted'; }); } catch (e) { e5 = e.message; }
  res('storage: student deletes a sent recording', !e5, e5 || 'deleted');
  let e6 = null; try { await asUser(who(S6), `insert into storage.objects (bucket_id, name, metadata) values ('answers', $1, '{"size": 300000}')`, [`${id(S6)}/ok.webm`]); } catch (e) { e6 = e.message; }
  res('storage: a student in a group can still upload a recording', !!e6, e6 || 'uploaded');
  let e2 = null; try { await asUser(who(S2), `insert into storage.objects (bucket_id, name) values ('answers', $1)`, [`${id(S1)}/evil.webm`]); } catch (e) { e2 = e.message; }
  res('storage: student writes into another student folder', !e2, e2 ? 'refused' : 'ALLOWED');
  let e3 = null; try { await asUser(who(S2), `insert into storage.objects (bucket_id, name) values ('lesson-media', $1)`, [`${id(S2)}/x.png`]); } catch (e) { e3 = e.message; }
  res('storage: student uploads lesson media', !e3, e3 ? 'refused' : 'ALLOWED');
  const { rows } = await asUser(who(S2), `select name from storage.objects where bucket_id = 'answers' and name like $1`, [`${id(S1)}/%`]).catch(() => ({ rows: [] }));
  res('storage: student lists another student voice files', rows.length > 0, `${rows.length} visible`);
}
// 4. Answers and lessons of others
{
  const s1 = await tryCall(who(S1), 'prototype_lesson_answers', { p_class: 'grpA', p_lesson: 'les1' });
  const leak = s1.ok && Object.keys(s1.v.answers || {}).some(k => !k.startsWith(id(S1)));
  res('answers: student reads the whole class answers', leak, s1.ok ? `${Object.keys(s1.v.answers || {}).length} answers returned` : s1.e);
  const c = await tryCall(who(CUR), 'prototype_lesson_answers', { p_class: 'grpB', p_lesson: 'les1' });
  res('answers: curator of grpA reads grpB answers', c.ok && Object.keys(c.v.answers || {}).length > 0, c.ok ? `${Object.keys(c.v.answers || {}).length} answers returned` : c.e);
  const a = await tryCall(who(S1), 'prototype_attempts', { p_class: 'grpA', p_exercise: 'ex1_2', p_student: id(S2) });
  res('attempts: student reads another student attempts', a.ok, a.ok ? 'ALLOWED' : a.e);
  const st = await tryCall(who(S6), 'prototype_submit', { p_class: 'grpA', p_lesson: 'les1', p_exercise: 'ex1_2', p_value: { g: ['am', 'is', 'are'] } });
  res('submit: student of grpB answers in grpA', st.ok, st.ok ? 'ALLOWED' : st.e);
  const lk = await tryCall(who(S1), 'prototype_submit', { p_class: 'grpA', p_lesson: 'les5', p_exercise: 'ex5_2', p_value: { g: ['x'] } });
  res('submit: student answers a locked lesson', lk.ok, lk.ok ? 'ALLOWED' : lk.e);
  const sol = await tryCall(who(S2), 'prototype_test_solution', { p_class: 'grpA', p_lesson: 'les2', p_exercise: 'ex2_10' });
  res('final test: student asks for the solution before passing', sol.ok && JSON.stringify(sol.v).includes('true'), sol.ok ? JSON.stringify(sol.v).slice(0, 80) : sol.e);
}
// 5. Final test: unlimited tries and right/wrong per question are visible (see the report, В3); checked in the code, not here.
// 7. Names and texts with HTML (the page must escape them; the database stores them as they are)
{
  const r = await tryCall(who(S1), 'prototype_name', { p_name: '<img src=x onerror=alert(1)>' });
  res('name with HTML is stored (expected; the page escapes it, checked in the browser)', false, 'the page must escape it (checked in the site code)');
  const n = await tryCall(who(S1), 'prototype_notify', { p_class: 'grpA', p_users: [id(ADMIN)], p_text: '<b>hi</b>', p_link: 'javascript:alert(1)' });
  res('notice link javascript:', n.ok, n.ok ? 'ALLOWED' : n.e);
  let sent = 0; for (let i = 0; i < 320; i++) { const x = await tryCall(who(S1), 'prototype_notify', { p_class: 'grpA', p_users: [], p_text: 'spam ' + i, p_link: '' }); if (x.ok) sent++; }
  const { rows: [c] } = await db.query(`select count(*) n from pilot_private.notices where sender_id = $1`, [id(S1)]);
  res('notices: student spams the curator 320 times', +c.n > 30, `${c.n} notices stored (cap 30 an hour)`);
}
// 8. Roles
{
  const r = await tryCall(who(S1), 'prototype_devices_reset', { p_student: id(S1) });
  res('student resets own device limit', r.ok, r.ok ? 'ALLOWED' : r.e);
  const t = await tryCall(who(CUR), 'prototype_term_save', { p_student: id(S1), p_term: { start: '2020-01-01' } });
  res('curator changes study dates', t.ok, t.ok ? 'ALLOWED' : t.e);
  const w = await tryCall(who(NEW), 'prototype_state', {});
  res('waiting admin sees lessons or people', w.ok && (Object.keys(w.v.lessons || {}).length || (w.v.users || []).length > 1), w.ok ? `lessons ${Object.keys(w.v.lessons || {}).length}, users ${(w.v.users || []).length}` : w.e);
  const sp = await tryCall(who(NEW), 'prototype_save_personal', { p_content: { a: 'z'.repeat(2000000) } });
  res('waiting account writes 2 MB settings', sp.ok, sp.ok ? 'accepted' : sp.e);
  const ws = await tryCall(who(NEW), 'prototype_words_save', { p_put: [{ id: 'q', pic: 'z'.repeat(290000) }], p_drop: [] });
  res('waiting account writes words', ws.ok, ws.ok ? 'accepted' : ws.e);
}
console.log(out.join('\n'));
