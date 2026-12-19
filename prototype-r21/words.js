'use strict';
/* =========================================================
   Dictionary (Мои слова), spaced repetition, trainer, games
   ========================================================= */
const GAMES = [
  { id: 'quiz', title: 'Викторина', desc: 'Найдите верный перевод среди четырёх вариантов.', cat: 'Слова', dur: '3–5 мин', play: true },
  { id: 'choose', title: 'Выбери перевод', desc: 'Слово на английском — выберите перевод.', cat: 'Слова', dur: '2–4 мин', play: true },
  { id: 'match', title: 'Сопоставление', desc: 'Соедините слова и их переводы на поле.', cat: 'Слова', dur: '2–4 мин', play: true },
  { id: 'flip', title: 'Флип-карточки', desc: 'Переверните карточку и проверьте себя.', cat: 'Запоминание', dur: '3–5 мин', play: true },
  { id: 'tf', title: 'Верю — не верю', desc: 'Решите, правильно ли переведено слово.', cat: 'Слова', dur: '2–3 мин', play: true },
  { id: 'anagram', title: 'Анаграмма', desc: 'Расставьте перемешанные буквы по местам.', cat: 'Слова', dur: '3–5 мин', play: true },
  { id: 'spell', title: 'Набери слово', desc: 'Напишите слово по его переводу.', cat: 'Запоминание', dur: '3–5 мин', play: true },
  { id: 'say', title: 'Произнеси слово', desc: 'Вспомните слово и произнесите его вслух.', cat: 'Слова', dur: '3–5 мин', play: true },
  { id: 'wheel', title: 'Колесо слов', desc: 'Крутите колесо и проверяйте знания.', cat: 'Слова', dur: '2–3 мин' },
  { id: 'sentence', title: 'Собери предложение', desc: 'Превратите набор слов в правильную фразу.', cat: 'Грамматика', dur: '3–5 мин' },
  { id: 'balloon', title: 'Лопни шар', desc: 'Поймайте шарик с правильным переводом.', cat: 'Аркады', dur: '2–3 мин' },
  { id: 'sort', title: 'Сортировка', desc: 'Разложите слова по тематическим группам.', cat: 'Грамматика', dur: '3–5 мин' },
  { id: 'plane', title: 'Самолёт', desc: 'Проведите самолёт через нужное облако.', cat: 'Аркады', dur: '2–3 мин' },
  { id: 'tower', title: 'Башня слов', desc: 'Правильный ответ — новый этаж башни.', cat: 'Аркады', dur: '2–3 мин' },
  { id: 'hangman', title: 'Угадай слово', desc: 'Открывайте буквы, пока есть попытки.', cat: 'Слова', dur: '3–5 мин' },
  { id: 'search', title: 'Поиск слов', desc: 'Найдите спрятанные слова в сетке букв.', cat: 'Слова', dur: '4–6 мин' },
];
const GAME_CATS = ['Все игры', 'Слова', 'Запоминание', 'Грамматика', 'Аркады'];
/* Word repetition (stage 4, 2026-12-19). A word has a step w.s:
   0-2 = on how many days the student said «Знаю» (one day counts once); 3-6 = repeats after 7, 14, 30 and 60 days; 7 = learned.
   «Не знаю» puts a word of steps 0-2 back to 0: it comes again at the end of the session and tomorrow. A word of step 3-6 that is
   forgotten keeps its step but needs two right answers on two days (w.fix), then waits half of its last gap (w.back).
   Four «Не знаю» put a word into «Трудные слова» (w.hard); three «Знаю» in a row take it out.
   Only a word whose day has come counts (games too), and at most 20 words a day; the rest wait for tomorrow.
   A missed day resets nothing. Old words (w.lvl of the old ladder 0,1,2,4,7,14,30 days) keep their next date and get the nearest step. */
const GAP = [1, 1, 7, 14, 30, 60];   // days to wait after a right answer on step 0..5; a right answer on step 6 means learned
const LEARNED = 7, DAY_MAX = 20, HARD_AT = 4;
const OLD_STEP = [0, 1, 2, 3, 3, 4, 5];
function wordFix(w) { if (w.s == null) w.s = OLD_STEP[Math.max(0, Math.min(6, w.lvl | 0))]; return w; }
function wordReset(w) { w.s = 0; w.due = today(); delete w.fix; delete w.back; }
const isDue = w => !!w.due && w.due <= today() && wordFix(w).s < LEARNED;
// The words that counted today; a new day starts a new list.
function dayWords(userId) { const p = (S.prefs[userId] ||= {}); if (p.wday?.d !== today()) p.wday = { d: today(), ids: [] }; return p.wday.ids; }

/* ---------- game pictures: paper collages, one per game, media/ui/games/<id>.webp; three of them carry a translation and have a Russian copy ---------- */
const GAME_RU = ['choose', 'match', 'flip'];
const gameArt = id => { const g = GAMES.some(x => x.id === id) ? id : 'quiz'; return `<img src="media/ui/games/${g}${LANG === 'ru' && GAME_RU.includes(g) ? '-ru' : ''}.webp" alt="" loading="lazy">`; };

/* ---------- dictionary data ---------- */
const myWords = (u = me()) => { const list = (S.words[u.id] ||= []); list.forEach(wordFix); return list; };
function addWord(userId, term, tr, lessonId = null, pic = '') {
  term = String(term || '').trim(); if (!term) return null;
  const list = (S.words[userId] ||= []);
  const ex = list.find(w => norm(w.term) === norm(term));
  if (ex) { toast('Это слово уже в словаре'); return ex; }
  const w = { id: uid('w'), term, tr: (tr || baseOf(term)?.kz || autoTranslate(term)).trim(), pic, s: 0, due: today(), added: Date.now(), lesson: lessonId, lang: 'EN' };
  list.unshift(w); save(); toast('Слово добавлено в словарь', 'ok'); return w;
}
// Today's words in order: repeats that waited longest first, then new words; never more than what is left of today's 20.
function dueWords(u = me()) {
  const done = dayWords(u.id), left = Math.max(0, DAY_MAX - done.length);
  return myWords(u).filter(w => isDue(w) && !done.includes(w.id))
    .sort((a, b) => (!a.n - !b.n) || a.due.localeCompare(b.due) || (a.added || 0) - (b.added || 0)).slice(0, left);
}
const hardWords = (u = me()) => myWords(u).filter(w => w.hard);
function streak(userId) {
  const a = S.activity[userId] || {}; let n = 0; let d = new Date();
  if (!a[ymd(d)]) d = addDays(d, -1);
  while (a[ymd(d)]) { n++; d = addDays(d, -1); }
  return n;
}
function markWord(userId, wordId, good) {
  const w = (S.words[userId] || []).find(x => x.id === wordId); if (!w) return;
  wordFix(w); w.n = (w.n || 0) + 1; if (good) w.ok = (w.ok || 0) + 1;
  // Only a word whose day has come counts, at most 20 a day: three games in one evening are still one repetition.
  const done = dayWords(userId);
  if (!isDue(w) || (!done.includes(w.id) && done.length >= DAY_MAX)) return;
  if (!done.includes(w.id)) done.push(w.id);
  const tomorrow = ymd(addDays(new Date(), 1));
  if (!good) {
    w.bad = (w.bad || 0) + 1; w.run = 0; if (w.bad >= HARD_AT) w.hard = 1;
    if (w.s >= 3) { if (!w.fix) w.back = Math.max(1, Math.round(GAP[w.s - 1] / 2)); w.fix = 2; } else w.s = 0;
    w.due = tomorrow; return;
  }
  w.run = (w.run || 0) + 1;
  if (w.hard && w.run >= 3) { w.hard = 0; w.bad = 0; }
  if (w.fix) { w.fix--; if (w.fix) w.due = tomorrow; else { w.due = ymd(addDays(new Date(), w.back || 1)); delete w.fix; delete w.back; } return; }
  if (w.s >= LEARNED - 1) { w.s = LEARNED; w.due = ''; return; }
  w.due = ymd(addDays(new Date(), GAP[w.s])); w.s++;
}
const wordTile = (term, pic = '', size = '') => pic ? `<div class="wpic ${size}"><img src="${esc(pic)}" alt=""></div>` : `<div class="wpic ${size}" style="background:${softFor(term)};color:${colorFor(term)}" aria-hidden="true">${esc((term || '?').trim()[0]?.toUpperCase() || '?')}</div>`;
// Seven steps to «learned» shown as five dots; a learned word and a hard one get a label instead or beside.
const levelDots = w => { const l = Math.round(Math.min(wordFix(w).s, LEARNED) / LEARNED * 5);
  return `${w.hard ? '<span class="badge warn">Трудное</span>' : ''}${w.s >= LEARNED ? `<span class="badge ok">${I('check')} Выучено</span>` : `<span class="row gap-s" title="Уровень запоминания: ${l} из 5" aria-label="Уровень ${l} из 5" style="gap:3px">${[1, 2, 3, 4, 5].map(i => `<i style="width:6px;height:6px;border-radius:50%;background:${i <= l ? 'var(--brand)' : 'var(--line-2)'}"></i>`).join('')}</span>`}`; };

