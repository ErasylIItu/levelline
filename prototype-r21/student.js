'use strict';
/* =========================================================
   Student side: cabinet, lessons; shared settings
   ========================================================= */
let LP = null; // current lesson progress context for live updates
function lessonProgressHtml() {
  if (!LP) return '';
  const s = lessonStats(LP.l, LP.sid, LP.cid);
  return `<div class="toc" id="lesson-progress"><div class="toc-head">${I('target', 's16')} Прогресс урока</div><div style="padding:0 8px 8px"><div class="row"><div class="bar grow ${s.pct === 100 ? 'ok' : ''}" role="progressbar" aria-label="Выполнено заданий" aria-valuenow="${s.pct}"><i style="width:${s.pct}%"></i></div><span class="small b">${s.pct}%</span></div><div class="xs muted mt-s">${s.done} из ${s.total} ${plural(s.total, 'задания', 'заданий', 'заданий')} выполнено${s.finished ? ' · урок завершён' : ''}</div></div></div>`;
}
const myComments = u => Object.entries(S.comments).filter(([k]) => k.startsWith(u.id + '|')).map(([k, c]) => ({ k, c, exId: k.split('|')[2], cid: k.split('|')[1] })).sort((a, b) => b.c.at - a.c.at);

/* ---------- shared pieces of the lavender design ---------- */
const LESSON_ART = ['city', 'street', 'bridge', 'food'];
function heroBanner(href, label) {
  return `<div class="hero-wrap"><section class="ll-hero" aria-labelledby="hero-title"><div class="hero-flag flag-slot" data-fade=".3"></div><div class="hero-photo"></div>
    <div class="hero-text"><div class="hero-kicker" lang="en">Level Line</div><h1 class="hero-title" id="hero-title" lang="en">English Course</h1><div class="hero-sub" lang="en">Learn<i aria-hidden="true">•</i>Practice<i aria-hidden="true">•</i>Improve</div>
    ${href ? `<a class="hero-btn" href="${href}">${label} ${I('right', 's16')}</a>` : ''}</div></section></div>`;
}
// Place for the five quick cards under the banner; their content will come later.
const quickRow = () => `<div class="quick-row" aria-hidden="true">${'<span></span>'.repeat(5)}</div>`;
function lessonRow(c, x, u) {
  const href = x.l && ['done', 'now', 'open'].includes(x.status) ? `#/s/lesson/${c.id}/${x.cl.id}${x.status === 'now' && x.stats?.done ? `?s=${nextLessonSection(x.l, u.id, c.id)}` : ''}` : '';
  const pct = x.done ? 100 : x.stats && href ? x.stats.pct : 0;
  const end = x.done ? `<span class="lr-done" aria-label="Пройден">${I('check', 's16')}</span>` : href ? `<span class="lr-go">${I('right', 's20')}</span>` : `<span class="lr-lock" aria-label="Закрыт">${I('lock', 's16')}</span>`;
  const sub = x.final ? `Урок ${x.i + 1} · итоговый тест` : `Урок ${x.i + 1} · ${esc(c.title)}`;
  const inner = `<span class="lr-thumb" style="background-image:url(media/ui/lesson-${LESSON_ART[x.i % LESSON_ART.length]}.jpg)"><span class="lr-play">${I('play', 's16')}</span></span>
    <span class="lr-text"><b>${esc(lessonTitle(x.cl))}</b><span>${sub}</span></span>
    <span class="lr-meter"><span class="bar" role="progressbar" aria-label="Выполнено" aria-valuenow="${pct}"><i style="width:${pct}%"></i></span><b>${pct}%</b></span>${end}`;
  return href ? `<a class="ll-row is-${x.status}" href="${href}">${inner}</a>` : `<div class="ll-row is-${x.status}">${inner}</div>`;
}
function progressRing(pct, size = 104) {
  const r = 42, len = 2 * Math.PI * r;
  return `<svg class="p-ring" width="${size}" height="${size}" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="${r}" fill="none" stroke="var(--brand-soft)" stroke-width="9"/><circle cx="50" cy="50" r="${r}" fill="none" stroke="var(--primary)" stroke-width="9" stroke-linecap="round" stroke-dasharray="${len}" stroke-dashoffset="${len * (1 - pct / 100)}" transform="rotate(-90 50 50)"/></svg>`;
}
const FLAME = `<svg class="flame" viewBox="0 0 48 60" aria-hidden="true"><defs><linearGradient id="fl1" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#E8471C"/><stop offset=".6" stop-color="#F57A1F"/><stop offset="1" stop-color="#FBB33A"/></linearGradient><linearGradient id="fl2" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#FFB534"/><stop offset="1" stop-color="#FFE08A"/></linearGradient></defs><path d="M24 2c3 10 14 16 14 32a14 14 0 0 1-28 0c0-8 4-12 7-16 0 6 3 9 5 9-2-9 0-17 2-25z" fill="url(#fl1)"/><path d="M24 30c2 5 7 8 7 15a7 7 0 0 1-14 0c0-5 3-7 4-10 1 3 2 4 3 4-.5-3 0-6 0-9z" fill="url(#fl2)"/></svg>`;

