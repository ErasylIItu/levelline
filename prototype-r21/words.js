'use strict';
/* =========================================================
   Dictionary (Мои слова), spaced repetition, trainer, games
   ========================================================= */
const GAMES = [
  { id: 'quiz', title: 'Викторина', desc: 'Найдите верный перевод среди четырёх вариантов.', cat: 'Слова', dur: '3–5 мин', bg: '#e8effd', play: true },
  { id: 'choose', title: 'Выбери перевод', desc: 'Слово на английском — выберите перевод.', cat: 'Слова', dur: '2–4 мин', bg: '#e7f6f3', play: true },
  { id: 'match', title: 'Сопоставление', desc: 'Соедините слова и их переводы на поле.', cat: 'Слова', dur: '2–4 мин', bg: '#eef0ff', play: true },
  { id: 'flip', title: 'Флип-карточки', desc: 'Переверните карточку и проверьте себя.', cat: 'Запоминание', dur: '3–5 мин', bg: '#fdf1e0', play: true },
  { id: 'tf', title: 'Верю — не верю', desc: 'Решите, правильно ли переведено слово.', cat: 'Слова', dur: '2–3 мин', bg: '#e7f5ec', play: true },
  { id: 'anagram', title: 'Анаграмма', desc: 'Расставьте перемешанные буквы по местам.', cat: 'Слова', dur: '3–5 мин', bg: '#fdecef', play: true },
  { id: 'spell', title: 'Набери слово', desc: 'Напишите слово по его переводу.', cat: 'Запоминание', dur: '3–5 мин', bg: '#e3f5f8', play: true },
  { id: 'say', title: 'Произнеси слово', desc: 'Вспомните слово и произнесите его вслух.', cat: 'Слова', dur: '3–5 мин', bg: '#e7f6f3', play: true },
  { id: 'wheel', title: 'Колесо слов', desc: 'Крутите колесо и проверяйте знания.', cat: 'Запоминание', dur: '3–5 мин', bg: '#fdf1e0' },
  { id: 'sentence', title: 'Собери предложение', desc: 'Превратите набор слов в правильную фразу.', cat: 'Грамматика', dur: '4–6 мин', bg: '#eef0ff' },
  { id: 'balloon', title: 'Лопни шар', desc: 'Поймайте шарик с правильным переводом.', cat: 'Аркады', dur: '2–3 мин', bg: '#fdecef' },
  { id: 'sort', title: 'Сортировка', desc: 'Разложите слова по тематическим группам.', cat: 'Грамматика', dur: '3–5 мин', bg: '#e7f5ec' },
  { id: 'plane', title: 'Самолёт', desc: 'Проведите самолёт через нужное облако.', cat: 'Аркады', dur: '2–3 мин', bg: '#e8effd' },
  { id: 'tower', title: 'Башня слов', desc: 'Правильный ответ — новый этаж башни.', cat: 'Аркады', dur: '2–3 мин', bg: '#fdf1e0' },
  { id: 'hangman', title: 'Угадай слово', desc: 'Открывайте буквы, пока есть попытки.', cat: 'Слова', dur: '3–5 мин', bg: '#e3f5f8' },
  { id: 'search', title: 'Поиск слов', desc: 'Найдите спрятанные слова в сетке букв.', cat: 'Слова', dur: '4–6 мин', bg: '#eef0ff' },
];
const GAME_CATS = ['Все игры', 'Слова', 'Запоминание', 'Грамматика', 'Аркады'];
const SRS = [0, 1, 2, 4, 7, 14, 30];

