'use strict';
/* =========================================================
   Eight more word games for the game engine in words.js:
   wheel, sentence, balloon, sort, plane, tower, hangman, search
   ========================================================= */
const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const lettersOnly = s => norm(s).replace(/[^a-z]/g, '');

/* ---------- topics for «Сортировка» ---------- */
const TOPIC_WORDS = {
  'Еда и напитки': 'apple banana orange bread milk coffee tea fish chicken egg cheese rice soup juice pizza breakfast lunch dinner food water meat sugar salt cake butter potato tomato carrot salad sandwich',
  'Животные': 'cat dog bird horse pig rabbit cow sheep mouse lion tiger bear fox wolf duck monkey elephant frog snake',
  'Природа и погода': 'sun tree river sea mountain flower rain snow weather summer winter spring autumn sky wind cloud forest lake grass storm',
  'Люди и семья': 'friend family mother father teacher student doctor cook brother sister son daughter baby man woman child boy girl wife husband',
  'Дом и вещи': 'house book phone computer bed door window kitchen table chair room lamp key bag pen pencil cup plate clock',
  'Транспорт и город': 'car train plane bus shop city country school bike taxi street road station airport park hospital bank',
  'Действия': 'read write speak listen run swim sleep eat drink love learn travel work go come play sing dance cook walk talk watch see buy sell open close',
  'Описание': 'happy sad big small red green blue beautiful hungry tired cold hot new old good bad fast slow young tall short long easy difficult',
};
const TOPIC_OF = {};
for (const [topic, list] of Object.entries(TOPIC_WORDS)) for (const w of list.split(' ')) TOPIC_OF[w] = topic;
function topicOf(term) {
  const t = norm(term);
  if (TOPIC_OF[t]) return TOPIC_OF[t];
  const first = t.split(/\s+/)[0];
  if (/\s/.test(t) && (TOPIC_OF[first] === 'Действия' || /^(go|get|have|take|make|do|give|move|be|look|put|come)$/.test(first))) return 'Действия';
  if (/(ful|ous|ive|less|able|ible|al|ic)$/.test(t) && !/\s/.test(t)) return 'Описание';
  return null;
}

/* ---------- sentences for «Собери предложение» ---------- */
const BASE_SENTENCES = [
  ['I drink coffee every morning.', 'Я пью кофе каждое утро.'], ['She reads a book in the evening.', 'Она читает книгу вечером.'],
  ['We go to school by bus.', 'Мы ездим в школу на автобусе.'], ['My father works in the city.', 'Мой папа работает в городе.'],
  ['The cat is sleeping on the bed.', 'Кот спит на кровати.'], ['They like to swim in the sea.', 'Они любят плавать в море.'],
  ['I have breakfast at seven.', 'Я завтракаю в семь.'], ['Do you speak English?', 'Ты говоришь по-английски?'],
  ['It is cold in winter.', 'Зимой холодно.'], ['My friend has a big dog.', 'У моего друга большая собака.'],
  ['He takes a shower every day.', 'Он принимает душ каждый день.'], ['Nice to meet you!', 'Приятно познакомиться!'],
  ['I am tired and hungry.', 'Я устал и голоден.'], ['We eat pizza for dinner.', 'Мы едим пиццу на ужин.'],
  ['The weather is beautiful today.', 'Сегодня прекрасная погода.'], ['She listens to music in the car.', 'Она слушает музыку в машине.'],
  ['I want to travel to another country.', 'Я хочу поехать в другую страну.'], ['My mother is a doctor.', 'Моя мама — врач.'],
  ['Where is the train station?', 'Где вокзал?'], ['I go to bed at eleven.', 'Я ложусь спать в одиннадцать.'],
];
function lessonSentences() {
  const out = [];
  for (const lesson of Object.values(S.lessons || {})) for (const sec of lesson.sections || []) for (const ex of sec.ex || []) {
    if (ex.type === 'order_sentence') for (const s of ex.data.items || []) if (typeof s === 'string') out.push([s, '']);
  }
  return out.filter(([s]) => { const n = s.trim().split(/\s+/).length; return n >= 3 && n <= 10; });
}

