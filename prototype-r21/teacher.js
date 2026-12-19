'use strict';
/* =========================================================
   Teacher side + shared lesson layout
   ========================================================= */
const cls_ = id => S.classes.find(c => c.id === id);
const lessonOf = id => S.lessons[id];
const matOf = id => S.materials.find(m => m.id === id);
const myClasses = (u = me()) => u.role === 'teacher' ? S.classes.filter(c => c.teacherId === u.id) : S.classes.filter(c => c.students.includes(u.id));
const TYPE_LABEL = { individual: 'Индивидуальный', group: 'Групповой' };
const TYPE_ICON = { individual: 'user', group: 'users' };
function findEx(lesson, exId) { for (const s of lesson.sections) { const i = s.ex.findIndex(e => e.id === exId); if (i >= 0) return { list: s.ex, i, sid: s.id }; } return null; }
function lessonLoc(exId) { for (const l of Object.values(S.lessons)) { const si = l.sections.findIndex(s => s.ex.some(e => e.id === exId)); if (si >= 0) return { lid: l.id, si }; } return null; }
const secList = (lesson, sid) => lesson.sections.find(s => s.id === sid)?.ex;
const coverEl = (c, size = '') => `<div class="cover ${size}" style="background:${c.color}">${I(c.type ? TYPE_ICON[c.type] : 'book')}</div>`;
let CUR_LESSON = null; const currentLessonId = () => CUR_LESSON;

const lessonCompletionKey = (sid, cid, lid) => `${sid}|${cid}|${lid}`;
/* Lessons without activity for 30 days come from the server as a summary only ("cold");
   their answers are loaded when the teacher opens the lesson (Cloud.loadLesson). */
const isCold = (cid, lid) => LL_CLOUD && (S.coldLessons || []).includes(`${cid}|${lid}`);

/* ---------- Final test and lesson order ----------
   Same rules as the server (supabase/migrations/20261209000100_final_test_gating.sql).
   A lesson of a class is 'closed', 'open' or 'auto' (opens once the previous lesson is passed).
   «Previous» skips lessons that are closed for this student: students cannot see or pass them, so an
   'auto' lesson right after a closed one would stay locked for ever. With no such lesson it is open.
   The previous lesson is passed when its final test reached the pass mark, or — with no final test —
   when the student completed it, or when the teacher marked it passed. */
const FINAL_TYPES = ['test', 'test_timed'];
const isFinalTest = ex => !!ex?.final && FINAL_TYPES.includes(ex.type);
const finalCount = ex => ex?.data?.qs?.length || 0;
const finalPass = ex => Math.min(Math.max(Math.round(+ex.pass) || Math.ceil(finalCount(ex) * 0.7), 1), Math.max(finalCount(ex), 1));
const finalTries = ex => Math.min(Math.max(Math.round(+ex.tries) || 3, 1), 5);
const finalExOf = l => l?.sections.flatMap(s => s.ex).find(isFinalTest) || null;
const lessonMode = cl => cl.mode || (cl.open ? 'open' : 'closed');
const LESSON_MODES = [['closed', 'lock', 'Закрыт'], ['open', 'eye', 'Открыт'], ['auto', 'sortList', 'По прогрессу']];
// Extra attempts the teacher gave: a map for the teacher, the student's own number from the server.
const extraTries = (cl, sid) => Math.max(0, Math.round(+(typeof cl?.extra === 'object' && cl.extra ? cl.extra[sid] : cl?.extra) || 0));
function finalStatus(cid, lid, sid) {
  const l = lessonOf(lid), ex = finalExOf(l); if (!ex) return null;
  const cl = cls_(cid)?.lessons.find(x => x.id === lid);
  // Only final-test attempts count (an answer sent before the test became final does not), as on the server.
  const raw = S.answers[`${sid}|${cid}|${ex.id}`], A = raw?.final ? raw : null;
  const total = finalCount(ex), pass = finalPass(ex), tries = finalTries(ex) + extraTries(cl, sid);
  const used = A?.attempts?.length || 0, best = Math.round(+A?.best) || 0;
  const passed = best >= pass;
  return { ex, total, pass, tries, used, best, passed, left: Math.max(0, tries - used), out: !passed && used >= tries };
}
function lessonPassedBy(c, cl, sid) {
  if (cl.passed) return true;
  const f = finalStatus(c.id, cl.id, sid);
  if (f) return f.passed;
  return Boolean(S.lessonCompletions?.[lessonCompletionKey(sid, c.id, cl.id)]);
}
// 'open' | 'locked' (waits for the previous lesson) | 'closed'
function lessonState(c, cl, sid) {
  if ('locked' in cl) return cl.open ? 'open' : cl.locked ? 'locked' : 'closed';  // a student's view from the server
  if ((cl.allow || []).includes(sid)) return 'open';
  const mode = lessonMode(cl);
  if (mode !== 'auto') return mode === 'open' ? 'open' : 'closed';
  const gate = gateLesson(c, cl, sid);
  return !gate || lessonPassedBy(c, gate, sid) ? 'open' : 'locked';
}
// Closed for this student: hidden by the teacher and not opened for them personally.
const closedFor = (cl, sid) => 'locked' in cl ? !cl.open && !cl.locked : !(cl.allow || []).includes(sid) && lessonMode(cl) === 'closed';
// The lesson an 'auto' lesson waits for: the nearest earlier lesson that is not closed for this student.
function gateLesson(c, cl, sid) {
  for (let j = c.lessons.indexOf(cl) - 1; j >= 0; j--) if (!closedFor(c.lessons[j], sid)) return c.lessons[j];
  return null;
}
const lessonOpenFor = (c, cl, sid) => lessonState(c, cl, sid) === 'open';
const coldSummary = (sid, cid, lid) => S.lessonSummary?.[`${sid}|${cid}|${lid}`] || { done: 0, wait: 0 };
function coldLessonList(u = me(), all = false) {
  const out = [];
  if (!LL_CLOUD || !S.coldLessons?.length) return out;
  for (const c of myClasses(u)) for (const cl of c.lessons) {
    const l = lessonOf(cl.id);
    if (!l || !isCold(c.id, cl.id)) continue;
    const sums = c.students.map(sid => coldSummary(sid, c.id, cl.id));
    const wait = sums.reduce((n, x) => n + x.wait, 0), done = sums.reduce((n, x) => n + x.done, 0);
    if (wait || (all && done)) out.push({ c, l, wait, done });
  }
  return out;
}
const coldWaiting = (u = me()) => coldLessonList(u).reduce((n, x) => n + x.wait, 0);
function lessonStats(lesson, sid, cid) {
  const ex = lesson.sections.flatMap(s => s.ex).filter(e => graded(e) && !e.hidden);
  const done = isCold(cid, lesson.id) ? Math.min(coldSummary(sid, cid, lesson.id).done, ex.length)
    : ex.filter(e => answered(e, `${sid}|${cid}|${e.id}`)).length;
  return { done, total: ex.length, pct: ex.length ? Math.floor(done / ex.length * 100) : 0, finished: Boolean(S.lessonCompletions?.[lessonCompletionKey(sid, cid, lesson.id)]) };
}
function sectionDone(sec, sid, cid) { const ex = sec.ex.filter(e => graded(e) && !e.hidden); return ex.length > 0 && ex.every(e => answered(e, `${sid}|${cid}|${e.id}`)); }
function nextLessonSection(lesson, sid, cid) {
  return Math.max(0, lesson.sections.findIndex(sec => sec.ex.some(ex => graded(ex) && !ex.hidden && !answered(ex, `${sid}|${cid}|${ex.id}`))));
}
function pendingAnswers(u = me(), all = false) {
  const out = [];
  for (const c of myClasses(u)) for (const cl of c.lessons) {
    const l = lessonOf(cl.id);
    if (!l || isCold(c.id, cl.id)) continue;
    l.sections.forEach((section, si) => section.ex.forEach(ex => {
      const type = T[ex.type];
      if (!type?.auto && !type?.review) return;
      for (const sid of c.students) {
        const k = `${sid}|${c.id}|${ex.id}`;
        const a = S.answers[k];
        if (!a || a.partial || (type.review && !a.review)) continue;
        const cm = S.comments[k];
        const commented = Boolean(cm && cm.at >= a.at);
        const waiting = !commented && (type.review || !a.ok);
        if (all || waiting) out.push({ c, l, si, ex, sid, a, cm, waiting, commented });
      }
    }));
  }
  return out.sort((x, y) => y.a.at - x.a.at);
}

/* ---------- answers inbox: one row per student, the details on the student's own page ---------- */
function studentAnswerRows(list, showAll) {
  const by = new Map();
  for (const p of list) { const x = by.get(p.sid) || { sid: p.sid, items: [], wait: 0, last: 0, classes: new Set() }; x.items.push(p); if (p.waiting) x.wait++; x.last = Math.max(x.last, p.a.at || 0); x.classes.add(p.c.title); by.set(p.sid, x); }
  return [...by.values()].sort((a, b) => (b.wait > 0) - (a.wait > 0) || b.last - a.last).map(x => {
    const st = userById(x.sid); if (!st) return '';
    const lessons = new Set(x.items.map(p => p.c.id + p.l.id)).size;
    return `<div class="list-row teacher-answer-row student-answer-row">${avatar(st)}<div class="grow"><div class="b">${esc(st.name)}</div><div class="meta">${esc([...x.classes].join(', '))} · ${lessons} ${plural(lessons, 'урок', 'урока', 'уроков')} · ${ago(x.last)}</div></div>${x.wait ? `<span class="badge warn">${I('msg')} ${x.wait} ждут комментария</span>` : `<span class="badge ok">${I('check')} Всё прокомментировано</span>`}${showAll ? `<span class="badge">${x.items.length} ${plural(x.items.length, 'ответ', 'ответа', 'ответов')}</span>` : ''}<a class="btn sm mobile-action ${x.wait ? 'primary' : ''}" href="#/t/home?tab=answers&st=${encodeURIComponent(x.sid)}${showAll ? '&f=all' : ''}">Открыть</a></div>`;
  }).join('');
}
function studentAnswersPage(u, q) {
  const st = userById(q.st), showAll = q.f === 'all';
  const back = `#/t/home?tab=answers${showAll ? '&f=all' : ''}`;
  if (!st) return `<a class="btn sm ghost mb" href="${back}">${I('left', 's16')} Все ученики</a>${emptyBox('users', 'Ученик не найден', 'Возможно, его убрали из класса.')}`;
  const all = pendingAnswers(u, true).filter(p => p.sid === st.id);
  const list = showAll ? all : all.filter(p => p.waiting);
  const wait = all.filter(p => p.waiting).length;
  const base = `#/t/home?tab=answers&st=${encodeURIComponent(st.id)}`;
  // Lessons in class order; inside a lesson the exercises in lesson order.
  const groups = [];
  for (const c of myClasses(u).filter(c => c.students.includes(st.id))) for (const cl of c.lessons) {
    const l = lessonOf(cl.id); if (!l) continue;
    const items = list.filter(p => p.c.id === c.id && p.l.id === l.id);
    const stats = lessonStats(l, st.id, c.id), fin = finalStatus(c.id, l.id, st.id);
    if (!items.length && !(showAll && stats.done)) continue;
    const order = new Map(); l.sections.forEach((sec, si) => sec.ex.forEach((ex, ei) => order.set(ex.id, si * 1000 + ei)));
    items.sort((a, b) => order.get(a.ex.id) - order.get(b.ex.id));
    groups.push({ c, l, items, stats, fin });
  }
  const done = groups.filter(g => g.stats.finished).length;
  const head = `<a class="btn sm ghost mb" href="${back}">${I('left', 's16')} Все ученики</a>
    <div class="card student-answers-head mb"><div class="row">${avatar(st)}<div class="grow"><h2 class="student-answers-name">${esc(st.name)}</h2><div class="meta">${wait ? `${wait} ждут комментария` : 'Всё прокомментировано'} · ${all.length} ${plural(all.length, 'ответ', 'ответа', 'ответов')} · Завершено уроков: ${done}</div></div></div>
    <div class="row wrap gap-s mt"><a class="chip ${!showAll ? 'on' : ''}" href="${base}">Ждут комментария · ${wait}</a><a class="chip ${showAll ? 'on' : ''}" href="${base}&f=all">Все ответы</a></div></div>`;
  if (!groups.length) return head + emptyBox('msg', showAll ? 'Ответов пока нет' : 'Всё прокомментировано', showAll ? 'Ответы появятся, как только ученик их отправит.' : 'Откройте «Все ответы», чтобы посмотреть остальные.');
  return head + groups.map(g => {
    const finBadge = g.fin ? `<span class="badge ${g.fin.passed ? 'ok' : g.fin.used ? 'warn' : ''}">${I('award')} Итоговый тест: ${g.fin.used ? `${g.fin.best} из ${g.fin.total}` : 'ещё не сдан'}</span>` : '';
    const rows = g.items.map(p => {
      const cm = p.cm && p.commented ? `<div class="xs muted answer-comment">${I('msg', 's16')} ${esc(p.cm.text.length > 90 ? p.cm.text.slice(0, 90) + '…' : p.cm.text)}</div>` : '';
      return `<div class="list-row teacher-answer-row"><span class="ibox sm">${I(T[p.ex.type].icon)}</span><div class="grow"><div class="b">${esc(p.ex.title || T[p.ex.type].label)}</div><div class="meta">${esc(g.l.sections[p.si]?.title || '')} · ${esc(T[p.ex.type].label)} · ${ago(p.a.at)}</div>${cm}</div>${answerScoreBadge(p.a, p.ex)}${p.waiting ? '<span class="badge warn">Ждёт комментария</span>' : p.commented ? `<span class="badge ok">${I('check')} Прокомментировано</span>` : ''}<a class="btn sm mobile-action ${p.waiting ? 'primary' : ''}" href="#/t/view/${g.c.id}/${g.l.id}?as=${st.id}&s=${p.si}">Открыть</a></div>`;
    }).join('');
    return `<div class="card mb"><div class="card-head"><div class="grow"><h3 style="margin:0">${esc(g.l.title)}</h3><div class="meta">${esc(g.c.title)} · ${g.stats.done} из ${g.stats.total} заданий${g.stats.finished ? ' · урок завершён' : ''}</div></div>${finBadge}<a class="btn sm" href="#/t/view/${g.c.id}/${g.l.id}?as=${st.id}">Весь урок ${I('right', 's16')}</a></div>${rows || '<p class="small muted">Новых ответов в этом уроке нет.</p>'}</div>`;
  }).join('');
}