/* ---------- original game illustrations (inline SVG, brand palette) ---------- */
const GA = { t: '#0f766e', t2: '#14b8a6', t3: '#99f6e4', a: '#f59e0b', a2: '#fde68a', i: '#6366f1', i2: '#c7d2fe', r: '#f43f5e', r2: '#fecdd3', w: '#ffffff', k: '#0f1f1d', g: '#d2dddb' };
const txtS = (x, y, s, size = 13, fill = GA.k, w = 700) => `<text x="${x}" y="${y}" font-family="Plus Jakarta Sans,system-ui,sans-serif" font-size="${size}" font-weight="${w}" fill="${fill}" text-anchor="middle">${s}</text>`;
const cardS = (x, y, w, h, fill = GA.w, r = 10, rot = 0) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" ${rot ? `transform="rotate(${rot} ${x + w / 2} ${y + h / 2})"` : ''} stroke="rgba(15,31,29,.08)"/>`;
const ART = {
  quiz: () => cardS(70, 18, 100, 88) + `<rect x="82" y="30" width="52" height="7" rx="3.5" fill="${GA.g}"/>` + cardS(82, 46, 76, 20, '#ecfdf5', 6) + `<circle cx="146" cy="56" r="6" fill="${GA.t2}"/><path d="M143 56l2 2 4-4" stroke="#fff" stroke-width="1.8" fill="none" stroke-linecap="round"/>` + `<rect x="90" y="53" width="34" height="6" rx="3" fill="${GA.t}"/>` + cardS(82, 72, 76, 20, GA.w, 6) + `<rect x="90" y="79" width="28" height="6" rx="3" fill="${GA.g}"/>`,
  choose: () => cardS(30, 40, 78, 44, GA.t, 12) + txtS(69, 67, 'hello', 15, '#fff') + `<path d="M118 62h16m-5-5l5 5-5 5" stroke="${GA.t}" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>` + cardS(144, 30, 70, 26, GA.w, 8) + txtS(179, 47, 'привет', 11) + cardS(144, 66, 70, 26, GA.w, 8) + txtS(179, 83, 'пока', 11, '#8b9996'),
  match: () => cardS(30, 30, 66, 30, GA.w, 8) + txtS(63, 50, 'cat', 13) + cardS(144, 64, 66, 30, GA.w, 8) + txtS(177, 84, 'кот', 13) + `<path d="M96 45c30 0 18 34 48 34" stroke="${GA.i}" stroke-width="2" stroke-dasharray="4 4" fill="none"/><circle cx="96" cy="45" r="4" fill="${GA.i}"/><circle cx="144" cy="79" r="4" fill="${GA.i}"/>`,
  flip: () => cardS(98, 22, 70, 86, GA.t2, 12, 10) + cardS(74, 18, 70, 86, GA.w, 12, -6) + txtS(109, 60, 'hello', 15) + txtS(109, 78, 'привет', 10, '#8b9996', 600),
  tf: () => cardS(54, 32, 60, 60, GA.t, 14) + `<path d="M72 62l8 8 16-16" stroke="#fff" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>` + cardS(126, 32, 60, 60, GA.r2, 14) + `<path d="M145 51l22 22M167 51l-22 22" stroke="${GA.r}" stroke-width="4" stroke-linecap="round"/>`,
  anagram: () => ['W', 'O', 'R', 'D'].map((c, i) => cardS(44 + i * 40, 36 + (i % 2) * 14, 34, 38, i === 2 ? GA.r : GA.w, 8, i % 2 ? 6 : -6) + txtS(61 + i * 40, 61 + (i % 2) * 14, c, 18, i === 2 ? '#fff' : GA.k, 800)).join(''),
  spell: () => [0, 1, 2].map(r => [0, 1, 2, 3, 4].map(c => cardS(52 + c * 28 + r * 8, 26 + r * 26, 22, 20, r === 1 && c === 2 ? GA.t : GA.w, 5)).join('')).join('') + txtS(112 + 16, 52 + 13 - 13 + 13, 'A', 11, '#fff'),
  say: () => `<circle cx="120" cy="62" r="34" fill="${GA.w}" stroke="rgba(15,31,29,.08)"/><rect x="111" y="42" width="18" height="30" rx="9" fill="${GA.t}"/><path d="M104 64a16 16 0 0 0 32 0M120 80v6" stroke="${GA.t}" stroke-width="2.4" fill="none" stroke-linecap="round"/>` + [0, 1, 2, 3].map(i => `<rect x="${40 + i * 9}" y="${62 - (6 + i * 4)}" width="4" height="${12 + i * 8}" rx="2" fill="${GA.t2}"/><rect x="${196 - i * 9}" y="${62 - (6 + i * 4)}" width="4" height="${12 + i * 8}" rx="2" fill="${GA.t2}"/>`).join(''),
  wheel: () => `<g transform="translate(120 64)">${[GA.t2, GA.a2, GA.i2, GA.r2, GA.t3, GA.a].map((c, i) => `<path d="M0 0L${(42 * Math.cos(i * Math.PI / 3)).toFixed(1)} ${(42 * Math.sin(i * Math.PI / 3)).toFixed(1)}A42 42 0 0 1 ${(42 * Math.cos((i + 1) * Math.PI / 3)).toFixed(1)} ${(42 * Math.sin((i + 1) * Math.PI / 3)).toFixed(1)}z" fill="${c}"/>`).join('')}<circle r="8" fill="#fff"/></g><path d="M120 14l-7 12h14z" fill="${GA.k}"/>`,
  sentence: () => cardS(46, 74, 44, 26, GA.w, 7) + txtS(68, 92, 'I', 13) + cardS(96, 58, 56, 26, GA.i, 7) + txtS(124, 76, 'love', 13, '#fff') + cardS(158, 42, 52, 26, GA.w, 7) + txtS(184, 60, 'it', 13),
  balloon: () => [[80, 52, GA.r], [120, 40, GA.t2], [160, 56, GA.a]].map(([x, y, c]) => `<path d="M${x} ${y + 24}q-4 16 2 32" stroke="#8b9996" stroke-width="1.2" fill="none"/><ellipse cx="${x}" cy="${y}" rx="18" ry="22" fill="${c}"/><ellipse cx="${x - 6}" cy="${y - 8}" rx="4" ry="6" fill="#fff" opacity=".45"/>`).join(''),
  sort: () => `<path d="M40 60h70l-8 44H48z" fill="${GA.w}" stroke="rgba(15,31,29,.1)"/><path d="M130 60h70l-8 44h-54z" fill="${GA.w}" stroke="rgba(15,31,29,.1)"/>` + cardS(52, 36, 42, 18, GA.t2, 5) + cardS(146, 30, 42, 18, GA.a, 5) + cardS(150, 72, 34, 14, GA.i2, 4) + cardS(58, 76, 34, 14, GA.t3, 4),
  plane: () => `<path d="M30 96C80 96 90 40 150 44" stroke="${GA.i}" stroke-width="2" stroke-dasharray="5 5" fill="none"/><path d="M150 44l40-14-14 40-8-18z" fill="${GA.i}"/><ellipse cx="72" cy="36" rx="26" ry="12" fill="#fff"/><ellipse cx="196" cy="88" rx="24" ry="11" fill="#fff"/>`,
  tower: () => [0, 1, 2, 3].map(i => cardS(84 + (i % 2) * 6, 92 - i * 22, 66, 18, [GA.t, GA.t2, GA.a, GA.i][i], 5)).join(''),
  hangman: () => ['L', '_', 'V', '_'].map((c, i) => txtS(72 + i * 32, 74, c, 24, c === '_' ? '#8b9996' : GA.k, 800)).join('') + `<rect x="60" y="86" width="120" height="3" rx="1.5" fill="${GA.t2}"/>`,
  search: () => ['C', 'A', 'T', 'Q', 'Z', 'D', 'O', 'G', 'K', 'E', 'Y', 'S'].map((c, i) => { const x = 66 + (i % 4) * 28, y = 36 + Math.floor(i / 4) * 26; return (i < 3 ? `<rect x="${x - 11}" y="${y - 15}" width="24" height="22" rx="6" fill="${GA.t3}"/>` : '') + txtS(x + 1, y + 1, c, 13, GA.k, 700); }).join('') + `<circle cx="176" cy="88" r="14" fill="none" stroke="${GA.t}" stroke-width="3"/><path d="M186 98l10 10" stroke="${GA.t}" stroke-width="3" stroke-linecap="round"/>`,
};
const gameArt = id => { const g = GAMES.find(x => x.id === id) || GAMES[0]; return `<svg viewBox="0 0 240 124" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="240" height="124" fill="${g.bg}"/>${(ART[id] || ART.quiz)()}</svg>`; };

