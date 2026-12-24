'use strict';
/* =========================================================
   Router, shell, auth pages, event dispatch, cross-tab sync
   ========================================================= */
function route() {
  const h = location.hash.replace(/^#/, '') || '/';
  const [p, qs] = h.split('?');
  const q = Object.fromEntries(new URLSearchParams(qs || ''));
  return { parts: p.split('/').filter(Boolean), q, path: p };
}
const NAV = {
  teacher: [['#/t/home', 'home', 'Главная', 't/home'], ['#/t/classes', 'cap', 'Курсы', 't/class|t/course|t/view'], ['#/t/students', 'users', 'Студенты', 't/students'], ['#/t/review', 'listChecks', 'Проверка', 't/review'], ['#/t/materials', 'folder', 'Материалы', 't/material|t/lesson|t/ex|t/templates|t/words'], ['#/t/rating', 'trophy', 'Рейтинг', 't/rating'], ['#/t/team', 'key', 'Команда', 't/team'], '-', ['#/t/messages', 'msg', 'Сообщения', 't/messages'], ['#/settings', 'user', 'Профиль', 'settings']],
  student: [['#/s/home', 'home', 'Главная', 's/home|s/lesson'], ['#/s/path', 'map', 'Мой путь', 's/path', 'Путь'], ['#/s/materials', 'folder', 'Материалы', 's/materials'], ['#/s/words', 'dict', 'Словарь', 's/words'], ['#/s/games', 'game', 'Игры', 's/games'], ['#/s/rating', 'trophy', 'Рейтинг', 's/rating'], '-', ['#/s/messages', 'msg', 'Сообщения', 's/messages'], ['#/settings', 'user', 'Профиль', 'settings']],
};
// A curator has the same pages without editing (see CURATOR_PAGES).
NAV.curator = NAV.teacher.filter(n => n[0] !== '#/t/team').map(n => n[0] === '#/t/classes' ? [n[0], n[1], 'Мои группы', n[3], 'Группы'] : n);
const CURATOR_PAGES = ['home', 'classes', 'class', 'students', 'review', 'materials', 'material', 'lesson', 'view', 'rating', 'messages'];
// Bottom bar on phones: five items, the rest stay in the side menu (a student's profile also opens from the picture at the top).
const BOTTOM = { teacher: ['#/t/home', '#/t/classes', '#/t/materials', '#/t/messages', '#/settings'], student: ['#/s/home', '#/s/path', '#/s/words', '#/s/games', '#/s/rating'] };
BOTTOM.curator = BOTTOM.teacher;
function navCount(n) {
  const u = me();
  if (n[0] === '#/t/team') return (S.requests || []).length + (LL_CLOUD ? (Cloud.access?.().requests || []).length : 0);
  if (isStaff(u) && n[0] === '#/t/messages') return partsLoading() ? '…' : pendingAnswers(u).length + coldWaiting(u);
  if (u.role === 'student' && n[0] === '#/s/messages') return unreadComments(u);
  if (u.role === 'student' && n[0] === '#/s/words') return dueWords(u).length;
  return 0;
}
/* The answers of a big workspace come group by group (cloud.js). Until a group is here, the pages that count its answers show
   that they are loading; the pages about all groups wait for all of them. */
const partsLoading = cid => LL_CLOUD && !!Cloud?.answersLoading?.(cid);
function partsBox(cid = '') {
  if (cid) Cloud.wantGroup(cid);
  return `<div data-parts="${esc(cid)}">${emptyBox('clock', 'Загружаем ответы…', 'Это займёт несколько секунд.')}</div>`;
}
// Pages that wait as a whole. Home, a group and a lesson of a group show their own part (viewTHome, viewClass, viewTClassLesson).
const waitsForAll = p => p[0] === 't' && ['students', 'review', 'rating', 'course', ...(canEdit() ? [] : ['classes'])].includes(p[1]);
const pageBusy = () => lsort || Cloud.busy() || $('#modal-root .overlay') || REC.k || document.querySelector('.embed-box.full') || document.activeElement?.matches('input,textarea,select');
let partsTimer = 0;
function partsArrived() {
  clearTimeout(partsTimer);
  BY_STUDENT.of = null;
  const ready = $$('[data-parts]').filter(el => !partsLoading(el.dataset.parts));
  if (!ready.length) return;
  if (pageBusy()) partsTimer = setTimeout(partsArrived, 1000); else render();
}
const compactMenu = matchMedia('(max-width:960px)');
function sidebarExpanded() {
  return compactMenu.matches ? document.body.classList.contains('menu-open') : !document.body.classList.contains('menu-collapsed');
}
function syncSidebar() {
  const expanded = sidebarExpanded();
  const toggle = $('.burger');
  const sidebar = $('#main-sidebar');
  if (!toggle || !sidebar) return;
  if (!expanded && sidebar.contains(document.activeElement)) toggle.focus();
  sidebar.inert = !expanded;
  toggle.setAttribute('aria-expanded', String(expanded));
  toggle.setAttribute('aria-label', expanded ? 'Свернуть меню' : 'Открыть меню');
}
compactMenu.addEventListener('change', syncSidebar);
if (localStorage.getItem('levelline:menu-collapsed') === '1') document.body.classList.add('menu-collapsed');
const SKYLINE = `<svg class="side-city" viewBox="0 0 256 210" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><g fill="#C9B6EC" opacity=".55"><rect x="0" y="118" width="26" height="92"/><rect x="40" y="92" width="28" height="118"/><rect x="80" y="66" width="26" height="144"/><rect x="150" y="104" width="22" height="106"/><rect x="186" y="128" width="24" height="82"/><rect x="214" y="62" width="22" height="148"/><rect x="236" y="108" width="20" height="102"/></g><g fill="#B99BE8" opacity=".75"><path d="M124 210V58l6-10V20l2-14 2 14v28l6 10v152z"/><rect x="104" y="118" width="18" height="92"/><rect x="176" y="150" width="30" height="60"/><rect x="12" y="150" width="22" height="60"/></g><path class="city-snow" fill="url(#city-snow)" d="M0 210V190 C8.0 179.5 32.0 176.4 40.0 188.5 C51.1 179.8 84.6 179.4 95.7 186.7 C104.9 177.3 132.6 179.6 141.8 187.2 C157.6 178.5 204.9 179.8 220.7 187.8 C227.7 176.6 248.9 179.6 256.0 190.0 V210Z"/><defs><linearGradient id="city-snow" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#E4E7F8"/></linearGradient></defs></svg>`;
let lessonBack = '#/s/home'; // the page the student opened the lesson from
function shell(content, opts = {}) {
  const u = me(), r = route(), path = r.parts.join('/');
  const unread = bells(u).filter(n => !n.read).length;
  const isOn = n => n[3].split('|').some(p => path.startsWith(p));
  const item = n => { if (n === '-') return '<div class="nav-sep"></div>'; const on = isOn(n), cnt = navCount(n); return `<a class="nav-item ${on ? 'on' : ''}" href="${n[0]}" ${on ? 'aria-current="page"' : ''}>${I(n[1])}<span>${n[2]}</span>${cnt ? `<span class="count" aria-label="${cnt} новых"${cnt === '…' ? ' data-parts=""' : ''}>${cnt}</span>` : ''}</a>`; };
  const expanded = sidebarExpanded();
  const first = esc(u.name.split(' ')[0] || u.name);
  const bottom = BOTTOM[u.role].map(h => NAV[u.role].find(n => n !== '-' && n[0] === h)).filter(Boolean);
  // Inside a lesson a phone shows only this bar: back and the name of the lesson. The menus are hidden in styles.css (body.in-lesson).
  const bar = opts.lesson ? `<header class="lesson-bar"><a class="btn icon ghost" href="${esc(lessonBack)}" aria-label="Выйти из урока">${I('left', 's24')}</a><span class="lesson-bar-title" translate="no">${esc(opts.lesson)}</span>${LP ? lionMini() : ''}</header>` : '';
  return `${bar}<header class="top"><button type="button" class="btn icon ghost burger" data-act="menu" aria-controls="main-sidebar" aria-expanded="${expanded}" aria-label="${expanded ? 'Свернуть меню' : 'Открыть меню'}">${I('menu')}</button><span class="top-logo">${logo()}</span>
    <div class="top-search search"><label class="sr" for="top-q">Поиск</label>${I('search')}<input class="input" id="top-q" type="search" autocomplete="off" placeholder="${isStaff(u) ? 'Поиск групп, студентов, уроков…' : 'Поиск уроков, слов, материалов…'}" aria-controls="top-results" aria-expanded="false"><div class="top-results" id="top-results" role="listbox" hidden></div></div><span class="grow"></span>
    <button class="btn icon ghost top-bell" data-act="bell" aria-label="Уведомления${unread ? `, новых: ${unread}` : ''}" title="Уведомления">${I('bell', 's24')}${unread ? '<span class="dot" aria-hidden="true"></span>' : ''}</button>
    <button type="button" class="top-me" data-act="me-menu" aria-haspopup="menu" aria-label="Профиль: ${esc(u.name)}">${avatar(u)}<span class="top-me-text"><b>${first}</b><span>${ROLE_NAMES[u.role]}</span></span>${I('down', 's16')}</button></header>
  <div class="scrim" data-act="menu"></div>
  <aside class="side" id="main-sidebar" aria-label="Главное меню" ${expanded ? '' : 'inert'}><div class="side-logo">${logo()}</div><nav class="side-nav">${NAV[u.role].map(item).join('')}</nav>${SKYLINE}</aside>
  <main class="main" id="main"><div class="page ${opts.wide ? 'wide' : ''}${opts.wide === 'full' ? ' stretch' : ''}">${content}</div></main>
  <nav class="bottom-nav" aria-label="Нижнее меню">${bottom.map(n => { const on = isOn(n), cnt = navCount(n); return `<a class="${on ? 'on' : ''}" href="${n[0]}" ${on ? 'aria-current="page"' : ''}><span class="bn-ic">${I(n[1], 's24')}${cnt ? `<span class="count">${cnt}</span>` : ''}</span><span>${n[4] || n[2]}</span></a>`; }).join('')}</nav>`;
}

/* ---------- auth pages ---------- */
const AUI = { role: 'student', loginRole: 'student' };
let verificationEmail = '';
let verificationRole = null;
// Shown once after this device was logged out by a third sign-in (cloud.js, two devices at most).
let KICKED = null;   // null: not read yet; cleared by the next good sign-in (cloud.js)
function kickedNote() {
  if (KICKED === null) { KICKED = false; try { KICKED = sessionStorage.getItem('levelline:kicked') === '1'; sessionStorage.removeItem('levelline:kicked'); } catch {} }
  return KICKED ? `<div class="cab-warn small mt">${I('alert', 's16')} Вы вошли на другом устройстве, поэтому здесь произошёл выход. Можно войти снова.</div>` : '';
}
function authRolePicker(mode) {
  const key = mode === 'login' ? 'loginRole' : 'role';
  const items = [
    ['teacher', 'key', 'Админ'],
    ['curator', 'users', 'Куратор'],
    ['student', 'user', 'Студент'],
  ];
  return `<div class="role-pick mt-l" data-role-mode="${mode}" role="radiogroup" aria-label="${mode === 'login' ? 'Выберите кабинет' : 'Кто вы'}">${items.map(([role, icon, title]) =>
    `<button type="button" class="${AUI[key] === role ? 'on' : ''}" data-act="role" data-r="${role}" role="radio" aria-checked="${AUI[key] === role}">${I(icon, 's20')}<span class="b">${title}</span></button>`
  ).join('')}</div>`;
}
// Sign-up is for students; a curator or an admin signs up by an invite link (#/join/<token>, 20261221000200_access.sql).
let INVITE = null;   // { token, state, kind, group } of the link this browser came by
function inviteGet() {
  if (INVITE === null) { INVITE = false; try { INVITE = JSON.parse(sessionStorage.getItem('levelline:invite')) || false; } catch {} }
  return INVITE && INVITE.state === 'ok' ? INVITE : null;
}
function inviteSet(value) { INVITE = value || false; try { value ? sessionStorage.setItem('levelline:invite', JSON.stringify(value)) : sessionStorage.removeItem('levelline:invite'); } catch {} }
async function inviteOpen(token) {
  let info = { state: 'none' };
  try { info = await Cloud.inviteInfo(token) || info; } catch {}
  inviteSet(info.state === 'ok' ? { token, ...info } : null);
  if (info.state !== 'ok') toast(info.state === 'old' ? 'Срок ссылки-приглашения истёк. Попросите у админа новую.' : 'Ссылка-приглашение не работает. Попросите у админа новую.', 'err');
  location.hash = '#/register';
}
function registrationRoleHint() {
  const inv = inviteGet();
  return inv?.kind === 'group' ? 'После регистрации вы сразу попадёте в свою группу.'
    : inv?.kind === 'curator' ? 'Регистрация куратора. Группу вам назначит админ.'
    : inv?.kind === 'admin' ? 'После подтверждения почты заявка уйдёт админам. Кабинет откроется, когда её примут.'
    : 'После регистрации админ проверит заявку и откроет доступ.';
}
function inviteBanner() {
  const inv = inviteGet();
  if (!inv) return '';
  const what = inv.kind === 'group' ? `Приглашение в группу: <span translate="no">«${esc(inv.group)}»</span>` : inv.kind === 'curator' ? 'Приглашение для куратора' : 'Приглашение для админа';
  return `<div class="invite-note mt">${I(inv.kind === 'group' ? 'users' : 'key', 's18')}<span class="grow b">${what}</span><button type="button" class="btn sm ghost" data-act="invite-drop">Без приглашения</button></div>`;
}
const AUTH_TITLE = {
  kk: 'Ағылшын тілі <br>курсына <br><em>қош келдіңіз!</em>',
  ru: 'Добро пожаловать <br>на курс <br><em>английского!</em>',
  en: 'Welcome <br>to your <br><em>English course!</em>',
};
function viewAuth(mode) {
  const art = `<div class="auth-art">
    <picture class="auth-photo"><source media="(max-width:880px)" srcset="media/ui/login/student-london-m.webp" type="image/webp"><source srcset="media/ui/login/student-london.webp" type="image/webp"><img src="media/ui/login/student-london.jpg" width="1005" height="720" alt=""></picture>
    <div class="auth-flag flag-slot" data-kind="uk" data-fade=".45" data-wave=".7"></div>
    <svg class="auth-wave" viewBox="0 0 800 150" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path d="M0 60C150 10 300 110 470 70 610 38 720 50 800 30V150H0Z" fill="#E6DCFA" fill-opacity=".85"/><path d="M0 100C170 60 330 140 520 100 650 74 740 90 800 78V150H0Z" fill="#D5C3F6"/><path d="M0 100C170 60 330 140 520 100 650 74 740 90 800 78" fill="none" stroke="#A47BEA" stroke-width="2" stroke-opacity=".55"/></svg>
    <div class="auth-copy">
      <a class="auth-logo" href="#/" aria-label="Level Line — на главную"><img src="media/ui/logo-new.svg" width="206" height="65" alt="Level Line"></a>
      <h2 class="auth-title" translate="no">${AUTH_TITLE[LANG]}</h2>
      <span class="auth-rule" aria-hidden="true"></span>
      <p class="auth-tag">Знания <i>•</i> Практика <i>•</i> Результат</p>
      <ul class="auth-feats"><li><span>${I('video', 's18')}</span>Онлайн-уроки</li><li><span>${I('headphones', 's18')}</span>Практика и поддержка</li><li><span>${I('cal', 's18')}</span>Удобный формат</li></ul>
    </div></div>`;
  const form = mode === 'login'
    ? `<div class="auth-box auth-login"><h1>Вход</h1><p class="muted mt-s">Войдите в аккаунт и продолжайте учиться!</p>${kickedNote()}${LL_CLOUD ? authRolePicker('login') : ''}<form id="lf" class="mt-l" novalidate><div class="field"><label class="label" for="lf-e">${I('mail', 's16')}Электронная почта</label><input class="input" id="lf-e" name="email" type="email" autocomplete="username" placeholder="Введите e-mail" required autofocus></div><div class="field"><label class="label" for="lf-p">${I('lock', 's16')}Пароль</label><div class="pass-wrap"><input class="input" id="lf-p" name="pass" type="password" autocomplete="current-password" placeholder="Введите пароль" required><button type="button" class="pass-eye" data-act="pass-eye" aria-label="Показать пароль" aria-pressed="false">${I('eyeoff', 's20')}</button></div><div class="hint" id="lf-err" role="alert" style="color:var(--bad)"></div></div><button class="btn primary block auth-go">Войти ${I('arrowr', 's18')}</button></form>
      <p class="center mt small muted">Нет аккаунта? <a class="b" style="color:var(--brand-ink)" href="#/register">Зарегистрироваться</a></p>
      ${LL_CLOUD ? '<p class="center mt small"><a href="#/recover">Забыли пароль?</a></p>' : `<div class="divider-t">Демо-аккаунты</div><div class="demo"><button class="btn" data-act="demo" data-e="teacher@levelline.test">${I('key', 's16')} Админ</button><button class="btn" data-act="demo" data-e="student@levelline.test">${I('user', 's16')} Студент</button></div><p class="hint center">Пароль демо-аккаунтов — demo123. Откройте админа и студента в двух вкладках: изменения видны сразу.</p>`}</div>`
    : mode === 'verify'
    ? `<div class="auth-box"><h1>Подтвердите почту</h1><p class="muted mt-s">Введите код из последнего письма Level Line. Код можно использовать один раз.</p>
      <form id="verify-form" class="mt-l"><div class="field"><label class="label" for="verify-email">Электронная почта</label><input class="input" id="verify-email" name="email" type="email" autocomplete="email" value="${esc(verificationEmail)}" required></div>
      <div class="field"><label class="label" for="verify-code">Код из письма</label><input class="input" id="verify-code" name="code" type="text" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6,10}" maxlength="10" required autofocus></div>
      <p class="hint mb" id="verify-message" role="status"></p><button class="btn primary block" type="submit">Подтвердить почту</button><button class="btn ghost block mt-s" type="button" id="resend-code">Отправить код ещё раз</button></form>
      <p class="center mt small"><a href="#/login">Войти с паролем</a></p><p class="center mt-s small"><a href="#/register">К регистрации</a></p></div>`
    : mode === 'recover'
    ? (recoveryEmail
      ? `<div class="auth-box"><h1>Новый пароль</h1><p class="muted mt-s">Мы отправили код на <b>${esc(recoveryEmail)}</b>. Введите его и придумайте новый пароль. Письмо может прийти в течение минуты — загляните и в «Спам».</p>
        <form id="recover-code-form" class="mt-l"><div class="field"><label class="label" for="rc-code">Код из письма</label><input class="input" id="rc-code" name="code" type="text" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6,10}" maxlength="10" required autofocus></div>
        <div class="field"><label class="label" for="rc-pass">Новый пароль</label><input class="input" id="rc-pass" name="pass" type="password" minlength="8" autocomplete="new-password" required><div class="hint">Минимум 8 символов</div></div>
        <p class="hint mb" id="recover-message" role="alert" style="color:var(--bad)"></p><button class="btn primary block" type="submit">Сохранить пароль и войти</button><button class="btn ghost block mt-s" type="button" id="recover-resend">Отправить код ещё раз</button></form>
        <p class="center mt small"><a href="#/recover" data-act="recover-other">Другая почта</a> · <a href="#/login">Ко входу</a></p></div>`
      : `<div class="auth-box"><h1>Восстановление пароля</h1><p class="muted mt-s">Укажите почту аккаунта — мы пришлём код для смены пароля.</p><form id="recover-form" class="mt-l"><div class="field"><label class="label" for="rv-email">Электронная почта</label><input class="input" id="rv-email" name="email" type="email" autocomplete="email" required autofocus></div><p id="recover-message" class="hint" role="alert" style="color:var(--bad)"></p><button class="btn primary block">Получить код</button></form><p class="center mt small"><a href="#/login">Ко входу</a></p></div>`)
    : mode === 'new-password'
    ? `<div class="auth-box"><h1>Новый пароль</h1><p class="muted mt-s">Придумайте новый пароль для входа.</p><form id="new-password-form" class="mt-l"><div class="field"><label class="label" for="np-pass">Пароль</label><input class="input" id="np-pass" name="pass" type="password" minlength="8" autocomplete="new-password" required autofocus><div class="hint">Минимум 8 символов</div></div><p id="recover-message" class="hint" role="alert" style="color:var(--bad)"></p><button class="btn primary block">Сохранить пароль</button></form><p class="center mt small"><a href="#/login" data-act="logout">Ко входу</a></p></div>`
    : `<div class="auth-box"><h1>Регистрация</h1><p class="muted mt-s" id="registration-role-hint" aria-live="polite">${LL_CLOUD ? registrationRoleHint() : 'Создайте аккаунт за минуту.'}</p>${LL_CLOUD ? inviteBanner() : authRolePicker('register')}
      <form id="rf" novalidate><div class="field"><label class="label" for="rf-n">Имя</label><input class="input" id="rf-n" name="name" required autofocus autocomplete="name"></div><div class="field"><label class="label" for="rf-e">Электронная почта</label><input class="input" id="rf-e" name="email" type="email" autocomplete="username" required></div><div class="field"><label class="label" for="rf-p">Пароль</label><input class="input" id="rf-p" name="pass" type="password" minlength="6" autocomplete="new-password" required><div class="hint">Минимум 6 символов</div></div><div class="hint mb" id="rf-err" role="alert" style="color:var(--bad)"></div><button class="btn primary block">Создать аккаунт</button></form>
      <p class="center mt small muted">Уже есть аккаунт? <a class="b" style="color:var(--brand-ink)" href="#/login">Войти</a></p></div>`;
  return `<div class="auth">${art}<div class="auth-form">${langSwitch('auth-lang')}${form}<svg class="auth-city" viewBox="0 0 640 150" preserveAspectRatio="xMidYMax meet" aria-hidden="true" focusable="false"><g fill="currentColor"><rect y="118" width="640" height="32"/><path d="M40 118V80h14V62l8-14 8 14v18h14v38zM112 118V92h20V70h10v22h20v26zM176 40h22v78h-22zM174 40l13-28 13 28zM214 118V86h30v32zM262 118V72l16-12 16 12v46zM330 118v-30a24 24 0 0 1 48 0v30zM351 48h6v16h-6zM398 118V96h40V80h18v38zM470 60h8v58h-8zM536 60h8v58h-8zM462 64h90v8h-90zM570 118V90h50v28z"/></g><g fill="none" stroke="currentColor"><path d="M474 64c16 28 52 28 66 0" stroke-width="4"/><circle cx="600" cy="62" r="34" stroke-width="4"/><path d="M600 28v68M566 62h68M576 38l48 48M624 38l-48 48" stroke-width="2"/></g></svg></div></div>`;
}
function authAfter() {
  if (LL_CLOUD) { cloudAuthAfter(); return; }
  const lf = $('#lf'); if (lf) lf.onsubmit = e => { e.preventDefault(); const err = $('#lf-err'); if (!lf.email.value.trim() || !lf.pass.value) { err.textContent = 'Введите почту и пароль'; return; } const u = login(lf.email.value, lf.pass.value); if (!u) { err.textContent = 'Неверная почта или пароль'; lf.pass.select(); return; } location.hash = isStaff(u) ? '#/t/home' : '#/s/home'; };
  const rf = $('#rf'); if (rf) rf.onsubmit = e => {
    e.preventDefault(); const err = $('#rf-err'); const email = rf.email.value.trim();
    if (!rf.name.value.trim()) { err.textContent = 'Укажите имя'; rf.name.focus(); return; }
    if (!/^\S+@\S+\.\S+$/.test(email)) { err.textContent = 'Проверьте адрес почты'; rf.email.focus(); return; }
    if (rf.pass.value.length < 6) { err.textContent = 'Пароль — минимум 6 символов'; rf.pass.focus(); return; }
    if (S.users.some(x => norm(x.email) === norm(email))) { err.textContent = 'Такая почта уже зарегистрирована'; return; }
    const u = { id: uid('u'), role: AUI.role, name: rf.name.value.trim(), email, pass: pwHash(rf.pass.value, email), color: colorFor(email), created: Date.now() };
    S.users.push(u); save(); sessionStorage.setItem(SKEY, u.id); location.hash = isStaff(u) ? '#/t/home' : '#/s/home'; toast('Аккаунт создан', 'ok');
  };
}

function cloudAuthAfter() {
  const bind = (selector, message, action) => {
    const form = $(selector);
    if (!form) return;
    form.onsubmit = async event => {
      event.preventDefault();
      const status = $(message), button = form.querySelector('button');
      if (button.disabled) return;
      form.noValidate = false;
      if (!form.reportValidity()) return;
      button.disabled = true;
      status.textContent = '';
      try { await action(new FormData(form), status); } catch (error) { status.textContent = cloudError(error); }
      finally { button.disabled = false; }
    };
  };
  bind('#lf', '#lf-err', async (data, status) => {
    const selectedRole = AUI.loginRole;
    await Cloud.signIn(data.get('email').trim(), data.get('pass'),
      done => { status.textContent = done ? '' : 'Много студентов входят одновременно, подождите…'; });
    const actual = me()?.role;
    if (selectedRole && actual && actual !== selectedRole && !(selectedRole === 'teacher' && S.pending)) {
      await Cloud.signOut();
      location.hash = '#/login';
      render();
      toast(`Эта почта зарегистрирована как ${roleName(actual)}. Выберите «${ROLE_NAMES[actual]}» и войдите снова.`, 'err');
      return;
    }
    goToCabinet();
  });
  const register = $('#rf');
  if (register) {
    register.elements.name.maxLength = 80;
    register.elements.pass.minLength = 8;
    register.elements.pass.nextElementSibling.textContent = 'Минимум 8 символов';
  }
  bind('#rf', '#rf-err', async (data, status) => {
    const name = data.get('name').trim();
    if (!name) { status.textContent = 'Укажите имя.'; return; }
    const email = data.get('email').trim();
    const inv = inviteGet(), chosenRole = inv?.kind === 'admin' ? 'teacher' : 'student';
    if (codeWait() && codeEmail() === email.toLowerCase()) {
      verificationEmail = email;
      verificationRole = chosenRole;
      location.hash = '#/verify';
      return;
    }
    const pass = data.get('pass');
    const result = await Cloud.signUp(name, email, pass, chosenRole, inv?.token || '');
    if (result !== 'exists') inviteSet(null);
    if (result === 'session') { goToCabinet(); return; }
    if (result === 'exists') {
      // Only the owner (correct password) learns which role the email has.
      try { await Cloud.signIn(email, pass); }
      catch { status.textContent = 'Аккаунт с этой почтой уже есть. Войдите или восстановите пароль.'; return; }
      const actual = me()?.role;
      if (actual && actual !== chosenRole && !(chosenRole === 'teacher' && S.pending) && !(actual === 'curator' && inv?.kind === 'curator')) {
        await Cloud.signOut();
        location.hash = '#/login';
        render();
        toast(`Эта почта уже зарегистрирована как ${roleName(actual)}. На одну почту можно создать только один аккаунт.`, 'err');
        return;
      }
      goToCabinet();
      return;
    }
    verificationEmail = email;
    verificationRole = chosenRole;
    markCodeSent(email);
    location.hash = '#/verify';
  });
  bind('#verify-form', '#verify-message', async data => {
    await Cloud.verifySignup(data.get('email').trim(), data.get('code'), verificationRole);
    verificationEmail = '';
    goToCabinet(verificationRole);
    verificationRole = null;
  });
  const resend = $('#resend-code');
  const code = $('#verify-code');
  if (code) code.oninput = () => { code.value = code.value.replace(/[^0-9]/g, ''); };
  const resendLabel = resend?.textContent;
  const cooldown = () => {
    clearInterval(cooldown.t);
    const tick = () => {
      if (!resend.isConnected) { clearInterval(cooldown.t); return; }
      const left = codeWait();
      resend.disabled = left > 0;
      resend.textContent = left > 0 ? `Новый код через ${left} с` : resendLabel;
      if (!left) clearInterval(cooldown.t);
    };
    tick();
    cooldown.t = setInterval(tick, 1000);
  };
  if (resend) cooldown();
  if (resend) resend.onclick = async () => {
    const email = $('#verify-email'), status = $('#verify-message');
    if (!email.reportValidity() || resend.disabled || codeWait()) return;
    resend.disabled = true;
    try {
      await Cloud.resendSignup(email.value.trim());
      markCodeSent(email.value);
      code.value = '';
      code.focus();
      status.textContent = 'Если регистрация ждёт подтверждения, на почту отправлен новый код.';
    } catch (error) { status.textContent = cloudError(error); }
    finally { cooldown(); }
  };
  bind('#recover-form', '#recover-message', async data => {
    const email = data.get('email').trim();
    if (!(codeWait('recover') && codeEmail('recover') === email.toLowerCase())) {
      await Cloud.resetPassword(email);
      markCodeSent(email, 'recover');
    }
    recoveryEmail = email;
    render();
  });
  const finishRecovery = async (pass, status) => {
    try { await Cloud.password(pass); }
    catch (error) {
      // The person remembered the old password after all: they are already signed in, so just continue.
      if (error?.code !== 'same_password' && !/different from the old/i.test(error?.message || '')) throw error;
      toast('Это ваш текущий пароль — вы вошли с ним.', 'ok');
    }
    cloudRecovery = false;
    recoveryEmail = '';
    await Cloud.refresh();
    goToCabinet();
  };
  bind('#recover-code-form', '#recover-message', async (data, status) => {
    const pass = data.get('pass');
    if (pass.length < 8) { status.textContent = 'Пароль — минимум 8 символов.'; return; }
    cloudRecovery = true;
    try { await Cloud.verifyRecovery(recoveryEmail, data.get('code').trim()); }
    catch (error) { cloudRecovery = false; throw error; }
    try { await finishRecovery(pass, status); }
    catch (error) { render(); $('#recover-message').textContent = cloudError(error); }
  });
  bind('#new-password-form', '#recover-message', async (data, status) => finishRecovery(data.get('pass'), status));
  const rcode = $('#rc-code');
  if (rcode) rcode.oninput = () => { rcode.value = rcode.value.replace(/[^0-9]/g, ''); };
  const rresend = $('#recover-resend');
  if (rresend) {
    const label = rresend.textContent;
    const tick = () => {
      if (!rresend.isConnected) { clearInterval(tick.t); return; }
      const left = codeWait('recover');
      rresend.disabled = left > 0;
      rresend.textContent = left > 0 ? `Новый код через ${left} с` : label;
      if (!left) clearInterval(tick.t);
    };
    const start = () => { clearInterval(tick.t); tick(); tick.t = setInterval(tick, 1000); };
    start();
    rresend.onclick = async () => {
      if (rresend.disabled || codeWait('recover')) return;
      rresend.disabled = true;
      const status = $('#recover-message');
      try { await Cloud.resetPassword(recoveryEmail); markCodeSent(recoveryEmail, 'recover'); status.style.color = ''; status.textContent = 'Новый код отправлен. Используйте код из последнего письма.'; rcode.value = ''; rcode.focus(); }
      catch (error) { status.style.color = 'var(--bad)'; status.textContent = cloudError(error); }
      finally { start(); }
    };
  }
}

let cloudRecovery = false;
let cloudReady = !LL_CLOUD;
let recoveryEmail = '';
const CODE_KEY = 'levelline:code-sent';
const codeKey = kind => kind === 'recover' ? CODE_KEY + ':recover' : CODE_KEY;
function markCodeSent(email = '', kind = 'signup') { try { localStorage.setItem(codeKey(kind), Date.now() + '|' + email.trim().toLowerCase()); } catch {} }
function codeEmail(kind = 'signup') { try { return (localStorage.getItem(codeKey(kind)) || '').split('|')[1] || ''; } catch { return ''; } }
function codeWait(kind = 'signup') {
  let at = 0;
  try { at = Number((localStorage.getItem(codeKey(kind)) || '').split('|')[0]) || 0; } catch {}
  return Math.max(0, Math.ceil((at + 60000 - Date.now()) / 1000));
}
const roleName = role => tr(ROLE_NAMES[role] || '').toLowerCase();
function goToCabinet() {
  location.hash = isStaff() ? '#/t/home' : '#/s/home';
}


/* ---------- render ---------- */
let lastPath = '';
/* The site is closed for now: only the owner's account may use it. The address is kept as a SHA-256 hash,
   so it is not readable in the site's code. Everyone else sees a short "closed" page. Set on: false to reopen. */
const SITE_LOCK = { on: false, allow: ['aeec68cb93c56f02891b7bb40c18484987240a010ac9c01adf091f2ae0878dc3', '1e08325d550a0d139a997471289cc08932e0313e76b01c2811ddba0cdfeac6cd'],
  // The sign-in page is hidden too. The owner opens it once per browser with a secret link #/open/<key>;
  // only the key's SHA-256 hash is in the code.
  key: '658135883736034040a97be11c4ffd0508f6d10f13cb517064b9a04fdb738fac' };
const OWNER_FLAG = 'levelline:owner-door';
const sha256hex = async text => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map(b => b.toString(16).padStart(2, '0')).join('');
async function siteDoorOpen(key) {
  let ok = false; try { ok = (await sha256hex(key)) === SITE_LOCK.key; } catch (e) { }
  if (ok) localStorage.setItem(OWNER_FLAG, '1');
  location.replace(ok ? '#/login' : '#/'); render();
}
const siteLock = { id: null, ok: false };
async function siteLockCheck(u) {
  let ok = false;
  try {
    ok = SITE_LOCK.allow.includes(await sha256hex(String(u.email || '').trim().toLowerCase()));
    if (ok) localStorage.setItem(OWNER_FLAG, '1');
  } catch (e) { }
  siteLock.id = u.id; siteLock.ok = ok; render();
}
function viewClosed(signedIn) {
  return `<div class="site-closed"><div class="site-closed-box"><img src="media/ui/logo-new.svg" width="206" height="65" alt="Level Line"><h1>Сайт временно закрыт</h1><p class="muted">Мы готовим обновление. Скоро всё снова заработает.</p>${signedIn ? `<button class="btn" data-act="logout">${I('logout', 's16')} Выйти</button>` : ''}</div></div>`;
}
function render() {
  const r = route(), u = me(), app = $('#app'), p = r.parts;
  if (!cloudReady) return;
  if (SITE_LOCK.on && LL_CLOUD) {
    document.body.classList.remove('menu-open');
    if (u && siteLock.id !== u.id) { app.innerHTML = ''; siteLockCheck(u); return; }
    if (u && !siteLock.ok) { document.title = 'Level Line'; app.innerHTML = viewClosed(true); return; }
    if (!u && p[0] === 'open' && p[1]) { app.innerHTML = ''; siteDoorOpen(p[1]); return; }
    const door = localStorage.getItem(OWNER_FLAG) === '1';
    if (!u && !(door && ['login', 'recover', 'verify'].includes(p[0])) && !cloudRecovery) { document.title = 'Level Line'; app.innerHTML = viewClosed(false); return; }
  }
  if (LL_CLOUD && Cloud?.takeSessionEnded?.() && !(KICKED || (() => { try { return sessionStorage.getItem('levelline:kicked') === '1'; } catch { return false; } })())) toast('Сессия закончилась или аккаунт удалён. Войдите снова.', 'err');
  if (cloudRecovery) { app.innerHTML = viewAuth('new-password'); authAfter(); mountFlags(); mountSnow(); return; }
  const prefLang = u && S?.prefs?.[u.id]?.lang;
  if (prefLang && prefLang !== LANG && Object.hasOwn(LANGS, prefLang) && !sessionStorage.getItem('levelline:lang-sync')) { sessionStorage.setItem('levelline:lang-sync', '1'); setLang(prefLang); return; }
  if (p[0] !== 's' || p[1] !== 'lesson') LP = null;
  document.body.classList.remove('menu-open', 'in-lesson');
  if (!u) {
    if (p[0] === 'teacher-access' && LL_CLOUD) AUI.loginRole = 'teacher';
    if (p[0] === 'join' && LL_CLOUD) { app.innerHTML = ''; inviteOpen(p[1] || ''); return; }
    if (p[0] !== 'login' && p[0] !== 'register' && !(LL_CLOUD && ['recover','verify'].includes(p[0]))) { location.hash = '#/login'; return; }
    document.title = ({ login: 'Вход', register: 'Регистрация', recover: 'Восстановление пароля', verify: 'Подтверждение почты' }[p[0]]) + ' · Level Line'; document.body.classList.remove('full'); app.innerHTML = viewAuth(p[0]); authAfter(); mountFlags(); mountSnow(); return;
  }
  if (LL_CLOUD && p[0] === 'teacher-access') {
    goToCabinet(); return;
  }
  if (p[0] === 'join') { toast('Вы уже вошли в аккаунт. Чтобы зарегистрироваться по ссылке-приглашению, сначала выйдите.', 'err'); goToCabinet(); return; }
  if (!p.length || ['login','register','recover','new-password','verify'].includes(p[0])) { goToCabinet(); return; }
  if (isWaiting(u)) { document.title = 'Level Line'; document.body.classList.remove('full'); app.innerHTML = viewWaiting(u); mountSnow(); return; }
  if ((p[0] === 't' && !isStaff(u)) || (p[0] === 's' && u.role !== 'student') || (p[0] === 't' && u.role === 'curator' && !CURATOR_PAGES.includes(p[1]))) { location.hash = isStaff(u) ? '#/t/home' : '#/s/home'; return; }
  let html = '', after = null, full = false, wide = false, title = '';
  const k = p.join('/');
  if (waitsForAll(p) && partsLoading()) { html = partsBox(); title = 'Загружаем ответы…'; }
  else if (k === 't/home') { html = viewTHome(r.q); title = 'Главная'; }
  else if (k === 't/classes') { html = viewClasses(r.q); after = classAfter; title = canEdit(u) ? 'Курсы' : 'Мои группы'; }
  else if (p[0] === 't' && p[1] === 'course') { html = viewCourse(p[2], r.q); after = classAfter; title = course(p[2])?.title; }
  else if (p[0] === 't' && p[1] === 'class') { html = viewClass(p[2], r.q); after = classAfter; title = S.classes.find(c => c.id === p[2])?.title; }
  else if (k === 't/team') { html = viewTeam(); title = 'Команда'; }
  else if (k === 't/students') { html = viewStudentsCab(r.q); after = studentsCabAfter; title = 'Студенты'; }
  else if (k === 't/review') { html = viewReview(r.q); title = 'Проверка заданий'; }
  else if (k === 't/words' && canEdit(u)) { html = viewWordCards(); after = wcAdminAfter; title = 'Слова от ИИ'; }
  else if (k === 't/materials') { html = viewMaterials(); title = 'Материалы'; }
  else if (p[0] === 't' && p[1] === 'material') { html = viewMaterial(p[2]); title = matOf(p[2])?.title; }
  else if (p[0] === 't' && p[1] === 'lesson') { html = viewLessonEditor(p[2], r.q); wide = true; title = lessonOf(p[2])?.title; }
  else if (p[0] === 't' && p[1] === 'templates') { html = templatePicker(p[2], p[3]); full = true; after = templateAfter; title = 'Новое упражнение'; }
  else if (p[0] === 't' && (p[1] === 'ex' || p[1] === 'exedit')) { html = viewExEditor(p); full = true; after = exEditorAfter; title = 'Упражнение'; }
  else if (p[0] === 't' && p[1] === 'view') { html = viewTClassLesson(p[2], p[3], r.q); wide = true; title = lessonOf(p[3])?.title; }
  else if (k === 't/rating' || k === 's/rating') { html = viewRating(r.q); after = ratingAfter; title = 'Рейтинг'; }
  else if (k === 't/messages') { html = viewTHome({ ...r.q, tab: 'answers' }, true); title = 'Сообщения'; }
  else if (k === 's/messages') { html = viewSMessages(); after = messagesAfter; title = 'Сообщения'; }
  else if (k === 's/materials') { html = viewSMaterials(r.q); title = 'Материалы'; }
  else if (k === 's/home') { html = viewSHome(); title = 'Главная'; }
  else if (p[0] === 's' && p[1] === 'lesson' && courseClosed(u)) { html = viewCourseClosed(); title = 'Урок'; }
  else if (p[0] === 's' && p[1] === 'lesson') { html = viewSLesson(p[2], p[3], r.q); wide = true; title = lessonOf(p[3])?.title; }
  else if (p[0] === 's' && p[1] === 'path') { html = viewSPath(p[2]); after = pathAfter; title = 'Мой путь'; }
  else if (p[0] === 's' && p[1] === 'words' && p[2]) { html = viewWord(p[2]); after = () => wordAfter(p[2]); title = 'Словарь'; }
  else if (k === 's/words') { html = viewWords(); after = wordsAfter; title = 'Мои слова'; }
  else if (k === 's/games') { html = viewGames(); after = gamesAfter; wide = 'full'; title = 'Игры'; }
  else if (k === 'settings') { html = viewSettings(); after = settingsAfter; title = 'Профиль'; }
  else html = emptyBox('inbox', 'Страница не найдена', 'Проверьте адрес или вернитесь в кабинет.', `<a class="btn primary mt" href="#/">На главную</a>`);
  document.title = (title ? title + ' · ' : '') + 'Level Line';
  const lesson = p[0] === 's' && p[1] === 'lesson' ? title || 'Урок' : '';
  if (!lesson && u.role === 'student') lessonBack = location.hash;
  document.body.classList.toggle('in-lesson', !!lesson);
  document.body.classList.toggle('full', full);
  app.innerHTML = full ? html : shell(html, { wide, lesson });
  after && after();
  if (!full) { searchAfter(); mountFlags(); }
  lionMount();
  mountSnow();
  const pageKey = r.q.s == null ? r.path : `${r.path}?s=${r.q.s}`;
  if (pageKey !== lastPath) { window.scrollTo(0, 0); lastPath = pageKey; app.classList.add('enter'); clearTimeout(render._t); render._t = setTimeout(() => app.classList.remove('enter'), 700); }
}

/* ---------- search in the top bar: lessons, words and materials for a student; classes, students and lessons for a teacher ---------- */
function searchItems(q) {
  const u = me(), n = norm(q), hit = text => norm(text || '').includes(n), out = [];
  if (!n) return out;
  if (u.role === 'student') {
    for (const c of myClasses(u)) for (const cl of c.lessons) if (lessonOpenFor(c, cl, u.id) && hit(lessonTitle(cl))) out.push(['bookOpen', lessonTitle(cl), c.title, `#/s/lesson/${c.id}/${cl.id}`]);
    for (const c of myClasses(u)) if (hit(c.title)) out.push(['folder', c.title, 'Материалы группы', `#/s/materials?c=${c.id}`]);
    for (const w of S.words[u.id] || []) if (hit(w.term) || hit(w.tr) || hit(wTr(w))) out.push(['dict', w.term, wTr(w) || 'Словарь', wordHref(w)]);
  } else {
    for (const m of courses()) if (hit(m.title)) out.push(['cap', m.title, 'Курс', `#/t/course/${m.id}`]);
    for (const c of myClasses(u)) if (hit(c.title)) out.push(['cap', c.title, 'Группа', `#/t/class/${c.id}`]);
    for (const id of [...new Set(myClasses(u).flatMap(c => c.students))]) { const st = userById(id); if (st && (hit(st.name) || hit(st.email))) out.push(['user', st.name, 'Студент', '#/t/students']); }
    for (const m of S.materials.filter(m => m.ownerId === deskId())) { if (hit(m.title)) out.push(['folder', m.title, 'Материал', `#/t/material/${m.id}`]); for (const lid of m.lessons) { const l = lessonOf(lid); if (l && hit(l.title)) out.push(['bookOpen', l.title, m.title, `#/t/lesson/${lid}`]); } }
  }
  return out.slice(0, 8);
}
function searchAfter() {
  const input = $('#top-q'), box = $('#top-results');
  if (!input || !box) return;
  const show = () => {
    const list = searchItems(input.value);
    box.hidden = !input.value.trim();
    input.setAttribute('aria-expanded', String(!box.hidden));
    box.innerHTML = list.length ? list.map(([ic, title, sub, href]) => `<a href="${href}" role="option">${I(ic, 's16')}<span class="grow"><span class="b">${esc(title)}</span><span class="xs muted">${esc(sub)}</span></span></a>`).join('') : '<p class="small muted">Ничего не найдено</p>';
  };
  input.oninput = show;
  input.onkeydown = e => { if (e.key === 'Enter') { const first = box.querySelector('a'); if (first) location.hash = first.getAttribute('href'); } if (e.key === 'Escape') { input.value = ''; show(); } };
  input.onblur = () => setTimeout(() => { box.hidden = true; input.setAttribute('aria-expanded', 'false'); }, 150);
}

/* ---------- notifications ---------- */
function bellMenu(btn) {
  const list = bells();
  closeMenu();
  const m = document.createElement('div'); m.className = 'menu'; m.id = 'ctx-menu'; m.style.width = '360px'; m.style.maxWidth = 'calc(100vw - 16px)';
  m.innerHTML = `<div class="row" style="padding:8px 10px"><b class="grow">Уведомления</b>${list.some(n => !n.read) ? '<button class="btn xs ghost" id="nt-all">Прочитать все</button>' : ''}</div><hr>${list.length ? list.slice(0, 12).map(n => `<button data-n="${n.id}" style="align-items:flex-start">${n.read ? '<span style="width:8px;flex:none"></span>' : '<span style="width:8px;height:8px;border-radius:50%;background:var(--brand);margin-top:7px;flex:none"></span>'}<span><span style="font-weight:${n.read ? 500 : 700}">${esc(n.text)}</span><span class="xs muted" style="display:block">${ago(n.at)}</span></span></button>`).join('') : `<div class="center muted small" style="padding:24px">${I('bell', 's24')}<p class="mt-s">Пока нет уведомлений</p></div>`}`;
  document.body.appendChild(m);
  const r = btn.getBoundingClientRect(); m.style.top = r.bottom + 6 + 'px'; m.style.left = Math.max(8, r.right - m.offsetWidth) + 'px';
  m.onclick = e => { if (e.target.closest('#nt-all')) { bellRead(list); closeMenu(); render(); return; } const b = e.target.closest('[data-n]'); if (!b) return; const n = list.find(x => x.id === b.dataset.n); bellRead([n]); closeMenu(); if (n.link && location.hash !== n.link) location.hash = n.link; else render(); };
  watchMenu(btn);
}

/* ---------- main actions ---------- */
const MAINACT = {
  'modal-close': () => G ? gameExit() : closeModal(),
  // A tap beside the window must not throw away a started game.
  'modal-bg': (el, e) => { if (e.target !== el) return; if (!G) closeModal(); else if (G.phase === 'end' || !gStarted()) gameExit(); },
  'menu': () => { if (compactMenu.matches) document.body.classList.toggle('menu-open'); else localStorage.setItem('levelline:menu-collapsed', document.body.classList.toggle('menu-collapsed') ? '1' : ''); syncSidebar(); },
  'recover-other': () => { recoveryEmail = ''; location.hash = '#/recover'; render(); },
  'logout': async () => {
    draftsForget(me()?.id);
    if (!LL_CLOUD) { logout(); return; }
    try { cloudRecovery = false; recoveryEmail = ''; AUI.loginRole = 'student'; verificationRole = null; await Cloud.signOut(); location.hash = '#/login'; render(); }
    catch (error) { toast(cloudError(error), 'err'); }
  },
  'demo': el => { const u = login(el.dataset.e, 'demo123'); if (!u) { toast('Демо-аккаунт не найден — сбросьте данные', 'err'); return; } location.hash = isStaff(u) ? '#/t/home' : '#/s/home'; },
  'lang': el => {
    const v = el.dataset.lang, u = me();
    if (v === LANG) return;
    if (u && S?.prefs) { S.prefs[u.id] = { ...(S.prefs[u.id] || {}), lang: v }; Promise.resolve(save()).finally(() => setLang(v)); return; }
    setLang(v);
  },
  'pass-eye': el => {
    const input = el.parentElement.querySelector('input'), show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    el.setAttribute('aria-pressed', String(show));
    el.setAttribute('aria-label', tr(show ? 'Скрыть пароль' : 'Показать пароль'));
    el.innerHTML = I(show ? 'eye' : 'eyeoff', 's20');
  },
  'invite-drop': () => { inviteSet(null); render(); },
  'role': el => {
    const picker = el.closest('.role-pick');
    const key = picker.dataset.roleMode === 'login' ? 'loginRole' : 'role';
    AUI[key] = el.dataset.r;
    for (const button of $$('button', picker)) {
      const selected = button.dataset.r === AUI[key];
      button.classList.toggle('on', selected);
      button.setAttribute('aria-checked', selected);
    }
    if (LL_CLOUD && key === 'role') $('#registration-role-hint').textContent = registrationRoleHint();
  },
  'bell': el => bellMenu(el),
  'me-menu': el => {
    if ($('#ctx-menu')) { closeMenu(); return; }
    const u = me(), m = document.createElement('div'); m.className = 'menu'; m.id = 'ctx-menu'; m.setAttribute('role', 'menu');
    m.innerHTML = `<div class="menu-who">${avatar(u)}<div class="grow" style="min-width:0"><div class="b small">${esc(u.name)}</div><div class="xs muted" style="overflow:hidden;text-overflow:ellipsis">${esc(u.email)}</div></div></div><hr><a href="#/settings" role="menuitem">${I('user', 's16')} Профиль</a><button data-act="logout" role="menuitem">${I('logout', 's16')} Выйти</button>`;
    document.body.appendChild(m);
    const r = el.getBoundingClientRect(); m.style.top = r.bottom + 6 + 'px'; m.style.left = Math.max(8, r.right - m.offsetWidth) + 'px';
    watchMenu(el);
  },
  'toc-toggle': el => { if (innerWidth <= 1040) el.setAttribute('aria-expanded', String(el.closest('.toc').classList.toggle('open'))); },
  'reset-data': () => confirmBox('Сбросить демо-данные?', 'Все изменения в этом браузере пропадут, вернутся демо-группы и уроки.', 'Сбросить', () => { resetStore(); sessionStorage.removeItem(SKEY); location.hash = '#/login'; render(); toast('Данные сброшены'); }),
};

const ACTS = [EXACT, EXTRAACT, ROLEACT, GAMEACT, TRACT, WORDACT, REPACT, VOCACT, WCACT, VERBACT, TACT, SORTACT, SACT, PATHACT, LIONACT, AIACT, REVACT, CABACT, MAINACT];
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]'); if (!el) return;
  const act = el.dataset.act;
  for (const table of ACTS) if (table[act]) {
    if (el.tagName === 'A' && act !== 'modal-close') e.preventDefault();
    if (el.tagName === 'BUTTON' && el.type !== 'submit') e.preventDefault();
    if (el.tagName === 'INPUT') { /* checkboxes keep default */ }
    table[act](el, e); if (act !== 'logout') draftsSave(); return;
  }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { if ($('#ctx-menu')) closeMenu(); else if ($('#modal-root .overlay')) { if (G) gameExit(); else closeModal(); } else if (document.body.classList.contains('menu-open') && !$('.gap-menu:popover-open')) { document.body.classList.remove('menu-open'); syncSidebar(); } }
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[role=button][data-act]:not(button)')) { e.preventDefault(); e.target.click(); }
});
/* The app is a single page: a form must never reload it (inline handlers are blocked by the CSP). */
document.addEventListener('submit', e => e.preventDefault(), true);
document.addEventListener('input', e => exInput(e));
document.addEventListener('change', exFile);
window.addEventListener('hashchange', () => {
  closeMenu();
  if ($('#modal-root .overlay') && !G) closeModal();
  render();
  const exercise = route().q.exercise;
  const h = location.hash.split('#')[2];
  if (exercise && LP) requestAnimationFrame(() => scrollToLessonExercise(exercise));
  else if (h) setTimeout(() => document.getElementById(h)?.scrollIntoView({ block: 'center' }), 60);
});

