'use strict';
/* =========================================================
   Curator cabinet (rules of the client, confirmed by the owner 2026-12-20). Server part: 20261221000100_curator_cabinet.sql.
   - Study dates of a student (admin sets, curator reads): start; course = 4 months, then 1 month of extra access;
     every frozen day moves both ends; the admin may extend with an own date, close or restore access.
     Status by itself: Активный, На заморозке, Дополнительный доступ, Обучение завершено.
   - Schedule: lessons per week of the group (group settings), counted from the student's own start, freezes pause it.
     Lessons due by today minus lessons done (or waiting for the curator) = how far behind.
   - Lagging: no activity 3+ days, 2+ lessons behind, or a returned task not fixed in 48 hours.
     Only active students; the reason is shown; nobody is compared with the group.
   - Lesson status: Не начат, В процессе, На проверке, На доработке, Завершен. Optional tasks do not count.
   - Review deadline: 48 hours without Sundays (Almaty time) from the answer; 24 h reminder, 36 h urgent, 48 h overdue.
     A new attempt after rework starts a new 48 hours. The time belongs to the answer, so a new curator keeps it.
   ========================================================= */
let TERMS = {};   // student id -> dates, from prototype_terms (cloud) or S.terms (local)
const termsAll = () => LL_CLOUD ? TERMS : (S.terms ||= {});
const termOf = sid => termsAll()[sid] || null;
const dOf = s => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, m - 1, d); };
const dDiff = (a, b) => Math.round((dOf(b) - dOf(a)) / 864e5);
const dAdd = (s, n) => ymd(addDays(dOf(s), n));
function dMonths(s, n) { const d = dOf(s), day = d.getDate(); d.setMonth(d.getMonth() + n); if (d.getDate() < day) d.setDate(0); return ymd(d); }
// Kazakh month names are not in every browser: numbers there.
const dShow = s => s ? dOf(s).toLocaleDateString(LOCALE, LANG === 'kk' ? { day: '2-digit', month: '2-digit', year: 'numeric' } : { day: 'numeric', month: 'long', year: 'numeric' }) : '—';

const TSTAT = { active: ['Активный', 'ok'], frozen: ['На заморозке', 'info'], extra: ['Дополнительный доступ', 'warn'], done: ['Обучение завершено', ''] };
function termInfo(sid) {
  const t = termOf(sid);
  if (!t?.start) return { none: true, status: 'active', freezes: [] };
  const freezes = (t.freezes || []).filter(f => f.from && f.to && f.to > f.from);
  const frozen = freezes.reduce((n, f) => n + dDiff(f.from, f.to), 0);
  const end = dAdd(dMonths(t.start, 4), frozen), extra = dAdd(dMonths(t.start, 5), frozen), until = t.until || extra, now = today();
  const freezeNow = freezes.find(f => f.from <= now && now < f.to);
  const status = t.closed || now >= until ? 'done' : freezeNow ? 'frozen' : now < end ? 'active' : 'extra';
  return { t, start: t.start, end, extra, until, frozen, freezes, freezeNow, status };
}
const termBadge = sid => { const [l, c] = TSTAT[termInfo(sid).status]; return `<span class="badge ${c}">${l}</span>`; };
// Days of study since the start, frozen days left out.
function activeDays(info) {
  const now = today(); if (!info.start || now <= info.start) return 0;
  let n = dDiff(info.start, now);
  for (const f of info.freezes) { const a = f.from > info.start ? f.from : info.start, b = f.to < now ? f.to : now; if (b > a) n -= dDiff(a, b); }
  return Math.max(0, n);
}
const courseClosed = (u = me()) => u?.role === 'student' && termInfo(u.id).status === 'done';

/* ---------- lessons ---------- */
const reqEx = l => l.sections.flatMap(s => s.ex).filter(e => graded(e) && !e.hidden && !e.optional);
const reviewedK = k => { const a = S.answers[k], c = S.comments?.[k]; return !!(a && c && c.at >= a.at && c.verdict !== 'redo'); };
const LST = { new: ['Не начат', ''], work: ['В процессе', 'info'], check: ['На проверке', 'warn'], redo: ['На доработке', 'bad'], done: ['Завершен', 'ok'] };
function lessonStatus(c, cl, sid) {
  const l = lessonOf(cl.id); if (!l) return 'new';
  const ex = reqEx(l), finished = !!S.lessonCompletions?.[lessonCompletionKey(sid, c.id, cl.id)];
  if (!ex.length) return finished ? 'done' : 'new';
  if (isCold(c.id, cl.id)) { const s = coldSummary(sid, c.id, cl.id); return !s.done ? 'new' : s.done < ex.length ? 'work' : s.wait ? 'check' : 'done'; }
  let any = false, all = true, wait = false, redo = false;
  for (const e of ex) {
    const k = `${sid}|${c.id}|${e.id}`, a = S.answers[k];
    if (a && !a.partial) any = true;
    if (!answered(e, k)) { all = false; continue; }
    if (T[e.type].review) { if (a.redo) redo = true; else if (!reviewedK(k)) wait = true; }
  }
  return redo ? 'redo' : !any ? 'new' : !all ? 'work' : wait ? 'check' : 'done';
}
const lstBadge = st => `<span class="badge ${LST[st][1]}">${LST[st][0]}</span>`;

