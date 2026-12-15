'use strict';
/* =========================================================
   «Мой путь»: the student's way through one class as streets of winter New York.
   A stage (classPath in teacher.js) = one district. A street is put together from picture pieces
   (media/ui/path, sizes in STREET): city, rows of street things, square. So it gets longer or
   shorter with the number of lessons in the stage. d = computer pieces, p = phone pieces.
   ========================================================= */
const STREET = {
  manhattan: { name: 'Manhattan', d: { city: 455, a: 383, x: 372, b: 276, end: 372 }, p: { city: 556, a: 478, x: 472, b: 352, end: 424 } },
  park: { name: 'Central Park', d: { city: 445, a: 293, b: 328, end: 376 }, p: { city: 528, a: 454, b: 410, end: 424 } },
  brooklyn: { name: 'Brooklyn', d: { city: 478, a: 380, x: 366, b: 236, end: 376 }, p: { city: 584, a: 418, x: 410, b: 398, end: 426 } },
  times: { name: 'Times Square', d: { city: 472, a: 340, b: 276, end: 376 }, p: { city: 546, a: 462, b: 392, end: 462 } },
};
const STREET_TOUR = ['manhattan', 'park', 'brooklyn'];   // repeats for long classes; the last stage is always Times Square
const STREET_SOFT = 36;                                  // every piece but the city starts with this many soft rows
// Distances in picture pixels: city to the first button, between buttons, last button to the end, room for the lesson card.
const STREET_KIND = {
  d: { w: 1122, first: 88, step: 172, gap: 235, tail: 172, card: 0, cardLast: 172, slack: 60 },
  p: { w: 887, first: 135, step: 285, gap: 400, tail: 262, card: 500, cardLast: 735, slack: 0 },
};
const stagePlace = (n, count) => count > 1 && n === count ? 'times' : STREET_TOUR[(n - 1) % STREET_TOUR.length];

// Pieces of one street and the height of every lesson button, in picture pixels.
function streetPlan(place, count, nowAt, kind) {
  const k = STREET_KIND[kind], own = STREET[place][kind];
  const extra = nowAt >= 0 && nowAt < count - 1 ? k.card : 0, tail = nowAt === count - 1 ? k.cardLast : k.tail;
  const need = own.city + k.first + (count - 1) * k.step + extra + tail - (count > 2 ? k.slack : 0);
  // Rows taken from other districts, so a long street does not repeat itself.
  const bs = ['times', 'park', 'brooklyn'].filter(x => x !== place), xs = ['brooklyn', 'manhattan'].filter(x => x !== place);
  const size = list => list.reduce((n, [pl, pc]) => n + STREET[pl][kind][pc], 0);
  let rows = [];
  while (own.city + own.end + size(rows) < need) {
    if (!rows.length) rows = [[place, 'a']];
    else if (rows.length === 1) rows.push([place, 'b']);
    else { const i = rows.length - 2; rows.splice(-1, 0, i % 2 ? [xs[(i >> 1) % xs.length], 'x'] : [bs[(i >> 1) % bs.length], 'b']); }
  }
  const pieces = [[place, 'city'], ...rows, [place, 'end']], h = size(pieces);
  const last = h - tail, room = last - extra - own.city - k.first, step = count > 1 ? Math.min(k.gap, room / (count - 1)) : 0;
  const ys = Array.from({ length: count }, (_, i) => last - (count - 1 - i) * step - (nowAt >= 0 && i <= nowAt ? extra : 0));
  let y = 0;
  const bg = pieces.map(([pl, pc]) => {
    const soft = pc === 'city' ? 0 : STREET_SOFT, hh = STREET[pl][kind][pc], top = y - soft; y += hh;
    return `<i style="top:${(top / h * 100).toFixed(3)}%;height:${((hh + soft) / h * 100).toFixed(3)}%;background-image:url(media/ui/path/${pl}-${kind}-${pc}.webp)"></i>`;
  }).join('');
  return { h, w: k.w, ys, bg };
}
function streetXs(count, nowAt, kind) {
  const side = kind === 'd' ? [50, 58, 46, 55, 49, 42, 52, 60] : [39, 62];
  return Array.from({ length: count }, (_, i) => kind === 'p' && i === nowAt ? 60 : i === count - 1 ? 50 : i === nowAt ? Math.min(side[i % side.length], 50) : side[i % side.length]);
}