/* ---------- Мои слова page ---------- */
const WUI = { tab: 'all', q: '', select: false, sel: new Set(), add: '', ownForm: false, cq: '', show: 30, y: 0, open: '' };
const wordHit = (w, q) => vfold(`${w.term} ${w.tr} ${wTr(w)}`).includes(vfold(q));
function viewWords() {
  const u = me(), W = myWords(u), due = dueWords(u).length, ws = weekStart(), act = S.activity[u.id] || {};
  const hard = W.filter(w => w.hard), list = (WUI.tab === 'hard' ? hard : W).filter(w => !WUI.q || wordHit(w, WUI.q));
  const byLesson = {}; list.forEach(w => { (byLesson[w.lesson || '_'] ||= []).push(w); });
  const row = w => { const b = baseOf(w.term); return wordItem('m:' + w.id, 'list-row',
    `${WUI.select ? `<input type="checkbox" class="check" data-act="w-sel" data-id="${w.id}" ${WUI.sel.has(w.id) ? 'checked' : ''} aria-label="Выбрать ${esc(w.term)}">` : ''}${wordTile(w.term, w.pic)}`,
    `<span class="wr-en"><b lang="en">${esc(w.term)}</b>${b ? lvBadge(b.level) : ''}</span><span class="kz" translate="no">${esc(wTr(w) || '—')}</span>`, levelDots(w) + sayBtn(w.term)); };
  return `<div class="vb-page" id="vb-page">${pageHead('Мои слова', `${W.length} ${plural(W.length, 'слово', 'слова', 'слов')} в словаре`, '', 'Словарь студента')}
  <div class="grid g3 st3">
    <div class="stat is-due"><div class="ibox accent">${I('target')}</div><div><div class="k">На сегодня</div><div class="v">${due}</div></div></div>
    <div class="stat is-all"><div class="ibox">${I('layers')}</div><div><div class="k">В словаре</div><div class="v">${W.length}</div></div></div>
    <div class="stat is-streak"><div class="ibox ok">${I('flame')}</div><div><div class="k">Дней подряд</div><div class="v">${streak(u.id)}</div></div></div>
  </div>
  <div class="card mt">
    <div class="week" aria-label="Активность на неделе">${DOW.map((d, i) => { const day = addDays(ws, i), k = ymd(day); return `<div class="day ${k === today() ? 'is-today' : ''}">${d}<div class="m">${act[k] ? '<img src="media/ui/words/flame.svg" width="22" height="27" alt="">' : '<span class="dot"></span>'}</div></div>`; }).join('')}</div>
    <div class="find mt" id="add-word"><label class="label" for="aw-term">Добавить новое слово</label><div class="find-in">${I('search')}<input class="input" id="aw-term" name="term" placeholder="Например, travel" value="${esc(WUI.add)}" autocomplete="off" autocapitalize="none" spellcheck="false" enterkeyhint="search"></div><div class="hint">Пишите на английском или казахском. Если ошибётесь в букве, предложим похожие слова.</div><div id="vb-sg" aria-live="polite"></div></div>
    <button class="learn-banner mt" data-act="trainer" ${W.length ? '' : 'disabled'}><div class="ibox lg" style="background:var(--surface)">${I('bookOpen', 's24')}</div><div class="grow"><div class="b">Учить слова</div><div class="small muted">${W.length ? 'Смотрите на перевод и вспоминайте английское слово' : 'Добавьте слова, чтобы тренироваться'}</div></div>${W.length ? `<span class="badge brand">${due} ${plural(due, 'слово готово', 'слова готовы', 'слов готовы')}</span>${I('right')}` : ''}</button>
  </div>
  <div class="card">
    <div class="tabs" role="tablist">${[['all', 'Мои слова'], ['hard', 'Трудные слова'], ['base', 'База слов'], ['lessons', 'По урокам'], ['verbs', IVT.tab]].map(([k, t]) => `<button class="tab ${WUI.tab === k ? 'on' : ''}" data-act="w-tab" data-t="${k}" role="tab" aria-selected="${WUI.tab === k}">${t}${k === 'base' && VB.words ? ` <span class="badge brand">${VB.words.length}</span>` : ''}${k === 'hard' && hard.length ? ` <span class="badge warn">${hard.length}</span>` : ''}</button>`).join('')}</div>
    ${WUI.tab === 'base' ? viewCatalogue() : WUI.tab === 'verbs' ? viewVerbs() : `    <div class="row mb"><div class="search grow">${I('search')}<input class="input" id="w-q" placeholder="Поиск по словам" value="${esc(WUI.q)}" aria-label="Поиск по словам"></div><span class="small b muted nowrap">${list.length} из ${WUI.tab === 'hard' ? hard.length : W.length}</span><button class="btn ${WUI.select ? 'soft' : ''}" data-act="w-select">${I('listChecks', 's16')} ${WUI.select ? 'Готово' : 'Выбрать'}</button></div>
    ${WUI.select ? `<div class="panel soft row mb"><b>Выбрано: ${WUI.sel.size}</b><button class="btn sm ghost" data-act="w-selall">Выбрать все найденные</button><span class="grow"></span><button class="btn sm danger" data-act="w-bulkdel" ${WUI.sel.size ? '' : 'disabled'}>${I('trash', 's16')} Удалить</button></div>` : ''}
    ${!W.length ? emptyBox('translate', 'В словаре пока пусто', 'Добавьте слово выше или нажмите «В словарь» в уроке.') :
      WUI.tab === 'all' ? (list.map(row).join('') || emptyBox('search', 'Ничего не нашлось', 'Попробуйте другое слово.')) :
      WUI.tab === 'hard' ? `<p class="hint mb">Сюда попадает слово, в котором вы ошиблись четыре раза. Оно уйдёт отсюда после трёх верных ответов подряд.</p>${list.map(row).join('') || emptyBox('circleCheck', 'Трудных слов нет', 'Отлично! Все слова даются вам легко.')}` :
        (Object.keys(byLesson).length ? Object.entries(byLesson).map(([lid, ws]) => `<div class="sec-title">${lid === '_' ? 'Добавлены вручную' : esc(S.lessons[lid]?.title || 'Урок')} · ${ws.length}</div>${ws.map(row).join('')}`).join('') : emptyBox('book', 'Пока нет слов по урокам', 'Добавляйте слова во время урока — они появятся здесь.'))}`}
  </div></div>`;
}
function wordsAfter() {
  const f = $('#aw-term'); if (!f) return;
  vocabOnPage(); drawSuggest(); if (WUI.open) loadMeaning(WUI.open);
  let timer = 0;
  f.oninput = () => { WUI.add = f.value; WUI.ownForm = false; clearTimeout(timer); timer = setTimeout(drawSuggest, 120); };
  // Enter adds an exact match; a typo only moves to the first suggestion, the student decides.
  f.onkeydown = e => {
    if (e.key !== 'Enter') return;
    e.preventDefault(); clearTimeout(timer); WUI.add = f.value; drawSuggest();
    if (!WUI.add.trim()) { toast('Введите слово'); return; }
    const b = baseOf(WUI.add);
    if (b) { addWord(me().id, b.en, b.kz); render(); return; }
    const first = $('#vb-sg .addb');
    if (first) first.focus(); else if (verbHits(WUI.add).length) toast('Это слово уже в словаре'); else VOCACT['v-own']();
  };
  const q = $('#w-q'); if (q) q.oninput = () => { WUI.q = q.value; const pos = q.selectionStart; render(); const q2 = $('#w-q'); q2.focus(); q2.setSelectionRange(pos, pos); };
  const c = $('#vb-q'); let wait = 0;
  if (c) c.oninput = () => { WUI.cq = c.value; WUI.show = 30; clearTimeout(wait); wait = setTimeout(() => { const box = $('#vb-cat'); if (!box) return; box.innerHTML = catHtml(); const free = WUI.cq.trim().length < 2; $$('.lvb').forEach(b => b.classList.toggle('on', free && b.dataset.l === catLevel())); }, 120); };
  if (WUI.tab === 'verbs') verbsAfter();
  // After i18n.js has put the Kazakh labels in: they are longer than the Russian ones.
  setTimeout(() => { const tab = $('.vb-page .tab.on'); if (tab) tab.parentElement.scrollLeft = tab.offsetLeft - tab.parentElement.offsetLeft - 40; }, 0);
  if (WUI.y) { const y = WUI.y; WUI.y = 0; setTimeout(() => window.scrollTo(0, y), 0); }
}
const WORDACT = {
  'w-tab': el => { WUI.tab = el.dataset.t; WUI.open = ''; render(); },
  'w-select': () => { WUI.select = !WUI.select; WUI.sel.clear(); render(); },
  'w-sel': el => { el.checked ? WUI.sel.add(el.dataset.id) : WUI.sel.delete(el.dataset.id); render(); },
  'w-selall': () => { myWords().filter(w => !WUI.q || wordHit(w, WUI.q)).forEach(w => WUI.sel.add(w.id)); render(); },
  'w-bulkdel': () => { const before = myWords().slice(), n = WUI.sel.size; S.words[me().id] = myWords().filter(w => !WUI.sel.has(w.id)); WUI.sel.clear(); WUI.select = false; save(); render(); toast(`Удалено слов: ${n}`, '', { label: 'Отменить', fn: () => { S.words[me().id] = before; save(); render(); toast('Слова возвращены', 'ok'); } }); },
  'w-del': el => { const before = myWords().slice(); const w = before.find(x => x.id === el.dataset.id); S.words[me().id] = before.filter(x => x.id !== el.dataset.id); save(); render(); toast(`Слово «${w.term}» удалено`, '', { label: 'Отменить', fn: () => { S.words[me().id] = before; save(); render(); toast('Слово возвращено', 'ok'); } }); },
  'w-edit': el => {
    const w = myWords().find(x => x.id === el.dataset.id); let pic = w.pic;
    openModal(`<h2>Редактировать слово</h2><form id="we"><div class="row mt mb"><label class="wpic lg" id="we-pic" style="cursor:pointer;${pic ? '' : `background:${softFor(w.term)};color:${colorFor(w.term)}`}" title="Сменить картинку">${pic ? `<img src="${pic}" alt="">` : esc(w.term[0].toUpperCase())}<input type="file" accept="image/*" data-wepic hidden></label><div class="small muted">Нажмите на плашку, чтобы загрузить свою картинку.${pic ? '<br><button type="button" class="btn xs ghost mt-s" id="we-nopic">Убрать картинку</button>' : ''}</div></div><div class="field"><label class="label">Слово</label><input class="input" name="term" value="${esc(w.term)}"></div><div class="field"><label class="label">Перевод</label><input class="input" name="tr" value="${esc(wTr(w))}"></div><p class="hint">Если изменить слово или перевод, изучение начнётся заново.</p><div class="modal-actions"><button type="button" class="btn" data-act="modal-close">Отмена</button><button class="btn primary">Сохранить</button></div></form>`);
    $('[data-wepic]').onchange = async e => { const f = e.target.files[0]; if (!f) return; pic = await readImage(f, 400); $('#we-pic').innerHTML = `<img src="${pic}" alt="">`; };
    $('#we-nopic') && ($('#we-nopic').onclick = () => { pic = ''; $('#we-pic').innerHTML = esc(w.term[0].toUpperCase()); });
    $('#we').onsubmit = e => { e.preventDefault(); const f = e.target; if (f.term.value.trim() !== w.term || f.tr.value.trim() !== wTr(w)) { wordReset(w); w.own = 1; w.tr = f.tr.value.trim(); } w.term = f.term.value.trim() || w.term; w.pic = pic; save(); closeModal(); render(); toast('Слово сохранено', 'ok'); };
  },
  'trainer': () => openTrainerSetup(),
  'g-cat': el => { GUI.cat = el.dataset.c; render(); },
  'g-tab': el => { GUI.tab = el.dataset.t; render(); },
  'g-fav': (el, e) => { e.stopPropagation(); const f = (S.favGames[me().id] ||= []); const id = el.dataset.id; S.favGames[me().id] = f.includes(id) ? f.filter(x => x !== id) : [...f, id]; save(); render(); },
  'g-open': el => openGameLaunch(el.dataset.id),
  'g-set': el => openGameLaunch(GUI.lastGame || 'quiz', el.dataset.set),
};

