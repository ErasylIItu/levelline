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
const hashStr = s => { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
function shuffle(arr, seed, avoidSame = true) {
  const a = arr.map((v, i) => ({ v, i, k: hashStr(seed + '|' + i + '|' + JSON.stringify(v)) }));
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
const fmtDate = d => new Date(d).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
const fmtTime = d => new Date(d).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
const fmtDT = d => fmtDate(d) + ', ' + fmtTime(d);
const ago = t => { const m = Math.round((Date.now() - t) / 60000); if (m < 1) return 'только что'; if (m < 60) return m + ' мин назад'; const h = Math.round(m / 60); if (h < 24) return h + ' ч назад'; return fmtDate(t); };
const DOW = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
const plural = (n, a, b, c) => { n = Math.abs(n) % 100; const n1 = n % 10; if (n > 10 && n < 20) return c; if (n1 > 1 && n1 < 5) return b; if (n1 === 1) return a; return c; };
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
  copy: 'M9 9h13v13H9zM5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1',
  more: 'M12 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2zM19 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2zM5 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2z',
  vol: 'M11 5L6 9H2v6h4l5 4zM15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14',
  mic: 'M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3zM19 10v2a7 7 0 0 1-14 0v-2M12 19v4',
  logout: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9',
  moon: 'M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z',
  sun: 'M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4',
  door: 'M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l5-5-5-5M15 12H3',
  send: 'M22 2L11 13M22 2l-7 20-4-9-9-4z',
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
  key: 'M21 2l-2 2m-7.6 7.6a5.5 5.5 0 1 1-7.8 7.8 5.5 5.5 0 0 1 7.8-7.8zM15.5 7.5l3 3L22 7l-3-3',
  palette: 'M12 22a10 10 0 1 1 10-10c0 2.8-2.2 4-4 4h-2a2 2 0 0 0-1.5 3.3A1.8 1.8 0 0 1 12 22zM7.5 11.5h.01M10.5 7.5h.01M15.5 8.5h.01',
  database: 'M12 8c5 0 9-1.3 9-3s-4-3-9-3-9 1.3-9 3 4 3 9 3zM21 12c0 1.7-4 3-9 3s-9-1.3-9-3M3 5v14c0 1.7 4 3 9 3s9-1.3 9-3V5',
};
const I = (n, cls = '') => `<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[n] || ''}"/></svg>`;
const LOGO_SVG = `<svg viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="9" fill="#0f766e"/><rect x="7" y="17" width="4.5" height="8" rx="1.6" fill="#5eead4" opacity=".7"/><rect x="13.75" y="12.5" width="4.5" height="12.5" rx="1.6" fill="#5eead4" opacity=".85"/><rect x="20.5" y="8" width="4.5" height="17" rx="1.6" fill="#ccfbf1"/></svg>`;
const logo = () => `<a class="logo" href="#/" aria-label="Level Line — на главную">${LOGO_SVG}<span>Level <em>Line</em></span></a>`;

/* ---------- mini EN→RU dictionary (prototype auto-translate) ---------- */
const DICT = Object.fromEntries(('apple:яблоко|cat:кот|dog:собака|house:дом|water:вода|book:книга|car:машина|sun:солнце|tree:дерево|milk:молоко|bread:хлеб|coffee:кофе|tea:чай|school:школа|teacher:учитель|student:студент|friend:друг|family:семья|mother:мама|father:папа|city:город|country:страна|work:работа|day:день|night:ночь|morning:утро|evening:вечер|hello:привет|goodbye:до свидания|thank you:спасибо|please:пожалуйста|happy:счастливый|sad:грустный|big:большой|small:маленький|red:красный|green:зелёный|blue:синий|phone:телефон|computer:компьютер|music:музыка|food:еда|fish:рыба|chicken:курица|egg:яйцо|cheese:сыр|rice:рис|soup:суп|juice:сок|orange:апельсин|banana:банан|pizza:пицца|breakfast:завтрак|lunch:обед|dinner:ужин|kitchen:кухня|bed:кровать|door:дверь|window:окно|train:поезд|plane:самолёт|bus:автобус|money:деньги|shop:магазин|time:время|weather:погода|rain:дождь|snow:снег|summer:лето|winter:зима|spring:весна|autumn:осень|name:имя|language:язык|english:английский|doctor:врач|cook:повар|river:река|sea:море|mountain:гора|flower:цветок|bird:птица|horse:лошадь|pig:свинья|rabbit:кролик|get up:вставать|have breakfast:завтракать|go to work:идти на работу|go to bed:ложиться спать|take a shower:принимать душ|nice to meet you:приятно познакомиться|good morning:доброе утро|good evening:добрый вечер|see you:увидимся|take a risk:рискнуть|give up:сдаться|read:читать|write:писать|speak:говорить|listen:слушать|run:бегать|swim:плавать|sleep:спать|eat:есть|drink:пить|love:любить|learn:учить|travel:путешествовать|beautiful:красивый|hungry:голодный|tired:уставший|cold:холодный|hot:горячий|move abroad:переехать за границу|afford:позволить себе|suppose:предполагать|imagine:представлять').split('|').map(p => p.split(':')));
const autoTranslate = w => DICT[norm(w)] || '';

/* ---------- store ---------- */
let S = null;
const pwHash = (p, email) => 'h' + hashStr('levelline:' + norm(email) + ':' + p).toString(36);
function loadStore() { try { const r = localStorage.getItem(KEY); if (r) return JSON.parse(r); } catch (e) { } return null; }
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); }
  catch (e) { toast('В браузере закончилось место для данных прототипа', 'err'); }
}
function resetStore() { S = seed(); save(); }
function E(type, title, data, extra = {}) { return { id: uid('e'), type, title, data, note: '', hidden: false, attempts: 3, ...extra }; }