const SNOW_CAP = '<svg class="pb-snow" viewBox="0 0 82 30" aria-hidden="true"><path d="M1 21C4 8 21 1 41 1s37 7 40 20c-1 6-7 6-9 1-3-5-8-4-10 1-2 6-8 6-10 0-3-5-9-5-12-1-3 5-8 4-10-1-3-5-9-4-11 1-2 7-9 7-11 1-2-4-6 3-7-2z" fill="#fff"/><path d="M12 13C19 6 30 4 41 4" fill="none" stroke="#E3DAF7" stroke-width="2.5" stroke-linecap="round"/></svg>';
const PAW = '<svg viewBox="0 0 22 22" aria-hidden="true"><ellipse cx="11" cy="14.5" rx="5" ry="4.2"/><ellipse cx="4.6" cy="10" rx="2" ry="2.7"/><ellipse cx="8.8" cy="6.2" rx="2" ry="2.7"/><ellipse cx="13.6" cy="6.2" rx="2" ry="2.7"/><ellipse cx="17.6" cy="10" rx="2" ry="2.7"/></svg>';

const pathHref = (c, x, u) => `#/s/lesson/${c.id}/${x.cl.id}${x.status === 'now' && x.stats?.done ? `?s=${nextLessonSection(x.l, u.id, c.id)}` : ''}`;
function pathWhyClosed(c, x, u) {
  const gate = x.status === 'locked' ? gateLesson(c, x.cl, u.id) : null;
  return gate ? `Откроется после урока «${lessonTitle(gate)}»` : x.status === 'locked' ? 'Откроется позже' : 'Учитель откроет позже';
}

