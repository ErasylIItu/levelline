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
  teacher: [['#/t/home', 'dash', 'Кабинет', 't/home'], ['#/t/classes', 'cap', 'Классы', 't/class|t/view'], ['#/t/students', 'users', 'Ученики', 't/students'], ['#/t/materials', 'book', 'Материалы', 't/material|t/lesson|t/ex|t/templates'], '-', ['#/settings', 'gear', 'Настройки', 'settings']],
  student: [['#/s/home', 'dash', 'Кабинет', 's/home|s/lesson'], ['#/s/words', 'translate', 'Мои слова', 's/words'], ['#/s/games', 'game', 'Игры', 's/games'], '-', ['#/settings', 'gear', 'Настройки', 'settings']],
};
function navCount(n) {
  const u = me();
  if (u.role === 'teacher' && n[0] === '#/t/home') return pendingAnswers(u).length;
  if (u.role === 'student' && n[0] === '#/s/words') return dueWords(u).length;
  return 0;
}
function shell(content, opts = {}) {
  const u = me(), r = route(), path = r.parts.join('/');
  const unread = (S.notifications[u.id] || []).filter(n => !n.read).length;
  const dark = document.documentElement.dataset.theme === 'dark' || (!document.documentElement.dataset.theme && matchMedia('(prefers-color-scheme: dark)').matches);
  const nav = NAV[u.role].map(n => { if (n === '-') return '<div class="nav-sep"></div>'; const on = n[3].split('|').some(p => path.startsWith(p)); const cnt = navCount(n); return `<a class="nav-item ${on ? 'on' : ''}" href="${n[0]}" ${on ? 'aria-current="page"' : ''}>${I(n[1])}<span>${n[2]}</span>${cnt ? `<span class="count" aria-label="${cnt} новых">${cnt}</span>` : ''}</a>`; }).join('');
  return `<header class="top"><button class="btn icon ghost burger" data-act="menu" aria-label="Открыть меню">${I('menu')}</button>${logo()}<span class="grow"></span>
    <span class="top-role">${u.role === 'teacher' ? 'Кабинет учителя' : 'Кабинет ученика'}</span>
    <button class="btn icon ghost" data-act="theme-cycle" aria-label="${dark ? 'Светлая тема' : 'Тёмная тема'}" title="${dark ? 'Светлая тема' : 'Тёмная тема'}">${I(dark ? 'sun' : 'moon')}</button>
    <button class="btn icon ghost" data-act="bell" aria-label="Уведомления${unread ? `, новых: ${unread}` : ''}" title="Уведомления" style="position:relative">${I('bell')}${unread ? `<span style="position:absolute;top:8px;right:9px;width:8px;height:8px;border-radius:50%;background:var(--rose);box-shadow:0 0 0 2px var(--surface)"></span>` : ''}</button>
    <a href="#/settings" aria-label="Профиль" title="${esc(u.name)}" style="margin-left:4px">${avatar(u, 'sm')}</a></header>
  <div class="scrim" data-act="menu"></div>
  <aside class="side" aria-label="Главное меню"><div class="side-label">${u.role === 'teacher' ? 'Преподавание' : 'Обучение'}</div>${nav}<div class="side-foot"><div class="me-card">${avatar(u)}<div class="grow" style="min-width:0"><div class="b small" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(u.name)}</div><div class="xs muted" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(u.email)}</div></div><button class="btn icon sm ghost" data-act="logout" aria-label="Выйти" title="Выйти">${I('logout')}</button></div></div></aside>
  <main class="main" id="main"><div class="page ${opts.wide ? 'wide' : ''}">${content}</div><footer class="foot"><span>© ${new Date().getFullYear()} Level Line</span><span>Пользовательское соглашение</span><span>Политика конфиденциальности</span><span>Прототип: данные хранятся в этом браузере</span></footer></main>`;
}

