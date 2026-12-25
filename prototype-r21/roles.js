'use strict';
/* =========================================================
   Roles, courses and groups (stage 1, 2026-12-19).
   In the code a role is called 'teacher' (shown as «Админ»), 'curator' («Куратор») or 'student' («Студент»),
   and a "class" is a group of a course.

   A course is a list of lessons, the same for all its groups: S.course = [{ id, title, color, lessons: [{ id, mode }], stages }].
   A group knows its course by c.course (empty: the first course, its id is 'course').
   Every group keeps its own copy of the list (the database checks access there). courseApply() rewrites the copies
   from the course before each save; a lesson with own: true keeps the access chosen for that group only.

   What a person may do is decided by the database (supabase/migrations/20261219000100_roles.sql).
   Here the buttons a curator cannot use are only hidden.
   ========================================================= */
const ROLE_NAMES = { teacher: 'Админ', curator: 'Куратор', student: 'Студент' };
const isStaff = (u = me()) => u?.role === 'teacher' || u?.role === 'curator';
const canEdit = (u = me()) => u?.role === 'teacher';
const deskId = () => S.desk || me()?.id;   // admins share the workspace of the first admin

/* ---------- courses ---------- */
function courses() {
  if (!canEdit()) return [];
  if (S.course?.length || !S.classes.length) return S.course ||= [];
  // The first time: the biggest group becomes the first course. What is open in a group stays open there.
  const all = S.classes.slice().sort((a, b) => b.lessons.length - a.lessons.length), first = all[0];
  const list = first.lessons.map(x => ({ id: x.id, mode: lessonMode(x), open: lessonMode(x) === 'open' }));
  for (const c of all.slice(1)) for (const x of c.lessons) if (!list.some(y => y.id === x.id)) list.push({ id: x.id, mode: 'closed', open: false });
  for (const c of all) for (const x of list) {
    const mine = c.lessons.find(y => y.id === x.id);
    if (!mine) c.lessons.push({ id: x.id, open: false, mode: 'closed', passed: null, ...(x.mode === 'closed' ? {} : { own: true }) });
    else if (lessonMode(mine) !== x.mode) mine.own = true;
  }
  S.course = [{ id: 'course', title: matOf(lessonOf(list[0]?.id)?.materialId)?.title || 'Курс 1', color: first.color || COLORS[0], lessons: list, ...(first.stages ? { stages: { ...first.stages } } : {}) }];
  courseApply();
  return S.course;
}
const course = id => courses().find(x => x.id === id);
const courseOf = c => c.course ? course(c.course) : courses()[0];   // a group made before there were courses belongs to the first one
const courseGroups = id => S.classes.filter(c => courseOf(c)?.id === id);
function courseApply() {
  for (const m of courses()) m.lessons = m.lessons.filter(x => S.lessons[x.id]);   // a deleted lesson leaves the courses too
  for (const c of S.classes) {
    const m = courseOf(c); if (!m) continue;
    const old = new Map(c.lessons.map(x => [x.id, x]));
    c.lessons = m.lessons.map(x => {
      const mine = old.get(x.id) || { id: x.id, passed: null };
      if (!mine.own) { mine.mode = lessonMode(x); mine.open = mine.mode === 'open'; }
      return mine;
    });
    if (m.img) c.img = m.img; else delete c.img;
    // The photo of a lesson is kept in the lesson; the group carries the list, so a student sees it on a closed lesson too.
    const pics = Object.fromEntries(m.lessons.filter(x => S.lessons[x.id].img).map(x => [x.id, S.lessons[x.id].img]));
    if (Object.keys(pics).length) c.pics = pics; else delete c.pics;
    if (m.stages && Object.keys(m.stages).length) c.stages = { ...m.stages }; else delete c.stages;
    const need = c.pass ?? m.pass; if (need == null) delete c.need; else c.need = need;   // the database reads only this one
  }
}
// The way back above a group: Курсы / the course / the group.
const groupCrumbs = c => canEdit() ? [['Курсы', '#/t/classes'], [courseOf(c)?.title || '', '#/t/course/' + courseOf(c)?.id]] : [['Мои группы', '#/t/classes']];
// Runs a change of access and tells the students for whom the lesson has just opened.
function accessChange(lid, change) {
  const open = () => new Map(S.classes.map(c => { const cl = c.lessons.find(x => x.id === lid); return [c.id, cl ? c.students.filter(sid => lessonOpenFor(c, cl, sid)) : []]; }));
  const before = open();
  change(); courseApply();
  for (const [cid, now] of open()) for (const sid of now) if (!before.get(cid)?.includes(sid)) notify(sid, `Открыт урок «${lessonOf(lid).title}»`, `#/s/lesson/${cid}/${lid}`);
  save(); render();
}
const modeToast = m => toast(m === 'open' ? 'Урок открыт студентам' : m === 'auto' ? 'Урок откроется после предыдущего' : 'Урок закрыт');
const modeButtons = (act, cid, lid, mode) => `<div class="seg lesson-mode mt-s" role="group" aria-label="Доступ к уроку">${LESSON_MODES.map(([m, ic, label]) => `<button class="${mode === m ? 'on' : ''}" data-act="${act}" data-m="${m}" data-c="${cid}" data-l="${lid}" aria-pressed="${mode === m}" title="${label}">${I(ic, 's16')}<span>${label}</span></button>`).join('')}</div>`;
const modeBadge = mode => { const [, ic, label] = LESSON_MODES.find(x => x[0] === mode); return `<span class="badge">${I(ic)} ${label}</span>`; };
const nStudents = n => `${n} ${plural(n, 'студент', 'студента', 'студентов')}`;
const nLessons = n => `${n} ${plural(n, 'урок', 'урока', 'уроков')}`;
const curatorName = c => c.curator ? c.curator.name || c.curator.email : '';
const curatorBadge = c => c.curator
  ? `<span class="badge brand">${I('user')} <span>Куратор</span>: <span translate="no">${esc(curatorName(c))}</span></span>${c.curator.id ? '' : '<span class="badge warn">Ждём регистрации</span>'}<button class="btn xs ghost" data-act="cur-set" data-c="${c.id}">Сменить</button>`
  : `<button class="btn sm cur-add" data-act="cur-set" data-c="${c.id}">${I('plus', 's16')} Назначить куратора</button>`;

/* ---------- photos of a course and of its lessons ---------- */
const photoOf = (kind, id) => kind === 'course' ? course(id) : S.lessons[id];
const photoBtn = (kind, x) => `<button type="button" class="pic-btn ${kind}" data-act="photo" data-k="${kind}" data-id="${x.id}" aria-label="${kind === 'course' ? 'Фото курса' : 'Фото урока'}" title="${x.img ? 'Изменить фото' : 'Добавить фото'}">${kind === 'course' ? coverEl(x, 'lg') : x.img ? `<img src="${esc(x.img)}" alt="" loading="lazy" draggable="false">` : ''}<span class="pic-cam">${I('camera', 's16')}</span></button>`;
let photoInput = null;   // kept here: Safari forgets an input nobody holds
function photoPick(kind, id) {
  photoInput = document.createElement('input'); photoInput.type = 'file'; photoInput.accept = 'image/*';
  photoInput.onchange = async e => {
    const file = e.target.files[0]; if (!file) return;
    if (!file.type.startsWith('image/')) { toast('Это не картинка', 'err'); return; }
    try {
      const data = await readImage(file, 640);
      if (LL_CLOUD) toast('Загружаем фото…');
      const img = LL_CLOUD ? await Cloud.upload('lesson-media', await dataUrlBlob(data), 'jpg') : data;
      const x = photoOf(kind, id); if (!x) return;
      x.img = img; save(); render(); toast('Фото сохранено', 'ok');
    } catch (err) { toast(err?.code ? 'Не удалось загрузить картинку: ' + cloudError(err) : 'Не удалось прочитать файл', 'err'); }
  };
  photoInput.click();
}
const photoDrop = (kind, id) => { const x = photoOf(kind, id); if (!x) return; delete x.img; save(); render(); toast('Фото убрано'); };
const photoMenu = (kind, id) => photoOf(kind, id)?.img
  ? [{ icon: 'camera', label: 'Заменить фото', do: () => photoPick(kind, id) }, { icon: 'x', label: 'Убрать фото', do: () => photoDrop(kind, id) }]
  : [{ icon: 'camera', label: 'Добавить фото', do: () => photoPick(kind, id) }];