/* One open stage: the street with its lesson buttons. */
function streetView(c, p, s, u) {
  const items = s.items, count = items.length, stages = p.stages.length, place = stagePlace(s.n, stages);
  const now = items.findIndex(x => x.status === 'now');
  const D = streetPlan(place, count, now, 'd'), P = streetPlan(place, count, now, 'p');
  const xd = streetXs(count, now, 'd'), xp = streetXs(count, now, 'p');
  const at = (dx, dy, px, py, more = '') => `style="--x:${dx.toFixed(2)}%;--y:${(dy / D.h * 100).toFixed(3)}%;--xp:${px.toFixed(2)}%;--yp:${(py / P.h * 100).toFixed(3)}%${more}"`;
  const spot = i => at(xd[i], D.ys[i], xp[i], P.ys[i]);
  // Three paw prints between two buttons: left, right, left, turned along the way.
  const print = (xs, pl, i, n) => {
    const t = .4 + n * .1, x1 = xs[i] / 100 * pl.w, x2 = xs[i + 1] / 100 * pl.w, dx = x2 - x1, dy = pl.ys[i + 1] - pl.ys[i], len = Math.hypot(dx, dy) || 1, off = n % 2 ? 11 : -11;
    return [(x1 + dx * t - dy / len * off) / pl.w * 100, pl.ys[i] + dy * t + dx / len * off, Math.atan2(dy, dx) * 180 / Math.PI + 90];
  };
  const paws = items.slice(1).map((_, i) => [0, 1, 2].map(n => {
    const a = print(xd, D, i, n), b = print(xp, P, i, n);
    return `<span class="paw ${items[i].done ? 'on' : ''} ${i === now ? 'under-card' : ''}" ${at(a[0], a[1], b[0], b[1], `;--r:${a[2].toFixed(0)}deg;--rp:${b[2].toFixed(0)}deg`)}>${PAW}</span>`;
  }).join('')).join('');
  const buttons = items.map((x, i) => {
    const cup = x.final, open = x.l && ['done', 'now', 'open'].includes(x.status), name = esc(lessonTitle(x.cl));
    const icon = cup ? 'trophy' : x.status === 'done' ? 'check' : x.status === 'now' ? 'play' : x.status === 'open' ? 'bookOpen' : 'lock';
    const why = x.status === 'done' ? (x.f?.used ? `Пройден · итоговый тест ${x.f.best} из ${x.f.total}` : 'Пройден') : x.status === 'now' ? 'Сейчас здесь' : x.status === 'open' ? 'Открыт' : pathWhyClosed(c, x, u);
    const cls = `path-btn is-${x.status} ${cup ? 'is-cup' : ''}`;
    const face = `<span class="pb-face">${I(icon)}</span>${SNOW_CAP}<span class="sr">${s.from + i + 1}. ${name}. </span><span class="sr">${esc(why)}</span>`;
    const btn = open ? `<a class="${cls}" href="${pathHref(c, x, u)}" ${x.status === 'now' ? 'aria-current="step"' : ''}>${face}</a>`
      : `<button type="button" class="${cls}" data-act="path-closed" data-t="${esc(why)}">${face}</button>`;
    const side = i === count - 1 ? 'below' : xp[i] > 50 ? 'left' : '';
    const label = x.status === 'now' ? '' : `<span class="path-label ${side}" aria-hidden="true"><span>${name}</span>${cup && x.f && !x.done ? `<small>Нужно ${x.f.pass} из ${x.f.total}</small>` : ''}</span>`;
    return `<div class="path-spot ${x.status === 'now' ? 'is-now' : ''}" ${spot(i)}>${btn}${label}</div>`;
  }).join('');
  let guide = '';
  if (now >= 0) guide = `${pathCard(c, items[now], u, spot(now))}<img class="path-lion" src="media/ui/path/lion-point.webp" width="395" height="520" alt="" ${spot(now)}>`;
  else if (s.done) { const win = p.finished && s.n === stages; guide = `<img class="path-lion is-glad ${win ? 'is-winner' : ''}" src="media/ui/path/lion-${win ? 'cup' : 'jump'}.webp" alt="" ${spot(count - 1)}>`; }
  return `<div class="street" id="stage-${s.n}" style="--ar:${D.w}/${Math.round(D.h)};--arp:${P.w}/${Math.round(P.h)}"><div class="street-bg d" aria-hidden="true">${D.bg}</div><div class="street-bg p" aria-hidden="true">${P.bg}</div>${paws}${buttons}${guide}</div>`;
}
// The white card of the lesson the student is on: as many strips as the lesson has sections with tasks.
function pathCard(c, x, u, style) {
  const secs = (x.l?.sections || []).filter(sec => sec.ex.some(e => graded(e) && !e.hidden));
  const bySec = secs.length && !isCold(c.id, x.cl.id), ready = bySec ? secs.map(sec => sectionDone(sec, u.id, c.id)) : [];
  const strips = bySec ? `<div class="path-secs" aria-hidden="true">${ready.map(ok => `<i class="${ok ? 'on' : ''}"></i>`).join('')}</div>`
    : x.stats?.total ? `<div class="bar"><i style="width:${x.stats.pct}%"></i></div>` : '';
  const text = x.f?.out ? 'Попытки теста закончились — обратитесь к преподавателю' : bySec ? `Готово разделов: ${ready.filter(Boolean).length} из ${secs.length}`
    : x.stats?.total ? `Готово заданий: ${x.stats.done} из ${x.stats.total}` : 'Можно начинать';
  return `<div class="path-card" ${style}><b class="path-card-name">${esc(lessonTitle(x.cl))}</b>${strips}<span class="small muted">${text}</span><a class="btn primary" href="${pathHref(c, x, u)}">${x.stats?.done ? 'Продолжить' : 'Начать'}</a></div>`;
}

