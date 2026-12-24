// Who may do what: node tools/test-db/roles-test.mjs. Everything runs in the memory database, nothing goes to the internet.
import { openDb } from './db.mjs'; import { seed, siteTab, PEOPLE } from './seed.mjs';
const b = await openDb(); await seed(b); const { db, call } = b;
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, who = n => ({ id: id(n), email: PEOPLE.find(p => p[0] === n)[1] });
let bad = 0;
const check = (name, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : more); };
const refused = async (name, n, fn, args, code = '42501') => { let e; try { await call(typeof n === 'number' ? who(n) : n, fn, args); } catch (x) { e = x; } check(name, e?.code === code, e ? `${e.code} ${e.message}` : 'was allowed'); };
const state = n => call(who(n), 'prototype_state'), text = x => JSON.stringify(x), version = n => call(who(n), 'prototype_version');
const [ADMIN, ADMIN2, NEW, CUR, CUR2, S1, S2, S6] = [1, 2, 3, 11, 12, 21, 22, 26];

// --- what everyone sees
const a = await state(ADMIN), a2 = await state(ADMIN2), c = await state(CUR), c2 = await state(CUR2), s = await state(S1), w = await state(NEW);
check('admin sees both groups and the request', a.teacher && a.classes.length === 2 && a.requests.length === 1 && a.requests[0].id === id(NEW));
check('the second admin sees the same workspace', a2.teacher && a2.desk === id(ADMIN) && a2.classes.length === 2 && Object.keys(a2.lessons).length === 38 && a2.revision === a.revision);
check('the curator sees only their group', !c.teacher && c.curator && c.classes.length === 1 && c.classes[0].id === 'grpA' && c.classes[0].students.length === 5);
check('the curator sees all lessons', Object.keys(c.lessons).length === 8 && c.materials.length === 1);
check('the curator sees no answers and people of another group', !text(c.answers).includes('grpB') && !text(c.users).includes(id(S6)));
check('the curator sees answers of their group', Object.keys(c.answers).length === 6, Object.keys(c.answers).length);
check('the curator gets no emails of students', !/student\d@/.test(text(c)));
check('a curator without a group sees nothing', c2.curator && !c2.classes.length && !Object.keys(c2.lessons).length && !Object.keys(c2.answers).length && c2.users.length === 1);
check('a student sees the name of the curator, no emails', s.classes[0].curator.name === 'Куратор Первый' && !/(curator|admin)\d?@/.test(text(s)));
check('a student gets no answer keys', !/"c":true/.test(text(s.lessons)) && !s.course.length && !s.requests.length && !s.admins.length);
check('the new admin only waits', !w.teacher && w.pending === 'wait' && !w.classes.length && !Object.keys(w.lessons).length);

// --- what a curator, a student and a waiting person may not do
for (const [name, n] of [['curator', CUR], ['student', S1], ['waiting admin', NEW]]) {
  await refused(`${name}: cannot save lessons`, n, 'prototype_save_part', { p_revision: 1, p_patch: { classes: [] } });
  await refused(`${name}: cannot save everything`, n, 'prototype_save', { p_revision: 1, p_content: { classes: [], materials: [], lessons: {}, publicLessons: {}, keys: {} } });
  await refused(`${name}: cannot add a student`, n, 'prototype_enroll', { p_class: 'grpA', p_email: 'student6@test.local', p_student: null, p_remove: false });
  await refused(`${name}: cannot remove a student`, n, 'prototype_enroll', { p_class: 'grpA', p_email: null, p_student: id(S1), p_remove: true });
  await refused(`${name}: cannot move a student`, n, 'prototype_move_student', { p_from: 'grpA', p_to: 'grpB', p_student: id(S1) });
  await refused(`${name}: cannot name a curator`, n, 'prototype_set_curator', { p_class: 'grpB', p_email: who(n).email });
  await refused(`${name}: cannot accept an admin`, n, 'prototype_admin_answer', { p_user: id(NEW), p_yes: true });
  await refused(`${name}: cannot remove an admin`, n, 'prototype_admin_remove', { p_user: id(ADMIN2) });
  await refused(`${name}: cannot delete other people`, n, 'prototype_leave', { p_user: id(S2) });
  await refused(`${name}: cannot read the letters`, n, 'prototype_letters_take', {});
  let e; try { await b.as(who(n), tx => tx.query(`insert into storage.objects (bucket_id, name) values ('lesson-media', '${id(n)}/x.png')`)); } catch (x) { e = x; }
  check(`${name}: cannot upload lesson files`, e?.code === '42501', String(e?.message));
}
for (const t of ['teachers', 'curators', 'curator_invites', 'group_curators', 'admin_requests', 'letters', 'notices']) {
  let e; try { await b.as(who(S1), tx => tx.query(`select * from pilot_private.${t}`)); } catch (x) { e = x; } check(`table ${t} is closed`, e?.code === '42501');
}
await refused('a visitor: no state', null, 'prototype_state', {});
await refused('curator: no comment in another group', CUR, 'prototype_comment', { p_class: 'grpB', p_exercise: 'ex1_8', p_student: id(S6), p_text: 'x' });
await refused('curator: no rating of another group', CUR, 'prototype_class_rating', { p_class: 'grpB' });
check('curator: no old answers of another group', text((await call(who(CUR), 'prototype_lesson_answers', { p_class: 'grpB', p_lesson: 'les1' })).answers) === '{}');
await refused('student: cannot comment', S1, 'prototype_comment', { p_class: 'grpA', p_exercise: 'ex1_8', p_student: id(S2), p_text: 'x' });
await refused('a mark is 1 to 5', CUR, 'prototype_comment', { p_class: 'grpA', p_exercise: 'ex1_8', p_student: id(S1), p_text: 'x', p_mark: 6 }, '22023');
// recordings
await b.as(who(S1), tx => tx.query(`insert into storage.objects (bucket_id, name) values ('answers', '${id(S1)}/v.webm')`));
const hears = n => b.as(who(n), tx => tx.query(`select 1 from storage.objects where name = '${id(S1)}/v.webm'`)).then(r => r.rows.length);
check('recordings: own curator and both admins hear, others do not', await hears(CUR) && await hears(ADMIN) && await hears(ADMIN2) && !await hears(CUR2) && !await hears(S2) && !await hears(NEW));