/* ---------- word search grid ---------- */
function buildSearch(words) {
  const N = Math.min(12, Math.max(8, ...words.map(w => w.length + 1)));
  const grid = Array.from({ length: N }, () => Array(N).fill(''));
  const placed = [];
  for (const word of words) {
    let ok = false;
    for (let attempt = 0; attempt < 200 && !ok; attempt++) {
      const down = Math.random() < .5, len = word.length;
      const r0 = Math.floor(Math.random() * (down ? N - len + 1 : N)), c0 = Math.floor(Math.random() * (down ? N : N - len + 1));
      if (r0 < 0 || c0 < 0) break;
      const cells = [...word].map((ch, i) => [r0 + (down ? i : 0), c0 + (down ? 0 : i), ch]);
      if (cells.every(([r, c, ch]) => !grid[r][c] || grid[r][c] === ch)) { cells.forEach(([r, c, ch]) => grid[r][c] = ch); placed.push({ word, cells: cells.map(([r, c]) => r * N + c) }); ok = true; }
    }
  }
  const abc = 'abcdefghijklmnopqrstuvwxyz';
  return { N, grid: grid.flat().map(ch => ch || abc[Math.floor(Math.random() * 26)]), placed };
}

const WHEEL_COLORS = ['#14b8a6', '#fde68a', '#c7d2fe', '#fecdd3', '#99f6e4', '#f59e0b', '#a5b4fc', '#5eead4', '#fbcfe8', '#bbf7d0'];
const wheelPaint = n => `conic-gradient(${Array.from({ length: n }, (_, i) => `${WHEEL_COLORS[i % WHEEL_COLORS.length]} ${(i * 100 / n).toFixed(2)}% ${((i + 1) * 100 / n).toFixed(2)}%`).join(',')})`;
const GX = {
  /* Колесо слов: spin, get a translation, type the English word */
  wheel: {
    max: 10, noTile: true,
    q: r => r.spun ? ['Напишите по-английски', r.w.tr] : ['Крутите колесо', 'Какое слово выпадет?'],
    ans: r => r.spun
      ? `<form class="row" id="g-form"><input class="input grow" id="g-in" placeholder="Введите слово" autocomplete="off" spellcheck="false" aria-label="Ваш ответ"><button class="btn primary">Проверить</button></form><button class="btn ghost sm mt" data-act="g-skip">Не знаю</button>`
      : `<div class="wheel-wrap"><div class="wheel-pointer" aria-hidden="true"></div><div class="wheel" id="g-wheel" style="--n:${G.rounds.length};background:${wheelPaint(G.rounds.length)}">${G.rounds.map((x, i) => `<span style="--i:${i}">${esc(x.w.tr.length > 12 ? x.w.tr.slice(0, 11) + '…' : x.w.tr)}</span>`).join('')}</div></div><div class="row mt" style="justify-content:center"><button class="btn primary" data-act="g-spin">${I('refresh', 's16')} Крутить</button></div>`,
  },
  /* Собери предложение */
  sentence: {
    min: 1, max: 8, noTile: true,
    rounds: words => {
      const pool = [...lessonSentences(), ...BASE_SENTENCES];
      const terms = words.map(w => norm(w.term));
      const withWord = pool.filter(([s]) => terms.some(t => norm(s).includes(t)));
      const pick = randShuffle([...new Map([...randShuffle(withWord), ...randShuffle(pool)].map(p => [p[0], p])).values()]).slice(0, 8);
      return pick.map(([s, tr]) => {
        const parts = s.trim().split(/\s+/);
        let order = randShuffle(parts.map((_, i) => i)); if (order.every((v, i) => v === i) && parts.length > 1) order.reverse();
        return { w: { term: s.trim(), tr: tr || 'Соберите фразу из слов' }, ok: null, answer: '', parts, order, built: [] };
      });
    },
    q: r => ['Соберите предложение', r.w.tr],
    ans: r => `<div class="build mb">${r.built.map((pi, pos) => `<button class="chip-w" data-act="g-s-rm" data-p="${pos}">${esc(r.parts[pi])}</button>`).join('') || '<span class="faint small">Нажимайте слова по порядку</span>'}</div>
      <div class="row wrap gap-s">${r.order.map(pi => `<button class="chip-w ${r.built.includes(pi) ? 'used' : ''}" data-act="g-s-add" data-w="${pi}" ${r.built.includes(pi) ? 'disabled' : ''}>${esc(r.parts[pi])}</button>`).join('')}</div>
      <div class="row mt"><button class="btn primary" data-act="g-s-check" ${r.built.length === r.parts.length ? '' : 'disabled'}>Проверить</button><button class="btn ghost sm" data-act="g-skip">Пропустить</button></div>`,
  },
  /* Лопни шар */
  balloon: {
    max: 10, noTile: true,
    round: (r, words) => { r.opts = randShuffle([r.w.term, ...poolFor(words, r.w, 'term')]); },
    q: r => ['Лопните шар с переводом', r.w.tr],
    ans: r => `<div class="sky" id="g-sky">${r.opts.map((o, i) => `<button class="balloon b${i}" data-act="g-pop" data-v="${esc(o)}" style="--x:${8 + i * 23}%;--d:${(5.5 + (i % 2) * 1.2 + i * .35).toFixed(2)}s;--delay:${(i * .25).toFixed(2)}s"><span>${esc(o)}</span></button>`).join('')}</div><p class="small muted mt-s">Шарики улетают — успейте выбрать правильный.</p>`,
    after: () => {
      const sky = $('#g-sky'); if (!sky) return;
      let gone = 0; const total = sky.querySelectorAll('.balloon').length;
      sky.querySelectorAll('.balloon').forEach(b => b.addEventListener('animationend', () => { b.classList.add('flown'); if (++gone === total && G?.phase === 'q') gAnswer('', false); }));
    },
  },
  /* Сортировка */
  sort: {
    max: 10,
    rounds: words => {
      const known = words.filter(w => topicOf(w.term));
      const extra = Object.keys(TOPIC_OF).filter(t => DICT[t] && !known.some(w => norm(w.term) === t)).map(t => ({ term: t, tr: DICT[t] }));
      const list = [...randShuffle(known), ...randShuffle(extra)].slice(0, 10);
      const topics = Object.keys(TOPIC_WORDS);
      return list.map(w => {
        const topic = topicOf(w.term);
        return { w, ok: null, answer: '', topic, baskets: randShuffle([topic, ...randShuffle(topics.filter(t => t !== topic)).slice(0, 2)]) };
      });
    },
    q: r => ['В какую группу это слово?', r.w.term],
    ans: r => `<div class="baskets">${r.baskets.map(t => `<button class="basket" data-act="g-basket" data-v="${esc(t)}">${I('layers', 's16')}<span>${esc(t)}</span></button>`).join('')}</div><p class="small muted mt-s">Перевод: ${esc(r.w.tr)}</p>`,
  },
  /* Самолёт */
  plane: {
    max: 10, noTile: true,
    round: (r, words) => { r.opts = randShuffle([r.w.term, ...poolFor(words, r.w, 'term', 2)]); r.lane = 1; },
    q: r => ['Ведите самолёт в облако с переводом', r.w.tr],
    ans: r => `<div class="flight" id="g-flight" tabindex="0" aria-label="Стрелки вверх и вниз — смена облака">${r.opts.map((o, i) => `<button class="lane" data-act="g-lane" data-l="${i}" style="--l:${i}"><span class="cloud">${esc(o)}</span></button>`).join('')}<div class="plane" id="g-plane" style="--l:${r.lane}" aria-hidden="true">${I('send', 's24')}</div></div><p class="small muted mt-s">Нажмите на облако или используйте стрелки ↑ ↓. Самолёт влетит в облако сам.</p>`,
    after: (box, r) => {
      const flight = $('#g-flight'); if (!flight) return;
      flight.focus({ preventScroll: true });
      flight.querySelectorAll('.cloud').forEach(c => c.style.setProperty('--cw', c.offsetWidth + 'px'));
      const cloud = flight.querySelector('.cloud');
      const land = () => { if (G?.phase === 'q' && G.rounds[G.i] === r) { const v = r.opts[r.lane]; gAnswer(v, norm(v) === norm(r.w.term)); } };
      if (reduceMotion()) { r.timer = setTimeout(land, 7000); return; }
      cloud?.addEventListener('animationend', land, { once: true });
    },
  },
  /* Башня слов */
  tower: {
    max: 12,
    round: (r, words) => { r.opts = randShuffle([r.w.tr, ...poolFor(words, r.w, 'tr', 2)]); },
    q: r => ['Выберите перевод — и башня вырастет', r.w.term],
    ans: r => {
      const floors = G.rounds.filter(x => x.ok).length;
      return `<div class="tower-row"><div class="tower" aria-label="Этажей: ${floors}">${G.rounds.filter(x => x.ok).map((x, i) => `<span class="floor" style="--i:${i}">${esc(x.w.term)}</span>`).join('')}<span class="ground"></span></div><div class="grow"><div class="ans-grid" style="grid-template-columns:1fr">${r.opts.map((o, i) => `<button class="ans" data-act="g-ans-tr" data-v="${esc(o)}"><span class="k">${i + 1}</span>${esc(o)}</button>`).join('')}</div><div class="small muted mt-s">Этажей: <b>${floors}</b></div></div></div>`;
    },
  },
  /* Угадай слово */
  hangman: {
    max: 8, noTile: true,
    rounds: words => randShuffle(words.filter(w => lettersOnly(w.term).length >= 2)).slice(0, 8).map(w => ({ w, ok: null, answer: '', tried: [], left: 6 })),
    q: r => ['Угадайте слово по буквам', r.w.tr],
    ans: r => {
      const shown = [...r.w.term].map(ch => /[a-z]/i.test(ch) ? (r.tried.includes(ch.toLowerCase()) ? ch : '_') : ch);
      return `<div class="hang-word" aria-label="Слово: ${esc(shown.join(' '))}">${shown.map(ch => `<span class="${ch === '_' ? 'blank' : ch === ' ' ? 'space' : ''}">${ch === '_' ? '' : esc(ch)}</span>`).join('')}</div>
        <div class="hang-lives" aria-label="Осталось попыток: ${r.left}">${Array.from({ length: 6 }, (_, i) => `<span class="${i < r.left ? 'on' : ''}">${I('heart', 's16')}</span>`).join('')}</div>
        <div class="keys">${'abcdefghijklmnopqrstuvwxyz'.split('').map(ch => `<button class="key ${r.tried.includes(ch) ? (norm(r.w.term).includes(ch) ? 'hit' : 'miss') : ''}" data-act="g-key" data-k="${ch}" ${r.tried.includes(ch) ? 'disabled' : ''}>${ch}</button>`).join('')}</div>
        <button class="btn ghost sm mt" data-act="g-skip">Сдаться</button>`;
    },
  },
  /* Поиск слов: one board for all words */
  search: {
    max: 6,
    rounds: words => randShuffle(words.filter(w => { const l = lettersOnly(w.term); return l.length >= 3 && l.length <= 10; })).slice(0, 6).map(w => ({ w, ok: null, answer: '' })),
    init: g => { const b = buildSearch(g.rounds.map(r => lettersOnly(r.w.term))); g.board = b; g.rounds = g.rounds.filter(r => b.placed.some(p => p.word === lettersOnly(r.w.term))); g.found = []; g.pick = null; },
    board: () => {
      const b = G.board, found = new Set(G.found.flatMap(w => b.placed.find(p => p.word === w)?.cells || []));
      return `<p class="muted mb">Найдите английские слова. Нажмите на первую и последнюю букву слова.</p>
        <div class="search-wrap"><div class="ws-grid" style="--n:${b.N}">${b.grid.map((ch, i) => `<button class="ws-cell ${found.has(i) ? 'found' : ''} ${G.pick === i ? 'pick' : ''}" data-act="g-cell" data-i="${i}" aria-label="${ch}">${ch}</button>`).join('')}</div>
        <div class="ws-list">${G.rounds.map(r => { const w = lettersOnly(r.w.term), done = G.found.includes(w); return `<div class="ws-clue ${done ? 'done' : ''}">${done ? I('check', 's16') : I('target', 's16')}<span>${done ? `<b>${esc(r.w.term)}</b> — ` : ''}${esc(r.w.tr)}</span></div>`; }).join('')}
        <button class="btn ghost sm mt" data-act="g-search-end">Закончить</button></div></div>`;
    },
  },
};