/* ---------- dictionary data ---------- */
const myWords = (u = me()) => (S.words[u.id] ||= []);
function addWord(userId, term, tr, lessonId = null, pic = '') {
  term = String(term || '').trim(); if (!term) return null;
  const list = (S.words[userId] ||= []);
  const ex = list.find(w => norm(w.term) === norm(term));
  if (ex) { toast('Это слово уже в словаре'); return ex; }
  const w = { id: uid('w'), term, tr: (tr || autoTranslate(term)).trim(), pic, lvl: 0, due: today(), added: Date.now(), lesson: lessonId, lang: 'EN' };
  list.unshift(w); save(); toast('Слово добавлено в словарь', 'ok'); return w;
}
const dueWords = (u = me()) => myWords(u).filter(w => w.due <= today());
function streak(userId) {
  const a = S.activity[userId] || {}; let n = 0; let d = new Date();
  if (!a[ymd(d)]) d = addDays(d, -1);
  while (a[ymd(d)]) { n++; d = addDays(d, -1); }
  return n;
}
function markWord(userId, wordId, good) {
  const w = (S.words[userId] || []).find(x => x.id === wordId); if (!w) return;
  w.lvl = good ? Math.min(w.lvl + 1, SRS.length - 1) : 0;
  w.due = ymd(addDays(new Date(), good ? SRS[w.lvl] : 0));
}
const wordTile = (term, pic = '', size = '') => pic ? `<div class="wpic ${size}"><img src="${esc(pic)}" alt=""></div>` : `<div class="wpic ${size}" style="background:${softFor(term)};color:${colorFor(term)}" aria-hidden="true">${esc((term || '?').trim()[0]?.toUpperCase() || '?')}</div>`;
const levelDots = l => `<span class="row gap-s" title="Уровень запоминания: ${l} из 5" aria-label="Уровень ${l} из 5" style="gap:3px">${[1, 2, 3, 4, 5].map(i => `<i style="width:6px;height:6px;border-radius:50%;background:${i <= l ? 'var(--brand)' : 'var(--line-2)'}"></i>`).join('')}</span>`;