/* ---------- pages: courses and their groups ---------- */
// A curator who is not in a group yet sees this instead of empty pages.
const noGroupBox = () => emptyBox('users', 'Вас ещё не добавили в группу', 'Обратитесь к админу: он добавит вас в группу по вашей почте.', `<p class="b mt" translate="no">${esc(me().email)}</p>`);

function groupRows(list) {
  const pend = pendingAnswers();
  return list.map(c => {
    const wait = pend.filter(p => p.c.id === c.id).length;
    return `<div class="cls">${coverEl(c)}<div class="grow"><div class="b" translate="no">${esc(c.title)}</div><div class="row wrap gap-s mt-s">${canEdit() ? curatorBadge(c) : ''}<span class="badge">${I('users')} ${nStudents(c.students.length)}</span>${wait ? `<span class="badge warn">${I('msg')} ${wait} ждут комментария</span>` : ''}</div></div><a class="btn" href="#/t/class/${c.id}">Открыть ${I('right', 's16')}</a></div>`;
  }).join('');
}
function viewClasses() {
  if (canEdit()) {
    const add = `<button class="btn primary" data-act="course-new">${I('plus', 's16')} Новый курс</button>`;
    return `${pageHead('Курсы', 'В каждом курсе свои уроки и свои группы.', add)}${courses().map(m => {
      const groups = courseGroups(m.id), people = new Set(groups.flatMap(c => c.students)).size;
      return `<div class="cls">${coverEl(m)}<div class="grow"><div class="b" translate="no">${esc(m.title)}</div><div class="row wrap gap-s mt-s"><span class="badge">${I('book')} ${nLessons(m.lessons.length)}</span><span class="badge">${I('cap')} ${groups.length} ${plural(groups.length, 'группа', 'группы', 'групп')}</span><span class="badge">${I('users')} ${nStudents(people)}</span></div></div><a class="btn" href="#/t/course/${m.id}">Открыть ${I('right', 's16')}</a></div>`;
    }).join('') || emptyBox('cap', 'Пока нет курсов', 'Создайте курс, добавьте в него уроки и группы.', add.replace('btn primary', 'btn sm primary mt'))}`;
  }
  const all = myClasses(), list = groupsFound(all);
  return `${pageHead('Мои группы', 'Студенты, которых вы ведёте.')}${!all.length ? noGroupBox() : groupSearch(all) + (list.length ? groupRows(list) : emptyBox('cap', 'Ничего не нашлось', ''))}`;
}
const groupsFound = all => all.filter(c => !CUI.q || norm(c.title).includes(norm(CUI.q)) || norm(curatorName(c)).includes(norm(CUI.q)));
const groupSearch = all => all.length > 5 ? `<div class="search mb">${I('search')}<input class="input" id="c-q" placeholder="Поиск групп" value="${esc(CUI.q)}" aria-label="Поиск групп"></div>` : '';
function viewCourse(id, q = {}) {
  const m = course(id);
  if (!m) return emptyBox('inbox', 'Курс не найден', 'Возможно, его удалили.', '<a class="btn mt" href="#/t/classes">К курсам</a>');
  const all = courseGroups(id), list = groupsFound(all), tab = ['lessons', 'reviews'].includes(q.tab) ? q.tab : 'groups', add = `<button class="btn primary" data-act="class-new" data-c="${id}">${I('plus', 's16')} Новая группа</button>`;
  const head = `${crumbs([['Курсы', '#/t/classes'], [m.title]])}<div class="course-head">${photoBtn('course', m)}<div class="page-head"><div><div class="row"><h1 translate="no">${esc(m.title)}</h1><button class="btn icon sm ghost" data-act="course-edit" data-c="${id}" aria-label="Изменить курс" title="Изменить курс">${I('edit')}</button><button class="btn icon sm ghost" data-act="course-del" data-c="${id}" aria-label="Удалить курс" title="Удалить курс">${I('trash')}</button></div><p>Уроки одни для всех групп курса. Измените урок — он изменится у всех.</p></div><div class="actions">${add}</div></div></div>
    <div class="tabs" role="tablist">${[['groups', 'users', 'Группы', all.length], ['lessons', 'book', 'Уроки', m.lessons.length], ...(LL_CLOUD ? [['reviews', 'msg', 'Отзывы', null]] : [])].map(([k, ic, l, n]) => `<a class="tab ${tab === k ? 'on' : ''}" href="#/t/course/${id}?tab=${k}" role="tab">${I(ic, 's16')} <span>${l}</span>${n === null ? '' : ` <span class="badge">${n}</span>`}</a>`).join('')}</div>`;
  if (tab === 'reviews') return head + courseReviews(id);
  if (tab === 'groups') return head + groupSearch(all) + (list.length ? groupRows(list) : emptyBox('cap', all.length ? 'Ничего не нашлось' : 'Пока нет групп', 'Создайте группу, назначьте куратора и добавьте студентов по email.', add.replace('btn primary', 'btn sm primary mt')));
  const more = `data-act="class-add-lessons" data-c="${id}">${I('plus', 's16')} Добавить уроки</button>`;
  return `${head}${needCard('course', m)}<div class="card"><div class="card-head"><h2>Уроки курса</h2><button class="btn sm" ${more}</div>
    ${m.lessons.length ? `<div class="sort-list" data-kind="cls" data-id="${id}">${m.lessons.map((x, i) => {
      const l = lessonOf(x.id), fx = finalExOf(l), mark = stageMark(m, x.id), own = all.filter(c => c.lessons.find(y => y.id === x.id)?.own).length;
      return `${mark === null ? '' : `<div class="path-stage" data-key="h:${x.id}"><span class="xs muted">Раздел</span><span class="b" translate="no">${esc(mark || '—')}</span><button class="btn icon sm ghost" data-act="cl-stage" data-c="${id}" data-l="${x.id}" aria-label="Изменить раздел" title="Изменить раздел">${I('edit', 's16')}</button></div>`}<div class="lesson-row" data-key="l:${x.id}"><span class="num">${i + 1}</span>${photoBtn('lesson', l)}<div class="grow"><div class="b" translate="no">${esc(l.title)}</div>${fx || own ? `<div class="row wrap gap-s mt-s">${fx ? `<span class="badge">${I('award')} Итоговый тест · от ${finalPass(fx)} из ${finalCount(fx)}</span>` : ''}${own ? `<span class="badge brand">Своя настройка в группах: ${own}</span>` : ''}</div>` : ''}${modeButtons('course-mode', id, x.id, lessonMode(x))}</div>
        <a class="btn sm" href="#/t/lesson/${x.id}">${I('edit', 's16')} Редактировать</a>
        <button class="btn icon sm ghost" data-act="course-menu" data-c="${id}" data-l="${x.id}" aria-label="Действия с уроком">${I('more')}</button></div>`;
    }).join('')}</div><p class="hint mt">Чтобы изменить порядок, перетащите урок мышкой. На телефоне подержите палец на уроке и потяните.</p>` : emptyBox('book', 'В курсе пока нет уроков', 'Добавьте уроки из материалов.', `<button class="btn primary mt" ${more}`)}
    <p class="hint mt">Доступ здесь действует для всех групп курса. Если одной группе нужно иначе, откройте эту группу и выберите доступ там.</p></div>`;
}
/* ---------- the percent that opens the next lesson (20261225000100_lesson_percent.sql) ----------
   course.pass and group.pass are what the admin chose (0 = without a percent); courseApply() writes the result to group.need. */
