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

function practiceSpotlight(classes, user) {
  const classroom = classes.find(c => c.lessons.some(item => item.open && lessonOf(item.id)?.overview));
  const assignment = classroom?.lessons.find(item => item.open && lessonOf(item.id)?.overview);
  const lesson = assignment && lessonOf(assignment.id);
  if (!lesson?.overview || !classroom) return '';
  const { done, pct, finished } = lessonStats(lesson, user.id, classroom.id);
  const base = `#/s/lesson/${classroom.id}/${lesson.id}`;
  const resume = done && !finished && pct < 100 ? nextLessonSection(lesson, user.id, classroom.id) : 0;
  const [topic, ...subtitle] = lesson.title.split(': ');
  const skills = [['reading', 'bookOpen', 'Reading'], ['listening', 'headphones', 'Listening'], ['production', 'mic', 'Speaking'], ['grammar', 'textCursor', 'Grammar']];
  return `<section class="practice-spotlight" aria-labelledby="practice-title">
    <div class="practice-copy"><div class="practice-meta"><span>${esc(lesson.overview.level)}</span><span>${I('clock', 's16')} ${lesson.overview.minutes} мин</span>${done ? `<span>${pct}% пройдено</span>` : ''}</div>
    <h2 id="practice-title" lang="en"><span>${esc(topic)}</span>${subtitle.length ? `<br>${esc(subtitle.join(': '))}` : ''}</h2><p lang="en">${esc(lesson.overview.description)}</p>
    <a class="btn glass-cta" href="${base}?s=${!finished && pct === 100 ? lesson.sections.length - 1 : resume}">${finished ? 'Открыть урок' : pct === 100 ? 'Завершить урок' : done ? 'Продолжить урок' : 'Начать урок'} ${I('right', 's16')}</a></div>
    <div class="practice-skills" aria-label="Быстрый переход к разделам">${skills.map(([key, icon, name]) => {
      const index = lesson.sections.findIndex(sec => sec.skill === key || sec.id === `${lesson.id}-${key}`);
      return index < 0 ? '' : `<a class="practice-skill skill-${key}" href="${base}?s=${index}"><span class="skill-glass">${I(icon, 's24')}</span><span lang="en">${name}</span>${I('right', 's16')}</a>`;
    }).join('')}</div></section>`;
}