/* ---------- progress and lagging ---------- */
const DAY = 864e5;
// The answers of one student without going through everybody's: a page with 1000 students asks 1000 times in a row.
let BY_STUDENT = { map: new Map(), of: null, at: 0 };
function answersOf(sid) {
  if (BY_STUDENT.of !== S.answers || performance.now() - BY_STUDENT.at > 1000) {
    const map = new Map();
    for (const k in S.answers || {}) { const id = k.slice(0, k.indexOf('|')), list = map.get(id); if (list) list.push(k); else map.set(id, [k]); }
    BY_STUDENT = { map, of: S.answers, at: performance.now() };
  }
  return (BY_STUDENT.map.get(sid) || []).filter(k => S.answers[k]).map(k => [k, S.answers[k]]);
}
function studentProgress(sid) {
  const info = termInfo(sid), lessons = [];
  let total = 0, done = 0, due = 0, okN = 0, autoN = 0, last = 0, redoLate = 0;
  for (const c of S.classes.filter(x => x.students.includes(sid))) {
    const list = c.lessons.filter(cl => lessonOf(cl.id) && !closedFor(cl, sid));
    if (+c.perWeek > 0 && !info.none) due += Math.min(list.length, Math.floor(activeDays(info) * +c.perWeek / 7));
    for (const cl of list) { const st = lessonStatus(c, cl, sid); total++; if (st === 'check' || st === 'done') done++; lessons.push({ c, cl, st }); }
  }
  for (const [k, a] of answersOf(sid)) {
    last = Math.max(last, +a.at || 0);
    if (!a.partial && typeof a.ok === 'boolean') { autoN++; if (a.ok) okN++; }
    if (a.redo && workHours(S.comments?.[k]?.at || a.at) >= 48) redoLate++;
  }
  for (const [k, v] of Object.entries(S.lessonCompletions || {})) if (k.startsWith(sid + '|') && typeof v === 'number') last = Math.max(last, v);
  const behind = Math.max(0, due - done), reasons = [];
  if (info.status === 'active') {
    const from = last || (info.start ? dOf(info.start).getTime() : 0), idle = from ? Math.floor((Date.now() - from) / DAY) : 0;
    if (idle >= 3) reasons.push(last ? `Нет активности ${idle} дн.` : `Не начинал учиться ${idle} дн.`);
    if (behind >= 2) reasons.push(`Отстаёт от графика на ${behind} ур.`);
    if (redoLate) reasons.push(`Не исправил задания: ${redoLate}`);
  }
  return { info, lessons, total, done, due, behind, last, reasons, lag: reasons.length > 0,
    course: total ? Math.round(done / total * 100) : 0, plan: due ? Math.min(100, Math.round(done / due * 100)) : null, right: autoN ? Math.round(okN / autoN * 100) : null };
}

/* ---------- 48 hours without Sundays ---------- */
function workHours(from, to = Date.now()) {
  const Z = 5 * 3600e3; let a = +from + Z, ms = 0; const b = to + Z;   // the Almaty clock
  while (a < b) { const d = new Date(a), next = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1), end = Math.min(next, b); if (d.getUTCDay() !== 0) ms += end - a; a = end; }
  return ms / 3600e3;
}
function dueBadge(h) {
  if (h >= 48) return `<span class="badge bad">${I('alert', 's16')} Просрочено на ${Math.ceil(h - 48)} ч</span>`;
  if (h >= 36) return `<span class="badge bad">${I('clock', 's16')} Срочно: осталось ${Math.ceil(48 - h)} ч</span>`;
  if (h >= 24) return `<span class="badge warn">${I('clock', 's16')} Осталось ${Math.ceil(48 - h)} ч</span>`;
  return `<span class="badge">${I('clock', 's16')} Осталось ${Math.ceil(48 - h)} ч</span>`;
}
// Answers that need a manual check, in the groups of this person.
function reviewItems(u = me()) {
  const out = [];
  for (const c of myClasses(u)) for (const cl of c.lessons) {
    const l = lessonOf(cl.id); if (!l || isCold(c.id, cl.id)) continue;
    l.sections.forEach((sec, si) => sec.ex.forEach(ex => {
      if (!T[ex.type]?.review || ex.hidden) return;
      for (const sid of c.students) {
        const k = `${sid}|${c.id}|${ex.id}`, a = S.answers[k];
        if (!a?.review || a.partial) continue;
        const cm = S.comments?.[k];
        out.push({ c, l, si, ex, sid, a, cm, k, redo: !!a.redo, done: !a.redo && !!cm && cm.at >= a.at, h: workHours(a.at) });
      }
    }));
  }
  return out;
}
const reviewWaiting = (u = me()) => reviewItems(u).filter(x => !x.done && !x.redo).sort((a, b) => b.h - a.h);
const reviewLink = x => `#/t/view/${x.c.id}/${x.l.id}?as=${x.sid}&s=${x.si}`;