function seed() {
  const now = Date.now();
  const mk = (id, role, name, email, color) => ({ id, role, name, email, pass: pwHash('demo123', email), color, created: now });
  const t1 = mk('u_t1', 'teacher', 'Анна Смирнова', 'teacher@levelline.test', '#4f46e5');
  const s1 = mk('u_s1', 'student', 'Ерасыл', 'student@levelline.test', '#0f766e');
  const s2 = mk('u_s2', 'student', 'Мария Ким', 'maria@levelline.test', '#c2410c');
  const s3 = mk('u_s3', 'student', 'Тимур Ахметов', 'timur@levelline.test', '#15803d');

  const L1 = {
    id: 'l1', title: 'Lesson 1. Nice to meet you', sections: [
      { id: uid('s'), title: 'О уроке', ex: [
        E('note', 'Lesson 1. Nice to meet you', { color: 'blue', text: 'Сегодня вы знакомитесь по-английски: говорите, как вас зовут и откуда вы, и спрашиваете об этом собеседника.' }),
        E('note', 'После урока вы сможете', { color: 'green', text: '• поздороваться и попрощаться\n• назвать имя и страну\n• спросить What\'s your name? и Where are you from?\n• использовать am / is / are' }),
        E('note', 'Цель и тайминг', { color: 'grey', text: 'Разминка — 5 мин\nГрамматика — 15 мин\nАудирование — 10 мин\nСобери — 10 мин\nГоворение и письмо — 15 мин\nИтог — 5 мин' }, { hidden: true, note: 'Если ученик с нуля, грамматику давайте устно, без записи.' }),
      ] },
      { id: uid('s'), title: 'Разминка', ex: [
        E('words', 'Words of this lesson', { items: [['hello', 'привет'], ['good morning', 'доброе утро'], ['good evening', 'добрый вечер'], ['goodbye', 'до свидания'], ['see you', 'увидимся'], ['nice to meet you', 'приятно познакомиться']] }),
        E('match', 'Match the greeting and the time', { pairs: [['Good morning', '08:00'], ['Good afternoon', '14:00'], ['Good evening', '19:00'], ['Good night', '23:00']] }),
      ] },
      { id: uid('s'), title: 'Грамматика: to be', ex: [
        E('note', 'Grammar box', { color: 'blue', text: 'I am Tom. → I\'m Tom.\nYou are from London. → You\'re from London.\nHe is a student. → He\'s a student.\n\nВ английском всегда нужен am / is / are.' }),
        E('gap_input', 'Write am, is or are', { text: 'My name [is] Peter. We [are] in class. You [are/\'re] a good student. Emma [is] from London. I [am/\'m](be) happy.' }),
        E('gap_select', 'Choose the right word', { text: 'It is 9 in the morning. — [Good morning*/Good night/Goodbye], Mr Blake!\nThe lesson is over. — [Bye*/Hello/Good morning]! See you tomorrow.' }),
        E('gap_drag', 'Drag the right word', { text: 'I [am] Anna. She [is] from Spain. They [are] my friends.' }),
        E('test', 'Check yourself', { qs: [{ q: '___ from Italy.', opts: [{ t: 'I are', c: false }, { t: 'I is', c: false }, { t: 'I am', c: true }] }, { q: 'Emma ___ my friend.', opts: [{ t: 'is', c: true }, { t: 'am', c: false }, { t: 'are', c: false }] }, { q: 'Which ones are correct?', opts: [{ t: 'He\'s from Manchester.', c: true }, { t: 'He from Manchester.', c: false }, { t: 'She is a doctor.', c: true }] }] }),
      ] },
      { id: uid('s'), title: 'Аудирование', ex: [
        E('audio', 'At the language school', { src: '', name: '', transcript: 'Hi! My name is Emma. I am from London. Nice to meet you. — Hello, Emma! I am Tom. I am from Leeds. Nice to meet you too.', showTr: true, maxPlays: 0 }),
        E('truefalse', 'True or false?', { items: [{ s: 'Emma is from London.', v: true }, { s: 'Tom is from Paris.', v: false }, { s: 'They meet for the first time.', v: true }] }),
      ] },
      { id: uid('s'), title: 'Собери', ex: [
        E('order_sentence', 'Make sentences', { items: ['I am from Kazakhstan', 'Where are you from', 'Nice to meet you'] }),
        E('order_text', 'Put the dialogue in order', { lines: ['Hello! My name is Anna.', 'Hi, Anna. I am Marco.', 'Nice to meet you, Marco. Where are you from?', 'I am from Italy. And you?', 'I am from Spain.'] }),
        E('unscramble', 'Build the word', { items: [{ w: 'hello', hint: 'привет' }, { w: 'friend', hint: 'друг' }, { w: 'country', hint: 'страна' }] }),
        E('columns', 'Put the words in the right column', { cols: [{ name: 'am', words: ['I'] }, { name: 'is', words: ['she', 'Emma', 'my name'] }, { name: 'are', words: ['you', 'they', 'my friends'] }] }),
      ] },
      { id: uid('s'), title: 'Говорение и письмо', ex: [
        E('voice', 'Greet three people', { prompt: 'Поздоровайтесь с учителем, другом и продавцом в магазине. Каждый раз — новая фраза.', limit: 30 }),
        E('essay', 'Write about you', { prompt: 'Напишите 4–5 предложений о себе: имя, страна, город, работа или учёба.' }),
        E('photo', 'Notebook task', { prompt: 'Напишите в тетради 5 приветствий и сфотографируйте страницу.' }),
      ] },
      { id: uid('s'), title: 'Итог', ex: [
        E('game', 'Мини-игра: слова урока', { game: 'quiz', words: [['hello', 'привет'], ['good morning', 'доброе утро'], ['goodbye', 'до свидания'], ['see you', 'увидимся'], ['nice to meet you', 'приятно познакомиться']] }),
        E('test', 'Final check', { qs: [{ q: 'I ___ from London.', opts: [{ t: 'is', c: false }, { t: 'are', c: false }, { t: 'am', c: true }] }, { q: '___ your name?', opts: [{ t: 'Where is', c: false }, { t: 'What is', c: true }, { t: 'Who are', c: false }] }, { q: '— Are you a student? — …', opts: [{ t: 'Yes, am.', c: false }, { t: 'Yes, I am.', c: true }, { t: 'Yes, I is.', c: false }] }] }),
      ] },
    ],
  };
  const L2 = {
    id: 'l2', title: 'Lesson 2. My day', sections: [
      { id: uid('s'), title: 'Слова', ex: [
        E('words', 'Daily routine', { items: [['get up', 'вставать'], ['have breakfast', 'завтракать'], ['go to work', 'идти на работу'], ['go to bed', 'ложиться спать'], ['take a shower', 'принимать душ']] }),
        E('gap_input', 'Complete the text', { text: 'I [get] up at 7. I [have] breakfast at 8. I [go] to work at 9.' }),
      ] },
      { id: uid('s'), title: 'Видео и письмо', ex: [
        E('video', 'Watch: daily routine', { url: 'https://www.youtube.com/watch?v=qD1pnquN_DM' }),
        E('test', 'Quick test', { qs: [{ q: 'I ___ up at 7.', opts: [{ t: 'get', c: true }, { t: 'gets', c: false }] }, { q: 'She ___ to bed at 11.', opts: [{ t: 'go', c: false }, { t: 'goes', c: true }] }] }),
        E('essay', 'My day', { prompt: 'Опишите свой обычный день (5 предложений).' }),
      ] },
    ],
  };
  const L3 = {
    id: 'l3', title: 'Lesson 3. Food and drinks', sections: [
      { id: uid('s'), title: 'Еда', ex: [
        E('words', 'Food', { items: [['bread', 'хлеб'], ['cheese', 'сыр'], ['juice', 'сок'], ['soup', 'суп'], ['rice', 'рис']] }),
        E('columns', 'Food or drink?', { cols: [{ name: 'Food', words: ['bread', 'cheese', 'rice'] }, { name: 'Drink', words: ['juice', 'tea', 'milk'] }] }),
      ] },
    ],
  };
  const m1 = { id: 'm1', ownerId: t1.id, title: 'English A2', desc: 'Короткий курс для старта: знакомство, распорядок дня, еда. Грамматика простыми словами и задания с автопроверкой.', lessons: ['l1', 'l2', 'l3'], color: '#0f766e', created: now };
  const c1 = { id: 'c1', teacherId: t1.id, type: 'individual', title: 'Ерасыл · Speaking A2', color: '#0f766e', students: [s1.id], lessons: [{ id: 'l1', open: true, passed: null }, { id: 'l2', open: true, passed: null }, { id: 'l3', open: false, passed: null }], settings: { hideAnswers: false }, created: now };
  const c2 = { id: 'c2', teacherId: t1.id, type: 'group', title: 'Группа A2 · вечер', color: '#4f46e5', students: [s1.id, s2.id, s3.id], lessons: [{ id: 'l1', open: true, passed: null }, { id: 'l2', open: false, passed: null }], settings: { hideAnswers: false }, created: now };

  const gapEx = L1.sections[2].ex[1], essayEx = L1.sections[5].ex[1], selEx = L1.sections[2].ex[2];
  const answers = {};
  answers[`${s2.id}|c2|${gapEx.id}`] = { v: { g: { 0: 'is', 1: 'are', 2: 'are', 3: 'is', 4: 'is' } }, ok: false, tries: 1, items: [true, true, true, true, false], at: now - 3600e3 };
  answers[`${s2.id}|c2|${selEx.id}`] = { v: { g: { 0: 'Good morning', 1: 'Bye' } }, ok: true, tries: 1, items: [true, true], at: now - 3600e3 };
  answers[`${s2.id}|c2|${essayEx.id}`] = { v: { text: 'My name is Maria. I am from Almaty. I am a designer. I like coffee and music.' }, review: true, at: now - 3500e3 };

  return {
    v: 2,
    users: [t1, s1, s2, s3],
    materials: [m1],
    lessons: { l1: { ...L1, materialId: 'm1' }, l2: { ...L2, materialId: 'm1' }, l3: { ...L3, materialId: 'm1' } },
    classes: [c1, c2],
    answers, comments: {},
    events: [],
    words: { [s1.id]: [['take a risk', 'рискнуть'], ['give up', 'сдаться'], ['move abroad', 'переехать за границу'], ['afford', 'позволить себе'], ['suppose', 'предполагать'], ['imagine', 'представлять'], ['travel', 'путешествовать'], ['friend', 'друг']].map(([t, tr], i) => ({ id: uid('w'), term: t, tr, pic: '', lvl: 0, due: today(), added: now - i * 1000, lesson: null, lang: 'EN' })) },
    activity: {}, gameStats: {}, favGames: {}, notifications: { [t1.id]: [{ id: uid('n'), text: 'Мария Ким ответила на «Write about you»', link: '#/t/home?tab=answers', at: now - 3500e3, read: false }] }, prefs: {},
  };
}