/* ---------- shared lesson layout ---------- */
function lessonView({ lesson, sec, ctx, base, editable = false, top = '', asideTop = '', asideEnd = '' }) {
  CUR_LESSON = lesson.id;
  base = base + (base.includes('?') ? '&' : '?');
  const n = lesson.sections.length, idx = Math.min(Math.max(0, Math.trunc(Number(sec)) || 0), Math.max(0, n - 1));
  const s = lesson.sections[idx], list = s?.ex || [];
  const tools = editable ? (ex => `<span class="btn icon sm ghost drag-handle" data-drag data-l="${lesson.id}" aria-hidden="true" title="Перетащите, чтобы поменять порядок">${I('move')}</span><button class="btn icon sm ghost" data-act="ex-menu" data-l="${lesson.id}" data-e="${ex.id}" aria-label="Действия с упражнением" title="Действия">${I('more')}</button>`) : null;
  const who = ctx.mode === 'student' || ctx.mode === 'view' ? ctx.who : null;
  const atStudentEnd = ctx.mode === 'student' && idx === n - 1;
  const finished = atStudentEnd && lessonStats(lesson, ctx.who, ctx.cid).finished;
  const toc = `<nav class="toc" aria-label="Секции урока"><div class="toc-head toc-title">${I('list', 's16')} Секции урока</div><button class="toc-head toc-toggle" type="button" data-act="toc-toggle" aria-expanded="false">${I('list', 's16')} Секции урока</button>${lesson.sections.map((x, i) => { const done = who && sectionDone(x, who, ctx.cid); return `<a class="toc-item ${i === idx ? 'on' : ''} ${done && i !== idx ? 'done' : ''}" href="${base}s=${i}" ${i === idx ? 'aria-current="step"' : ''}><span class="n">${done && i !== idx ? I('check', 's16') : i + 1}</span><span class="grow">${esc(x.title)}</span>${x.minutes ? `<span class="toc-time">${x.minutes} мин</span>` : ''}</a>`; }).join('') || '<p class="small muted" style="padding:6px 10px">Секций пока нет</p>'}
    ${editable ? `<button class="toc-item" data-act="sec-add" data-l="${lesson.id}"><span class="n" style="border-style:dashed">${I('plus', 's16')}</span>Добавить секцию</button>` : ''}</nav>`;
  const body = `${top}<section class="lesson-card"><div class="lc-head"><span class="ex-num">${n ? idx + 1 : 0}</span><h2>${esc(s ? s.title : 'Пустой урок')}</h2>${s?.minutes ? `<span class="lesson-time">${I('clock', 's16')} ${s.minutes} мин</span>` : ''}${editable && s ? `<button class="btn icon sm ghost" data-act="sec-rename" data-l="${lesson.id}" data-s="${s.id}" aria-label="Переименовать секцию" title="Переименовать">${I('edit')}</button><button class="btn icon sm ghost" data-act="sec-del" data-l="${lesson.id}" data-s="${s.id}" aria-label="Удалить секцию" title="Удалить секцию">${I('trash')}</button>` : ''}</div>
    ${!s ? emptyBox('layers', 'В уроке нет секций', editable ? 'Добавьте первую секцию в оглавлении.' : 'Учитель ещё не наполнил урок.') : ''}
    ${renderExList(list, { ...ctx, tools }, String(idx + 1))}
    ${s && !list.filter(e => !e.hidden || ctx.teacher).length && !editable ? emptyBox('inbox', 'Здесь пока пусто', 'В этой секции нет упражнений.') : ''}
    ${editable && s ? `<a class="add-ex" href="#/t/templates/${lesson.id}/${s.id}">${I('plus')} Добавить упражнение</a>` : ''}
    ${atStudentEnd ? `<div class="lesson-end"><div class="lesson-end-icon">${I('trophy', 's24')}</div><div><h3>${finished ? 'Урок завершён' : 'Вы дошли до конца урока'}</h3><p>${finished ? 'Итоги можно посмотреть ещё раз.' : 'Завершите урок, чтобы посмотреть итоги.'}</p></div><button type="button" class="btn primary" data-act="lesson-finish">${finished ? 'Итоги урока' : 'Закончить урок'} ${I('right', 's16')}</button></div>` : ''}
    ${n ? `<div class="pager">${idx > 0 ? `<a class="btn" href="${base}s=${idx - 1}">${I('left', 's16')} Назад</a>` : ''}<span class="small b muted">${idx + 1} из ${n}</span><span class="grow"></span>${idx < n - 1 ? `<a class="btn primary" href="${base}s=${idx + 1}">Далее ${I('right', 's16')}</a>` : ''}</div>` : ''}
  </section>`;
  return `<div class="lesson-wrap"><div>${body}</div><aside class="lesson-aside ${asideEnd ? 'has-lion' : ''}">${asideTop}${toc}${asideEnd}</aside></div>`;
}

/* ---------- teacher: cabinet ---------- */
function viewTHome(q, inbox = false) {
  const u = me(), tab = q.tab || 'today', classes = myClasses(u), cids = classes.map(c => c.id);
  const pend = pendingAnswers(u), coldN = coldWaiting(u), pendN = pend.length + coldN;
  const students = [...new Set(classes.flatMap(c => c.students))].map(userById).filter(Boolean);
  const hour = new Date().getHours(); const hello = hour < 5 ? 'Доброй ночи' : hour < 12 ? 'Доброе утро' : hour < 18 ? 'Добрый день' : 'Добрый вечер';
  let body = '';
  if (tab === 'today') {
    body = `<div class="grid g4 mb"><a class="stat" href="#/t/classes"><div class="ibox">${I('cap')}</div><div><div class="k">Классы</div><div class="v">${classes.length}</div></div></a><a class="stat" href="#/t/students"><div class="ibox indigo">${I('users')}</div><div><div class="k">Ученики</div><div class="v">${students.length}</div></div></a><a class="stat" href="#/t/home?tab=answers"><div class="ibox rose">${I('msg')}</div><div><div class="k">Ждут комментария</div><div class="v">${pend.length}</div></div></a><a class="stat" href="#/t/materials"><div class="ibox accent">${I('book')}</div><div><div class="k">Материалы</div><div class="v">${S.materials.filter(m => m.ownerId === u.id).length}</div></div></a></div>
    <div class="grid teacher-overview">
      <div class="card teacher-class-card"><div class="card-head"><h2>Мои классы</h2><a class="btn sm ghost" href="#/t/classes">Все классы ${I('right', 's16')}</a></div>${classes.length ? classes.slice(0, 5).map(c => { const open = c.lessons.filter(x => lessonMode(x) !== 'closed' && lessonOf(x.id)); let sum = 0, n = 0; open.forEach(x => c.students.forEach(sid => { sum += lessonStats(lessonOf(x.id), sid, c.id).pct; n++; })); const pct = n ? Math.round(sum / n) : 0; const na = pend.filter(p => p.c.id === c.id).length; return `<div class="list-row mobile-summary">${coverEl(c)}<div class="grow"><div class="b">${esc(c.title)}</div><div class="meta">${c.students.length} ${plural(c.students.length, 'ученик', 'ученика', 'учеников')} · открыто ${open.length} из ${c.lessons.length} ${plural(c.lessons.length, 'урока', 'уроков', 'уроков')}</div></div><div class="mobile-meter"><div class="row gap-s">${na ? `<span class="badge warn">${I('msg')} ${na}</span>` : ''}<div class="bar grow"><i style="width:${pct}%"></i></div><span class="xs b">${pct}%</span></div></div><a class="btn sm mobile-action" href="#/t/class/${c.id}">Открыть</a></div>`; }).join('') : emptyBox('cap', 'Пока нет классов', 'Создайте класс и пригласите учеников по email.', `<button class="btn primary mt" data-act="class-new">${I('plus', 's16')} Новый класс</button>`)}</div>
      <div class="card"><div class="card-head"><h3>Новые ответы</h3>${pendN ? `<span class="badge bad">${pendN}</span>` : ''}</div>${pendN ? pend.slice(0, 4).map(p => { const st = userById(p.sid); return `<a class="row" style="padding:10px 0;border-bottom:1px solid var(--line)" href="#/t/view/${p.c.id}/${p.l.id}?as=${p.sid}&s=${p.si}">${avatar(st, 'sm')}<div class="grow"><div class="small b">${esc(st.name)}</div><div class="xs muted">${esc(p.ex.title || T[p.ex.type].label)} · ${ago(p.a.at)}</div></div>${I('right', 's16')}</a>`; }).join('') + `<a class="btn sm block mt" href="#/t/home?tab=answers">Все ответы</a>` : `<p class="small muted">Новых ответов нет. Здесь появятся ответы с ошибками и задания, которые нужно проверить вручную.</p>`}</div>
    </div>`;
  } else if (tab === 'answers' && q.st) {
    body = studentAnswersPage(u, q);
  } else if (tab === 'answers') {
    const showAll = q.f === 'all'; const list = pendingAnswers(u, showAll);
    body = `<div class="row wrap gap-s mb"><a class="chip ${!showAll ? 'on' : ''}" href="#/t/home?tab=answers">Ждут комментария · ${pendN}</a><a class="chip ${showAll ? 'on' : ''}" href="#/t/home?tab=answers&f=all">Все ответы</a></div>
      <p class="small muted mb">Ошибки в заданиях с автопроверкой и ответы на ручную проверку появляются сразу. В «Все ответы» видны и верные ответы.</p>
      <div class="card">${list.length ? studentAnswerRows(list, showAll) : (coldN || showAll && coldLessonList(u, true).length ? '' : emptyBox('msg', showAll ? 'Ответов пока нет' : 'Всё прокомментировано', 'Ответы появятся, как только ученики их отправят.'))}</div>
      ${coldLessonList(u, showAll).length ? `<div class="card mt"><div class="card-head"><h3>Давние уроки</h3></div><p class="small muted mb">В этих уроках больше 30 дней ничего не происходило. Ответы загрузятся, когда вы откроете урок.</p>${coldLessonList(u, showAll).map(x => `<div class="list-row"><div class="grow"><div class="b">${esc(x.l.title)}</div><div class="meta">${esc(x.c.title)} · ${x.done} ${plural(x.done, 'ответ', 'ответа', 'ответов')}</div></div>${x.wait ? `<span class="badge warn">${x.wait} ждут комментария</span>` : ''}<a class="btn sm mobile-action ${x.wait ? 'primary' : ''}" href="#/t/view/${x.c.id}/${x.l.id}">Открыть</a></div>`).join('')}</div>` : ''}`;
  } else {
    const rows = students.map(st => { const cs = classes.filter(c => c.students.includes(st.id)); let done = 0, total = 0; cs.forEach(c => c.lessons.filter(x => lessonOpenFor(c, x, st.id) && lessonOf(x.id)).forEach(x => { const s = lessonStats(lessonOf(x.id), st.id, c.id); done += s.done; total += s.total; })); const act = Object.keys(S.activity[st.id] || {}).sort().pop(); return { st, done, total, pct: total ? Math.round(done / total * 100) : 0, act }; });
    body = students.length ? `<div class="card" style="padding:8px 8px 0;overflow:auto"><table class="t"><thead><tr><th>Ученик</th><th style="width:34%">Прогресс по открытым урокам</th><th>Слов</th><th>Серия</th><th>Активность</th></tr></thead><tbody>${rows.map(r => `<tr><td><div class="row">${avatar(r.st, 'sm')}<span class="b">${esc(r.st.name)}</span></div></td><td><div class="row"><div class="bar grow"><i style="width:${r.pct}%"></i></div><span class="small b">${r.pct}%</span></div><div class="xs muted">${r.done} из ${r.total} заданий</div></td><td>${(S.words[r.st.id] || []).length}</td><td><span class="row gap-s">${I('flame', 's16')} ${streak(r.st.id)}</span></td><td class="small muted">${r.act ? fmtDate(r.act) : 'нет активности'}</td></tr>`).join('')}</tbody></table></div>` : emptyBox('users', 'Пока нет учеников', 'Пригласите учеников в класс — их прогресс появится здесь.');
  }
  if (inbox) return `${pageHead('Сообщения', 'Ответы учеников, которые ждут комментария, и вся переписка по заданиям.')}${body.replaceAll('#/t/home?tab=answers&', '#/t/messages?').replaceAll('#/t/home?tab=answers', '#/t/messages')}`;
  return `${heroBanner('#/t/classes', 'Открыть классы')}${quickRow()}
    <div class="page-head teacher-head"><div><h2>${hello}, ${esc(u.name.split(' ')[0])}</h2><p>Классы, ученики и новые ответы — на одной странице.</p></div><div class="actions"><button class="btn" data-act="class-new">${I('plus', 's16')} Новый класс</button><a class="btn primary" href="#/t/materials">${I('folder', 's16')} Материалы</a></div></div>
    <div class="tabs teacher-tabs" role="tablist">${[['today', 'home', 'Сегодня'], ['answers', 'msg', 'Ответы учеников'], ['progress', 'target', 'Прогресс']].map(([k, ic, l]) => `<a class="tab ${tab === k ? 'on' : ''}" href="#/t/home?tab=${k}" role="tab">${I(ic, 's16')} ${l}${k === 'answers' && pendN ? ` <span class="badge bad">${pendN}</span>` : ''}</a>`).join('')}</div>${body}`;
}