/* ---------- Мои слова page ---------- */
const WUI = { tab: 'all', q: '', select: false, sel: new Set(), pic: '' };
function viewWords() {
  const u = me(), W = myWords(u), due = dueWords(u).length, ws = weekStart(), act = S.activity[u.id] || {};
  const list = W.filter(w => !WUI.q || norm(w.term + ' ' + w.tr).includes(norm(WUI.q)));
  const byLesson = {}; list.forEach(w => { (byLesson[w.lesson || '_'] ||= []).push(w); });
  const row = w => `<div class="list-row">${WUI.select ? `<input type="checkbox" class="check" data-act="w-sel" data-id="${w.id}" ${WUI.sel.has(w.id) ? 'checked' : ''} aria-label="Выбрать ${esc(w.term)}">` : ''}${wordTile(w.term, w.pic)}<div class="grow"><div class="b">${esc(w.term)}</div><div class="meta">${esc(w.tr || '—')}</div></div>${levelDots(w.lvl)}<button class="btn icon sm ghost" data-act="say" data-t="${esc(w.term)}" aria-label="Прослушать" title="Прослушать">${I('vol')}</button><button class="btn icon sm ghost" data-act="w-edit" data-id="${w.id}" aria-label="Изменить" title="Изменить">${I('edit')}</button><button class="btn icon sm ghost" data-act="w-del" data-id="${w.id}" aria-label="Удалить" title="Удалить">${I('trash')}</button></div>`;
  return `${pageHead('Мои слова', `${W.length} ${plural(W.length, 'слово', 'слова', 'слов')} в словаре`, '', 'Словарь ученика')}
  <div class="grid g3">
    <div class="stat"><div class="ibox accent">${I('target')}</div><div><div class="k">На сегодня</div><div class="v">${due}</div></div></div>
    <div class="stat"><div class="ibox">${I('layers')}</div><div><div class="k">В словаре</div><div class="v">${W.length}</div></div></div>
    <div class="stat"><div class="ibox ok">${I('flame')}</div><div><div class="k">Дней подряд</div><div class="v">${streak(u.id)}</div></div></div>
  </div>
  <div class="card mt">
    <div class="week" aria-label="Активность на неделе">${DOW.map((d, i) => { const day = addDays(ws, i), k = ymd(day); return `<div class="day ${k === today() ? 'is-today' : ''}">${d}<div class="m">${act[k] ? I('flame') : '<span class="dot"></span>'}</div></div>`; }).join('')}</div>
    <form class="add-word mt" id="add-word"><label class="wpic" id="aw-pic" style="cursor:pointer;background:var(--surface);border:1px dashed var(--line-2);color:var(--faint)" title="Добавить картинку">${WUI.pic ? `<img src="${WUI.pic}" alt="">` : I('image')}<input type="file" accept="image/*" data-wpic hidden></label><div><label class="label" for="aw-term">Слово</label><input class="input" id="aw-term" name="term" placeholder="Например, travel" autocomplete="off"></div><div><label class="label" for="aw-tr">Перевод</label><input class="input" id="aw-tr" name="tr" placeholder="Подставится сам"></div><button class="btn primary full" type="submit">${I('plus', 's16')} Добавить</button></form>
    <button class="learn-banner mt" data-act="trainer" ${W.length ? '' : 'disabled'}><div class="ibox lg" style="background:var(--surface)">${I('bookOpen', 's24')}</div><div class="grow"><div class="b">Учить слова</div><div class="small muted">${W.length ? 'Повторяйте слова в знакомых режимах — по расписанию запоминания' : 'Добавьте слова, чтобы тренироваться'}</div></div>${W.length ? `<span class="badge brand">${due} ${plural(due, 'слово готово', 'слова готовы', 'слов готовы')}</span>${I('right')}` : ''}</button>
  </div>
  <div class="card">
    <div class="tabs" role="tablist"><button class="tab ${WUI.tab === 'all' ? 'on' : ''}" data-act="w-tab" data-t="all" role="tab">Все слова</button><button class="tab ${WUI.tab === 'lessons' ? 'on' : ''}" data-act="w-tab" data-t="lessons" role="tab">По урокам</button></div>
    <div class="row mb"><div class="search grow">${I('search')}<input class="input" id="w-q" placeholder="Поиск по словам" value="${esc(WUI.q)}" aria-label="Поиск по словам"></div><span class="small b muted nowrap">${list.length} из ${W.length}</span><button class="btn ${WUI.select ? 'soft' : ''}" data-act="w-select">${I('listChecks', 's16')} ${WUI.select ? 'Готово' : 'Выбрать'}</button></div>
    ${WUI.select ? `<div class="panel soft row mb"><b>Выбрано: ${WUI.sel.size}</b><button class="btn sm ghost" data-act="w-selall">Выбрать все найденные</button><span class="grow"></span><button class="btn sm danger" data-act="w-bulkdel" ${WUI.sel.size ? '' : 'disabled'}>${I('trash', 's16')} Удалить</button></div>` : ''}
    ${!W.length ? emptyBox('translate', 'В словаре пока пусто', 'Добавьте слово выше или нажмите «В словарь» в уроке.') :
      WUI.tab === 'all' ? (list.map(row).join('') || emptyBox('search', 'Ничего не нашлось', 'Попробуйте другое слово.')) :
        (Object.keys(byLesson).length ? Object.entries(byLesson).map(([lid, ws]) => `<div class="sec-title">${lid === '_' ? 'Добавлены вручную' : esc(S.lessons[lid]?.title || 'Урок')} · ${ws.length}</div>${ws.map(row).join('')}`).join('') : emptyBox('book', 'Пока нет слов по урокам', 'Добавляйте слова во время урока — они появятся здесь.'))}
  </div>`;
}
function wordsAfter() {
  const f = $('#add-word'); if (!f) return;
  f.term.oninput = () => { if (!f.tr.dataset.touched) f.tr.value = autoTranslate(f.term.value); };
  f.tr.oninput = () => { f.tr.dataset.touched = f.tr.value ? '1' : ''; };
  f.onsubmit = e => { e.preventDefault(); if (!f.term.value.trim()) { toast('Введите слово'); f.term.focus(); return; } addWord(me().id, f.term.value, f.tr.value, null, WUI.pic); WUI.pic = ''; render(); setTimeout(() => $('#aw-term')?.focus(), 0); };
  const q = $('#w-q'); if (q) q.oninput = () => { WUI.q = q.value; const pos = q.selectionStart; render(); const q2 = $('#w-q'); q2.focus(); q2.setSelectionRange(pos, pos); };
}
const WORDACT = {
  'w-tab': el => { WUI.tab = el.dataset.t; render(); },
  'w-select': () => { WUI.select = !WUI.select; WUI.sel.clear(); render(); },
  'w-sel': el => { el.checked ? WUI.sel.add(el.dataset.id) : WUI.sel.delete(el.dataset.id); render(); },
  'w-selall': () => { myWords().filter(w => !WUI.q || norm(w.term + ' ' + w.tr).includes(norm(WUI.q))).forEach(w => WUI.sel.add(w.id)); render(); },
  'w-bulkdel': () => { const before = myWords().slice(), n = WUI.sel.size; S.words[me().id] = myWords().filter(w => !WUI.sel.has(w.id)); WUI.sel.clear(); WUI.select = false; save(); render(); toast(`Удалено слов: ${n}`, '', { label: 'Отменить', fn: () => { S.words[me().id] = before; save(); render(); toast('Слова возвращены', 'ok'); } }); },
  'w-del': el => { const before = myWords().slice(); const w = before.find(x => x.id === el.dataset.id); S.words[me().id] = before.filter(x => x.id !== el.dataset.id); save(); render(); toast(`Слово «${w.term}» удалено`, '', { label: 'Отменить', fn: () => { S.words[me().id] = before; save(); render(); toast('Слово возвращено', 'ok'); } }); },
  'w-edit': el => {
    const w = myWords().find(x => x.id === el.dataset.id); let pic = w.pic;
    openModal(`<h2>Редактировать слово</h2><form id="we"><div class="row mt mb"><label class="wpic lg" id="we-pic" style="cursor:pointer;${pic ? '' : `background:${softFor(w.term)};color:${colorFor(w.term)}`}" title="Сменить картинку">${pic ? `<img src="${pic}" alt="">` : esc(w.term[0].toUpperCase())}<input type="file" accept="image/*" data-wepic hidden></label><div class="small muted">Нажмите на плашку, чтобы загрузить свою картинку.${pic ? '<br><button type="button" class="btn xs ghost mt-s" id="we-nopic">Убрать картинку</button>' : ''}</div></div><div class="field"><label class="label">Слово</label><input class="input" name="term" value="${esc(w.term)}"></div><div class="field"><label class="label">Перевод</label><input class="input" name="tr" value="${esc(w.tr)}"></div><p class="hint">Если изменить слово или перевод, изучение начнётся заново.</p><div class="modal-actions"><button type="button" class="btn" data-act="modal-close">Отмена</button><button class="btn primary">Сохранить</button></div></form>`);
    $('[data-wepic]').onchange = async e => { const f = e.target.files[0]; if (!f) return; pic = await readImage(f, 400); $('#we-pic').innerHTML = `<img src="${pic}" alt="">`; };
    $('#we-nopic') && ($('#we-nopic').onclick = () => { pic = ''; $('#we-pic').innerHTML = esc(w.term[0].toUpperCase()); });
    $('#we').onsubmit = e => { e.preventDefault(); const f = e.target; if (f.term.value.trim() !== w.term || f.tr.value.trim() !== w.tr) { w.lvl = 0; w.due = today(); } w.term = f.term.value.trim() || w.term; w.tr = f.tr.value.trim(); w.pic = pic; save(); closeModal(); render(); toast('Слово сохранено', 'ok'); };
  },
  'trainer': () => openTrainerSetup(),
  'g-cat': el => { GUI.cat = el.dataset.c; render(); },
  'g-tab': el => { GUI.tab = el.dataset.t; render(); },
  'g-fav': (el, e) => { e.stopPropagation(); const f = (S.favGames[me().id] ||= []); const id = el.dataset.id; S.favGames[me().id] = f.includes(id) ? f.filter(x => x !== id) : [...f, id]; save(); render(); },
  'g-open': el => openGameLaunch(el.dataset.id),
  'g-set': el => openGameLaunch(GUI.lastGame || 'quiz', el.dataset.set),
};
document.addEventListener('change', async e => {
  if (e.target.matches('[data-wpic]')) { const f = e.target.files[0]; if (!f) return; WUI.pic = await readImage(f, 400); $('#aw-pic').innerHTML = `<img src="${WUI.pic}" alt="">`; }
});