const needText = n => n ? `${n}%` : tr('без процента');
function needCard(kind, x) {
  if (!LL_CLOUD) return '';
  const main = kind === 'course' ? x.pass ?? NEED_DEFAULT : classNeed(x), own = kind === 'group' && x.pass != null;
  const groups = kind === 'course' ? courseGroups(x.id).filter(c => c.pass != null).length : 0;
  return `<div class="card ${kind === 'course' ? 'mb' : ''}"><div class="card-head"><h3>Процент для следующего урока</h3><button type="button" class="btn sm" data-act="need-edit" data-k="${kind}" data-c="${x.id}">${I('edit', 's16')} Изменить</button></div>
    <div class="row wrap gap-s"><b class="need-now">${needText(main)}</b>${own ? '<span class="badge brand">Своя настройка</span>' : kind === 'group' ? '<span class="badge">Как в курсе</span>' : ''}${groups ? `<span class="badge brand">Своя настройка в группах: ${groups}</span>` : ''}</div>
    <p class="small muted mt-s">${main ? 'Урок «по прогрессу» открывается, когда студент набрал этот процент за весь предыдущий урок. Попыток сколько угодно, засчитывается лучший результат.' : 'Урок «по прогрессу» открывается, когда студент завершил предыдущий. Результат не важен.'}</p>
    ${own ? `<button type="button" class="btn xs ghost mt-s" data-act="need-follow" data-c="${x.id}">Вернуть как в курсе</button>` : ''}</div>`;
}
function needModal(kind, id) {
  const x = kind === 'course' ? course(id) : cls_(id), now = kind === 'course' ? x.pass ?? NEED_DEFAULT : classNeed(x);
  openModal(`<h2>Процент для следующего урока</h2><p class="small muted" translate="no">${esc(x.title)}</p><form id="nd"><div class="field mt"><label class="label" for="nd-n">Сколько процентов нужно набрать</label><input class="input" id="nd-n" type="number" min="1" max="100" step="1" style="max-width:120px" value="${now || NEED_DEFAULT}" ${now ? '' : 'disabled'} required autofocus></div>
    <label class="row gap-s" style="cursor:pointer"><input type="checkbox" class="check" id="nd-off" ${now ? '' : 'checked'}> <span>Без процента: достаточно завершить урок</span></label>
    ${kind === 'course' && courses().length > 1 ? '<label class="row gap-s mt-s" style="cursor:pointer"><input type="checkbox" class="check" id="nd-all"> <span>Поставить во всех курсах</span></label>' : ''}
    <p class="hint mt">Вопрос с проверкой даёт 1 балл. Отправленное эссе, запись голоса или фото даёт 5 баллов сразу, без ожидания проверки. Если процент повысить, уже открытые уроки не закроются.</p>
    <div class="modal-actions"><button type="button" class="btn" data-act="modal-close">Отмена</button><button class="btn primary">Сохранить</button></div></form>`);
  $('#nd-off').onchange = e => { $('#nd-n').disabled = e.target.checked; };
  $('#nd').onsubmit = e => {
    e.preventDefault();
    const pass = $('#nd-off').checked ? 0 : Math.min(100, Math.max(1, Math.round(+$('#nd-n').value) || NEED_DEFAULT));
    const list = kind === 'group' ? [cls_(id)] : $('#nd-all')?.checked ? courses() : [course(id)];
    for (const y of list) if (y) y.pass = pass;
    save(); closeModal(); render(); toast('Процент сохранён', 'ok');
  };
}
const colorField = color => `<div class="field"><span class="label">Цвет обложки</span><div class="row wrap gap-s">${COLORS.map(x => `<label><input type="radio" name="color" value="${x}" ${x === color ? 'checked' : ''} class="sr"><span class="color-dot" style="background:${x};display:block"></span></label>`).join('')}</div></div>`;
const anyColor = () => COLORS[Math.floor(Math.random() * COLORS.length)];
function courseModal(m = null) {
  openModal(`<h2>${m ? 'Изменить курс' : 'Новый курс'}</h2>${m ? '' : '<p class="small muted">Сначала создайте курс, потом добавьте в него уроки и группы.</p>'}<form id="co"><div class="field mt"><label class="label" for="co-t">Название</label><input class="input" id="co-t" name="title" maxlength="80" placeholder="Например, Английский B1" value="${esc(m?.title || '')}" required autofocus></div>${colorField(m?.color || anyColor())}
    <div class="modal-actions"><button type="button" class="btn" data-act="modal-close">Отмена</button><button class="btn primary">${m ? 'Сохранить' : 'Создать курс'}</button></div></form>`);
  $('#co').onsubmit = e => {
    e.preventDefault(); const f = e.target, title = f.title.value.trim(), color = f.color.value; if (!title) return;
    if (m) { const now = course(m.id); if (now) Object.assign(now, { title, color }); save(); closeModal(); render(); return; }
    const made = { id: uid('k'), title, color, lessons: [] };
    courses().push(made); save(); closeModal();
    location.hash = `#/t/course/${made.id}?tab=lessons`; toast('Курс создан', 'ok');
  };
}
// "Which course?": asked only when there are several.
function pickCourse(title, done) {
  const list = courses();
  if (!list.length) { courseModal(); return; }
  if (list.length === 1) { done(list[0].id); return; }
  openModal(`<h2>${title}</h2><p class="small muted">Выберите курс</p><div class="col mt">${list.map(x => `<button class="opt" data-k="${x.id}">${coverEl(x)} <span class="grow b" translate="no">${esc(x.title)}</span>${I('right')}</button>`).join('')}</div>`);
  $$('.modal [data-k]').forEach(b => b.onclick = () => { closeModal(); done(b.dataset.k); });
}
function classNewModal(kid) {
  openModal(`<h2>Новая группа</h2><p class="small muted">В группе сразу будут все уроки курса «${esc(course(kid).title)}».</p><form id="cn"><div class="field mt"><label class="label" for="cn-t">Название</label><input class="input" id="cn-t" name="title" maxlength="80" placeholder="Например, A2 · поток 3" required autofocus></div>
    <div class="field"><label class="label" for="cn-c">Куратор</label><select class="input" id="cn-c" name="curator"><option value="">Назначить позже</option>${curatorsAll().map(x => `<option value="${esc(x.email)}" translate="no">${esc(x.name ? `${x.name} · ${x.email}` : x.email)} · ${x.groups.length ? `${x.groups.length} ${tr(plural(x.groups.length, 'группа', 'группы', 'групп'))}` : tr('свободен')}</option>`).join('')}</select></div>
    ${colorField(anyColor())}
    <div class="modal-actions"><button type="button" class="btn" data-act="modal-close">Отмена</button><button class="btn primary">Создать группу</button></div></form>`);
  $('#cn').onsubmit = async e => {
    e.preventDefault(); const f = e.target, email = f.curator.value, title = f.title.value.trim(); if (!title || !f.reportValidity()) return;
    const group = { id: uid('c'), teacherId: deskId(), course: kid, type: 'group', title, color: f.color.value, students: [], lessons: [], settings: { hideAnswers: false }, created: Date.now() };
    S.classes.push(group); courseApply(); closeModal();
    const saved = save();
    location.hash = '#/t/class/' + group.id; toast('Группа создана', 'ok');
    if (email) { await saved; await setCurator(group.id, email); }
  };
}