/* ---------- teacher: classes ---------- */
const CUI = { f: 'all', view: 'list', q: '' };
function viewClasses() {
  const list = myClasses().filter(c => (CUI.f === 'all' || c.type === CUI.f) && (!CUI.q || norm(c.title).includes(norm(CUI.q))));
  const meta = c => `<span class="badge">${I(TYPE_ICON[c.type])} ${TYPE_LABEL[c.type]}</span><span class="badge">${I('users')} ${c.students.length}</span><span class="badge">${I('book')} ${c.lessons.length} ${plural(c.lessons.length, 'урок', 'урока', 'уроков')}</span>`;
  return `${pageHead('Классы', 'Группы и индивидуальные занятия.', `<button class="btn primary" data-act="class-new">${I('plus', 's16')} Новый класс</button>`)}
    <div class="row wrap mb"><div class="search grow" style="min-width:220px">${I('search')}<input class="input" id="c-q" placeholder="Поиск классов" value="${esc(CUI.q)}" aria-label="Поиск классов"></div><div class="row wrap gap-s">${[['all', 'Все'], ['individual', 'Индивидуальные'], ['group', 'Групповые']].map(([k, l]) => `<button class="chip ${CUI.f === k ? 'on' : ''}" data-act="c-f" data-f="${k}">${l}</button>`).join('')}</div><div class="seg" role="group" aria-label="Вид"><button class="${CUI.view === 'list' ? 'on' : ''}" data-act="c-view" data-v="list" aria-label="Списком">${I('list', 's16')}</button><button class="${CUI.view === 'grid' ? 'on' : ''}" data-act="c-view" data-v="grid" aria-label="Плиткой">${I('grid', 's16')}</button></div></div>
    ${!list.length ? emptyBox('cap', CUI.q || CUI.f !== 'all' ? 'Ничего не нашлось' : 'Пока нет классов', 'Создайте первый класс и пригласите учеников по email.', `<button class="btn primary mt" data-act="class-new">${I('plus', 's16')} Новый класс</button>`) :
      CUI.view === 'list' ? list.map(c => `<div class="cls">${coverEl(c)}<div class="grow"><div class="b">${esc(c.title)}</div><div class="row wrap gap-s mt-s">${meta(c)}</div></div><a class="btn" href="#/t/class/${c.id}">Открыть ${I('right', 's16')}</a></div>`).join('')
        : `<div class="cls-grid">${list.map(c => `<a class="tile" href="#/t/class/${c.id}"><div class="art" style="background:${c.color}">${I(TYPE_ICON[c.type])}</div><div class="body"><div class="b">${esc(c.title)}</div><div class="row wrap gap-s">${meta(c)}</div></div></a>`).join('')}</div>`}`;
}
function classNewModal(step = 1, type = null) {
  if (step === 1) {
    openModal(`<h2>Новый класс</h2><p class="muted">Выберите формат занятий.</p><div class="col mt">
      <button class="opt" data-act="class-type" data-t="individual" style="padding:14px"><span class="ibox">${I('user')}</span><span class="grow"><span class="b">Индивидуальный</span><span class="small muted" style="display:block;font-weight:500">Личный класс для занятий один на один</span></span>${I('right')}</button>
      <button class="opt" data-act="class-type" data-t="group" style="padding:14px"><span class="ibox indigo">${I('users')}</span><span class="grow"><span class="b">Групповой</span><span class="small muted" style="display:block;font-weight:500">Группа учеников с общими уроками</span></span>${I('right')}</button></div>`);
    return;
  }
  const color = COLORS[Math.floor(Math.random() * COLORS.length)];
  openModal(`<h2 class="row"><button class="btn icon sm ghost" data-act="class-new" aria-label="Назад">${I('back')}</button>${TYPE_LABEL[type]} класс</h2><form id="cn"><div class="field mt"><label class="label" for="cn-t">Название</label><input class="input" id="cn-t" name="title" placeholder="Например, Английский A1 · утро" required autofocus></div>
    <div class="field"><span class="label">Цвет обложки</span><div class="row wrap gap-s">${COLORS.map(c => `<label><input type="radio" name="color" value="${c}" ${c === color ? 'checked' : ''} class="sr"><span class="color-dot" style="background:${c};display:block"></span></label>`).join('')}</div></div>
    <div class="modal-actions"><button type="button" class="btn" data-act="modal-close">Отмена</button><button class="btn primary">Создать класс</button></div></form>`);
  $('#cn').onsubmit = e => { e.preventDefault(); const f = e.target; const c = { id: uid('c'), teacherId: me().id, type, title: f.title.value.trim(), color: f.color.value, students: [], lessons: [], settings: { hideAnswers: false }, created: Date.now() }; S.classes.push(c); save(); closeModal(); location.hash = '#/t/class/' + c.id; toast('Класс создан', 'ok'); };
}

function viewClass(cid, q) {
  const c = cls_(cid); if (!c) return emptyBox('inbox', 'Класс не найден', 'Возможно, он был удалён.', '<a class="btn mt" href="#/t/classes">К классам</a>');
  const tab = q.tab || 'overview';
  const head = `${crumbs([['Классы', '#/t/classes'], [c.title]])}<div class="row gap-l mb">${coverEl(c, 'lg')}<div class="grow"><h1>${esc(c.title)}</h1><div class="row wrap gap-s mt-s"><span class="badge">${I(TYPE_ICON[c.type])} ${TYPE_LABEL[c.type]}</span><span class="badge">${I('users')} ${c.students.length} ${plural(c.students.length, 'ученик', 'ученика', 'учеников')}</span><span class="badge">${I('book')} ${c.lessons.length} ${plural(c.lessons.length, 'урок', 'урока', 'уроков')}</span></div></div></div>
    <div class="tabs" role="tablist">${[['overview', 'book', 'Уроки'], ['path', 'sortList', 'Путь'], ['students', 'users', 'Ученики'], ['settings', 'gear', 'Настройки']].map(([k, ic, l]) => `<a class="tab ${tab === k ? 'on' : ''}" href="#/t/class/${cid}?tab=${k}" role="tab">${I(ic, 's16')} ${l}</a>`).join('')}</div>`;
  let body = '';
  if (tab === 'overview') {
    body = `${!c.students.length ? `<div class="panel tint row mb"><div class="ibox" style="background:var(--surface)">${I('user')}</div><div class="grow"><div class="b">В классе пока нет учеников</div><div class="small muted">Добавьте ученика по email — он увидит открытые уроки у себя на главной.</div></div><a class="btn primary" href="#/t/class/${cid}?tab=students">Добавить ученика</a></div>` : ''}
    <div class="card"><div class="card-head"><h2>Уроки класса</h2><button class="btn sm" data-act="class-add-lessons" data-c="${cid}">${I('plus', 's16')} Добавить уроки</button></div>
    ${c.lessons.length ? `<div class="sort-list" data-kind="cls" data-id="${cid}">${c.lessons.map((cl, i) => {
      const l = lessonOf(cl.id); if (!l) return '';
      const st = c.students.map(sid => lessonStats(l, sid, cid)); const avg = st.length ? Math.round(st.reduce((a, b) => a + b.pct, 0) / st.length) : 0;
      const newAns = isCold(cid, cl.id) ? c.students.reduce((n, sid) => n + coldSummary(sid, cid, cl.id).wait, 0)
        : pendingAnswers().filter(p => p.c.id === cid && p.l.id === cl.id).length;
      const mode = lessonMode(cl), fx = finalExOf(l);
      const out = fx ? c.students.filter(sid => finalStatus(cid, cl.id, sid)?.out).length : 0;
      const opened = c.students.filter(sid => lessonOpenFor(c, cl, sid)).length;
      const mark = stageMark(c, cl.id);
      return `${mark === null ? '' : `<div class="path-stage" data-key="h:${cl.id}"><span class="xs muted">Раздел</span><span class="b" translate="no">${esc(mark || '—')}</span><button class="btn icon sm ghost" data-act="cl-stage" data-c="${cid}" data-l="${cl.id}" aria-label="Изменить раздел" title="Изменить раздел">${I('edit', 's16')}</button></div>`}<div class="lesson-row" data-key="l:${cl.id}"><span class="num ${cl.passed ? 'ok' : ''}">${cl.passed ? I('check', 's16') : i + 1}</span><div class="grow"><div class="b">${esc(l.title)}</div><div class="row wrap gap-s mt-s">${mode === 'auto' && c.students.length ? `<span class="badge">${I('users')} Открыт ${opened} из ${c.students.length}</span>` : ''}${fx ? `<span class="badge">${I('award')} Итоговый тест · от ${finalPass(fx)} из ${finalCount(fx)}</span>` : ''}${out ? `<span class="badge warn">${I('alert')} ${out} ${plural(out, 'ученик', 'ученика', 'учеников')} без попыток</span>` : ''}${opened && c.students.length ? `<span class="badge brand">Выполнено ${avg}%</span>` : ''}${newAns ? `<span class="badge warn">${I('msg')} ${newAns} ${plural(newAns, 'новый ответ', 'новых ответа', 'новых ответов')}</span>` : ''}${cl.passed ? `<span class="badge ok">${I('check')} Пройден</span>` : ''}</div><div class="seg lesson-mode mt-s" role="group" aria-label="Доступ к уроку">${LESSON_MODES.map(([m, ic, label]) => `<button class="${mode === m ? 'on' : ''}" data-act="cl-mode" data-m="${m}" data-c="${cid}" data-l="${cl.id}" aria-pressed="${mode === m}" title="${label}">${I(ic, 's16')}<span>${label}</span></button>`).join('')}</div></div>
        <a class="btn sm" href="#/t/view/${cid}/${cl.id}">${I('eye', 's16')} Ответы</a>
        <button class="btn icon sm ghost" data-act="cl-menu" data-c="${cid}" data-l="${cl.id}" aria-label="Действия с уроком">${I('more')}</button></div>`;
    }).join('')}</div>${c.lessons.length > 1 ? `<p class="hint mt">Чтобы изменить порядок, перетащите урок мышкой. На телефоне подержите палец на уроке и потяните.</p>` : ''}` : emptyBox('book', 'В классе пока нет уроков', 'Добавьте уроки из своих материалов.', `<button class="btn primary mt" data-act="class-add-lessons" data-c="${cid}">${I('plus', 's16')} Добавить уроки</button>`)}
    <p class="hint mt">«Открыт» — урок видят все ученики. «По прогрессу» — урок откроется ученику, когда он сдаст итоговый тест предыдущего урока (или завершит его, если теста нет). В меню урока — «Ученики и попытки»: открыть урок одному ученику или добавить попытки. В «Ответах» видно, что сделал каждый ученик.</p></div>`;
  } else if (tab === 'path') {
    body = classPathTeacher(c);
  } else if (tab === 'students') {
    body = `<div class="card"><div class="card-head"><h2>Ученики</h2><button class="btn sm" data-act="st-pick" data-c="${cid}">${I('users', 's16')} Из своих учеников</button><button class="btn sm primary" data-act="st-add" data-c="${cid}">${I('plus', 's16')} Добавить по email</button></div>
    ${c.students.length ? c.students.map(sid => { const st = userById(sid); let done = 0, total = 0; c.lessons.filter(x => lessonOpenFor(c, x, sid) && lessonOf(x.id)).forEach(x => { const s = lessonStats(lessonOf(x.id), sid, cid); done += s.done; total += s.total; }); const pct = total ? Math.round(done / total * 100) : 0; return `<div class="list-row mobile-summary">${avatar(st)}<div class="grow"><div class="b">${esc(st?.name)}</div><div class="meta">${esc(st?.email)}</div></div><div class="mobile-meter"><div class="row gap-s"><div class="bar grow"><i style="width:${pct}%"></i></div><span class="xs b">${pct}%</span></div><div class="xs muted">${done} из ${total} заданий</div></div><span class="badge" title="Слов в словаре">${I('translate')} ${(S.words[sid] || []).length}</span><button class="btn icon sm ghost mobile-action" data-act="st-remove" data-c="${cid}" data-s="${sid}" aria-label="Убрать из класса" title="Убрать из класса">${I('x')}</button></div>`; }).join('') : emptyBox('user', 'Учеников пока нет', 'Добавьте первого ученика по email.')}</div>`;
  } else {
    body = `<div class="form-cards" style="--w:640px"><div class="card"><form id="cs"><div class="field"><label class="label" for="cs-t">Название</label><input class="input" id="cs-t" name="title" value="${esc(c.title)}"></div>
      <div class="field"><label class="label" for="cs-ty">Формат</label><select class="input" id="cs-ty" name="type"><option value="individual" ${c.type === 'individual' ? 'selected' : ''}>Индивидуальный</option><option value="group" ${c.type === 'group' ? 'selected' : ''}>Групповой</option></select></div>
      <div class="field"><span class="label">Цвет обложки</span><div class="row wrap gap-s">${COLORS.map(x => `<label><input type="radio" name="color" value="${x}" ${c.color === x ? 'checked' : ''} class="sr"><span class="color-dot" style="background:${x};display:block"></span></label>`).join('')}</div></div>
      <div class="list-row mb"><div class="grow"><div class="b">Скрывать правильные ответы</div><div class="meta">Ученики не увидят правильные ответы, после отправки задания.</div></div>${sw(c.settings.hideAnswers, 'cs-hide', `data-c="${cid}"`, 'Скрывать правильные ответы')}</div>
      <button class="btn primary">Сохранить изменения</button></form></div>
      ${aiClassCard(c)}
      <div class="card"><h3 style="color:var(--bad)">Удаление класса</h3><p class="small muted mt-s">Класс, его ответы и комментарии удалятся навсегда. Уроки останутся в материалах.</p><button class="btn danger sm mt" data-act="class-del" data-c="${cid}">${I('trash', 's16')} Удалить класс</button></div></div>`;
  }
  return head + body;
}
function classAfter() {
  const f = $('#cs'); if (f) f.onsubmit = e => { e.preventDefault(); const c = cls_(route().parts[2]); c.title = f.title.value.trim() || c.title; c.type = f.type.value; c.color = f.color.value; save(); toast('Изменения сохранены', 'ok'); render(); };
  const q = $('#c-q'); if (q) q.oninput = () => { CUI.q = q.value; const p = q.selectionStart; render(); const q2 = $('#c-q'); q2.focus(); q2.setSelectionRange(p, p); };
}
/* Per student: is the lesson open, how the final test went; open it for one student or add attempts. */
function lessonPeopleModal(cid, lid) {
  const c = cls_(cid), cl = c?.lessons.find(x => x.id === lid), l = lessonOf(lid); if (!cl || !l) return;
  const fx = finalExOf(l), mode = lessonMode(cl);
  const rows = c.students.map(sid => {
    const st = userById(sid), state = lessonState(c, cl, sid), f = finalStatus(cid, lid, sid), allowed = (cl.allow || []).includes(sid);
    const access = state === 'open' ? `<span class="badge ok">${I('eye')} Открыт${allowed && mode !== 'open' ? ' вручную' : ''}</span>` : state === 'locked' ? `<span class="badge">${I('lock')} Ждёт предыдущий урок</span>` : `<span class="badge">${I('lock')} Закрыт</span>`;
    const test = !fx ? '' : !f.used ? `<span class="badge">Тест не начат</span>`
      : f.passed ? `<span class="badge ok">${I('check')} Сдан · ${f.best} из ${f.total}</span>`
      : f.out ? `<span class="badge warn">${I('alert')} Попытки закончились · ${f.best} из ${f.total}</span>`
      : `<span class="badge">Лучший ${f.best} из ${f.total} · осталось ${f.left} ${plural(f.left, 'попытка', 'попытки', 'попыток')}</span>`;
    const extra = extraTries(cl, sid);
    return `<div class="list-row mobile-summary">${avatar(st, 'sm')}<div class="grow"><div class="b">${esc(st?.name || 'Ученик')}</div><div class="row wrap gap-s mt-s">${access}${test}</div></div>
      ${fx ? `<div class="row gap-s"><button class="btn icon sm" data-act="cl-extra" data-d="-1" data-c="${cid}" data-l="${lid}" data-s="${sid}" aria-label="Убрать попытку" title="Убрать попытку" ${extra ? '' : 'disabled'}>${I('minus', 's16')}</button><span class="xs muted nowrap" title="Дополнительные попытки">доп. +${extra}</span><button class="btn icon sm" data-act="cl-extra" data-d="1" data-c="${cid}" data-l="${lid}" data-s="${sid}" aria-label="Добавить попытку" title="Добавить попытку">${I('plus', 's16')}</button></div>` : ''}
      ${mode !== 'open' ? `<button class="btn sm ${allowed ? '' : 'primary'}" data-act="cl-allow" data-c="${cid}" data-l="${lid}" data-s="${sid}">${allowed ? 'Закрыть для ученика' : 'Открыть ученику'}</button>` : ''}</div>`;
  }).join('');
  openModal(`<h2>${esc(l.title)}</h2><p class="small muted">${fx ? `Итоговый тест: проходной балл ${finalPass(fx)} из ${finalCount(fx)}, ${finalTries(fx)} ${plural(finalTries(fx), 'попытка', 'попытки', 'попыток')}. Засчитывается лучшая попытка.` : 'В уроке нет итогового теста: следующий урок «по прогрессу» откроется, когда ученик завершит этот.'}</p>
    <div class="mt" style="max-height:56vh;overflow:auto">${rows || emptyBox('users', 'В классе пока нет учеников', '')}</div>
    <div class="modal-actions"><button class="btn" data-act="modal-close">Готово</button></div>`, 'lg');
}
function addLessonsModal(cid) {
  const c = cls_(cid), mats = S.materials.filter(m => m.ownerId === me().id);
  openModal(`<h2>Добавить уроки</h2><p class="small muted">Отметьте уроки из своих материалов. Они появятся в классе закрытыми — откройте их, когда будете готовы.</p><div class="mt" style="max-height:52vh;overflow:auto">${mats.map(m => `<div class="sec-title">${esc(m.title)}</div>${m.lessons.map(lid => { const l = lessonOf(lid); const has = c.lessons.some(x => x.id === lid); return `<label class="list-row" style="cursor:pointer"><input type="checkbox" class="check" value="${lid}" ${has ? 'checked disabled' : ''}><span class="grow b">${esc(l.title)}</span>${has ? '<span class="badge">уже в классе</span>' : ''}</label>`; }).join('')}`).join('') || emptyBox('book', 'Нет материалов', 'Сначала создайте материал с уроками.', '<a class="btn primary mt" href="#/t/materials">К материалам</a>')}</div>
    <div class="modal-actions"><button class="btn" data-act="modal-close">Отмена</button><button class="btn primary" id="al-ok">Добавить</button></div>`);
  $('#al-ok').onclick = () => { const ids = $$('.modal input[type=checkbox]:checked:not(:disabled)').map(x => x.value); ids.forEach(id => c.lessons.push({ id, open: false, mode: 'closed', passed: null })); save(); closeModal(); render(); if (ids.length) toast(`Добавлено уроков: ${ids.length}`, 'ok'); };
}
function addStudentModal(cid) {
  openModal(`<h2>Добавить ученика</h2><p class="small muted">Введите почту, с которой ученик зарегистрировался на Level Line.</p><form id="as"><div class="field mt"><label class="label" for="as-e">Почта</label><input class="input" id="as-e" name="email" type="email" placeholder="student@example.com" required autofocus></div>
    ${cid ? '' : `<div class="field"><label class="label" for="as-c">Класс</label><select class="input" id="as-c" name="cid">${myClasses().map(c => `<option value="${c.id}">${esc(c.title)}</option>`).join('')}</select></div>`}
    <div class="modal-actions"><button type="button" class="btn" data-act="modal-close">Отмена</button><button class="btn primary">Добавить</button></div></form>`);
  $('#as').onsubmit = async e => {
    e.preventDefault(); const f = e.target; const email = f.email.value.trim(); const target = cid || f.cid?.value;
    const c = myClasses().find(item => item.id === target);
    if (!c) { toast('Выберите свой класс', 'err'); return; }
    if (LL_CLOUD) {
      const button = f.querySelector('button:not([type="button"])');
      if (button.disabled) return;
      button.disabled = true;
      try {
        const added = await Cloud.enroll(c.id, email);
        closeModal(); render();
        toast(added ? 'Ученик добавлен' : 'Ученик уже в этом классе', added ? 'ok' : '');
      } catch (error) { toast(cloudError(error), 'err'); }
      finally { button.disabled = false; }
      return;
    }
    const u = S.users.find(x => norm(x.email) === norm(email));
    if (!u) { toast('Ученик с такой почтой не найден. Попросите его сначала зарегистрироваться.', 'err'); return; }
    if (u.role !== 'student') { toast('Эта почта принадлежит учителю', 'err'); return; }
    if (c.students.includes(u.id)) { toast('Ученик уже в этом классе'); return; }
    c.students.push(u.id);
    notify(u.id, `Вас добавили в класс «${c.title}»`, '#/s/home');
    save(); closeModal(); render(); toast('Ученик добавлен', 'ok');
  };
}

