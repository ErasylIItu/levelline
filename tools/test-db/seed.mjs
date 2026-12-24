// Invented people, lessons, classes and answers for the test copy. Nobody here is real.
import fs from 'node:fs'; import vm from 'node:vm'; import crypto from 'node:crypto'; import { root } from './db.mjs'; import { addMaterials } from './materials.mjs';
export const PASSWORD = 'test-copy-2026';
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
export const TEACHER = id(1);
export const PEOPLE = [
  [1, 'admin@test.local', 'Айдана Тестова', 'teacher', 'главный админ'], [2, 'admin2@test.local', 'Марат Пробный', 'teacher', 'второй админ'], [3, 'newadmin@test.local', 'Руслан Заявкин', 'teacher', 'подал заявку в админы, ждёт ответа'],
  [11, 'curator1@test.local', 'Куратор Первый', 'curator', 'куратор группы «A2 – поток 1»'], [12, 'curator2@test.local', 'Куратор Второй', 'curator', 'куратор, ещё не в группе'],
  ...['Алия Образцова', 'Данияр Примеров', 'Жанна Учебная', 'Тимур Черновик', 'Сауле Макетова', 'Ерлан Шаблонов', 'Камила Пробная', 'Нурлан Условный'].map((n, i) => [21 + i, `student${i + 1}@test.local`, n, 'student', 'студент'])];

const any = () => new Proxy(function () {}, { get: (o, p) => p === Symbol.toPrimitive ? () => '' : p === 'then' ? undefined : p === 'length' ? 0 : p === Symbol.iterator ? [][Symbol.iterator] : any(), apply: () => any(), construct: () => any(), set: () => true });
// The site's own scripts, signed in as the teacher: lessons are saved exactly the way the real page saves them.
export function siteTab(call, who) {
  const client = { auth: { getSession: async () => ({ data: { session: { user: { user_metadata: {} } } } }), signOut: async () => ({}) }, storage: any(),
    rpc: async (name, args) => { try { return { data: await call(who, name, args || {}) }; } catch (e) { return { error: { code: e.code, message: e.message }, status: 400 }; } } };
  const keep = { getItem: () => null, setItem() {}, removeItem() {} };
  const g = { console, setTimeout: (f, ms) => { const t = setTimeout(f, Math.min(ms || 0, 3e8)); t.unref?.(); return t; }, clearTimeout, setInterval: () => 0, clearInterval() {}, structuredClone, URL, URLSearchParams, Blob, FormData, AbortController, DOMException, crypto, TextEncoder, fetch: async () => { throw new Error('no net'); },
    navigator: { onLine: true }, location: { pathname: '/', origin: 'http://x', hash: '', search: '', href: 'http://x/' }, document: any(), localStorage: keep, sessionStorage: keep, matchMedia: () => ({ matches: false, addEventListener() {} }), addEventListener() {},
    LEVEL_LINE_USE_SUPABASE: true, IntersectionObserver: any(), ResizeObserver: any(), MutationObserver: any(), Image: any(), Audio: any(), indexedDB: { open() { const r = {}; queueMicrotask(() => r.onerror?.()); return r; } }, requestAnimationFrame: () => 0, __client: client };
  g.window = g.globalThis = g; vm.createContext(g);
  for (const f of ['i18n', 'i18n-kk', 'i18n-en', 'core', 'rich', 'recordings', 'exercises', 'extras', 'words', 'vocab', 'wordcards', 'verbs', 'games2', 'teacher', 'reorder', 'student', 'roles']) vm.runInContext(fs.readFileSync(`${root}/prototype-r21/${f}.js`, 'utf8'), g, { filename: f });
  vm.runInContext(fs.readFileSync(`${root}/prototype-r21/cloud.js`, 'utf8') + `
    loadSupabase = async () => ({ createClient: () => __client }); toast = () => {}; showConflict = () => {};
    globalThis.start = async () => { Cloud = await openCloud(); await Cloud.refresh(); }; globalThis.run = code => eval(code);`, g, { filename: 'cloud' });
  return g;
}

const TOPICS = ['To be', 'Present Simple', 'Present Continuous', 'Past Simple', 'Future Simple', 'Have got', 'Modal verbs', 'Comparatives'];
function lesson(n, title) {
  const ex = (k, type, name, data, more = {}) => ({ id: `ex${n}_${k}`, type, title: name, hidden: false, data, ...more });
  const q = (text, ...o) => ({ q: text, opts: o.map((t, i) => ({ t, c: i === 0 })) });
  return { id: `les${n}`, title: `${n}. ${title}`, overview: { level: 'A2', minutes: 20, description: `A made-up lesson: ${title}.` }, sections: [
    { id: `s${n}a`, title: 'Grammar', skill: 'grammar', ex: [
      ex(1, 'note', 'Правило', { color: 'blue', text: `Короткое правило по теме ${title}.` }),
      ex(2, 'gap_input', 'Впишите слово', { text: 'I [am] a student. She [is] my friend. They [are] at home.' }),
      ex(3, 'gap_select', 'Выберите слово', { text: 'He [is*/are/am] happy. We [are*/is/am] ready.' }),
      ex(4, 'order_sentence', 'Соберите предложение', { items: ['I am from Kazakhstan', 'Nice to meet you'] })] },
    { id: `s${n}b`, title: 'Vocabulary', skill: 'vocabulary', ex: [
      ex(5, 'words', 'Слова урока', { items: [['friend', 'друг'], ['house', 'дом'], ['school', 'школа'], ['weather', 'погода']] }),
      ex(6, 'match', 'Найдите пары', { pairs: [['cat', 'кот'], ['dog', 'собака'], ['house', 'дом']] }),
      ex(7, 'truefalse', 'Верно или нет', { ns: false, items: [{ s: 'London is in England.', v: true }, { s: 'Cats can fly.', v: false }] })] },
    { id: `s${n}c`, title: 'Writing and speaking', skill: 'writing', ex: [
      ex(8, 'essay', 'Напишите о себе', { prompt: 'Напишите 5 предложений о своём дне.' }),
      ex(9, 'voice', 'Расскажите вслух', { prompt: 'Расскажите о себе за 30 секунд.', limit: 30 })] },
    ...(n % 2 ? [] : [{ id: `s${n}d`, title: 'Final test', skill: 'grammar', ex: [
      ex(10, 'test', 'Финальный тест', { qs: [q('She ___ a doctor.', 'is', 'are', 'am'), q('They ___ from Almaty.', 'are', 'is', 'am'), q('I ___ ready.', 'am', 'is', 'are'), q('We ___ at school.', 'are', 'is', 'am'), q('It ___ cold today.', 'is', 'are', 'am')] }, { final: true, pass: 4 })] }])] };
}