/* ---------- student: home ---------- */
function viewSHome() {
  const u = me(), classes = myClasses(u);
  const paths = classes.map(c => ({ c, p: classPath(c, u.id) })).filter(x => x.p.total);
  const cur = paths.find(x => x.p.now && !x.p.finished) || paths.find(x => !x.p.finished) || paths[0];
  const done = paths.reduce((n, x) => n + x.p.done, 0), total = paths.reduce((n, x) => n + x.p.total, 0), pct = total ? Math.round(done / total * 100) : 0;
  const now = cur?.p.now;
  const heroHref = now ? `#/s/lesson/${cur.c.id}/${now.cl.id}${now.stats?.done ? `?s=${nextLessonSection(now.l, u.id, cur.c.id)}` : ''}` : '#/s/materials';
  // «Мои уроки»: the lesson the student is on, one before it and the next ones
  let lessons = '';
  if (cur) {
    const at = now ? now.i : cur.p.finished ? cur.p.total - 1 : cur.p.done;
    const from = Math.max(0, Math.min(at - 1, cur.p.total - 4));
    lessons = cur.p.items.slice(from, from + 4).map(x => lessonRow(cur.c, x, u)).join('');
  }
  const st = streak(u.id), best = bestStreak(u.id);
  // «План на день»: what is worth doing today, ticked from real data
  const act = S.activity[u.id] || {}, today_ = act[today()] || 0, goal = dayGoal(u), words = S.words[u.id] || [], due = dueWords(u).length;
  const plan = [
    [today_ >= goal, `Сделать ${goal} ${plural(goal, 'задание', 'задания', 'заданий')} (${Math.min(today_, goal)} из ${goal})`, now ? heroHref : '#/s/materials'],
    words.length ? [due === 0, due ? `Повторить слова: ${due}` : 'Слова на сегодня повторены', '#/s/words'] : [false, 'Добавить первые слова в словарь', '#/s/words'],
    now ? [false, `Продолжить урок «${lessonTitle(now.cl)}»`, heroHref] : [!!cur?.p.finished, cur?.p.finished ? 'Все уроки класса пройдены' : 'Дождаться, когда учитель откроет урок', '#/s/materials'],
    [(S.gameStats[u.id]?.history || []).some(h => ymd(h.at) === today()), 'Сыграть в игру со словами', '#/s/games'],
  ];
  const planDone = plan.filter(x => x[0]).length;
  // «Ближайшие активности»: the current lesson and what opens next
  const next = cur ? cur.p.items.filter(x => !x.done).slice(0, 4) : [];
  const actRow = (x, i) => {
    const gate = x.status === 'locked' ? gateLesson(cur.c, x.cl, u.id) : null;
    const sub = x.status === 'now' ? (x.stats?.done ? `Сейчас · ${x.stats.done} из ${x.stats.total} заданий` : 'Сейчас · можно начинать')
      : x.status === 'open' ? 'Открыт' : gate ? `Откроется после урока «${esc(lessonTitle(gate))}»` : x.status === 'locked' ? 'Откроется позже' : 'Учитель откроет позже';
    const icon = x.final ? 'award' : x.status === 'now' ? 'play' : x.status === 'open' ? 'bookOpen' : 'lock';
    const body = `<span class="act-ic">${I(icon, 's18')}</span><span class="grow"><b>${x.final ? 'Итоговый тест: ' : ''}${esc(lessonTitle(x.cl))}</b><span class="${x.final && x.status !== 'now' ? 'warn' : ''}">${sub}${x.final && x.f ? ` · нужно ${x.f.pass} из ${x.f.total}` : ''}</span></span>`;
    return ['now', 'open'].includes(x.status) ? `<a class="act-row ${i === 0 ? 'on' : ''}" href="#/s/lesson/${cur.c.id}/${x.cl.id}">${body}</a>` : `<div class="act-row ${i === 0 ? 'on' : ''}">${body}</div>`;
  };
  return `${heroBanner(heroHref, now?.stats?.done ? 'Продолжить обучение' : now ? 'Начать урок' : 'Открыть материалы')}
    ${quickRow()}
    <div class="home-grid">
      <div class="home-main">
        <section aria-labelledby="my-lessons"><div class="sec-head"><h2 id="my-lessons">Мои уроки</h2><a href="#/s/materials">Все уроки ${I('right', 's16')}</a></div>
          ${lessons ? `<div class="lesson-list">${lessons}</div>` : emptyBox('inbox', classes.length ? 'Уроков пока нет' : 'Классов пока нет', classes.length ? 'Преподаватель добавит уроки, и они появятся здесь.' : `Попросите преподавателя добавить вас в класс по почте ${esc(u.email)}.`)}</section>
        <section class="card soft-card" aria-labelledby="next-acts"><div class="card-head"><h3 id="next-acts">Ближайшие активности</h3><span class="head-ic">${I('cal')}</span></div>
          ${next.length ? next.map(actRow).join('') : `<p class="small muted">${cur?.p.finished ? 'Все уроки класса пройдены — поздравляем!' : 'Здесь появятся следующие уроки и тесты.'}</p>`}</section>
      </div>
      <div class="home-side">
        <section class="card soft-card" aria-labelledby="my-progress"><div class="card-head"><h3 id="my-progress">Мой прогресс</h3><span class="head-ic">${I('bars')}</span></div>
          <div class="prog"><div class="prog-ring">${progressRing(pct)}<b>${pct}%</b></div><div class="prog-stat"><span class="act-ic">${I('layers', 's18')}</span><div><span class="small muted">Пройдено уроков:</span><b>${done} из ${total}</b></div></div></div></section>
        <${cur ? `a href="#/s/path/${cur.c.id}"` : 'div'} class="card soft-card streak-card">${FLAME}<div class="grow"><div class="small b">Серия занятий</div><div class="streak-n">${st} ${plural(st, 'день', 'дня', 'дней')} подряд${st ? '!' : ''}</div><div class="xs muted">${st >= 3 ? 'Отличный результат! Так держать.' : st ? `Лучшая серия: ${best}. Продолжайте завтра!` : 'Сделайте задание сегодня — начнётся серия.'}</div></div>${cur ? I('right', 's20') : ''}</${cur ? 'a' : 'div'}>
        <section class="card soft-card" aria-labelledby="day-plan"><div class="card-head"><h3 id="day-plan">План на день</h3><span class="plan-count">${planDone} из ${plan.length}</span></div>
          <div class="bar plan-bar"><i style="width:${Math.round(planDone / plan.length * 100)}%"></i></div>
          <ul class="plan">${plan.map(([ok, text, href]) => `<li><a class="${ok ? 'is-done' : ''}" href="${href}"><span class="plan-box">${ok ? I('check', 's16') : ''}</span><span>${esc(text)}</span><span class="sr">${ok ? '— выполнено' : ''}</span></a></li>`).join('')}</ul>
          <p class="xs muted mt-s">Цель на день можно поменять в <a href="#/settings">профиле</a>.</p></section>
      </div>
    </div>`;
}