/* ---------- trainer ---------- */
const TRAIN_MODES = [['quiz', 'Вспомни слово', 'По переводу выберите английское слово', 'target'], ['flip', 'Карточки', 'Перевод, а на обороте слово и пример', 'cards'], ['choose', 'Выбери перевод', 'Наоборот: слово на английском, выберите перевод', 'listChecks'], ['spell', 'Набери слово', 'Напишите слово по его переводу', 'keyboard'], ['anagram', 'Собери слово', 'Расставьте буквы в правильном порядке', 'shuffle'], ['say', 'Произнеси слово', 'Вспомните слово и произнесите его вслух', 'mic']];
function openTrainerSetup() {
  const prefs = (S.prefs[me().id] ||= {});
  // From translation to English is the usual way now; the old default was the other way round.
  if (!prefs.modes?.length || (!prefs.tv && prefs.modes.join() === 'choose')) prefs.modes = ['quiz'];
  prefs.per ||= 10; prefs.tv = 1;
  const due = dueWords().length;
  openModal(`<div class="row mb"><div class="ibox lg">${I('bookOpen', 's24')}</div><div><h2 style="margin:0">Учить слова</h2><p class="small muted">Выберите, как будете заниматься сегодня. Режимы пройдут по шагам.</p></div></div>
    <div class="label">Режимы занятия</div><div class="grid g2">${TRAIN_MODES.map(([id, t, d, ic]) => `<button class="opt multi ${prefs.modes.includes(id) ? 'sel' : ''}" data-act="tr-mode" data-m="${id}" style="align-items:flex-start" role="checkbox" aria-checked="${prefs.modes.includes(id)}"><span class="mk" style="margin-top:3px"></span><span class="grow"><span class="row gap-s b">${I(ic, 's16')} ${t}</span><span class="small muted" style="font-weight:500">${d}</span></span></button>`).join('')}</div>
    <div class="field mt"><label class="label" for="tr-per">Слов за занятие</label><select class="input" id="tr-per">${[5, 10, 15, 20].map(n => `<option ${prefs.per === n ? 'selected' : ''}>${n}</option>`).join('')}</select><div class="hint">Сегодня к повторению: ${due} ${plural(due, 'слово', 'слова', 'слов')}. Сначала слова, которые давно ждут повторения, затем новые. Не больше ${DAY_MAX} слов в день.</div></div>
    <div class="modal-actions"><button class="btn" data-act="modal-close">Отмена</button><button class="btn primary" data-act="tr-start">${I('play', 's16')} Начать</button></div>`, 'lg');
}
// Why there is nothing to learn now: today's 20 are done, or the next words wait for another day.
function nothingDue(u = me()) {
  if (dayWords(u.id).length >= DAY_MAX) return `На сегодня всё: ${DAY_MAX} слов. Продолжим завтра`;
  const next = myWords(u).filter(w => w.due && w.s < LEARNED && w.due > today()).map(w => w.due).sort()[0];
  return next ? `Сегодня всё повторено. Следующее повторение: ${next.split('-').slice(1).reverse().join('.')}` : 'Нет слов для тренировки';
}
const TRACT = {
  'tr-mode': el => { const p = S.prefs[me().id]; const m = el.dataset.m; p.modes = p.modes.includes(m) ? p.modes.filter(x => x !== m) : [...p.modes, m]; if (!p.modes.length) p.modes = [m]; save(); $$('[data-act=tr-mode]').forEach(b => { const on = p.modes.includes(b.dataset.m); b.classList.toggle('sel', on); b.setAttribute('aria-checked', on); }); },
  'tr-start': () => {
    const p = S.prefs[me().id]; p.per = +$('#tr-per').value; save();
    const pick = dueWords().slice(0, p.per);
    if (!pick.length) { toast(nothingDue()); return; }
    const modes = TRAIN_MODES.map(m => m[0]).filter(m => p.modes.includes(m) && pick.some(w => !GFIT[m] || GFIT[m](w)));
    if (!modes.length) { toast('Для этой игры нужны отдельные слова, а не фразы'); return; }
    closeModal();
    const run = i => startGame(modes[i], pick, { title: 'Учить слова', step: [i + 1, modes.length], srs: true, last: i + 1 === modes.length, onDone: () => { if (i + 1 < modes.length) setTimeout(() => run(i + 1), 50); } });
    run(0);
  },
};

