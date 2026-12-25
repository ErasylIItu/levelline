'use strict';

const LL_CLOUD = globalThis.LEVEL_LINE_USE_SUPABASE === true;
const PERSONAL_KEYS = ['words', 'activity', 'gameStats', 'favGames', 'notifications', 'prefs', 'plays'];
let Cloud;

function cloudExercise(original) {
  const ex = structuredClone(original);
  delete ex.note;
  const data = ex.data;
  const rules = [];
  const equal = (field, expected, mode = 'equal') => rules.push({ field, mode, expected });
  const mixed = list => shuffle(list, ex.id).map(i => list[i]);
  if (ex.type === 'gap_input' || ex.type === 'gap_select' || ex.type === 'gap_drag') {
    const type = ex.type;
    const bank = type === 'gap_drag' ? T.gap_drag.bank(original) : [];
    if (type === 'gap_drag') data.bank = bank;
    data.text = data.text.replace(/\[([^\]]*)\]/g, (_, raw) => {
      if (type === 'gap_drag') {
        const expected = norm(raw.split('/')[0]);
        equal('p', bank.map((word, i) => norm(word) === expected ? i : -1).filter(i => i >= 0), 'member');
        return '[]';
      }
      if (type === 'gap_select') {
        equal('g', [norm(selCorrect(raw))], 'text');
        rules.at(-1).show = selCorrect(raw);
        if (gapTries(raw) === 2) rules.at(-1).tries = 2;
        return '[' + mixed(selOpts(raw).map(option => option.t)).join('/') + ']';
      }
      equal('g', raw.split('/').map(norm), raw.trim() ? 'text' : 'any');
      rules.at(-1).show = raw.split('/')[0].trim();
      return '[]';
    });
  } else if (ex.type === 'test' || ex.type === 'test_timed' || ex.type === 'video_quiz') {
    for (const question of data.qs) {
      const correct = question.opts.flatMap((option, i) => option.c ? [i] : []);
      equal('s', correct, 'set');
      question.multi = correct.length > 1;
      question.opts = question.opts.map(({ t }) => ({ t }));
    }
  } else if (ex.type === 'diagram') {
    data.points = (data.points || []).map(({ x, y, a }) => { equal('g', String(a || '').split('/').map(norm), String(a || '').trim() ? 'text' : 'any'); return { x, y }; });
  } else if (ex.type === 'truefalse') {
    data.items = data.items.map(({ s, v }) => { equal('s', v); return { s }; });
  } else if (ex.type === 'pic_drag') {
    const bank = data.bank = wordBank(original);
    data.items = data.items.map(({ img, w }) => { equal('p', bank.map((word, i) => norm(word) === norm(w) ? i : -1).filter(i => i >= 0), 'member'); return { img }; });
  } else if (ex.type === 'pic_input' || ex.type === 'pic_select') {
    const pick = ex.type === 'pic_select';
    // Pages opened before r89 know only the common list, so it is always there and holds everything.
    if (pick) { const words = uniqWords([...picWords(original), ...original.data.items.flatMap(x => x.o || [])]); data.opts = shuffle(words, ex.id, false).map(i => words[i]); }
    data.items = data.items.map(({ img }, i) => {
      const key = T[ex.type].answers(original, i);
      equal('g', key.list.map(norm), 'text');
      rules.at(-1).show = key.show;
      if (key.tries === 2) rules.at(-1).tries = 2;
      const own = pick && original.data.items[i].o?.length ? picOpts(original, i) : null;
      return own ? { img, opts: shuffle(own, ex.id + i, false).map(n => own[n]) } : { img };
    });
  } else if (ex.type === 'match') {
    const right = shuffle(data.pairs, ex.id);
    data.pairs = data.pairs.map(([left], i, pairs) => {
      // The same translation written twice: either card is right.
      const fits = matchFits(pairs, i).map(r => right.indexOf(r));
      if (fits.length > 1) equal('m', fits, 'member'); else equal('m', fits[0]);
      return [left, pairs[right[i]][1]];
    });
  } else if (ex.type === 'order_text') {
    const order = shuffle(data.lines, ex.id);
    data.lines = order.map(i => data.lines[i]);
    order.forEach((_, i) => equal('o', order.indexOf(i)));
  } else if (ex.type === 'order_sentence' || ex.type === 'unscramble') {
    const letters = ex.type === 'unscramble';
    data.items = data.items.map(item => {
      const raw = letters ? item.w : item;
      const pieces = letters ? richLetters(raw) : richWords(raw);
      const pool = mixed(pieces);
      equal('b', [norm(richPlain(raw))], 'sequence');
      rules.at(-1).pool = pool.map(richPlain);
      rules.at(-1).separator = letters ? '' : ' ';
      return letters ? { ...item, w: pool.join('') } : pool.join(' ');
    });
  } else if (ex.type === 'columns') {
    const pool = mixed(T.columns.all(original));
    pool.forEach(word => equal('a', word.ci));
    data.cols = data.cols.map(({ name }) => ({ name, words: [] }));
    data.bank = pool.map(({ w }) => ({ w }));
  }
  const reviewField = { essay: 'text', voice: 'audio', photo: 'img' }[ex.type];
  const key = T[ex.type]?.auto ? { kind: 'auto', rules } : reviewField ? { kind: 'review', field: reviewField }
    : T[ex.type]?.game ? { kind: 'game' } : null;
  // The final test of the lesson: the server allows retakes and gates the next lesson on its score.
  if (key && isFinalTest(original)) Object.assign(key, { final: true, pass: finalPass(original) });
  return { ex, key };
}

/* Raise this number whenever cloudExercise or cloudLesson starts to make something else out of the same lesson.
   Only changed lessons are sent to the server, so without a new number the others would keep their old answer keys. */
const CLOUD_FORMAT = 1;

/* What students get from a lesson: the answer keys stay on the server, the public version has no answers. */
function cloudLesson(id, lesson) {
  const keys = {};
  const open = { id, title: lesson.title, overview: lesson.overview, ...(lesson.level ? { level: lesson.level } : {}), sections: lesson.sections.map(section => ({
    id: section.id, title: section.title, skill: section.skill, ex: section.ex.filter(ex => !ex.hidden).map(original => {
      const { ex, key } = cloudExercise(original);
      if (key) keys[ex.id] = key;
      return ex;
    }),
  })) };
  return { keys, open };
}

/* The teacher's work as text, lesson by lesson: comparing two of these shows what has to be sent. */
const CLOUD_LISTS = ['classes', 'materials', 'events', 'course'];
// A short name of this device for the admin: browser and system, nothing personal.
function deviceLabel() {
  const ua = navigator.userAgent;
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /YaBrowser/.test(ua) ? 'Яндекс' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Браузер';
  const os = /iPhone|iPad/.test(ua) ? 'iPhone / iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : '';
  return os ? `${browser} · ${os}` : browser;
}
function cloudSnapshot(state) {
  const text = { classes: state.classes.map(({ students, curator, ...group }) => group), materials: state.materials, events: state.events, course: state.course };
  return { lessons: Object.fromEntries(Object.entries(state.lessons).map(([id, lesson]) => [id, JSON.stringify(lesson)])),
    ...Object.fromEntries(CLOUD_LISTS.map(name => [name, JSON.stringify(text[name] ?? [])])) };
}
const sameText = (a, b) => a === b || (a != null && b != null && sameData(JSON.parse(a)) === sameData(JSON.parse(b)));
function cloudChanges(from, to) {
  return { lessons: Object.keys(to.lessons).filter(id => !sameText(from.lessons[id], to.lessons[id])),
    removed: Object.keys(from.lessons).filter(id => !(id in to.lessons)),
    lists: CLOUD_LISTS.filter(name => !sameText(from[name], to[name])) };
}
const noChanges = diff => !diff.lessons.length && !diff.removed.length && !diff.lists.length;
function cloudPatch(snapshot, ids) {
  const patch = { lessons: {}, keys: {}, publicLessons: {} };
  for (const id of ids) {
    const lesson = patch.lessons[id] = JSON.parse(snapshot.lessons[id]);
    const { keys, open } = cloudLesson(id, lesson);
    patch.keys[id] = keys;
    patch.publicLessons[id] = open;
  }
  return patch;
}

