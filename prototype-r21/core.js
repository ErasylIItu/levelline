'use strict';
/* =========================================================
   Level Line — prototype core: utils, icons, store, seed, auth, UI
   All data lives in this browser's localStorage. Not a real backend.
   ========================================================= */
const KEY = 'levelline:v2';
const SKEY = 'levelline:session';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const uid = (p = '') => p + Math.random().toString(36).slice(2, 9);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = s => String(s ?? '').toLowerCase().replace(/[’‘`´]/g, "'").replace(/[.!?]+$/g, '').replace(/\s+/g, ' ').trim();
// Typed answers: case, spaces, a final dot, commas, quotes and apostrophes do not matter ("doesnt like" = "doesn't like"). Same rule on the server.
const loose = s => { const base = norm(s); return norm(base.replace(/'/g, '').replace(/[,;:"«»“”„]+/g, ' ')) || base; };
const hashStr = s => { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
function shuffle(arr, seed, avoidSame = true) {
  // Colours and bold do not count: painting a word must not change the order for those who have already begun.
  const a = arr.map((v, i) => ({ v, i, k: hashStr(seed + '|' + i + '|' + richPlain(JSON.stringify(v))) }));
  a.sort((x, y) => x.k - y.k);
  if (avoidSame && a.length > 1 && a.every((x, i) => x.i === i)) a.push(a.shift());
  return a.map(x => x.i);
}
const randShuffle = arr => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const pad = n => String(n).padStart(2, '0');
const ymd = d => { const x = new Date(d); return x.getFullYear() + '-' + pad(x.getMonth() + 1) + '-' + pad(x.getDate()); };
const today = () => ymd(new Date());
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const weekStart = (d = new Date()) => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
// Many browsers have no Kazakh dates and would write «M12 16».
const KK_MONTHS = ['қаңтар', 'ақпан', 'наурыз', 'сәуір', 'мамыр', 'маусым', 'шілде', 'тамыз', 'қыркүйек', 'қазан', 'қараша', 'желтоқсан'];
const fmtDate = d => LANG === 'kk' ? `${new Date(d).getDate()} ${KK_MONTHS[new Date(d).getMonth()]}` : new Date(d).toLocaleDateString(LOCALE, { day: 'numeric', month: 'long' });
const fmtTime = d => new Date(d).toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' });
const fmtDT = d => fmtDate(d) + ', ' + fmtTime(d);
const ago = t => { const m = Math.round((Date.now() - t) / 60000); if (m < 1) return 'только что'; if (m < 60) return m + ' мин назад'; const h = Math.round(m / 60); if (h < 24) return h + ' ч назад'; return fmtDate(t); };
const DOW = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
const plural = (n, a, b, c) => { const t = LANG === 'ru' ? null : trPlural(n, a); if (t != null) return t; n = Math.abs(n) % 100; const n1 = n % 10; if (n > 10 && n < 20) return c; if (n1 > 1 && n1 < 5) return b; if (n1 === 1) return a; return c; };
const COLORS = ['#0f766e', '#4f46e5', '#c2410c', '#15803d', '#be123c', '#1d4ed8', '#a16207', '#0e7490'];
const colorFor = s => COLORS[hashStr(s) % COLORS.length];
const softFor = s => ['#e7f6f3', '#eef0ff', '#fdeee4', '#e7f5ec', '#fdecef', '#e8effd', '#fbf3df', '#e3f5f8'][hashStr(s) % 8];

/* ---------- icons: one stroke family (Lucide geometry) ---------- */
const ICONS = {
  home: 'M3 10l9-7 9 7v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  cap: 'M22 10L12 5 2 10l10 5 10-5zM6 12v5c3 2 9 2 12 0v-5',
  users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75',
  user: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  book: 'M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5zM4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5',
  bookOpen: 'M2 4h6a4 4 0 0 1 4 4v13a3 3 0 0 0-3-3H2zM22 4h-6a4 4 0 0 0-4 4v13a3 3 0 0 1 3-3h7z',
  cal: 'M3 5h18v16H3zM16 3v4M8 3v4M3 10h18',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM14 14h7v7h-7zM3 14h7v7H3z',
  dash: 'M3 3h8v10H3zM13 3h8v6h-8zM13 11h8v10h-8zM3 15h8v6H3z',
  list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  plus: 'M12 5v14M5 12h14', x: 'M18 6L6 18M6 6l12 12', check: 'M20 6L9 17l-5-5',
  edit: 'M12 20h9M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4z',
  trash: 'M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6',
  up: 'M18 15l-6-6-6 6', down: 'M6 9l6 6 6-6', left: 'M15 18l-6-6 6-6', right: 'M9 18l6-6-6-6',
  back: 'M19 12H5M12 19l-7-7 7-7', fwd: 'M5 12h14M12 5l7 7-7 7',
  eye: 'M1 12s4-8 11-8 11 8 11 8-4 8-11 8S1 12 1 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  eyeoff: 'M17.9 17.9A10 10 0 0 1 12 20c-7 0-11-8-11-8a18 18 0 0 1 5.1-5.9M9.9 4.2A9 9 0 0 1 12 4c7 0 11 8 11 8a18 18 0 0 1-2.2 3.2M1 1l22 22',
  cards: 'M7 7h13a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1zM3 16V5a1 1 0 0 1 1-1h13',
  board: 'M3 4h18v13H3zM8 21l4-4 4 4M7 9h4M7 12h7',
  puzzle: 'M10 4a2 2 0 1 1 4 0v2h4v4h-2a2 2 0 1 0 0 4h2v6H6V6h4z',
  maximize: 'M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3',
  copy: 'M9 9h13v13H9zM5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1',
  more: 'M12 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2zM19 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2zM5 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2z',
  vol: 'M11 5L6 9H2v6h4l5 4zM15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14',
  mic: 'M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3zM19 10v2a7 7 0 0 1-14 0v-2M12 19v4',
  logout: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9',
  moon: 'M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z',
  sun: 'M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4',
  door: 'M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l5-5-5-5M15 12H3',
  send: 'M22 2L11 13M22 2l-7 20-4-9-9-4z',
  map: 'M9 4L3 6.5v13.5L9 17.5l6 2.5 6-2.5V4l-6 2.5zM9 4v13.5M15 6.5V20',
  layers: 'M12 2l10 5-10 5L2 7zM2 17l10 5 10-5M2 12l10 5 10-5',
  bell: 'M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0',
  image: 'M3 3h18v18H3zM8.5 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM21 15l-5-5L5 21',
  menu: 'M3 6h18M3 12h18M3 18h18',
  translate: 'M5 8l6 6M4 14l6-6 2-3M2 5h12M7 2h1M22 22l-5-10-5 10M14 18h6',
  game: 'M6 12h4M8 10v4M15 13h.01M18 11h.01M17.3 5H6.7a4 4 0 0 0-4 3.6l-.7 6.7A3 3 0 0 0 5 18.6c1 0 1.9-.6 2.4-1.4l.9-1.7h7.4l.9 1.7a2.8 2.8 0 0 0 5.2-1.6l-.7-6.9A4 4 0 0 0 17.3 5z',
  heart: 'M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21l7.8-7.8 1-1.1a5.5 5.5 0 0 0 0-7.5z',
  flame: 'M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.4-.5-2-1-3-1.1-2.1-.2-4 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.2.4-2.3 1-3.2.3 1.5 1.3 2.7 2.5 2.7z',
  trophy: 'M6 9H4.5a2.5 2.5 0 0 1 0-5H6M18 9h1.5a2.5 2.5 0 0 0 0-5H18M4 22h16M10 14.7V17c0 .6-.5 1-1 1.2-1.2.5-2 2-2 3.8M14 14.7V17c0 .6.5 1 1 1.2 1.2.5 2 2 2 3.8M18 2H6v7a6 6 0 0 0 12 0z',
  target: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 18a6 6 0 1 0 0-12 6 6 0 0 0 0 12zM12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  clock: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2',
  play: 'M6 4l14 8-14 8z',
  pause: 'M6 4h4v16H6zM14 4h4v16h-4z',
  refresh: 'M23 4v6h-6M1 20v-6h6M3.5 9a9 9 0 0 1 14.9-3.4L23 10M1 14l4.6 4.4A9 9 0 0 0 20.5 15',
  search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3',
  inbox: 'M22 12h-6l-2 3h-4l-2-3H2M5.5 5.1L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.5-6.9A2 2 0 0 0 16.8 4H7.2a2 2 0 0 0-1.7 1.1z',
  lock: 'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4',
  undo: 'M3 7v6h6M21 17a9 9 0 0 0-15-6.7L3 13',
  type: 'M4 7V4h16v3M9 20h6M12 4v16',
  textCursor: 'M17 22h-1a4 4 0 0 1-4-4V6a4 4 0 0 1 4-4h1M7 22h1a4 4 0 0 0 4-4v-1M7 2h1a4 4 0 0 1 4 4v1',
  chevSquare: 'M3 3h18v18H3zM8 10l4 4 4-4',
  move: 'M5 9l-3 3 3 3M9 5l3-3 3 3M15 19l-3 3-3-3M19 9l3 3-3 3M2 12h20M12 2v20',
  listChecks: 'M3 17l2 2 4-4M3 7l2 2 4-4M13 6h8M13 12h8M13 18h8',
  toggle: 'M8 5h8a7 7 0 0 1 0 14H8A7 7 0 0 1 8 5zM16 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  link: 'M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7',
  blocks: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 17.5h7M17.5 14v7',
  sortList: 'M11 5h10M11 9h7M11 13h4M3 17l3 3 3-3M6 18V4',
  columns: 'M12 3v18M3 3h18v18H3z',
  shuffle: 'M16 3h5v5M4 20L21 3M21 16v5h-5M15 15l6 6M4 4l5 5',
  headphones: 'M3 18v-6a9 9 0 0 1 18 0v6M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z',
  video: 'M23 7l-7 5 7 5zM1 5h15v14H1z',
  fileText: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M16 13H8M16 17H8M10 9H8',
  camera: 'M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  note: 'M15.5 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8.5zM15 3v6h6',
  minus: 'M5 12h14',
  info: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 16v-4M12 8h.01',
  alert: 'M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01',
  circleCheck: 'M22 11.1V12a10 10 0 1 1-5.9-9.1M22 4L12 14l-3-3',
  msg: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z',
  upload: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v15',
  award: 'M12 15a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM8.2 13.9L7 23l5-3 5 3-1.2-9.1',
  keyboard: 'M2 6h20v12H2zM6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10',
  sparkle: 'M12 3l1.9 5.8L20 10l-6.1 1.2L12 17l-1.9-5.8L4 10l6.1-1.2z',
  zap: 'M13 2L3 14h9l-1 8 10-12h-9z',
  pin: 'M12 17v5M5 17h14l-2-6V4H7v7z',
  folder: 'M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z',
  mail: 'M3 5h18v14H3zM3 7l9 6 9-6',
  arrowr: 'M5 12h14M13 6l6 6-6 6',
  key: 'M21 2l-2 2m-7.6 7.6a5.5 5.5 0 1 1-7.8 7.8 5.5 5.5 0 0 1 7.8-7.8zM15.5 7.5l3 3L22 7l-3-3',
  palette: 'M12 22a10 10 0 1 1 10-10c0 2.8-2.2 4-4 4h-2a2 2 0 0 0-1.5 3.3A1.8 1.8 0 0 1 12 22zM7.5 11.5h.01M10.5 7.5h.01M15.5 8.5h.01',
  dict: 'M5 3h14a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM8.5 17l3.5-10 3.5 10M9.7 13.6h4.6',
  bars: 'M6 20v-4M10 20v-8M14 20V8M18 20V4',
  database: 'M12 8c5 0 9-1.3 9-3s-4-3-9-3-9 1.3-9 3 4 3 9 3zM21 12c0 1.7-4 3-9 3s-9-1.3-9-3M3 5v14c0 1.7 4 3 9 3s9-1.3 9-3V5',
};
const I = (n, cls = '') => `<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[n] || ''}"/></svg>`;
const logo = () => `<a class="logo" href="#/" aria-label="Level Line, English Language School — на главную"><img src="media/ui/logo-new.svg" width="206" height="65" alt=""></a>`;

/* ---------- mini EN→RU dictionary (prototype auto-translate) ---------- */
const DICT = Object.fromEntries(('apple:яблоко|cat:кот|dog:собака|house:дом|water:вода|book:книга|car:машина|sun:солнце|tree:дерево|milk:молоко|bread:хлеб|coffee:кофе|tea:чай|school:школа|teacher:учитель|student:студент|friend:друг|family:семья|mother:мама|father:папа|city:город|country:страна|work:работа|day:день|night:ночь|morning:утро|evening:вечер|hello:привет|goodbye:до свидания|thank you:спасибо|please:пожалуйста|happy:счастливый|sad:грустный|big:большой|small:маленький|red:красный|green:зелёный|blue:синий|phone:телефон|computer:компьютер|music:музыка|food:еда|fish:рыба|chicken:курица|egg:яйцо|cheese:сыр|rice:рис|soup:суп|juice:сок|orange:апельсин|banana:банан|pizza:пицца|breakfast:завтрак|lunch:обед|dinner:ужин|kitchen:кухня|bed:кровать|door:дверь|window:окно|train:поезд|plane:самолёт|bus:автобус|money:деньги|shop:магазин|time:время|weather:погода|rain:дождь|snow:снег|summer:лето|winter:зима|spring:весна|autumn:осень|name:имя|language:язык|english:английский|doctor:врач|cook:повар|river:река|sea:море|mountain:гора|flower:цветок|bird:птица|horse:лошадь|pig:свинья|rabbit:кролик|get up:вставать|have breakfast:завтракать|go to work:идти на работу|go to bed:ложиться спать|take a shower:принимать душ|nice to meet you:приятно познакомиться|good morning:доброе утро|good evening:добрый вечер|see you:увидимся|take a risk:рискнуть|give up:сдаться|read:читать|write:писать|speak:говорить|listen:слушать|run:бегать|swim:плавать|sleep:спать|eat:есть|drink:пить|love:любить|learn:учить|travel:путешествовать|beautiful:красивый|hungry:голодный|tired:уставший|cold:холодный|hot:горячий|move abroad:переехать за границу|afford:позволить себе|suppose:предполагать|imagine:представлять').split('|').map(p => p.split(':')));
const autoTranslate = w => DICT[norm(w)] || '';

/* ---------- store ---------- */
let S = null;
const pwHash = (p, email) => 'h' + hashStr('levelline:' + norm(email) + ':' + p).toString(36);
function loadStore() { try { const r = localStorage.getItem(KEY); if (r) return JSON.parse(r); } catch (e) { } return null; }
function save() {
  if (typeof courseApply === 'function' && me()?.role === 'teacher') courseApply();   // every group follows its course
  if (globalThis.LEVEL_LINE_USE_SUPABASE) return Cloud.persist().catch(error => {
    if (error?.code === '40001') { showConflict(); return; }
    // The change stays on the page and is saved again by itself (see persist in cloud.js).
    toast(Cloud.temporary(error) ? 'Пока не сохранено: нет связи с сервером. Не закрывайте страницу, попробуем ещё раз.' : cloudError(error), 'err');
  });
  try { localStorage.setItem(KEY, JSON.stringify(S)); }
  catch (e) { toast('В браузере закончилось место для данных', 'err'); }
}
/* ---------- media files (Supabase Storage in the cloud version) ---------- */
const MEDIA_MAX = 50 * 1024 * 1024;
// Lesson pictures may also live on Cloudflare (<branch>.levelline.pages.dev/lesson-media/..., tools/kz-media).
const isOwnFile = src => /^data:/.test(src || '') || /\/storage\/v1\/object\/public\/lesson-media\//.test(src || '')
  || /^https:\/\/([a-z0-9-]+\.)?levelline\.pages\.dev\/lesson-media\//.test(src || '');
// A voice answer whose recording was deleted when its time came (20261224000100_voice_cleanup.sql).
const REC_GONE = 'gone', recGoneHtml = '<span class="grow small muted">Запись удалена по сроку хранения</span>';
const mediaSrc = src => /^storage:/.test(src || '') ? `data-sb="${esc(src)}"` : `src="${esc(src || '')}"`;
const extOf = (file, fallback) => {
  const type = (file.type || '').split(';')[0];
  return ({ 'audio/mpeg': 'mp3', 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/aac': 'aac', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/ogg': 'ogg', 'audio/webm': 'webm',
    'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov', 'application/pdf': 'pdf' })[type]
    || (/\.([a-z0-9]{2,5})$/i.exec(file.name || '')?.[1] || fallback).toLowerCase();
};
const dataUrlBlob = async url => (await fetch(url)).blob();
async function storeFile(bucket, file, fallbackExt) {
  if (!globalThis.LEVEL_LINE_USE_SUPABASE) return new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(file); });
  return Cloud.upload(bucket, file, extOf(file, fallbackExt));
}
/* Private files (student answers) get a short-lived link when they appear on the page. */
function hydrateMedia(root = document) {
  if (!globalThis.LEVEL_LINE_USE_SUPABASE) return;
  root.querySelectorAll?.('[data-sb]:not([data-sb-ready])').forEach(async el => {
    el.setAttribute('data-sb-ready', '1');
    try { el.src = await Cloud.mediaUrl(el.dataset.sb); }
    catch (error) { el.closest('.rec, .media')?.insertAdjacentHTML('beforeend', '<span class="small muted">Файл не открывается. Обновите страницу.</span>'); }
  });
}
new MutationObserver(records => { for (const r of records) for (const n of r.addedNodes) if (n.nodeType === 1) hydrateMedia(n.parentNode || n); })
  .observe(document.documentElement, { childList: true, subtree: true });