/* ---------- game engine (modal) ---------- */
let G = null;
/* Which words suit a game: letters of a whole phrase do not fit on a phone and are no fun to sort. */
const GFIT = {
  anagram: w => /^[a-z'-]{2,14}$/i.test(w.term.trim()),
  hangman: w => w.term.length <= 16 && !/[,?!.]/.test(w.term),
  balloon: w => w.term.length <= 18,
  plane: w => w.term.length <= 20,
};
/* The language of a translation for the answer options. A word like «пицца» is written the same in both languages,
   so it goes with the rest of the student's words, otherwise the only odd option would give the answer away. */
let KZ_RU = null;
function optLang(w, words) {
  if (trLang(w) === 'kz') return 'kz';
  if (VB.words && !KZ_RU) { KZ_RU = [new Set(), new Set()]; for (const b of VB.words) { variants(b.kz).forEach(v => KZ_RU[0].add(v)); variants(b.ru).forEach(v => KZ_RU[1].add(v)); } }
  const v = variants(w.tr), kz = v.some(x => KZ_RU?.[0].has(x)), ru = v.some(x => KZ_RU?.[1].has(x));
  if (ru && !kz) return 'ru';
  if (!ru && !kz && /\s/.test(w.tr.trim())) return 'ru';
  return words.filter(x => trLang(x) === 'kz').length * 2 >= words.length ? 'kz' : 'ru';
}
/* Wrong answers: in the same language as the right one, and never another correct translation. */
function poolFor(words, w, field, n = 3) {
  const lang = optLang(w, words), right = [w[field]], fits = x => {
    if (field === 'term' && x.term.length > Math.max(18, w.term.length)) return false;
    if (norm(x[field]) === norm(w[field]) || right.some(v => norm(v) === norm(x[field]))) return false;
    return !shareVariant(x.tr, w.tr) && (field === 'term' || !w.id || optLang(x, words) === lang);
  };
  const out = [], take = list => { for (const x of list) { if (out.length >= n) return; if (x[field] && fits(x)) { out.push(x[field]); right.push(x[field]); } } };
  take(randShuffle(words));
  if (out.length < n && VB.words) {
    const b = baseOf(w.term), near = VB.words.filter(x => b ? x.l === b.l : x.l < 2);
    take(Array.from({ length: 60 }, () => near[Math.floor(Math.random() * near.length)]).map(x => ({ term: x.en, tr: lang === 'kz' ? x.kz : x.ru })));
  }
  if (out.length < n) take(randShuffle(Object.entries(DICT)).map(([term, tr]) => ({ term, tr })));
  return out;
}
/* A typed answer is right when it is the word itself or another word with the same translation (arrive / arrival). */
function answerFits(answer, w) {
  if (norm(answer) === norm(w.term)) return true;
  const b = w.id && baseOf(answer);
  return !!b && shareVariant(trLang(w) === 'kz' ? b.kz : b.ru, w.tr);
}
function makeRound(mode, w, words) {
  const X = typeof GX !== 'undefined' ? GX[mode] : null, r = { w, ok: null, answer: '' };
  if (mode === 'quiz') r.opts = randShuffle([w.term, ...poolFor(words, w, 'term')]);
  if (mode === 'choose') r.opts = randShuffle([w.tr, ...poolFor(words, w, 'tr')]);
  if (mode === 'tf') { r.truth = Math.random() < .55; r.shown = r.truth ? w.tr : (poolFor(words, w, 'tr', 1)[0] || w.tr + '?'); }
  if (mode === 'anagram') { r.letters = randShuffle(w.term.split('')); if (r.letters.join('') === w.term && w.term.length > 1) r.letters.reverse(); r.built = []; }
  X?.round?.(r, words);
  return r;
}
function startGame(mode, words, opts = {}) {
  words = words.map(w => w.id ? { ...w, tr: wTr(w) } : w).filter(w => w.term && w.tr);
  const X = typeof GX !== 'undefined' ? GX[mode] : null, all = words, fit = GFIT[mode] ? words.filter(GFIT[mode]) : words;
  // In a lesson the teacher chose the words, so a game made only of phrases still opens there.
  if (fit.length) words = fit; else if (mode === 'anagram' && words.length && !opts.onDone) { toast('Для этой игры нужны отдельные слова, а не фразы'); return; }
  if (!['sentence', 'sort'].includes(mode) && words.length < (X?.min || (mode === 'match' || mode === 'search' ? 2 : 1))) { toast('Нужно больше слов для игры'); return; }
  let deck = randShuffle(words);
  // Pairs: two words with the same translation would make a right pair look wrong.
  if (mode === 'match') { const own = deck.filter((w, i) => !deck.slice(0, i).some(x => shareVariant(x.tr, w.tr))); if (own.length > 1) deck = own; }
  const rounds = X?.rounds ? X.rounds(words) : deck.slice(0, mode === 'match' ? 6 : X?.max || 20).map(w => makeRound(mode, w, words));
  if (!rounds.length) { toast('Для этой игры не нашлось подходящих слов — добавьте ещё слов в словарь'); return; }
  G = { mode, opts, rounds, src: all, i: 0, phase: 'q', flip: false, sel: null, matched: [], miss: 0, tiles: null };
  if (mode === 'match') G.tiles = randShuffle(rounds.flatMap((r, i) => [{ i, t: r.w.term, side: 'a' }, { i, t: r.w.tr, side: 'b' }]));
  X?.init?.(G);
  if (!G.rounds.length) { G = null; toast('Для этой игры не нашлось подходящих слов'); return; }
  openModal('<div id="game" aria-live="polite"></div>', 'lg', () => { G = null; gameHistOff(); try { speechSynthesis.cancel(); } catch (e) { } });
  gameHistOn();
  drawGame();
}
/* ---------- leaving a game: the question, and the phone's Back button ---------- */
const gAsked = () => !!$('.g-ask');
const gStarted = () => { const r = G.rounds[G.i]; return G.i > 0 || G.phase === 'a' || G.matched.length > 0 || G.miss > 0 || G.found?.length > 0 || r?.built?.length > 0 || r?.tried?.length > 0; };
function gameStay() { $('.g-ask')?.remove(); $('#game')?.classList.remove('g-paused'); $('#modal-root .overlay')?.removeAttribute('inert'); }
/* Close button, Escape and Back come here. Answers are saved only at the end, so a started game asks first. */
function gameExit() {
  if (!G) { closeModal(); return; }
  if (gAsked()) { gameStay(); return; }
  if (G.phase === 'end') { if (G.opts.step && !G.opts.last) { closeModal(); render(); } else GAMEACT['g-close'](); return; }
  if (!gStarted()) { closeModal(); return; }
  $('#game').classList.add('g-paused');
  $('#modal-root .overlay').setAttribute('inert', '');
  const ask = document.createElement('div'); ask.className = 'overlay g-ask';
  ask.innerHTML = `<div class="modal" role="alertdialog" aria-modal="true" aria-labelledby="g-ask-t"><h2 id="g-ask-t">Выйти из игры?</h2><p class="muted">Игра не закончена, ответы не сохранятся.</p><div class="modal-actions"><button class="btn" data-act="g-leave">Выйти</button><button class="btn primary" data-act="g-stay">Продолжить игру</button></div></div>`;
  $('#modal-root').appendChild(ask); ask.querySelector('[data-act=g-stay]').focus();
}
/* A game gets its own history entry: Back closes the game and not the page under it. */
let gHist = false;
function gameHistOn() { if (!gHist) { gHist = true; history.pushState({ llGame: 1 }, ''); } }
function gameHistOff() { setTimeout(() => { if (G || !gHist) return; gHist = false; if (history.state?.llGame) history.back(); }, 150); }
window.addEventListener('popstate', () => {
  if (!gHist || history.state?.llGame) return;
  gHist = false; if (!G) return;
  if (G.phase !== 'end' && gStarted()) gameHistOn();
  gameExit();
});
function gTitle() { const g = GAMES.find(x => x.id === G.mode); return G.opts.step ? `${G.opts.title} · шаг ${G.opts.step[0]} из ${G.opts.step[1]}` : (G.opts.title || g?.title || 'Игра'); }
function drawGame() {
  if (!G) return; const box = $('#game'); if (!box) return;
  if (G.phase === 'end') { box.innerHTML = gameResult(); return; }
  const R = G.rounds, r = R[G.i], done = G.mode === 'match' ? G.matched.length : R.filter(x => x.ok != null).length;
  const modeName = GAMES.find(x => x.id === G.mode)?.title || '';
  const head = `<div class="play-top"><div class="grow"><div class="b">${esc(gTitle())}</div>${modeName && modeName !== gTitle() ? `<div class="xs muted">${esc(modeName)}</div>` : ''}</div><span class="small b muted">${done} / ${R.length}</span></div><div class="bar mb" role="progressbar" aria-valuenow="${done}" aria-valuemax="${R.length}"><i style="width:${done / R.length * 100}%"></i></div>`;
  let body = '';
  const X = typeof GX !== 'undefined' ? GX[G.mode] : null;
  if (X?.board) body = X.board();
  else if (G.mode === 'match') body = `<p class="muted mb">Найдите пары: слово и его перевод.</p><div class="mem-grid">${G.tiles.map((t, ti) => `<button class="mem ${G.matched.includes(t.i) ? 'gone' : ''} ${G.sel === ti ? 'sel' : ''} ${G.bad?.includes(ti) ? 'bad' : ''}" data-act="g-mem" data-t="${ti}" translate="no">${esc(t.t)}</button>`).join('')}</div><p class="small muted mt">Ошибок: ${G.miss}</p>`;
  else if (G.mode === 'flip') {
    const rev = !!S.prefs[me().id]?.flipRev, pic = r.w.pic ? wordTile(r.w.term, r.w.pic, 'lg') : '', say = `<button class="btn icon soft mt" data-act="say" data-t="${esc(r.w.term)}" aria-label="Прослушать">${I('vol')}</button>`;
    const front = rev ? `<div class="big-word" lang="en">${esc(r.w.term)}</div>` : `<div class="big-word" translate="no">${esc(r.w.tr)}</div>`;
    const back = rev ? `<div class="big-word" translate="no">${esc(r.w.tr)}</div>` : `<div class="big-word" lang="en">${esc(r.w.term)}</div>`;
    body = `<div class="flip ${G.flip ? 'on' : ''}" data-act="g-flip" role="button" tabindex="0" aria-label="Перевернуть карточку"><div class="inner"><div class="face"><div class="col" style="align-items:center">${pic}${front}<div class="small muted">Нажмите, чтобы перевернуть</div></div></div><div class="face back"><div class="col" style="align-items:center">${back}${flipExample(r.w.term)}${say}</div></div></div></div><div class="row mt wrap" style="justify-content:center"><button class="btn" data-act="g-know" data-v="0">Ещё учу</button><button class="btn primary" data-act="g-know" data-v="1">${I('check', 's16')} Знаю</button></div><div class="center mt-s"><button class="btn ghost sm" data-act="g-rev">${I('refresh', 's16')} ${rev ? 'Сначала перевод' : 'Сначала английский'}</button></div>`;
  }
  else {
    const q = X?.q ? X.q(r) : G.mode === 'quiz' ? ['Переведите слово', r.w.tr] : G.mode === 'choose' ? ['Выберите перевод', r.w.term] : G.mode === 'tf' ? ['Верно ли переведено слово?', `${r.w.term} — ${r.shown}`] : G.mode === 'say' ? ['Произнесите по-английски', r.w.tr] : ['Напишите по-английски', r.w.tr];
    let ans = '';
    if (G.phase === 'q') {
      if (X?.ans) ans = X.ans(r);
      else if (G.mode === 'quiz' || G.mode === 'choose') ans = `<div class="ans-grid" translate="no">${r.opts.map((o, i) => `<button class="ans" data-act="g-ans" data-v="${esc(o)}"><span class="k">${i + 1}</span>${esc(o)}</button>`).join('')}</div><button class="btn ghost sm mt" data-act="g-skip">Пока не знаю</button>`;
      else if (G.mode === 'tf') ans = `<div class="ans-grid"><button class="ans" data-act="g-tf" data-v="1"><span class="k">1</span>${I('check', 's16')} Верю</button><button class="ans" data-act="g-tf" data-v="0"><span class="k">2</span>${I('x', 's16')} Не верю</button></div>`;
      else if (G.mode === 'anagram') ans = `<div class="slot-line">${r.w.term.split('').map((_, k) => `<span class="slot">${r.built[k] != null ? esc(r.letters[r.built[k]]) : ''}</span>`).join('')}</div><div class="letters">${r.letters.map((l, li) => `<button class="letter ${r.built.includes(li) ? 'used' : ''}" data-act="g-letter" data-l="${li}" ${r.built.includes(li) ? 'disabled' : ''}>${l === ' ' ? '␣' : esc(l)}</button>`).join('')}</div><div class="row mt" style="justify-content:center"><button class="btn sm" data-act="g-undo">${I('undo', 's16')} Стереть</button><button class="btn ghost sm" data-act="g-skip">Пропустить</button></div>`;
      else if (G.mode === 'spell') ans = `<form class="row" id="g-form"><input class="input grow" id="g-in" placeholder="Введите слово" autocomplete="off" spellcheck="false" aria-label="Ваш ответ"><button class="btn primary">Проверить</button></form><button class="btn ghost sm mt" data-act="g-skip">Пропустить</button>`;
      else ans = `<div class="rec"><button class="btn icon primary" data-act="g-listen" aria-label="Сказать вслух">${I('mic')}</button><div class="grow small"><div class="b">Нажмите и скажите вслух</div><div class="muted" id="g-heard">Здесь появится то, что вы скажете</div></div></div><form class="row mt-s" id="g-form"><input class="input grow" id="g-in" placeholder="…или введите текстом" autocomplete="off" aria-label="Ответ текстом"><button class="btn">Проверить</button></form><button class="btn ghost sm mt" data-act="g-skip">Пропустить</button>`;
    }
    body = `<div class="qcard"><div class="qhead"><div class="grow"><div class="small b muted">${q[0]}</div><div class="big-word mt-s" ${(q[1] === r.w.tr || q[1] === r.w.term || G.mode === 'tf') ? 'translate="no"' : ''}>${esc(q[1])}</div></div>${(X?.noTile || (HIDE_LETTER.has(G.mode) && !r.w.pic)) && G.phase === 'q' ? '' : wordTile(r.w.term, r.w.pic, 'lg')}</div>${G.phase === 'q' ? `<div class="qbody">${ans}</div>` : `<div class="feedback ${r.ok ? 'ok' : 'bad'}"><div class="grow"><div class="b row gap-s" style="color:${r.ok ? 'var(--ok)' : 'var(--bad)'}">${I(r.ok ? 'circleCheck' : 'alert', 's16')} ${r.ok ? 'Верно' : 'Правильный ответ'}</div><div class="fb-word mt-s"><span class="big-word" style="font-size:24px">${esc(r.w.term)}</span><button class="btn icon sm ghost" data-act="say" data-t="${esc(r.w.term)}" aria-label="Прослушать">${I('vol')}</button></div><div class="muted" translate="no">${esc(r.w.tr)}</div>${r.topic ? `<div class="mt-s">Группа: <b>${esc(r.topic)}</b></div>` : ''}${r.ok && TYPED.has(G.mode) && norm(r.answer) !== norm(r.w.term) ? `<div class="small mt-s">Ваш ответ тоже подходит: <b translate="no">${esc(r.answer)}</b></div>` : ''}${!r.ok && r.answer ? `<div class="small mt-s">Ваш ответ: <s>${esc(r.answer)}</s></div>` : ''}</div><button class="btn primary" data-act="g-next" autofocus>Продолжить ${I('fwd', 's16')}</button></div>`}</div>`;
  }
  box.innerHTML = head + body;
  if (G.phase === 'q') X?.after?.(box, r);
  const f = $('#g-form'); if (f) f.onsubmit = e => { e.preventDefault(); if (!$('#g-in').value.trim()) { $('#g-in').focus(); return; } gAnswer($('#g-in').value, answerFits($('#g-in').value, r.w)); };
  setTimeout(() => (box.querySelector('#g-in') || box.querySelector('[autofocus]'))?.focus(), 30);
}
const HIDE_LETTER = new Set(['quiz', 'anagram', 'spell', 'say']); // the tile would show the first letter of the answer
const TYPED = new Set(['spell', 'say', 'wheel']);
function gAnswer(answer, good) { if (!G || G.phase !== 'q') return; const r = G.rounds[G.i]; r.ok = good; r.answer = answer; G.phase = 'a'; if (good) speak(r.w.term); drawGame(); }
function gNext() {
  // In «Учить слова» a word answered «Не знаю» comes once more at the end of the session.
  const r = G.rounds[G.i], X = typeof GX !== 'undefined' ? GX[G.mode] : null;
  if (G.opts.srs && r && r.ok === false && !r.again && r.w.id && G.mode !== 'match' && !X?.rounds) G.rounds.push({ ...makeRound(G.mode, r.w, G.src), again: true });
  G.phase = 'q'; G.flip = false; if (G.i + 1 >= G.rounds.length) { G.phase = 'end'; gFinish(); } else G.i++; drawGame(); }
function gFinish() {
  const u = me(); const R = G.rounds; const good = R.filter(r => r.ok).length;
  const st = (S.gameStats[u.id] ||= { points: 0, games: 0, correct: 0, answers: 0, history: [] });
  const pts = good * 10; st.points += pts; st.games++; st.correct += good; st.answers += R.length;
  st.history.unshift({ game: G.mode, good, total: R.length, at: Date.now() }); st.history = st.history.slice(0, 30);
  (S.activity[u.id] ||= {})[today()] = ((S.activity[u.id] || {})[today()] || 0) + 1;
  R.forEach(r => r.w.id && markWord(u.id, r.w.id, !!r.ok));
  save(); G.points = pts;
}
function gameResult() {
  const R = G.rounds, good = R.filter(r => r.ok).length, pct = Math.round(good / R.length * 100), mid = G.opts.step && !G.opts.last;
  return `<div class="result"><div class="medal">${I(pct >= 80 ? 'trophy' : pct >= 50 ? 'award' : 'target')}</div><h2 style="padding:0">${mid ? 'Шаг пройден' : pct >= 80 ? 'Отличный результат' : 'Игра завершена'}</h2><p class="muted">${esc(gTitle())}</p>
  <div class="grid g3 mt res-nums"><div class="stat" style="display:block"><div class="v">${good}/${R.length}</div><div class="s">верных ответов</div></div><div class="stat" style="display:block"><div class="v">${G.points || 0}</div><div class="s">очков</div></div><div class="stat" style="display:block"><div class="v">${pct}%</div><div class="s">точность</div></div></div>
  <p class="small muted mt row gap-s" style="justify-content:center">${I('circleCheck', 's16')} Ответы сохранены, прогресс словаря обновлён</p>
  <div class="row mt res-btns" style="justify-content:center"><button class="btn" data-act="g-again">${I('refresh', 's16')} Ещё раз</button><button class="btn primary" data-act="g-close">${mid ? `Следующий шаг ${I('fwd', 's16')}` : 'Готово'}</button></div>
  <details class="mt-l" ${good < R.length ? 'open' : ''} style="text-align:left"><summary class="b" style="cursor:pointer">Разбор ответов · ${R.length}</summary><div class="review-list mt-s">${R.map(r => `<div class="r"><span style="color:${r.ok ? 'var(--ok)' : 'var(--bad)'}">${I(r.ok ? 'check' : 'x')}</span><div><b>${esc(r.w.term)}</b> — <span translate="no">${esc(r.w.tr)}</span>${r.topic ? ` · <span>${esc(r.topic)}</span>` : ''}${!r.ok ? `<div class="small" style="color:var(--bad)">Ваш ответ: ${esc(r.answer || 'пропущено')}</div>` : ''}</div></div>`).join('')}</div></details></div>`;
}
let recog = null;
const GAMEACT = {
  'g-ans': el => { const r = G.rounds[G.i]; const v = el.dataset.v; gAnswer(v, norm(v) === norm(G.mode === 'quiz' ? r.w.term : r.w.tr)); },
  'g-tf': el => { const r = G.rounds[G.i]; gAnswer(el.dataset.v === '1' ? 'Верю' : 'Не верю', (el.dataset.v === '1') === r.truth); },
  'g-skip': () => gAnswer('', false),
  'g-next': () => gNext(),
  'g-flip': () => { G.flip = !G.flip; drawGame(); },
  'g-rev': () => { const p = (S.prefs[me().id] ||= {}); p.flipRev = p.flipRev ? 0 : 1; save(); G.flip = false; drawGame(); },
  'g-know': el => { const r = G.rounds[G.i]; r.ok = el.dataset.v === '1'; r.answer = r.ok ? '' : 'ещё учу'; gNext(); },
  'g-letter': el => { const r = G.rounds[G.i]; r.built.push(+el.dataset.l); if (r.built.length === r.letters.length) { const w = r.built.map(i => r.letters[i]).join(''); gAnswer(w, norm(w) === norm(r.w.term)); } else drawGame(); },
  'g-undo': () => { G.rounds[G.i].built.pop(); drawGame(); },
  'g-mem': el => {
    const ti = +el.dataset.t, t = G.tiles[ti]; G.bad = null;
    if (G.sel == null || G.sel === ti) { G.sel = G.sel === ti ? null : ti; drawGame(); return; }
    const a = G.tiles[G.sel];
    if (a.i === t.i && a.side !== t.side) { G.matched.push(t.i); G.rounds[t.i].ok = !G.rounds[t.i].miss; speak(G.rounds[t.i].w.term); G.sel = null; if (G.matched.length === G.rounds.length) { G.phase = 'end'; gFinish(); } }
    else { G.miss++; G.rounds[a.i].miss = true; G.rounds[a.i].answer = t.t; G.bad = [G.sel, ti]; G.sel = null; }
    drawGame();
  },
  'g-listen': () => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { toast('Распознавание речи недоступно — введите ответ текстом'); $('#g-in')?.focus(); return; }
    try { recog?.abort(); } catch (e) { }
    recog = new SR(); recog.lang = 'en-US'; recog.interimResults = false;
    $('#g-heard').textContent = 'Слушаю…';
    recog.onresult = e => { const t = e.results[0][0].transcript; const r = G?.rounds[G.i]; if (!r || !$('#g-heard')) return; $('#g-heard').textContent = t; setTimeout(() => { if (G?.rounds[G.i] === r) gAnswer(t, answerFits(t, r.w)); }, 400); };
    recog.onerror = () => { const h = $('#g-heard'); if (h) h.textContent = 'Не расслышали — попробуйте ещё раз или введите текстом'; };
    recog.start();
  },
  'g-stay': () => gameStay(),
  'g-leave': () => { closeModal(); render(); },
  'g-again': () => { const o = G.opts, m = G.mode, w = typeof GX !== 'undefined' && GX[m]?.rounds ? G.src : G.rounds.filter(r => !r.again).map(r => r.w); closeModal(); startGame(m, w, o); },
  'g-close': () => { const o = G.opts; const good = G.rounds.filter(r => r.ok).length, total = G.rounds.length; closeModal(); o.onDone && o.onDone(good, total); if (!o.step || o.last) render(); },
};
document.addEventListener('keydown', e => {
  if (!G || gAsked()) return;
  if (e.key === 'Enter' && G.phase === 'a' && !e.target.closest('input,textarea')) { e.preventDefault(); gNext(); return; }
  if (G.phase === 'q' && /^[1-4]$/.test(e.key) && !e.target.closest('input,textarea')) $$('#game .ans')[+e.key - 1]?.click();
  if ((e.key === ' ' || e.key === 'Enter') && e.target.matches('.flip')) { e.preventDefault(); e.target.click(); }
});