/* ---------- teacher: students ---------- */
function viewStudents() {
  const classes = myClasses(); const ids = [...new Set(classes.flatMap(c => c.students))];
  return `${pageHead('Ученики', 'Все ваши ученики. Добавьте нового по email или откройте его класс.', `<button class="btn primary" data-act="st-add">${I('plus', 's16')} Добавить ученика</button>`)}
    <div class="card">${ids.length ? ids.map(id => { const u = userById(id); const cs = classes.filter(c => c.students.includes(id)); return `<div class="list-row">${avatar(u)}<div class="grow"><div class="b">${esc(u.name)}</div><div class="meta">${esc(u.email)}</div></div><div class="row wrap gap-s">${cs.map(c => `<a class="badge brand" href="#/t/class/${c.id}">${esc(c.title)}</a>`).join('')}</div><span class="badge" title="Дней подряд">${I('flame')} ${streak(id)}</span></div>`; }).join('') : emptyBox('users', 'Учеников пока нет', 'Добавьте ученика по email — он сразу попадёт в выбранный класс.')}</div>`;
}

/* ---------- teacher: materials ---------- */
function viewMaterials() {
  const mats = S.materials.filter(m => m.ownerId === me().id);
  return `${pageHead('Материалы', 'Ваша библиотека курсов и уроков. Один материал можно использовать в любом классе.', `<button class="btn primary" data-act="mat-new">${I('plus', 's16')} Создать материал</button>`)}
    ${mats.length ? `<div class="cls-grid">${mats.map(m => { const nEx = m.lessons.reduce((a, lid) => a + (lessonOf(lid)?.sections.reduce((x, s) => x + s.ex.length, 0) || 0), 0); return `<a class="tile" href="#/t/material/${m.id}"><div class="art" style="background:${m.color}">${I('bookOpen')}</div><div class="body"><div class="b">${esc(m.title)}</div><p class="small muted" style="display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">${esc(m.desc || 'Без описания')}</p><div class="foot-meta"><span>${m.lessons.length} ${plural(m.lessons.length, 'урок', 'урока', 'уроков')} · ${nEx} упражн.</span></div></div></a>`; }).join('')}</div>` : emptyBox('book', 'Пока нет материалов', 'Создайте материал и наполните его уроками — потом добавьте его в любой класс.', `<button class="btn primary mt" data-act="mat-new">${I('plus', 's16')} Создать материал</button>`)}`;
}
function matModal(m = null) {
  openModal(`<h2>${m ? 'Редактировать материал' : 'Новый материал'}</h2><form id="mf"><div class="field mt"><label class="label" for="mf-t">Название</label><input class="input" id="mf-t" name="title" value="${esc(m?.title || '')}" placeholder="Например, Английский A1" required autofocus></div><div class="field"><label class="label" for="mf-d">Описание</label><textarea class="input" id="mf-d" name="desc" rows="3" placeholder="О чём этот материал и для кого">${esc(m?.desc || '')}</textarea></div><div class="modal-actions"><button type="button" class="btn" data-act="modal-close">Отмена</button><button class="btn primary">${m ? 'Сохранить' : 'Создать'}</button></div></form>`);
  $('#mf').onsubmit = e => {
    e.preventDefault(); const f = e.target;
    if (m) { m.title = f.title.value; m.desc = f.desc.value; save(); closeModal(); render(); return; }
    const lid = uid('l'); const nm = { id: uid('m'), ownerId: me().id, title: f.title.value.trim(), desc: f.desc.value, lessons: [lid], color: COLORS[Math.floor(Math.random() * COLORS.length)], created: Date.now() };
    S.lessons[lid] = { id: lid, materialId: nm.id, title: 'Урок 1', sections: [{ id: uid('s'), title: 'Секция 1', ex: [] }] };
    S.materials.push(nm); save(); closeModal(); location.hash = '#/t/material/' + nm.id; toast('Материал создан', 'ok');
  };
}
function viewMaterial(mid) {
  const m = matOf(mid); if (!m) return emptyBox('book', 'Материал не найден', '', '<a class="btn mt" href="#/t/materials">К материалам</a>');
  return `${crumbs([['Материалы', '#/t/materials'], [m.title]])}
    <div class="row gap-l mb" style="align-items:flex-start"><div class="cover lg" style="background:${m.color}">${I('bookOpen')}</div><div class="grow"><h1>${esc(m.title)}</h1><p class="muted mt-s" style="max-width:640px">${esc(m.desc || 'Без описания')}</p><div class="row wrap mt"><button class="btn sm" data-act="mat-edit" data-m="${mid}">${I('edit', 's16')} Редактировать</button><button class="btn sm" data-act="mat-to-class" data-m="${mid}">${I('cap', 's16')} Добавить в класс</button><button class="btn sm ghost" data-act="mat-del" data-m="${mid}">${I('trash', 's16')} Удалить</button></div></div></div>
    <div class="card"><div class="card-head"><h2>Уроки</h2><button class="btn sm primary" data-act="les-add" data-m="${mid}">${I('plus', 's16')} Добавить урок</button></div>
    <div class="sort-list" data-kind="mat" data-id="${mid}">${m.lessons.map((lid, i) => { const l = lessonOf(lid); const nEx = l.sections.reduce((a, s) => a + s.ex.length, 0); return `<div class="lesson-row" data-key="l:${lid}"><span class="num">${i + 1}</span><div class="grow"><a class="b" href="#/t/lesson/${lid}" draggable="false">${esc(l.title)}</a>${l.level ? ` <span class="badge" translate="no">${esc(l.level)}</span>` : ''}<div class="meta">${l.sections.length} ${plural(l.sections.length, 'секция', 'секции', 'секций')} · ${nEx} ${plural(nEx, 'упражнение', 'упражнения', 'упражнений')}</div></div><button class="btn icon sm ghost" data-act="les-move" data-d="-1" data-m="${mid}" data-l="${lid}" ${i ? '' : 'disabled'} aria-label="Переместить выше" title="Переместить выше">${I('up')}</button><button class="btn icon sm ghost" data-act="les-move" data-d="1" data-m="${mid}" data-l="${lid}" ${i < m.lessons.length - 1 ? '' : 'disabled'} aria-label="Переместить ниже" title="Переместить ниже">${I('down')}</button><button class="btn icon sm ghost" data-act="les-rename" data-l="${lid}" aria-label="Переименовать" title="Переименовать">${I('edit')}</button><button class="btn icon sm ghost" data-act="les-del" data-m="${mid}" data-l="${lid}" aria-label="Удалить урок" title="Удалить">${I('trash')}</button><a class="btn sm" href="#/t/lesson/${lid}">Открыть редактор</a></div>`; }).join('')}</div>${m.lessons.length > 1 ? `<p class="hint mt">Чтобы изменить порядок, перетащите урок мышкой. На телефоне подержите палец на уроке и потяните.</p>` : ''}</div>`;
}

