'use strict';
/* =========================================================
   Eight more word games for the game engine in words.js:
   wheel, sentence, balloon, sort, plane, tower, hangman, search
   ========================================================= */
const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const lettersOnly = s => norm(s).replace(/[^a-z]/g, '');

/* ---------- topics for «Сортировка» ----------
   A word may stand in two groups (cook, orange): both are right, and the other one is not offered as a wrong basket.
   Nouns come only from these lists. Verbs and adjectives are also known from the word base. Never guess by the ending. */
const TOPIC_WORDS = {
  'Еда и напитки': 'apple banana orange lemon bread milk coffee tea fish chicken egg cheese rice soup juice pizza breakfast lunch dinner food water meat beef sugar salt pepper cake butter cream potato tomato onion carrot bean salad sandwich vegetable fruit chocolate biscuit sauce oil jam beer wine meal dish nut chip',
  'Животные': 'cat dog bird horse pig rabbit cow sheep mouse lion tiger bear fox wolf duck monkey elephant frog snake animal fish chicken insect spider pet',
  'Природа и погода': 'sun tree river sea mountain flower rain snow weather summer winter spring autumn sky wind cloud forest lake grass storm island land plant beach ocean moon star fog hill earth planet nature climate leaf desert',
  'Люди и семья': 'friend family mother father teacher student doctor cook brother sister son daughter baby man woman child boy girl wife husband uncle aunt cousin parent grandfather grandmother grandparent mum dad neighbour people person teenager adult boyfriend girlfriend actor artist singer dancer driver farmer nurse waiter writer scientist policeman tourist visitor guest boss colleague',
  'Дом и вещи': 'house book phone computer bed door window kitchen table chair room lamp key bag pen pencil cup plate clock bathroom bedroom bath armchair desk bottle box glass umbrella dictionary camera television fridge oven furniture carpet mirror towel soap spoon fork knife bowl cupboard wall floor apartment flat',
  'Транспорт и город': 'car train plane bus shop city country school bike bicycle taxi street road station airport park hospital bank boat ship motorcycle truck traffic museum restaurant cafe hotel library supermarket market office cinema theatre university town village bridge church factory building',
  'Действия': 'read write speak listen run swim sleep eat drink love learn travel work go come play sing dance cook walk talk watch see buy sell open close arrive drive give live receive deal',
  'Описание': 'happy sad big small red green blue orange beautiful hungry tired cold hot new old good bad fast slow young tall short long easy difficult',
};
const TOPIC_OF = {};
for (const [topic, list] of Object.entries(TOPIC_WORDS)) for (const w of list.split(' ')) (TOPIC_OF[w] ||= []).push(topic);
function topicsOf(term) {
  const t = norm(term);
  if (TOPIC_OF[t]) return TOPIC_OF[t];
  const pos = baseOf(t)?.pos || '', first = t.split(/\s+/)[0];
  if (/\s/.test(t)) return pos === 'phrasal verb' || TOPIC_OF[first]?.[0] === 'Действия' || /^(go|get|have|take|make|do|give|move|be|look|put|come)$/.test(first) ? ['Действия'] : [];
  return pos === 'verb' ? ['Действия'] : pos === 'adjective' ? ['Описание'] : [];
}
const topicOf = term => topicsOf(term)[0] || null;

/* ---------- sentences for «Собери предложение» ----------
   Never take them from lessons: a student receives «order_sentence» with the words already mixed (cloudExercise),
   so the game would call the mixed order the right answer. Here: English, Kazakh, Russian. */