function viewClass(cid, q) {
  const edit = canEdit(); if (edit) courses();
  const c = S.classes.find(x => x.id === cid);
  if (!c) return emptyBox('inbox', 'Группа не найдена', 'Возможно, её удалили.', `<a class="btn mt" href="#/t/classes">${edit ? 'К курсам' : 'К группам'}</a>`);
  const tabs = [['overview', 'book', 'Уроки'], ['students', 'users', 'Студенты'], ['path', 'sortList', 'Путь'], ...(edit ? [['settings', 'gear', 'Настройки']] : [])];
  const tab = tabs.some(x => x[0] === q.tab) ? q.tab : 'overview';
  const head = `${crumbs([...groupCrumbs(c), [c.title]])}<div class="row gap-l mb">${coverEl(c, 'lg')}<div class="grow"><h1 translate="no">${esc(c.title)}</h1><div class="row wrap gap-s mt-s">${edit ? curatorBadge(c) : ''}<span class="badge">${I('users')} ${nStudents(c.students.length)}</span><span class="badge">${I('book')} ${nLessons(c.lessons.length)}</span></div></div></div>
    <div class="tabs" role="tablist">${tabs.map(([k, ic, l]) => `<a class="tab ${tab === k ? 'on' : ''}" href="#/t/class/${cid}?tab=${k}" role="tab">${I(ic, 's16')} ${l}</a>`).join('')}</div>`;
  if (tab !== 'settings' && partsLoading(cid)) return head + partsBox(cid);
  if (tab === 'path') return head + classPathTeacher(c);
  if (tab === 'students') return head + groupStudents(c);
  if (tab === 'settings') return head + groupSettings(c);
  const pend = pendingAnswers();
  return `${head}${edit && !c.students.length ? `<div class="panel tint row mb"><div class="ibox" style="background:var(--surface)">${I('user')}</div><div class="grow"><div class="b">В группе пока нет студентов</div><div class="small muted">Добавьте студента по email — он увидит открытые уроки у себя на главной.</div></div><a class="btn primary" href="#/t/class/${cid}?tab=students">Добавить студента</a></div>` : ''}
    <div class="card"><div class="card-head"><h2>Уроки группы</h2>${edit ? `<a class="btn sm" href="#/t/course/${courseOf(c)?.id}?tab=lessons">${I('book', 's16')} Уроки курса</a>` : ''}</div>
    ${c.lessons.map((cl, i) => {
      const l = lessonOf(cl.id); if (!l) return '';
      const st = c.students.map(sid => lessonStats(l, sid, cid)), avg = st.length ? Math.round(st.reduce((a, b) => a + b.pct, 0) / st.length) : 0;
      const wait = isCold(cid, cl.id) ? c.students.reduce((n, sid) => n + coldSummary(sid, cid, cl.id).wait, 0) : pend.filter(p => p.c.id === cid && p.l.id === cl.id).length;
      const mode = lessonMode(cl), fx = finalExOf(l), mark = stageMark(c, cl.id);
      const won = fx ? c.students.filter(sid => finalStatus(cid, cl.id, sid).passed).length : 0;
      const opened = c.students.filter(sid => lessonOpenFor(c, cl, sid)).length;
      return `${mark === null ? '' : `<div class="path-stage"><span class="xs muted">Раздел</span><span class="b" translate="no">${esc(mark || '—')}</span></div>`}<div class="lesson-row"><span class="num ${cl.passed ? 'ok' : ''}">${cl.passed ? I('check', 's16') : i + 1}</span>${c.pics ? `<span class="pic-btn lesson">${c.pics[cl.id] ? `<img src="${esc(c.pics[cl.id])}" alt="" loading="lazy">` : ''}</span>` : ''}<div class="grow"><div class="b" translate="no">${esc(l.title)}</div><div class="row wrap gap-s mt-s">${edit ? '' : modeBadge(mode)}${mode === 'auto' && c.students.length ? `<span class="badge">${I('users')} Открыт ${opened} из ${c.students.length}</span>` : ''}${fx ? `<button class="badge brand badge-btn" data-act="cl-people" data-c="${cid}" data-l="${cl.id}">${I('award')} Итоговый тест: сдали ${won} из ${c.students.length}</button>` : ''}${opened && c.students.length ? `<span class="badge brand">Выполнено ${avg}%</span>` : ''}${reviewBadge(cid, cl.id)}${wait ? `<span class="badge warn">${I('msg')} ${wait} ${plural(wait, 'новый ответ', 'новых ответа', 'новых ответов')}</span>` : ''}${cl.passed ? `<span class="badge ok">${I('check')} Пройден</span>` : ''}</div>${edit ? modeButtons('cl-mode', cid, cl.id, mode) : ''}${edit && cl.own ? `<div class="row wrap gap-s mt-s"><span class="badge brand">Своя настройка</span><button class="btn xs ghost" data-act="cl-follow" data-c="${cid}" data-l="${cl.id}">Вернуть как в курсе</button></div>` : ''}</div>
        <a class="btn sm" href="#/t/view/${cid}/${cl.id}">${I('eye', 's16')} Ответы</a>${edit ? `<button class="btn icon sm ghost" data-act="cl-menu" data-c="${cid}" data-l="${cl.id}" aria-label="Действия с уроком">${I('more')}</button>` : ''}</div>`;
    }).join('') || emptyBox('book', 'Уроков пока нет', edit ? 'Добавьте уроки в курс — они появятся во всех его группах.' : 'Админ добавит уроки, и они появятся здесь.')}
    ${edit ? '<p class="hint mt">Доступ, который вы выберете здесь, действует только для этой группы. «По прогрессу» — урок откроется студенту, когда он пройдёт предыдущий. Нужный процент меняется в настройках группы или курса.</p>' : ''}</div>`;
}
function groupStudents(c) {
  const edit = canEdit();
  const rows = c.students.map(sid => {
    const st = userById(sid); let done = 0, total = 0;
    c.lessons.filter(x => lessonOpenFor(c, x, sid) && lessonOf(x.id)).forEach(x => { const s = lessonStats(lessonOf(x.id), sid, c.id); done += s.done; total += s.total; });
    const pct = total ? Math.round(done / total * 100) : 0;
    return `<div class="list-row mobile-summary">${avatar(st)}<div class="grow"><div class="b" translate="no">${esc(st?.name)}</div>${st?.email ? `<div class="meta" translate="no">${esc(st.email)}</div>` : ''}</div><div class="mobile-meter"><div class="row gap-s"><div class="bar grow"><i style="width:${pct}%"></i></div><span class="xs b">${pct}%</span></div><div class="xs muted">${done} из ${total} заданий</div></div><a class="btn sm mobile-action" href="#/t/home?tab=answers&st=${encodeURIComponent(sid)}&f=all">${I('eye', 's16')} Ответы</a>${edit ? `<button class="btn icon sm ghost mobile-action" data-act="st-menu" data-c="${c.id}" data-s="${sid}" aria-label="Действия со студентом">${I('more')}</button>` : ''}</div>`;
  }).join('');
  const curator = !edit ? '' : `<div class="card mb"><div class="card-head"><h2>Куратор</h2>${c.curator ? `<button class="btn sm" data-act="cur-set" data-c="${c.id}">Сменить</button><button class="btn sm ghost" data-act="cur-del" data-c="${c.id}">Убрать</button>` : `<button class="btn sm primary" data-act="cur-set" data-c="${c.id}">${I('plus', 's16')} Назначить куратора</button>`}</div>
    ${c.curator ? `<div class="list-row">${avatar({ name: curatorName(c), color: colorFor(c.curator.id || c.curator.email) })}<div class="grow"><div class="b" translate="no">${esc(curatorName(c))}</div><div class="meta" translate="no">${esc(c.curator.email)}</div></div>${c.curator.id ? `<span class="badge ok">${I('check')} Ведёт группу</span>` : '<span class="badge warn">Ждём регистрации</span>'}</div>${c.curator.id ? '' : '<p class="hint">Когда человек зарегистрируется с этой почтой, группа откроется у него сама.</p>'}` : '<p class="small muted">Куратор видит студентов этой группы, проверяет ответы, ставит оценки и пишет отзывы. Менять уроки он не может.</p>'}</div>`;
  const invite = edit && LL_CLOUD ? `<div class="card mb"><div class="card-head"><h2>Ссылка-приглашение</h2></div>${inviteRow('group', c.id, 'Регистрация в эту группу', 'Студент по ссылке сразу попадёт в группу, без заявки.')}</div>` : '';
  return `${curator}${invite}<div class="card"><div class="card-head"><h2>Студенты</h2>${edit ? `<button class="btn sm primary" data-act="st-add" data-c="${c.id}">${I('plus', 's16')} Добавить по email</button>` : ''}</div>${rows || emptyBox('user', 'Студентов пока нет', edit ? 'Добавьте первого студента по email.' : 'Админ добавит студентов, и они появятся здесь.')}</div>`;
}
function groupSettings(c) {
  return `<div class="form-cards" style="--w:640px"><div class="card"><form id="cs"><div class="field"><label class="label" for="cs-t">Название</label><input class="input" id="cs-t" name="title" maxlength="80" value="${esc(c.title)}"></div>
      <div class="field"><span class="label">Цвет обложки</span><div class="row wrap gap-s">${COLORS.map(x => `<label><input type="radio" name="color" value="${x}" ${c.color === x ? 'checked' : ''} class="sr"><span class="color-dot" style="background:${x};display:block"></span></label>`).join('')}</div></div>
      <div class="field"><label class="label" for="cs-pw">Уроков в неделю</label><input class="input" id="cs-pw" name="perWeek" type="number" min="1" max="14" style="max-width:120px" value="${esc(c.perWeek || '')}"><span class="xs muted">По этому числу и дате начала студента считается график и отставание. Пусто — графика нет.</span></div>
      <div class="list-row mb"><div class="grow"><div class="b">Скрывать правильные ответы</div><div class="meta">Студенты не увидят правильные ответы после отправки задания.</div></div>${sw(c.settings?.hideAnswers, 'cs-hide', `data-c="${c.id}"`, 'Скрывать правильные ответы')}</div>
      <button class="btn primary">Сохранить изменения</button></form></div>
      ${needCard('group', c)}
      ${aiClassCard(c)}
      <div class="card"><h3 style="color:var(--bad)">Удаление группы</h3><p class="small muted mt-s">Группа, её ответы и комментарии удалятся навсегда. Уроки останутся в курсе.</p><button class="btn danger sm mt" data-act="class-del" data-c="${c.id}">${I('trash', 's16')} Удалить группу</button></div></div>`;
}