/* ---------- Игры page ---------- */
const GUI = { tab: 'games', cat: 'Все игры', q: '', lastGame: null };
function gameSets(u = me()) {
  const W = myWords(u); const sets = [{ id: 'all', title: 'Весь словарь', desc: 'Все слова из вашего словаря.', words: W }];
  if (dueWords(u).length) sets.push({ id: 'due', title: 'На повторении сегодня', desc: 'Слова, у которых подошёл срок.', words: dueWords(u) });
  if (hardWords(u).length) sets.push({ id: 'hard', title: 'Трудные слова', desc: 'Слова, которые даются тяжелее всего.', words: hardWords(u) });
  const byL = {}; W.forEach(w => { if (w.lesson) (byL[w.lesson] ||= []).push(w); });
  Object.entries(byL).forEach(([lid, ws]) => sets.push({ id: 'l:' + lid, title: S.lessons[lid]?.title || 'Урок', desc: 'Слова, добавленные из урока.', words: ws }));
  return sets;
}
function viewGames() {
  const u = me(), favs = S.favGames[u.id] || [], st = S.gameStats[u.id] || { points: 0, games: 0, correct: 0, answers: 0, history: [] }, W = myWords(u);
  const tabs = `<div class="tabs" role="tablist">${[['games', 'game', 'Игры'], ['sets', 'layers', 'Мои наборы'], ['fav', 'heart', 'Избранное'], ['progress', 'trophy', 'Прогресс']].map(([k, ic, l]) => `<button class="tab ${GUI.tab === k ? 'on' : ''}" data-act="g-tab" data-t="${k}" role="tab">${I(ic, 's16')} ${l}</button>`).join('')}</div>`;
  const card = g => `<div class="game-card ${g.play ? '' : 'soon'}" role="button" tabindex="0" data-act="g-open" data-id="${g.id}" aria-label="${esc(g.title)}"><button class="fav ${favs.includes(g.id) ? 'on' : ''}" data-act="g-fav" data-id="${g.id}" aria-label="${favs.includes(g.id) ? 'Убрать из избранного' : 'В избранное'}" aria-pressed="${favs.includes(g.id)}">${I('heart')}</button><div class="art">${gameArt(g.id)}</div><div class="body"><div class="b">${esc(g.title)}</div><span class="d">${esc(g.desc)}</span><div class="foot-meta"><span>${esc(g.cat)}</span><span class="row gap-s">${g.play ? I('clock', 's16') + ' ' + g.dur : '<span class="badge">скоро</span>'}</span></div></div></div>`;
  let body = '';
  if (GUI.tab === 'games') {
    const list = GAMES.filter(g => (GUI.cat === 'Все игры' || g.cat === GUI.cat) && (!GUI.q || norm(tr(g.title) + ' ' + g.title).includes(norm(GUI.q))));
    const num = (ic, k, v) => `<div class="gm-num">${I(ic)}<div><div class="k">${k}</div><div class="v">${v}</div></div></div>`;
    body = `<section class="gm-hero"><div class="gm-hero-text"><h2>Играй. Запоминай.<br><span>Говори увереннее.</span></h2>${W.length ? `<p>Слова из вашего словаря в 16 игровых режимах. Пять минут в день — и слова останутся с вами.</p><button class="gm-go" data-act="g-open" data-id="quiz">${I('play')} Начать практику</button>` : `<p>В вашем словаре пока нет слов. Добавьте несколько, чтобы играть.</p><a class="gm-go" href="#/s/words">${I('plus')} Добавить слова</a>`}</div><img class="gm-girl" src="media/ui/games/hero.webp" alt=""></section>
      <div class="gm-nums">${num('game', 'Игр', GAMES.filter(g => g.play).length)}${num('translate', 'Слов', W.length)}${num('trophy', 'Очков', st.points)}${num('target', 'Точность', (st.answers ? Math.round(st.correct / st.answers * 100) : 0) + '%')}</div>
      <div class="gm-find"><h2>Во что сыграем?</h2><div class="search">${I('search')}<input class="input" id="g-q" placeholder="Найти игру" value="${esc(GUI.q)}" aria-label="Найти игру"></div></div>
      <div class="gm-cats">${GAME_CATS.map(c => `<button class="chip ${GUI.cat === c ? 'on' : ''}" data-act="g-cat" data-c="${c}">${c}</button>`).join('')}</div>
      <div class="gm-grid">${list.map(card).join('') || '<p class="muted">Ничего не нашлось</p>'}</div>`;
  } else if (GUI.tab === 'sets') {
    body = `<div class="grid g3">${gameSets().map(s => `<div class="panel col"><div class="row"><div class="ibox">${I('layers')}</div><span class="grow"></span><span class="badge">${s.words.length} ${plural(s.words.length, 'слово', 'слова', 'слов')}</span></div><div class="b">${esc(s.title)}</div><p class="small muted">${esc(s.desc)}</p><div class="row wrap gap-s">${s.words.slice(0, 4).map(w => `<span class="badge">${esc(w.term)}</span>`).join('')}${s.words.length > 4 ? `<span class="badge">+${s.words.length - 4}</span>` : ''}</div><button class="btn sm primary mt-s" data-act="g-set" data-set="${s.id}" ${s.words.length ? '' : 'disabled'}>${I('play', 's16')} Играть</button></div>`).join('')}</div>`;
  } else if (GUI.tab === 'fav') {
    const list = GAMES.filter(g => favs.includes(g.id));
    body = list.length ? `<div class="gm-grid">${list.map(card).join('')}</div>` : emptyBox('heart', 'Здесь будут любимые игры', 'Нажмите сердечко на карточке игры, чтобы она появилась здесь.');
  } else {
    body = `<div class="grid g4"><div class="stat"><div class="ibox accent">${I('trophy')}</div><div><div class="v">${st.points}</div><div class="s">очков</div></div></div><div class="stat"><div class="ibox">${I('game')}</div><div><div class="v">${st.games}</div><div class="s">игр завершено</div></div></div><div class="stat"><div class="ibox ok">${I('check')}</div><div><div class="v">${st.correct}</div><div class="s">верных ответов</div></div></div><div class="stat"><div class="ibox rose">${I('flame')}</div><div><div class="v">${streak(u.id)}</div><div class="s">дней подряд</div></div></div></div>
      <h2 class="mt-l mb">История практики</h2>${st.history.length ? st.history.map(h => { const g = GAMES.find(x => x.id === h.game); return `<div class="list-row"><div class="gart" style="width:56px;height:40px;border-radius:8px;overflow:hidden;flex:none">${gameArt(h.game)}</div><div class="grow"><div class="b">${esc(g?.title || h.game)}</div><div class="meta">${fmtDT(h.at)}</div></div><span class="badge ${h.good / h.total >= .7 ? 'ok' : 'warn'}">${h.good} из ${h.total}</span></div>`; }).join('') : emptyBox('trophy', 'Пока пусто', 'Сыграйте первую игру — результат появится здесь.')}`;
  }
  return `<div class="gm">${pageHead('Игры', 'Практика слов из вашего словаря', `<span class="gm-streak">${I('flame')} ${streak(u.id)} ${plural(streak(u.id), 'день', 'дня', 'дней')} подряд</span>`)}${tabs}${body}</div>`;
}
function gamesAfter() {
  // After i18n.js has put the Kazakh labels in: the chosen tab and group must be seen on a phone.
  setTimeout(() => $$('.gm .tab.on, .gm .chip.on').forEach(t => { t.parentElement.scrollLeft = t.offsetLeft - t.parentElement.offsetLeft - 40; }), 0);
  vocabOnPage(); const q = $('#g-q'); if (q) q.oninput = () => { GUI.q = q.value; const p = q.selectionStart; render(); const q2 = $('#g-q'); q2.focus(); q2.setSelectionRange(p, p); };
}
function openGameLaunch(gid, setId = 'all') {
  const g = GAMES.find(x => x.id === gid); GUI.lastGame = gid;
  if (!g.play) { openModal(`<div class="game-card" style="cursor:default;margin:-4px 0 16px"><div class="art">${gameArt(g.id)}</div></div><h2>${esc(g.title)}</h2><p class="muted">${esc(g.desc)}</p><p class="mt">Эта игра появится в следующей версии.</p><div class="modal-actions"><button class="btn primary" data-act="modal-close">Понятно</button></div>`); return; }
  const sets = gameSets();
  openModal(`<div class="game-card" style="cursor:default;margin:-4px 0 16px"><div class="art">${gameArt(g.id)}</div></div><h2>${esc(g.title)}</h2><p class="muted">${esc(g.desc)}</p>
    <div class="field mt"><label class="label" for="gl-set">Набор слов</label><select class="input" id="gl-set">${sets.map(s => `<option value="${s.id}" ${s.id === setId ? 'selected' : ''}>${esc(s.title)} · ${s.words.length}</option>`).join('')}</select></div>
    <div class="field"><label class="label" for="gl-mode">Режим</label><select class="input" id="gl-mode">${GAMES.filter(x => x.play).map(x => `<option value="${x.id}" ${x.id === gid ? 'selected' : ''}>${esc(x.title)}</option>`).join('')}</select></div>
    <p class="small muted row gap-s">${I('clock', 's16')} ${g.dur} · очки и прогресс словаря сохраняются</p>
    <div class="modal-actions"><button class="btn" data-act="modal-close">Отмена</button><button class="btn primary" id="gl-go">${I('play', 's16')} Начать игру</button></div>`);
  $('#gl-go').onclick = async () => { const s = sets.find(x => x.id === $('#gl-set').value); const m = $('#gl-mode').value; if ((!s.words.length && m !== 'sentence' && m !== 'sort') || (m === 'match' && s.words.length < 2)) { toast('В наборе мало слов. Добавьте их в «Мои слова»'); return; } if (m === 'sentence') { $('#gl-go').disabled = true; await Promise.race([sentLoad(), new Promise(r => setTimeout(r, 2500))]); if (!$('#gl-go')) return; } closeModal(); startGame(m, s.words, {}); };
}
