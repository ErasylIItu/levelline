'use strict';
/* =========================================================
   «Мой путь»: the student's way through one class as winter streets of twelve places.
   A stage (classPath in teacher.js) = one place. A street is put together from picture pieces
   (media/ui/path, sizes in STREET) that lie on plain snow: city, up to three rows of street things
   (a, x, b), the end scene. A place shows only its own things: a longer street gets more snow
   between the rows, never rows of another place. d = computer pieces, p = phone pieces.
   The edges of a, x, b and end go around the things and are soft: file = height + STREET_CUT rows at
   every inner edge. pic: file name when it is not the key. tie: rows a and x may not be moved apart.
   ========================================================= */
const STREET = {
  manhattan: { name: 'Manhattan', pic: 'manhattan-st', d: { city: 455, a: 361, b: 280, end: 390 }, p: { city: 556, a: 456, b: 360, end: 438 } },
  harvard: { name: 'Harvard', d: { city: 440, a: 288, x: 240, b: 312, end: 359 }, p: { city: 480, a: 228, x: 300, b: 312, end: 454 } },
  london: { name: 'London', d: { city: 440, a: 252, x: 272, b: 364, end: 311 }, p: { city: 480, a: 208, x: 300, b: 376, end: 410 } },
  park: { name: 'Central Park', pic: 'park-st', d: { city: 445, a: 275, b: 328, end: 394 }, p: { city: 528, a: 436, b: 408, end: 444 } },
  chicago: { name: 'Chicago', d: { city: 440, a: 224, x: 324, b: 352, end: 298 }, p: { city: 480, a: 200, x: 340, b: 328, end: 426 } },
  oxford: { name: 'Oxford', tie: true, d: { city: 440, a: 248, x: 300, b: 292, end: 359 }, p: { city: 480, a: 200, x: 332, b: 328, end: 434 } },
  sanfrancisco: { name: 'San Francisco', d: { city: 440, a: 264, x: 288, b: 328, end: 319 }, p: { city: 480, a: 200, x: 292, b: 280, end: 522 } },
  brooklyn: { name: 'Brooklyn', pic: 'brooklyn-st', d: { city: 478, a: 358, b: 236, end: 398 }, p: { city: 584, a: 400, b: 396, end: 446 } },
  edinburgh: { name: 'Edinburgh', d: { city: 440, a: 228, x: 296, b: 260, end: 373 }, p: { city: 480, a: 204, x: 352, b: 340, end: 398 } },
  washington: { name: 'Washington', d: { city: 440, a: 232, x: 296, b: 356, end: 314 }, p: { city: 480, a: 200, x: 292, b: 368, end: 434 } },
  toronto: { name: 'Toronto', d: { city: 440, a: 208, x: 344, b: 320, end: 326 }, p: { city: 480, a: 200, x: 316, b: 316, end: 462 } },
  times: { name: 'Times Square', pic: 'times-st', d: { city: 472, a: 320, b: 276, end: 396 }, p: { city: 546, a: 438, b: 396, end: 482 } },
};
// The order of the places; repeats for classes of more than twelve stages. The last stage is always Times Square.
const STREET_TOUR = ['manhattan', 'harvard', 'london', 'park', 'chicago', 'oxford', 'sanfrancisco', 'brooklyn', 'edinburgh', 'washington', 'toronto'];
const STREET_CUT = 126;
const STREET_SNOW = { d: 516, p: 566 };   // height of the snow picture that repeats under the pieces
// Distances in picture pixels: city to the first button, between buttons, last button to the end, room for the lesson card,
// the most snow between two rows (a street that needs more shows its own rows once again, mirrored).
const STREET_KIND = {
  d: { w: 1122, first: 88, step: 172, gap: 235, tail: 172, card: 0, cardLast: 172, slack: 60, snow: 700 },
  p: { w: 887, first: 135, step: 285, gap: 400, tail: 262, card: 500, cardLast: 735, slack: 0, snow: 900 },
};
const stagePlace = (n, count) => count > 1 && n === count ? 'times' : STREET_TOUR[(n - 1) % STREET_TOUR.length];