function cloudBlank() {
  return { users: [], classes: [], materials: [], lessons: {}, scores: {}, answers: {}, comments: {}, events: [], course: [], notices: [], requests: [], admins: [], curators: [],
    lessonCompletions: {}, ...Object.fromEntries(PERSONAL_KEYS.map(key => [key, {}])) };
}

function cloudError(error) {
  const code = error?.code || error?.error_code || '';
  const text = String(error?.message || error || '');
  const known = ({
    invalid_credentials: 'Проверьте почту и пароль.',
    email_not_confirmed: 'Сначала подтвердите почту: введите код из письма.',
    signup_disabled: 'Регистрация пока закрыта. Попробуйте позже.',
    email_address_not_authorized: 'Письма на этот адрес пока недоступны.',
    email_address_invalid: 'Проверьте адрес почты.',
    validation_failed: 'Проверьте, правильно ли заполнены поля.',
    otp_expired: 'Код неверный, просрочен или уже использован. Запросите новый код.',
    over_email_send_rate_limit: 'Письмо уже отправлено. Новое можно запросить через минуту.',
    over_request_rate_limit: 'Слишком много попыток подряд. Подождите пару минут и попробуйте снова.',
    over_sms_send_rate_limit: 'Слишком много попыток подряд. Подождите пару минут.',
    same_password: 'Это ваш текущий пароль. Придумайте другой или просто войдите с ним.',
    weak_password: 'Пароль слишком простой. Используйте минимум 8 символов, буквы и цифры.',
    user_already_exists: 'Аккаунт с этой почтой уже есть. Войдите или восстановите пароль.',
    email_exists: 'Аккаунт с этой почтой уже есть. Войдите или восстановите пароль.',
    user_not_found: 'Аккаунт не найден. Проверьте почту или зарегистрируйтесь.',
    user_banned: 'Этот аккаунт заблокирован.',
    session_not_found: 'Сессия закончилась. Войдите снова.',
    session_expired: 'Сессия закончилась. Войдите снова.',
    refresh_token_not_found: 'Сессия закончилась. Войдите снова.',
    refresh_token_already_used: 'Сессия закончилась. Войдите снова.',
    reauthentication_needed: 'Для смены пароля войдите заново.',
    reauthentication_not_valid: 'Код подтверждения неверный. Попробуйте ещё раз.',
    bad_jwt: 'Сессия закончилась. Войдите снова.',
    flow_state_expired: 'Ссылка устарела. Запросите новую.',
    flow_state_not_found: 'Ссылка устарела. Запросите новую.',
    otp_disabled: 'Вход по коду отключён.',
    request_timeout: 'Сервер отвечает слишком долго. Попробуйте ещё раз.',
    conflict: 'Данные изменились. Обновите страницу.',
    unexpected_failure: 'Не удалось отправить письмо. Попробуйте через минуту.',
    LL002: 'Эта почта принадлежит админу.',
    LL003: 'Эта почта принадлежит студенту. Сначала уберите его из группы.',
    LL004: 'Вы единственный админ. Сначала примите другого админа на странице «Команда», чтобы уроки не пропали.',
    wrong_password: 'Неверный пароль.',
    not_ready: 'Эта функция пока не подключена. Попробуйте позже.',
    P0002: 'Студент должен сначала зарегистрироваться и подтвердить почту.',
    '42501': 'Нет доступа к этому действию. Попробуйте выйти и войти снова.',
    '40001': 'Эти данные уже изменили на другом устройстве или в другой вкладке. Нажмите «Обновить», чтобы загрузить свежую версию.',
    '23514': 'Проверьте состояние урока и пропущенные задания.',
    '22023': 'Проверьте формат или размер данных.',
    '22001': 'Слишком длинный текст. Сократите его.',
    '54000': 'Слишком много данных за раз. Уменьшите файл или урок.',
    PGRST301: 'Сессия закончилась. Войдите снова.',
    PGRST303: 'Сессия закончилась. Войдите снова.',
  })[code];
  if (/row-level security/i.test(text)) return 'Файл не принят: достигнут лимит загрузок или нет доступа к группе. Напишите куратору.';
  if (/Too many words/i.test(text)) return 'Словарь заполнен. Удалите лишние слова.';
  if (/Lesson already completed/i.test(text)) return 'Урок уже завершён.';
  if (/percent is too low/i.test(text)) return 'Пока не набран нужный процент. Исправьте ошибки или сделайте пропущенные задания.';
  if (/No attempts left/i.test(text)) return 'Попытки закончились — обратитесь к преподавателю.';
  if (/Final test already passed/i.test(text)) return 'Итоговый тест уже сдан.';
  if (/Use the final test submission/i.test(text)) return 'Обновите страницу: этот тест стал итоговым.';
  if (known) return known;
  if (/same.*password|different from the old/i.test(text)) return 'Это ваш текущий пароль. Придумайте другой или просто войдите с ним.';
  if (/password should be at least|weak/i.test(text)) return 'Пароль слишком короткий: нужно минимум 8 символов.';
  if (/rate limit|too many/i.test(text) || error?.status === 429) return 'Слишком много попыток подряд. Подождите минуту и попробуйте снова.';
  if (/sending.*email|smtp/i.test(text)) return 'Не удалось отправить письмо. Попробуйте через минуту.';
  if (/jwt|refresh token|session/i.test(text) || error?.status === 401) return 'Сессия закончилась. Войдите снова.';
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'Нет интернета. Проверьте подключение и попробуйте снова.';
  if (/fetch|network|load failed|timeout|aborted/i.test(text) || error?.name === 'AuthRetryableFetchError') return 'Не удалось связаться с сервером. Проверьте интернет и попробуйте ещё раз.';
  if (serverBusy(error) || error?.status >= 500) return 'Сервер временно недоступен. Попробуйте через минуту.';
  console.warn('Level Line error', error);
  return 'Что-то пошло не так. Попробуйте ещё раз.' + (code ? ` (${code})` : '');
}

/* The server refused before doing anything (too busy, the query was cancelled): any request may be sent again. */
const BUSY_CODES = new Set(['PGRST000', 'PGRST001', 'PGRST002', 'PGRST003', '57014', '55P03', '40P01', '53300', '53400', '57P03']);
const serverBusy = error => BUSY_CODES.has(error?.code) || error?.status === 503;
/* No answer came: the server may or may not have done the work. Only requests that are safe to repeat go again. */
const answerLost = error => !serverBusy(error) && (error?.code === 'request_timeout' || error?.name === 'AuthRetryableFetchError'
  || [502, 504, 520, 521, 522, 523, 524].includes(error?.status) || [502, 504].includes(Number(error?.statusCode))
  || /failed to fetch|fetch failed|networkerror|network request|load failed|timeout|aborted/i.test(error?.message || ''));