/* ---------- teacher: lesson editor ---------- */
const LUI = { answers: true };
function viewLessonEditor(lid, q) {
  const l = lessonOf(lid); if (!l) return emptyBox('book', 'Урок не найден', '');
  const m = matOf(l.materialId);
  const top = `${crumbs([['Материалы', '#/t/materials'], [m?.title || 'Материал', '#/t/material/' + m?.id], [l.title]])}<div class="page-head"><div class="row"><h1>${esc(l.title)}</h1><button class="btn icon sm ghost" data-act="les-rename" data-l="${lid}" aria-label="Переименовать урок">${I('edit')}</button></div><div class="actions"><button class="btn sm ${LUI.answers ? 'soft' : ''}" data-act="ans-toggle" aria-pressed="${LUI.answers}">${I(LUI.answers ? 'eye' : 'eyeoff', 's16')} Правильные ответы</button></div></div>${aiLessonLevel(l)}`;
  return top + lessonView({ lesson: l, sec: q.s ?? 0, ctx: { who: 'pv', cid: 'ed', mode: 'preview', teacher: true, showAns: LUI.answers }, base: `#/t/lesson/${lid}`, editable: true });
}
const MOCK = {
  gap_drag: '<div class="mk-row" style="justify-content:center"><span class="mk-w on">are</span><span class="mk-w">is</span></div><div class="mk-row" style="justify-content:center">You <span class="mk-gap"></span> great</div>',
  pic_drag: () => `<div class="col gap-s" style="align-items:center">${I('image', 's24')}<span class="mk-w on">cat</span></div>`,
  gap_input: '<div class="mk-row" style="justify-content:center">You <span class="mk-gap" style="border-color:var(--brand)"></span> amazing</div>',
  gap_select: '<div class="mk-row" style="justify-content:center">You <span class="mk-w">are ▾</span> amazing</div>',
  test: '<div style="width:100%" class="col gap-s"><div class="mk-row"><span class="mk-dot on"></span><span class="mk-line" style="width:70%;background:var(--brand)"></span></div><div class="mk-row"><span class="mk-dot"></span><span class="mk-line" style="width:55%"></span></div><div class="mk-row"><span class="mk-dot"></span><span class="mk-line" style="width:62%"></span></div></div>',
  truefalse: '<span class="mk-w on">True</span><span class="mk-w">False</span>',
  order_sentence: '<span class="mk-w">You</span><span class="mk-w on">are</span><span class="mk-w">great</span>',
  columns: '<div class="mk-row" style="align-items:stretch"><span class="mk-w" style="flex:1;height:44px">A</span><span class="mk-w" style="flex:1;height:44px">B</span></div>',
  order_text: '<div style="width:100%" class="col gap-s"><div class="mk-row">1 <span class="mk-line" style="flex:1"></span></div><div class="mk-row">2 <span class="mk-line" style="flex:1"></span></div><div class="mk-row">3 <span class="mk-line" style="flex:1"></span></div></div>',
  unscramble: '<span class="mk-w">S</span><span class="mk-w on">U</span><span class="mk-w">M</span><span class="mk-w">R</span>',
  match: '<div class="mk-row" style="justify-content:center"><span class="mk-w">cat</span><span style="border-top:2px dashed var(--indigo);width:26px"></span><span class="mk-w">кот</span></div>',
  image: () => I('image', 's24'), video: () => I('video', 's24'), audio: () => waveBars(14), voice: () => I('mic', 's24') + waveBars(8), essay: () => I('fileText', 's24'), photo: () => I('camera', 's24'), game: () => I('game', 's24'), words: () => I('translate', 's24'),
  note: '<div style="width:100%;border-radius:6px;background:#eef4fd;padding:8px;border-left:3px solid #2f6fd6" class="col gap-s"><span class="mk-line" style="width:50%;background:#2f6fd6;opacity:.5"></span><span class="mk-line" style="width:80%"></span></div>',
  link: () => `<span class="mk-w on">${I('link', 's16')} site.com</span>`,
  divider: '<div class="wavy" style="width:80%"></div>',
  test_timed: () => `<div class="col gap-s" style="width:100%"><div class="mk-row">${I('clock', 's16')}<span class="mk-line" style="flex:1;background:var(--brand)"></span></div><div class="mk-row"><span class="mk-dot on"></span><span class="mk-line" style="width:60%"></span></div><div class="mk-row"><span class="mk-dot"></span><span class="mk-line" style="width:48%"></span></div></div>`,
  video_quiz: () => `<div class="col gap-s" style="width:100%;align-items:center">${I('video', 's24')}<div class="mk-row" style="width:80%"><span class="mk-w on">0:20</span><span class="mk-line" style="flex:1"></span></div></div>`,
  pdf: () => I('fileText', 's24') + '<span class="mk-w">PDF</span>',
  diagram: () => `<div style="position:relative;width:70%;height:46px;border-radius:6px;background:var(--surface-2, #eef1f6)"><span class="mk-dot on" style="position:absolute;left:20%;top:30%"></span><span class="mk-dot on" style="position:absolute;left:65%;top:55%"></span></div>`,
  pic_input: () => `<div class="col gap-s" style="align-items:center">${I('image', 's24')}<span class="mk-gap" style="border-color:var(--brand)"></span></div>`,
  pic_select: () => `<div class="col gap-s" style="align-items:center">${I('image', 's24')}<span class="mk-w">cat ▾</span></div>`,
  wordwall: () => I('grid', 's24'), genially: () => I('layers', 's24'), quizlet: () => I('cards', 's24'), miro: () => I('board', 's24'), learningapps: () => I('puzzle', 's24'), islcollective: () => I('video', 's24'),
};
const mockOf = t => { const m = MOCK[t]; return typeof m === 'function' ? m() : (m || ''); };
function templatePicker(lid, sid) {
  const l = lessonOf(lid); if (!l) return emptyBox('book', 'Урок не найден', '');
  const back = `#/t/lesson/${lid}?s=${Math.max(0, l.sections.findIndex(s => s.id === sid))}`;
  return `<div class="ed-top"><a class="btn icon ghost" href="${back}" aria-label="Закрыть">${I('x')}</a><div class="grow"><div class="b">Новое упражнение</div><div class="xs muted">${esc(l.title)} · ${esc(l.sections.find(s => s.id === sid)?.title || '')}</div></div><div class="search" style="width:300px;max-width:45vw">${I('search')}<input class="input" id="tpl-q" placeholder="Поиск шаблона" aria-label="Поиск шаблона"></div></div>
    <div class="ed-body" style="max-width:1000px">${TEMPLATE_GROUPS.map(([g, types]) => `<div class="tpl-group" data-g><h5>${g}</h5><div class="tpl-grid">${types.map(t => { if (t.startsWith('@')) { const [name, ic] = t.slice(1).split('|'); return `<div class="tpl soon" data-name="${esc(name)}"><div class="mock">${I(ic, 's24')}</div><div class="name">${I(ic)} ${esc(name)} <span class="badge" style="margin-left:auto">скоро</span></div></div>`; } return `<a class="tpl" data-name="${esc(T[t].label)}" href="#/t/ex/${lid}/${sid}/${t}"><div class="mock">${mockOf(t)}</div><div class="name">${I(T[t].icon)} ${esc(T[t].label)}</div></a>`; }).join('')}</div></div>`).join('')}</div>`;
}
function templateAfter() { const q = $('#tpl-q'); if (!q) return; q.focus(); q.oninput = () => { const v = norm(q.value); $$('.tpl').forEach(t => t.classList.toggle('hide', !!v && !norm(t.dataset.name).includes(v))); $$('[data-g]').forEach(g => g.classList.toggle('hide', !g.querySelector('.tpl:not(.hide)'))); }; }