/* cross-tab live sync: teacher and student in two tabs see each other's changes */
window.addEventListener('storage', e => {
  if (LL_CLOUD || e.key !== KEY) return;
  const fresh = loadStore(); if (!fresh) return;
  S = fresh;
  const mine = me()?.id;
  Object.keys(DR).forEach(k => { if (!k.startsWith(mine + '|') && !k.startsWith('pv|')) delete DR[k]; });
  const typing = document.activeElement && document.activeElement.matches('input,textarea,select');
  if (!typing && !$('#modal-root .overlay') && !REC.k) render();
});

window.addEventListener('beforeunload', e => {
  if (LL_CLOUD && (Cloud?.unsaved?.() || recUnsafe())) { e.preventDefault(); e.returnValue = ''; }
});

/* ---------- boot ---------- */
i18nStart();
(async function boot() {
  localStorage.removeItem('levelline:theme');
  if (LL_CLOUD) {
    S = cloudBlank();
    $('#app').innerHTML = '<main class="page boot-wait" style="max-width:520px;margin:18vh auto;text-align:center"><span class="spinner" style="display:inline-block;width:28px;height:28px"></span><p class="mt">Подключаем Level Line…</p><p class="small muted mt-s" id="boot-slow" hidden>Соединение медленное. Подождите ещё немного или <a href="./" id="boot-reload">обновите страницу</a>.</p></main>';
    const slow = setTimeout(() => { const n = $('#boot-slow'); if (n) n.hidden = false; }, 6000);
    try {
      Cloud = await openCloud();
      Cloud.whenPart(partsArrived);
      Cloud.authChanged(async event => {
        if (event === 'PASSWORD_RECOVERY') { cloudRecovery = true; cloudReady = true; render(); return; }
        if (event === 'SIGNED_IN' && Cloud.actor()) return;
        try {
          if (event !== 'INITIAL_SESSION' && !cloudRecovery) await Cloud.refresh();
          if (cloudReady && !cloudRecovery) render();
        } catch (error) { toast(cloudError(error), 'err'); }
      });
      await withTimeout(Cloud.refresh(), 25000);
      clearTimeout(slow);
      cloudReady = true;
      render();
      const seen = () => JSON.stringify([S.classes, S.lessons, ...(Cloud.lightRev() ? [Cloud.lightRev()] : [S.answers, S.comments, S.lessonCompletions]), S.notices, S.requests, S.admins, S.pending, me()?.role]);
      const sync = async () => {
        if (!me() || document.hidden || pageBusy()) return;
        const before = seen();
        const news = await Cloud.changed();
        if (news) {
          // When a teacher saves a lesson, every student has news in the same moment: load them spread over 40 s.
          if (news === 'later') { await new Promise(r => setTimeout(r, Math.random() * 40000)); if (!me() || document.hidden || Cloud.busy() || $('#modal-root .overlay') || REC.k || document.activeElement?.matches('input,textarea,select')) return true; }
          await Cloud.refresh();
          if (before !== seen()) render();
        }
        return true;
      };
      /* Every page asks about changes every 20 s. When the server does not answer, the page asks less and less often
         (up to 3 minutes), so hundreds of open pages do not keep a busy server down. */
      let misses = 0, syncing = false, syncTimer = 0, askedAt = 0;
      const syncNow = async () => {
        if (syncing) return;
        syncing = true; askedAt = Date.now();
        try {
          if (await sync()) { if (misses > 1) toast('Связь восстановлена', 'ok'); misses = 0; }
        } catch (error) {
          if (!Cloud.temporary(error)) toast(cloudError(error), 'err');
          else if (++misses === 2) toast('Нет связи с сервером. Пробуем подключиться снова.', 'err');
        } finally {
          syncing = false;
          clearTimeout(syncTimer);
          syncTimer = setTimeout(syncNow, Math.min(180000, 20000 * 2 ** misses) * (.85 + Math.random() * .3));
        }
      };
      window.addEventListener('focus', () => { if (!misses || Date.now() - askedAt > 10000) syncNow(); });
      window.addEventListener('online', () => setTimeout(syncNow, Math.random() * 3000));
      syncTimer = setTimeout(syncNow, 20000);
    } catch (error) {
      clearTimeout(slow);
      $('#app').innerHTML = `<main class="page" style="max-width:520px;margin:12vh auto;text-align:center"><h1>Не удалось подключиться</h1><p class="muted mt-s">${esc(cloudError(error))}</p><button class="btn primary mt" id="boot-retry">Попробовать снова</button></main>`;
      $('#boot-retry').onclick = () => location.reload();
      window.addEventListener('online', () => location.reload(), { once: true });
    }
    return;
  }
  S = loadStore();
  if (!S || S.v !== 2) resetStore();
  else if (installPresentSimple(S)) save();
  render();
})();