// Pieces of one street and the height of every lesson button, in picture pixels.
function streetPlan(place, count, nowAt, kind) {
  const k = STREET_KIND[kind], pl = STREET[place], own = pl[kind];
  const extra = nowAt >= 0 && nowAt < count - 1 ? k.card : 0, tail = nowAt === count - 1 ? k.cardLast : k.tail;
  const need = own.city + k.first + (count - 1) * k.step + extra + tail - (count > 2 ? k.slack : 0);
  const all = ['a', 'x', 'b'].filter(pc => own[pc]), rows = [];
  const short = () => need - own.city - own.end - rows.reduce((n, r) => n + own[r.pc], 0);
  // Places for more snow: after every row (but not between the two tied ones).
  const joint = r => !(pl.tie && r.pc === 'a');
  const joints = () => rows.filter(joint).length;
  // Row a always stays right under the city: the tops of its things are in the city picture.
  while (short() > 0 && rows.length < all.length || !rows.length) rows.push({ pc: all[rows.length] });
  // A very long street (a section of about 18 lessons made by the teacher) shows its rows again, every second time mirrored.
  for (let turn = 1; joints() && short() > joints() * k.snow; turn++) all.slice(1).forEach(pc => rows.push({ pc, flip: turn % 2 === 1 }));
  const snow = joints() ? Math.max(0, short()) / joints() : 0;
  const pieces = [{ pc: 'city' }, ...rows, { pc: 'end' }], h = own.city + own.end + rows.reduce((n, r) => n + own[r.pc], 0) + snow * joints();
  const last = h - tail, room = last - extra - own.city - k.first, step = count > 1 ? Math.min(k.gap, room / (count - 1)) : 0;
  const ys = Array.from({ length: count }, (_, i) => last - (count - 1 - i) * step - (nowAt >= 0 && i <= nowAt ? extra : 0));
  const pct = n => (n / h * 100).toFixed(3);
  let y = 0;
  const bg = pieces.map(r => {
    const row = r.pc !== 'city' && r.pc !== 'end', up = r.pc === 'city' ? 0 : STREET_CUT, top = y - up;
    y += own[r.pc] + (row && joint(r) ? snow : 0);
    return `<i style="top:${pct(top)}%;height:${pct(own[r.pc] + up + (row ? STREET_CUT : 0))}%;background-image:url(media/ui/path/${pl.pic || place}-${kind}-${r.pc}.webp)${r.flip ? ';transform:scaleX(-1)' : ''}"></i>`;
  }).join('');
  const ground = `<i class="snow" style="background-image:url(media/ui/path/snow-${kind}.webp);background-size:100% ${pct(STREET_SNOW[kind])}%"></i>`;
  return { h, w: k.w, ys, bg: ground + bg };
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
  const need = classNeed(c), s = gate && scoreOf(c, gate, u.id);
  if (gate && need && s?.[1] && s[0] * 100 < need * s[1] && !lessonPassedBy(c, gate, u.id)) return `Нужно ${need}% в уроке «${lessonTitle(gate)}», сейчас ${scorePct(s)}%`;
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
  const text = x.f?.used && !x.f.passed ? `Итоговый тест не сдан: ${x.f.best} из ${x.f.total}, нужно ${x.f.pass}` : classNeed(c) && x.cl.score?.[0] ? `Результат ${scorePct(x.cl.score)}%, нужно ${classNeed(c)}%` : bySec ? `Готово разделов: ${ready.filter(Boolean).length} из ${secs.length}`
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
  if (!c || !c.students.includes(u.id)) return emptyBox('inbox', 'Группа не найдена', 'Возможно, вас убрали из группы.', '<a class="btn mt" href="#/s/home">На главную</a>');
  const p = classPath(c, u.id), pct = p.total ? Math.round(p.done / p.total * 100) : 0, count = p.stages.length;
  const cur = p.stages.find(s => s.items.includes(p.now)) || p.stages.find(s => !s.done) || p.stages[count - 1];
  if (PUI.cid !== c.id) Object.assign(PUI, { cid: c.id, open: null, all: false, jump: true });
  if (PUI.open > count) PUI.open = null;
  const openN = PUI.open ?? cur?.n, others = myClasses(u).filter(x => x.lessons.length);
  const tabs = others.length > 1 ? `<nav class="path-classes" aria-label="Группы">${others.map(x => `<a class="btn sm ${x.id === c.id ? 'primary' : ''}" href="#/s/path/${x.id}" ${x.id === c.id ? 'aria-current="page"' : ''} translate="no">${esc(x.title)}</a>`).join('')}</nav>` : '';
  // A long class: the passed stages become one line, then the current stage with the next two, then one more line.
  const near = s => count <= 6 || PUI.all || s.n === openN || (s.n >= cur.n && s.n <= cur.n + 2);
  const before = p.stages.filter(s => !near(s) && s.n < cur.n), after = p.stages.filter(s => !near(s) && s.n > cur.n);
  const fold = (list, text, icon) => list.length ? `<button type="button" class="stage-fold" data-act="path-all">${I(icon, 's20')}<span>${text}: ${list.length}</span><b>Показать</b></button>` : '';
  const path = `${fold(before, before.every(s => s.done) ? 'Пройденные этапы' : 'Предыдущие этапы', 'check')}${p.stages.filter(near).map(s => `<section class="stage">${stageBar(s, count, s.n === openN)}${s.n === openN ? streetView(c, p, s, u) : ''}</section>`).join('')}${fold(after, 'Следующие этапы', 'down')}${count > 6 && PUI.all ? '<button type="button" class="btn path-less" data-act="path-all">Свернуть путь</button>' : ''}`;
  const badges = stampCard(c, u.id, p);
  return `<div class="path-page"><div class="path-head"><div class="grow"><h1>Мой путь</h1><p class="muted" translate="no">${esc(c.title)}</p></div>
      <div class="path-sum"><span class="b">${p.finished ? 'Курс пройден — поздравляем!' : `Пройдено уроков: ${p.done} из ${p.total}`}</span><div class="bar" role="progressbar" aria-label="Пройдено уроков" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><i style="width:${pct}%"></i></div></div></div>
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
