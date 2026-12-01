'use strict';
/* =========================================================
   Student side: cabinet, lessons; shared settings
   ========================================================= */
let LP = null; // current lesson progress context for live updates
function lessonProgressHtml() {
  if (!LP) return '';
  const s = lessonStats(LP.l, LP.sid, LP.cid);
  return `<div class="toc" id="lesson-progress"><div class="toc-head">${I('target', 's16')} Прогресс урока</div><div style="padding:0 8px 8px"><div class="row"><div class="bar grow ${s.pct === 100 ? 'ok' : ''}"><i style="width:${s.pct}%"></i></div><span class="small b">${s.pct}%</span></div><div class="xs muted mt-s">${s.done} из ${s.total} ${plural(s.total, 'задания', 'заданий', 'заданий')} выполнено${s.pct === 100 ? ' — урок пройден' : ''}</div></div></div>`;
}
const myComments = u => Object.entries(S.comments).filter(([k]) => k.startsWith(u.id + '|')).map(([k, c]) => ({ k, c, exId: k.split('|')[2], cid: k.split('|')[1] })).sort((a, b) => b.c.at - a.c.at);

function viewSHome() {
  const u = me(), classes = myClasses(u);
  const inProgress = []; let passed = 0, opened = 0; classes.forEach(c => c.lessons.filter(cl => cl.open).forEach(cl => { const l = lessonOf(cl.id); if (!l) return; opened++; const s = lessonStats(l, u.id, c.id); if (s.pct < 100 && !cl.passed) inProgress.push({ c, cl, l, s }); else passed++; }));
  const due = dueWords(u).length;
  const cms = myComments(u).slice(0, 3);
  const view = S.prefs[u.id]?.cview || 'list';
  const hour = new Date().getHours(); const hello = hour < 5 ? 'Доброй ночи' : hour < 12 ? 'Доброе утро' : hour < 18 ? 'Добрый день' : 'Добрый вечер';
  return `${pageHead(`${hello}, ${esc(u.name.split(' ')[0])}`, 'Что сегодня и что осталось сделать.')}
    <div class="grid g3">
      <div class="stat"><div class="ibox accent">${I('trophy')}</div><div><div class="k">Пройдено уроков</div><div class="v">${passed}<span class="small muted" style="font-weight:600"> из ${opened}</span></div><div class="s">${opened ? 'Из открытых учителем' : 'Учитель ещё не открыл уроки'}</div></div></div>
      <div class="stat"><div class="ibox">${I('bookOpen')}</div><div><div class="k">Уроки в процессе</div><div class="v">${inProgress.length}</div><div class="s">${inProgress.length ? 'Продолжите, где остановились' : 'Всё выполнено'}</div></div></div>
      <a class="stat" href="#/s/words"><div class="ibox indigo">${I('translate')}</div><div><div class="k">Слова на повторении</div><div class="v">${due}</div><div class="s">${due ? 'Нажмите, чтобы повторить' : 'На сегодня всё'}</div></div></a>
    </div>
    ${inProgress.length ? `<div class="card mt"><div class="card-head"><h2>Продолжить</h2></div>${inProgress.slice(0, 4).map(({ c, cl, l, s }) => { const si = Math.max(0, l.sections.findIndex(x => !sectionDone(x, u.id, c.id))); return `<div class="list-row">${coverEl(c)}<div class="grow"><div class="b">${esc(l.title)}</div><div class="meta">${esc(c.title)} · следующая секция: ${esc(l.sections[si]?.title || '')}</div></div><div style="width:150px"><div class="row gap-s"><div class="bar grow"><i style="width:${s.pct}%"></i></div><span class="xs b">${s.pct}%</span></div></div><a class="btn sm primary" href="#/s/lesson/${c.id}/${cl.id}?s=${si}">${s.done ? 'Продолжить' : 'Начать'}</a></div>`; }).join('')}</div>` : ''}
    ${cms.length ? `<div class="card"><div class="card-head"><h2>Комментарии учителя</h2></div>${cms.map(({ c, exId, cid }) => { const loc = lessonLoc(exId); const l = loc && lessonOf(loc.lid); const ex = l && findEx(l, exId); const exo = ex && ex.list[ex.i]; const by = userById(c.by); return `<a class="list-row" href="${loc ? `#/s/lesson/${cid}/${loc.lid}?s=${loc.si}` : '#/s/home'}">${avatar(by, 'sm')}<div class="grow"><div class="small b">${esc(exo?.title || 'Задание')} <span class="muted" style="font-weight:500">· ${esc(l?.title || '')}</span></div><div class="small muted" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(c.text)}</div></div><span class="xs muted nowrap">${ago(c.at)}</span>${I('right', 's16')}</a>`; }).join('')}</div>` : ''}
    <div class="card${inProgress.length || cms.length ? '' : ' mt'}"><div class="card-head"><h2>Мои классы</h2><div class="seg" role="group" aria-label="Вид"><button class="${view === 'list' ? 'on' : ''}" data-act="s-cview" data-v="list" aria-label="Списком">${I('list', 's16')}</button><button class="${view === 'grid' ? 'on' : ''}" data-act="s-cview" data-v="grid" aria-label="Плиткой">${I('grid', 's16')}</button></div></div>
    ${!classes.length ? emptyBox('inbox', 'Классов пока нет', `Попросите преподавателя добавить вас в класс по почте ${u.email}.`) :
      view === 'list' ? classes.map(c => { const open = c.lessons.filter(l => l.open); return `<div class="cls">${coverEl(c)}<div class="grow"><div class="b">${esc(c.title)}</div><div class="row wrap gap-s mt-s"><span class="badge">${I('user')} ${esc(userById(c.teacherId)?.name || '')}</span><span class="badge">${I('book')} ${open.length} ${plural(open.length, 'урок', 'урока', 'уроков')}</span></div></div><button class="btn" data-act="s-class" data-c="${c.id}">Открыть ${I('right', 's16')}</button></div>`; }).join('')
        : `<div class="cls-grid">${classes.map(c => `<button class="tile" data-act="s-class" data-c="${c.id}"><div class="art" style="background:${c.color}">${I(TYPE_ICON[c.type])}</div><div class="body"><div class="b">${esc(c.title)}</div><span class="small muted">${esc(userById(c.teacherId)?.name || '')}</span></div></button>`).join('')}</div>`}</div>`;
}
function studentClassModal(cid) {
  const c = cls_(cid), u = me(); const open = c.lessons.filter(l => l.open);
  const passed = open.filter(cl => cl.passed || lessonStats(lessonOf(cl.id), u.id, cid).pct === 100).length;
  openModal(`<div class="row mb">${coverEl(c)}<div class="grow"><h2 style="margin:0;padding:0">${esc(c.title)}</h2><p class="small muted">Пройдено ${passed} из ${open.length} · преподаватель ${esc(userById(c.teacherId)?.name || '')}</p></div></div>
    <div>${open.length ? open.map((cl, i) => { const l = lessonOf(cl.id); const s = lessonStats(l, u.id, cid); const done = cl.passed || s.pct === 100; return `<div class="lesson-row"><span class="num ${done ? 'ok' : ''}">${done ? I('check', 's16') : i + 1}</span><div class="grow"><div class="b">${esc(l.title)}</div><div class="row gap-s mt-s"><div class="bar" style="width:120px"><i style="width:${s.pct}%"></i></div><span class="xs muted">${done ? 'Пройден' : s.done ? `${s.pct}% выполнено` : 'Ещё не начат'}</span></div></div><a class="btn sm ${done ? '' : 'primary'}" href="#/s/lesson/${c.id}/${cl.id}" data-act="modal-close">${done ? 'Повторить' : s.done ? 'Продолжить' : 'Открыть урок'}</a></div>`; }).join('') : emptyBox('lock', 'Уроки ещё закрыты', 'Преподаватель откроет урок, и он появится здесь.')}</div>`, 'lg');
}
function viewSLesson(cid, lid, q) {
  const c = cls_(cid), l = lessonOf(lid), u = me(); const cl = c?.lessons.find(x => x.id === lid);
  if (!c || !l || !cl || !c.students.includes(u.id)) return emptyBox('lock', 'Урок недоступен', 'Возможно, преподаватель его ещё не открыл.', '<a class="btn mt" href="#/s/home">В кабинет</a>');
  if (!cl.open) return emptyBox('lock', 'Урок закрыт', 'Преподаватель откроет его позже — вы получите уведомление.', '<a class="btn mt" href="#/s/home">В кабинет</a>');
  LP = { l, sid: u.id, cid };
  const ctx = { who: u.id, cid, mode: 'student', teacher: false, noReveal: c.settings.hideAnswers };
  const top = `${crumbs([['Кабинет', '#/s/home'], [c.title], [l.title]])}<div class="page-head"><div><h1>${esc(l.title)}</h1><p>${esc(c.title)} · ${esc(userById(c.teacherId)?.name || '')}</p></div></div>`;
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
    <div class="card"><div class="card-head"><h2>Данные прототипа</h2></div><p class="small muted">Все данные хранятся только в этом браузере. Если что-то пошло не так, можно вернуть демо-данные.</p><div class="row wrap mt"><button class="btn sm" data-act="reset-data">${I('refresh', 's16')} Сбросить демо-данные</button><button class="btn sm ghost" data-act="logout">${I('logout', 's16')} Выйти из аккаунта</button></div></div>
    </div>`;
}
function settingsAfter() {
  const f = $('#pf'); if (f) f.onsubmit = e => { e.preventDefault(); const u = me(); u.name = f.name.value.trim() || u.name; u.color = f.color.value; save(); render(); toast('Профиль сохранён', 'ok'); };
  const p = $('#pwf'); if (p) p.onsubmit = e => { e.preventDefault(); const u = me(); if (u.pass !== pwHash(p.old.value, u.email)) { toast('Текущий пароль неверный', 'err'); return; } if (p.nw.value.length < 6) { toast('Новый пароль — минимум 6 символов', 'err'); return; } u.pass = pwHash(p.nw.value, u.email); save(); p.reset(); toast('Пароль изменён', 'ok'); };
}
const SACT = {
  's-class': el => studentClassModal(el.dataset.c),
  's-cview': el => { (S.prefs[me().id] ||= { modes: ['choose'], per: 10 }).cview = el.dataset.v; save(); render(); },
};