/* ---------- curators ---------- */
// Everybody in the list of curators, the free ones first. One curator may lead several groups.
const curatorGroups = email => S.classes.filter(c => c.curator?.email === email);
const curatorsAll = () => (S.curators || []).map(x => ({ ...x, groups: curatorGroups(x.email) })).sort((a, b) => a.groups.length - b.groups.length || (a.name || a.email).localeCompare(b.name || b.email));
const curatorLoad = x => `${x.id ? '' : '<span class="badge warn">Ждём регистрации</span>'}${x.groups.length ? `<span class="badge">${x.groups.length} ${plural(x.groups.length, 'группа', 'группы', 'групп')}</span>` : '<span class="badge ok">Свободен</span>'}`;
const curatorFace = x => `${avatar({ name: x.name || x.email, color: colorFor(x.id || x.email) })}<span class="grow"><span class="b" style="display:block" translate="no">${esc(x.name || x.email)}</span>${x.name ? `<span class="meta" translate="no">${esc(x.email)}</span>` : ''}</span>`;
async function setCurator(cid, email) {
  try {
    const how = await Cloud.setCurator(cid, email);
    render();
    toast(how === 'added' ? 'Куратор назначен' : how === 'invited' ? 'Приглашение сохранено. Группа откроется, когда куратор зарегистрируется с этой почтой.' : 'Куратор убран из группы', 'ok');
    return true;
  } catch (error) { toast(cloudError(error), 'err'); return false; }
}
function curatorModal(cid) {
  const c = cls_(cid), list = curatorsAll().filter(x => x.email !== c.curator?.email);
  openModal(`<h2>${c.curator ? 'Сменить куратора' : 'Назначить куратора'}</h2>${list.length ? `<p class="small muted">Выберите куратора. Свободные — вверху. Один куратор может вести несколько групп.</p><div class="col mt pick-list">${list.map(x => `<button type="button" class="opt" data-e="${esc(x.email)}">${curatorFace(x)}<span class="row wrap gap-s">${curatorLoad(x)}</span></button>`).join('')}</div>` : '<p class="small muted">Свободных кураторов в списке нет. Добавьте нового по почте.</p>'}
    <form id="cur" class="mt"><div class="field"><label class="label" for="cur-e">Новый куратор по почте</label><input class="input" id="cur-e" name="email" type="email" placeholder="curator@example.com" required><div class="hint">Если человек ещё не зарегистрирован, группа откроется у него сразу после регистрации.</div></div>
    <div class="modal-actions"><button type="button" class="btn" data-act="modal-close">Отмена</button><button class="btn primary">Назначить</button></div></form>`);
  const go = async email => {
    const all = $$('.modal .opt, .modal button.primary'); if (all[0]?.disabled) return;
    all.forEach(b => b.disabled = true);
    if (await setCurator(cid, email)) closeModal(); else all.forEach(b => b.disabled = false);
  };
  $$('.modal [data-e]').forEach(b => b.onclick = () => go(b.dataset.e));
  $('#cur').onsubmit = e => { e.preventDefault(); if (e.target.reportValidity()) go(e.target.email.value.trim()); };
}
// The page «Команда»: a new person in the list, without a group yet.
function curatorAddModal() {
  openModal(`<h2>Добавить куратора</h2><p class="small muted">Введите почту. Куратор появится в списке, а группу ему можно назначить потом.</p><form id="cua"><div class="field mt"><label class="label" for="cua-e">Почта куратора</label><input class="input" id="cua-e" name="email" type="email" placeholder="curator@example.com" required autofocus></div>
    <div class="modal-actions"><button type="button" class="btn" data-act="modal-close">Отмена</button><button class="btn primary">Добавить</button></div></form>`);
  $('#cua').onsubmit = async e => {
    e.preventDefault(); const f = e.target, button = f.querySelector('button.primary');
    if (!f.reportValidity() || button.disabled) return;
    button.disabled = true;
    try {
      const how = await Cloud.curatorAdd(f.email.value.trim());
      closeModal(); render();
      toast(how === 'exists' ? 'Этот куратор уже в списке' : how === 'invited' ? 'Куратор добавлен. Ждём, когда он зарегистрируется с этой почтой.' : 'Куратор добавлен', how === 'exists' ? '' : 'ok');
    } catch (error) { toast(cloudError(error), 'err'); button.disabled = false; }
  };
}
// The same choice from the other side: a group for this curator.
function curatorGroupModal(email) {
  const x = curatorsAll().find(y => y.email === email), list = S.classes.filter(c => c.curator?.email !== email).sort((a, b) => !!a.curator - !!b.curator);
  if (!x) return;
  if (!list.length) { toast(S.classes.length ? 'Этот куратор уже ведёт все группы' : 'Сначала создайте группу'); return; }
  openModal(`<h2>Назначить в группу</h2><p class="b mt" translate="no">${esc(x.name || x.email)}</p><div class="col mt pick-list">${list.map(c => `<button type="button" class="opt" data-g="${c.id}">${coverEl(c)}<span class="grow"><span class="b" style="display:block" translate="no">${esc(c.title)}</span><span class="meta" translate="no">${esc(courseOf(c)?.title || '')}</span></span>${c.curator ? `<span class="badge">Сейчас: <span translate="no">${esc(curatorName(c))}</span></span>` : '<span class="badge warn">Без куратора</span>'}</button>`).join('')}</div>`);
  $$('.modal [data-g]').forEach(b => b.onclick = async () => {
    const all = $$('.modal [data-g]'); if (b.disabled) return; all.forEach(y => y.disabled = true);
    if (await setCurator(b.dataset.g, email)) closeModal(); else all.forEach(y => y.disabled = false);
  });
}
function moveStudentModal(cid, sid) {
  const c = cls_(cid), st = userById(sid), others = courseGroups(courseOf(c)?.id).filter(x => x.id !== cid);
  if (!others.length) { toast('В этом курсе больше нет групп. В группу другого курса добавьте студента по email.'); return; }
  openModal(`<h2>Перевести в другую группу</h2><p class="small muted">Ответы, оценки и результаты перейдут вместе со студентом.</p><p class="b mt" translate="no">${esc(st?.name)}</p><div class="col mt">${others.map(x => `<button class="opt" data-to="${x.id}">${coverEl(x)} <span class="grow b" translate="no">${esc(x.title)}</span>${I('right')}</button>`).join('')}</div>`);
  $$('.modal [data-to]').forEach(b => b.onclick = async () => {
    const to = cls_(b.dataset.to), taken = [];
    $$('.modal [data-to]').forEach(x => x.disabled = true);
    // A lesson opened for this student goes along. The old marks are taken away only after the move.
    for (const a of c.lessons) {
      const z = to.lessons.find(x => x.id === a.id); if (!z) continue;
      if (a.allow?.includes(sid)) { if (!z.allow?.includes(sid)) (z.allow ||= []).push(sid); taken.push(a.id); }
    }
    try {
      await Cloud.moveStudent(cid, to.id, sid);
      for (const a of cls_(cid)?.lessons || []) if (taken.includes(a.id)) {
        if (a.allow) { a.allow = a.allow.filter(x => x !== sid); if (!a.allow.length) delete a.allow; }
      }
      if (taken.length) save();
      closeModal(); render(); toast('Студент переведён', 'ok');
    } catch (error) { closeModal(); toast(cloudError(error), 'err'); }
  });
}