/* ---------- Review center ---------- */
function viewReview(q) {
  const all = reviewItems(), tab = ['late', 'redo', 'done'].includes(q.tab) ? q.tab : 'new';
  const wait = all.filter(x => !x.done && !x.redo).sort((a, b) => b.h - a.h);
  const lists = { new: wait, late: wait.filter(x => x.h >= 48), redo: all.filter(x => x.redo).sort((a, b) => b.a.at - a.a.at),
    done: all.filter(x => x.done).sort((a, b) => b.cm.at - a.cm.at).slice(0, 60) };
  const names = { new: 'Ждут проверки', late: 'Просрочены', redo: 'На доработке', done: 'Проверенные' };
  const admin = canEdit();
  const row = x => { const st = userById(x.sid);
    return `<a class="list-row rc-row" href="${reviewLink(x)}">${avatar(st, 'sm')}<div class="grow"><div class="b">${esc(st?.name || 'Студент')}</div><div class="meta">${esc(x.c.title)} · ${esc(x.l.title)} · ${esc(x.ex.title || T[x.ex.type].label)}${x.a.n > 1 ? ` · попытка ${x.a.n}` : ''}${admin && x.c.curator ? ` · куратор <span translate="no">${esc(curatorName(x.c))}</span>` : ''}</div></div>
      ${tab === 'done' ? `${x.cm.mark ? `<span class="badge ok">${x.cm.mark} / 5</span>` : ''}<span class="xs muted nowrap">${ago(x.cm.at)}</span>` : tab === 'redo' ? `<span class="badge bad">Ждём исправления</span><span class="xs muted nowrap">${ago(x.cm?.at || x.a.at)}</span>` : dueBadge(x.h)}${I('right', 's16')}</a>`; };
  return `${pageHead('Проверка заданий', 'Срок проверки — 48 часов без воскресений. Сначала самые срочные.')}
    <div class="row wrap gap-s mb">${Object.keys(names).map(k => `<a class="chip ${tab === k ? 'on' : ''}" href="#/t/review${k === 'new' ? '' : '?tab=' + k}">${names[k]} · ${lists[k].length}</a>`).join('')}</div>
    <div class="card">${lists[tab].length ? lists[tab].map(row).join('') : emptyBox('circleCheck', tab === 'new' ? 'Всё проверено' : 'Пусто', tab === 'new' ? 'Новые ответы появятся здесь.' : '')}</div>`;
}

/* ---------- dashboard on the home page ---------- */
function staffStudents(u = me()) { return [...new Set(myClasses(u).flatMap(c => c.students))].filter(id => userById(id)); }
function cabinetStats() {
  const ids = staffStudents(), prog = ids.map(id => ({ id, p: studentProgress(id) })), wait = reviewWaiting();
  const live = prog.filter(x => x.p.info.status !== 'done'), lag = live.filter(x => x.p.lag), late = wait.filter(x => x.h >= 48);
  const avg = live.length ? Math.round(live.reduce((n, x) => n + x.p.course, 0) / live.length) : 0;
  const stat = (href, ic, cls, k, v) => `<a class="stat" href="${href}"><div class="ibox ${cls}">${I(ic)}</div><div><div class="k">${k}</div><div class="v">${v}</div></div></a>`;
  const attention = [...late.slice(0, 4).map(x => `<a class="list-row" href="${reviewLink(x)}">${avatar(userById(x.sid), 'sm')}<div class="grow"><div class="small b">${esc(userById(x.sid)?.name)}</div><div class="xs muted">${esc(x.ex.title || T[x.ex.type].label)}</div></div>${dueBadge(x.h)}</a>`),
    ...lag.slice(0, 6).map(x => `<button class="list-row" data-act="st-card" data-id="${x.id}" style="width:100%;text-align:left">${avatar(userById(x.id), 'sm')}<div class="grow"><div class="small b">${esc(userById(x.id)?.name)}</div><div class="xs muted">${esc(x.p.reasons.join(' · '))}</div></div><span class="badge warn">Отстаёт</span></button>`)];
  return `<div class="grid g4 mb">${stat('#/t/students', 'users', 'indigo', 'Студенты', live.length)}${stat('#/t/review', 'listChecks', 'rose', 'На проверке', wait.length)}${stat('#/t/students?f=lag', 'alert', 'accent', 'Отстающие', lag.length)}${stat('#/t/students', 'target', '', 'Средний прогресс', avg + '%')}</div>
    ${attention.length ? `<div class="card mb"><div class="card-head"><h3>Требует внимания</h3><span class="badge bad">${late.length + lag.length}</span></div>${attention.join('')}</div>` : ''}`;
}