/* ---------- auth pages ---------- */
const AUI = { role: 'student' };
function viewAuth(mode) {
  const art = `<div class="auth-art">${logo()}
    <svg class="auth-lines" viewBox="0 0 420 300" aria-hidden="true"><rect x="40" y="170" width="70" height="130" rx="14" fill="#14b8a6" opacity=".25"/><rect x="140" y="110" width="70" height="190" rx="14" fill="#14b8a6" opacity=".4"/><rect x="240" y="40" width="70" height="260" rx="14" fill="#5eead4" opacity=".55"/><path d="M20 160 L150 95 L260 30 L400 -10" stroke="#5eead4" stroke-width="3" fill="none" stroke-linecap="round" stroke-dasharray="2 10"/></svg></div>`;
  const form = mode === 'login'
    ? `<div class="auth-box"><h1>Вход</h1><p class="muted mt-s">Рады видеть вас снова.</p><form id="lf" class="mt-l" novalidate><div class="field"><label class="label" for="lf-e">Электронная почта</label><input class="input" id="lf-e" name="email" type="email" autocomplete="username" required autofocus></div><div class="field"><label class="label" for="lf-p">Пароль</label><input class="input" id="lf-p" name="pass" type="password" autocomplete="current-password" required><div class="hint" id="lf-err" role="alert" style="color:var(--bad)"></div></div><button class="btn primary block">Войти</button></form>
      <p class="center mt small muted">Нет аккаунта? <a class="b" style="color:var(--brand-ink)" href="#/register">Зарегистрироваться</a></p>
      <div class="divider-t">Демо-аккаунты</div><div class="demo"><button class="btn" data-act="demo" data-e="teacher@levelline.test">${I('cap', 's16')} Учитель</button><button class="btn" data-act="demo" data-e="student@levelline.test">${I('user', 's16')} Ученик</button></div><p class="hint center">Пароль демо-аккаунтов — demo123. Откройте учителя и ученика в двух вкладках: изменения видны сразу.</p></div>`
    : `<div class="auth-box"><h1>Регистрация</h1><p class="muted mt-s">Создайте аккаунт за минуту.</p><div class="role-pick mt-l" role="radiogroup" aria-label="Кто вы"><button type="button" class="${AUI.role === 'teacher' ? 'on' : ''}" data-act="role" data-r="teacher" role="radio" aria-checked="${AUI.role === 'teacher'}">${I('cap', 's20')}<span class="b">Я преподаватель</span><span class="small muted">Создаю уроки и веду учеников</span></button><button type="button" class="${AUI.role === 'student' ? 'on' : ''}" data-act="role" data-r="student" role="radio" aria-checked="${AUI.role === 'student'}">${I('user', 's20')}<span class="b">Я ученик</span><span class="small muted">Учусь и выполняю задания</span></button></div>
      <form id="rf" novalidate><div class="field"><label class="label" for="rf-n">Имя</label><input class="input" id="rf-n" name="name" required autofocus autocomplete="name"></div><div class="field"><label class="label" for="rf-e">Электронная почта</label><input class="input" id="rf-e" name="email" type="email" autocomplete="username" required></div><div class="field"><label class="label" for="rf-p">Пароль</label><input class="input" id="rf-p" name="pass" type="password" minlength="6" autocomplete="new-password" required><div class="hint">Минимум 6 символов</div></div><div class="hint mb" id="rf-err" role="alert" style="color:var(--bad)"></div><button class="btn primary block">Создать аккаунт</button></form>
      <p class="center mt small muted">Уже есть аккаунт? <a class="b" style="color:var(--brand-ink)" href="#/login">Войти</a></p></div>`;
  return `<div class="auth">${art}<div class="auth-form">${form}</div></div>`;
}
function authAfter() {
  const lf = $('#lf'); if (lf) lf.onsubmit = e => { e.preventDefault(); const err = $('#lf-err'); if (!lf.email.value.trim() || !lf.pass.value) { err.textContent = 'Введите почту и пароль'; return; } const u = login(lf.email.value, lf.pass.value); if (!u) { err.textContent = 'Неверная почта или пароль'; lf.pass.select(); return; } location.hash = u.role === 'teacher' ? '#/t/home' : '#/s/home'; };
  const rf = $('#rf'); if (rf) rf.onsubmit = e => {
    e.preventDefault(); const err = $('#rf-err'); const email = rf.email.value.trim();
    if (!rf.name.value.trim()) { err.textContent = 'Укажите имя'; rf.name.focus(); return; }
    if (!/^\S+@\S+\.\S+$/.test(email)) { err.textContent = 'Проверьте адрес почты'; rf.email.focus(); return; }
    if (rf.pass.value.length < 6) { err.textContent = 'Пароль — минимум 6 символов'; rf.pass.focus(); return; }
    if (S.users.some(x => norm(x.email) === norm(email))) { err.textContent = 'Такая почта уже зарегистрирована'; return; }
    const u = { id: uid('u'), role: AUI.role, name: rf.name.value.trim(), email, pass: pwHash(rf.pass.value, email), color: colorFor(email), created: Date.now() };
    S.users.push(u); save(); sessionStorage.setItem(SKEY, u.id); location.hash = u.role === 'teacher' ? '#/t/home' : '#/s/home'; toast('Аккаунт создан', 'ok');
  };
}