const BASE_SENTENCES = [
  ['I drink coffee every morning.', 'Мен күнде таңертең кофе ішемін.', 'Я пью кофе каждое утро.'],
  ['She reads a book in the evening.', 'Ол кешке кітап оқиды.', 'Она читает книгу вечером.'],
  ['We go to school by bus.', 'Біз мектепке автобуспен барамыз.', 'Мы ездим в школу на автобусе.'],
  ['My father works in the city.', 'Менің әкем қалада жұмыс істейді.', 'Мой папа работает в городе.'],
  ['The cat is sleeping on the bed.', 'Мысық төсекте ұйықтап жатыр.', 'Кот спит на кровати.'],
  ['They like to swim in the sea.', 'Олар теңізде жүзгенді ұнатады.', 'Они любят плавать в море.'],
  ['I have breakfast at seven.', 'Мен сағат жетіде таңғы ас ішемін.', 'Я завтракаю в семь.'],
  ['Do you speak English?', 'Сіз ағылшынша сөйлейсіз бе?', 'Вы говорите по-английски?'],
  ['It is cold in winter.', 'Қыста суық.', 'Зимой холодно.'],
  ['My friend has a big dog.', 'Досымның үлкен иті бар.', 'У моего друга большая собака.'],
  ['He takes a shower every day.', 'Ол күн сайын душ қабылдайды.', 'Он принимает душ каждый день.'],
  ['I am tired and hungry.', 'Мен шаршадым және қарным ашты.', 'Я устал и голоден.'],
  ['We eat pizza for dinner.', 'Біз кешкі асқа пицца жейміз.', 'Мы едим пиццу на ужин.'],
  ['The weather is beautiful today.', 'Бүгін ауа райы тамаша.', 'Сегодня прекрасная погода.'],
  ['She listens to music in the car.', 'Ол көлікте музыка тыңдайды.', 'Она слушает музыку в машине.'],
  ['I want to travel to another country.', 'Мен басқа елге барғым келеді.', 'Я хочу поехать в другую страну.'],
  ['My mother is a doctor.', 'Менің анам — дәрігер.', 'Моя мама — врач.'],
  ['Where is the train station?', 'Теміржол вокзалы қайда?', 'Где находится вокзал?'],
  ['I go to bed at eleven.', 'Мен он бірде ұйықтауға жатамын.', 'Я ложусь спать в одиннадцать.'],
  ['What time do you get up?', 'Сен сағат нешеде тұрасың?', 'Во сколько ты встаёшь?'],
  ['How old is your brother?', 'Сенің ағаң неше жаста?', 'Сколько лет твоему брату?'],
  ['There are two parks in our town.', 'Біздің қалада екі саябақ бар.', 'В нашем городе два парка.'],
  ['Can I have some water?', 'Маған су беріңізші?', 'Можно мне воды?'],
  ['She is wearing a red dress.', 'Ол қызыл көйлек киіп тұр.', 'На ней красное платье.'],
  ['We are waiting for the bus.', 'Біз автобус күтіп тұрмыз.', 'Мы ждём автобус.'],
  ['He does not like milk.', 'Ол сүтті ұнатпайды.', 'Он не любит молоко.'],
  ['I was at home yesterday.', 'Мен кеше үйде болдым.', 'Я вчера был дома.'],
  ['They bought a new car.', 'Олар жаңа көлік сатып алды.', 'Они купили новую машину.'],
  ['We watched a film last night.', 'Біз кеше кешке фильм көрдік.', 'Вчера вечером мы смотрели фильм.'],
  ['Did you do your homework?', 'Сен үй тапсырмасын орындадың ба?', 'Ты сделал домашнее задание?'],
  ['I will call you tomorrow.', 'Мен саған ертең қоңырау шаламын.', 'Я позвоню тебе завтра.'],
  ['My sister can play the piano.', 'Менің әпкем пианинода ойнай алады.', 'Моя сестра умеет играть на пианино.'],
  ['This book is very interesting.', 'Бұл кітап өте қызықты.', 'Эта книга очень интересная.'],
  ['She is taller than her sister.', 'Оның бойы әпкесінен ұзын.', 'Она выше своей сестры.'],
  ['He drives to work every day.', 'Ол жұмысқа күн сайын көлікпен барады.', 'Он каждый день ездит на работу на машине.'],
  ['We had lunch in a small cafe.', 'Біз шағын кафеде түскі ас іштік.', 'Мы пообедали в маленьком кафе.'],
  ['What are you doing now?', 'Сен қазір не істеп жатырсың?', 'Что ты сейчас делаешь?'],
  ['I have never been to London.', 'Мен Лондонда ешқашан болған емеспін.', 'Я никогда не был в Лондоне.'],
  ['The children are playing in the garden.', 'Балалар бақта ойнап жүр.', 'Дети играют в саду.'],
  ['You should drink more water.', 'Сен көбірек су ішуің керек.', 'Тебе нужно пить больше воды.'],
  ['He is going to buy a phone.', 'Ол телефон сатып алмақшы.', 'Он собирается купить телефон.'],
  ['My room is on the second floor.', 'Менің бөлмем екінші қабатта.', 'Моя комната на втором этаже.'],
  ['We went to the park after school.', 'Біз сабақтан кейін саябаққа бардық.', 'После школы мы пошли в парк.'],
  ['I do not understand this question.', 'Мен бұл сұрақты түсінбеймін.', 'Я не понимаю этот вопрос.'],
  ['Why are you so happy today?', 'Сен бүгін неге сонша қуаныштысың?', 'Почему ты сегодня такой счастливый?'],
  ['It is raining outside.', 'Далада жаңбыр жауып тұр.', 'На улице идёт дождь.'],
  ['She wants to be a teacher.', 'Ол мұғалім болғысы келеді.', 'Она хочет стать учителем.'],
  ['I lost my keys yesterday.', 'Мен кеше кілттерімді жоғалтып алдым.', 'Вчера я потерял ключи.'],
  ['How much does this bag cost?', 'Бұл сөмке қанша тұрады?', 'Сколько стоит эта сумка?'],
  ['They live near the river.', 'Олар өзеннің жанында тұрады.', 'Они живут у реки.'],
  ['My phone is older than yours.', 'Менің телефоным сенікінен ескі.', 'Мой телефон старее твоего.'],
  ['We must finish the work today.', 'Біз жұмысты бүгін бітіруіміз керек.', 'Мы должны закончить работу сегодня.'],
  ['He has lived here since 2020.', 'Ол мұнда 2020 жылдан бері тұрады.', 'Он живёт здесь с 2020 года.'],
  ['This is the best day of my life.', 'Бұл — менің өмірімдегі ең жақсы күн.', 'Это лучший день в моей жизни.'],
  ['Whose wallet is this?', 'Бұл кімнің әмияны?', 'Чей это кошелёк?'],
  ['Could you open the window, please?', 'Терезені ашып жібересіз бе?', 'Не могли бы вы открыть окно?'],
  ['Summer is my favourite season.', 'Жаз — менің сүйікті мезгілім.', 'Лето — моё любимое время года.'],
  ['The shop closes at nine.', 'Дүкен сағат тоғызда жабылады.', 'Магазин закрывается в девять.'],
  ['He was cooking when I came home.', 'Мен үйге келгенде, ол тамақ пісіріп жатты.', 'Когда я пришёл домой, он готовил.'],
  ['If it rains we will stay home.', 'Жаңбыр жауса, біз үйде қаламыз.', 'Если пойдёт дождь, мы останемся дома.'],
];
/* Examples of the word base (tools/vocab/sentences.mjs), shown only to a student who has the word: [en, kz, ru, word]. */
let OWN_SENTENCES = null;
const sentLoad = () => OWN_SENTENCES ? Promise.resolve() : vbFile('sentences').then(d => { OWN_SENTENCES = d; }).catch(() => { });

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
/* Only the first meaning fits on the wheel; the whole translation is shown after the spin. */
const wheelText = s => { const t = s.split(/[,;]/)[0].trim(); return t.length > 15 ? t.slice(0, 14) + '…' : t; };
const GX = {
  /* Колесо слов: spin, get a translation, type the English word */
  wheel: {
    max: 10, noTile: true,
    q: r => r.spun ? ['Напишите по-английски', r.w.tr] : ['Крутите колесо', 'Какое слово выпадет?'],
    ans: r => r.spun
      ? `<form class="row" id="g-form"><input class="input grow" id="g-in" placeholder="Введите слово" autocomplete="off" spellcheck="false" aria-label="Ваш ответ"><button class="btn primary">Проверить</button></form><button class="btn ghost sm mt" data-act="g-skip">Не знаю</button>`
      : `<div class="wheel-wrap"><div class="wheel-pointer" aria-hidden="true"></div><div class="wheel" id="g-wheel" translate="no" style="--n:${G.rounds.length};background:${wheelPaint(G.rounds.length)}">${G.rounds.map((x, i) => `<span style="--i:${i}">${esc(wheelText(x.w.tr))}</span>`).join('')}</div></div><div class="row mt" style="justify-content:center"><button class="btn primary" data-act="g-spin">${I('refresh', 's16')} Крутить</button></div>`,
  },
  /* Собери предложение */
  sentence: {
    min: 1, max: 8, noTile: true,
    rounds: words => {
      const terms = new Set(words.map(w => norm(w.term))), list = [...terms];
      const has = s => { const t = ` ${norm(s).replace(/[^a-z' -]/g, '')} `; return list.some(x => t.includes(` ${x} `)); };
      const own = randShuffle((OWN_SENTENCES || []).filter(r => terms.has(norm(r[3])))).slice(0, 2), mixed = randShuffle(BASE_SENTENCES);
      // Some sentences with the student's words, the rest by chance: otherwise every game would be the same.
      const mine = mixed.filter(r => has(r[0])).slice(0, 3);
      return randShuffle([...own, ...mine, ...mixed.filter(r => !mine.includes(r))].slice(0, 8)).map(([s, kz, ru]) => {
        const parts = s.split(/\s+/);
        let order = randShuffle(parts.map((_, i) => i)); if (order.every((v, i) => v === i) && parts.length > 1) order.reverse();
        return { w: { term: s, tr: LANG === 'ru' ? ru : kz }, ok: null, answer: '', parts, order, built: [] };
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
    ans: r => `<div class="sky" id="g-sky" translate="no">${r.opts.map((o, i) => `<button class="balloon b${i}" data-act="g-pop" data-v="${esc(o)}" style="--x:${3 + i * 24}%;--d:${(5.5 + (i % 2) * 1.2 + i * .35).toFixed(2)}s;--delay:${(i * .25).toFixed(2)}s"><span>${esc(o)}</span></button>`).join('')}</div><p class="small muted mt-s">Шарики улетают — успейте выбрать правильный.</p>`,
    after: () => {
      const sky = $('#g-sky'); if (!sky) return;
      sky.onscroll = () => { sky.scrollTop = 0; }; // focus on a balloon below the edge would scroll the sky
      let gone = 0; const total = sky.querySelectorAll('.balloon').length;
      sky.querySelectorAll('.balloon').forEach(b => b.addEventListener('animationend', () => { b.classList.add('flown'); if (++gone === total && G?.phase === 'q') gAnswer('', false); }));
    },
  },
  /* Сортировка */
  sort: {
    max: 10,
    rounds: words => {
      const known = words.filter(w => topicsOf(w.term).length);
      const extra = Object.keys(TOPIC_OF).filter(t => DICT[t] && !known.some(w => norm(w.term) === t)).map(t => ({ term: t, tr: baseOf(t)?.kz || DICT[t] }));
      const list = [...randShuffle(known), ...randShuffle(extra)].slice(0, 10);
      const topics = Object.keys(TOPIC_WORDS);
      return list.map(w => {
        const right = topicsOf(w.term), topic = right[0];
        return { w, ok: null, answer: '', topic, baskets: randShuffle([topic, ...randShuffle(topics.filter(t => !right.includes(t))).slice(0, 2)]) };
      });
    },
    q: r => ['В какую группу это слово?', r.w.term],
    ans: r => `<div class="baskets">${r.baskets.map(t => `<button class="basket" data-act="g-basket" data-v="${esc(t)}">${I('layers', 's16')}<span>${esc(t)}</span></button>`).join('')}</div><p class="small muted mt-s">Перевод: <span translate="no">${esc(r.w.tr)}</span></p>`,
  },
  /* Самолёт */
  plane: {
    max: 10, noTile: true,
    round: (r, words) => { r.opts = randShuffle([r.w.term, ...poolFor(words, r.w, 'term', 2)]); r.lane = 1; },
    q: r => ['Ведите самолёт в облако с переводом', r.w.tr],
    ans: r => `<div class="flight" id="g-flight" tabindex="0" aria-label="Стрелки вверх и вниз — смена облака">${r.opts.map((o, i) => `<button class="lane" data-act="g-lane" data-l="${i}" style="--l:${i}"><span class="cloud">${esc(o)}</span></button>`).join('')}<div class="plane" id="g-plane" style="--l:${r.lane}" aria-hidden="true">${I('send', 's24')}</div></div><p class="small muted mt-s">Нажмите на облако, и самолёт полетит к нему. На клавиатуре: стрелки ↑ ↓ и Enter.</p>`,
    after: (box, r) => {
      const flight = $('#g-flight'); if (!flight) return;
      flight.focus({ preventScroll: true });
      flight.querySelectorAll('.cloud').forEach(c => c.style.setProperty('--cw', c.offsetWidth + 'px'));
      const cloud = flight.querySelector('.cloud');
      const land = () => { if (gAsked()) { r.timer = setTimeout(land, 1000); return; } if (G?.phase === 'q' && G.rounds[G.i] === r) { const v = r.opts[r.lane]; gAnswer(v, norm(v) === norm(r.w.term)); } };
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
      return `<div class="tower-row"><div class="tower" aria-label="Этажей: ${floors}">${G.rounds.filter(x => x.ok).map((x, i) => `<span class="floor" style="--i:${i}">${esc(x.w.term)}</span>`).join('')}<span class="ground"></span></div><div class="grow"><div class="ans-grid" style="grid-template-columns:1fr">${r.opts.map((o, i) => `<button class="ans" translate="no" data-act="g-ans-tr" data-v="${esc(o)}"><span class="k">${i + 1}</span>${esc(o)}</button>`).join('')}</div><div class="small muted mt-s">Этажей: <b>${floors}</b></div></div></div>`;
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
        <div class="ws-list">${G.rounds.map(r => { const w = lettersOnly(r.w.term), done = G.found.includes(w); return `<div class="ws-clue ${done ? 'done' : ''}">${done ? I('check', 's16') : I('target', 's16')}<span>${done ? `<b>${esc(r.w.term)}</b> — ` : ''}<span translate="no">${esc(r.w.tr)}</span></span></div>`; }).join('')}
        <button class="btn ghost sm mt" data-act="g-search-end">Закончить</button></div></div>`;
    },
  },
};

/* ---------- actions ---------- */
function gCurrent() { return G && G.rounds[G.i]; }
/* After the choice there is nothing to wait for: the clouds come four times faster. */
function planeGo() {
  const r = gCurrent(); if (!r) return;
  if (reduceMotion()) { if (!r.locked) { r.locked = true; clearTimeout(r.timer); r.timer = setTimeout(() => { if (gCurrent() === r && G.phase === 'q') { const v = r.opts[r.lane]; gAnswer(v, norm(v) === norm(r.w.term)); } }, 600); } return; }
  $$('#g-flight .cloud').forEach(c => c.getAnimations().forEach(a => a.updatePlaybackRate(5)));
}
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
  'g-pop': el => { const r = gCurrent(); if (!r || r.locked || G.phase !== 'q') return; r.locked = true; el.classList.add('popped'); const v = el.dataset.v; setTimeout(() => { if (gCurrent() === r) gAnswer(v, norm(v) === norm(r.w.term)); }, reduceMotion() ? 0 : 220); },
  'g-basket': el => { const r = gCurrent(); gAnswer(el.dataset.v, el.dataset.v === r.topic); },
  'g-lane': el => { const r = gCurrent(); r.lane = +el.dataset.l; const p = $('#g-plane'); if (p) p.style.setProperty('--l', r.lane); planeGo(); },
  'g-ans-tr': el => { const r = gCurrent(); if (!r || r.locked || G.phase !== 'q') return; r.locked = true; const v = el.dataset.v; const good = norm(v) === norm(r.w.tr); if (!good) { el.classList.add('bad'); $('.tower')?.classList.add('shake'); } setTimeout(() => { if (gCurrent() === r) gAnswer(v, good); }, good || reduceMotion() ? 0 : 350); },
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
  if (!G || G.phase !== 'q' || gAsked()) return;
  const r = gCurrent();
  if (G.mode === 'plane' && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
    e.preventDefault(); r.lane = Math.max(0, Math.min(r.opts.length - 1, r.lane + (e.key === 'ArrowUp' ? -1 : 1)));
    $('#g-plane')?.style.setProperty('--l', r.lane);
  }
  if (G.mode === 'plane' && e.key === 'Enter') { e.preventDefault(); planeGo(); }
  if (G.mode === 'hangman' && /^[a-z]$/i.test(e.key) && !e.target.closest('input,textarea') && !e.ctrlKey && !e.metaKey) {
    $(`#game [data-act="g-key"][data-k="${e.key.toLowerCase()}"]:not(:disabled)`)?.click();
  }
});

/* All 16 games are playable now. */
for (const g of GAMES) g.play = true;