/* ---------- students page ---------- */
const SF = { all: 'Все', lag: 'Отстающие', frozen: 'На заморозке', extra: 'Дополнительный доступ', done: 'Завершившие обучение' };
function viewStudentsCab(q) {
  const classes = myClasses(), f = Object.hasOwn(SF, q.f) ? q.f : 'all', s = norm(q.q || '');
  const rows = staffStudents().map(id => ({ id, u: userById(id), p: studentProgress(id) }));
  const pick = x => f === 'all' ? x.p.info.status !== 'done' : f === 'lag' ? x.p.lag : x.p.info.status === f;
  const list = rows.filter(pick).filter(x => !s || norm(x.u.name).includes(s) || norm(x.u.email).includes(s))
    .sort((a, b) => (b.p.lag - a.p.lag) || a.u.name.localeCompare(b.u.name));
  const count = k => rows.filter(x => k === 'all' ? x.p.info.status !== 'done' : k === 'lag' ? x.p.lag : x.p.info.status === k).length;
  const row = x => { const cs = classes.filter(c => c.students.includes(x.id));
    return `<div class="list-row st-row">${avatar(x.u)}<div class="grow"><div class="row gap-s wrap"><span class="b">${esc(x.u.name)}</span>${termBadge(x.id)}${x.p.lag ? '<span class="badge warn">Отстаёт</span>' : ''}</div>
      <div class="meta">${x.u.email ? `<span translate="no">${esc(x.u.email)}</span> · ` : ''}${x.p.last ? `был(а) ${ago(x.p.last)}` : 'ещё не занимался'}${x.p.info.none && canEdit() ? ' · <span class="bad-t">нет даты начала</span>' : ''}</div>${x.p.lag ? `<div class="xs bad-t">${esc(x.p.reasons.join(' · '))}</div>` : ''}
      <div class="row gap-s mt-s st-bar"><div class="bar grow"><i style="width:${x.p.course}%"></i></div><span class="xs b nowrap">${x.p.course}%</span></div></div>
      <div class="row wrap gap-s">${cs.map(c => `<a class="badge brand" href="#/t/class/${c.id}">${esc(c.title)}</a>`).join('')}<button class="btn sm ghost" data-act="st-words" data-id="${x.id}">${I('translate', 's16')} Слова</button><button class="btn sm" data-act="st-card" data-id="${x.id}">Карточка</button></div></div>`; };
  return `${pageHead('Студенты', canEdit() ? 'Студенты всех курсов: статус, даты, прогресс и отставание.' : 'Студенты ваших групп: прогресс и отставание.', canEdit() && classes.length ? `<button class="btn primary" data-act="st-add">${I('plus', 's16')} Добавить студента</button>` : '')}
    <div class="row wrap gap-s mb">${Object.entries(SF).map(([k, l]) => `<a class="chip ${f === k ? 'on' : ''}" href="#/t/students${k === 'all' ? '' : '?f=' + k}">${l} · ${count(k)}</a>`).join('')}</div>
    <div class="search mb">${I('search')}<input class="input" id="st-q" type="search" placeholder="Имя или e-mail" value="${esc(q.q || '')}" aria-label="Поиск студента"></div>
    <div class="card">${list.length ? list.map(row).join('') : rows.length ? emptyBox('users', 'Никого нет', 'В этом списке пока никого.') : canEdit() ? emptyBox('users', 'Студентов пока нет', 'Добавьте студента по email — он сразу попадёт в выбранную группу.') : classes.length ? emptyBox('users', 'Студентов пока нет', 'Админ добавит студентов, и они появятся здесь.') : noGroupBox()}</div>`;
}
function studentsCabAfter() {
  const i = $('#st-q'); if (!i) return;
  i.oninput = () => { clearTimeout(i._t); i._t = setTimeout(() => { const r = route(); const p = new URLSearchParams(r.q); i.value ? p.set('q', i.value) : p.delete('q'); history.replaceState(null, '', '#/t/students' + (p.size ? '?' + p : '')); render(); const n = $('#st-q'); n?.focus(); n?.setSelectionRange(n.value.length, n.value.length); }, 250); };
}