/* ---------- the team: requests, admins, curators ---------- */
function viewTeam() {
  const wait = S.requests || [], admins = S.admins || [], mine = me().id, first = admins.some(x => x.first && x.id === mine), people = curatorsAll();
  const without = S.classes.filter(c => !c.curator);
  const who = (x, more) => `<div class="list-row team-row">${avatar({ name: x.name || x.email, color: colorFor(x.id || x.email) })}<div class="grow"><div class="b" translate="no">${esc(x.name || x.email)}</div>${x.name ? `<div class="meta" translate="no">${esc(x.email)}</div>` : ''}</div>${more}</div>`;
  const acc = Cloud.access?.() || { requests: [], links: [] };
  const groupPick = S.classes.length ? `<select class="input sm acc-group" aria-label="Группа">${S.classes.map(c => `<option value="${c.id}">${esc(c.title)}</option>`).join('')}</select>` : '';
  const askRows = acc.requests.map(x => `<div class="list-row team-row acc-row" data-u="${x.id}">${avatar({ name: x.name || x.email, color: colorFor(x.id) })}<div class="grow"><div class="b" translate="no">${esc(x.name || x.email)}</div><div class="meta" translate="no">${esc(x.email)} · ${ago(x.at)}</div></div>
      <div class="row wrap gap-s">${groupPick}<button class="btn sm primary" data-act="acc-student" ${groupPick ? '' : 'disabled title="Сначала создайте группу"'}>Принять студентом</button><button class="btn sm" data-act="acc-curator">Принять куратором</button><button class="btn sm ghost" data-act="acc-no">Отклонить</button></div></div>`).join('');
  return `${pageHead('Команда', 'Админы и кураторы всех курсов.')}
    <div class="card mb"><div class="card-head"><h2>Заявки на доступ</h2>${acc.requests.length ? `<span class="badge bad">${acc.requests.length}</span>` : ''}</div><p class="small muted">Люди, которые зарегистрировались без ссылки-приглашения. Пока заявку не примут, кабинет закрыт. Заявки без ответа удаляются через 14 дней.</p>${askRows || '<p class="small muted mt">Новых заявок нет.</p>'}</div>
    <div class="card mb"><div class="card-head"><h2>Ссылки-приглашения</h2></div><p class="small muted">По ссылке человек регистрируется без заявки. Ссылка работает 7 дней; новая ссылка отключает старую. Ссылки в группы — на странице группы.</p>${inviteRow('curator', '', 'Для кураторов', 'Человек сразу станет куратором, группу вы назначите потом.')}${inviteRow('admin', '', 'Для админов', 'Только заявка: её всё равно нужно принять в «Заявки в админы».')}</div>
    <div class="card mb"><div class="card-head"><h2>Заявки в админы</h2>${wait.length ? `<span class="badge bad">${wait.length}</span>` : ''}</div>${wait.map(x => who(x, `<span class="xs muted">${ago(x.at)}</span><button class="btn sm" data-act="adm-no" data-u="${x.id}">Отклонить</button><button class="btn sm primary" data-act="adm-yes" data-u="${x.id}">Принять</button>`)).join('') || '<p class="small muted">Новых заявок нет. Отправьте человеку ссылку «Для админов»: когда он зарегистрируется, заявка появится здесь.</p>'}</div>
    <div class="card mb"><div class="card-head"><h2>Админы</h2></div>${admins.map(x => who(x, `${x.first ? '<span class="badge brand">Главный</span>' : ''}${x.id === mine ? '<span class="badge">Это вы</span>' : x.first ? '' : `${first ? `<button class="btn sm" data-act="adm-first" data-u="${x.id}">Сделать главным</button>` : ''}<button class="btn sm ghost" data-act="adm-del" data-u="${x.id}">Убрать права</button>`}`)).join('')}<p class="hint mt">Все админы видят одни и те же курсы и группы. Одновременно менять одни и те же уроки лучше не стоит.</p></div>
    <div class="card mb"><div class="card-head"><h2>Кураторы</h2><span class="badge">${people.length}</span><button class="btn sm primary" data-act="cur-add">${I('plus', 's16')} Добавить куратора</button></div>${people.map(x => who(x, `<div class="row wrap gap-s">${x.id ? '' : '<span class="badge warn">Ждём регистрации</span>'}${x.groups.map(c => `<a class="badge brand" href="#/t/class/${c.id}?tab=students" translate="no">${esc(c.title)}</a>`).join('') || '<span class="badge ok">Свободен</span>'}</div><button class="btn sm" data-act="cur-group" data-e="${esc(x.email)}">Назначить в группу</button><button class="btn sm ghost" data-act="cur-out" data-e="${esc(x.email)}">Убрать</button>`)).join('') || '<p class="small muted">Кураторов пока нет. Отправьте им ссылку «Для кураторов» или добавьте по почте.</p>'}${without.length ? `<div class="row wrap gap-s mt"><span class="small muted">Группы без куратора:</span>${without.map(c => `<a class="badge warn" href="#/t/class/${c.id}?tab=students" translate="no">${esc(c.title)}</a>`).join('')}</div>` : ''}</div>${LL_CLOUD ? voiceCard() : ''}`;
}
// Registered as an admin, the answer has not come yet (or was "no").
const isWaiting = u => LL_CLOUD && u?.role === 'student' && (Cloud.accessWait?.() || S.pending === 'wait' || S.pending === 'no' && !S.classes.length);
function viewWaiting(u) {
  const no = S.pending === 'no';
  return `<div class="site-closed"><div class="site-closed-box"><img src="media/ui/logo-new.svg" width="206" height="65" alt="Level Line"><h1>${no ? 'Заявку отклонили' : 'Заявка отправлена'}</h1><p class="muted">${no ? 'Админ не подтвердил доступ. Если это ошибка, напишите админу.' : 'Ждите подтверждения: админ проверит заявку и откроет доступ. Кабинет откроется сам, а если закроете страницу — просто войдите позже.'}</p><p class="b" translate="no">${esc(u.email)}</p><div class="row wrap mt" style="justify-content:center"><button class="btn" data-act="logout">${I('logout', 's16')} Выйти</button><button class="btn ghost" data-act="acc-del">Удалить аккаунт</button></div></div></div>`;
}