const pause = ms => new Promise(done => setTimeout(done, ms));
async function withRetry(run, { repeatable = false, times = 2, within = 20000 } = {}) {
  const began = Date.now();
  for (let attempt = 0; ; attempt++) {
    try { return await run(attempt); }
    catch (error) {
      const again = serverBusy(error) || (repeatable && answerLost(error));
      if (!again || attempt >= times || Date.now() - began > within || navigator.onLine === false) throw error;
      await pause(800 * 2 ** attempt + Math.random() * 1200);
    }
  }
}
/* A request that hangs forever would block the button that sent it. Files get time according to their size. */
function timedFetch(input, init = {}) {
  let size = 0;
  if (init.body instanceof FormData) for (const part of init.body.values()) size += part?.size || 0;
  else size = init.body?.size || 0;
  const stop = new AbortController();
  setTimeout(() => stop.abort(new DOMException('request timeout', 'TimeoutError')), 25000 + size / 15);
  init.signal?.addEventListener('abort', () => stop.abort(init.signal.reason), { once: true });
  return fetch(input, { ...init, signal: stop.signal });
}
/* The same data whatever the order of the keys (the database keeps its own order). */
const sameData = value => JSON.stringify(value, (_, x) => x && typeof x === 'object' && !Array.isArray(x)
  ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a < b ? -1 : 1)) : x);

/* The Supabase library lies with our own files: dist/umd/supabase.js of the npm package @supabase/supabase-js 2.102.0 (MIT),
   not changed by us. A new version: tools/vendor/supabase-js.sh <version> (it also says what to change here). */
const SUPABASE_FILE = 'prototype-r21/supabase-js-2.102.0.js';
const withTimeout = (promise, ms, code = 'request_timeout') => Promise.race([promise,
  new Promise((_, reject) => setTimeout(() => reject({ code, message: 'timeout' }), ms))]);
async function loadSupabase() {
  let last;
  for (let attempt = 0; attempt < 2 && !window.supabase; attempt++) {
    const tag = document.createElement('script');
    try {
      await withTimeout(new Promise((ok, no) => { tag.src = SUPABASE_FILE + (attempt ? '?again' : ''); tag.onload = ok; tag.onerror = no; document.head.append(tag); }), 20000);
    } catch (error) { last = error; tag.remove(); console.warn('Supabase library did not load', error); }
  }
  if (!window.supabase) throw last?.code ? last : { code: 'request_timeout' };
  return window.supabase;
}