/* ---------- the card of a student: dates (admin edits), progress, lessons ---------- */
const CARD = { id: null, draft: null };
function openStudentCard(id) {
  CARD.id = id; CARD.draft = structuredClone(termOf(id) || {}); CARD.draft.freezes ||= []; CARD.devices = null;
  if (LL_CLOUD && canEdit()) Cloud.devices(id).then(list => { if (CARD.id === id) { CARD.devices = list; const b = $('#stc-dev'); if (b) b.innerHTML = devicesHtml(); } }).catch(() => { });
  openModal('<div id="stc"></div>', 'lg', () => { CARD.id = null; });
  drawStudentCard();
}
function drawStudentCard() {
  const box = $('#stc'); if (!box) return;
  const id = CARD.id, u = userById(id), p = studentProgress(id), info = p.info, admin = canEdit(), d = CARD.draft;
  const num = (v, k, hint = '') => `<div class="stat" style="display:block"><div class="v">${v}</div><div class="s">${k}</div>${hint ? `<div class="xs muted">${hint}</div>` : ''}</div>`;
  const dates = info.none ? `<p class="small muted">Даты обучения не заданы${admin ? ': укажите дату начала ниже' : ''}.</p>`
    : `<div class="grid g2 cab-dates"><div><span class="xs muted">Начало</span><div class="b">${dShow(info.start)}</div></div><div><span class="xs muted">Конец курса</span><div class="b">${dShow(info.end)}</div></div>
      <div><span class="xs muted">Доступ до</span><div class="b">${dShow(info.until)}${info.t.until ? ' <span class="badge">продлён</span>' : ''}</div></div><div><span class="xs muted">Дней заморозки</span><div class="b">${info.frozen}</div></div></div>
      ${info.freezes.length ? `<div class="xs muted mt-s">Заморозки: ${info.freezes.map(f => `${dShow(f.from)} — ${dShow(f.to)}`).join('; ')}</div>` : ''}`;
  const groups = S.classes.filter(c => c.students.includes(id));
  const lessons = groups.map(c => `<h4 class="mt mb-s">${esc(c.title)}${+c.perWeek ? ` <span class="xs muted">· ${c.perWeek} ур. в неделю</span>` : ''}</h4>${p.lessons.filter(x => x.c === c).map(x => `<div class="row gap-s cab-lesson"><span class="grow small">${esc(lessonOf(x.cl.id).title)}</span>${lstBadge(x.st)}</div>`).join('') || '<p class="xs muted">Уроков нет</p>'}`).join('');
  const edit = !admin ? '<p class="xs muted mt">Даты и доступ меняет админ.</p>' : `<h3 class="mt-l mb-s">Даты и доступ</h3>
    <div class="grid g2"><label class="field"><span class="label">Дата начала</span><input class="input" type="date" id="stc-start" value="${esc(d.start || '')}"></label>
      <label class="field"><span class="label">Продлить доступ до</span><input class="input" type="date" id="stc-until" value="${esc(d.until || '')}"><span class="xs muted">Пусто — 4 + 1 месяц и дни заморозки</span></label></div>
    <div class="label mt-s">Заморозки</div>${d.freezes.map((f, i) => `<div class="row gap-s mb-s"><input class="input sm" type="date" data-fz="${i}" data-k="from" value="${esc(f.from || '')}" aria-label="Заморозка с"><span>—</span><input class="input sm" type="date" data-fz="${i}" data-k="to" value="${esc(f.to || '')}" aria-label="Возобновление"><button class="btn xs ghost" data-act="stc-fz-del" data-i="${i}" aria-label="Убрать заморозку">${I('trash', 's16')}</button></div>`).join('')}
    <button class="btn sm ghost" data-act="stc-fz-add">${I('plus', 's16')} Добавить заморозку</button>
    <h3 class="mt-l mb-s">Устройства</h3><div id="stc-dev">${devicesHtml()}</div>
    <div class="modal-actions">${d.closed ? `<button class="btn" data-act="stc-close" data-v="0">Восстановить доступ</button>` : info.none ? '' : `<button class="btn danger" data-act="stc-close" data-v="1">Закрыть доступ</button>`}<button class="btn primary" data-act="stc-save">Сохранить</button></div>`;
  box.innerHTML = `<div class="row gap-s wrap mb cab-head">${avatar(u)}<div class="grow"><h2 style="padding:0">${esc(u?.name || 'Студент')}</h2><div class="xs muted" translate="no">${esc(u?.email || '')}</div></div>${termBadge(id)}${p.lag ? '<span class="badge warn">Отстаёт</span>' : ''}</div>
    ${p.lag ? `<div class="cab-warn small mb">${I('alert', 's16')} ${esc(p.reasons.join(' · '))}</div>` : ''}
    <div class="grid g3 res-nums mb">${num(p.course + '%', 'прогресс курса', `${p.done} из ${p.total} уроков`)}${num(p.plan == null ? '—' : p.plan + '%', 'выполнение плана', p.plan == null ? 'нет графика' : `по графику ${p.due} ур.`)}${num(p.right == null ? '—' : p.right + '%', 'верных ответов')}</div>
    ${dates}<h3 class="mt-l">Уроки</h3>${lessons || '<p class="small muted">Студент не в группе.</p>'}${edit}`;
  $$('#stc [data-fz]').forEach(i => { i.onchange = () => { d.freezes[+i.dataset.fz][i.dataset.k] = i.value; }; });
  const st = $('#stc-start'), un = $('#stc-until');
  if (st) st.onchange = () => { d.start = st.value; };
  if (un) un.onchange = () => { d.until = un.value; };
}
async function saveTerm(term) {
  const id = CARD.id;
  if (term && !/^\d{4}-\d{2}-\d{2}$/.test(term.start || '')) { toast('Укажите дату начала'); return false; }
  if (term) { term.freezes = (term.freezes || []).filter(f => f.from || f.to); if (term.freezes.some(f => !f.from || !f.to || f.to <= f.from)) { toast('Заморозка: дата возобновления должна быть позже начала'); return false; } if (!term.until) delete term.until; if (!term.closed) delete term.closed; if (!term.freezes.length) delete term.freezes; }
  try {
    if (LL_CLOUD) await Cloud.termSave(id, term);
    if (term) termsAll()[id] = term; else delete termsAll()[id];
    if (!LL_CLOUD) save();
    return true;
  } catch (error) { toast(cloudError(error), 'err'); return false; }
}

