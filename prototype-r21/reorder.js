'use strict';
/* =========================================================
   Teacher: the order of lessons in a material and in a class, changed by dragging a row.
   Mouse: press anywhere on the row (not on a button) and move. Finger: hold the row a moment, then move;
   a quick swipe still scrolls the page. The other rows make room, the page scrolls by itself at the edges.
   Nothing is written until the row is dropped; then the new order is saved once.

   A list is <div class="sort-list" data-kind="mat|cls" data-id="...">, its children have data-key:
   "l:<lesson id>" for a lesson and "h:<lesson id>" for the heading of a class section. A heading keeps its place
   among the lessons, so a section begins with whatever lesson stands right after its heading.
   ========================================================= */
const LSORT_HOLD = 300, LSORT_EDGE = 90;
let lsort = null, lsortClickUntil = 0;

/* ---------- the data ---------- */
const lsortOwner = (kind, id) => kind === 'mat' ? matOf(id) : cls_(id);
function lsortKeys(kind, o) {
  if (kind === 'mat') return o.lessons.map(lid => 'l:' + lid);
  return o.lessons.flatMap(cl => stageMark(o, cl.id) === null ? ['l:' + cl.id] : ['h:' + cl.id, 'l:' + cl.id]);
}
// Writes an order of keys. Gives back the names of sections that have no lessons left.
function lsortWrite(kind, o, keys) {
  const ids = keys.filter(k => k[0] === 'l').map(k => k.slice(2));
  if (kind === 'mat') { o.lessons = ids; return []; }
  const byId = new Map(o.lessons.map(cl => [cl.id, cl])), stages = {}, lost = [];
  let mark = null;
  for (const k of keys) {
    const id = k.slice(2);
    if (k[0] === 'h') { if (mark !== null) lost.push(mark); mark = stageMark(o, id) || ''; }
    else if (mark !== null) { stages[id] = mark; mark = null; }
  }
  if (mark !== null) lost.push(mark);
  o.lessons = ids.map(id => byId.get(id));
  if (Object.keys(stages).length) o.stages = stages; else delete o.stages;
  return lost;
}
// Puts a lesson before another key (null: to the end) and saves. False when the order stays the same.
function lsortMove(kind, id, key, before) {
  const o = lsortOwner(kind, id); if (!o) return false;
  const old = lsortKeys(kind, o), keys = old.filter(k => k !== key);
  if (keys.length === old.length) return false;
  const at = before === null ? keys.length : keys.indexOf(before);
  if (at < 0) return false;
  keys.splice(at, 0, key);
  if (keys.join() === old.join()) return false;
  const lessons = o.lessons.slice(), stages = o.stages && { ...o.stages };
  const lost = lsortWrite(kind, o, keys), after = o.lessons.map(x => x.id || x).join();
  save();
  const undo = () => {
    const now = lsortOwner(kind, id);
    // The list may have changed since (a lesson added, another device): then the old order no longer fits.
    if (!now || now.lessons.map(x => x.id || x).join() !== after) { toast('Список уроков уже изменился, отменить нельзя', 'err'); return; }
    const current = new Map(now.lessons.map(x => [x.id || x, x]));
    now.lessons = lessons.map(x => current.get(x.id || x));
    if (kind === 'cls') { if (stages) now.stages = stages; else delete now.stages; }
    save(); render();
  };
  toast(lost.length ? lost[0] ? `Раздел «${lost[0]}» убран: в нём не осталось уроков` : 'Раздел убран: в нём не осталось уроков' : 'Порядок уроков изменён', lost.length ? '' : 'ok', { label: 'Отменить', fn: undo });
  return true;
}
// One step up (-1) or down (1), for the buttons and the menu. The heading at the very top stays there.
function lsortStep(kind, id, lid, dir) {
  const o = lsortOwner(kind, id); if (!o) return;
  const keys = lsortKeys(kind, o), i = keys.indexOf('l:' + lid), j = i + dir;
  if (i < 0 || !keys[j] || (j === 0 && keys[0][0] === 'h')) return;
  if (lsortMove(kind, id, keys[i], dir < 0 ? keys[j] : keys[i + 2] ?? null)) render();
}
const lsortCan = (kind, o, lid, dir) => { const keys = lsortKeys(kind, o), j = keys.indexOf('l:' + lid) + dir; return Boolean(keys[j]) && !(j === 0 && keys[0][0] === 'h'); };