/* ---------- auth ---------- */
const me = () => S.users.find(u => u.id === sessionStorage.getItem(SKEY)) || null;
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
  (S.notifications[userId] ||= []).unshift({ id: uid('n'), text, link, at: Date.now(), read: false });
  S.notifications[userId] = S.notifications[userId].slice(0, 40);
}

/* ---------- UI: modal, toast, menu ---------- */
function toast(msg, kind = '') {
  const t = document.createElement('div'); t.className = 'toast ' + kind; t.setAttribute('role', 'status');
  t.innerHTML = (kind === 'ok' ? I('circleCheck') : kind === 'err' ? I('alert') : I('info')) + `<span>${esc(msg)}</span>`;
  $('#toasts').appendChild(t); setTimeout(() => t.remove(), 2800);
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
  setTimeout(() => document.addEventListener('click', closeMenuOutside, { once: true }), 0);
}
function closeMenuOutside(e) { if (!e.target.closest('#ctx-menu')) closeMenu(); else document.addEventListener('click', closeMenuOutside, { once: true }); }
function closeMenu() { $('#ctx-menu')?.remove(); }
const sw = (on, act, data = '', label = '') => `<button class="switch ${on ? 'on' : ''}" data-act="${act}" ${data} role="switch" aria-checked="${on}" aria-label="${esc(label)}"></button>`;
function speak(text, lang = 'en-US') {
  try { const u = new SpeechSynthesisUtterance(text); u.lang = lang; u.rate = .92; speechSynthesis.cancel(); speechSynthesis.speak(u); } catch (e) { toast('Озвучка недоступна в этом браузере'); }
}
const emptyBox = (icon, title, text, extra = '') => `<div class="empty"><div class="ibox">${I(icon, 's24')}</div><h3>${esc(title)}</h3><p class="small">${esc(text)}</p>${extra}</div>`;
const crumbs = items => `<nav class="crumbs" aria-label="Навигация">${items.map((it, i) => i < items.length - 1 ? `<a href="${it[1]}">${i === 0 ? I('back', 's16') : ''}${esc(it[0])}</a><span class="sep">/</span>` : `<span>${esc(it[0])}</span>`).join('')}</nav>`;
const pageHead = (title, sub = '', actions = '', eyebrow = '') => `<div class="page-head"><div>${eyebrow ? `<div class="eyebrow mb-s">${eyebrow}</div>` : ''}<h1>${title}</h1>${sub ? `<p>${sub}</p>` : ''}</div>${actions ? `<div class="actions">${actions}</div>` : ''}</div>`;