let ED = null;
function viewExEditor(parts) {
  const isNew = parts[1] === 'ex', lid = parts[2];
  const l = lessonOf(lid); if (!l) return emptyBox('book', 'Урок не найден', '');
  const key = parts.join('/');
  if (!ED || ED.key !== key) {
    if (isNew) { const type = parts[4]; if (!T[type]) return emptyBox('inbox', 'Неизвестный тип упражнения', ''); ED = { key, lid, sid: parts[3], isNew, ex: E(type, '', T[type].def()) }; }
    else { const f = findEx(l, parts[3]); if (!f) return emptyBox('inbox', 'Упражнение не найдено', ''); ED = { key, lid, sid: f.sid, isNew, ex: JSON.parse(JSON.stringify(f.list[f.i])) }; }
  }
  const ex = ED.ex, t = T[ex.type];
  const back = `#/t/lesson/${lid}?s=${Math.max(0, l.sections.findIndex(s => s.id === ED.sid))}`;
  return `<div class="ed-top"><a class="btn icon ghost" href="${back}" aria-label="Закрыть без сохранения">${I('x')}</a><div class="grow"><div class="b">${ED.isNew ? 'Новое упражнение' : 'Редактирование'}</div><div class="xs muted">${esc(l.title)}</div></div><label class="sr" for="ed-type">Тип упражнения</label><select class="input" id="ed-type" style="max-width:280px;height:38px">${Object.keys(T).map(k => `<option value="${k}" ${k === ex.type ? 'selected' : ''}>${esc(T[k].label)}</option>`).join('')}</select><button class="btn icon" data-act="ed-settings" aria-label="Настройки упражнения" title="Настройки">${I('gear')}</button><button class="btn primary" data-act="ed-save">${I('check', 's16')} Сохранить</button></div>
  <div class="ed-body"><div class="row mb"><div class="ibox lg">${I(t.icon, 's24')}</div><div><h2>${esc(t.label)}</h2><p class="small muted">${t.auto ? 'Проверяется автоматически' : t.review ? 'Ответ проверяете вы — в уроке, с комментарием' : t.game ? 'Игра на словах урока' : 'Учебный материал без проверки'}</p></div></div>
  <form id="ex-form" class="card" novalidate>
    ${t.noHead && ex.type !== 'note' ? '' : `<div class="field"><label class="label" for="ed-title">Заголовок</label><input class="input" id="ed-title" name="_title" value="${esc(ex.title)}" placeholder="Например, Write am, is or are"></div>`}
    ${t.editor(ex)}
    ${FINAL_TYPES.includes(ex.type) ? finalEditor(ex) : ''}
    <details ${ex.note ? 'open' : ''} class="mt"><summary class="btn sm ghost" style="width:auto;display:inline-flex">${I('pin', 's16')} Заметка для учителя</summary><textarea class="input mt-s" name="_note" rows="2" placeholder="Видите только вы: как провести упражнение, на что обратить внимание">${esc(ex.note)}</textarea></details>
    <div class="row mt" style="border-top:1px solid var(--line);padding-top:14px"><span class="small muted grow row gap-s">${ex.hidden ? I('eyeoff', 's16') + ' Скрыто от учеников · ' : ''}${t.auto ? 'Ответ отправляется сразу после автопроверки' : ''}</span><a class="btn" href="${back}">Отмена</a><button class="btn primary" data-act="ed-save">Сохранить</button></div>
  </form>
  <div class="preview-box"><div class="sec-title">${I('eye', 's16')} Так увидит ученик</div><div id="ex-preview"></div></div></div>`;
}
function edRead() {
  const f = $('#ex-form'); if (!f || !ED) return; ED.ex.data = T[ED.ex.type].read(f); ED.ex.note = f._note?.value || ''; if (f._title) ED.ex.title = f._title.value;
  if (f._final) {
    if (f._final.checked) { ED.ex.final = true; ED.ex.pass = Math.max(1, Math.round(+f._pass.value) || 1); ED.ex.tries = Math.min(5, Math.max(1, +f._tries.value || 3)); }
    else { delete ED.ex.final; delete ED.ex.pass; delete ED.ex.tries; }
  }
}
// Final test of the lesson: pass mark and number of attempts, set by the teacher.
function finalEditor(ex) {
  const n = finalCount(ex), on = !!ex.final, pass = on ? finalPass(ex) : Math.ceil(n * 0.7) || 1, tries = on ? finalTries(ex) : 3;
  return `<div class="panel tint mt"><label class="row gap-s" style="cursor:pointer"><input type="checkbox" class="check" name="_final" ${on ? 'checked' : ''} data-final-toggle><span class="grow"><span class="b row gap-s">${I('award', 's16')} Итоговый тест урока</span><span class="small muted" style="display:block">Результат этого теста решает, пройден ли урок. Ученик видит только свой балл, правильные ответы — после сдачи или когда попытки закончатся.</span></span></label>
    <div class="row wrap gap-l mt ${on ? '' : 'hide'}" data-final-fields style="align-items:flex-end"><div class="field" style="margin:0"><label class="label" for="ed-pass">Проходной балл</label><div class="row gap-s"><input class="input" id="ed-pass" name="_pass" type="number" min="1" max="${Math.max(n, 1)}" value="${pass}" style="width:90px"><span class="small muted">из ${n} ${plural(n, 'вопроса', 'вопросов', 'вопросов')}</span></div></div>
    <div class="field" style="margin:0"><label class="label" for="ed-tries">Сколько раз можно сдавать</label><select class="input" id="ed-tries" name="_tries" style="width:120px">${[1, 2, 3, 4, 5].map(v => `<option value="${v}" ${v === tries ? 'selected' : ''}>${v}</option>`).join('')}</select></div></div></div>`;
}
function edPreview() {
  const box = $('#ex-preview'); if (!box || !ED) return;
  const k = `pv|pre|${ED.ex.id}`; delete DR[k]; delete PV[k]; delete EDITING[k];
  box.innerHTML = renderEx({ ...ED.ex, hidden: false }, { who: 'pv', cid: 'pre', mode: 'preview', teacher: false }, '1');
  const gc = $('#gap-count'); if (gc && ED.ex.data.text != null) { const g = gapsOf(ED.ex.data.text); gc.textContent = `· ${g.length} ${plural(g.length, 'пропуск', 'пропуска', 'пропусков')}${g.filter(x => x.hint).length ? `, ${g.filter(x => x.hint).length} с подсказкой` : ''}`; }
}
function exEditorAfter() {
  const f = $('#ex-form'); if (!f) return;
  // Enter in a field must not press «Сохранить» or «Отмена»: only real clicks do.
  f.querySelectorAll('button:not([type])').forEach(b => { b.type = 'button'; });
  edPreview();
  let tm; f.oninput = () => { clearTimeout(tm); tm = setTimeout(() => { edRead(); edPreview(); }, 160); };
  f.onchange = async e => {
    if (e.target.dataset.finalToggle != null) { $('[data-final-fields]', f)?.classList.toggle('hide', !e.target.checked); edRead(); edPreview(); return; }
    if (ED?.ex.type === 'diagram' && e.target.name === 'url') { edRead(); render(); return; }
    if (e.target.dataset.uploadAudio != null) {
      const file = e.target.files[0]; if (!file) return;
      if (!file.type.startsWith('audio/')) { toast('Это не аудиофайл', 'err'); return; }
      const max = LL_CLOUD ? MEDIA_MAX : AUDIO_MAX;
      if (file.size > max) { toast(`Файл ${(file.size / 1048576).toFixed(1)} МБ — можно до ${max / 1048576} МБ`, 'err'); e.target.value = ''; return; }
      toast('Загружаем аудио…');
      try { f.src.value = await storeFile('lesson-media', file, 'mp3'); }
      catch (error) { toast('Не удалось загрузить аудио: ' + cloudError(error), 'err'); render(); return; }
      f.fname.value = file.name; f.url.value = ''; edRead(); render(); toast('Аудио загружено', 'ok'); return;
    }
    if (e.target.dataset.uploadPics != null) {
      edRead();
      const ex = ED.ex, free = PIC_MAX - ex.data.items.length, files = [...e.target.files].filter(x => x.type.startsWith('image/'));
      if (!files.length) { toast('Это не картинка', 'err'); return; }
      if (files.length > free) toast(`Картинок может быть не больше ${PIC_MAX}`, 'err');
      else if (LL_CLOUD) toast('Загружаем картинки…');
      try {
        for (const file of files.slice(0, Math.max(0, free))) {
          const data = file.type === 'image/gif' && file.size < MEDIA_MAX ? null : await readImage(file, 800);
          const img = LL_CLOUD ? await Cloud.upload('lesson-media', data ? await dataUrlBlob(data) : file, data ? 'jpg' : 'gif') : (data || await storeFile('lesson-media', file, 'gif'));
          if (ED?.ex.id !== ex.id || !f.isConnected) return;
          // Words typed while a picture was uploading are kept.
          edRead(); ED.ex.data.items.push({ img, w: '' }); f.items.value = JSON.stringify(ED.ex.data.items);
        }
        render(); $$('.pic-w').find(el => !el.value)?.focus();
      } catch (err) { if (ED?.ex.id === ex.id) render(); toast(err?.code ? 'Не удалось загрузить картинку: ' + cloudError(err) : 'Не удалось прочитать файл', 'err'); }
      return;
    }
    if (e.target.dataset.upload) {
      const file = e.target.files[0]; if (!file) return;
      if (!file.type.startsWith('image/')) { toast('Это не картинка', 'err'); e.target.value = ''; return; }
      try {
        const data = file.type === 'image/gif' && file.size < MEDIA_MAX ? null : await readImage(file, 1600);
        if (LL_CLOUD) toast('Загружаем картинку…');
        f[e.target.dataset.upload].value = LL_CLOUD ? await Cloud.upload('lesson-media', data ? await dataUrlBlob(data) : file, data ? 'jpg' : 'gif') : (data || await storeFile('lesson-media', file, 'gif'));
        if (f.url) f.url.value = ''; edRead(); render(); toast('Картинка загружена', 'ok');
      } catch (err) { toast(err?.code ? 'Не удалось загрузить картинку: ' + cloudError(err) : 'Не удалось прочитать файл', 'err'); }
    }
    else if (e.target.dataset.uploadPdf != null) {
      const file = e.target.files[0]; if (!file) return;
      if (file.type !== 'application/pdf') { toast('Нужен файл PDF', 'err'); e.target.value = ''; return; }
      const max = LL_CLOUD ? MEDIA_MAX : AUDIO_MAX;
      if (file.size > max) { toast(`Файл ${(file.size / 1048576).toFixed(1)} МБ — можно до ${max / 1048576} МБ`, 'err'); e.target.value = ''; return; }
      toast('Загружаем PDF…');
      try { f.file.value = await storeFile('lesson-media', file, 'pdf'); f.fname.value = file.name; f.url.value = ''; edRead(); render(); toast('PDF загружен', 'ok'); }
      catch (err) { toast('Не удалось загрузить PDF: ' + cloudError(err), 'err'); }
    }
    else if (e.target.dataset.uploadVideo != null) {
      const file = e.target.files[0]; if (!file) return;
      if (!/^video\/(mp4|webm|quicktime)$/.test(file.type)) { toast('Нужен видеофайл mp4, webm или mov', 'err'); e.target.value = ''; return; }
      if (file.size > MEDIA_MAX) { toast(`Видео ${(file.size / 1048576).toFixed(1)} МБ — можно до 50 МБ. Для длинных видео вставьте ссылку на YouTube.`, 'err'); e.target.value = ''; return; }
      toast('Загружаем видео… Это может занять минуту.');
      try { f.url.value = await Cloud.upload('lesson-media', file, 'mp4'); edRead(); render(); toast('Видео загружено', 'ok'); }
      catch (err) { toast('Не удалось загрузить видео: ' + cloudError(err), 'err'); }
    }
    else { edRead(); edPreview(); }
  };
  $('#ed-type').onchange = e => { const type = e.target.value; edRead(); const same = PIC_TYPES.includes(type) && PIC_TYPES.includes(ED.ex.type); ED.ex = { ...ED.ex, type, data: same ? ED.ex.data : T[type].def() }; render(); };
}
function edSettingsModal() {
  edRead(); const ex = ED.ex;
  openModal(`<h2>Настройки упражнения</h2><div class="list-row mt"><div class="ibox">${I('eyeoff')}</div><div class="grow"><div class="b">Скрыть от учеников</div><div class="meta">Ученики не увидят это упражнение. Удобно для заметок и запасных заданий.</div></div>${sw(ex.hidden, 'ed-hidden', '', 'Скрыть от учеников')}</div>
    <div class="modal-actions"><button class="btn primary" id="ed-ok">Готово</button></div>`);
  $('#ed-ok').onclick = () => { closeModal(); render(); };
}
function edSave() {
  edRead(); const ex = ED.ex, l = lessonOf(ED.lid);
  if (ex.type.startsWith('gap') && !gapsOf(ex.data.text).length) { toast('Добавьте хотя бы один пропуск в квадратных скобках', 'err'); return; }
  if (PIC_TYPES.includes(ex.type) && ex.data.items.length < (ex.type === 'pic_input' ? 1 : 2)) { toast(ex.type === 'pic_input' ? 'Добавьте картинку' : 'Добавьте хотя бы две картинки', 'err'); return; }
  if (PIC_TYPES.includes(ex.type) && ex.data.items.some(x => !String(x.w || '').split('/')[0].trim())) { toast('Напишите слово к каждой картинке', 'err'); return; }
  if (['test', 'test_timed', 'video_quiz'].includes(ex.type) && ex.data.qs.some(q => !q.opts.some(o => o.c))) { toast('В каждом вопросе отметьте правильный ответ', 'err'); return; }
  if (['test', 'test_timed', 'video_quiz'].includes(ex.type) && ex.data.qs.some(q => !String(q.q || '').trim() || q.opts.some(o => !String(o.t || '').trim()))) { toast('Заполните текст каждого вопроса и всех вариантов', 'err'); return; }
  const need = { image: [ex.data.url, 'Добавьте картинку: ссылку или файл'], video: [ex.data.url, 'Добавьте ссылку на видео или загрузите файл'],
    audio: [ex.data.src, 'Загрузите аудиофайл или вставьте ссылку'], pdf: [ex.data.url, 'Загрузите PDF или вставьте ссылку'],
    video_quiz: [ex.data.url, 'Добавьте ссылку на видео'], diagram: [ex.data.img, 'Добавьте картинку'],
    wordwall: [ex.data.code, 'Вставьте ссылку или код Wordwall'], genially: [ex.data.code, 'Вставьте ссылку или код Genially'],
    quizlet: [ex.data.code, 'Вставьте ссылку на Quizlet'], miro: [ex.data.code, 'Вставьте ссылку на доску Miro'], learningapps: [ex.data.code, 'Вставьте ссылку на LearningApps'], islcollective: [ex.data.code, 'Вставьте ссылку на iSLCollective'] }[ex.type];
  if (need && !String(need[0] || '').trim()) { toast(need[1], 'err'); return; }
  if (EMBED_TYPES.includes(ex.type) && !embedFrom(ex.data.code, T[ex.type].hosts)) { toast(`Ссылка не похожа на ${T[ex.type].label}. Проверьте адрес`, 'err'); return; }
  if (ex.type === 'video_quiz' && !ytId(ex.data.url) && !/^(https:|blob:|data:)/.test(ex.data.url)) { toast('Ссылка на видео должна начинаться с https://', 'err'); return; }
  if (ex.type === 'diagram' && !ex.data.points.length) { toast('Нажмите на картинку, чтобы поставить хотя бы одну точку', 'err'); return; }
  if (ex.type === 'diagram' && ex.data.points.some(p => !String(p.a || '').trim())) { toast('Напишите правильную подпись для каждой точки', 'err'); return; }
  if (ex.type === 'game' && ex.data.words.length < 2) { toast('Добавьте минимум 2 слова для игры', 'err'); return; }
  if (ex.final && FINAL_TYPES.includes(ex.type)) {
    if (+ex.pass > finalCount(ex)) { toast(`Проходной балл не может быть больше ${finalCount(ex)}`, 'err'); return; }
    // One final test per lesson: the new one replaces the old.
    l.sections.forEach(sec => sec.ex.forEach(other => { if (other.id !== ex.id && other.final) { delete other.final; delete other.pass; delete other.tries; } }));
  } else { delete ex.final; delete ex.pass; delete ex.tries; }
  if (ED.isNew) secList(l, ED.sid).push(ex); else { const f = findEx(l, ex.id); f.list[f.i] = ex; }
  Object.keys(DR).forEach(k => k.endsWith('|' + ex.id) && delete DR[k]);
  save(); const back = `#/t/lesson/${ED.lid}?s=${Math.max(0, l.sections.findIndex(s => s.id === ED.sid))}`; ED = null; location.hash = back; toast('Упражнение сохранено', 'ok');
}
function exMenu(btn) {
  const l = lessonOf(btn.dataset.l), f = findEx(l, btn.dataset.e), ex = f.list[f.i];
  openMenu(btn, [
    { icon: 'edit', label: 'Редактировать', do: () => location.hash = `#/t/exedit/${l.id}/${ex.id}` },
    { icon: ex.hidden ? 'eye' : 'eyeoff', label: ex.hidden ? 'Показать ученикам' : 'Скрыть от учеников', do: () => { ex.hidden = !ex.hidden; save(); render(); } },
    { icon: 'up', label: 'Переместить выше', do: () => { if (f.i > 0) { [f.list[f.i - 1], f.list[f.i]] = [f.list[f.i], f.list[f.i - 1]]; save(); render(); } } },
    { icon: 'down', label: 'Переместить ниже', do: () => { if (f.i < f.list.length - 1) { [f.list[f.i + 1], f.list[f.i]] = [f.list[f.i], f.list[f.i + 1]]; save(); render(); } } },
    { icon: 'copy', label: 'Дублировать', do: () => { f.list.splice(f.i + 1, 0, { ...JSON.parse(JSON.stringify(ex)), id: uid('e') }); save(); render(); toast('Копия добавлена'); } },
    { icon: 'copy', label: 'Копировать в другой урок…', do: () => copyExModal(l, ex) },
    { icon: 'fwd', label: 'В другую секцию…', do: () => moveExModal(l, ex) },
    { icon: 'refresh', label: 'Сбросить мои ответы', do: () => { Object.keys(PV).forEach(k => k.endsWith(ex.id) && delete PV[k]); Object.keys(DR).forEach(k => k.endsWith(ex.id) && delete DR[k]); render(); } },
    '-',
    { icon: 'trash', label: 'Удалить упражнение', red: true, do: () => confirmBox('Удалить упражнение?', 'Ответы учеников на него тоже пропадут.', 'Удалить', () => { f.list.splice(f.i, 1); save(); render(); toast('Упражнение удалено'); }) },
  ]);
}
/* A copy in another lesson of the teacher: its own id, so the answers to the two never mix. */
function copyExModal(from, ex) {
  const mats = S.materials.filter(m => m.ownerId === me().id).map(m => ({ m, ls: m.lessons.map(lessonOf).filter(l => l && l.id !== from.id && l.sections.length) })).filter(x => x.ls.length);
  if (!mats.length) { toast('Других уроков пока нет', 'err'); return; }
  openModal(`<h2>Копировать в другой урок</h2><form id="cpf"><div class="field mt"><label class="label" for="cp-l">Урок</label><select class="input" id="cp-l" translate="no">${mats.map(({ m, ls }) => `<optgroup label="${esc(m.title)}">${ls.map(l => `<option value="${l.id}" ${l.materialId === from.materialId && l === mats.find(x => x.m.id === from.materialId)?.ls[0] ? 'selected' : ''}>${esc(l.title)}</option>`).join('')}</optgroup>`).join('')}</select></div>
    <div class="field"><label class="label" for="cp-s">Раздел</label><select class="input" id="cp-s" translate="no"></select><div class="hint">Копия встанет в конец раздела. Это упражнение останется на месте.</div></div>
    <div class="modal-actions"><button type="button" class="btn" data-act="modal-close">Отмена</button><button class="btn primary">Копировать</button></div></form>`);
  const lesson = $('#cp-l'), section = $('#cp-s');
  const fill = () => { section.innerHTML = lessonOf(lesson.value).sections.map((s, i) => `<option value="${s.id}">${i + 1}. ${esc(s.title)}</option>`).join(''); };
  fill(); lesson.onchange = fill;
  $('#cpf').onsubmit = e => {
    e.preventDefault(); const to = lessonOf(lesson.value), copy = { ...JSON.parse(JSON.stringify(ex)), id: uid('e') };
    // One final test per lesson: a copy does not push out the one that is already there.
    if (to.sections.some(s => s.ex.some(x => x.final))) { delete copy.final; delete copy.pass; delete copy.tries; }
    secList(to, section.value).push(copy); save(); closeModal(); render(); toast('Копия добавлена', 'ok');
  };
}
function moveExModal(l, ex) {
  openModal(`<h2>Переместить в секцию</h2><div class="col mt">${l.sections.map((s, i) => `<button class="opt" data-mv="${s.id}"><span class="ex-num">${i + 1}</span>${esc(s.title)}</button>`).join('')}</div>`);
  $$('.modal [data-mv]').forEach(b => b.onclick = () => { const f = findEx(l, ex.id); f.list.splice(f.i, 1); secList(l, b.dataset.mv).push(ex); save(); closeModal(); render(); toast('Упражнение перемещено'); });
}