/* ---------- trainer ---------- */
const TRAIN_MODES = [['choose', 'Выбери перевод', 'Повторение слов по расписанию', 'listChecks'], ['spell', 'Набери слово', 'Напишите слово по его переводу', 'keyboard'], ['anagram', 'Собери слово', 'Расставьте буквы в правильном порядке', 'shuffle'], ['say', 'Произнеси слово', 'Вспомните слово и произнесите его вслух', 'mic']];
function openTrainerSetup() {
  const prefs = (S.prefs[me().id] ||= { modes: ['choose'], per: 10 });
  const due = dueWords().length;
  openModal(`<div class="row mb"><div class="ibox lg">${I('bookOpen', 's24')}</div><div><h2 style="margin:0">Учить слова</h2><p class="small muted">Выберите, как будете заниматься сегодня. Режимы пройдут по шагам.</p></div></div>
    <div class="label">Режимы занятия</div><div class="grid g2">${TRAIN_MODES.map(([id, t, d, ic]) => `<button class="opt multi ${prefs.modes.includes(id) ? 'sel' : ''}" data-act="tr-mode" data-m="${id}" style="align-items:flex-start" role="checkbox" aria-checked="${prefs.modes.includes(id)}"><span class="mk" style="margin-top:3px"></span><span class="grow"><span class="row gap-s b">${I(ic, 's16')} ${t}</span><span class="small muted" style="font-weight:500">${d}</span></span></button>`).join('')}</div>
    <div class="field mt"><label class="label" for="tr-per">Слов за занятие</label><select class="input" id="tr-per">${[5, 10, 15, 20].map(n => `<option ${prefs.per === n ? 'selected' : ''}>${n}</option>`).join('')}</select><div class="hint">Сегодня к повторению: ${due} ${plural(due, 'слово', 'слова', 'слов')}. Сначала повторяем их, затем знакомимся с новыми.</div></div>
    <div class="modal-actions"><button class="btn" data-act="modal-close">Отмена</button><button class="btn primary" data-act="tr-start">${I('play', 's16')} Начать</button></div>`, 'lg');
}
const TRACT = {
  'tr-mode': el => { const p = S.prefs[me().id]; const m = el.dataset.m; p.modes = p.modes.includes(m) ? p.modes.filter(x => x !== m) : [...p.modes, m]; if (!p.modes.length) p.modes = [m]; save(); $$('[data-act=tr-mode]').forEach(b => { const on = p.modes.includes(b.dataset.m); b.classList.toggle('sel', on); b.setAttribute('aria-checked', on); }); },
  'tr-start': () => {
    const p = S.prefs[me().id]; p.per = +$('#tr-per').value; save();
    const W = myWords(); const due = W.filter(w => w.due <= today()); const rest = W.filter(w => w.due > today()).sort((a, b) => a.lvl - b.lvl);
    const pick = [...randShuffle(due), ...rest].slice(0, p.per);
    if (!pick.length) { toast('Нет слов для тренировки'); return; }
    const modes = TRAIN_MODES.map(m => m[0]).filter(m => p.modes.includes(m));
    closeModal();
    const run = i => startGame(modes[i], pick, { title: 'Учить слова', step: [i + 1, modes.length], srs: true, last: i + 1 === modes.length, onDone: () => { if (i + 1 < modes.length) setTimeout(() => run(i + 1), 50); } });
    run(0);
  },
};