let conflictShown = false;
function showConflict() {
  if (conflictShown) return;
  conflictShown = true;
  openModal(`<div class="ibox lg rose mb">${I('alert', 's24')}</div><h2>Данные изменились на другом устройстве</h2>
    <p class="muted">Этот кабинет открыт ещё где-то — на телефоне, компьютере или в другой вкладке — и там уже сохранили изменения. Выберите, какую версию оставить.</p>
    <div class="modal-actions"><button class="btn" id="cfl-mine">Оставить мои правки</button><button class="btn primary" id="cfl-fresh">Загрузить свежую версию</button></div>`, '', () => { conflictShown = false; });
  const buttons = () => document.querySelectorAll('#modal-root button');
  const run = async (keepMine, button) => {
    buttons().forEach(b => b.disabled = true);
    button.textContent = 'Сохраняем…';
    try { await Cloud.resolveConflict(keepMine); closeModal(); render(); toast(keepMine ? 'Ваши правки сохранены' : 'Загружена свежая версия', 'ok'); }
    catch (error) { buttons().forEach(b => b.disabled = false); toast(cloudError(error), 'err'); }
  };
  document.getElementById('cfl-mine').onclick = e => run(true, e.currentTarget);
  document.getElementById('cfl-fresh').onclick = e => run(false, e.currentTarget);
}
function resetStore() { S = seed(); installPresentSimple(S); save(); }
function E(type, title, data, extra = {}) { return { id: uid('e'), type, title, data, note: '', hidden: false, attempts: 3, ...extra }; }