/* ---------- student: materials (all lessons of every class) ---------- */
function viewSMaterials(q) {
  const u = me(), classes = myClasses(u).filter(c => !q.c || c.id === q.c);
  return `${pageHead('Материалы', 'Все уроки ваших классов по порядку.')}
    ${classes.length ? classes.map(c => { const p = classPath(c, u.id); return `<section class="card mat-class"><div class="card-head">${coverEl(c)}<div class="grow"><h2>${esc(c.title)}</h2><div class="small muted">Преподаватель ${esc(userById(c.teacherId)?.name || '')} · пройдено ${p.done} из ${p.total}</div></div><a class="btn sm soft" href="#/s/path/${c.id}">${I('sortList', 's16')} Мой путь</a></div>
      ${p.total ? `<div class="lesson-list">${p.items.map(x => lessonRow(c, x, u)).join('')}</div>` : emptyBox('book', 'Уроков пока нет', 'Преподаватель добавит уроки, и они появятся здесь.')}</section>`; }).join('')
      : emptyBox('inbox', 'Классов пока нет', `Попросите преподавателя добавить вас в класс по почте ${esc(u.email)}.`)}`;
}

/* ---------- student: messages (teacher comments on answers) ---------- */
const unreadComments = u => { const seen = S.prefs[u.id]?.msgSeen || 0; return myComments(u).filter(x => (x.c.at || 0) > seen).length; };
function viewSMessages() {
  const u = me(), list = myComments(u), seen = S.prefs[u.id]?.msgSeen || 0;
  return `${pageHead('Сообщения', 'Комментарии преподавателя к вашим ответам.')}
    <div class="card">${list.length ? list.map(({ c, exId, cid }) => { const loc = lessonLoc(exId), l = loc && lessonOf(loc.lid), ex = l && findEx(l, exId), exo = ex && ex.list[ex.i], by = userById(c.by);
      return `<a class="msg-row ${(c.at || 0) > seen ? 'is-new' : ''}" href="${loc ? `#/s/lesson/${cid}/${loc.lid}?s=${loc.si}` : '#/s/home'}">${avatar(by)}<div class="grow"><div class="row gap-s"><b>${esc(by?.name || 'Преподаватель')}</b><span class="xs muted">${ago(c.at)}</span>${(c.at || 0) > seen ? '<span class="badge brand">новое</span>' : ''}</div><div class="xs muted">${esc(exo?.title || 'Задание')}${l ? ` · ${esc(l.title)}` : ''}</div><p class="msg-text">${esc(c.text || '')}</p></div>${I('right', 's16')}</a>`; }).join('')
      : emptyBox('msg', 'Сообщений пока нет', 'Когда преподаватель прокомментирует ответ, сообщение появится здесь.')}</div>`;
}
function messagesAfter() {
  const u = me(), last = Math.max(0, ...myComments(u).map(x => x.c.at || 0));
  if (last > (S.prefs[u.id]?.msgSeen || 0)) { (S.prefs[u.id] ||= { modes: ['choose'], per: 10 }).msgSeen = last; save(); }
  for (const badge of $$('a[href="#/s/messages"] .count')) badge.remove();
}

/* ---------- rating: students of a class by lessons passed, then accuracy ---------- */
const RATING = { cache: new Map() };
function ratingLocal(c) {
  return c.students.map(sid => { const p = classPath(c, sid); return { id: sid, name: userById(sid)?.name || 'Ученик', done: p.done, total: p.total, acc: classAccuracy(c, sid) }; });
}
function ratingRows(rows, total) {
  rows = [...rows].sort((a, b) => b.done - a.done || (b.acc ?? -1) - (a.acc ?? -1) || a.name.localeCompare(b.name));
  const mine = me().id;
  return `<ol class="rating">${rows.map((r, i) => `<li class="${r.id === mine ? 'is-me' : ''}"><span class="rank r${i + 1}">${i + 1}</span>${avatar(userById(r.id) || { name: r.name, color: colorFor(r.id) })}<span class="grow"><b>${esc(r.name)}${r.id === mine ? ' <span class="xs muted">(вы)</span>' : ''}</b><span class="bar"><i style="width:${total ? Math.round(r.done / total * 100) : 0}%"></i></span></span><span class="r-num"><b>${r.done}</b><span class="xs muted">из ${total} уроков</span></span><span class="r-num"><b>${r.acc == null ? '—' : r.acc + '%'}</b><span class="xs muted">точность</span></span></li>`).join('')}</ol>`;
}
function viewRating(q) {
  const u = me(), classes = myClasses(u), c = classes.find(x => x.id === q.c) || classes[0];
  const base = u.role === 'teacher' ? '#/t/rating' : '#/s/rating';
  const picker = classes.length > 1 ? `<div class="row wrap gap-s mb">${classes.map(x => `<a class="chip ${x === c ? 'on' : ''}" href="${base}?c=${x.id}">${esc(x.title)}</a>`).join('')}</div>` : '';
  if (!c) return `${pageHead('Рейтинг', 'Кто больше прошёл уроков в классе.')}${emptyBox('trophy', 'Классов пока нет', 'Рейтинг появится, когда в классе будут ученики.')}`;
  const total = c.lessons.length;
  const body = u.role === 'teacher' || !LL_CLOUD ? ratingRows(ratingLocal(c), total)
    : RATING.cache.has(c.id) ? ratingRows(RATING.cache.get(c.id).rows, total) : '<div class="center muted" style="padding:28px"><span class="spinner" style="display:inline-block;width:22px;height:22px"></span></div>';
  return `${pageHead('Рейтинг', 'Ученики класса по пройденным урокам, при равенстве — по точности ответов.')}${picker}
    <section class="card" id="rating-card" data-c="${c.id}"><div class="card-head">${coverEl(c)}<h2>${esc(c.title)}</h2>${u.role === 'teacher' ? `<span class="badge brand">${I('users')} ${c.students.length} ${plural(c.students.length, 'ученик', 'ученика', 'учеников')}</span>` : ''}</div>${body}</section>`;
}
// Students only see their own answers, so in the cloud the class table comes from prototype_class_rating.
async function ratingAfter() {
  const card = $('#rating-card'); if (!card || me().role === 'teacher' || !LL_CLOUD) return;
  const cid = card.dataset.c, hit = RATING.cache.get(cid);
  if (hit && Date.now() - hit.at < 60000) return;
  try {
    const rows = await Cloud.rating(cid);
    RATING.cache.set(cid, { at: Date.now(), rows: rows.map(r => ({ id: r.id, name: r.name, done: r.done, acc: r.accuracy })) });
    if ($('#rating-card')?.dataset.c === cid) render();
  } catch (error) {
    const box = $('#rating-card'); if (box) box.insertAdjacentHTML('beforeend', `<p class="small muted mt">Рейтинг пока недоступен. ${esc(cloudError(error))}</p>`);
    box?.querySelector('.spinner')?.parentElement?.remove();
  }
}