// The devices a student is signed in on: two at most (20261221000050_two_devices.sql).
function devicesHtml() {
  const list = CARD.devices;
  if (!LL_CLOUD) return '<p class="xs muted">Устройства видны только в облачной версии.</p>';
  if (!list) return '<p class="xs muted">Загружаем…</p>';
  return `${list.length ? list.map(x => `<div class="row gap-s cab-lesson">${I('user', 's16')}<span class="grow small" translate="no">${esc(x.label || 'Устройство')}</span><span class="xs muted nowrap">вход ${ago(Date.parse(x.created))}</span></div>`).join('') : '<p class="xs muted">Сейчас студент не вошёл ни на одном устройстве.</p>'}
    <p class="xs muted mt-s">Одновременно — максимум два устройства: новый вход выводит самое раннее, а с него можно войти снова.</p>${list.length ? '<button class="btn sm ghost mt-s" data-act="stc-dev-reset">Сбросить устройства</button>' : ''}`;
}
const CABACT = {
  'stc-dev-reset': async el => {
    if (!confirm('Выйти на всех устройствах студента? Ему нужно будет войти заново.')) return;
    el.disabled = true;
    try { await Cloud.devicesReset(CARD.id); CARD.devices = []; const b = $('#stc-dev'); if (b) b.innerHTML = devicesHtml(); toast('Устройства сброшены', 'ok'); }
    catch (error) { toast(cloudError(error), 'err'); el.disabled = false; }
  },
  'st-card': el => openStudentCard(el.dataset.id),
  'stc-fz-add': () => { CARD.draft.freezes.push({ from: today(), to: dAdd(today(), 14) }); drawStudentCard(); },
  'stc-fz-del': el => { CARD.draft.freezes.splice(+el.dataset.i, 1); drawStudentCard(); },
  'stc-save': async el => { el.disabled = true; const ok = await saveTerm(structuredClone(CARD.draft)); el.disabled = false; if (ok) { toast('Даты сохранены', 'ok'); render(); drawStudentCard(); } },
  'stc-close': async el => {
    const close = el.dataset.v === '1', d = structuredClone(CARD.draft);
    if (close && !confirm('Закрыть доступ? Студент сможет войти, но не сможет открыть уроки. Все данные сохранятся.')) return;
    d.closed = close;
    // Restoring after the end: one more month from today, so the student is not closed again at once.
    if (!close && termInfo(CARD.id).until <= today()) d.until = dMonths(today(), 1);
    if (await saveTerm(d)) { CARD.draft = Object.assign({ freezes: [] }, structuredClone(termOf(CARD.id))); toast(close ? 'Доступ закрыт' : 'Доступ восстановлен', 'ok'); render(); drawStudentCard(); }
  },
  'ed-optional': el => { ED.ex.optional = !ED.ex.optional; if (!ED.ex.optional) delete ED.ex.optional; el.classList.toggle('on', !!ED.ex.optional); el.setAttribute('aria-checked', !!ED.ex.optional); },
  // The curator's verdict on a manual task: accept, return for rework, or accept and open the next answer.
  'cm-ok': el => sendVerdict(el, 'ok'),
  'cm-redo': el => sendVerdict(el, 'redo'),
  'cm-next': el => sendVerdict(el, 'ok', true),
  'cm-hist': el => openAttempts(kOf(el)),
};
async function sendVerdict(el, verdict, next = false) {
  const k = kOf(el), box = el.closest('.ex'), text = box.querySelector('[data-cm-input]').value.trim();
  const mark = Number(box.querySelector('[data-act="cm-mark"].on')?.dataset.n) || null;
  if (verdict === 'redo' && !text) { toast('Напишите, что исправить'); box.querySelector('[data-cm-input]').focus(); return; }
  const { ex } = REG[k], loc = lessonLoc(ex.id), [sid, cid, eid] = k.split('|');
  const name = ex.title || T[ex.type].label, link = loc ? `#/s/lesson/${cid}/${loc.lid}?s=${loc.si}` : '#/s/home';
  el.disabled = true;
  try {
    if (LL_CLOUD) S.comments[k] = await Cloud.comment(cid, eid, sid, text, mark, verdict);
    else { S.comments[k] = { text, at: Date.now(), by: me().id, verdict, ...(mark ? { mark } : {}) }; }
    const a = S.answers[k];
    if (a) { if (verdict === 'redo') a.redo = true; else delete a.redo; }
    if (!LL_CLOUD) save();
    notify(sid, verdict === 'redo' ? `Задание вернули на доработку: «${name}»` : `${mark ? `Оценка ${mark} из 5` : 'Задание принято'}: «${name}»`, link);
    toast(verdict === 'redo' ? 'Задание возвращено на доработку' : 'Задание принято', 'ok');
    const after = next && reviewWaiting().find(x => x.k !== k);
    if (after) location.hash = reviewLink(after); else if (next && partsLoading()) location.hash = '#/t/review'; else if (next) { toast('Все ответы проверены', 'ok'); location.hash = '#/t/review'; } else render();
  } catch (error) { toast(cloudError(error), 'err'); }
  finally { el.disabled = false; }
}
async function openAttempts(k) {
  const [sid, cid, eid] = k.split('|');
  openModal('<h2>Предыдущие попытки</h2><div id="att" class="mt"><span class="spinner"></span></div><div class="modal-actions"><button class="btn primary" data-act="modal-close">Закрыть</button></div>', 'lg');
  let list;
  try { list = LL_CLOUD ? await Cloud.attempts(cid, eid, sid) : []; } catch (error) { $('#att').textContent = cloudError(error); return; }
  const box = $('#att'); if (!box) return;
  const show = v => esc(v?.text || (v?.audio === REC_GONE ? 'Запись удалена по сроку хранения' : v?.audio ? 'Голосовой ответ' : v?.img ? 'Фото' : JSON.stringify(v || {})).slice(0, 2000));
  box.innerHTML = list.length ? list.map(x => `<div class="card mb-s"><div class="row gap-s"><b>Попытка ${x.n}</b><span class="xs muted">${ago(x.answer.at)}</span></div><p class="small mt-s pre">${show(x.answer.v)}</p>
    ${x.comment ? `<div class="t-comment mt-s"><div class="grow"><div class="who">${esc(userById(x.comment.by)?.name || 'Куратор')} ${x.comment.mark ? `<span class="badge">${x.comment.mark} / 5</span>` : ''}</div>${txt(x.comment.text || '')}</div></div>` : ''}</div>`).join('') : '<p class="muted">Других попыток нет.</p>';
}