function viewSHome() {
  const u = me(), classes = myClasses(u);
  const inProgress = []; let passed = 0, opened = 0; classes.forEach(c => c.lessons.filter(cl => cl.open).forEach(cl => { const l = lessonOf(cl.id); if (!l) return; opened++; const s = lessonStats(l, u.id, c.id); if (!s.finished && !cl.passed) inProgress.push({ c, cl, l, s }); else passed++; }));
  inProgress.sort((a, b) => Number(b.s.done > 0) - Number(a.s.done > 0));
  const due = dueWords(u).length;
  const cms = myComments(u).slice(0, 3);
  const view = S.prefs[u.id]?.cview || 'list';
  const hour = new Date().getHours(); const hello = hour < 5 ? 'Доброй ночи' : hour < 12 ? 'Доброе утро' : hour < 18 ? 'Добрый день' : 'Добрый вечер';
  const top = inProgress[0];
  const ring = pct => { const r = 26, c = 2 * Math.PI * r; return `<svg class="ring" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="${r}" fill="none" stroke="currentColor" stroke-opacity=".22" stroke-width="6"/><circle cx="32" cy="32" r="${r}" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - pct / 100)}" transform="rotate(-90 32 32)"/><text x="32" y="37" text-anchor="middle" font-size="14" font-weight="650" fill="currentColor">${pct}%</text></svg>`; };
  const heroHtml = top ? (() => { const { c, cl, l, s } = top; const si = s.pct === 100 ? l.sections.length - 1 : s.done ? nextLessonSection(l, u.id, c.id) : 0; return `<section class="continue" aria-label="Продолжить урок">${ring(s.pct)}<div><div class="eyebrow">${s.done ? 'Продолжить урок' : 'Следующий урок'}</div><h2>${esc(l.title)}</h2><div class="sub">${esc(c.title)} · секция «${esc(l.sections[si]?.title || '')}» · ${s.done} из ${s.total} заданий</div><div class="bar"><i style="width:${s.pct}%"></i></div></div><a class="btn" href="#/s/lesson/${c.id}/${cl.id}?s=${si}">${I('play', 's16')} ${s.pct === 100 ? 'Завершить' : s.done ? 'Продолжить' : 'Начать урок'}</a></section>`; })() : '';
  return `${pageHead(`${hello}, ${esc(u.name.split(' ')[0])}`, 'Что сегодня и что осталось сделать.')}
    ${practiceSpotlight(classes, u)}
    ${heroHtml}
    <div class="grid g3">
      <div class="stat"><div class="ibox accent">${I('trophy')}</div><div><div class="k">Пройдено уроков</div><div class="v">${passed}<span class="small muted" style="font-weight:600"> из ${opened}</span></div><div class="s">${opened ? 'Из открытых учителем' : 'Учитель ещё не открыл уроки'}</div></div></div>
      <div class="stat"><div class="ibox">${I('bookOpen')}</div><div><div class="k">Осталось уроков</div><div class="v">${inProgress.length}</div><div class="s">${inProgress.length ? 'Можно начать или продолжить' : 'Всё выполнено'}</div></div></div>
      <a class="stat" href="#/s/words"><div class="ibox indigo">${I('translate')}</div><div><div class="k">Слова на повторении</div><div class="v">${due}</div><div class="s">${due ? 'Нажмите, чтобы повторить' : 'На сегодня всё'}</div></div></a>
    </div>
    ${inProgress.length > 1 ? `<div class="card mt"><div class="card-head"><h2>Другие уроки в процессе</h2></div>${inProgress.slice(1, 5).map(({ c, cl, l, s }) => { const si = s.pct === 100 ? l.sections.length - 1 : s.done ? nextLessonSection(l, u.id, c.id) : 0; return `<div class="list-row mobile-summary">${coverEl(c)}<div class="grow"><div class="b">${esc(l.title)}</div><div class="meta">${esc(c.title)} · следующая секция: ${esc(l.sections[si]?.title || '')}</div></div><div class="mobile-meter"><div class="row gap-s"><div class="bar grow"><i style="width:${s.pct}%"></i></div><span class="xs b">${s.pct}%</span></div></div><a class="btn sm primary mobile-action" href="#/s/lesson/${c.id}/${cl.id}?s=${si}">${s.pct === 100 ? 'Завершить' : s.done ? 'Продолжить' : 'Начать'}</a></div>`; }).join('')}</div>` : ''}
    ${cms.length ? `<div class="card"><div class="card-head"><h2>Комментарии учителя</h2></div>${cms.map(({ c, exId, cid }) => { const loc = lessonLoc(exId); const l = loc && lessonOf(loc.lid); const ex = l && findEx(l, exId); const exo = ex && ex.list[ex.i]; const by = userById(c.by); return `<a class="list-row" href="${loc ? `#/s/lesson/${cid}/${loc.lid}?s=${loc.si}` : '#/s/home'}">${avatar(by, 'sm')}<div class="grow"><div class="small b">${esc(exo?.title || 'Задание')} <span class="muted" style="font-weight:500">· ${esc(l?.title || '')}</span></div><div class="small muted" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(c.text)}</div></div><span class="xs muted nowrap">${ago(c.at)}</span>${I('right', 's16')}</a>`; }).join('')}</div>` : ''}
    <div class="card${inProgress.length > 1 || cms.length ? '' : ' mt'}"><div class="card-head"><h2>Мои классы</h2><div class="seg" role="group" aria-label="Вид"><button class="${view === 'list' ? 'on' : ''}" data-act="s-cview" data-v="list" aria-label="Списком">${I('list', 's16')}</button><button class="${view === 'grid' ? 'on' : ''}" data-act="s-cview" data-v="grid" aria-label="Плиткой">${I('grid', 's16')}</button></div></div>
    ${!classes.length ? emptyBox('inbox', 'Классов пока нет', `Попросите преподавателя добавить вас в класс по почте ${u.email}.`) :
      view === 'list' ? classes.map(c => { const open = c.lessons.filter(l => l.open); return `<div class="cls mobile-summary">${coverEl(c)}<div class="grow"><div class="b">${esc(c.title)}</div><div class="row wrap gap-s mt-s"><span class="badge">${I('user')} ${esc(userById(c.teacherId)?.name || '')}</span><span class="badge">${I('book')} ${open.length} ${plural(open.length, 'урок', 'урока', 'уроков')}</span></div></div><button class="btn mobile-action" data-act="s-class" data-c="${c.id}">Открыть ${I('right', 's16')}</button></div>`; }).join('')
        : `<div class="cls-grid">${classes.map(c => `<button class="tile" data-act="s-class" data-c="${c.id}"><div class="art" style="background:${c.color}">${I(TYPE_ICON[c.type])}</div><div class="body"><div class="b">${esc(c.title)}</div><span class="small muted">${esc(userById(c.teacherId)?.name || '')}</span></div></button>`).join('')}</div>`}</div>`;
}
function studentClassModal(cid) {
  const c = cls_(cid), u = me(); const open = c.lessons.filter(l => l.open);
  const passed = open.filter(cl => cl.passed || lessonStats(lessonOf(cl.id), u.id, cid).finished).length;
  openModal(`<div class="row mb">${coverEl(c)}<div class="grow"><h2 style="margin:0;padding:0">${esc(c.title)}</h2><p class="small muted">Пройдено ${passed} из ${open.length} · преподаватель ${esc(userById(c.teacherId)?.name || '')}</p></div></div>
    <div>${open.length ? open.map((cl, i) => { const l = lessonOf(cl.id); const s = lessonStats(l, u.id, cid); const done = cl.passed || s.finished; return `<div class="lesson-row mobile-summary modal-lesson-row"><span class="num ${done ? 'ok' : ''}">${done ? I('check', 's16') : i + 1}</span><div class="grow"><div class="b">${esc(l.title)}</div><div class="class-lesson-status"><div class="bar grow" role="progressbar" aria-label="Выполнено заданий" aria-valuenow="${s.pct}"><i style="width:${s.pct}%"></i></div><span class="xs muted">${done ? `Завершён${s.pct < 100 && s.total ? ` · ${s.pct}% выполнено` : ''}` : s.pct === 100 ? 'Готов к завершению' : s.done ? `${s.pct}% выполнено` : 'Ещё не начат'}</span></div></div><a class="btn sm mobile-action ${done ? '' : 'primary'}" href="#/s/lesson/${c.id}/${cl.id}?s=${!done && s.pct === 100 ? l.sections.length - 1 : !done && s.done ? nextLessonSection(l, u.id, cid) : 0}" data-act="modal-close">${done ? 'Открыть снова' : s.pct === 100 ? 'Завершить' : s.done ? 'Продолжить' : 'Открыть урок'}</a></div>`; }).join('') : emptyBox('lock', 'Уроки ещё закрыты', 'Преподаватель откроет урок, и он появится здесь.')}</div>`, 'lg student-class-dialog');
}
function viewSLesson(cid, lid, q) {
  const c = cls_(cid), l = lessonOf(lid), u = me(); const cl = c?.lessons.find(x => x.id === lid);
  if (!c || !l || !cl || !c.students.includes(u.id)) return emptyBox('lock', 'Урок недоступен', 'Возможно, преподаватель его ещё не открыл.', '<a class="btn mt" href="#/s/home">В кабинет</a>');
  if (!cl.open) return emptyBox('lock', 'Урок закрыт', 'Преподаватель откроет его позже — вы получите уведомление.', '<a class="btn mt" href="#/s/home">В кабинет</a>');
  if (!LP || LP.l !== l || LP.cid !== cid) LP = { l, sid: u.id, cid };
  const ctx = { who: u.id, cid, mode: 'student', teacher: false, noReveal: LL_CLOUD || c.settings.hideAnswers,
    finished: LL_CLOUD && lessonStats(l, u.id, cid).finished };
  const detail = l.overview ? `<div class="lesson-overview"><span>${esc(l.overview.level)}</span><span>${I('clock', 's16')} ${l.overview.minutes} мин</span></div><p lang="en">${esc(l.overview.description)}</p>` : `<p>${esc(c.title)} · ${esc(userById(c.teacherId)?.name || '')}</p>`;
  const top = `${crumbs([['Кабинет', '#/s/home'], [c.title], [l.title]])}<div class="page-head ${l.overview ? 'lesson-hero' : ''}"><div>${l.overview ? `<h1 lang="en">${esc(l.title)}</h1>` : `<h1>${esc(l.title)}</h1>`}${detail}</div></div>`;
  return top + lessonView({ lesson: l, sec: q.s ?? 0, ctx, base: `#/s/lesson/${cid}/${lid}`, asideTop: lessonProgressHtml() });
}

/* ---------- settings (both roles) ---------- */
function viewSettings() {
  const u = me(), theme = document.documentElement.dataset.theme || 'auto';
  return `${pageHead('Настройки', 'Профиль, вход и оформление.')}
    <div style="max-width:680px">
    <form id="pf" class="card"><div class="card-head"><h2>Профиль</h2></div><div class="row mb">${avatar(u, 'lg')}<div><div class="b">${esc(u.name)}</div><div class="small muted">${u.role === 'teacher' ? 'Преподаватель' : 'Ученик'} · ${esc(u.email)}</div></div></div>
      <div class="field"><label class="label" for="pf-n">Имя</label><input class="input" id="pf-n" name="name" value="${esc(u.name)}"></div>
      <div class="field"><label class="label" for="pf-e">Электронная почта</label><input class="input" id="pf-e" value="${esc(u.email)}" disabled></div>
      <div class="field"><span class="label">Цвет аватара</span><div class="row wrap gap-s">${COLORS.map(c => `<label><input type="radio" name="color" value="${c}" ${u.color === c ? 'checked' : ''} class="sr"><span class="color-dot" style="background:${c};display:block"></span></label>`).join('')}</div></div>
      <button class="btn primary">Сохранить профиль</button></form>
    <form id="pwf" class="card"><div class="card-head"><h2>Пароль</h2></div><div class="grid g2"><div class="field"><label class="label" for="pw-o">Текущий пароль</label><input class="input" id="pw-o" type="password" name="old" autocomplete="current-password"></div><div class="field"><label class="label" for="pw-n">Новый пароль</label><input class="input" id="pw-n" type="password" name="nw" minlength="6" autocomplete="new-password"><div class="hint">Минимум 6 символов</div></div></div><button class="btn">Изменить пароль</button></form>
    <div class="card"><div class="card-head"><h2>Оформление</h2></div><div class="seg" role="radiogroup" aria-label="Тема">${[['auto', 'gear', 'Как в системе'], ['light', 'sun', 'Светлая'], ['dark', 'moon', 'Тёмная']].map(([k, ic, l]) => `<button class="${theme === k ? 'on' : ''}" data-act="theme" data-t="${k}" role="radio" aria-checked="${theme === k}">${I(ic, 's16')} ${l}</button>`).join('')}</div></div>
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
  const assignment = classroom?.lessons.find(item => item.id === lesson?.id && item.open);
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
    return item.open && candidate && !item.passed && !lessonStats(candidate, sid, classroom.id).finished;
  });
  const confetti = celebrate && !matchMedia('(prefers-reduced-motion: reduce)').matches
    ? `<div class="confetti" aria-hidden="true">${Array.from({ length: 22 }, (_, i) => `<i style="left:${(i * 37) % 100}%;--confetti-color:${['#64cfab', '#f6bd62', '#a3a8f1', '#5bbbd5'][i % 4]};animation-delay:${(i % 7) * .05}s"></i>`).join('')}</div>`
    : '';
  openLessonFinishDialog(`<div class="finish-header finish-celebration">${confetti}<div class="finish-icon finish-trophy">${I('trophy', 's24')}</div><h2 id="finish-title" tabindex="-1" autofocus>Поздравляем, урок окончен!</h2><p>${esc(lesson.title)}</p></div>
    <div class="finish-metrics"><div><strong>${stats.done}/${stats.total}</strong><span>выполнено</span></div>${auto ? `<div><strong>${correct}/${auto}</strong><span>верно с автопроверкой</span></div>` : ''}${remaining ? `<div><strong>${remaining}</strong><span>пропущено</span></div>` : ''}</div>
    ${sections.some(section => section.total) ? `<details class="finish-details"><summary>По разделам</summary><ul class="finish-section-list">${sections.filter(section => section.total).map(section => `<li><div><span>${esc(section.title)}</span><strong>${section.done}/${section.total}</strong></div></li>`).join('')}</ul></details>` : ''}
    <div class="modal-actions finish-actions"><a class="btn ${next ? '' : 'primary'}" href="#/s/home" data-act="modal-close">В кабинет</a>${next ? `<a class="btn primary" href="#/s/lesson/${classroom.id}/${next.id}" data-act="modal-close">Следующий урок ${I('right', 's16')}</a>` : ''}</div>`);
}

const SACT = {
  'lesson-finish': () => requestLessonFinish(),
  'lesson-confirm': () => finishStudentLesson(true),
  'lesson-return': el => returnToLessonTask(Number(el.dataset.section)),
  's-class': el => studentClassModal(el.dataset.c),
  's-cview': el => { (S.prefs[me().id] ||= { modes: ['choose'], per: 10 }).cview = el.dataset.v; save(); render(); },
};