/* ---------- render ---------- */
let lastPath = '';
function render() {
  const r = route(), u = me(), app = $('#app'), p = r.parts;
  document.body.classList.remove('menu-open');
  if (!u) {
    if (p[0] !== 'login' && p[0] !== 'register') { location.hash = '#/login'; return; }
    document.title = (p[0] === 'login' ? 'Вход' : 'Регистрация') + ' · Level Line'; document.body.classList.remove('full'); app.innerHTML = viewAuth(p[0]); authAfter(); return;
  }
  if (!p.length || p[0] === 'login' || p[0] === 'register') { location.hash = u.role === 'teacher' ? '#/t/home' : '#/s/home'; return; }
  if ((p[0] === 't' && u.role !== 'teacher') || (p[0] === 's' && u.role !== 'student')) { location.hash = u.role === 'teacher' ? '#/t/home' : '#/s/home'; return; }
  let html = '', after = null, full = false, wide = false, title = '';
  const k = p.join('/');
  if (k === 't/home') { html = viewTHome(r.q); title = 'Кабинет'; }
  else if (k === 't/classes') { html = viewClasses(); after = classAfter; title = 'Классы'; }
  else if (p[0] === 't' && p[1] === 'class') { html = viewClass(p[2], r.q); after = classAfter; title = cls_(p[2])?.title; }
  else if (k === 't/students') { html = viewStudents(); title = 'Ученики'; }
  else if (k === 't/materials') { html = viewMaterials(); title = 'Материалы'; }
  else if (p[0] === 't' && p[1] === 'material') { html = viewMaterial(p[2]); title = matOf(p[2])?.title; }
  else if (p[0] === 't' && p[1] === 'lesson') { html = viewLessonEditor(p[2], r.q); wide = true; title = lessonOf(p[2])?.title; }
  else if (p[0] === 't' && p[1] === 'templates') { html = templatePicker(p[2], p[3]); full = true; after = templateAfter; title = 'Новое упражнение'; }
  else if (p[0] === 't' && (p[1] === 'ex' || p[1] === 'exedit')) { html = viewExEditor(p); full = true; after = exEditorAfter; title = 'Упражнение'; }
  else if (p[0] === 't' && p[1] === 'view') { html = viewTClassLesson(p[2], p[3], r.q); wide = true; title = lessonOf(p[3])?.title; }
  else if (k === 's/home') { html = viewSHome(); title = 'Кабинет'; }
  else if (p[0] === 's' && p[1] === 'lesson') { html = viewSLesson(p[2], p[3], r.q); wide = true; title = lessonOf(p[3])?.title; }
  else if (k === 's/words') { html = viewWords(); after = wordsAfter; title = 'Мои слова'; }
  else if (k === 's/games') { html = viewGames(); after = gamesAfter; wide = true; title = 'Игры'; }
  else if (k === 'settings') { html = viewSettings(); after = settingsAfter; title = 'Настройки'; }
  else html = emptyBox('inbox', 'Страница не найдена', 'Проверьте адрес или вернитесь в кабинет.', `<a class="btn primary mt" href="#/">В кабинет</a>`);
  document.title = (title ? title + ' · ' : '') + 'Level Line';
  document.body.classList.toggle('full', full);
  app.innerHTML = full ? html : shell(html, { wide });
  after && after();
  if (r.path !== lastPath) { window.scrollTo(0, 0); lastPath = r.path; }
}

/* ---------- notifications ---------- */
function bellMenu(btn) {
  const u = me(), list = S.notifications[u.id] || [];
  closeMenu();
  const m = document.createElement('div'); m.className = 'menu'; m.id = 'ctx-menu'; m.style.width = '360px'; m.style.maxWidth = 'calc(100vw - 16px)';
  m.innerHTML = `<div class="row" style="padding:8px 10px"><b class="grow">Уведомления</b>${list.some(n => !n.read) ? '<button class="btn xs ghost" id="nt-all">Прочитать все</button>' : ''}</div><hr>${list.length ? list.slice(0, 12).map(n => `<button data-n="${n.id}" style="align-items:flex-start">${n.read ? '<span style="width:8px;flex:none"></span>' : '<span style="width:8px;height:8px;border-radius:50%;background:var(--brand);margin-top:7px;flex:none"></span>'}<span><span style="font-weight:${n.read ? 500 : 700}">${esc(n.text)}</span><span class="xs muted" style="display:block">${ago(n.at)}</span></span></button>`).join('') : `<div class="center muted small" style="padding:24px">${I('bell', 's24')}<p class="mt-s">Пока нет уведомлений</p></div>`}`;
  document.body.appendChild(m);
  const r = btn.getBoundingClientRect(); m.style.top = r.bottom + 6 + 'px'; m.style.left = Math.max(8, r.right - m.offsetWidth) + 'px';
  m.onclick = e => { if (e.target.closest('#nt-all')) { list.forEach(n => n.read = true); save(); closeMenu(); render(); return; } const b = e.target.closest('[data-n]'); if (!b) return; const n = list.find(x => x.id === b.dataset.n); n.read = true; save(); closeMenu(); if (n.link && location.hash !== n.link) location.hash = n.link; else render(); };
  setTimeout(() => document.addEventListener('click', closeMenuOutside, { once: true }), 0);
}