/* ---------- deleting voice recordings by their age (admin, page «Команда»; 20261224000100_voice_cleanup.sql) ---------- */
const VOICE = { data: null, at: 0, busy: false };
async function voiceLoad() {
  if (VOICE.busy) return; VOICE.busy = true;
  try { VOICE.data = await Cloud.voiceAdmin(); VOICE.error = ''; } catch (error) { VOICE.error = cloudError(error); }
  VOICE.busy = false; VOICE.at = Date.now();
  const b = $('#voice-box'); if (b) b.innerHTML = voiceHtml();
}
const voiceSum = list => list.reduce((n, x) => n + x.n, 0);
function voiceRows(list, date) {
  const row = x => { const here = S.classes.some(c => c.students.includes(x.id)), name = esc(x.name || '—');
    return `<div class="list-row"><div class="grow">${here ? `<button class="btn ghost sm" data-act="st-card" data-id="${esc(x.id)}" translate="no">${name}</button>` : `<span class="small" translate="no">${name}</span>`}</div>
      ${date ? `<span class="xs muted"><span>Срок хранения до</span> <span translate="no">${dShow(x.due)}</span></span>` : ''}<span class="small"><span>Записей:</span> <b translate="no">${x.n}</b></span></div>`; };
  return list.length ? `<div class="scroll-x" style="max-height:260px;overflow-y:auto">${list.map(row).join('')}</div>` : '';
}
// One switch and one sentence; whose recordings, who has no start date and what was deleted before are behind «Подробнее».
function voiceHtml() {
  const d = VOICE.data, open = $('#voice-more')?.open;
  if (!d) return VOICE.error ? `<p class="small muted">${esc(VOICE.error)}</p>` : '<span class="spinner"></span>';
  const n = voiceSum(d.now), part = (title, body) => `<div class="label mt">${title}</div>${body}`;
  const say = d.on ? ['Записи удаляются сами через 3 месяца после конца курса.', n ? `Ждут удаления: ${n}.` : d.later.next ? `Следующее удаление: ${dShow(d.later.next)}` : '']
    : ['Сейчас все записи хранятся без срока.', n ? `Если включить, сразу удалятся старые записи: ${n}.` : 'Если включить, сейчас ничего не удалится: старых записей нет.'];
  return `<div class="row gap-s"><h2 class="grow" id="voice-title">Удалять старые голосовые</h2><span class="small muted">${d.on ? 'Включено' : 'Выключено'}</span>${sw(d.on, d.on ? 'voice-off' : 'voice-on', '', tr('Удалять старые голосовые'))}</div>
    <p class="mt-s">${say.filter(Boolean).map(x => `<span>${x}</span>`).join(' ')}</p>
    <details id="voice-more" class="mt-s" ${open ? 'open' : ''}><summary class="small b">Подробнее</summary>
      <p class="small muted mt-s">Удаляется только звук. Оценки, отзывы и письменные ответы остаются. Пока у студента открыт доступ, его записи не удаляются.</p>
      ${d.now.length ? part('Чьи записи удалятся', voiceRows(d.now, true)) : ''}
      ${d.nodate.length ? part('Нет даты начала, записи не удаляются', `<p class="xs muted mb-s">Откройте карточку студента и укажите дату начала.</p>${voiceRows(d.nodate)}`) : ''}
      ${d.log.length ? part('Последние удаления', d.log.map(x => `<div class="list-row"><span class="grow small" translate="no">${dShow(x.day)}</span><span class="small"><span>Записей:</span> <b translate="no">${x.files}</b></span></div>`).join('')) : ''}</details>`;
}
function voiceCard() {
  if (Date.now() - VOICE.at > 30000) setTimeout(voiceLoad);
  return `<div class="card mb" id="voice-box">${voiceHtml()}</div>`;
}
async function voiceSwitch(on) {
  try {
    await Cloud.voiceSet(on);
    toast(on ? 'Удаление включено' : 'Удаление выключено. Записи теперь хранятся без срока.', 'ok');
    if (on) await Cloud.voiceRun();
  } catch (error) { toast(cloudError(error), 'err'); }
  await voiceLoad();
}
async function voiceAsk() {
  await voiceLoad();   // the numbers in the question are the ones of this minute
  const d = VOICE.data; if (!d || VOICE.error) { toast(VOICE.error, 'err'); return; }
  const n = voiceSum(d.now);
  openModal(`<div class="ibox lg ${n ? 'rose' : ''} mb">${I(n ? 'alert' : 'info', 's24')}</div><h2>${n ? 'Удалить старые записи?' : 'Включить удаление?'}</h2>
    <p class="muted">${n ? `<span>Сразу удалятся записи: ${n}.</span> <span>Вернуть их нельзя.</span>` : '<span>Сейчас ничего не удалится.</span>'} <span>Дальше сайт будет сам удалять записи через 3 месяца после конца курса.</span></p>
    <div class="modal-actions"><button class="btn" data-act="modal-close">Отмена</button><button class="btn ${n ? 'danger' : 'primary'}" id="voice-ok">${n ? 'Включить и удалить' : 'Включить'}</button></div>`);
  $('#voice-ok').onclick = () => { closeModal(); voiceSwitch(true); };
}

/* The student whose access is over: can sign in, cannot open lessons. */
const viewCourseClosed = () => `${pageHead('Доступ к урокам закрыт', '')}<div class="card">${emptyBox('lock', 'Обучение завершено', 'Срок доступа к курсу закончился. Все ваши ответы сохранены. Чтобы продолжить, напишите куратору или админу.')}</div>`;