/* ---------- invite links (20261221000200_access.sql) ---------- */
const inviteOf = (kind, cid = '') => (Cloud.access?.().links || []).find(l => l.kind === kind && (l.class || '') === cid);
const inviteUrl = l => `${location.origin}${location.pathname}#/join/${l.token}`;
function inviteRow(kind, cid, title, note) {
  const l = inviteOf(kind, cid);
  return `<div class="list-row invite-row"><div class="grow"><div class="b">${title}</div><div class="meta">${l ? `Работает до <span translate="no">${new Date(l.expires).toLocaleDateString('ru-RU')}</span>` : note}</div>${l ? `<input class="input sm mt-s invite-url" readonly value="${esc(inviteUrl(l))}" aria-label="Ссылка" translate="no">` : ''}</div>
    <div class="row wrap gap-s">${l ? `<button class="btn sm primary" data-act="inv-copy" data-k="${kind}" data-c="${cid}">${I('copy', 's16')} Копировать</button><button class="btn sm" data-act="inv-make" data-k="${kind}" data-c="${cid}">Новая ссылка</button><button class="btn sm ghost" data-act="inv-off" data-k="${kind}" data-c="${cid}">Отключить</button>` : `<button class="btn sm primary" data-act="inv-make" data-k="${kind}" data-c="${cid}">${I('plus', 's16')} Создать ссылку</button>`}</div></div>`;
}
async function inviteCopy(l) {
  const url = inviteUrl(l);
  try { await navigator.clipboard.writeText(url); toast('Ссылка скопирована', 'ok'); }
  catch { const f = $(`.invite-url[value="${CSS.escape(url)}"]`); f?.select(); toast('Выделите ссылку и скопируйте её', 'err'); }
}

/* ---------- marks of a curator or an admin ---------- */
const MARKS = [1, 2, 3, 4, 5];
const markBadge = c => c?.mark ? `<span class="badge ${c.mark >= 4 ? 'ok' : c.mark === 3 ? 'warn' : 'bad'}">Оценка: ${c.mark} из 5</span>` : '';
const markPicker = c => `<div class="row wrap gap-s mt-s mark-pick" role="radiogroup" aria-label="Оценка"><span class="small b">Оценка</span>${MARKS.map(n => `<button type="button" class="chip ${c?.mark === n ? 'on' : ''}" data-act="cm-mark" data-n="${n}" role="radio" aria-checked="${c?.mark === n}">${n}</button>`).join('')}<span class="xs muted">необязательно</span></div>`;

/* ---------- bell: own messages of this browser and messages from other people ---------- */
function bells(u = me()) {
  const read = new Set(S.prefs?.[u.id]?.bellRead || []);
  return [...(S.notices || []).map(n => ({ ...n, read: read.has(n.id) })), ...(S.notifications[u.id] || [])].sort((a, b) => b.at - a.at);
}
function bellRead(list) {
  const u = me(), server = new Set((S.notices || []).map(n => n.id)), prefs = S.prefs[u.id] ||= { modes: ['choose'], per: 10 };
  prefs.bellRead = [...new Set([...(prefs.bellRead || []), ...list.map(n => n.id)])].filter(x => server.has(x));
  for (const n of S.notifications[u.id] || []) if (list.some(x => x.id === n.id)) n.read = true;
  save();
}
const noteBox = new Map();
// Messages for other people leave together, after the change they tell about is saved.
function notePost(cid, userId, text, link) {
  if (!noteBox.size) setTimeout(async () => {
    const list = [...noteBox]; noteBox.clear();
    await Cloud.settled();
    for (const [key, users] of list) { const [group, body, href] = JSON.parse(key); Cloud.notify(group, users, body, href).catch(error => console.warn('notice', error)); }
  }, 0);
  const key = JSON.stringify([cid, text.slice(0, 300), link]);
  if (!noteBox.has(key)) noteBox.set(key, []);
  if (userId !== 'staff') noteBox.get(key).push(userId);
}

/* ---------- leaving the site for good ---------- */
const LEAVE_TEXT = {
  student: 'Навсегда удалятся ваше имя, почта, ответы, голосовые записи, фото, слова и результаты. Вернуть их нельзя.',
  curator: 'Навсегда удалятся ваше имя и почта. Студенты и их ответы останутся в группе, админ назначит другого куратора. Вернуть аккаунт нельзя.',
  teacher: 'Навсегда удалятся ваше имя и почта. Уроки, группы и студенты останутся у других админов. Вернуть аккаунт нельзя.',
};
const leaveCard = u => !LL_CLOUD ? '' : `<div class="card"><div class="card-head"><h2>Удаление аккаунта</h2></div><p class="small muted">${LEAVE_TEXT[u.role]}</p><button class="btn danger sm mt" data-act="acc-del">${I('trash', 's16')} Удалить аккаунт</button></div>`;
function leaveModal() {
  const u = me();
  openModal(`<div class="ibox lg rose mb">${I('alert', 's24')}</div><h2>Удалить аккаунт?</h2><p class="muted">${LEAVE_TEXT[u.role]}</p><form id="leave"><div class="field mt"><label class="label" for="lv-p">Введите пароль, чтобы подтвердить</label><input class="input" id="lv-p" name="pass" type="password" autocomplete="current-password" required autofocus></div><p class="hint" id="lv-err" role="alert" style="color:var(--bad)"></p>
    <div class="modal-actions"><button type="button" class="btn" data-act="modal-close">Отмена</button><button class="btn danger">Удалить навсегда</button></div></form>`);
  $('#leave').onsubmit = async e => {
    e.preventDefault(); const f = e.target, button = f.querySelector('button.danger'), note = $('#lv-err');
    if (!f.reportValidity() || button.disabled) return;
    button.disabled = true; note.textContent = '';
    try {
      await Cloud.deleteAccount(f.pass.value);
      draftsForget(u.id); closeModal(); location.hash = '#/login'; render(); toast('Аккаунт удалён', 'ok');
    } catch (error) { note.textContent = tr(cloudError(error)); button.disabled = false; }
  };
}