/* Page state: which stage is open (null: the current one, 0: none) and whether the long path is unfolded. */
const PUI = { cid: '', open: null, all: false, jump: false };
function stageBar(s, count, open) {
  const place = stagePlace(s.n, count), ready = s.items.filter(x => x.done).length, now = s.items.some(x => x.status === 'now');
  const title = s.name ? `<b translate="no">${esc(s.name)}</b>` : `<b>${s.items.length > 1 ? `Уроки ${s.from + 1}–${s.from + s.items.length}` : `Урок ${s.from + 1}`}</b>`;
  return `<button type="button" class="stage-bar ${open ? 'is-open' : s.done ? 'is-done' : now ? 'is-current' : ''}" data-act="path-stage" data-n="${s.n}" aria-expanded="${open}">
    ${open ? '' : `<span class="stage-pic" aria-hidden="true" style="background-image:url(media/ui/path/${place}-bar.webp)"></span>`}
    <span class="stage-n">${s.done ? I('check', 's20') : s.n}</span>
    <span class="stage-text"><span><span>${s.n} этап</span> · <span translate="no">${STREET[place].name}</span></span>${title}</span>
    <span class="stage-count"><span>${ready} / ${s.items.length}</span>${I(open ? 'up' : 'down', 's16')}</span></button>`;
}
// The class for #/s/path without an id: the last one looked at, or the one the student is busy with.
function pathClass(u) {
  const list = myClasses(u).map(c => ({ c, p: classPath(c, u.id) })).filter(x => x.p.total);
  return (list.find(x => x.c.id === PUI.cid) || list.find(x => x.p.now && !x.p.finished) || list.find(x => !x.p.finished) || list[0])?.c;
}
function viewSPath(cid) {
  const u = me(), c = cid ? cls_(cid) : pathClass(u), none = emptyBox('book', 'Уроков пока нет', 'Преподаватель добавит уроки, и путь появится здесь.');
  if (!cid && !c) return pageHead('Мой путь', '') + none;
  if (!c || !c.students.includes(u.id)) return emptyBox('inbox', 'Класс не найден', 'Возможно, вас убрали из класса.', '<a class="btn mt" href="#/s/home">На главную</a>');
  const p = classPath(c, u.id), pct = p.total ? Math.round(p.done / p.total * 100) : 0, count = p.stages.length;
  const cur = p.stages.find(s => s.items.includes(p.now)) || p.stages.find(s => !s.done) || p.stages[count - 1];
  if (PUI.cid !== c.id) Object.assign(PUI, { cid: c.id, open: null, all: false, jump: true });
  if (PUI.open > count) PUI.open = null;
  const openN = PUI.open ?? cur?.n, others = myClasses(u).filter(x => x.lessons.length);
  const tabs = others.length > 1 ? `<nav class="path-classes" aria-label="Классы">${others.map(x => `<a class="btn sm ${x.id === c.id ? 'primary' : ''}" href="#/s/path/${x.id}" ${x.id === c.id ? 'aria-current="page"' : ''} translate="no">${esc(x.title)}</a>`).join('')}</nav>` : '';
  // A long class: the passed stages become one line, then the current stage with the next two, then one more line.
  const near = s => count <= 6 || PUI.all || s.n === openN || (s.n >= cur.n && s.n <= cur.n + 2);
  const before = p.stages.filter(s => !near(s) && s.n < cur.n), after = p.stages.filter(s => !near(s) && s.n > cur.n);
  const fold = (list, text, icon) => list.length ? `<button type="button" class="stage-fold" data-act="path-all">${I(icon, 's20')}<span>${text}: ${list.length}</span><b>Показать</b></button>` : '';
  const path = `${fold(before, before.every(s => s.done) ? 'Пройденные этапы' : 'Предыдущие этапы', 'check')}${p.stages.filter(near).map(s => `<section class="stage">${stageBar(s, count, s.n === openN)}${s.n === openN ? streetView(c, p, s, u) : ''}</section>`).join('')}${fold(after, 'Следующие этапы', 'down')}${count > 6 && PUI.all ? '<button type="button" class="btn path-less" data-act="path-all">Свернуть путь</button>' : ''}`;
  const badges = stampCard(c, u.id, p);
  return `<div class="path-page"><div class="path-head"><div class="grow"><h1>Мой путь</h1><p class="muted" translate="no">${esc(c.title)}</p></div>
      <div class="path-sum"><span class="b">${p.finished ? 'Класс окончен — поздравляем!' : `Пройдено уроков: ${p.done} из ${p.total}`}</span><div class="bar" role="progressbar" aria-label="Пройдено уроков" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><i style="width:${pct}%"></i></div></div></div>
    ${tabs}${p.total ? `<div class="path-stages">${path}</div>` : none}
    ${badges}</div>`;
}
/* ---------- achievements: postage stamps on an old envelope (media/ui/stamps) ----------
   A received stamp is in colour, the others are pale ink. A stamp the student has not seen yet
   is put on the paper with a small knock, once (the seen ones are kept in the browser). */