/* ---------- teacher: lesson in class — answers per student, comments ---------- */
function viewTClassLesson(cid, lid, q) {
  const c = cls_(cid), l = lessonOf(lid); if (!c || !l) return emptyBox('inbox', 'Не найдено', '');
  if (isCold(cid, lid)) {
    Cloud.loadLesson(cid, lid).then(() => render(), error => toast(cloudError(error), 'err'));
    return `${crumbs([['Классы', '#/t/classes'], [c.title, '#/t/class/' + cid], [l.title]])}${emptyBox('clock', 'Загружаем ответы…', 'В этом уроке давно не было активности, поэтому ответы загружаются отдельно.')}`;
  }
  const sid = q.as || ''; const st = sid ? userById(sid) : null;
  const picker = `<div class="toc"><div class="toc-head">${I('users', 's16')} Чьи ответы смотреть</div><a class="toc-item ${!sid ? 'on' : ''}" href="#/t/view/${cid}/${lid}?s=${q.s ?? 0}"><span class="n">${I('eye', 's16')}</span><span class="grow">Урок с ответами</span></a>${c.students.map(x => { const u = userById(x); const s = lessonStats(l, x, cid); const pend = pendingAnswers().filter(p => p.sid === x && p.l.id === lid && p.c.id === cid).length; return `<a class="toc-item ${sid === x ? 'on' : ''}" href="#/t/view/${cid}/${lid}?s=${q.s ?? 0}&as=${x}">${avatar(u, 'sm')}<span class="grow">${esc(u.name)}<span class="xs muted" style="display:block;font-weight:500">${s.pct}% выполнено</span></span>${pend ? `<span class="badge warn" title="Ждут комментария">${pend}</span>` : ''}</a>`; }).join('') || '<p class="small muted" style="padding:6px 10px">В классе нет учеников</p>'}</div>`;
  const stats = st ? lessonStats(l, sid, cid) : null;
  const top = `${crumbs([['Классы', '#/t/classes'], [c.title, '#/t/class/' + cid], [l.title]])}<div class="page-head"><div><h1>${esc(l.title)}</h1><p>${st ? `Ответы ученика · ${stats.done} из ${stats.total} заданий выполнено${stats.finished ? ' · урок завершён' : ''}` : 'Урок глазами ученика, правильные ответы подсвечены'}</p></div><div class="actions"><a class="btn sm" href="#/t/lesson/${lid}">${I('edit', 's16')} Редактировать урок</a></div></div>
    ${st ? `<div class="panel row mb" style="background:var(--indigo-soft);border-color:transparent">${avatar(st)}<div class="grow"><div class="b">${esc(st.name)}</div><div class="small muted">Под каждым выполненным заданием можно оставить комментарий — ученик увидит его в уроке.</div></div><div style="width:160px"><div class="bar"><i style="width:${stats.pct}%"></i></div><div class="xs muted mt-s">${stats.pct}% урока</div></div></div>` : ''}`;
  const ctx = st ? { who: sid, cid, mode: 'view', teacher: true, canComment: true } : { who: 'pv', cid: 'tv' + cid, mode: 'preview', teacher: true, showAns: true };
  return top + lessonView({ lesson: l, sec: q.s ?? 0, ctx, base: `#/t/view/${cid}/${lid}` + (sid ? '?as=' + sid : ''), asideTop: picker });
}

/* ---------- teacher actions ---------- */
const TACT = {
  'class-new': () => classNewModal(1),
  'class-type': el => classNewModal(2, el.dataset.t),
  'c-f': el => { CUI.f = el.dataset.f; render(); },
  'c-view': el => { CUI.view = el.dataset.v; render(); },
  'class-add-lessons': el => addLessonsModal(el.dataset.c),
  'cl-mode': el => {
    const c = cls_(el.dataset.c), cl = c.lessons.find(x => x.id === el.dataset.l), m = el.dataset.m;
    if (lessonMode(cl) === m) return;
    const before = c.students.filter(sid => lessonOpenFor(c, cl, sid));
    cl.mode = m; cl.open = m === 'open';
    c.students.filter(sid => !before.includes(sid) && lessonOpenFor(c, cl, sid))
      .forEach(sid => notify(sid, `Открыт урок «${lessonOf(cl.id).title}»`, `#/s/lesson/${c.id}/${cl.id}`));
    save(); render();
    toast(m === 'open' ? 'Урок открыт ученикам' : m === 'auto' ? 'Урок откроется после предыдущего' : 'Урок закрыт');
  },
  'cl-stage': el => stageModal(el.dataset.c, el.dataset.l),
  'cl-people': el => lessonPeopleModal(el.dataset.c, el.dataset.l),
  'cl-allow': el => {
    const c = cls_(el.dataset.c), cl = c.lessons.find(x => x.id === el.dataset.l), sid = el.dataset.s;
    const list = cl.allow ||= [];
    if (list.includes(sid)) list.splice(list.indexOf(sid), 1);
    else { list.push(sid); notify(sid, `Открыт урок «${lessonOf(cl.id).title}»`, `#/s/lesson/${c.id}/${cl.id}`); }
    if (!list.length) delete cl.allow;
    save(); lessonPeopleModal(c.id, cl.id);
  },
  'cl-extra': el => {
    const c = cls_(el.dataset.c), cl = c.lessons.find(x => x.id === el.dataset.l), sid = el.dataset.s;
    const n = Math.min(10, Math.max(0, extraTries(cl, sid) + Number(el.dataset.d)));
    cl.extra = { ...(typeof cl.extra === 'object' && cl.extra ? cl.extra : {}), [sid]: n };
    if (!n) delete cl.extra[sid];
    if (!Object.keys(cl.extra).length) delete cl.extra;
    if (Number(el.dataset.d) > 0) notify(sid, `Учитель добавил попытку для итогового теста «${lessonOf(cl.id).title}»`, `#/s/lesson/${c.id}/${cl.id}`);
    save(); lessonPeopleModal(c.id, cl.id);
  },
  'cl-open': el => { const c = cls_(el.dataset.c), cl = c.lessons.find(x => x.id === el.dataset.l); cl.open = !cl.open; if (cl.open) c.students.forEach(sid => notify(sid, `Открыт урок «${lessonOf(cl.id).title}»`, `#/s/lesson/${c.id}/${cl.id}`)); save(); render(); toast(cl.open ? 'Урок открыт ученикам' : 'Урок закрыт'); },
  'cl-menu': el => { const c = cls_(el.dataset.c), i = c.lessons.findIndex(x => x.id === el.dataset.l), cl = c.lessons[i]; openMenu(el, [
    { icon: 'eye', label: 'Ответы учеников', do: () => location.hash = `#/t/view/${c.id}/${cl.id}` },
    { icon: 'users', label: 'Ученики и попытки', do: () => lessonPeopleModal(c.id, cl.id) },
    { icon: 'edit', label: 'Редактировать урок', do: () => location.hash = '#/t/lesson/' + cl.id },
    { icon: 'check', label: cl.passed ? 'Снять отметку «пройден»' : 'Отметить пройденным', do: () => { cl.passed = cl.passed ? null : Date.now(); save(); render(); } },
    { icon: 'sortList', label: stageMark(c, cl.id) === null ? 'Начать новый раздел' : 'Изменить раздел', do: () => stageModal(c.id, cl.id) },
    ...(lsortCan('cls', c, cl.id, -1) ? [{ icon: 'up', label: 'Переместить выше', do: () => lsortStep('cls', c.id, cl.id, -1) }] : []),
    ...(lsortCan('cls', c, cl.id, 1) ? [{ icon: 'down', label: 'Переместить ниже', do: () => lsortStep('cls', c.id, cl.id, 1) }] : []),
    '-', { icon: 'trash', label: 'Убрать из класса', red: true, do: () => confirmBox('Убрать урок из класса?', 'Урок останется в материалах, но ученики перестанут его видеть.', 'Убрать', () => { dropStageMark(c, i); c.lessons.splice(i, 1); save(); render(); }) }]); },
  'st-add': el => addStudentModal(el.dataset.c),
  'st-pick': el => { const c = cls_(el.dataset.c); const all = [...new Set(myClasses().flatMap(x => x.students))].filter(id => !c.students.includes(id)); if (!all.length) { toast('Других учеников пока нет — добавьте по email'); return; } openModal(`<h2>Выбрать из своих учеников</h2><div class="mt">${all.map(id => { const u = userById(id); return `<label class="list-row" style="cursor:pointer"><input type="checkbox" class="check" value="${id}">${avatar(u, 'sm')}<span class="b grow">${esc(u.name)}</span></label>`; }).join('')}</div><div class="modal-actions"><button class="btn" data-act="modal-close">Отмена</button><button class="btn primary" id="pk-ok">Добавить</button></div>`); $('#pk-ok').onclick = async event => {
    const ids = $$('.modal input:checked').map(input => input.value);
    if (LL_CLOUD) {
      event.currentTarget.disabled = true;
      try { for (const id of ids) await Cloud.enroll(c.id, null, id); }
      catch (error) { toast(cloudError(error), 'err'); }
    } else {
      ids.forEach(id => { c.students.push(id); notify(id, `Вас добавили в класс «${c.title}»`, '#/s/home'); });
      save();
    }
    closeModal(); render();
  }; },
  'st-remove': el => { const c = cls_(el.dataset.c); confirmBox('Убрать ученика из класса?', 'Его ответы сохранятся, но доступ к урокам класса пропадёт.', 'Убрать', async () => {
    if (LL_CLOUD) {
      try { await Cloud.enroll(c.id, null, el.dataset.s, true); }
      catch (error) { toast(cloudError(error), 'err'); return; }
    } else { c.students = c.students.filter(x => x !== el.dataset.s); save(); }
    render();
  }); },
  'cs-hide': el => { const c = cls_(el.dataset.c); c.settings.hideAnswers = !c.settings.hideAnswers; save(); render(); },
  'class-del': el => confirmBox('Удалить класс?', 'Класс, его ответы и комментарии удалятся навсегда. Отменить нельзя.', 'Удалить класс', () => { const id = el.dataset.c; S.classes = S.classes.filter(c => c.id !== id); S.events = S.events.filter(e => e.cid !== id); [S.answers, S.comments].forEach(o => Object.keys(o).forEach(k => k.split('|')[1] === id && delete o[k])); save(); location.hash = '#/t/classes'; toast('Класс удалён'); }),
  'mat-new': () => matModal(),
  'mat-edit': el => matModal(matOf(el.dataset.m)),
  'mat-del': el => confirmBox('Удалить материал?', 'Материал и все его уроки будут удалены, в том числе из классов.', 'Удалить', () => { const m = matOf(el.dataset.m); m.lessons.forEach(lid => { delete S.lessons[lid]; S.classes.forEach(c => c.lessons = c.lessons.filter(x => x.id !== lid)); }); S.materials = S.materials.filter(x => x !== m); save(); location.hash = '#/t/materials'; toast('Материал удалён'); }),
  'mat-to-class': el => { const m = matOf(el.dataset.m); const cs = myClasses(); if (!cs.length) { toast('Сначала создайте класс'); return; } openModal(`<h2>Добавить в класс</h2><p class="small muted">Все уроки «${esc(m.title)}» появятся в классе закрытыми — откройте их, когда будете готовы.</p><div class="col mt">${cs.map(c => `<button class="opt" data-to="${c.id}">${coverEl(c)} <span class="grow b">${esc(c.title)}</span>${I('right')}</button>`).join('')}</div>`); $$('.modal [data-to]').forEach(b => b.onclick = () => { const c = cls_(b.dataset.to); m.lessons.forEach(lid => { if (!c.lessons.some(x => x.id === lid)) c.lessons.push({ id: lid, open: false, passed: null }); }); save(); closeModal(); toast('Уроки добавлены в класс', 'ok'); }); },
  'les-add': el => { const m = matOf(el.dataset.m); const lid = uid('l'); S.lessons[lid] = { id: lid, materialId: m.id, title: `Урок ${m.lessons.length + 1}`, sections: [{ id: uid('s'), title: 'Секция 1', ex: [] }] }; m.lessons.push(lid); save(); location.hash = '#/t/lesson/' + lid; },
  'les-rename': el => { const l = lessonOf(el.dataset.l); promptBox('Название урока', l.title, v => { l.title = v; save(); render(); }); },
  'les-del': el => confirmBox('Удалить урок?', 'Урок пропадёт из материала и из всех классов.', 'Удалить', () => { const m = matOf(el.dataset.m), lid = el.dataset.l; m.lessons = m.lessons.filter(x => x !== lid); delete S.lessons[lid]; S.classes.forEach(c => c.lessons = c.lessons.filter(x => x.id !== lid)); save(); render(); }),
  'sec-add': el => { const l = lessonOf(el.dataset.l); promptBox('Название секции', `Секция ${l.sections.length + 1}`, v => { l.sections.push({ id: uid('s'), title: v, ex: [] }); save(); location.hash = `#/t/lesson/${l.id}?s=${l.sections.length - 1}`; }); },
  'sec-rename': el => { const l = lessonOf(el.dataset.l), s = l.sections.find(x => x.id === el.dataset.s); promptBox('Название секции', s.title, v => { s.title = v; save(); render(); }); },
  'sec-del': el => { const l = lessonOf(el.dataset.l); confirmBox('Удалить секцию?', 'Все упражнения этой секции будут удалены.', 'Удалить', () => { l.sections = l.sections.filter(x => x.id !== el.dataset.s); save(); location.hash = `#/t/lesson/${l.id}?s=0`; }); },
  'ans-toggle': () => { LUI.answers = !LUI.answers; render(); },
  'ex-menu': el => exMenu(el),
  'ed-save': () => edSave(),
  'ed-settings': () => edSettingsModal(),
  'ed-hidden': el => { ED.ex.hidden = !ED.ex.hidden; el.classList.toggle('on', ED.ex.hidden); el.setAttribute('aria-checked', ED.ex.hidden); },
  'ed-color': el => { edRead(); ED.ex.data.color = el.dataset.c; render(); },
  'q-add': () => { edRead(); ED.ex.data.qs.push({ q: '', opts: [{ t: '', c: true }, { t: '', c: false }] }); render(); },
  'q-del': el => { edRead(); ED.ex.data.qs.splice(+el.dataset.qi, 1); if (!ED.ex.data.qs.length) ED.ex.data.qs.push({ q: '', opts: [{ t: '', c: true }] }); render(); },
  'o-add': el => { edRead(); ED.ex.data.qs[+el.dataset.qi].opts.push({ t: '', c: false }); render(); },
  'o-del': el => { edRead(); ED.ex.data.qs[+el.dataset.qi].opts.splice(+el.dataset.oi, 1); render(); },
};
function promptBox(title, value, onOk) {
  openModal(`<h2>${esc(title)}</h2><form id="pb"><label class="sr" for="pb-v">${esc(title)}</label><input class="input mt" id="pb-v" name="v" value="${esc(value)}" autofocus><div class="modal-actions"><button type="button" class="btn" data-act="modal-close">Отмена</button><button class="btn primary">Сохранить</button></div></form>`);
  setTimeout(() => $('#pb-v')?.select(), 40);
  $('#pb').onsubmit = e => { e.preventDefault(); const v = e.target.v.value.trim(); if (!v) return; closeModal(); onOk(v); };
}