/* ---------- game engine (modal) ---------- */
let G = null;
function poolFor(words, w, field, n = 3) {
  const others = randShuffle(words.filter(x => norm(x[field]) !== norm(w[field])).map(x => x[field]));
  const extra = randShuffle(Object.entries(DICT).map(([k, v]) => field === 'term' ? k : v).filter(x => norm(x) !== norm(w[field]) && !others.map(norm).includes(norm(x))));
  return [...others, ...extra].slice(0, n);
}
function startGame(mode, words, opts = {}) {
  words = words.filter(w => w.term && w.tr);
  const X = typeof GX !== 'undefined' ? GX[mode] : null;
  if (words.length < (X?.min || (mode === 'match' || mode === 'search' ? 2 : 1))) { toast('Нужно больше слов для игры'); return; }
  const rounds = X?.rounds ? X.rounds(words) : randShuffle(words).slice(0, mode === 'match' ? 6 : X?.max || 20).map(w => {
    const r = { w, ok: null, answer: '' };
    if (mode === 'quiz') r.opts = randShuffle([w.term, ...poolFor(words, w, 'term')]);
    if (mode === 'choose') r.opts = randShuffle([w.tr, ...poolFor(words, w, 'tr')]);
    if (mode === 'tf') { r.truth = Math.random() < .55; r.shown = r.truth ? w.tr : (poolFor(words, w, 'tr', 1)[0] || w.tr + '?'); }
    if (mode === 'anagram') { r.letters = randShuffle(w.term.split('')); if (r.letters.join('') === w.term && w.term.length > 1) r.letters.reverse(); r.built = []; }
    X?.round?.(r, words);
    return r;
  });
  if (!rounds.length) { toast('Для этой игры не нашлось подходящих слов — добавьте ещё слов в словарь'); return; }
  G = { mode, opts, rounds, i: 0, phase: 'q', flip: false, sel: null, matched: [], miss: 0, tiles: null };
  if (mode === 'match') G.tiles = randShuffle(rounds.flatMap((r, i) => [{ i, t: r.w.term, side: 'a' }, { i, t: r.w.tr, side: 'b' }]));
  X?.init?.(G);
  if (!G.rounds.length) { G = null; toast('Для этой игры не нашлось подходящих слов'); return; }
  openModal('<div id="game" aria-live="polite"></div>', 'lg', () => { G = null; try { speechSynthesis.cancel(); } catch (e) { } });
  drawGame();
}
function gTitle() { const g = GAMES.find(x => x.id === G.mode); return G.opts.step ? `${G.opts.title} · шаг ${G.opts.step[0]} из ${G.opts.step[1]}` : (G.opts.title || g?.title || 'Игра'); }
function drawGame() {
  if (!G) return; const box = $('#game'); if (!box) return;
  if (G.phase === 'end') { box.innerHTML = gameResult(); return; }
  const R = G.rounds, r = R[G.i], done = G.mode === 'match' ? G.matched.length : R.filter(x => x.ok != null).length;
  const modeName = GAMES.find(x => x.id === G.mode)?.title || '';
  const head = `<div class="play-top"><div class="grow"><div class="b">${esc(gTitle())}</div><div class="xs muted">${esc(modeName)}</div></div><span class="small b muted">${done} / ${R.length}</span></div><div class="bar mb" role="progressbar" aria-valuenow="${done}" aria-valuemax="${R.length}"><i style="width:${done / R.length * 100}%"></i></div>`;
  let body = '';
  const X = typeof GX !== 'undefined' ? GX[G.mode] : null;
  if (X?.board) body = X.board();
  else if (G.mode === 'match') body = `<p class="muted mb">Найдите пары: слово и его перевод.</p><div class="mem-grid">${G.tiles.map((t, ti) => `<button class="mem ${G.matched.includes(t.i) ? 'gone' : ''} ${G.sel === ti ? 'sel' : ''} ${G.bad?.includes(ti) ? 'bad' : ''}" data-act="g-mem" data-t="${ti}">${esc(t.t)}</button>`).join('')}</div><p class="small muted mt">Ошибок: ${G.miss}</p>`;
  else if (G.mode === 'flip') body = `<div class="flip ${G.flip ? 'on' : ''}" data-act="g-flip" role="button" tabindex="0" aria-label="Перевернуть карточку"><div class="inner"><div class="face"><div class="col" style="align-items:center">${wordTile(r.w.term, r.w.pic, 'lg')}<div class="big-word mt-s">${esc(r.w.term)}</div><div class="small muted">Нажмите, чтобы перевернуть</div></div></div><div class="face back"><div class="col" style="align-items:center"><div class="big-word">${esc(r.w.tr)}</div><button class="btn icon soft mt" data-act="say" data-t="${esc(r.w.term)}" aria-label="Прослушать">${I('vol')}</button></div></div></div></div><div class="row mt" style="justify-content:center"><button class="btn" data-act="g-know" data-v="0">Ещё учу</button><button class="btn primary" data-act="g-know" data-v="1">${I('check', 's16')} Знаю</button></div>`;
  else {
    const q = X?.q ? X.q(r) : G.mode === 'quiz' ? ['Переведите слово', r.w.tr] : G.mode === 'choose' ? ['Выберите перевод', r.w.term] : G.mode === 'tf' ? ['Верно ли переведено слово?', `${r.w.term} — ${r.shown}`] : G.mode === 'say' ? ['Произнесите по-английски', r.w.tr] : ['Напишите по-английски', r.w.tr];
    let ans = '';
    if (G.phase === 'q') {
      if (X?.ans) ans = X.ans(r);
      else if (G.mode === 'quiz' || G.mode === 'choose') ans = `<div class="ans-grid">${r.opts.map((o, i) => `<button class="ans" data-act="g-ans" data-v="${esc(o)}"><span class="k">${i + 1}</span>${esc(o)}</button>`).join('')}</div><button class="btn ghost sm mt" data-act="g-skip">Пока не знаю</button>`;
      else if (G.mode === 'tf') ans = `<div class="ans-grid"><button class="ans" data-act="g-tf" data-v="1"><span class="k">1</span>${I('check', 's16')} Верю</button><button class="ans" data-act="g-tf" data-v="0"><span class="k">2</span>${I('x', 's16')} Не верю</button></div>`;
      else if (G.mode === 'anagram') ans = `<div class="slot-line">${r.w.term.split('').map((_, k) => `<span class="slot">${r.built[k] != null ? esc(r.letters[r.built[k]]) : ''}</span>`).join('')}</div><div class="letters">${r.letters.map((l, li) => `<button class="letter ${r.built.includes(li) ? 'used' : ''}" data-act="g-letter" data-l="${li}" ${r.built.includes(li) ? 'disabled' : ''}>${l === ' ' ? '␣' : esc(l)}</button>`).join('')}</div><div class="row mt" style="justify-content:center"><button class="btn sm" data-act="g-undo">${I('undo', 's16')} Стереть</button><button class="btn ghost sm" data-act="g-skip">Пропустить</button></div>`;
      else if (G.mode === 'spell') ans = `<form class="row" id="g-form"><input class="input grow" id="g-in" placeholder="Введите слово" autocomplete="off" spellcheck="false" aria-label="Ваш ответ"><button class="btn primary">Проверить</button></form><button class="btn ghost sm mt" data-act="g-skip">Пропустить</button>`;
      else ans = `<div class="rec"><button class="btn icon primary" data-act="g-listen" aria-label="Сказать вслух">${I('mic')}</button><div class="grow small"><div class="b">Нажмите и скажите вслух</div><div class="muted" id="g-heard">Здесь появится то, что вы скажете</div></div></div><form class="row mt-s" id="g-form"><input class="input grow" id="g-in" placeholder="…или введите текстом" autocomplete="off" aria-label="Ответ текстом"><button class="btn">Проверить</button></form><button class="btn ghost sm mt" data-act="g-skip">Пропустить</button>`;
    }
    body = `<div class="qcard"><div class="qhead"><div class="grow"><div class="small b muted">${q[0]}</div><div class="big-word mt-s">${esc(q[1])}</div></div>${X?.noTile && G.phase === 'q' ? '' : wordTile(r.w.term, r.w.pic, 'lg')}</div>${G.phase === 'q' ? `<div class="qbody">${ans}</div>` : `<div class="feedback ${r.ok ? 'ok' : 'bad'}"><div class="grow"><div class="b row gap-s" style="color:${r.ok ? 'var(--ok)' : 'var(--bad)'}">${I(r.ok ? 'circleCheck' : 'alert', 's16')} ${r.ok ? 'Верно' : 'Правильный ответ'}</div><div class="row gap-s mt-s"><span class="big-word" style="font-size:24px">${esc(r.w.term)}</span><button class="btn icon sm ghost" data-act="say" data-t="${esc(r.w.term)}" aria-label="Прослушать">${I('vol')}</button></div><div class="muted">${esc(r.w.tr)}</div>${!r.ok && r.answer ? `<div class="small mt-s">Ваш ответ: <s>${esc(r.answer)}</s></div>` : ''}</div><button class="btn primary" data-act="g-next" autofocus>Продолжить ${I('fwd', 's16')}</button></div>`}</div>`;
  }
  box.innerHTML = head + body;
  if (G.phase === 'q') X?.after?.(box, r);
  const f = $('#g-form'); if (f) f.onsubmit = e => { e.preventDefault(); gAnswer($('#g-in').value, norm($('#g-in').value) === norm(r.w.term)); };
  setTimeout(() => (box.querySelector('#g-in') || box.querySelector('[autofocus]'))?.focus(), 30);
}
function gAnswer(answer, good) { const r = G.rounds[G.i]; r.ok = good; r.answer = answer; G.phase = 'a'; if (good) speak(r.w.term); drawGame(); }
function gNext() { G.phase = 'q'; G.flip = false; if (G.i + 1 >= G.rounds.length) { G.phase = 'end'; gFinish(); } else G.i++; drawGame(); }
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
  <div class="grid g3 mt"><div class="stat" style="display:block"><div class="v">${good}/${R.length}</div><div class="s">верных ответов</div></div><div class="stat" style="display:block"><div class="v">${G.points || 0}</div><div class="s">очков</div></div><div class="stat" style="display:block"><div class="v">${pct}%</div><div class="s">точность</div></div></div>
  <p class="small muted mt row gap-s" style="justify-content:center">${I('circleCheck', 's16')} Ответы сохранены, прогресс словаря обновлён</p>
  <details class="mt" ${good < R.length ? 'open' : ''} style="text-align:left"><summary class="b" style="cursor:pointer">Разбор ответов · ${R.length}</summary><div class="review-list mt-s">${R.map(r => `<div class="r"><span style="color:${r.ok ? 'var(--ok)' : 'var(--bad)'}">${I(r.ok ? 'check' : 'x')}</span><div><b>${esc(r.w.term)}</b> — ${esc(r.w.tr)}${!r.ok ? `<div class="small" style="color:var(--bad)">Ваш ответ: ${esc(r.answer || 'пропущено')}</div>` : ''}</div></div>`).join('')}</div></details>
  <div class="row mt-l" style="justify-content:center"><button class="btn" data-act="g-again">${I('refresh', 's16')} Ещё раз</button><button class="btn primary" data-act="g-close">${mid ? `Следующий шаг ${I('fwd', 's16')}` : 'Готово'}</button></div></div>`;
}
let recog = null;
const GAMEACT = {
  'g-ans': el => { const r = G.rounds[G.i]; const v = el.dataset.v; gAnswer(v, norm(v) === norm(G.mode === 'quiz' ? r.w.term : r.w.tr)); },
  'g-tf': el => { const r = G.rounds[G.i]; gAnswer(el.dataset.v === '1' ? 'Верю' : 'Не верю', (el.dataset.v === '1') === r.truth); },
  'g-skip': () => gAnswer('', false),
  'g-next': () => gNext(),
  'g-flip': () => { G.flip = !G.flip; drawGame(); },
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
    recog.onresult = e => { const t = e.results[0][0].transcript; const r = G.rounds[G.i]; $('#g-heard').textContent = t; setTimeout(() => gAnswer(t, norm(t) === norm(r.w.term)), 400); };
    recog.onerror = () => { const h = $('#g-heard'); if (h) h.textContent = 'Не расслышали — попробуйте ещё раз или введите текстом'; };
    recog.start();
  },
  'g-again': () => { const o = G.opts, m = G.mode, w = G.rounds.map(r => r.w); closeModal(); startGame(m, w, o); },
  'g-close': () => { const o = G.opts; const good = G.rounds.filter(r => r.ok).length, total = G.rounds.length; closeModal(); o.onDone && o.onDone(good, total); if (!o.step || o.last) render(); },
};
document.addEventListener('keydown', e => {
  if (!G) return;
  if (e.key === 'Enter' && G.phase === 'a' && !e.target.closest('input,textarea')) { e.preventDefault(); gNext(); return; }
  if (G.phase === 'q' && /^[1-4]$/.test(e.key) && !e.target.closest('input,textarea')) $$('#game .ans')[+e.key - 1]?.click();
  if ((e.key === ' ' || e.key === 'Enter') && e.target.matches('.flip')) { e.preventDefault(); e.target.click(); }
});

/* ---------- Игры page ---------- */
const GUI = { tab: 'games', cat: 'Все игры', q: '', lastGame: null };
function gameSets(u = me()) {
  const W = myWords(u); const sets = [{ id: 'all', title: 'Весь словарь', desc: 'Все слова из вашего словаря.', words: W }];
  if (dueWords(u).length) sets.push({ id: 'due', title: 'На повторении сегодня', desc: 'Слова, у которых подошёл срок.', words: dueWords(u) });
  const byL = {}; W.forEach(w => { if (w.lesson) (byL[w.lesson] ||= []).push(w); });
  Object.entries(byL).forEach(([lid, ws]) => sets.push({ id: 'l:' + lid, title: S.lessons[lid]?.title || 'Урок', desc: 'Слова, добавленные из урока.', words: ws }));
  return sets;
}
function viewGames() {
  const u = me(), favs = S.favGames[u.id] || [], st = S.gameStats[u.id] || { points: 0, games: 0, correct: 0, answers: 0, history: [] }, W = myWords(u);
  const wod = W[hashStr(today()) % Math.max(1, W.length)];
  const tabs = `<div class="tabs" role="tablist">${[['games', 'game', 'Игры'], ['sets', 'layers', 'Мои наборы'], ['fav', 'heart', 'Избранное'], ['progress', 'trophy', 'Прогресс']].map(([k, ic, l]) => `<button class="tab ${GUI.tab === k ? 'on' : ''}" data-act="g-tab" data-t="${k}" role="tab">${I(ic, 's16')} ${l}</button>`).join('')}</div>`;
  const card = g => `<div class="game-card ${g.play ? '' : 'soon'}" role="button" tabindex="0" data-act="g-open" data-id="${g.id}" aria-label="${esc(g.title)}"><button class="fav ${favs.includes(g.id) ? 'on' : ''}" data-act="g-fav" data-id="${g.id}" aria-label="${favs.includes(g.id) ? 'Убрать из избранного' : 'В избранное'}" aria-pressed="${favs.includes(g.id)}">${I('heart')}</button><div class="art">${gameArt(g.id)}</div><div class="body"><div class="b">${esc(g.title)}</div><span class="small muted">${esc(g.desc)}</span><div class="foot-meta mt-s"><span>${esc(g.cat)}</span><span class="row gap-s">${g.play ? I('clock', 's16') + ' ' + g.dur : '<span class="badge">скоро</span>'}</span></div></div></div>`;
  let body = '';
  if (GUI.tab === 'games') {
    const list = GAMES.filter(g => (GUI.cat === 'Все игры' || g.cat === GUI.cat) && (!GUI.q || norm(g.title).includes(norm(GUI.q))));
    body = `<div class="hero"><div><div class="eyebrow">Игровая студия</div><h1 class="mt-s">Играй. Запоминай.<br><span>Говори увереннее.</span></h1><p class="mt">Слова из вашего словаря в 8 игровых режимах. Пять минут в день — и слова останутся с вами.</p><button class="btn primary mt-l" data-act="g-open" data-id="quiz">${I('play', 's16')} Начать практику</button></div>${wod ? `<div class="wod"><div class="xs b" style="color:#5b6b68;letter-spacing:.06em;text-transform:uppercase">Слово дня</div><div class="mt" style="display:flex;justify-content:center">${wordTile(wod.term, wod.pic, 'lg')}</div><div class="big-word mt" style="font-size:24px">${esc(wod.term)}</div><div style="color:#5b6b68">${esc(wod.tr)}</div></div>` : ''}</div>
      <div class="grid g4 mt"><div class="stat"><div class="ibox">${I('game')}</div><div><div class="k">Игр</div><div class="v">${GAMES.filter(g => g.play).length}</div></div></div><div class="stat"><div class="ibox indigo">${I('translate')}</div><div><div class="k">Слов</div><div class="v">${W.length}</div></div></div><div class="stat"><div class="ibox accent">${I('trophy')}</div><div><div class="k">Очков</div><div class="v">${st.points}</div></div></div><div class="stat"><div class="ibox ok">${I('target')}</div><div><div class="k">Точность</div><div class="v">${st.answers ? Math.round(st.correct / st.answers * 100) : 0}%</div></div></div></div>
      <div class="row mt-l mb"><h2 class="grow">Во что сыграем?</h2><div class="search" style="width:260px;max-width:100%">${I('search')}<input class="input" id="g-q" placeholder="Найти игру" value="${esc(GUI.q)}" aria-label="Найти игру"></div></div>
      <div class="row wrap gap-s mb">${GAME_CATS.map(c => `<button class="chip ${GUI.cat === c ? 'on' : ''}" data-act="g-cat" data-c="${c}">${c}</button>`).join('')}</div>
      <div class="grid g4">${list.map(card).join('') || '<p class="muted">Ничего не нашлось</p>'}</div>`;
  } else if (GUI.tab === 'sets') {
    body = `<div class="grid g3">${gameSets().map(s => `<div class="panel col"><div class="row"><div class="ibox">${I('layers')}</div><span class="grow"></span><span class="badge">${s.words.length} ${plural(s.words.length, 'слово', 'слова', 'слов')}</span></div><div class="b">${esc(s.title)}</div><p class="small muted">${esc(s.desc)}</p><div class="row wrap gap-s">${s.words.slice(0, 4).map(w => `<span class="badge">${esc(w.term)}</span>`).join('')}${s.words.length > 4 ? `<span class="badge">+${s.words.length - 4}</span>` : ''}</div><button class="btn sm primary mt-s" data-act="g-set" data-set="${s.id}" ${s.words.length ? '' : 'disabled'}>${I('play', 's16')} Играть</button></div>`).join('')}</div>`;
  } else if (GUI.tab === 'fav') {
    const list = GAMES.filter(g => favs.includes(g.id));
    body = list.length ? `<div class="grid g4">${list.map(card).join('')}</div>` : emptyBox('heart', 'Здесь будут любимые игры', 'Нажмите сердечко на карточке игры, чтобы она появилась здесь.');
  } else {
    body = `<div class="grid g4"><div class="stat"><div class="ibox accent">${I('trophy')}</div><div><div class="v">${st.points}</div><div class="s">очков</div></div></div><div class="stat"><div class="ibox">${I('game')}</div><div><div class="v">${st.games}</div><div class="s">игр завершено</div></div></div><div class="stat"><div class="ibox ok">${I('check')}</div><div><div class="v">${st.correct}</div><div class="s">верных ответов</div></div></div><div class="stat"><div class="ibox rose">${I('flame')}</div><div><div class="v">${streak(u.id)}</div><div class="s">дней подряд</div></div></div></div>
      <h2 class="mt-l mb">История практики</h2>${st.history.length ? st.history.map(h => { const g = GAMES.find(x => x.id === h.game); return `<div class="list-row"><div class="gart" style="width:56px;height:40px;border-radius:8px;overflow:hidden;flex:none">${gameArt(h.game)}</div><div class="grow"><div class="b">${esc(g?.title || h.game)}</div><div class="meta">${fmtDT(h.at)}</div></div><span class="badge ${h.good / h.total >= .7 ? 'ok' : 'warn'}">${h.good} из ${h.total}</span></div>`; }).join('') : emptyBox('trophy', 'Пока пусто', 'Сыграйте первую игру — результат появится здесь.')}`;
  }
  return `${pageHead('Игры', 'Практика слов из вашего словаря', `<span class="badge accent" style="height:32px;padding:0 12px">${I('flame')} ${streak(u.id)} ${plural(streak(u.id), 'день', 'дня', 'дней')} подряд</span>`)}${tabs}${body}`;
}
function gamesAfter() { const q = $('#g-q'); if (q) q.oninput = () => { GUI.q = q.value; const p = q.selectionStart; render(); const q2 = $('#g-q'); q2.focus(); q2.setSelectionRange(p, p); }; }
function openGameLaunch(gid, setId = 'all') {
  const g = GAMES.find(x => x.id === gid); GUI.lastGame = gid;
  if (!g.play) { openModal(`<div class="game-card" style="cursor:default;margin:-4px 0 16px"><div class="art">${gameArt(g.id)}</div></div><h2>${esc(g.title)}</h2><p class="muted">${esc(g.desc)}</p><p class="mt">Эта игра появится в следующей версии.</p><div class="modal-actions"><button class="btn primary" data-act="modal-close">Понятно</button></div>`); return; }
  const sets = gameSets();
  openModal(`<div class="game-card" style="cursor:default;margin:-4px 0 16px"><div class="art">${gameArt(g.id)}</div></div><h2>${esc(g.title)}</h2><p class="muted">${esc(g.desc)}</p>
    <div class="field mt"><label class="label" for="gl-set">Набор слов</label><select class="input" id="gl-set">${sets.map(s => `<option value="${s.id}" ${s.id === setId ? 'selected' : ''}>${esc(s.title)} · ${s.words.length}</option>`).join('')}</select></div>
    <div class="field"><label class="label" for="gl-mode">Режим</label><select class="input" id="gl-mode">${GAMES.filter(x => x.play).map(x => `<option value="${x.id}" ${x.id === gid ? 'selected' : ''}>${esc(x.title)}</option>`).join('')}</select></div>
    <p class="small muted row gap-s">${I('clock', 's16')} ${g.dur} · очки и прогресс словаря сохраняются</p>
    <div class="modal-actions"><button class="btn" data-act="modal-close">Отмена</button><button class="btn primary" id="gl-go">${I('play', 's16')} Начать игру</button></div>`);
  $('#gl-go').onclick = () => { const s = sets.find(x => x.id === $('#gl-set').value); const m = $('#gl-mode').value; if (!s.words.length || (m === 'match' && s.words.length < 2)) { toast('В наборе мало слов. Добавьте их в «Мои слова»'); return; } closeModal(); startGame(m, s.words, {}); };
}