const accPerson = el => { const row = el.closest('.acc-row'); return { row, x: (Cloud.access().requests || []).find(y => y.id === row.dataset.u) }; };
const accDo = async (fn, ok) => { try { await fn(); render(); toast(ok, 'ok'); } catch (error) { toast(cloudError(error), 'err'); } };
const ROLEACT = {
  'voice-on': () => voiceAsk(), 'voice-off': () => voiceSwitch(false),
  'acc-student': el => { const { row, x } = accPerson(el); const cid = $('.acc-group', row)?.value, c = S.classes.find(y => y.id === cid); if (!x || !c) return;
    confirmBox('Принять студентом?', `${x.name || x.email} (${x.email}) → «${c.title}»`, 'Принять', () => accDo(() => Cloud.accessAnswer(x.id, 'student', cid), 'Студент добавлен в группу'), false); },
  'acc-curator': el => { const { x } = accPerson(el); if (!x) return;
    confirmBox('Принять куратором?', `${x.name || x.email} (${x.email})`, 'Принять', () => accDo(() => Cloud.accessAnswer(x.id, 'curator'), 'Куратор добавлен'), false); },
  'acc-no': el => { const { x } = accPerson(el); if (!x) return;
    confirmBox('Отклонить заявку и удалить аккаунт?', `${x.name || x.email} (${x.email})`, 'Отклонить', () => accDo(() => Cloud.accessAnswer(x.id, 'no'), 'Заявка отклонена'), true); },
  'inv-make': el => accDo(async () => { await Cloud.inviteMake(el.dataset.k, el.dataset.c || ''); }, 'Ссылка готова: скопируйте её и отправьте'),
  'inv-off': el => confirmBox('Отключить ссылку?', 'По ней больше нельзя будет зарегистрироваться.', 'Отключить', () => accDo(() => Cloud.inviteOff(el.dataset.k, el.dataset.c || ''), 'Ссылка отключена'), true),
  'inv-copy': el => { const l = inviteOf(el.dataset.k, el.dataset.c || ''); if (l) inviteCopy(l); },
  'photo': el => { const { k, id } = el.dataset; if (photoOf(k, id)?.img) openMenu(el, photoMenu(k, id)); else photoPick(k, id); },
  'course-new': () => courseModal(),
  'course-edit': el => courseModal(course(el.dataset.c)),
  'course-del': el => {
    const id = el.dataset.c;
    if (courseGroups(id).length) { toast('В курсе есть группы. Сначала удалите их.', 'err'); return; }
    confirmBox('Удалить курс?', 'Уроки останутся в материалах. Отменить нельзя.', 'Удалить курс', () => {
      if (courseGroups(id).length) return;
      S.course = S.course.filter(x => x.id !== id); save(); location.hash = '#/t/classes'; toast('Курс удалён');
    });
  },
  'need-edit': el => needModal(el.dataset.k, el.dataset.c),
  'need-follow': el => { delete cls_(el.dataset.c).pass; save(); render(); toast('Процент как в курсе', 'ok'); },
  'course-mode': el => {
    const x = course(el.dataset.c).lessons.find(y => y.id === el.dataset.l), m = el.dataset.m;
    if (lessonMode(x) === m) return;
    accessChange(x.id, () => { x.mode = m; x.open = m === 'open'; }); modeToast(m);
  },
  'course-menu': el => {
    const k = el.dataset.c, m = course(k), i = m.lessons.findIndex(x => x.id === el.dataset.l), id = el.dataset.l;
    openMenu(el, [
      { icon: 'edit', label: 'Редактировать урок', do: () => location.hash = '#/t/lesson/' + id },
      ...photoMenu('lesson', id),
      { icon: 'sortList', label: stageMark(m, id) === null ? 'Начать новый раздел' : 'Изменить раздел', do: () => stageModal(k, id) },
      ...(lsortCan('cls', m, id, -1) ? [{ icon: 'up', label: 'Переместить выше', do: () => lsortStep('cls', k, id, -1) }] : []),
      ...(lsortCan('cls', m, id, 1) ? [{ icon: 'down', label: 'Переместить ниже', do: () => lsortStep('cls', k, id, 1) }] : []),
      '-', { icon: 'trash', label: 'Убрать из курса', red: true, do: () => confirmBox('Убрать урок из курса?', 'Урок останется в материалах, но студенты всех групп курса перестанут его видеть.', 'Убрать', () => { dropStageMark(m, i); m.lessons.splice(i, 1); save(); render(); }) }]);
  },
  'cl-mode': el => {
    const c = cls_(el.dataset.c), cl = c.lessons.find(x => x.id === el.dataset.l), m = el.dataset.m, main = lessonMode(courseOf(c).lessons.find(x => x.id === cl.id));
    if (lessonMode(cl) === m) return;
    accessChange(cl.id, () => { cl.mode = m; cl.open = m === 'open'; if (m === main) delete cl.own; else cl.own = true; }); modeToast(m);
  },
  'cl-follow': el => { const cl = cls_(el.dataset.c).lessons.find(x => x.id === el.dataset.l); accessChange(cl.id, () => { delete cl.own; }); toast('Доступ как в курсе', 'ok'); },
  'st-menu': el => {
    const { c, s } = el.dataset;
    openMenu(el, [
      { icon: 'right', label: 'Перевести в другую группу', do: () => moveStudentModal(c, s) },
      '-', { icon: 'x', label: 'Убрать из группы', red: true, do: () => TACT['st-remove'](el) }]);
  },
  'cur-set': el => curatorModal(el.dataset.c),
  'cur-add': () => curatorAddModal(),
  'cur-group': el => curatorGroupModal(el.dataset.e),
  'cur-out': el => { const email = el.dataset.e; confirmBox('Убрать из кураторов?', 'Человек потеряет доступ ко всем своим группам, и они останутся без куратора. Его аккаунт и отзывы сохранятся.', 'Убрать', async () => { try { await Cloud.curatorRemove(email); render(); toast('Куратор убран из списка', 'ok'); } catch (error) { toast(cloudError(error), 'err'); } }); },
  'cur-del': el => confirmBox('Убрать куратора из группы?', 'Он перестанет видеть студентов и ответы этой группы. Его комментарии останутся.', 'Убрать', () => setCurator(el.dataset.c, null)),
  'adm-yes': el => { const x = S.requests.find(y => y.id === el.dataset.u); confirmBox('Сделать админом?', `${x.name} (${x.email})`, 'Принять', () => answerAdmin(x.id, true), false); },
  'adm-no': el => { const x = S.requests.find(y => y.id === el.dataset.u); confirmBox('Отклонить заявку?', `${x.name} (${x.email})`, 'Отклонить', () => answerAdmin(x.id, false)); },
  'adm-first': el => { const x = S.admins.find(y => y.id === el.dataset.u); confirmBox('Сделать главным админом?', `${x.name} (${x.email}) станет главным: курсы, группы и ответы студентов будут записаны на этот аккаунт. Вы останетесь обычным админом. Вернуть роль сможет только новый главный.`, 'Сделать главным', async () => { try { await Cloud.adminFirst(x.id); render(); toast('Главный админ сменился', 'ok'); } catch (error) { toast(cloudError(error), 'err'); } }, false); },
  'adm-del': el => { const x = S.admins.find(y => y.id === el.dataset.u); confirmBox('Убрать права админа?', `${x.name} (${x.email})`, 'Убрать', async () => { try { await Cloud.adminRemove(x.id); render(); toast('Права админа убраны', 'ok'); } catch (error) { toast(cloudError(error), 'err'); } }); },
  'cm-mark': el => { const on = !el.classList.contains('on'); for (const b of $$('[data-act="cm-mark"]', el.parentElement)) { const me = b === el && on; b.classList.toggle('on', me); b.setAttribute('aria-checked', me); } },
  'acc-del': () => leaveModal(),
};
async function answerAdmin(id, yes) {
  try { await Cloud.adminAnswer(id, yes); render(); toast(yes ? 'Новый админ добавлен' : 'Заявка отклонена', 'ok'); }
  catch (error) { toast(cloudError(error), 'err'); }
}