// --- the work of a curator, and who hears about it
const before = { s: await version(S1), s2: await version(S2), a: await version(ADMIN) };
const cm = await call(who(CUR), 'prototype_comment', { p_class: 'grpA', p_exercise: 'ex1_8', p_student: id(S1), p_text: 'Молодец', p_mark: 5 });
check('curator writes a review with a mark', cm.mark === 5 && cm.by === id(CUR) && cm.text === 'Молодец');
check('the student and the admin learn about it, a neighbour does not', await version(S1) !== before.s && await version(ADMIN) !== before.a && await version(S2) === before.s2);
check('a mark alone is enough', (await call(who(CUR), 'prototype_comment', { p_class: 'grpA', p_exercise: 'ex1_2', p_student: id(S1), p_text: '', p_mark: 4 })).mark === 4);
check('the curator sees the rating', (await call(who(CUR), 'prototype_class_rating', { p_class: 'grpA' })).length === 5);
const v = await version(CUR); await call(who(S2), 'prototype_submit', { p_class: 'grpA', p_lesson: 'les1', p_exercise: 'ex1_4', p_value: { o: {} } }).catch(() => call(who(S2), 'prototype_submit', { p_class: 'grpA', p_lesson: 'les1', p_exercise: 'ex1_8', p_value: { text: 'A new text of five words.' } }));
check('the curator learns about a new answer', await version(CUR) !== v);