/* ---------- auth ---------- */
const me = () => S?.users.find(u => u.id === (globalThis.LEVEL_LINE_USE_SUPABASE ? Cloud?.actor() : sessionStorage.getItem(SKEY))) || null;
const userById = id => S.users.find(u => u.id === id);
function login(email, pass) {
  const u = S.users.find(x => norm(x.email) === norm(email));
  if (!u || u.pass !== pwHash(pass, email)) return null;
  sessionStorage.setItem(SKEY, u.id); return u;
}
function logout() { sessionStorage.removeItem(SKEY); location.hash = '#/login'; }
const initials = n => (n || '?').trim().split(/\s+/).slice(0, 2).map(x => x[0]).join('').toUpperCase();
const avatar = (u, cls = '') => `<span class="avatar ${cls}" style="background:${u?.color || '#8b9996'}" aria-hidden="true">${esc(initials(u?.name))}</span>`;

/* ---------- notifications ---------- */
function notify(userId, text, link = '') {
  if (!userId) return;
  if (globalThis.LEVEL_LINE_USE_SUPABASE && userId !== me()?.id) {   // another person: through the server (roles.js)
    const cid = link.match(/^#\/[st]\/(?:lesson|view)\/([^/?]+)/)?.[1];
    if (cid) notePost(cid, userId, text, link);
    return;
  }
  (S.notifications[userId] ||= []).unshift({ id: uid('n'), text, link, at: Date.now(), read: false });
  S.notifications[userId] = S.notifications[userId].slice(0, 40);
}

/* ---------- UI: modal, toast, menu ---------- */
function toast(msg, kind = '', action = null) {
  // Quick taps repeat the same message: keep one copy on screen and restart its timer instead of stacking them.
  const box = $('#toasts');
  const same = !action && [...box.children].find(x => x.dataset.msg === msg && x.dataset.kind === kind);
  if (same) { clearTimeout(same._timer); same.classList.remove('bump'); void same.offsetWidth; same.classList.add('bump'); same._timer = setTimeout(() => same.remove(), 2800); return; }
  while (box.children.length >= 3) box.firstElementChild.remove();
  const t = document.createElement('div'); t.dataset.msg = msg; t.dataset.kind = kind; t.className = 'toast ' + kind; t.setAttribute('role', 'status');
  t.innerHTML = (kind === 'ok' ? I('circleCheck') : kind === 'err' ? I('alert') : I('info')) + `<span>${esc(msg)}</span>` + (action ? `<button class="t-act">${esc(action.label)}</button>` : '');
  if (action) t.querySelector('.t-act').onclick = () => { t.remove(); action.fn(); };
  box.appendChild(t); t._timer = setTimeout(() => t.remove(), action ? 5000 : 2800);
}
let modalOnClose = null, modalReturn = null;
function openModal(html, cls = '', onClose = null) {
  closeMenu(); modalOnClose = onClose; modalReturn = document.activeElement;
  $('#modal-root').innerHTML = `<div class="overlay" data-act="modal-bg"><div class="modal ${cls}" role="dialog" aria-modal="true"><button class="btn icon sm ghost x" data-act="modal-close" aria-label="Закрыть">${I('x')}</button>${html}</div></div>`;
  setTimeout(() => ($('#modal-root [autofocus]') || $('#modal-root .modal input, #modal-root .modal button:not(.x)'))?.focus(), 30);
}
function closeModal() { const cb = modalOnClose; modalOnClose = null; $('#modal-root').innerHTML = ''; try { modalReturn?.focus(); } catch (e) { } cb && cb(); }
function confirmBox(title, text, okLabel, onOk, danger = true) {
  openModal(`<div class="ibox lg ${danger ? 'rose' : ''} mb">${I(danger ? 'alert' : 'info', 's24')}</div><h2>${esc(title)}</h2><p class="muted">${esc(text)}</p><div class="modal-actions"><button class="btn" data-act="modal-close">Отмена</button><button class="btn ${danger ? 'danger' : 'primary'}" id="cf-ok">${esc(okLabel)}</button></div>`);
  $('#cf-ok').onclick = () => { closeModal(); onOk(); };
}
function openMenu(anchor, items) {
  closeMenu();
  const m = document.createElement('div'); m.className = 'menu'; m.id = 'ctx-menu'; m.setAttribute('role', 'menu');
  m.innerHTML = items.map((it, i) => it === '-' ? '<hr>' : `<button role="menuitem" data-mi="${i}" class="${it.red ? 'red' : ''}">${it.icon ? I(it.icon) : ''}${esc(it.label)}</button>`).join('');
  document.body.appendChild(m);
  const r = anchor.getBoundingClientRect(); const w = m.offsetWidth, h = m.offsetHeight;
  m.style.left = Math.max(8, Math.min(r.right - w, innerWidth - w - 8)) + 'px';
  m.style.top = (r.bottom + h + 8 > innerHeight ? Math.max(8, r.top - h - 6) : r.bottom + 6) + 'px';
  m.onclick = e => { const b = e.target.closest('[data-mi]'); if (!b) return; const it = items[+b.dataset.mi]; closeMenu(); it.do(); };
  m.querySelector('button')?.focus();
  watchMenu(anchor);
}
/* One outside-click watcher for the open menu. It is removed together with the menu, so a menu closed by
   choosing an item no longer leaves a watcher behind that would shut the next menu right after it opens.
   A click on the button that opened the menu closes it; a click on another menu button opens that menu. */
let menuAnchor = null;
function watchMenu(anchor) { menuAnchor = anchor; document.addEventListener('click', closeMenuOutside, true); }
function closeMenuOutside(e) {
  const m = $('#ctx-menu');
  if (!m) { closeMenu(); return; }
  if (m.contains(e.target)) return;
  const own = menuAnchor && menuAnchor.contains(e.target);
  closeMenu();
  if (own) { e.stopPropagation(); e.preventDefault(); }
}
function closeMenu() { $('#ctx-menu')?.remove(); menuAnchor = null; document.removeEventListener('click', closeMenuOutside, true); }
const sw = (on, act, data = '', label = '') => `<button class="switch ${on ? 'on' : ''}" data-act="${act}" ${data} role="switch" aria-checked="${on}" aria-label="${esc(label)}"></button>`;
function speak(text, lang = 'en-US') {
  try { const u = new SpeechSynthesisUtterance(text); u.lang = lang; u.rate = .92; speechSynthesis.cancel(); speechSynthesis.speak(u); } catch (e) { toast('Озвучка недоступна в этом браузере'); }
}
const EMPTY_ART = icon => `<svg class="eart" viewBox="0 0 128 88" aria-hidden="true"><ellipse cx="64" cy="78" rx="44" ry="6" fill="var(--line)"/><rect x="22" y="14" width="64" height="50" rx="12" fill="var(--surface)" stroke="var(--line-2)"/><rect x="32" y="26" width="30" height="6" rx="3" fill="var(--line-2)"/><rect x="32" y="38" width="44" height="5" rx="2.5" fill="var(--line)"/><rect x="32" y="48" width="36" height="5" rx="2.5" fill="var(--line)"/><circle cx="88" cy="50" r="20" fill="var(--brand-soft)" stroke="var(--brand-soft-2)"/><g transform="translate(76 38)" style="color:var(--brand-ink)"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="${ICONS[icon] || ICONS.inbox}"/></svg></g><path d="M104 18l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="var(--accent)" opacity=".7"/><circle cx="16" cy="30" r="3" fill="var(--brand)" opacity=".5"/></svg>`;
const emptyBox = (icon, title, text, extra = '') => `<div class="empty">${EMPTY_ART(icon)}<h3>${esc(title)}</h3><p class="small">${esc(text)}</p>${extra}</div>`;
const crumbs = items => `<nav class="crumbs" aria-label="Навигация">${items.map((it, i) => i < items.length - 1 && it[1] ? `<a href="${it[1]}">${i === 0 ? I('back', 's16') : ''}${esc(it[0])}</a><span class="sep">/</span>` : `<span>${esc(it[0])}</span>${i < items.length - 1 ? '<span class="sep">/</span>' : ''}`).join('')}</nav>`;
const pageHead = (title, sub = '', actions = '', eyebrow = '') => `<div class="page-head"><div>${eyebrow ? `<div class="eyebrow mb-s">${eyebrow}</div>` : ''}<h1>${title}</h1>${sub ? `<p>${sub}</p>` : ''}</div>${actions ? `<div class="actions">${actions}</div>` : ''}</div>`;