/* ---------- actions ---------- */
function gCurrent() { return G && G.rounds[G.i]; }
Object.assign(GAMEACT, {
  'g-spin': el => {
    const wheel = $('#g-wheel'), r = gCurrent(); if (!wheel || !r || r.spinning) return;
    r.spinning = true; el.disabled = true;
    const n = G.rounds.length, seg = 360 / n, turns = reduceMotion() ? 0 : 4;
    const target = turns * 360 + (360 - (G.i * seg + seg / 2));
    wheel.style.transition = reduceMotion() ? 'none' : 'transform 1.6s cubic-bezier(.2,.8,.25,1)';
    wheel.style.transform = `rotate(${target}deg)`;
    setTimeout(() => { if (gCurrent() === r) { r.spun = true; drawGame(); } }, reduceMotion() ? 50 : 1700);
  },
  'g-s-add': el => { const r = gCurrent(); r.built.push(+el.dataset.w); drawGame(); },
  'g-s-rm': el => { const r = gCurrent(); r.built.splice(+el.dataset.p, 1); drawGame(); },
  'g-s-check': () => { const r = gCurrent(); const said = r.built.map(i => r.parts[i]).join(' '); gAnswer(said, norm(said) === norm(r.w.term)); },
  'g-pop': el => { const r = gCurrent(); if (G.phase !== 'q') return; el.classList.add('popped'); const v = el.dataset.v; setTimeout(() => gAnswer(v, norm(v) === norm(r.w.term)), reduceMotion() ? 0 : 220); },
  'g-basket': el => { const r = gCurrent(); gAnswer(el.dataset.v, el.dataset.v === r.topic); },
  'g-lane': el => { const r = gCurrent(); r.lane = +el.dataset.l; const p = $('#g-plane'); if (p) p.style.setProperty('--l', r.lane); },
  'g-ans-tr': el => { const r = gCurrent(); const v = el.dataset.v; const good = norm(v) === norm(r.w.tr); if (!good) $('.tower')?.classList.add('shake'); setTimeout(() => gAnswer(v, good), good || reduceMotion() ? 0 : 350); },
  'g-key': el => {
    const r = gCurrent(), ch = el.dataset.k; if (r.tried.includes(ch)) return;
    r.tried.push(ch);
    if (!norm(r.w.term).includes(ch)) r.left--;
    const solved = [...norm(r.w.term)].every(c => !/[a-z]/.test(c) || r.tried.includes(c));
    if (solved) gAnswer(r.w.term, true); else if (r.left <= 0) gAnswer(r.tried.join(''), false); else drawGame();
  },
  'g-cell': el => {
    const i = +el.dataset.i, b = G.board;
    if (G.pick == null) { G.pick = i; drawGame(); return; }
    const a = G.pick; G.pick = null;
    const hit = b.placed.find(p => !G.found.includes(p.word) && ((p.cells[0] === a && p.cells.at(-1) === i) || (p.cells[0] === i && p.cells.at(-1) === a)));
    if (hit) {
      G.found.push(hit.word);
      const r = G.rounds.find(x => lettersOnly(x.w.term) === hit.word); if (r) { r.ok = true; speak(r.w.term); }
      if (G.found.length === G.rounds.length) { G.phase = 'end'; gFinish(); }
    } else if (a !== i) toast('Это не слово из списка — попробуйте ещё раз');
    drawGame();
  },
  'g-search-end': () => { G.rounds.forEach(r => { if (!r.ok) r.ok = false; }); G.phase = 'end'; gFinish(); drawGame(); },
});
document.addEventListener('keydown', e => {
  if (!G || G.phase !== 'q') return;
  const r = gCurrent();
  if (G.mode === 'plane' && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
    e.preventDefault(); r.lane = Math.max(0, Math.min(r.opts.length - 1, r.lane + (e.key === 'ArrowUp' ? -1 : 1)));
    $('#g-plane')?.style.setProperty('--l', r.lane);
  }
  if (G.mode === 'hangman' && /^[a-z]$/i.test(e.key) && !e.target.closest('input,textarea') && !e.ctrlKey && !e.metaKey) {
    $(`#game [data-act="g-key"][data-k="${e.key.toLowerCase()}"]:not(:disabled)`)?.click();
  }
});

/* All 16 games are playable now. */
for (const g of GAMES) g.play = true;
