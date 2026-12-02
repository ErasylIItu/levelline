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
        return '[' + mixed(selOpts(raw).map(option => option.t)).join('/') + ']';
      }
      equal('g', raw.split('/').map(norm), raw.trim() ? 'text' : 'any');
      return '[]';
    });
  } else if (ex.type === 'test') {
    for (const question of data.qs) {
      const correct = question.opts.flatMap((option, i) => option.c ? [i] : []);
      equal('s', correct, 'set');
      question.multi = correct.length > 1;
      question.opts = question.opts.map(({ t }) => ({ t }));
    }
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
  return ({
    invalid_credentials: 'Проверьте почту и пароль.',
    email_not_confirmed: 'Сначала подтвердите почту.',
    signup_disabled: 'Регистрация пока закрыта. Попробуйте позже.',
    email_address_not_authorized: 'Письма на этот адрес пока недоступны.',
    otp_expired: 'Код неверный, просрочен или уже использован. Если вы уже подтвердили почту, войдите с паролем. Иначе запросите новый код.',
    over_email_send_rate_limit: 'Новый код можно запросить раз в минуту. Подождите немного.',
    P0002: 'Ученик должен сначала зарегистрироваться и подтвердить почту.',
    '42501': 'Нет доступа к этому действию.',
    '40001': 'Данные изменены в другой вкладке. Скопируйте текущие правки и обновите страницу.',
    '23514': 'Проверьте состояние урока и пропущенные задания.',
    '22023': 'Проверьте формат или размер данных.',
  })[error.code] || 'Связь с Supabase прервалась. Попробуйте ещё раз.';
}

async function openCloud() {
  const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.102.0/+esm');
  const client = createClient('https://izquloyftswhpxkkdvoa.supabase.co', 'sb_publishable_iVCJtrzRSt8ggVwy4_zpdg_gC3b6v0D');
  const value = ({ data, error }) => { if (error) throw error; return data; };
  const rpc = async (method, args) => value(await client.rpc(method, args));
  const redirect = new URL(location.pathname, location.origin).href;
  let actor = null, requestedRole = null, revision = 0, savedWorkspace = '', savedPersonal = '', saving = Promise.resolve();
  let refreshInFlight = null, queued = 0, conflict = false;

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
    if (JSON.stringify(S) !== JSON.stringify(next)) S = next;
  }

  async function refresh() {
    if (refreshInFlight) return refreshInFlight;
    const pending = (async () => {
      await saving;
      const session = value(await client.auth.getSession()).session;
      if (!session) { actor = null; requestedRole = null; S = cloudBlank(); return; }
      const state = await rpc('prototype_state');
      if (actor && (queued || conflict)) return;
      requestedRole = session.user.user_metadata?.requested_role === 'teacher' ? 'teacher' : null;
      apply(state);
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
    requestedRole: () => requestedRole,
    refresh, persist,
    busy: () => Boolean(queued) || conflict,
    authChanged(handler) {
      client.auth.onAuthStateChange(event => {
        if (['INITIAL_SESSION', 'SIGNED_IN', 'SIGNED_OUT', 'PASSWORD_RECOVERY'].includes(event)) setTimeout(() => handler(event), 0);
      });
    },
    async signIn(email, password) {
      value(await client.auth.signInWithPassword({ email, password }));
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
      value(await client.auth.signOut());
      actor = null;
      requestedRole = null;
      conflict = false;
      S = cloudBlank();
    },
    async resetPassword(email) { value(await client.auth.resetPasswordForEmail(email, { redirectTo: redirect })); },
    async password(next, current) { value(await client.auth.updateUser({ password: next, ...(current ? { current_password: current } : {}) })); },
    async profile(name) { await rpc('prototype_name', { p_name: name }); },
    async template(id) { return rpc('prototype_template', { p_id: id }); },
    async enroll(group, email = null, student = null, remove = false) {
      await persist();
      const added = await rpc('prototype_enroll', { p_class: group, p_email: email, p_student: student, p_remove: remove });
      await refresh();
      return added;
    },
    async submit(cid, lid, ex, answer) { return rpc('prototype_submit', { p_class: cid, p_lesson: lid, p_exercise: ex, p_value: answer }); },
    async finish(cid, lid, allow) { return rpc('prototype_finish', { p_class: cid, p_lesson: lid, p_allow_incomplete: allow }); },
    async comment(cid, ex, student, body) { return rpc('prototype_comment', { p_class: cid, p_exercise: ex, p_student: student, p_text: body }); },
  };
}