async function openCloud() {
  const { createClient } = await loadSupabase();
  const client = createClient('https://izquloyftswhpxkkdvoa.supabase.co', 'sb_publishable_iVCJtrzRSt8ggVwy4_zpdg_gC3b6v0D',
    { global: { fetch: timedFetch } });
  const value = ({ data, error }) => { if (error) throw error; return data; };
  // The server does not report this session's own changes back to it (the page already shows them).
  // Other tabs in this browser share the session, so tell them directly after every change.
  const READS = new Set(['prototype_version', 'prototype_state', 'prototype_state_lean', 'prototype_answers_light', 'prototype_answers_part', 'prototype_answers_ready', 'prototype_student_words', 'prototype_terms', 'prototype_access_status', 'prototype_access_admin', 'prototype_invite_info', 'prototype_attempts', 'prototype_voice_admin', 'prototype_word_cards', 'prototype_word_admin', 'prototype_devices', 'prototype_lesson_answers', 'prototype_answers_light', 'prototype_answers_part', 'prototype_class_rating', 'prototype_test_solution',
    'prototype_ai_look', 'prototype_ai_checks', 'prototype_ai_allowed']);
  // Sending these twice gives the same result as sending them once. The checks of single gaps and words are not here:
  // a repeated wrong answer would cost the student one more try.
  const REPEATABLE = new Set([...READS, 'prototype_submit', 'prototype_finish', 'prototype_save_personal', 'prototype_words_save', 'prototype_name', 'prototype_comment', 'prototype_set_curator']);
  // Answers of cold lessons the teacher has opened ("cid|lid" -> { answers, comments }), kept across refreshes.
  const coldLoaded = new Map(), coldLoading = new Map();
  function mergeCold(state, key, data) {
    for (const [k, v] of Object.entries(data.answers || {})) if (!(k in state.answers)) state.answers[k] = v;
    for (const [k, v] of Object.entries(data.comments || {})) if (!(k in state.comments)) state.comments[k] = v;
    state.coldLessons = (state.coldLessons || []).filter(x => x !== key);
  }
  /* Light answers (20261222000500_answers_light.sql): an admin or a curator gets the outcome of every answer without its text,
     the first time all of them, later only the changed ones. LA keeps them between refreshes; S.answers is the same object.
     The full answers of a lesson are loaded when the lesson is opened (loadLesson) and then stay in coldLoaded. */
  let light = false, loadMs = 0, LA = null, lightCount = 0;
  const openLite = a => { if (typeof a.i === 'string') { a.items = [...a.i].map(x => x === '1'); delete a.i; } a.lite = true; return a; };
  async function readLight(state) {
    light = !!state.light; delete state.light;
    if (!light) { LA = null; const flat = {}; eachIn(state.scores, (k, v) => { flat[k] = v; }); state.scores = flat; return; }
    if (LA?.rest) await LA.rest;   // the first loading by groups is still going on
    if (LA?.left.length || LA?.actor !== state.actor || LA.desk !== state.desk || Date.now() - LA.fullAt > lightFullEvery || !await freshLight(state)) await wholeLight(state);
    Object.assign(state, { answers: LA.answers, comments: LA.comments, lessonCompletions: LA.done, scores: LA.scores, coldLessons: [...LA.cold], lessonSummary: LA.summary });
  }
  async function wholeLight(state) {
    const next = { actor: state.actor, desk: state.desk, answers: {}, comments: {}, done: {}, scores: {}, cold: [], summary: {}, at: Infinity, count: 0, doneCount: 0, fullAt: Date.now(), rev: ++lightCount,
      left: [], lessons: state.lessons, size: new Map(state.classes.map(c => [c.id, c.students.length])) };
    if (partsOk && [...next.size.values()].reduce((a, b) => a + b, 0) > PARTS_FROM) {
      const first = !LA || LA.left.length > 0 || LA.actor !== next.actor || LA.desk !== next.desk;
      const [, , page, cid] = location.hash.split('?')[0].split('/');   // #/t/class/<group>, #/t/view/<group>/<lesson>
      next.left = [...next.size.keys()];
      if (['class', 'view'].includes(page)) wantGroup(cid, next);
      try {
        // The page already shows something: the new copy takes its place when it is complete.
        // The first time: only the group on the screen is waited for, the others follow (loadRest).
        if (!first) while (next.left.length) await onePart(next);
        else if (next.want) await onePart(next);
        LA = next;
        return;
      } catch (error) {
        if (error?.code !== 'PGRST202' && error?.status !== 404) throw error;
        partsOk = false; next.left = [];   // an older database: everything at once
      }
    }
    addPart(next, await rpc('prototype_answers_light', {}));
    LA = next;
  }
  /* A big workspace is loaded group by group (20261223000100_answers_part.sql): one request for everything took 4-7 s with
     1000 students, and the database stops a request after 8 s. la.left = the groups that are not here yet; pages that need them
     wait (partsLoading in main.js), so nobody sees a number counted from a part of the answers. */
  const PARTS_FROM = 150, PART_SIZE = 120;   // students
  let partsOk = true, partNews = null;
  function eachIn(tree, fn) { for (const cid in tree) for (const sid in tree[cid]) for (const id in tree[cid][sid]) fn(`${sid}|${cid}|${id}`, tree[cid][sid][id]); }
  function addPart(la, d) {
    const each = eachIn;
    each(d.scores, (k, v) => { la.scores[k] = v; });   // points of the lessons (20261225000100_lesson_percent.sql)
    each(d.lite, (k, a) => { la.answers[k] = openLite(a); });
    each(d.done, (k, at) => { la.done[k] = { at }; });
    Object.assign(la.comments, d.comments); Object.assign(la.summary, d.lessonSummary); la.cold.push(...d.coldLessons);
    la.count += d.count; la.doneCount += d.doneCount;
    la.at = Math.min(la.at, d.at);   // changes are asked for since the earliest part
  }
  function wantGroup(cid, la = LA) {
    if (la?.left.includes(cid)) { la.left = [cid, ...la.left.filter(x => x !== cid)]; la.want = cid; }
  }
  async function onePart(la) {
    const ids = [];
    let size = 0;
    for (const id of la.left) {
      if (ids.length && (la.want === ids[0] || size + la.size.get(id) > PART_SIZE)) break;   // the group somebody waits for goes alone
      ids.push(id); size += la.size.get(id);
    }
    if (!await readyPart(la, ids)) addPart(la, await rpc('prototype_answers_part', { p_groups: ids }));
    if (ids.includes(la.want)) la.want = null;
    la.left = la.left.filter(id => !ids.includes(id));
  }
  /* The database keeps the result of every group ready and adds what has changed since (20261225000300_answers_ready.sql). Both are put
     together here, group by group; when they do not fit (something was deleted, an old lesson is in use again), that group is counted anew. */
  let readyOk = true;
  async function readyPart(la, ids) {
    if (!readyOk) return false;
    let parts;
    try { parts = await rpc('prototype_answers_ready', { p_groups: ids }); }
    catch (error) {
      if (error?.code !== 'PGRST202' && error?.status !== 404) throw error;
      readyOk = false;   // an older database
      return false;
    }
    const whole = part => { const one = { answers: {}, comments: {}, done: {}, scores: {}, cold: [], summary: {}, at: Infinity, count: 0, doneCount: 0 }; addPart(one, part.ready); return one; };
    for (const part of parts) {
      let one = whole(part);
      if (part.news) {
        if (takeNews(one, part.news, la.lessons, true).fits) one.at = part.news.at;
        else { const [again] = await rpc('prototype_answers_ready', { p_groups: [part.id], p_fresh: true }); if (!again) continue; one = whole(again); }
      }
      for (const key of ['answers', 'comments', 'done', 'scores', 'summary']) Object.assign(la[key], one[key]);
      la.cold.push(...one.cold); la.count += one.count; la.doneCount += one.doneCount; la.at = Math.min(la.at, one.at);
    }
    return true;
  }
  async function loadRest(la) {
    try {
      while (la.left.length) {
        const cold = la.cold.length;
        await onePart(la);
        if (LA !== la) return;   // signed out meanwhile
        S.coldLessons = [...(S.coldLessons || []), ...la.cold.slice(cold)];
        partNews?.();
      }
    } catch (error) {
      if (LA !== la) return;
      if (error?.code === 'PGRST202') partsOk = false;
      console.warn('Answers did not load', error);
      seenMark = null;   // the next check reads everything again
    } finally { la.rest = null; }
  }
  // Only what has changed. false = something was deleted, or an old lesson is in use again: everything has to be read once more.
  async function freshLight(state) {
    const d = await rpc('prototype_answers_light', { p_since: LA.at }), { fits, news } = takeNews(LA, d, state.lessons);
    if (news) LA.rev = ++lightCount;   // the page is drawn again only when something is new
    if (fits) LA.at = d.at;
    return fits;
  }
  // Puts the changes into la. fits: false = the numbers do not agree any more, see above.
  function takeNews(la, d, lessons, exact = false) {
    const cold = new Set(la.cold), coldEx = new Set(la.cold.flatMap(key => { const [cid, lid] = key.split('|'); return (lessons[lid]?.sections || []).flatMap(s => s.ex.map(e => `${cid}|${e.id}`)); }));
    let news = false;
    const after = k => k.slice(k.indexOf('|') + 1);
    if (Object.keys(d.lite).some(k => coldEx.has(after(k))) || Object.keys(d.done).some(k => cold.has(after(k)) && !la.done[k])) return { fits: false, news };
    for (const [k, a] of Object.entries(d.lite)) {
      if (!la.answers[k]) la.count++;
      openLite(a);
      if (exact || !sameAnswer(la.answers[k], a)) { la.answers[k] = a; news = true; }   // the full answer loaded earlier stays when nothing changed
      if (JSON.stringify(la.comments[k]) !== JSON.stringify(d.comments[k])) { news = true; if (d.comments[k]) la.comments[k] = d.comments[k]; else delete la.comments[k]; }
    }
    for (const [k, at] of Object.entries(d.done)) if (!la.done[k]) { la.doneCount++; la.done[k] = { at }; news = true; }
    eachIn(d.scores, (k, v) => { if (String(la.scores[k]) !== String(v)) { la.scores[k] = v; news = true; } });
    return { fits: la.count === d.count && la.doneCount === d.doneCount, news };
  }
  const lessonKeys = (state, cid, lid) => {
    const people = state.classes.find(c => c.id === cid)?.students || [];
    return (state.lessons[lid]?.sections || []).flatMap(s => s.ex.flatMap(e => people.map(sid => `${sid}|${cid}|${e.id}`)));
  };
  const sameAnswer = (a, b) => !!a && !!b && a.at === b.at && a.ok === b.ok && (a.tries || 0) === (b.tries || 0) && (a.n || 1) === (b.n || 1) && !a.redo === !b.redo && !a.ai === !b.ai && !a.partial === !b.partial;
  // Do the full answers loaded earlier still match what the server has now?
  const stillFull = (state, key, data) => { const [cid, lid] = key.split('|'); return lessonKeys(state, cid, lid).every(k => !state.answers[k] && !data.answers?.[k] || sameAnswer(state.answers[k], data.answers?.[k])); };
  const fillFull = (state, data) => { for (const [k, v] of Object.entries(data.answers || {})) if (state.answers[k]?.lite || !(k in state.answers)) state.answers[k] = v; };
  const onScreen = key => { const [cid, lid] = key.split('|'); return location.hash.startsWith(`#/t/view/${cid}/${lid}`); };
  // Before a fresh state is shown: the open lesson gets its new full answers, other outdated ones are forgotten.
  async function renewFull(state) {
    if (!light) return;
    for (const [key, data] of [...coldLoaded]) {
      if ((state.coldLessons || []).includes(key) || stillFull(state, key, data)) continue;
      coldLoaded.delete(key);
      if (!onScreen(key)) continue;
      const [cid, lid] = key.split('|');
      try { coldLoaded.set(key, await rpc('prototype_lesson_answers', { p_class: cid, p_lesson: lid })); } catch { /* the page asks again */ }
    }
  }
  const tabs = typeof BroadcastChannel === 'function' ? new BroadcastChannel('level-line-sync') : null;
  const rpc = async (method, args) => {
    const data = await withRetry(async () => {
      const { data, error, status } = await client.rpc(method, args);
      if (error) { error.status ??= status; throw error; }
      return data;
    }, { repeatable: REPEATABLE.has(method), times: method === 'prototype_version' ? 0 : 2 }).catch(error => {
      // The work may have been done although no answer came: read the state again at the next chance.
      if (!READS.has(method) && answerLost(error)) seenMark = null;
      throw error;
    });
    if (!READS.has(method)) tabs?.postMessage('changed');
    return data;
  };
  const redirect = new URL(location.pathname, location.origin).href;
  let accessWait = false, access = { requests: [], links: [] };
  let actor = null, requestedRole = null, revision = 0, savedWork = null, savedPersonal = '', saving = Promise.resolve();
  let refreshInFlight = null, queued = 0, conflict = false, sessionEnded = false, uploading = 0;
  let unsavedWork = false, saveTries = 0, saveTimer = 0, lostSaves = [];
  const mediaCache = new Map();
  let lettersAsked = null, voiceAsked = null;

  /* Lessons the browser already has (20261222000100_state_lean.sql). The full state carries the whole text of every
     lesson the person can see, again at every refresh. The browser keeps each lesson it got with its md5 (IndexedDB,
     store "l": lesson id -> { h, text }) and tells the server what it has; unchanged lessons are not sent again.
     Without IndexedDB (private window) the copy lives in memory only. An older database without the function: full state. */
  let leanOk = true, kept = null;
  const lessonDb = new Promise(done => {
    setTimeout(() => done(null), 2000);   // a browser that never answers: go on without the copy
    try {
      const req = indexedDB.open('levelline-lessons', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('l');
      req.onsuccess = () => done(req.result);
      req.onerror = req.onblocked = () => done(null);
    } catch { done(null); }
  });
  const idb = async (mode, work) => {
    const base = await lessonDb;
    if (!base) return null;
    return new Promise(done => {
      setTimeout(() => done(null), 3000);
      try {
        const tx = base.transaction('l', mode), out = work(tx.objectStore('l'));
        tx.oncomplete = () => done(out?.result ?? null);
        tx.onerror = tx.onabort = () => done(null);
      } catch { done(null); }
    });
  };
  async function keptLessons() {
    if (kept) return kept;
    kept = new Map();
    const keys = await idb('readonly', s => s.getAllKeys()), rows = await idb('readonly', s => s.getAll());
    if (Array.isArray(keys) && Array.isArray(rows) && keys.length === rows.length)
      keys.forEach((id, i) => { if (rows[i]?.h && typeof rows[i].text === 'string') kept.set(id, rows[i]); });
    return kept;
  }
  function forgetLessons() { kept = new Map(); idb('readwrite', s => s.clear()); }
  async function readState(retry = true) {
    if (!leanOk) return rpc('prototype_state');
    const have = await keptLessons();
    let state;
    try { state = await rpc('prototype_state_lean', { p_have: { ...Object.fromEntries([...have].map(([id, row]) => [id, row.h])), '#lite': '1' } }); }
    catch (error) {
      if (error?.code !== 'PGRST202' && error?.status !== 404) throw error;
      leanOk = false;
      return rpc('prototype_state');
    }
    const lessons = state.lessons || {};
    for (const id of state.lessonsKept || []) {
      const row = have.get(id);
      if (!row) { if (retry) { forgetLessons(); return readState(false); } return rpc('prototype_state'); }
      lessons[id] = JSON.parse(row.text);
    }
    const fresh = Object.entries(state.lessonHash || {}).map(([id, h]) => [id, { h, text: JSON.stringify(lessons[id]) }]);
    const gone = [...have.keys()].filter(id => !(id in lessons));
    for (const [id, row] of fresh) have.set(id, row);
    for (const id of gone) have.delete(id);
    if (fresh.length || gone.length) idb('readwrite', s => { for (const [id, row] of fresh) s.put(row, id); for (const id of gone) s.delete(id); });
    delete state.lessonsKept; delete state.lessonHash;
    state.lessons = lessons;
    return state;
  }
  const voiceRun = async () => { try { await client.functions.invoke('voice-cleanup', { body: {} }); } catch { /* the next visit or the cron does it */ } };   // the database decides what is due and only where an admin turned it on
  const letters = () => client.functions.invoke('letters', { body: {} }).catch(() => {});   // letters wait in the database, this only wakes the sender

  /* Words are saved one by one (20261220000100_student_words.sql): the server gets only the words that changed or were
     deleted since the last save, not the whole list. savedWords holds what the server has: id -> the word as text. */
  let savedWords = new Map();
  const rememberWords = list => { savedWords = new Map(list.filter(w => w?.id).map(w => [w.id, JSON.stringify(w)])); };
  function wordChanges(list) {
    const put = [], seen = new Set();
    for (const w of list) { if (!w?.id) continue; seen.add(w.id); if (savedWords.get(w.id) !== JSON.stringify(w)) put.push(w); }
    return { put, drop: [...savedWords.keys()].filter(id => !seen.has(id)) };
  }
  function personal(state, id) {
    const user = state.users.find(row => row.id === id);
    return { color: user?.color, ...Object.fromEntries(PERSONAL_KEYS.filter(key => key !== 'words').map(key => [key,
      key === 'plays' ? Object.fromEntries(Object.entries(state.plays || {}).filter(([k]) => k.startsWith(id + '|')))
        : state[key]?.[id]])) };
  }

  function apply(state) {
    const next = { ...cloudBlank(), ...state };
    const own = state.users.find(user => user.id === state.actor);
    for (const user of state.users) user.color = user.id === own?.id && COLORS.includes(state.personal.color)
      ? state.personal.color : colorFor(user.id);
    for (const key of PERSONAL_KEYS) {
      if (state.personal[key] != null) next[key] = key === 'plays' ? state.personal[key] : { [state.actor]: state.personal[key] };
    }
    actor = state.actor;
    revision = state.revision;
    savedWork = state.teacher ? cloudSnapshot(next) : null;
    savedPersonal = JSON.stringify(personal(next, actor));
    rememberWords(next.words?.[actor] || []);
    delete next.personal;
    // An exercise the student does once more has an empty answer on the server: here it is simply not answered yet.
    if (own?.role === 'student') for (const [k, a] of Object.entries(next.answers)) if (a?.again) delete next.answers[k];
    for (const [key, data] of coldLoaded) {
      if ((next.coldLessons || []).includes(key)) mergeCold(next, key, data); else if (light) fillFull(next, data); else coldLoaded.delete(key);
    }
    if (light || JSON.stringify(S) !== JSON.stringify(next)) S = next;
  }

  const deadSession = error => ['42501', 'PGRST301', 'PGRST303', 'bad_jwt', 'session_not_found', 'session_expired',
    'user_not_found', 'refresh_token_not_found', 'refresh_token_already_used'].includes(error?.code)
    || error?.status === 401 || /jwt|refresh token|confirm your email/i.test(error?.message || '');
  async function dropSession() {
    try { await client.auth.signOut({ scope: 'local' }); } catch {}
    actor = null; requestedRole = null; accessWait = false; access = { requests: [], links: [] }; conflict = false; S = cloudBlank(); saveSettled();
    sessionEnded = true; seenMark = null; coldLoaded.clear(); LA = null; forgetLessons();
    savedWork = null; savedPersonal = ''; savedWords = new Map();
  }

  /* Background sync asks the server a tiny question first: has anything I can see changed?
     The full state is downloaded only when the answer is yes, and now and then (12 to 18 minutes) to be safe.
     When the server does not answer the question, the heavy download is not even tried. */
  let seenMark = null, lastFull = 0;
  const fullEvery = (12 + Math.random() * 6) * 60000;
  // The outcome of all answers weighs up to 7 MB (1000 students). The changes come every time and the numbers are compared, so everything is read once an hour.
  const lightFullEvery = fullEvery * 4;
  if (tabs) tabs.onmessage = () => { seenMark = null; };
  async function changed() {
    if (!actor) return true;
    let mark;
    try { mark = await rpc('prototype_version'); }
    catch (error) { if (deadSession(error)) return true; throw error; }
    if (seenMark === null) return true;
    const since = Date.now() - lastFull;
    if (mark === seenMark) return since > fullEvery;
    // A big workspace takes longer to load, so it is loaded less often: at most 1/20 of the time, never later than 3 minutes.
    if (light && since < Math.min(180000, loadMs * 20)) return false;
    return light ? true : 'later';   // a student: the page loads the news a little later, not together with everybody
  }

  async function refresh() {
    if (refreshInFlight) return refreshInFlight;
    const pending = (async () => {
      await saving;
      let session = null;
      try { session = value(await client.auth.getSession()).session; }
      catch (error) { if (deadSession(error)) { await dropSession(); return; } throw error; }
      if (!session) { actor = null; requestedRole = null; accessWait = false; access = { requests: [], links: [] }; S = cloudBlank(); seenMark = null; return; }
      // Read the change mark first: a change that lands while the state loads moves it again.
      let mark = null;
      try { mark = await rpc('prototype_version'); } catch {}
      let state;
      const started = Date.now();
      try { state = await readState(); await readLight(state); loadMs = Date.now() - started; await renewFull(state); }
      catch (error) {
        // The account was deleted, its email is not confirmed, or the token is broken:
        // check with the server and, if so, forget the session instead of hanging.
        if (!deadSession(error)) throw error;
        const { data, error: userError } = await client.auth.getUser();
        // A lost connection (phone waking up, weak signal) is not a dead session: keep the login, try again later.
        if (userError ? deadSession(userError) : !data?.user || !data.user.email_confirmed_at) { await dropSession(); return; }
        throw error;
      }
      if (actor && (queued || conflict || unsavedWork)) return;  // never replace work that is not saved yet
      requestedRole = session.user.user_metadata?.requested_role === 'teacher' ? 'teacher' : null;
      apply(state);
      if (light && LA?.left.length && !LA.rest) LA.rest = loadRest(LA);
      // Study dates of the students (curator cabinet): a small separate read.
      try { TERMS = await rpc('prototype_terms') || {}; } catch { /* older database: no dates */ }
      // A student may be signed in on two devices at most: a newer third sign-in logs this one out (20261221000050_two_devices.sql).
      let device = 'ok';
      try { device = await rpc('prototype_device_check', { p_label: deviceLabel() }); } catch { /* older database: no limit */ }
      if (device === 'kicked') { try { sessionStorage.setItem('levelline:kicked', '1'); } catch {} if (typeof KICKED !== 'undefined') KICKED = null; await dropSession(); location.hash = '#/login'; return; }
      if (typeof KICKED !== 'undefined') KICKED = false;
      // Signed up without an invite link: the cabinet stays closed until an admin accepts (20261221000200_access.sql).
      try { accessWait = await rpc('prototype_access_status') === 'wait'; } catch { accessWait = false; }
      // Admins: requests for access and the invite links.
      if (state.teacher) { try { access = await rpc('prototype_access_admin') || access; } catch { /* older database */ } }
      // A new admin has asked for access: the server function sends the letter about it.
      // An admin came: recordings whose time is over are deleted (the server's cron does the same every night).
      if (state.teacher && voiceAsked !== state.actor) { voiceAsked = state.actor; voiceRun(); }
      if (state.pending === 'wait' && lettersAsked !== state.actor) { lettersAsked = state.actor; letters(); }
      seenMark = mark; lastFull = Date.now();
    })();
    refreshInFlight = pending;
    try { await pending; } finally { refreshInFlight = null; }
  }

  /* Work that could not be saved because of the connection stays on the page and is saved again by itself. */
  function saveSettled() { unsavedWork = false; saveTries = 0; lostSaves = []; clearTimeout(saveTimer); }
  function saveLater() {
    unsavedWork = true;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      if (!unsavedWork || conflict) return;
      persist().then(() => toast('Изменения сохранены', 'ok'), error => {
        if (error?.code === '40001') showConflict(); else if (!isTemporary(error)) toast(cloudError(error), 'err');
      });
    }, Math.min(120000, 8000 * 2 ** Math.min(saveTries++, 4)) * (.8 + Math.random() * .4));
  }
  const isTemporary = error => serverBusy(error) || answerLost(error) || error?.status === 429;
  window.addEventListener('online', () => { if (unsavedWork) { saveTries = 0; saveLater(); } });
  /* Sends one patch. "after" is the teacher's work as it will be on the server.
     Returns false when the server turned out to have an earlier save of ours: compare again and send the rest. */
  async function sendPatch(patch, after) {
    try { revision = await rpc('prototype_save_part', { p_revision: revision, p_patch: patch }); }
    catch (error) {
      if (answerLost(error)) lostSaves.push(after);
      if (error.code !== '40001' || !lostSaves.length) throw error;
      // "Changed elsewhere" may be our own save whose answer was lost: compare before asking the teacher.
      const state = await rpc('prototype_state');
      const now = state.teacher && cloudSnapshot({ ...cloudBlank(), ...state });
      const mine = now && lostSaves.find(work => noChanges(cloudChanges(now, work)));
      if (!mine) throw error;
      revision = state.revision;
      savedWork = mine;
      lostSaves = [];
      return false;
    }
    savedWork = after;
    lostSaves = [];
    return true;
  }
  async function sendWork(work, diff, full) {
    // All lessons together may be too big for one request: they go in groups, the lists always go last.
    const groups = [[]];
    let size = 0;
    for (const id of full ? Object.keys(work.lessons) : diff.lessons) {
      const more = work.lessons[id].length;
      if (size && size + more > 700000) { groups.push([]); size = 0; }
      groups.at(-1).push(id);
      size += more;
    }
    for (const [i, ids] of groups.entries()) {
      const patch = { ...cloudPatch(work, ids), ...(full ? { full: true } : {}) };
      const last = i === groups.length - 1;
      if (last) {
        patch.format = CLOUD_FORMAT;
        patch.removed = diff.removed;
        for (const name of full ? CLOUD_LISTS : diff.lists) patch[name] = JSON.parse(work[name]);
      } else if (!full) patch.format = CLOUD_FORMAT;
      const after = last ? work : { ...savedWork, lessons: { ...savedWork.lessons, ...Object.fromEntries(ids.map(id => [id, work.lessons[id]])) } };
      if (!await sendPatch(patch, after)) return false;
    }
    return true;
  }
  async function saveWork(work) {
    savedWork ??= cloudSnapshot(cloudBlank());
    for (let full = false; ;) {
      const diff = cloudChanges(savedWork, work);
      if (!full && noChanges(diff)) { savedWork = work; return; }
      try {
        if (await sendWork(work, diff, full)) return;
        full = false;
      } catch (error) {
        if (error.code === 'LL001' && !full) full = true;         // the server keeps answer keys made by older rules
        else if (error.code === 'PGRST202') { await saveWhole(work); return; }
        else throw error;
      }
    }
  }
  // The database does not know prototype_save_part yet: send everything at once, as before.
  async function saveWhole(work) {
    const content = cloudPatch(work, Object.keys(work.lessons));
    for (const name of CLOUD_LISTS) content[name] = JSON.parse(work[name]);
    revision = await rpc('prototype_save', { p_revision: revision, p_content: content });
    savedWork = work;
    lostSaves = [];
  }

  function persist() {
    if (!actor) return Promise.resolve();
    if (conflict) return Promise.reject({ code: '40001' });
    const owner = actor;
    const work = me()?.role === 'teacher' ? cloudSnapshot(S) : null;
    const own = JSON.stringify(personal(S, owner)), words = JSON.parse(JSON.stringify(S.words?.[owner] || []));
    queued++;
    const task = saving.then(async () => {
      if (owner !== actor) return;
      if (work) await saveWork(work);
      if (own !== savedPersonal) {
        await rpc('prototype_save_personal', { p_content: JSON.parse(own) });
        savedPersonal = own;
      }
      const { put, drop } = wordChanges(words);
      if (put.length || drop.length) {
        await rpc('prototype_words_save', { p_put: put, p_drop: drop });
        rememberWords(words);
      }
      if (queued <= 1) saveSettled();  // nothing newer is waiting
    });
    saving = task.catch(error => {
      if (error.code === '40001') { saveSettled(); conflict = true; }
      else if (isTemporary(error)) saveLater();
      else if (queued <= 1) saveSettled();
    });
    return task.finally(() => { queued--; });
  }

  return {
    actor: () => actor,
    hasConflict: () => conflict,
    temporary: isTemporary,
    async resolveConflict(keepMine) {
      await saving.catch(() => {});
      const mine = keepMine ? cloudSnapshot(S) : null;
      const state = await rpc('prototype_state');
      if (keepMine && state.teacher) {
        revision = state.revision;
        savedWork = cloudSnapshot({ ...cloudBlank(), ...state });
        lostSaves = [];
        await saveWork(mine);
        conflict = false;
        await refresh();
        return;
      }
      conflict = false;
      apply(state);
    },
    async upload(bucket, blob, ext) {
      if (!actor) throw { code: 'session_not_found' };
      const name = `${actor}/${crypto.randomUUID().replace(/-/g, '')}.${ext}`;
      const contentType = (blob.type || 'application/octet-stream').split(';')[0];
      uploading++;
      try {
        await withRetry(async attempt => {
          const { error } = await client.storage.from(bucket).upload(name, blob, { contentType, cacheControl: '31536000', upsert: false });
          // The first try got through although its answer was lost.
          if (error && attempt && (Number(error.statusCode || error.status) === 409 || /already exists|duplicate/i.test(error.message || ''))) return;
          if (error) throw error;
        }, { repeatable: true, within: 60000 });
      }
      finally { uploading--; }
      return bucket === 'lesson-media' ? client.storage.from(bucket).getPublicUrl(name).data.publicUrl : `storage:${bucket}/${name}`;
    },
    async mediaUrl(ref) {
      const hit = mediaCache.get(ref);
      if (hit && hit.until > Date.now()) return hit.url;
      const [, bucket, path] = ref.match(/^storage:([a-z-]+)\/(.+)$/) || [];
      if (!bucket) return ref;
      const { signedUrl } = await withRetry(async () => value(await client.storage.from(bucket).createSignedUrl(path, 3600)), { repeatable: true });
      mediaCache.set(ref, { url: signedUrl, until: Date.now() + 50 * 60000 });
      return signedUrl;
    },
    changed,
    takeSessionEnded() { const ended = sessionEnded; sessionEnded = false; return ended; },
    requestedRole: () => requestedRole,
    accessWait: () => accessWait,
    access: () => access,
    inviteInfo: token => rpc('prototype_invite_info', { p_token: token }),
    async inviteMake(kind, cid = '') { const link = await rpc('prototype_invite_make', { p_kind: kind, p_class: cid }); await refresh(); return link; },
    async inviteOff(kind, cid = '') { await rpc('prototype_invite_off', { p_kind: kind, p_class: cid }); await refresh(); },
    async accessAnswer(user, as, cid = null) { await persist(); await rpc('prototype_access_answer', { p_user: user, p_as: as, p_class: cid }); await refresh(); },
    refresh, persist,
    busy: () => Boolean(queued) || conflict || unsavedWork,
    unsaved: () => Boolean(queued) || uploading > 0 || unsavedWork,
    authChanged(handler) {
      client.auth.onAuthStateChange(event => {
        if (['INITIAL_SESSION', 'SIGNED_IN', 'SIGNED_OUT', 'PASSWORD_RECOVERY'].includes(event)) setTimeout(() => handler(event), 0);
      });
    },
    // When a whole class signs in at once the server may answer "too many requests" (429).
    // Wait a few random seconds and try again, so students spread out instead of failing.
    async signIn(email, password, onWait) {
      for (let attempt = 0; ; attempt++) {
        const { error } = await client.auth.signInWithPassword({ email, password });
        if (!error) break;
        const crowd = error.status === 429 || error.code === 'over_request_rate_limit';
        const weak = serverBusy(error) || answerLost(error);
        if (!(crowd && attempt < 6 || weak && attempt < 2 && navigator.onLine !== false)) value({ error });
        onWait?.();
        await new Promise(r => setTimeout(r, 3000 + attempt * 2000 + Math.random() * 5000));
      }
      onWait?.(true);
      await refresh();
    },
    async signUp(name, email, password, requestedRole = 'student', invite = '') {
      const { session, user } = value(await client.auth.signUp({
        email, password, options: {
          data: { display_name: name, requested_role: requestedRole, ...(invite ? { invite } : {}) },
          emailRedirectTo: redirect,
        },
      }));
      if (session) { await refresh(); return 'session'; }
      // Supabase hides existing confirmed accounts: it returns a user without identities.
      if (user && Array.isArray(user.identities) && !user.identities.length) return 'exists';
      return 'verify';
    },
    async verifySignup(email, token, role = null) {
      const matchesSession = async () => {
        const { session } = value(await client.auth.getSession());
        return session?.user.email?.toLowerCase() === email.toLowerCase();
      };
      if (!await matchesSession()) {
        const { error } = await client.auth.verifyOtp({ email, token, type: 'email' });
        if (error && (error.code !== 'otp_expired' || !await matchesSession())) throw error;
      }
      if (['teacher', 'curator', 'student'].includes(role)) value(await client.auth.updateUser({ data: { requested_role: role } }));
      await refresh();
    },
    async resendSignup(email) {
      value(await client.auth.resend({ email, type: 'signup', options: { emailRedirectTo: redirect } }));
    },
    async signOut() {
      await saving;
      if (unsavedWork) await persist().catch(() => {});  // the last chance to save
      try { value(await client.auth.signOut()); }
      catch { await client.auth.signOut({ scope: 'local' }).catch(() => {}); }
      actor = null;
      requestedRole = null;
      accessWait = false; access = { requests: [], links: [] };
      conflict = false;
      saveSettled();
      forgetLessons(); LA = null; coldLoaded.clear();
      S = cloudBlank();
    },
    async resetPassword(email) { value(await client.auth.resetPasswordForEmail(email, { redirectTo: redirect })); },
    async verifyRecovery(email, token) {
      value(await client.auth.verifyOtp({ email, token, type: 'recovery' }));
    },
    async password(next, current) { value(await client.auth.updateUser({ password: next, ...(current ? { current_password: current } : {}) })); },
    loadLesson(cid, lid) {
      const key = `${cid}|${lid}`;
      if (!coldLoading.has(key)) coldLoading.set(key, rpc('prototype_lesson_answers', { p_class: cid, p_lesson: lid })
        .then(data => { coldLoaded.set(key, data); if (light) fillFull(S, data); mergeCold(S, key, data); })
        .finally(() => coldLoading.delete(key)));
      return coldLoading.get(key);
    },
    lightRev: () => light ? LA.rev : 0,
    // The lesson page needs the full answers of this lesson, and they are not here yet.
    needsFull: (cid, lid) => light && !coldLoaded.has(`${cid}|${lid}`),
    // The answers of this group (without cid: of some group) are still on their way.
    answersLoading: cid => light && !!LA?.left.length && (!cid || LA.left.includes(cid)),
    wantGroup: cid => wantGroup(cid),
    whenPart(fn) { partNews = fn; },
    settled: () => saving.catch(() => {}),
    async setCurator(cid, email) {
      await persist();
      const how = await rpc('prototype_set_curator', { p_class: cid, p_email: email });
      if (email) letters();
      await refresh();
      return how;
    },
    async curatorAdd(email) { const how = await rpc('prototype_curator_add', { p_email: email }); letters(); await refresh(); return how; },
    async curatorRemove(email) { await persist(); await rpc('prototype_curator_remove', { p_email: email }); await refresh(); },
    async moveStudent(from, to, student) { await persist(); await rpc('prototype_move_student', { p_from: from, p_to: to, p_student: student }); await refresh(); },
    studentWords: id => rpc('prototype_student_words', { p_student: id }),
    devices: id => rpc('prototype_devices', { p_student: id }),
    devicesReset: id => rpc('prototype_devices_reset', { p_student: id }),
    async adminAnswer(user, yes) { await rpc('prototype_admin_answer', { p_user: user, p_yes: yes }); if (yes) letters(); await refresh(); },
    async adminFirst(user) { await persist(); await rpc('prototype_admin_first', { p_user: user }); await refresh(); },
    async adminRemove(user) { await rpc('prototype_admin_remove', { p_user: user }); await refresh(); },
    async notify(cid, users, text, link) { return rpc('prototype_notify', { p_class: cid, p_users: users, p_text: text, p_link: link }); },
    // The server function checks the password, deletes the files and then the account itself.
    async deleteAccount(password) {
      await saving.catch(() => {});
      const { error } = await client.functions.invoke('delete-account', { body: { password } });
      if (error) {
        let why = {}; try { why = await error.context.json(); } catch {}
        throw Object.assign(new Error(why.message || error.message), { code: why.code || (error.context?.status === 404 ? 'not_ready' : undefined), status: error.context?.status });
      }
      await dropSession(); sessionEnded = false;
    },
    async profile(name) { await rpc('prototype_name', { p_name: name }); },
    async rating(cid) { return rpc('prototype_class_rating', { p_class: cid }); },
    async enroll(group, email = null, student = null, remove = false) {
      await persist();
      const added = await rpc('prototype_enroll', { p_class: group, p_email: email, p_student: student, p_remove: remove });
      await refresh();
      return added;
    },
    // The percent of the lesson and doing an exercise once more (20261225000100_lesson_percent.sql).
    lessonScore: (cid, lid) => rpc('prototype_lesson_score', { p_class: cid, p_lesson: lid }),
    redo: (cid, lid, ex) => rpc('prototype_redo', { p_class: cid, p_lesson: lid, p_exercise: ex }),
    async testSolution(cid, lid, ex) { return rpc('prototype_test_solution', { p_class: cid, p_lesson: lid, p_exercise: ex }); },
    async retryTry(cid, lid, ex, answer) { return rpc('prototype_retry_try', { p_class: cid, p_lesson: lid, p_exercise: ex, p_value: answer }); },
    async submit(cid, lid, ex, answer) { return rpc('prototype_submit', { p_class: cid, p_lesson: lid, p_exercise: ex, p_value: answer }); },
    async gapTextTry(cid, lid, ex, gap, text) {
      return rpc('prototype_gap_text_try', { p_class: cid, p_lesson: lid, p_exercise: ex, p_gap: gap, p_text: text });
    },
    async itemTry(cid, lid, ex, item, value) {
      return rpc('prototype_item_try', { p_class: cid, p_lesson: lid, p_exercise: ex, p_item: item, p_value: value });
    },
    async gapTry(cid, lid, ex, gap, word) {
      return rpc('prototype_gap_try', { p_class: cid, p_lesson: lid, p_exercise: ex, p_gap: gap, p_word: word });
    },
    async finalSubmit(cid, lid, ex, answer) {
      const result = await rpc('prototype_final_submit', { p_class: cid, p_lesson: lid, p_exercise: ex, p_value: answer });
      // A pass may open the next lesson: the server decides, so ask it again.
      if (result?.passed) refresh().then(() => typeof render === 'function' && render()).catch(() => {});
      return result;
    },
    async finish(cid, lid, allow) {
      const at = await rpc('prototype_finish', { p_class: cid, p_lesson: lid, p_allow_incomplete: allow });
      // Finishing may open the next lesson ("по прогрессу").
      refresh().then(() => typeof render === 'function' && render()).catch(() => {});
      return at;
    },
    // AI feedback for essays (ai.js). Sending the same id twice is safe: the server only says how that check goes.
    // Word cards made by the AI (wordcards.js, 20261224000200_word_cards.sql).
    wordCards: since => rpc('prototype_word_cards', { p_since: since }), wordAdmin: () => rpc('prototype_word_admin'),
    wordSettings: ({ p_on = null, p_per_student = null, p_per_day = null }) => rpc('prototype_word_settings', { p_on, p_per_student, p_per_day }),
    wordEdit: (id, card) => rpc('prototype_word_edit', { p_id: id, p_card: card }), wordDrop: (id, off) => rpc('prototype_word_drop', { p_id: id, p_off: off }),
    async wordMake(word) {
      const { data, error } = await client.functions.invoke('word-card', { body: { word } });
      if (!error) return data;
      let why = {}; try { why = await error.context.json(); } catch {}
      throw Object.assign(new Error(why.message || error.message), { code: why.code });
    },
    async aiSend(body) {
      const { data, error } = await client.functions.invoke('ai-essay', { body });
      if (!error) return data;
      let why = {}; try { why = await error.context.json(); } catch {}
      throw Object.assign(new Error(why.message || error.message), { code: why.code, status: error.context?.status });
    },
    // Reviews of lessons (stage 3): the student's own, and the list for the admins and the curator of a group.
    async reviewSave(cid, lid, stars, body) { return rpc('prototype_review_save', { p_class: cid, p_lesson: lid, p_stars: stars, p_text: body }); },
    async reviewMine(cid) { return rpc('prototype_review_mine', { p_class: cid }); },
    async reviews(cid) { return rpc('prototype_reviews', { p_class: cid }); },
    async reviewSummary() { return rpc('prototype_review_summary', {}); },
    async aiLook(id) { return rpc('prototype_ai_look', { p_id: id }); },
    async aiChecks(cid, lid, student) { return rpc('prototype_ai_checks', { p_class: cid, p_lesson: lid, p_student: student }); },
    async aiMark(id, index, off) { return rpc('prototype_ai_mark', { p_id: id, p_index: index, p_off: off }); },
    async aiAllowed() { return rpc('prototype_ai_allowed', {}); },
    async comment(cid, ex, student, body, mark = null, verdict = null) { return rpc('prototype_comment', { p_class: cid, p_exercise: ex, p_student: student, p_text: body, ...(mark ? { p_mark: mark } : {}), ...(verdict ? { p_verdict: verdict } : {}) }); },
    voiceAdmin: () => rpc('prototype_voice_admin'), voiceSet: on => rpc('prototype_voice_set', { p_on: on }), voiceRun,
    termSave: (student, term) => rpc('prototype_term_save', { p_student: student, p_term: term }),
    attempts: (cid, ex, student) => rpc('prototype_attempts', { p_class: cid, p_exercise: ex, p_student: student }),
  };
}