/* ---------- main actions ---------- */
const MAINACT = {
  'modal-close': () => closeModal(),
  'modal-bg': (el, e) => { if (e.target === el) closeModal(); },
  'menu': () => document.body.classList.toggle('menu-open'),
  'logout': () => logout(),
  'demo': el => { const u = login(el.dataset.e, 'demo123'); if (!u) { toast('Демо-аккаунт не найден — сбросьте данные', 'err'); return; } location.hash = u.role === 'teacher' ? '#/t/home' : '#/s/home'; },
  'role': el => { AUI.role = el.dataset.r; $$('.role-pick button').forEach(b => { const on = b.dataset.r === AUI.role; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); }); },
  'theme': el => { setTheme(el.dataset.t); render(); },
  'theme-cycle': () => { const dark = document.documentElement.dataset.theme === 'dark' || (!document.documentElement.dataset.theme && matchMedia('(prefers-color-scheme: dark)').matches); setTheme(dark ? 'light' : 'dark'); render(); },
  'bell': el => bellMenu(el),
  'toc-toggle': el => { if (innerWidth <= 1040) el.closest('.toc').classList.toggle('open'); },
  'reset-data': () => confirmBox('Сбросить демо-данные?', 'Все изменения в прототипе пропадут, вернутся демо-классы и уроки.', 'Сбросить', () => { resetStore(); sessionStorage.removeItem(SKEY); location.hash = '#/login'; render(); toast('Данные сброшены'); }),
};
function setTheme(t) { if (t === 'auto') { delete document.documentElement.dataset.theme; localStorage.removeItem('levelline:theme'); } else { document.documentElement.dataset.theme = t; localStorage.setItem('levelline:theme', t); } }

const ACTS = [EXACT, GAMEACT, TRACT, WORDACT, TACT, SACT, MAINACT];
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]'); if (!el) return;
  const act = el.dataset.act;
  for (const table of ACTS) if (table[act]) {
    if (el.tagName === 'A' && act !== 'modal-close') e.preventDefault();
    if (el.tagName === 'BUTTON' && el.type !== 'submit') e.preventDefault();
    if (el.tagName === 'INPUT') { /* checkboxes keep default */ }
    table[act](el, e); return;
  }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { if ($('#ctx-menu')) closeMenu(); else if ($('#modal-root .overlay')) closeModal(); else document.body.classList.remove('menu-open'); }
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[role=button][data-act]:not(button)')) { e.preventDefault(); e.target.click(); }
});
document.addEventListener('input', e => exInput(e));
document.addEventListener('change', e => { if (e.target.dataset.gs != null) exInput(e); else exFile(e); });
window.addEventListener('hashchange', () => { closeMenu(); if ($('#modal-root .overlay') && !G) closeModal(); render(); const h = location.hash.split('#')[2]; if (h) setTimeout(() => document.getElementById(h)?.scrollIntoView({ block: 'center' }), 60); });

/* cross-tab live sync: teacher and student in two tabs see each other's changes */
window.addEventListener('storage', e => {
  if (e.key !== KEY) return;
  const fresh = loadStore(); if (!fresh) return;
  S = fresh;
  const mine = me()?.id;
  Object.keys(DR).forEach(k => { if (!k.startsWith(mine + '|') && !k.startsWith('pv|')) delete DR[k]; });
  const typing = document.activeElement && document.activeElement.matches('input,textarea,select');
  if (!typing && !$('#modal-root .overlay') && !REC.k) render();
});

/* ---------- boot ---------- */
(function boot() {
  const t = localStorage.getItem('levelline:theme'); if (t) document.documentElement.dataset.theme = t;
  S = loadStore();
  if (!S || S.v !== 2) { S = seed(); save(); }
  render();
})();