/* ---------- drag & drop reorder of exercises in the lesson editor ---------- */
let DRAG = null;
document.addEventListener('mousedown', e => { const h = e.target.closest('[data-drag]'); if (h) h.closest('.ex')?.setAttribute('draggable', 'true'); });
document.addEventListener('mouseup', () => { if (!DRAG) $$('.ex[draggable]').forEach(x => x.removeAttribute('draggable')); });
document.addEventListener('dragstart', e => {
  const ex = e.target.closest?.('.ex[draggable]'); if (!ex) return;
  const lid = ex.querySelector('[data-drag]')?.dataset.l; if (!lid) return;
  DRAG = { lid, id: ex.dataset.ex }; ex.classList.add('dragging');
  e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', DRAG.id); } catch (err) { }
});
document.addEventListener('dragover', e => {
  if (!DRAG) return; const ex = e.target.closest?.('.ex'); if (!ex || ex.dataset.ex === DRAG.id || !ex.querySelector('[data-drag]')) return;
  e.preventDefault(); const r = ex.getBoundingClientRect(), after = e.clientY > r.top + r.height / 2;
  $$('.drop-before,.drop-after').forEach(x => x.classList.remove('drop-before', 'drop-after'));
  ex.classList.add(after ? 'drop-after' : 'drop-before');
});
document.addEventListener('drop', e => {
  if (!DRAG) return; const ex = e.target.closest?.('.ex'); if (!ex) return; e.preventDefault();
  const after = ex.classList.contains('drop-after'); const l = lessonOf(DRAG.lid); const from = findEx(l, DRAG.id), to = findEx(l, ex.dataset.ex);
  if (from && to && from.list === to.list) { const [item] = from.list.splice(from.i, 1); let i = from.list.findIndex(x => x.id === ex.dataset.ex); if (after) i++; from.list.splice(i, 0, item); save(); }
  else if (from && to) { toast('Переносить между секциями можно через меню «⋯ → В другую секцию»'); }
  DRAG = null; render();
});
document.addEventListener('dragend', () => { DRAG = null; $$('.dragging,.drop-before,.drop-after').forEach(x => x.classList.remove('dragging', 'drop-before', 'drop-after')); $$('.ex[draggable]').forEach(x => x.removeAttribute('draggable')); });

/* ---------- Class path: lessons in order, split into stages ----------
   The teacher may mark where a section starts: class.stages = { lessonId: 'name' }; then stages follow
   the marks. Without marks a stage ends with a final test, and a long run of lessons is split evenly. */
const lessonHasFinal = cl => !!(cl.final || finalExOf(lessonOf(cl.id)));
const lessonTitle = cl => lessonOf(cl.id)?.title || cl.title || 'Урок';
const stageMark = (c, lid) => c.stages && Object.hasOwn(c.stages, lid) ? String(c.stages[lid] || '') : null;
const STAGE_MAX = 8, STAGE_AUTO = 6; // without marks: more than 8 lessons in a row are split into stages of about 6
function splitStages(c, items) {
  const out = [];
  let cur = null;
  if (items.some(x => stageMark(c, x.cl.id) !== null)) {
    items.forEach(x => { const mark = stageMark(c, x.cl.id); if (!cur || mark !== null) out.push(cur = { name: mark || '', items: [] }); cur.items.push(x); });
    return out;
  }
  items.forEach(x => { if (!cur) out.push(cur = { name: '', items: [] }); cur.items.push(x); if (x.final) cur = null; });
  return out.flatMap(s => {
    const n = s.items.length; if (n <= STAGE_MAX) return [s];
    const parts = Math.ceil(n / STAGE_AUTO);
    return Array.from({ length: parts }, (_, i) => ({ name: '', items: s.items.slice(Math.floor(i * n / parts), Math.floor((i + 1) * n / parts)) }));
  });
}
// The name of the section that starts at this lesson.
function stageModal(cid, lid) {
  const c = cls_(cid), mark = stageMark(c, lid);
  openModal(`<h2>${mark === null ? 'Новый раздел с этого урока' : 'Изменить раздел'}</h2><p class="small muted">У учеников на странице «Мой путь» здесь начнётся новый район. Раздел идёт до следующей отметки.</p><form id="stg"><div class="field mt"><label class="label" for="stg-n">Название раздела</label><input class="input" id="stg-n" name="title" maxlength="60" value="${esc(mark || '')}" placeholder="Past Simple" autocomplete="off" autofocus></div>
    <div class="modal-actions">${mark === null ? '<button type="button" class="btn" data-act="modal-close">Отмена</button>' : '<button type="button" class="btn danger" id="stg-del">Убрать раздел</button>'}<button class="btn primary">Сохранить</button></div></form>`);
  const done = text => { save(); closeModal(); render(); toast(text, 'ok'); };
  $('#stg').onsubmit = e => { e.preventDefault(); (c.stages ||= {})[lid] = $('#stg-n').value.trim(); done('Раздел сохранён'); };
  const del = $('#stg-del'); if (del) del.onclick = () => { delete c.stages[lid]; if (!Object.keys(c.stages).length) delete c.stages; done('Раздел убран'); };
}
// A lesson leaves the class: its section mark goes to the next lesson of the same section.
function dropStageMark(c, i) {
  const lid = c.lessons[i].id, mark = stageMark(c, lid), next = c.lessons[i + 1];
  if (mark === null) return;
  delete c.stages[lid];
  if (next && stageMark(c, next.id) === null) c.stages[next.id] = mark;
  if (!Object.keys(c.stages).length) delete c.stages;
}
// 'done' | 'now' | 'open' | 'locked' | 'closed' for every lesson of the class, for one student
function classPath(c, sid) {
  const items = c.lessons.map((cl, i) => {
    const state = lessonState(c, cl, sid), l = lessonOf(cl.id);
    const done = state !== 'closed' && lessonPassedBy(c, cl, sid);
    const f = l ? finalStatus(c.id, cl.id, sid) : null;
    const stats = l ? lessonStats(l, sid, c.id) : null;
    return { cl, i, l, state, done, f, stats, final: lessonHasFinal(cl) };
  });
  const now = items.find(x => !x.done && x.state === 'open');
  items.forEach(x => { x.status = x.done ? 'done' : x === now ? 'now' : x.state; });
  const stages = splitStages(c, items);
  stages.forEach((s, n) => { s.n = n + 1; s.from = s.items[0].i; s.done = s.items.every(x => x.done); });
  const done = items.filter(x => x.done).length;
  return { items, stages, now, done, total: items.length, left: items.length - done, finished: items.length > 0 && done === items.length };
}

// The teacher's view of the class path: where every student is now.
function classPathTeacher(c) {
  if (!c.lessons.length) return `<div class="card">${emptyBox('book', 'В классе пока нет уроков', 'Добавьте уроки — здесь появится путь класса.')}</div>`;
  const paths = c.students.map(sid => ({ sid, u: userById(sid), p: classPath(c, sid) }));
  const at = (cl) => paths.filter(x => x.p.now?.cl === cl && !x.p.finished);
  const stages = classPath(c, c.students[0] || '-').stages;
  const row = (cl, i) => {
    const here = at(cl), done = paths.filter(x => x.p.items[i]?.done).length, mode = lessonMode(cl), stuck = here.filter(x => x.p.now?.f?.out);
    return `<div class="path-node t-path ${mode === 'closed' ? 'is-closed' : ''} ${lessonHasFinal(cl) ? 'is-final' : ''}"><span class="path-dot">${I(lessonHasFinal(cl) ? 'award' : mode === 'closed' ? 'lock' : 'bookOpen', 's20')}</span>
      <span class="grow"><span class="b path-name">${i + 1}. ${esc(lessonTitle(cl))}</span><span class="xs muted">${c.students.length ? `Прошли ${done} из ${c.students.length}` : ''}${mode === 'closed' ? ' · закрыт' : mode === 'auto' ? ' · по прогрессу' : ''}${stuck.length ? ` · <span style="color:var(--warn)">${stuck.length} без попыток</span>` : ''}</span></span>
      <span class="path-people">${here.map(x => `<span title="${esc(x.u?.name || '')}">${avatar(x.u, 'sm')}</span>`).join('')}</span></div>`;
  };
  let i = 0;
  const html = stages.map(s => `<div class="path-stage"><span class="b">Этап ${s.n}</span>${s.name ? `<span class="b" translate="no">${esc(s.name)}</span>` : ''}<span class="xs muted">${s.items.length} ${plural(s.items.length, 'урок', 'урока', 'уроков')}</span></div>${s.items.map(x => (i ? '<span class="path-line" aria-hidden="true"></span>' : '') + row(x.cl, i++)).join('')}`).join('');
  const fin = paths.filter(x => x.p.finished);
  return `<div class="card"><div class="card-head"><h2>Путь класса</h2></div><p class="small muted mb">Кружки с инициалами — урок, на котором ученик сейчас. Разделы можно задать самому: вкладка «Уроки», меню урока, «Начать новый раздел».</p>
    <div class="path">${html}<span class="path-line" aria-hidden="true"></span><div class="path-node t-path is-finish"><span class="path-dot">${I('trophy', 's20')}</span><span class="grow"><span class="b path-name">Финиш</span><span class="xs muted">Окончили класс: ${fin.length} из ${c.students.length}</span></span><span class="path-people">${fin.map(x => `<span title="${esc(x.u?.name || '')}">${avatar(x.u, 'sm')}</span>`).join('')}</span></div></div></div>`;
}

// Score badge for an answer in a list. A final test shows its best attempt (its answers stay hidden until it
// is finished), other auto-checked answers show right/total; answers without a score show nothing.
function answerScoreBadge(a, ex) {
  if (!a || !T[ex.type]?.auto) return '';
  if (a.final) return `<span class="badge ${a.passed ? 'ok' : 'warn'}">${I('award')} Лучшая попытка: ${Math.round(+a.best) || 0} из ${a.total || finalCount(ex)}</span>`;
  if (!Array.isArray(a.items)) return '';
  return `<span class="badge ${a.ok ? 'ok' : 'bad'}">${a.items.filter(Boolean).length} из ${a.items.length} верно</span>`;
}
