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
  } else if (ex.type === 'match') {
    const right = shuffle(data.pairs, ex.id);
    data.pairs = data.pairs.map(([left], i, pairs) => {
      equal('m', right.indexOf(i));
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
      const pieces = raw.split(letters ? '' : /\s+/);
      const pool = mixed(pieces);
      equal('b', [norm(raw)], 'sequence');
      rules.at(-1).pool = pool;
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
  if (key && isFinalTest(original)) Object.assign(key, { final: true, pass: finalPass(original), tries: finalTries(original) });
  return { ex, key };
}

function cloudWorkspace(state) {
  const keys = {}, publicLessons = {};
  for (const [id, lesson] of Object.entries(state.lessons)) {
    const lessonKeys = keys[id] = {};
    publicLessons[id] = { id, title: lesson.title, overview: lesson.overview, sections: lesson.sections.map(section => ({
      id: section.id, title: section.title, skill: section.skill, ex: section.ex.filter(ex => !ex.hidden).map(original => {
        const { ex, key } = cloudExercise(original);
        if (key) lessonKeys[ex.id] = key;
        return ex;
      }),
    })) };
  }
  return { materials: state.materials, lessons: state.lessons, events: state.events, keys, publicLessons,
    classes: state.classes.map(({ students, ...group }) => group) };
}

function cloudBlank() {
  return { users: [], classes: [], materials: [], lessons: {}, answers: {}, comments: {}, events: [],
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
    P0002: 'Ученик должен сначала зарегистрироваться и подтвердить почту.',
    '42501': 'Нет доступа к этому действию. Попробуйте выйти и войти снова.',
    '40001': 'Эти данные уже изменили на другом устройстве или в другой вкладке. Нажмите «Обновить», чтобы загрузить свежую версию.',
    '23514': 'Проверьте состояние урока и пропущенные задания.',
    '22023': 'Проверьте формат или размер данных.',
    '22001': 'Слишком длинный текст. Сократите его.',
    '54000': 'Слишком много данных за раз. Уменьшите файл или урок.',
    PGRST301: 'Сессия закончилась. Войдите снова.',
    PGRST303: 'Сессия закончилась. Войдите снова.',
  })[code];
  if (/Lesson already completed/i.test(text)) return 'Урок уже завершён.';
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
  if (error?.status >= 500) return 'Сервер временно недоступен. Попробуйте через минуту.';
  console.warn('Level Line error', error);
  return 'Что-то пошло не так. Попробуйте ещё раз.' + (code ? ` (${code})` : '');
}

/* The Supabase library comes from a CDN. If one CDN is slow or blocked, try the next one. */
const SUPABASE_CDNS = [
  'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.102.0/+esm',
  'https://esm.sh/@supabase/supabase-js@2.102.0?bundle',
];
const withTimeout = (promise, ms, code = 'request_timeout') => Promise.race([promise,
  new Promise((_, reject) => setTimeout(() => reject({ code, message: 'timeout' }), ms))]);
async function loadSupabase() {
  let last;
  for (const url of SUPABASE_CDNS) {
    try { return await withTimeout(import(url), 12000); }
    catch (error) { last = error; console.warn('Supabase library failed from', url, error); }
  }
  throw last || { code: 'request_timeout' };
}

async function openCloud() {
  const { createClient } = await loadSupabase();
  const client = createClient('https://izquloyftswhpxkkdvoa.supabase.co', 'sb_publishable_iVCJtrzRSt8ggVwy4_zpdg_gC3b6v0D');
  const value = ({ data, error }) => { if (error) throw error; return data; };
  // The server does not report this session's own changes back to it (the page already shows them).
  // Other tabs in this browser share the session, so tell them directly after every change.
  const READS = new Set(['prototype_version', 'prototype_state', 'prototype_template', 'prototype_lesson_answers']);
  // Answers of cold lessons the teacher has opened ("cid|lid" -> { answers, comments }), kept across refreshes.
  const coldLoaded = new Map(), coldLoading = new Map();
  function mergeCold(state, key, data) {
    for (const [k, v] of Object.entries(data.answers || {})) if (!(k in state.answers)) state.answers[k] = v;
    for (const [k, v] of Object.entries(data.comments || {})) if (!(k in state.comments)) state.comments[k] = v;
    state.coldLessons = (state.coldLessons || []).filter(x => x !== key);
  }
  const tabs = typeof BroadcastChannel === 'function' ? new BroadcastChannel('level-line-sync') : null;
  const rpc = async (method, args) => {
    const data = value(await client.rpc(method, args));
    if (!READS.has(method)) tabs?.postMessage('changed');
    return data;
  };
  const redirect = new URL(location.pathname, location.origin).href;
  let actor = null, requestedRole = null, revision = 0, savedWorkspace = '', savedPersonal = '', saving = Promise.resolve();
  let refreshInFlight = null, queued = 0, conflict = false, sessionEnded = false, uploading = 0;
  const mediaCache = new Map();

  function personal(state, id) {
    const user = state.users.find(row => row.id === id);
    return { color: user?.color, ...Object.fromEntries(PERSONAL_KEYS.map(key => [key,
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
    savedWorkspace = state.teacher ? JSON.stringify(cloudWorkspace(next)) : '';
    savedPersonal = JSON.stringify(personal(next, actor));
    delete next.personal;
    for (const [key, data] of coldLoaded) {
      if ((next.coldLessons || []).includes(key)) mergeCold(next, key, data); else coldLoaded.delete(key);
    }
    if (JSON.stringify(S) !== JSON.stringify(next)) S = next;
  }

  const deadSession = error => ['42501', 'PGRST301', 'PGRST303', 'bad_jwt', 'session_not_found', 'session_expired',
    'user_not_found', 'refresh_token_not_found', 'refresh_token_already_used'].includes(error?.code)
    || error?.status === 401 || /jwt|refresh token|confirm your email/i.test(error?.message || '');
  async function dropSession() {
    try { await client.auth.signOut({ scope: 'local' }); } catch {}
    actor = null; requestedRole = null; conflict = false; S = cloudBlank();
    sessionEnded = true; seenMark = null; coldLoaded.clear();
    savedWorkspace = savedPersonal = '';
  }

  /* Background sync asks the server a tiny question first: has anything I can see changed?
     The full state is downloaded only when the answer is yes, and at least every 5 minutes. */
  let seenMark = null, lastFull = 0;
  if (tabs) tabs.onmessage = () => { seenMark = null; };
  async function changed() {
    if (!actor || seenMark == null || Date.now() - lastFull > 300000) return true;
    try { return (await rpc('prototype_version')) !== seenMark; }
    catch { return true; }
  }

  async function refresh() {
    if (refreshInFlight) return refreshInFlight;
    const pending = (async () => {
      await saving;
      let session = null;
      try { session = value(await client.auth.getSession()).session; }
      catch (error) { if (deadSession(error)) { await dropSession(); return; } throw error; }
      if (!session) { actor = null; requestedRole = null; S = cloudBlank(); seenMark = null; return; }
      // Read the change mark first: a change that lands while the state loads moves it again.
      let mark = null;
      try { mark = await rpc('prototype_version'); } catch {}
      let state;
      try { state = await rpc('prototype_state'); }
      catch (error) {
        // The account was deleted, its email is not confirmed, or the token is broken:
        // check with the server and, if so, forget the session instead of hanging.
        if (!deadSession(error)) throw error;
        const { data, error: userError } = await client.auth.getUser();
        // A lost connection (phone waking up, weak signal) is not a dead session: keep the login, try again later.
        if (userError ? deadSession(userError) : !data?.user || !data.user.email_confirmed_at) { await dropSession(); return; }
        throw error;
      }
      if (actor && (queued || conflict)) return;
      requestedRole = session.user.user_metadata?.requested_role === 'teacher' ? 'teacher' : null;
      apply(state);
      seenMark = mark; lastFull = Date.now();
    })();
    refreshInFlight = pending;
    try { await pending; } finally { refreshInFlight = null; }
  }

  function persist() {
    if (!actor) return Promise.resolve();
    if (conflict) return Promise.reject({ code: '40001' });
    const owner = actor;
    const workspace = me()?.role === 'teacher' ? JSON.stringify(cloudWorkspace(S)) : '';
    const own = JSON.stringify(personal(S, owner));
    queued++;
    const task = saving.then(async () => {
      if (owner !== actor) return;
      if (workspace && workspace !== savedWorkspace) {
        revision = await rpc('prototype_save', { p_revision: revision, p_content: JSON.parse(workspace) });
        savedWorkspace = workspace;
      }
      if (own !== savedPersonal) {
        await rpc('prototype_save_personal', { p_content: JSON.parse(own) });
        savedPersonal = own;
      }
    });
    saving = task.catch(error => { if (error.code === '40001') conflict = true; });
    return task.finally(() => { queued--; });
  }

  return {
    actor: () => actor,
    hasConflict: () => conflict,
    async resolveConflict(keepMine) {
      await saving.catch(() => {});
      const mine = keepMine ? JSON.stringify(cloudWorkspace(S)) : '';
      const state = await rpc('prototype_state');
      if (keepMine && state.teacher) {
        revision = await rpc('prototype_save', { p_revision: state.revision, p_content: JSON.parse(mine) });
        conflict = false;
        savedWorkspace = mine;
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
      try { value(await client.storage.from(bucket).upload(name, blob, { contentType, cacheControl: '31536000', upsert: false })); }
      finally { uploading--; }
      return bucket === 'lesson-media' ? client.storage.from(bucket).getPublicUrl(name).data.publicUrl : `storage:${bucket}/${name}`;
    },
    async mediaUrl(ref) {
      const hit = mediaCache.get(ref);
      if (hit && hit.until > Date.now()) return hit.url;
      const [, bucket, path] = ref.match(/^storage:([a-z-]+)\/(.+)$/) || [];
      if (!bucket) return ref;
      const { signedUrl } = value(await client.storage.from(bucket).createSignedUrl(path, 3600));
      mediaCache.set(ref, { url: signedUrl, until: Date.now() + 50 * 60000 });
      return signedUrl;
    },
    changed,
    takeSessionEnded() { const ended = sessionEnded; sessionEnded = false; return ended; },
    requestedRole: () => requestedRole,
    refresh, persist,
    busy: () => Boolean(queued) || conflict,
    unsaved: () => Boolean(queued) || uploading > 0,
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
        const busy = error.status === 429 || error.code === 'over_request_rate_limit';
        if (!busy || attempt >= 6) value({ error });
        onWait?.();
        await new Promise(r => setTimeout(r, 3000 + attempt * 2000 + Math.random() * 5000));
      }
      onWait?.(true);
      await refresh();
    },
    async signUp(name, email, password, requestedRole = 'student') {
      const { session, user } = value(await client.auth.signUp({
        email, password, options: {
          data: { display_name: name, requested_role: requestedRole },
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
      if (role === 'teacher' || role === 'student') value(await client.auth.updateUser({ data: { requested_role: role } }));
      await refresh();
    },
    async resendSignup(email) {
      value(await client.auth.resend({ email, type: 'signup', options: { emailRedirectTo: redirect } }));
    },
    async signOut() {
      await saving;
      try { value(await client.auth.signOut()); }
      catch { await client.auth.signOut({ scope: 'local' }).catch(() => {}); }
      actor = null;
      requestedRole = null;
      conflict = false;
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
        .then(data => { coldLoaded.set(key, data); mergeCold(S, key, data); })
        .finally(() => coldLoading.delete(key)));
      return coldLoading.get(key);
    },
    async profile(name) { await rpc('prototype_name', { p_name: name }); },
    async rating(cid) { return rpc('prototype_class_rating', { p_class: cid }); },
    async template(id) { return rpc('prototype_template', { p_id: id }); },
    async enroll(group, email = null, student = null, remove = false) {
      await persist();
      const added = await rpc('prototype_enroll', { p_class: group, p_email: email, p_student: student, p_remove: remove });
      await refresh();
      return added;
    },
    async testSolution(cid, lid, ex) { return rpc('prototype_test_solution', { p_class: cid, p_lesson: lid, p_exercise: ex }); },
    async retryTry(cid, lid, ex, answer) { return rpc('prototype_retry_try', { p_class: cid, p_lesson: lid, p_exercise: ex, p_value: answer }); },
    async submit(cid, lid, ex, answer) { return rpc('prototype_submit', { p_class: cid, p_lesson: lid, p_exercise: ex, p_value: answer }); },
    async gapTextTry(cid, lid, ex, gap, text) {
      return rpc('prototype_gap_text_try', { p_class: cid, p_lesson: lid, p_exercise: ex, p_gap: gap, p_text: text });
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
    async comment(cid, ex, student, body) { return rpc('prototype_comment', { p_class: cid, p_exercise: ex, p_student: student, p_text: body }); },
  };
}