const AIRMAIL = '<svg class="airmail-plane" viewBox="0 0 64 24" aria-hidden="true"><path d="M2 13.5 22 12 30 2h5l-4 10 17-1 5-5h4l-2 7 2 6h-4l-5-5-17 1 4 9h-5l-8-9-20-1.5Z"/></svg>';
function stampCard(c, sid, p) {
  const list = pathAchievements(c, sid, p), got = list.filter(x => x[2]).length;
  const key = `levelline:stamps:${sid}`, seen = new Set((localStorage.getItem(key) || '').split(',').filter(Boolean));
  const fresh = list.filter(x => x[2] && !seen.has(x[0])).map(x => x[0]);
  if (fresh.length) { try { localStorage.setItem(key, [...seen, ...fresh].join(',')); } catch {} }
  const stamps = list.map(([pic, name, on, prog], i) => `<li class="stamp ${on ? 'on' : ''} ${fresh.includes(pic) ? 'is-new' : ''}" style="--i:${i}">
      <span class="stamp-pic"><img src="media/ui/stamps/${pic}${on ? '' : '-pale'}.webp" alt="" loading="lazy" draggable="false"></span>
      <span class="stamp-name">${name}</span>
      <span class="stamp-state">${on ? `${I('check', 's16')} Получено` : prog ? prog : `${I('lock', 's16')} Закрыто`}</span></li>`).join('');
  return `<section class="stamps" aria-labelledby="stamps-title"><div class="stamps-head"><h2 id="stamps-title">Достижения</h2><span class="stamps-count">${got} / ${list.length}</span>
      <span class="stamps-brand" aria-hidden="true"><i class="airmail-bar"></i>${AIRMAIL}<b translate="no">AMERICAN DREAM</b></span></div>
    <ul class="stamps-row">${stamps}</ul></section>`;
}
// The first look at a class: if the card of the current lesson is below the screen, go to it.
function pathAfter() {
  if (!PUI.jump) return;
  PUI.jump = false;
  requestAnimationFrame(() => {   // after render() has put a new page at its top
    const card = $('.path-card'); if (!card) return;
    const under = card.getBoundingClientRect().bottom - (innerHeight - ($('.bottom-nav')?.offsetHeight || 0) - 16);
    if (under > 0) scrollBy(0, Math.round(under));
  });
}
const PATHACT = {
  'path-stage': el => {
    const n = Number(el.dataset.n), open = el.getAttribute('aria-expanded') === 'true', top = el.getBoundingClientRect().top;
    PUI.open = open ? 0 : n; render();
    const bar = $(`.stage-bar[data-n="${n}"]`); if (!bar) return;
    bar.focus({ preventScroll: true }); scrollBy(0, bar.getBoundingClientRect().top - top);
  },
  'path-all': () => { const y = scrollY; PUI.all = !PUI.all; render(); scrollTo(0, PUI.all ? y : 0); },
  'path-closed': el => toast(tr(el.dataset.t)),
};