// --- the curator cabinet: rework, attempts, study dates (20261221000100_curator_cabinet.sql)
{
  const answerOf = async (n, ex) => (await db.query(`select answer, comment from pilot_private.prototype_responses where student_id = '${id(n)}' and exercise_id = '${ex}'`)).rows[0];
  await refused('rework needs a text', CUR, 'prototype_comment', { p_class: 'grpA', p_exercise: 'ex1_8', p_student: id(S1), p_text: '', p_verdict: 'redo' }, '22023');
  await refused('a verdict is ok or redo', CUR, 'prototype_comment', { p_class: 'grpA', p_exercise: 'ex1_8', p_student: id(S1), p_text: 'x', p_verdict: 'maybe' }, '22023');
  await refused('another curator cannot return it', CUR2, 'prototype_comment', { p_class: 'grpA', p_exercise: 'ex1_8', p_student: id(S1), p_text: 'x', p_verdict: 'redo' });
  const first = await answerOf(S1, 'ex1_8');
  const back = await call(who(CUR), 'prototype_comment', { p_class: 'grpA', p_exercise: 'ex1_8', p_student: id(S1), p_text: 'Исправьте время глаголов', p_mark: 3, p_verdict: 'redo' });
  const returned = await answerOf(S1, 'ex1_8');
  check('«На доработку»: the answer is returned, the comment has the verdict', back.verdict === 'redo' && returned.answer.redo === true && returned.comment.verdict === 'redo');
  const hist = await call(who(CUR), 'prototype_attempts', { p_class: 'grpA', p_exercise: 'ex1_8', p_student: id(S1) });
  check('the first attempt is kept with its comment and mark', hist.length === 1 && hist[0].n === 1 && hist[0].comment.mark === 3 && text(hist[0].answer.v) === text(first.answer.v));
  check('the student sees their own attempts, a neighbour does not', (await call(who(S1), 'prototype_attempts', { p_class: 'grpA', p_exercise: 'ex1_8', p_student: id(S1) })).length === 1);
  await refused('a neighbour cannot read the attempts', S2, 'prototype_attempts', { p_class: 'grpA', p_exercise: 'ex1_8', p_student: id(S1) });
  const vc = await version(CUR);
  const again = await call(who(S1), 'prototype_submit', { p_class: 'grpA', p_lesson: 'les1', p_exercise: 'ex1_8', p_value: { ...first.answer.v, text: 'I went to school and I liked it.' } });
  const now2 = await answerOf(S1, 'ex1_8');
  check('the student sends it again: attempt 2, waits for a new review', again.n === 2 && again.review === true && !now2.answer.redo && now2.comment === null);
  check('the curator learns about the new attempt', await version(CUR) !== vc);
  const same = await call(who(S1), 'prototype_submit', { p_class: 'grpA', p_lesson: 'les1', p_exercise: 'ex1_8', p_value: { text: 'Third try is not allowed.' } });
  check('without a new return the answer cannot be changed', same.n === 2 && same.v.text === 'I went to school and I liked it.');
  const ok = await call(who(CUR), 'prototype_comment', { p_class: 'grpA', p_exercise: 'ex1_8', p_student: id(S1), p_text: 'Теперь верно', p_mark: 5, p_verdict: 'ok' });
  check('«Принять»: accepted with a mark', ok.verdict === 'ok' && ok.mark === 5);

  // study dates
  const day = n => { const d = new Date(Date.now() + 5 * 3600e3); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  await refused('a curator cannot set dates', CUR, 'prototype_term_save', { p_student: id(S1), p_term: { start: day(-10) } });
  await refused('a student cannot set dates', S1, 'prototype_term_save', { p_student: id(S1), p_term: { start: day(-10) } });
  await refused('dates need a start', ADMIN, 'prototype_term_save', { p_student: id(S1), p_term: { start: 'soon' } }, '22023');
  await refused('a freeze ends after it starts', ADMIN, 'prototype_term_save', { p_student: id(S1), p_term: { start: day(-10), freezes: [{ from: day(-2), to: day(-5) }] } }, '22023');
  await call(who(ADMIN), 'prototype_term_save', { p_student: id(S1), p_term: { start: day(-10), freezes: [{ from: day(-3), to: day(4) }] } });
  check('the admin sets dates; the second admin and the curator read them', (await call(who(ADMIN2), 'prototype_terms')).hasOwnProperty(id(S1)) && (await call(who(CUR), 'prototype_terms'))[id(S1)]?.start === day(-10));
  check('a student reads only their own dates', text(Object.keys(await call(who(S1), 'prototype_terms'))) === text([id(S1)]) && !Object.keys(await call(who(S2), 'prototype_terms')).length);
  check('a curator of another group does not see them', !(await call(who(CUR2), 'prototype_terms'))[id(S1)]);
  await call(who(ADMIN), 'prototype_term_save', { p_student: id(S2), p_term: { start: day(-200) } });
  await refused('after 4 + 1 months the student cannot send answers', S2, 'prototype_submit', { p_class: 'grpA', p_lesson: 'les1', p_exercise: 'ex1_2', p_value: { s: {} } });
  await call(who(ADMIN), 'prototype_term_save', { p_student: id(S2), p_term: { start: day(-200), freezes: [{ from: day(-100), to: day(-40) }] } });
  check('frozen days move the end: open again', (await db.query(`select pilot_private.term_open('${id(ADMIN)}', '${id(S2)}') as o`)).rows[0].o === true);
  await call(who(ADMIN), 'prototype_term_save', { p_student: id(S2), p_term: { start: day(-10), closed: true } });
  await refused('access closed by the admin', S2, 'prototype_submit', { p_class: 'grpA', p_lesson: 'les1', p_exercise: 'ex1_2', p_value: { s: {} } });
  await call(who(ADMIN), 'prototype_term_save', { p_student: id(S2), p_term: { start: day(-200), until: day(30) } });
  check('the admin extends access with an own date', (await db.query(`select pilot_private.term_open('${id(ADMIN)}', '${id(S2)}') as o`)).rows[0].o === true);
  await call(who(ADMIN), 'prototype_term_save', { p_student: id(S2), p_term: null });
}

// --- who may get in: requests and invite links (20261221000200_access.sql)
{
  let n = 60;
  const newcomer = async (meta) => { const me = { id: id(++n), email: `new${n}@test.local` };
    await db.query(`insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values ($1, $2, now(), $3::text::jsonb)`, [me.id, me.email, JSON.stringify({ display_name: 'Новичок ' + n, ...meta })]);
    return me; };
  const status = me => call(me, 'prototype_access_status');
  const plain = await newcomer({ requested_role: 'student' });
  check('no link: the account waits', await status(plain) === 'wait');
  check('…and sees no group and no lessons', !(await call(plain, 'prototype_state')).classes.length);
  const hacker = await newcomer({ requested_role: 'curator' });
  check('«Куратор» at sign-up no longer makes a curator: it waits too', await status(hacker) === 'wait' && !(await call(hacker, 'prototype_state')).curator);
  let box = await call(who(ADMIN), 'prototype_access_admin');
  check('the admin sees both requests', box.requests.some(x => x.id === plain.id) && box.requests.some(x => x.id === hacker.id));
  await refused('a curator cannot see requests', CUR, 'prototype_access_admin', {});
  await refused('a student cannot accept a request', S1, 'prototype_access_answer', { p_user: plain.id, p_as: 'student', p_class: 'grpA' });
  await refused('a waiting person cannot accept himself', plain, 'prototype_access_answer', { p_user: plain.id, p_as: 'student', p_class: 'grpA' });
  await call(who(ADMIN), 'prototype_access_answer', { p_user: plain.id, p_as: 'student', p_class: 'grpB' });
  const ps = await call(plain, 'prototype_state');
  check('accepted as a student: in the chosen group, no longer waiting', await status(plain) === 'ok' && ps.classes.length === 1 && ps.classes[0].id === 'grpB');
  await call(who(ADMIN), 'prototype_access_answer', { p_user: hacker.id, p_as: 'no' });
  check('rejected: the account is deleted', !(await db.query('select 1 from auth.users where id = $1', [hacker.id])).rows.length);
  // links
  await refused('a curator cannot make links', CUR, 'prototype_invite_make', { p_kind: 'group', p_class: 'grpA' });
  await refused('a link to a group of another workspace is refused', ADMIN, 'prototype_invite_make', { p_kind: 'group', p_class: 'nope' });
  const g = await call(who(ADMIN), 'prototype_invite_make', { p_kind: 'group', p_class: 'grpA' });
  const info = await call(null, 'prototype_invite_info', { p_token: g.token });
  check('anyone may read what a link leads to', info.state === 'ok' && info.kind === 'group' && info.group === 'A2 – поток 1');
  check('a wrong link says so', (await call(null, 'prototype_invite_info', { p_token: 'ff'.repeat(16) })).state === 'none');
  const viaGroup = await newcomer({ requested_role: 'student', invite: g.token });
  const vs = await call(viaGroup, 'prototype_state');
  check('group link: straight into the group, with its curator, no waiting', await status(viaGroup) === 'ok' && vs.classes[0]?.id === 'grpA' && vs.classes[0].curator?.name === 'Куратор Первый');
  check('…and the curator of the group sees the new student', (await state(CUR)).classes[0].students.includes(viaGroup.id));
  const cl = await call(who(ADMIN), 'prototype_invite_make', { p_kind: 'curator' });
  const viaCur = await newcomer({ requested_role: 'student', invite: cl.token });
  check('curator link: a curator at once', await status(viaCur) === 'ok' && (await call(viaCur, 'prototype_state')).curator);
  const al = await call(who(ADMIN), 'prototype_invite_make', { p_kind: 'admin' });
  const viaAdm = await newcomer({ requested_role: 'student', invite: al.token });
  check('admin link: only a request to the admins', await status(viaAdm) === 'ok' && (await call(viaAdm, 'prototype_state')).pending === 'wait' && !(await call(viaAdm, 'prototype_state')).teacher);
  const again = await call(who(ADMIN), 'prototype_invite_make', { p_kind: 'group', p_class: 'grpA' });
  check('a new link stops the old one', again.token !== g.token && (await call(null, 'prototype_invite_info', { p_token: g.token })).state === 'none');
  const late = await newcomer({ requested_role: 'student', invite: g.token });
  check('…and the old link only sends a request', await status(late) === 'wait');
  await call(who(ADMIN), 'prototype_invite_off', { p_kind: 'group', p_class: 'grpA' });
  check('a switched-off link leads nowhere', (await call(null, 'prototype_invite_info', { p_token: again.token })).state === 'none');
  await db.query(`update pilot_private.invite_links set expires_at = now() - interval '1 minute' where kind = 'curator'`);
  check('a link older than 7 days is out of date', (await call(null, 'prototype_invite_info', { p_token: cl.token })).state === 'old');
  // 14 days
  await db.query(`update pilot_private.access_requests set created_at = now() - interval '15 days' where user_id = $1`, [late.id]);
  box = await call(who(ADMIN), 'prototype_access_admin');
  check('a request older than 14 days is deleted with its account', !box.requests.some(x => x.id === late.id) && !(await db.query('select 1 from auth.users where id = $1', [late.id])).rows.length);
  check('the links list has only live links', box.links.every(l => l.kind !== 'curator') && box.links.some(l => l.kind === 'admin'));
  // adding a waiting person by email also ends the request
  const byMail = await newcomer({ requested_role: 'student' });
  await status(byMail);
  await call(who(ADMIN), 'prototype_enroll', { p_class: 'grpB', p_email: byMail.email, p_student: null, p_remove: false });
  check('added to a group by email: the request ends', await status(byMail) === 'ok');
  // leave the groups as they were for the checks below
  for (const [cid, m] of [['grpA', viaGroup], ['grpB', plain], ['grpB', byMail]]) await call(who(ADMIN), 'prototype_enroll', { p_class: cid, p_email: null, p_student: m.id, p_remove: true });
}

// --- a student signs in from at most two devices (20261221000050_two_devices.sql)
{
  const dev = (n, k) => ({ ...who(n), session: `00000000-0000-4000-9000-${String(n * 10 + k).padStart(12, '0')}` });
  // PGlite keeps now() only to the millisecond (live Postgres: microseconds); on a fast computer two sign-ins
  // got the same created_at and the "earliest device" was a coin toss. Wait 3 ms so every sign-in time differs.
  const check1 = async (n, k) => { await new Promise(r => setTimeout(r, 3)); return call(dev(n, k), 'prototype_device_check', { p_label: 'Chrome · Windows ' + k }); };
  check('first device: ok', await check1(S6, 1) === 'ok');
  check('second device: ok, the first still ok', await check1(S6, 2) === 'ok' && await check1(S6, 1) === 'ok');
  check('third device signs in', await check1(S6, 3) === 'ok');
  check('…and the first one is logged out', await check1(S6, 1) === 'kicked' && await check1(S6, 2) === 'ok');
  await refused('a logged-out device cannot send answers', dev(S6, 1), 'prototype_submit', { p_class: 'grpB', p_lesson: 'les1', p_exercise: 'ex1_2', p_value: { s: {} } });
  check('it stays logged out', await check1(S6, 1) === 'kicked');
  const list = await call(who(ADMIN), 'prototype_devices', { p_student: id(S6) });
  check('the admin sees two live devices, newest first', list.length === 2 && list[0].label.endsWith('3'));
  await refused('a curator cannot see the devices', CUR, 'prototype_devices', { p_student: id(S1) });
  await refused('a student cannot reset devices', S6, 'prototype_devices_reset', { p_student: id(S6) });
  await call(who(ADMIN), 'prototype_devices_reset', { p_student: id(S6) });
  check('reset: every device is logged out', await check1(S6, 2) === 'kicked' && await check1(S6, 3) === 'kicked');
  check('after a reset a new sign-in is free', await check1(S6, 4) === 'ok' && await check1(S6, 5) === 'ok');
  check('the logged-out first device signs in again (new sign-in), and the second leaves', await check1(S6, 6) === 'ok' && await check1(S6, 4) === 'kicked' && await check1(S6, 5) === 'ok');
  check('then the second signs in again, and the third leaves', await check1(S6, 7) === 'ok' && await check1(S6, 5) === 'kicked' && await check1(S6, 6) === 'ok' && await check1(S6, 7) === 'ok');
  check('curators and admins are not limited', [1, 2, 3, 4].every(Boolean) && await check1(CUR, 1) === 'ok' && await check1(CUR, 2) === 'ok' && await check1(CUR, 3) === 'ok' && await check1(CUR, 1) === 'ok' && await check1(ADMIN, 1) === 'ok' && await check1(ADMIN, 2) === 'ok' && await check1(ADMIN, 3) === 'ok' && await check1(ADMIN, 1) === 'ok');
}

// --- notices
const bell = async n => (await state(n)).notices;
await call(who(S1), 'prototype_notify', { p_class: 'grpA', p_users: [id(S2)], p_text: 'Алия Образцова сдала тест', p_link: '#/t/view/grpA/les2' });
check('a notice of a student goes to the curator only', (await bell(CUR)).some(x => x.text.includes('сдала')) && !(await bell(S2)).some(x => x.text.includes('сдала')) && !(await bell(ADMIN)).length);
await call(who(S6), 'prototype_notify', { p_class: 'grpB', p_users: [], p_text: 'Внимание, срочно', p_link: '' });
check('without a curator it goes to the admins, with the name of the sender', (await bell(ADMIN)).some(x => x.text.startsWith('Ерлан Шаблонов: ')));
await call(who(CUR), 'prototype_notify', { p_class: 'grpA', p_users: [id(S1), id(S6)], p_text: 'Открыт урок', p_link: '#/s/lesson/grpA/les2' });
check('a curator reaches only their students', (await bell(S1)).some(x => x.text === 'Открыт урок') && !(await bell(S6)).some(x => x.text === 'Открыт урок'));
await refused('a notice cannot lead outside', S1, 'prototype_notify', { p_class: 'grpA', p_users: [], p_text: 'x', p_link: 'https://bad.example' }, '22023');
await refused('no notices into another group', S1, 'prototype_notify', { p_class: 'grpB', p_users: [], p_text: 'x', p_link: '' });

// --- curators by email
check('a person without an account is invited', await call(who(ADMIN2), 'prototype_set_curator', { p_class: 'grpB', p_email: ' New.Curator@test.local ' }) === 'invited');
await db.query(`insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values ('${id(40)}', 'new.curator@test.local', now(), '{"display_name":"Новый","requested_role":"student"}')`);
const nc = await call({ id: id(40), email: 'new.curator@test.local' }, 'prototype_state');
check('after sign-up the group opens by itself', nc.curator && nc.classes[0]?.id === 'grpB');
await refused('an admin cannot be a curator', ADMIN, 'prototype_set_curator', { p_class: 'grpB', p_email: who(ADMIN2).email }, 'LL002');
await refused('a student of a group cannot be a curator', ADMIN, 'prototype_set_curator', { p_class: 'grpB', p_email: who(S1).email }, 'LL003');
check('a failed change keeps the old curator', (await state(ADMIN)).classes.find(x => x.id === 'grpB').curator?.email === 'new.curator@test.local');
await refused('a curator of a group cannot be enrolled', ADMIN, 'prototype_enroll', { p_class: 'grpB', p_email: who(CUR).email, p_student: null, p_remove: false }, 'P0002');
check('a curator may lead two groups', await call(who(ADMIN), 'prototype_set_curator', { p_class: 'grpB', p_email: who(CUR).email }) === 'added' && (await state(CUR)).classes.length === 2);
await call(who(ADMIN), 'prototype_set_curator', { p_class: 'grpB', p_email: null });
check('a removed curator loses the group', (await state(CUR)).classes.length === 1);
check('"Curator" chosen by mistake: can still become a student', await call(who(ADMIN), 'prototype_enroll', { p_class: 'grpB', p_email: who(CUR2).email, p_student: null, p_remove: false }) === true && !(await state(CUR2)).curator && (await state(CUR2)).classes.length === 1);

// --- the final test: any number of attempts, no right answers for the student
const FT = { p_class: 'grpA', p_lesson: 'les2', p_exercise: 'ex2_10' }, sit = (n, ...p) => call(who(n), 'prototype_final_submit', { ...FT, p_value: { s: p.map(x => [x]) } });
const clean = x => !/"c":|expected|"pool"/.test(text(x));
const t1 = await sit(S1, 1, 1, 1, 0, 1); check('a failed attempt: score and right / wrong marks, no right answers', t1.score === 1 && !t1.passed && text(t1.items) === '[false,false,false,true,false]' && clean(t1));
let tn; for (let i = 0; i < 59; i++) tn = await sit(S1, 0, 0, 1, 1, 1);
check('60 attempts in a row are allowed, the history keeps the last 50', tn.tries === 60 && tn.attempts.length === 50 && tn.best === 2);
await refused('a test is not sent as an ordinary exercise', 24, 'prototype_submit', { ...FT, p_value: { s: [[0]] } }, '22023');
await refused('the right answers of a final test are refused', S1, 'prototype_test_solution', FT, '22023');
const t2 = await sit(S1, 0, 0, 0, 0, 1); check('4 of 5 passes', t2.passed && t2.best === 4 && t2.tries === 61 && clean(t2));
await refused('a passed test is not taken again', S1, 'prototype_final_submit', { ...FT, p_value: { s: [[0]] } }, '23514');
check('nothing in the state of a student gives the answers away', clean((await state(S1)).lessons) && clean((await state(S1)).answers));
await refused('a student of another group cannot take it', S6, 'prototype_final_submit', { ...FT, p_value: { s: [[0]] } });
await refused('a curator cannot take it for a student', CUR, 'prototype_final_submit', { ...FT, p_value: { s: [[0]] } });
check('the curator sees the result', (await state(CUR)).answers[`${id(S1)}|grpA|ex2_10`].best === 4);
const g4 = siteTab(call, who(ADMIN)); await g4.start(); await g4.run("(() => { finalExOf(lessonOf('les2')).pass = 5; return Cloud.persist(); })()");
check('a higher pass mark: the student may take it again', (await sit(S1, 0, 0, 0, 0, 0)).best === 5);

// --- the list of curators
const list = async () => (await state(ADMIN)).curators;
check('the list has signed-up curators and invited ones; others do not get it', (await list()).some(x => x.email === who(CUR).email && x.id) && !(await state(CUR)).curators.length && !(await state(S1)).curators.length);
for (const [name, n] of [['curator', CUR], ['student', S1], ['waiting admin', NEW]]) { await refused(`${name}: cannot add a curator`, n, 'prototype_curator_add', { p_email: 'x@test.local' }); await refused(`${name}: cannot remove a curator`, n, 'prototype_curator_remove', { p_email: who(CUR).email }); }
check('add by email without a group', await call(who(ADMIN2), 'prototype_curator_add', { p_email: ' Later@test.local' }) === 'invited' && await call(who(ADMIN), 'prototype_curator_add', { p_email: 'later@test.local' }) === 'exists' && (await list()).some(x => x.email === 'later@test.local' && !x.id));
await db.query(`insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values ('${id(41)}', 'later@test.local', now(), '{"display_name":"Позже","requested_role":"student"}')`);
const later = () => call({ id: id(41), email: 'later@test.local' }, 'prototype_state');
check('after sign-up the invited person is a curator without groups', (await later()).curator && !(await later()).classes.length && (await list()).find(x => x.email === 'later@test.local').id === id(41));
await refused('an admin is not added as a curator', ADMIN, 'prototype_curator_add', { p_email: who(ADMIN2).email }, 'LL002');
await refused('a student is not added as a curator', ADMIN, 'prototype_curator_add', { p_email: who(S1).email }, 'LL003');
await call(who(ADMIN), 'prototype_set_curator', { p_class: 'grpB', p_email: 'later@test.local' });
await call(who(ADMIN), 'prototype_curator_remove', { p_email: 'later@test.local' });
check('a removed curator is out of the list and the groups', !(await later()).curator && !(await later()).classes.length && !(await list()).some(x => x.email === 'later@test.local') && !(await state(ADMIN)).classes.find(x => x.id === 'grpB').curator);
check('and may be added again', await call(who(ADMIN), 'prototype_curator_add', { p_email: 'later@test.local' }) === 'added' && (await later()).curator);

// --- reviews of lessons (stage 3)
const review = (n, cid, lid, stars, body = '') => call(who(n), 'prototype_review_save', { p_class: cid, p_lesson: lid, p_stars: stars, p_text: body });
await refused('a student cannot review a lesson they have not finished', S2, 'prototype_review_save', { p_class: 'grpA', p_lesson: 'les1', p_stars: 5, p_text: '' });
await refused('nobody reviews a lesson of another group', S6, 'prototype_review_save', { p_class: 'grpA', p_lesson: 'les1', p_stars: 5, p_text: '' });
await refused('a curator cannot write a review', CUR, 'prototype_review_save', { p_class: 'grpA', p_lesson: 'les1', p_stars: 5, p_text: '' });
for (const bad of [0, 6, null]) await refused(`stars ${bad} are refused`, S1, 'prototype_review_save', { p_class: 'grpA', p_lesson: 'les1', p_stars: bad, p_text: '' }, '22023');
await refused('a comment over 1000 characters is refused', S1, 'prototype_review_save', { p_class: 'grpA', p_lesson: 'les1', p_stars: 4, p_text: 'x'.repeat(1001) }, '22023');
const r1 = await review(S1, 'grpA', 'les1', 4, '  Понятно, но много заданий  ');
check('a student reviews a finished lesson', r1.stars === 4 && r1.text === 'Понятно, но много заданий');
const r2 = await review(S1, 'grpA', 'les1', 2, '');
check('and may change the review, still one', r2.stars === 2 && r2.text === '' && Object.keys(await call(who(S1), 'prototype_review_mine', { p_class: 'grpA' })).length === 1);
await db.query(`insert into pilot_private.prototype_completions (teacher_id, class_id, lesson_id, student_id) values ($1, 'grpA', 'les1', $2)`, [id(ADMIN), id(S2)]); /* the percent is not the subject here */ await review(S2, 'grpA', 'les1', 5, 'Супер');
check('a student sees only their own review', (await call(who(S2), 'prototype_review_mine', { p_class: 'grpA' })).les1.stars === 5 && (await call(who(S1), 'prototype_review_mine', { p_class: 'grpA' })).les1.stars === 2);
for (const [name, n] of [['a student', S1], ['a curator without the group', CUR2], ['a waiting admin', NEW]]) await refused(`${name}: cannot read the reviews of a group`, n, 'prototype_reviews', { p_class: 'grpA' });
for (const [name, n] of [['a student', S1], ['a curator', CUR]]) await refused(`${name}: cannot read the summary of all groups`, n, 'prototype_review_summary', {});
const ra = await call(who(ADMIN), 'prototype_reviews', { p_class: 'grpA' }), rc = await call(who(CUR), 'prototype_reviews', { p_class: 'grpA' });
check('the admin and the curator of the group see its reviews', ra.length === 2 && rc.length === 2 && ra.some(x => x.student === id(S1) && x.stars === 2) && ra.some(x => x.text === 'Супер'));
check('the second admin sees them too, the other group has none', (await call(who(ADMIN2), 'prototype_reviews', { p_class: 'grpA' })).length === 2 && !(await call(who(ADMIN), 'prototype_reviews', { p_class: 'grpB' })).length);
const sum = await call(who(ADMIN), 'prototype_review_summary', {});
check('the summary counts the stars of every group', sum.length === 1 && sum[0].class === 'grpA' && sum[0].lesson === 'les1' && sum[0].n === 2 && sum[0].sum === 7, text(sum));

// --- «Проверить с ИИ» sends the answer to the curator (2026-12-19)
{
  const S4 = 24, desk = id(ADMIN);
  await db.query(`update pilot_private.workspace_core set content = jsonb_set(content, '{classes}', (select jsonb_agg(case when x->>'id' = 'grpA' then jsonb_set(x, '{settings,ai}', '{"on":true,"voice":true,"level":"A2"}') else x end) from jsonb_array_elements(content->'classes') x)) where teacher_id = $1`, [desk]);
  await db.query(`insert into pilot_private.ai_teachers (teacher_id) values ($1)`, [desk]);
  await db.query(`insert into pilot_private.ai_settings (id) select true where not exists (select 1 from pilot_private.ai_settings)`);
  const essay = 'I get up at seven and I goes to work.', fixed = 'I get up at seven and I go to work.';
  const result = { mistakes: [], criteria: {}, total: 80, improved: fixed, useful: [], praise: 'ok' };
  const runCheck = async (txt, n = S4) => {
    const cid = crypto.randomUUID();
    await call(who(n), 'prototype_ai_begin', { p_id: cid, p_class: 'grpA', p_lesson: 'les3', p_exercise: 'ex3_8', p_text: txt, p_lang: 'ru' });
    await call('service', 'prototype_ai_take', { p_id: cid });
    await call('service', 'prototype_ai_finish', { p_id: cid, p_result: result, p_error: null, p_usage: null });
    return cid;
  };
  const answer = async () => (await call(who(CUR), 'prototype_lesson_answers', { p_class: 'grpA', p_lesson: 'les3' })).answers;
  const mine = async () => Object.entries((await state(S4)).answers).find(([k]) => k.includes('ex3_8'))?.[1];
  const v0 = await version(CUR);
  await runCheck(essay);
  let A = await mine();
  check('an AI check sends the essay: the task counts', A?.review === true && A?.ai === true && A?.v?.text === essay, text(A));
  check('the curator learns about it', await version(CUR) !== v0);
  check('the curator sees the essay', text(await answer()).includes('goes to work'));
  await runCheck(fixed);
  A = await mine();
  check('a second AI check replaces the same answer', A?.ai === true && A?.v?.text === fixed, text(A));
  // a failed check sends nothing new
  const f = crypto.randomUUID();
  await call(who(S4), 'prototype_ai_begin', { p_id: f, p_class: 'grpA', p_lesson: 'les3', p_exercise: 'ex3_8', p_text: fixed + ' And more.', p_lang: 'ru' });
  await call('service', 'prototype_ai_take', { p_id: f });
  await call('service', 'prototype_ai_finish', { p_id: f, p_result: null, p_error: 'busy', p_usage: null });
  check('a failed check changes nothing', (await mine())?.v?.text === fixed);
  // the plain button may still send after an AI check, and then the answer is final
  const sent = await call(who(S4), 'prototype_submit', { p_class: 'grpA', p_lesson: 'les3', p_exercise: 'ex3_8', p_value: { text: fixed + ' The end.' } });
  check('the plain button replaces an AI-sent answer', sent.review === true && !sent.ai && sent.v.text.endsWith('The end.'), text(sent));
  await refused('after the plain button no more AI checks', S4, 'prototype_ai_begin', { p_id: crypto.randomUUID(), p_class: 'grpA', p_lesson: 'les3', p_exercise: 'ex3_8', p_text: 'Another try at this text.', p_lang: 'ru' }, '23514');
  const again = await call(who(S4), 'prototype_submit', { p_class: 'grpA', p_lesson: 'les3', p_exercise: 'ex3_8', p_value: { text: 'changed' } });
  check('a plain answer stays final', again.v.text.endsWith('The end.'));
  // an answer sent with the plain button first is never replaced by an AI check result
  const S5 = 25;
  await call(who(S5), 'prototype_submit', { p_class: 'grpA', p_lesson: 'les3', p_exercise: 'ex3_8', p_value: { text: 'My plain answer is here.' } });
  await refused('plain answer first: no AI check', S5, 'prototype_ai_begin', { p_id: crypto.randomUUID(), p_class: 'grpA', p_lesson: 'les3', p_exercise: 'ex3_8', p_text: 'My plain answer is here now.', p_lang: 'ru' }, '23514');
  await refused('another student cannot finish a check', S5, 'prototype_ai_finish', { p_id: crypto.randomUUID(), p_result: result, p_error: null, p_usage: null });
}

// --- words one by one (20261220000100_student_words.sql)
{
  const S3 = 23, words = n => call(who(n), 'prototype_state').then(x => x.personal.words || []);
  const w = (id, term, added) => ({ id, term, tr: 'x', s: 0, due: '2027-01-01', added });
  // an older page sends the whole list inside the personal data
  await call(who(S3), 'prototype_save_personal', { p_content: { prefs: { per: 10 }, words: [w('w1', 'apple', 1), w('w2', 'bread', 2)] } });
  let list = await words(S3);
  check('an older page: its words become rows', list.length === 2 && list[0].id === 'w2', text(list));
  check('the personal data keeps no words', !(await db.query(`select content ? 'words' as has from pilot_private.prototype_preferences where user_id = $1`, [id(S3)])).rows[0].has);
  check('the rest of the personal data stays', (await state(S3)).personal.prefs?.per === 10);
  // the new page: only changed and deleted words
  await call(who(S3), 'prototype_words_save', { p_put: [{ ...w('w1', 'apple', 1), s: 2 }, w('w3', 'cloud', 3)], p_drop: ['w2'] });
  list = await words(S3);
  check('changed words saved, deleted gone, others untouched', list.map(x => x.id).join() === 'w3,w1' && list.find(x => x.id === 'w1').s === 2, text(list));
  await call(who(S3), 'prototype_save_personal', { p_content: { prefs: { per: 15 } } });
  check('saving settings does not touch the words', (await words(S3)).length === 2);
  check('another student does not see them', !(await words(S1)).some(x => x.id === 'w3'));
  await refused('a word without id is refused', S3, 'prototype_words_save', { p_put: [{ term: 'x' }], p_drop: [] }, '22023');
  await refused('a huge word is refused', S3, 'prototype_words_save', { p_put: [{ id: 'big', pic: 'x'.repeat(310000) }], p_drop: [] }, '22023');
  await refused('a visitor cannot save words', null, 'prototype_words_save', { p_put: [], p_drop: [] });
  let e; try { await b.as(who(S3), tx => tx.query(`select * from pilot_private.student_words`)); } catch (x) { e = x; } check('table student_words is closed', e?.code === '42501');
  // the words of a student for the curator and the admins (curator statistics)
  const seen = await call(who(CUR), 'prototype_student_words', { p_student: id(S3) });
  check('the curator of the group sees the student\'s words, without pictures', seen.length === 2 && seen.every(x => !('pic' in x)), text(seen));
  check('both admins see them too', (await call(who(ADMIN), 'prototype_student_words', { p_student: id(S3) })).length === 2 && (await call(who(ADMIN2), 'prototype_student_words', { p_student: id(S3) })).length === 2);
  await refused('a curator of no group cannot see them', CUR2, 'prototype_student_words', { p_student: id(S3) });
  await refused('the curator cannot see words of another group', CUR, 'prototype_student_words', { p_student: id(S6) });
  await refused('another student cannot see them', S1, 'prototype_student_words', { p_student: id(S3) });
  await refused('a visitor cannot see them', null, 'prototype_student_words', { p_student: id(S3) });
  // An admin of ANOTHER school (own desk) names a class of theirs like ours: still no words of our students
  // (security check 2026-12-21, fixed in 20261221000300_student_words_desk.sql).
  const OTHER = { id: '00000000-0000-4000-8000-000000000099', email: 'other-school@test.local' };
  await db.query(`insert into auth.users (id, email, email_confirmed_at) values ($1, $2, now())`, [OTHER.id, OTHER.email]);
  await db.query(`insert into pilot_private.teachers (user_id) values ($1)`, [OTHER.id]);
  await db.query(`insert into pilot_private.prototype_workspaces (teacher_id, revision, content) values ($1, 1, $2)`,
    [OTHER.id, JSON.stringify({ classes: [{ id: 'grpA', teacherId: OTHER.id, type: 'group', title: 'Copy', lessons: [], students: [] }], materials: [], lessons: {}, publicLessons: {}, keys: {} })]);
  await refused('an admin of another school cannot see our student\'s words by naming a class like ours', OTHER, 'prototype_student_words', { p_student: id(S3) });
  // the move of the migration, run again on words still inside the personal data
  await db.query(`update pilot_private.prototype_preferences set content = content || $2::jsonb where user_id = $1`, [id(S3), JSON.stringify({ words: [w('m1', 'moved', 9)] })]);
  const sql = (await import('node:fs')).readFileSync(new URL('../../supabase/migrations/20261220000100_student_words.sql', import.meta.url), 'utf8');
  await db.exec(sql.slice(sql.indexOf('-- The move:')));
  list = await words(S3);
  check('the move puts the words into rows', list.length === 1 && list[0].id === 'm1', text(list));
  check('after the move the personal data keeps no words', !(await db.query(`select content ? 'words' as has from pilot_private.prototype_preferences where user_id = $1`, [id(S3)])).rows[0].has);
}

// --- moving a student
const answers = async n => Object.keys((await state(n)).answers);
const mine = await answers(S1); await call(who(ADMIN), 'prototype_move_student', { p_from: 'grpA', p_to: 'grpB', p_student: id(S1) });
const moved = await state(S1);
check('a student moves with answers, marks and results', moved.classes.length === 1 && moved.classes[0].id === 'grpB' && text(Object.keys(moved.answers)) === text(mine.map(k => k.replace('grpA', 'grpB'))) && Object.values(moved.comments).some(x => x.mark === 5) && Object.keys(moved.lessonCompletions).length === 1);
check('the old curator does not see them any more', !text(await state(CUR)).includes(id(S1)) && !await hears(CUR));
check('the review moves with the student', (await call(who(S1), 'prototype_review_mine', { p_class: 'grpB' })).les1?.stars === 2 && !text(await call(who(CUR), 'prototype_reviews', { p_class: 'grpA' })).includes(id(S1)) && (await call(who(ADMIN), 'prototype_reviews', { p_class: 'grpB' })).length === 1);

// --- admins
await call(who(ADMIN2), 'prototype_admin_answer', { p_user: id(NEW), p_yes: true });
check('an accepted admin gets the same courses', (await state(NEW)).teacher && (await state(NEW)).desk === id(ADMIN) && (await state(NEW)).classes.length === 2);
await refused('the first admin cannot be removed', ADMIN2, 'prototype_admin_remove', { p_user: id(ADMIN) });
await call(who(ADMIN), 'prototype_admin_remove', { p_user: id(NEW) }); check('a removed admin has no rights', !(await state(NEW)).teacher);
// courses: the first one is built from the groups, both admins save it
const g = siteTab(call, who(ADMIN2)); await g.start();
const before2 = g.run('JSON.stringify(S.classes.map(c => [c.id, c.lessons.map(x => [x.id, lessonMode(x)])]))');
g.run('courses()');
check('the first course keeps what is open in every group', g.run('JSON.stringify(S.classes.map(c => [c.id, c.lessons.map(x => [x.id, lessonMode(x)])]))') === before2);
check('a different access is a setting of the group', g.run(`cls_('grpB').lessons.filter(x => x.own).length`) === 2 && g.run(`cls_('grpA').lessons.filter(x => x.own).length`) === 0);
await g.run(`(() => { const m = courses()[0]; m.title = 'A2'; m.lessons[5].mode = 'open'; courseApply(); return Cloud.persist(); })()`);
const st = await state(ADMIN), mode = (gid, l) => st.classes.find(x => x.id === gid).lessons.find(x => x.id === l).mode;
check('the second admin saves the course for all its groups', st.course[0].title === 'A2' && mode('grpA', 'les6') === 'open' && mode('grpB', 'les6') === 'open' && mode('grpB', 'les2') === 'auto');
check('names of curators are not written into the groups', !text((await db.query('select content from pilot_private.prototype_workspaces')).rows).includes('"curator"'));

// a second course: its own lesson and group
await g.run(`(() => { const id = 'lesNew'; S.lessons[id] = { ...structuredClone(S.lessons.les1), id, title: 'Only B1', materialId: 'mat2' };
  S.lessons[id].sections.forEach((s, i) => { s.id = 'nb' + i; s.ex.forEach((e, j) => e.id = 'nbx' + i + '_' + j); });
  S.materials.push({ id: 'mat2', ownerId: deskId(), title: 'B1', desc: '', color: '#111', lessons: [id] });
  courses().push({ id: 'kB1', title: 'B1', color: '#111', lessons: [{ id, mode: 'open', open: true }, { id: 'les1', mode: 'open', open: true }] });
  S.classes.push({ id: 'grpC', teacherId: deskId(), course: 'kB1', type: 'group', title: 'B1-1', color: '#111', students: [], lessons: [], settings: { hideAnswers: false } });
  courseApply(); return Cloud.persist(); })()`);
const two = await state(ADMIN), ids = gid => two.classes.find(x => x.id === gid).lessons.map(x => x.id).join();
check('two courses: every group has the lessons of its own course', two.course.length === 2 && ids('grpC') === 'lesNew,les1' && !ids('grpA').includes('lesNew') && ids('grpA').split(',').length === 8);
let cs = await state(CUR);
check('a curator does not get lessons and materials of another course', !cs.lessons.lesNew && Object.keys(cs.lessons).length === 8 && cs.materials.length === 1 && !text(cs).includes('Only B1'));
await call(who(ADMIN), 'prototype_set_curator', { p_class: 'grpC', p_email: who(CUR).email }); cs = await state(CUR);
check('with a group in that course they do', !!cs.lessons.lesNew && cs.materials.length === 2);
await call(who(ADMIN), 'prototype_set_curator', { p_class: 'grpA', p_email: null }); cs = await state(CUR);
check('and only those lessons', Object.keys(cs.lessons).sort().join() === 'les1,lesNew' && cs.materials.find(m => m.id === 'mat1').lessons.join() === 'les1');
await call(who(ADMIN), 'prototype_set_curator', { p_class: 'grpA', p_email: who(CUR).email });
await call(who(ADMIN), 'prototype_enroll', { p_class: 'grpC', p_email: who(S6).email, p_student: null, p_remove: false });
check('a student may be in groups of two courses', (await state(S6)).classes.length === 2 && !!(await state(S6)).lessons.lesNew);
g.run("S.classes = S.classes.filter(c => c.id !== 'grpC'); S.course = S.course.filter(x => x.id !== 'kB1'); courseApply()"); await g.run('Cloud.persist()');
check('a deleted course: its lessons stay in the materials', (await state(ADMIN)).course.length === 1 && !!(await state(ADMIN)).lessons.lesNew && (await state(ADMIN)).classes.length === 2);

// --- letters
const letters = await call('service', 'prototype_letters_take');
check('letters wait for the sender, once', letters.some(x => x.kind === 'admin-request' && x.email === 'levelline26@gmail.com') && letters.some(x => x.kind === 'curator') && !(await call('service', 'prototype_letters_take')).length);

// --- giving the first place to another admin, and back
await refused('only the first admin gives the place away', ADMIN2, 'prototype_admin_first', { p_user: id(ADMIN2) });
await refused('not to a curator', ADMIN, 'prototype_admin_first', { p_user: id(CUR) });
await refused('a student cannot take it', S1, 'prototype_admin_first', { p_user: id(S1) });
const f0 = await state(ADMIN); await call(who(ADMIN), 'prototype_admin_first', { p_user: id(ADMIN2) });
const f1 = await state(ADMIN), f2 = await state(ADMIN2), keys = x => text([Object.keys(x.answers).sort(), Object.keys(x.lessons).sort(), x.classes.map(c => [c.id, c.students.length, c.curator]), x.course]);
check('the first place moves with everything, the old one stays an admin', f1.teacher && f1.desk === id(ADMIN2) && f2.desk === id(ADMIN2) && keys(f0) === keys(f1) && keys(f1) === keys(f2) && f2.admins.find(x => x.first).id === id(ADMIN2));
check('the reviews move with the place', (await call(who(ADMIN2), 'prototype_reviews', { p_class: 'grpA' })).length === 1 && (await call(who(S1), 'prototype_review_mine', { p_class: 'grpB' })).les1?.stars === 2);
const g3 = siteTab(call, who(ADMIN)); await g3.start(); await g3.run(`(() => { courses()[0].title = 'A2+'; return Cloud.persist(); })()`);
check('the old first admin still works in the courses, the curator too', (await state(ADMIN2)).course[0].title === 'A2+' && (await state(CUR)).classes.length > 0);
await refused('a removed place cannot be used again', ADMIN, 'prototype_admin_first', { p_user: id(ADMIN2) });
await call(who(ADMIN2), 'prototype_admin_first', { p_user: id(ADMIN) }); check('and back', (await state(ADMIN2)).desk === id(ADMIN));

// --- leaving
const left = async n => (await db.query(`select (select count(*) from auth.users where id = $1) + (select count(*) from pilot_private.prototype_responses where student_id = $1) + (select count(*) from pilot_private.prototype_roster where student_id = $1) + (select count(*) from pilot_private.prototype_preferences where user_id = $1) + (select count(*) from pilot_private.notices where user_id = $1 or sender_id = $1) + (select count(*) from public.pilot_profiles where user_id = $1) + (select count(*) from pilot_private.lesson_reviews where student_id = $1) as n`, [id(n)])).rows[0].n;
const go = async n => { await call('service', 'prototype_leave', { p_user: id(n) }); await db.query('delete from auth.users where id = $1', [id(n)]); };
await go(S2); check('a deleted student leaves nothing behind, reviews too', +await left(S2) === 0 && !(await call(who(ADMIN), 'prototype_reviews', { p_class: 'grpA' })).length);
await go(CUR); const ga = (await state(ADMIN)).classes.find(x => x.id === 'grpA');
check('a deleted curator: students and answers stay', +await left(CUR) === 0 && !ga.curator && ga.students.length === 3);
const was = await state(ADMIN); await go(ADMIN); const now = await state(ADMIN2);
check('the first admin leaves: everything moves to the second', now.teacher && now.desk === id(ADMIN2) && Object.keys(now.lessons).length === 39 && now.classes.length === 2 && text(Object.keys(now.answers).sort()) === text(Object.keys(was.answers).sort()) && now.classes.every(x => x.teacherId === id(ADMIN2)));
const g2 = siteTab(call, who(ADMIN2)); await g2.start(); await g2.run(`(() => { courses()[0].title = 'B1'; return Cloud.persist(); })()`);
check('and the second one can save', (await state(ADMIN2)).course[0].title === 'B1');
check('students keep their lessons', Object.keys((await state(S6)).lessons).length > 0);
await refused('the last admin cannot leave', 'service', 'prototype_leave', { p_user: id(ADMIN2) }, 'LL004');
console.log(bad ? `\n${bad} FAILED` : '\nALL OK'); process.exit(bad ? 1 : 0);