function studentClassModal(cid) {
  const c = cls_(cid), u = me();
  // Open lessons and the ones waiting for the previous lesson; closed ones are not shown.
  const list = c.lessons.map(cl => ({ cl, state: lessonState(c, cl, u.id) })).filter(x => x.state !== 'closed' && (x.state === 'locked' || lessonOf(x.cl.id)));
  const open = list.filter(x => x.state === 'open');
  const passed = open.filter(({ cl }) => cl.passed || lessonStats(lessonOf(cl.id), u.id, cid).finished).length;
  const row = ({ cl, state }, i) => {
    if (state === 'locked') {
      const prev = gateLesson(c, cl, u.id), prevTitle = prev && (lessonOf(prev.id)?.title || prev.title);
      return `<div class="lesson-row mobile-summary modal-lesson-row is-locked"><span class="num">${I('lock', 's16')}</span><div class="grow"><div class="b">${esc(lessonOf(cl.id)?.title || cl.title || 'Урок')}</div><div class="xs muted mt-s">${prevTitle ? `Откроется, когда вы пройдёте урок «${esc(prevTitle)}»` : 'Откроется после предыдущего урока'}</div></div><span class="badge">${I('lock')} Закрыт</span></div>`;
    }
    const l = lessonOf(cl.id), s = lessonStats(l, u.id, cid), done = cl.passed || s.finished;
    const f = finalStatus(cid, cl.id, u.id);
    const testBadge = !f || !f.used ? '' : f.passed ? `<span class="badge ok">${I('award')} Тест ${f.best} из ${f.total}</span>` : f.out ? `<span class="badge warn">${I('alert')} Обратитесь к преподавателю</span>` : `<span class="badge">${I('award')} Тест ${f.best} из ${f.total}</span>`;
    return `<div class="lesson-row mobile-summary modal-lesson-row"><span class="num ${done ? 'ok' : ''}">${done ? I('check', 's16') : i + 1}</span><div class="grow"><div class="b">${esc(l.title)}</div><div class="class-lesson-status"><div class="bar grow" role="progressbar" aria-label="Выполнено заданий" aria-valuenow="${s.pct}"><i style="width:${s.pct}%"></i></div><span class="xs muted">${done ? `Завершён${s.pct < 100 && s.total ? ` · ${s.pct}% выполнено` : ''}` : s.pct === 100 ? 'Готов к завершению' : s.done ? `${s.pct}% выполнено` : 'Ещё не начат'}</span>${testBadge}</div></div><a class="btn sm mobile-action ${done ? '' : 'primary'}" href="#/s/lesson/${c.id}/${cl.id}?s=${!done && s.pct === 100 ? l.sections.length - 1 : !done && s.done ? nextLessonSection(l, u.id, cid) : 0}" data-act="modal-close">${done ? 'Открыть снова' : s.pct === 100 ? 'Завершить' : s.done ? 'Продолжить' : 'Открыть урок'}</a></div>`;
  };
  openModal(`<div class="row mb">${coverEl(c)}<div class="grow"><h2 style="margin:0;padding:0">${esc(c.title)}</h2><p class="small muted">Пройдено ${passed} из ${open.length} · преподаватель ${esc(userById(c.teacherId)?.name || '')}</p></div><a class="btn sm" href="#/s/path/${c.id}" data-act="modal-close">${I('sortList', 's16')} Мой путь</a></div>
    <div>${list.length ? list.map(row).join('') : emptyBox('lock', 'Уроки ещё закрыты', 'Преподаватель откроет урок, и он появится здесь.')}</div>`, 'lg student-class-dialog');
}
function viewSLesson(cid, lid, q) {
  const c = cls_(cid), l = lessonOf(lid), u = me(); const cl = c?.lessons.find(x => x.id === lid);
  const state = cl && c.students.includes(u.id) ? lessonState(c, cl, u.id) : 'closed';
  if (state === 'locked') {
    const prev = gateLesson(c, cl, u.id), prevTitle = prev && (lessonOf(prev.id)?.title || prev.title);
    const f = prev && finalStatus(cid, prev.id, u.id);
    return emptyBox('lock', 'Урок пока закрыт', f ? `Сдайте итоговый тест урока «${prevTitle}»: нужно ${f.pass} из ${f.total}.${f.out ? ' Попытки закончились — обратитесь к преподавателю.' : ''}` : prevTitle ? `Откроется, когда вы завершите урок «${prevTitle}».` : 'Откроется после предыдущего урока.', `<a class="btn mt" href="${prev && lessonOf(prev.id) ? `#/s/lesson/${cid}/${prev.id}` : '#/s/home'}">${prev && lessonOf(prev.id) ? 'К предыдущему уроку' : 'На главную'}</a>`);
  }
  if (!c || !l || !cl || !c.students.includes(u.id)) return emptyBox('lock', 'Урок недоступен', 'Возможно, преподаватель его ещё не открыл.', '<a class="btn mt" href="#/s/home">На главную</a>');
  if (state !== 'open') return emptyBox('lock', 'Урок закрыт', 'Преподаватель откроет его позже — вы получите уведомление.', '<a class="btn mt" href="#/s/home">На главную</a>');
  if (!LP || LP.l !== l || LP.cid !== cid) LP = { l, sid: u.id, cid };
  const ctx = { who: u.id, cid, mode: 'student', teacher: false, noReveal: LL_CLOUD || c.settings.hideAnswers,
    finished: LL_CLOUD && lessonStats(l, u.id, cid).finished };
  const detail = l.overview ? `<div class="lesson-overview"><span>${esc(l.overview.level)}</span><span>${I('clock', 's16')} ${l.overview.minutes} мин</span></div><p lang="en">${esc(l.overview.description)}</p>` : `<p>${esc(c.title)} · ${esc(userById(c.teacherId)?.name || '')}</p>`;
  const top = `${crumbs([['Главная', '#/s/home'], [c.title], [l.title]])}<div class="page-head ${l.overview ? 'lesson-hero' : ''}"><div>${l.overview ? `<h1 lang="en">${esc(l.title)}</h1>` : `<h1>${esc(l.title)}</h1>`}${detail}</div></div>`;
  return top + lessonView({ lesson: l, sec: q.s ?? 0, ctx, base: `#/s/lesson/${cid}/${lid}`, asideTop: lessonProgressHtml() });
}

/* ---------- settings (both roles) ---------- */
function viewSettings() {
  const u = me();
  return `${pageHead('Профиль', 'Имя, язык, вход и цель на день.')}
    <div style="max-width:680px">
    <form id="pf" class="card"><div class="card-head"><h2>Профиль</h2></div><div class="row mb">${avatar(u, 'lg')}<div><div class="b">${esc(u.name)}</div><div class="small muted">${u.role === 'teacher' ? 'Преподаватель' : 'Ученик'} · ${esc(u.email)}</div></div></div>
      <div class="field"><label class="label" for="pf-n">Имя</label><input class="input" id="pf-n" name="name" value="${esc(u.name)}"></div>
      <div class="field"><label class="label" for="pf-e">Электронная почта</label><input class="input" id="pf-e" value="${esc(u.email)}" disabled></div>
      <div class="field"><span class="label">Цвет аватара</span><div class="row wrap gap-s">${COLORS.map(c => `<label><input type="radio" name="color" value="${c}" ${u.color === c ? 'checked' : ''} class="sr"><span class="color-dot" style="background:${c};display:block"></span></label>`).join('')}</div></div>
      <button class="btn primary">Сохранить профиль</button></form>
    <div class="card"><div class="card-head"><h2>Язык</h2></div><p class="small muted mb">Язык меню, кнопок и подсказок. Уроки остаются такими, как их составил учитель.</p>${langSwitch()}</div>
    <form id="pwf" class="card"><div class="card-head"><h2>Пароль</h2></div><div class="grid g2"><div class="field"><label class="label" for="pw-o">Текущий пароль</label><input class="input" id="pw-o" type="password" name="old" autocomplete="current-password"></div><div class="field"><label class="label" for="pw-n">Новый пароль</label><input class="input" id="pw-n" type="password" name="nw" minlength="6" autocomplete="new-password"><div class="hint">Минимум 6 символов</div></div></div><button class="btn">Изменить пароль</button></form>
    ${u.role === 'student' ? `<div class="card"><div class="card-head"><h2>Цель на день</h2></div><p class="small muted mb">Сколько заданий в день делать. Прогресс виден на главной, в карточке «План на день».</p><div class="seg" role="radiogroup" aria-label="Цель на день">${DAY_GOALS.map(n => `<button class="${dayGoal(u) === n ? 'on' : ''}" data-act="s-goal" data-v="${n}" role="radio" aria-checked="${dayGoal(u) === n}" aria-label="${n} ${plural(n, 'задание', 'задания', 'заданий')} в день">${n}</button>`).join('')}</div></div>` : ''}
    <div class="card"><div class="card-head"><h2>Данные в браузере</h2></div><p class="small muted">Все данные хранятся только в этом браузере. Если что-то пошло не так, можно вернуть демо-данные.</p><div class="row wrap mt"><button class="btn sm" data-act="reset-data">${I('refresh', 's16')} Сбросить демо-данные</button><button class="btn sm ghost" data-act="logout">${I('logout', 's16')} Выйти из аккаунта</button></div></div>
    </div>`;
}
function settingsAfter() {
  if (LL_CLOUD) {
    $('.page [data-act="reset-data"]')?.closest('.card')?.remove();
    const profile = $('#pf'), password = $('#pwf');
    profile.onsubmit = async event => {
      event.preventDefault();
      const u = me(), button = profile.querySelector('button');
      if (button.disabled) return;
      button.disabled = true;
      try {
        await Cloud.profile(profile.name.value.trim() || u.name);
        u.name = profile.name.value.trim() || u.name;
        u.color = profile.color.value || u.color;
        await Cloud.persist();
        render(); toast('Профиль сохранён', 'ok');
      } catch (error) { toast(cloudError(error), 'err'); }
      finally { button.disabled = false; }
    };
    password.old.required = true;
    password.nw.required = true;
    password.nw.minLength = 8;
    password.nw.nextElementSibling.textContent = 'Минимум 8 символов';
    password.onsubmit = async event => {
      event.preventDefault();
      const button = password.querySelector('button');
      button.disabled = true;
      try { await Cloud.password(password.nw.value, password.old.value); password.reset(); toast('Пароль изменён', 'ok'); }
      catch (error) { toast(cloudError(error), 'err'); }
      finally { button.disabled = false; }
    };
    return;
  }
  const f = $('#pf'); if (f) f.onsubmit = e => { e.preventDefault(); const u = me(); u.name = f.name.value.trim() || u.name; u.color = f.color.value; save(); render(); toast('Профиль сохранён', 'ok'); };
  const p = $('#pwf'); if (p) p.onsubmit = e => { e.preventDefault(); const u = me(); if (u.pass !== pwHash(p.old.value, u.email)) { toast('Текущий пароль неверный', 'err'); return; } if (p.nw.value.length < 6) { toast('Новый пароль — минимум 6 символов', 'err'); return; } u.pass = pwHash(p.nw.value, u.email); save(); p.reset(); toast('Пароль изменён', 'ok'); };
}
function studentLessonContext() {
  const u = me(), lesson = LP && lessonOf(LP.l.id), classroom = LP && cls_(LP.cid);
  const assignment = classroom?.lessons.find(item => item.id === lesson?.id && lessonOpenFor(classroom, item, LP.sid));
  if (u?.role !== 'student' || u.id !== LP?.sid || !classroom?.students.includes(u.id) || !assignment) return null;
  return { lesson, classroom, sid: u.id };
}

function lessonFinishSummary(lesson, classroom, sid) {
  const sections = lesson.sections.map((section, index) => {
    const tasks = section.ex.filter(ex => graded(ex) && !ex.hidden);
    const missing = tasks.filter(ex => !answered(ex, `${sid}|${classroom.id}|${ex.id}`));
    return { title: section.title, index, total: tasks.length, done: tasks.length - missing.length, missing };
  });
  const auto = lesson.sections.flatMap(section => section.ex)
    .filter(ex => !ex.hidden && T[ex.type]?.auto)
    .map(ex => S.answers[`${sid}|${classroom.id}|${ex.id}`]).filter(Boolean);
  return { sections, remaining: sections.reduce((count, sec) => count + sec.missing.length, 0), correct: auto.filter(answer => answer.ok).length, auto: auto.length };
}

function openLessonFinishDialog(html) {
  openModal(html, 'finish-dialog');
  $('#modal-root .modal')?.setAttribute('aria-labelledby', 'finish-title');
}

function requestLessonFinish() {
  const context = studentLessonContext();
  if (!context) return;
  const { lesson, classroom, sid } = context;
  if (lessonStats(lesson, sid, classroom.id).finished) { showLessonResults(context, false); return; }
  const { sections, remaining } = lessonFinishSummary(lesson, classroom, sid);
  if (!remaining) { finishStudentLesson(); return; }
  const missing = sections.filter(section => section.missing.length);
  openLessonFinishDialog(`<div class="finish-header"><div class="finish-icon finish-warning">${I('list', 's24')}</div><h2 id="finish-title" tabindex="-1" autofocus>Остались задания</h2><p>Можно вернуться к ним или завершить урок сейчас. Уже отправленные ответы сохранятся.</p></div>
    <ul class="finish-section-list">${missing.map(section => `<li><button type="button" data-act="lesson-return" data-section="${section.index}"><span>${esc(section.title)}</span><strong>${section.missing.length} ${plural(section.missing.length, 'задание', 'задания', 'заданий')}</strong>${I('right', 's16')}</button></li>`).join('')}</ul>
    <div class="modal-actions finish-actions"><button class="btn primary" data-act="lesson-return" data-section="${missing[0].index}">Вернуться к заданиям</button><button class="btn" data-act="lesson-confirm">Закончить всё равно</button></div>`);
}

function returnToLessonTask(index) {
  const context = studentLessonContext();
  if (!context) return;
  const { lesson, classroom, sid } = context;
  const section = lessonFinishSummary(lesson, classroom, sid).sections[index];
  const exercise = section?.missing[0];
  closeModal();
  if (!exercise) return;
  const hash = `#/s/lesson/${classroom.id}/${lesson.id}?s=${index}&exercise=${encodeURIComponent(exercise.id)}`;
  if (location.hash === hash) scrollToLessonExercise(exercise.id);
  else location.hash = hash;
}

function scrollToLessonExercise(id) {
  const exercise = document.getElementById('ex-' + id);
  if (!exercise) return;
  exercise.tabIndex = -1;
  exercise.focus({ preventScroll: true });
  exercise.scrollIntoView({ block: 'start' });
}

let finishingCloudLesson = false;
async function finishStudentLesson(allowIncomplete = false) {
  if (!LL_CLOUD) S = loadStore() || S;
  const context = studentLessonContext();
  if (!context) return;
  const { lesson, classroom, sid } = context;
  const key = lessonCompletionKey(sid, classroom.id, lesson.id);
  const completions = (S.lessonCompletions ||= {});
  const first = !completions[key];
  if (first) {
    if (finishingCloudLesson) return;
    let at = Date.now();
    if (LL_CLOUD) {
      finishingCloudLesson = true;
      try { at = await Cloud.finish(classroom.id, lesson.id, allowIncomplete); }
      catch (error) { toast(cloudError(error), 'err'); return; }
      finally { finishingCloudLesson = false; }
      if (me()?.id !== sid) return;
    }
    (S.lessonCompletions ||= {})[key] = { at };
    const date = today();
    (S.activity[sid] ||= {})[date] = (S.activity[sid][date] || 0) + 1;
    save();
  }
  if ($('#modal-root .overlay')) closeModal();
  render();
  $('[data-act="lesson-finish"]')?.focus({ preventScroll: true });
  showLessonResults(context, first);
}

function showLessonResults({ lesson, classroom, sid }, celebrate) {
  const stats = lessonStats(lesson, sid, classroom.id);
  const { sections, remaining, correct, auto } = lessonFinishSummary(lesson, classroom, sid);
  const current = classroom.lessons.findIndex(item => item.id === lesson.id);
  const next = classroom.lessons.slice(current + 1).find(item => {
    const candidate = lessonOf(item.id);
    return lessonOpenFor(classroom, item, sid) && candidate && !item.passed && !lessonStats(candidate, sid, classroom.id).finished;
  });
  const confetti = celebrate && !matchMedia('(prefers-reduced-motion: reduce)').matches
    ? `<div class="confetti" aria-hidden="true">${Array.from({ length: 22 }, (_, i) => `<i style="left:${(i * 37) % 100}%;--confetti-color:${['#64cfab', '#f6bd62', '#a3a8f1', '#5bbbd5'][i % 4]};animation-delay:${(i % 7) * .05}s"></i>`).join('')}</div>`
    : '';
  openLessonFinishDialog(`<div class="finish-header finish-celebration">${confetti}<div class="finish-icon finish-trophy">${I('trophy', 's24')}</div><h2 id="finish-title" tabindex="-1" autofocus>Поздравляем, урок окончен!</h2><p>${esc(lesson.title)}</p></div>
    <div class="finish-metrics"><div><strong>${stats.done}/${stats.total}</strong><span>выполнено</span></div>${auto ? `<div><strong>${correct}/${auto}</strong><span>верно с автопроверкой</span></div>` : ''}${remaining ? `<div><strong>${remaining}</strong><span>пропущено</span></div>` : ''}</div>
    ${sections.some(section => section.total) ? `<details class="finish-details"><summary>По разделам</summary><ul class="finish-section-list">${sections.filter(section => section.total).map(section => `<li><div><span>${esc(section.title)}</span><strong>${section.done}/${section.total}</strong></div></li>`).join('')}</ul></details>` : ''}
    <div class="modal-actions finish-actions"><a class="btn ${next ? '' : 'primary'}" href="#/s/home" data-act="modal-close">На главную</a>${next ? `<a class="btn primary" href="#/s/lesson/${classroom.id}/${next.id}" data-act="modal-close">Следующий урок ${I('right', 's16')}</a>` : ''}</div>`);
}

const SACT = {
  'lesson-finish': () => requestLessonFinish(),
  'lesson-confirm': () => finishStudentLesson(true),
  'lesson-return': el => returnToLessonTask(Number(el.dataset.section)),
  's-class': el => studentClassModal(el.dataset.c),
  's-goal': el => { (S.prefs[me().id] ||= { modes: ['choose'], per: 10 }).goal = Number(el.dataset.v); save(); render(); toast('Цель на день сохранена', 'ok'); },
  's-cview': el => { (S.prefs[me().id] ||= { modes: ['choose'], per: 10 }).cview = el.dataset.v; save(); render(); },
};

/* ---------- «Мой путь»: the student's way through one class ---------- */
function bestStreak(userId) {
  const days = Object.keys(S.activity[userId] || {}).filter(d => S.activity[userId][d]).sort();
  let best = 0, run = 0, prev = null;
  for (const d of days) { run = prev && ymd(addDays(new Date(prev + 'T12:00'), 1)) === d ? run + 1 : 1; best = Math.max(best, run); prev = d; }
  return best;
}
// Share of right answers in auto-checked exercises of this class (final tests count by their best attempt).
function classAccuracy(c, sid) {
  let right = 0, all = 0;
  for (const [k, a] of Object.entries(S.answers)) {
    const [who, cid] = k.split('|'); if (who !== sid || cid !== c.id || !a || a.partial) continue;
    if (a.final) { right += a.best || 0; all += a.total || 0; }
    else if (Array.isArray(a.items)) { right += a.items.filter(Boolean).length; all += a.items.length; }
  }
  return all ? Math.round(right / all * 100) : null;
}
function pathAchievements(c, sid, p) {
  const words = (S.words[sid] || []).length, best = bestStreak(sid);
  const perfect = p.items.some(x => x.f && x.f.total && x.f.best === x.f.total);
  return [
    ['zap', 'Первый урок', p.done >= 1, ''],
    ['flame', '5 дней подряд', best >= 5, `${Math.min(best, 5)}/5`],
    ['circleCheck', 'Этап пройден', p.stages.some(s => s.done && s.items.length), ''],
    ['target', 'Тест без ошибок', perfect, ''],
    ['bookOpen', '100 слов', words >= 100, `${Math.min(words, 100)}/100`],
    ['trophy', 'Класс окончен', p.finished, `${p.done}/${p.total}`],
  ];
}
function viewSPath(cid) {
  const c = cls_(cid), u = me();
  if (!c || !c.students.includes(u.id)) return emptyBox('inbox', 'Класс не найден', 'Возможно, вас убрали из класса.', '<a class="btn mt" href="#/s/home">На главную</a>');
  const p = classPath(c, u.id), pct = p.total ? Math.round(p.done / p.total * 100) : 0;
  const finals = p.items.filter(x => x.final), passedFinals = finals.filter(x => x.done).length;
  const words = (S.words[u.id] || []).length, learned = (S.words[u.id] || []).filter(w => w.lvl >= 2).length;
  const acc = classAccuracy(c, u.id), st = streak(u.id), best = bestStreak(u.id);
  const stageNow = p.stages.find(s => s.items.includes(p.now)) || p.stages.find(s => !s.done);
  const head = p.finished ? 'Класс окончен — поздравляем!' : p.total ? `До конца класса ${plural(p.left, 'остался', 'осталось', 'осталось')} ${p.left} ${plural(p.left, 'урок', 'урока', 'уроков')}` : 'Уроков пока нет';
  const node = x => {
    const href = x.l && (x.status === 'done' || x.status === 'now' || x.status === 'open') ? `#/s/lesson/${c.id}/${x.cl.id}` : '';
    const icon = x.status === 'done' ? (x.final ? 'award' : 'check') : x.status === 'now' ? 'play' : x.status === 'open' ? (x.final ? 'award' : 'bookOpen') : 'lock';
    const prev = p.items[x.i - 1], gate = gateLesson(c, x.cl, u.id);
    const sub = x.status === 'done' ? (x.f?.used ? `Пройден · итоговый тест ${x.f.best} из ${x.f.total}` : 'Пройден')
      : x.status === 'now' ? (x.f?.out ? 'Попытки теста закончились — обратитесь к преподавателю' : x.stats?.done ? `Сейчас здесь · ${x.stats.done} из ${x.stats.total} заданий` : 'Сейчас здесь · можно начинать')
      : x.status === 'open' ? 'Открыт'
      : x.status === 'locked' ? (gate ? `Откроется после урока «${esc(lessonTitle(gate))}»` : 'Откроется позже')
      : 'Учитель откроет позже';
    const tag = x.status === 'now' && x.stats?.done ? `<span class="badge warn">${x.stats.pct}%</span>` : x.final ? `<span class="badge">${I('award')} Итоговый тест${x.f ? ` · нужно ${x.f.pass} из ${x.f.total}` : ''}</span>` : '';
    const inner = `<span class="path-dot">${I(icon, 's20')}</span><span class="grow"><span class="b path-name">${esc(lessonTitle(x.cl))}</span><span class="row wrap gap-s">${tag}</span><span class="xs muted">${sub}</span></span>${x.status === 'now' ? `<span class="btn sm primary">${x.stats?.done ? 'Продолжить' : 'Начать'}</span>` : ''}`;
    return `${x.i ? `<span class="path-line ${prev?.done ? 'ok' : ''}" aria-hidden="true"></span>` : ''}${href ? `<a class="path-node is-${x.status} ${x.final ? 'is-final' : ''}" href="${href}">${inner}</a>` : `<div class="path-node is-${x.status} ${x.final ? 'is-final' : ''}">${inner}</div>`}`;
  };
  const stages = p.stages.map(s => `<div class="path-stage ${s.done ? 'is-done' : ''}"><span class="b">Этап ${s.n}</span><span class="xs muted">${s.done ? 'пройден' : `${s.items.filter(x => x.done).length} из ${s.items.length}`}</span></div>${s.items.map(node).join('')}`).join('');
  const finish = p.total ? `<span class="path-line ${p.finished ? 'ok' : ''}" aria-hidden="true"></span><div class="path-node is-finish ${p.finished ? 'is-done' : 'is-locked'}"><span class="path-dot">${I('trophy', 's20')}</span><span class="grow"><span class="b path-name">Финиш: класс окончен</span><span class="xs muted">${p.finished ? 'Все уроки пройдены' : `Ещё ${p.left} ${plural(p.left, 'урок', 'урока', 'уроков')}`}</span></span></div>` : '';
  const badges = pathAchievements(c, u.id, p).map(([ic, name, on, prog]) => `<div class="path-badge ${on ? 'on' : ''}">${I(ic, 's24')}<span class="b">${name}</span>${!on && prog ? `<span class="xs muted">${prog}</span>` : on ? `<span class="xs">${I('check', 's16')} получено</span>` : ''}</div>`).join('');
  return `${crumbs([['Главная', '#/s/home'], [c.title]])}${pageHead('Мой путь', `${esc(c.title)} · преподаватель ${esc(userById(c.teacherId)?.name || '')}`)}
    <div class="card"><div class="row wrap"><div class="grow"><h2 style="margin:0">${head}</h2><div class="small muted mt-s">Пройдено ${p.done} из ${p.total} ${plural(p.total, 'урока', 'уроков', 'уроков')} · ${pct}%</div></div>${stageNow && p.stages.length > 1 ? `<span class="badge brand">${I('sortList')} Этап ${stageNow.n} из ${p.stages.length}</span>` : ''}</div>
    <div class="bar mt" role="progressbar" aria-label="Пройдено уроков" aria-valuenow="${pct}"><i style="width:${pct}%"></i></div></div>
    <div class="grid g4 path-stats">
      <div class="stat"><div class="ibox accent">${I('flame')}</div><div><div class="k">Дней подряд</div><div class="v">${st}</div><div class="s">Лучшая серия: ${best}</div></div></div>
      <div class="stat"><div class="ibox">${I('award')}</div><div><div class="k">Итоговые тесты</div><div class="v">${passedFinals}<span class="small muted" style="font-weight:600"> из ${finals.length}</span></div><div class="s">${finals.length ? 'Сдано' : 'В классе нет тестов'}</div></div></div>
      <a class="stat" href="#/s/words"><div class="ibox indigo">${I('translate')}</div><div><div class="k">Слова</div><div class="v">${words}</div><div class="s">Выучено ${learned}</div></div></a>
      <div class="stat"><div class="ibox">${I('target')}</div><div><div class="k">Точность</div><div class="v">${acc == null ? '—' : acc + '%'}</div><div class="s">Верных ответов</div></div></div>
    </div>
    <div class="card"><div class="card-head"><h2>Путь класса</h2></div>${p.total ? `<div class="path">${stages}${finish}</div>` : emptyBox('book', 'Уроков пока нет', 'Преподаватель добавит уроки, и путь появится здесь.')}</div>
    <div class="card"><div class="card-head"><h2>Достижения</h2></div><div class="path-badges">${badges}</div></div>`;
}

/* ---------- daily goal (used by «План на день») ---------- */
const DAY_GOALS = [3, 5, 10, 20];
const dayGoal = u => DAY_GOALS.includes(S.prefs[u.id]?.goal) ? S.prefs[u.id].goal : 5;