export async function seed({ db, call }) {
  const hash = crypto.createHash('sha256').update('test|' + PASSWORD).digest('hex');
  for (const [n, email, name, role] of PEOPLE) {
    // The first admin is accepted by hand, the second one through a request.
    await db.query(`insert into auth.users (id, email, encrypted_password, email_confirmed_at, raw_user_meta_data) values ($1, $2, $3, now(), $4::text::jsonb)`, [id(n), email, hash, JSON.stringify({ display_name: name, requested_role: role })]);
    if (n === 1) await db.query('insert into pilot_private.teachers (user_id) values ($1)', [id(1)]);
    // Curators come by an invite (link or email) since 20261221000200_access.sql; here they are made directly.
    if (role === 'curator') await db.query('insert into pilot_private.curators (user_id) values ($1) on conflict do nothing', [id(n)]);
    await call({ id: id(n), email }, 'pilot_setup_profile');
    if (n === 2) await call({ id: id(1), email: PEOPLE[0][1] }, 'prototype_admin_answer', { p_user: id(2), p_yes: true });
  }
  const person = n => ({ id: id(n), email: PEOPLE.find(p => p[0] === n)[1] });
  const g = siteTab(call, person(1)); await g.start();
  const lessons = TOPICS.map((t, i) => lesson(i + 1, t));
  const entry = (l, i, open) => ({ id: l.id, open: i < open, mode: i < open ? 'open' : 'auto', passed: null });
  g.__more = S => addMaterials(S, TEACHER);
  g.__data = { lessons, classes: [['grpA', 'A2 – поток 1', 3], ['grpB', 'A2 – поток 2', 1]].map(([cid, title, open]) => ({ id: cid, teacherId: TEACHER, type: 'group', color: cid === 'grpA' ? '#6925B5' : '#2F6FD6', settings: { hideAnswers: false }, title, students: [], lessons: lessons.map((l, i) => entry(l, i, open)) })) };
  await g.run(`for (const l of __data.lessons) S.lessons[l.id] = { ...structuredClone(l), materialId: 'mat1' }; S.materials.push({ id: 'mat1', ownerId: me().id, title: 'Английский A2', desc: 'Выдуманные уроки', color: '#6925B5', lessons: __data.lessons.map(l => l.id) }); __more(S); S.classes = structuredClone(__data.classes); Cloud.persist()`);
  for (let i = 0; i < 8; i++) await call(person(1), 'prototype_enroll', { p_class: i < 5 ? 'grpA' : 'grpB', p_email: PEOPLE[5 + i][1], p_student: null, p_remove: false });
  await call(person(1), 'prototype_set_curator', { p_class: 'grpA', p_email: 'curator1@test.local' });
  // A few answers, sent the way students send them.
  const send = (n, cid, l, e, v) => call(person(n), 'prototype_submit', { p_class: cid, p_lesson: `les${l}`, p_exercise: `ex${l}_${e}`, p_value: v });
  for (const [n, cid] of [[21, 'grpA'], [22, 'grpA'], [26, 'grpB']]) {
    await send(n, cid, 1, 2, { g: ['am', 'is', n === 22 ? 'is' : 'are'] });
    await send(n, cid, 1, 8, { text: 'I get up at seven. I go to work. I have lunch at one. I read books. I go to bed early.' });
  }
  // The final test of lesson 2: one student failed twice, one passed.
  for (const [n, picks] of [[22, [0, 1, 1, 0, 1]], [22, [0, 0, 1, 0, 1]], [23, [0, 0, 0, 0, 1]]]) await call(person(n), 'prototype_final_submit', { p_class: 'grpA', p_lesson: 'les2', p_exercise: 'ex2_10', p_value: { s: picks.map(x => [x]) } });
  // Finished before there was a percent (20261225000100_lesson_percent.sql): today the server would refuse it.
  await db.query(`insert into pilot_private.prototype_completions (teacher_id, class_id, lesson_id, student_id) values ($1, 'grpA', 'les1', $2)`, [id(1), id(21)]);
  await call(person(1), 'prototype_comment', { p_class: 'grpA', p_exercise: 'ex1_8', p_student: id(21), p_text: 'Хорошо! Добавьте время в каждое предложение.' });
  return PEOPLE.map(([, email, name, , role]) => ({ email, name, role }));
}