/* ---------- dragging ---------- */
// The top of every row for an order of rows, from measured heights and the gaps between them.
function lsortTops(s, order) {
  const tops = new Map(); let y = 0;
  order.forEach((it, n) => { if (n) y += it.gap; tops.set(it, y); y += it.h; });
  return tops;
}
function lsortBegin(s) {
  const base = s.list.getBoundingClientRect().top;
  const rows = [...s.list.children].filter(el => el.dataset.key);
  s.items = rows.map((el, i) => {
    const r = el.getBoundingClientRect(), prev = i ? rows[i - 1].getBoundingClientRect().bottom : 0;
    return { el, key: el.dataset.key, top: r.top - base, h: r.height, gap: i ? r.top - prev : 8 };
  });
  s.me = s.items.find(it => it.el === s.row);
  s.rest = s.items.filter(it => it !== s.me);
  s.min = s.items[0].key[0] === 'h' ? 1 : 0;
  s.at = s.home = s.items.indexOf(s.me);
  s.compact = lsortTops(s, s.rest);
  s.on = true; s.startScroll = s.fromScroll ?? scrollY;
  try { s.row.setPointerCapture(s.id); } catch (e) { }
  document.body.classList.add('is-sorting'); s.list.classList.add('is-live'); s.row.classList.add('is-dragged');
  if (s.touch) navigator.vibrate?.(8);
  s.raf = requestAnimationFrame(() => lsortFrame(s));
}
function lsortPlace(s) {
  // The row stays inside its list: past the end it would make the page longer and the scrolling would never stop.
  const last = s.items.at(-1), far = last.top + last.h - s.me.h - s.me.top;
  const dy = Math.max(s.items[0].top - s.me.top, Math.min(far, s.y - s.y0 + scrollY - s.startScroll)), dx = s.touch ? 0 : Math.max(-40, Math.min(40, s.x - s.x0)), top = s.me.top + dy;
  s.row.style.transform = `translate(${dx}px, ${dy}px)`;
  const at = Math.max(s.min, s.rest.filter(it => s.compact.get(it) + it.h / 2 < top).length);
  if (at === s.at) return;
  s.at = at; lsortShift(s);
}
function lsortShift(s) {
  const order = s.rest.slice(); order.splice(s.at, 0, s.me);
  const tops = lsortTops(s, order);
  for (const it of s.rest) { const d = tops.get(it) - it.top; it.el.style.transform = d ? `translateY(${d}px)` : ''; }
  s.slot = tops.get(s.me) - s.me.top;
}
// Runs while a row is held: scrolls the page when the pointer is near the top or the bottom of the screen.
function lsortFrame(s) {
  if (lsort !== s || !s.on) return;
  if (!s.row.isConnected) { lsortStop(s); return; }   // the page was drawn again
  const up = ($('.top')?.getBoundingClientRect().bottom || 0) + LSORT_EDGE, nav = $('.bottom-nav'), low = innerHeight - (nav?.offsetHeight || 0) - LSORT_EDGE;
  const pull = s.y < up ? s.y - up : s.y > low ? s.y - low : 0;
  if (pull) scrollBy({ top: Math.sign(pull) * Math.min(22, 2 + Math.abs(pull) / 5), behavior: 'instant' });
  lsortPlace(s);
  s.raf = requestAnimationFrame(() => lsortFrame(s));
}
function lsortStop(s) {
  clearTimeout(s.timer); cancelAnimationFrame(s.raf);
  if (lsort === s) lsort = null;
  document.body.classList.remove('is-sorting'); s.list.classList.remove('is-live');
  s.row.classList.remove('is-dragged', 'is-landing');
  for (const it of s.items || []) it.el.style.transform = '';
}
function lsortEnd(cancel) {
  const s = lsort; if (!s || s.landing) return;
  if (!s.on) { clearTimeout(s.timer); lsort = null; return; }   // it was a click
  if (!cancel) lsortPlace(s);
  lsortClickUntil = Date.now() + 300;
  s.on = false; s.landing = true; cancelAnimationFrame(s.raf);
  if (cancel) { s.at = s.home; }
  lsortShift(s);
  s.row.classList.add('is-landing');
  s.row.style.transform = `translateY(${s.slot}px)`;
  setTimeout(() => {   // the row slides into its place, then the list is drawn with the new numbers
    const moved = !cancel && s.at !== s.home, before = s.rest[s.at]?.key ?? null, { kind, id } = s.list.dataset;
    lsortStop(s);
    if (moved && lsortMove(kind, id, s.me.key, before)) render();
  }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 170);
}
document.addEventListener('pointerdown', e => {
  if (lsort || e.button > 0 || e.isPrimary === false) return;
  const row = e.target.closest?.('.sort-list>.lesson-row');
  if (!row || e.target.closest('button,.btn,input,select,textarea') || row.parentElement.querySelectorAll(':scope>.lesson-row').length < 2) return;
  const touch = e.pointerType !== 'mouse';
  const s = lsort = { row, list: row.parentElement, id: e.pointerId, touch, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, fromScroll: scrollY, on: false };
  if (touch) s.timer = setTimeout(() => { if (lsort === s) lsortBegin(s); }, LSORT_HOLD);
});
document.addEventListener('pointermove', e => {
  const s = lsort; if (!s || e.pointerId !== s.id || s.landing) return;
  s.x = e.clientX; s.y = e.clientY;
  if (s.on) return;   // lsortFrame moves the row
  const far = Math.hypot(s.x - s.x0, s.y - s.y0);
  if (s.touch) { if (far > 8) lsortEnd(true); } else if (far > 5) lsortBegin(s);
});
document.addEventListener('pointerup', e => { if (lsort?.id === e.pointerId) { if (lsort.on) { lsort.x = e.clientX; lsort.y = e.clientY; } lsortEnd(false); } });
document.addEventListener('pointercancel', e => { if (lsort?.id === e.pointerId) lsortEnd(true); });
// While a row is held on a phone the page must not scroll under the finger.
document.addEventListener('touchmove', e => { if (lsort?.on) e.preventDefault(); }, { passive: false });
document.addEventListener('contextmenu', e => { if (lsort?.touch) e.preventDefault(); });
document.addEventListener('dragstart', e => { if (e.target.closest?.('.sort-list')) e.preventDefault(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && lsort?.on) { e.stopPropagation(); lsortEnd(true); } }, true);
window.addEventListener('blur', () => lsortEnd(true));
window.addEventListener('hashchange', () => { if (lsort) lsortStop(lsort); });
// Letting a row go over the name of a lesson must not open the lesson.
document.addEventListener('click', e => { if (Date.now() < lsortClickUntil && e.target.closest?.('.sort-list')) { e.stopPropagation(); e.preventDefault(); } }, true);

const SORTACT = {
  'les-move': el => {
    const { m, l, d } = el.dataset;
    lsortStep('mat', m, l, +d);
    // Keep the focus on the same button, so the lesson can be moved several steps from the keyboard.
    const row = $(`.sort-list>[data-key="${CSS.escape('l:' + l)}"]`);
    (row?.querySelector(`[data-act="les-move"][data-d="${d}"]:enabled`) || row?.querySelector('[data-act="les-move"]:enabled'))?.focus();
  },
};
