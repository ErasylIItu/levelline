'use strict';
/* =========================================================
   The lion: sits with a book in a student's lesson and celebrates when the lesson is finished.
   Made of picture layers (media/ui/lion: tail, body, head) with drawn eyes on top, no 3D.
   He looks at the cursor (on a phone: at the last touch), blinks, reads when nobody moves,
   is glad when he is pressed and when a task is done. Coordinates: the 1025 x 1228 picture.
   ========================================================= */
const LION_WORDS = ['Я рядом!', 'Всё получится!', 'Ещё немного!', 'Так держать!'];
const LION = { x: 0, y: 0, tx: 0, ty: .75, raf: 0, idle: 0, word: 0, key: '', done: 0, glad: 0 };
const EYE = 'M326 376C326 339 352 307 391 307C426 307 447 343 447 373C447 395 441 406 431 411C413 419 379 418 352 409C335 402 326 393 326 376Z';

// Eyes: white, iris, the shadow of the lid, the line of lashes, then both lids (a picture of his own fur) for blinking and smiling.
function lionEyes(id) {
  const eye = flip => `<g ${flip ? 'transform="matrix(-1 0 0 1 993 0)"' : ''}><path d="${EYE}" fill="url(#${id}w)"/><g clip-path="url(#${id}c)">
      <g class="lion-iris"><g ${flip ? 'transform="matrix(-1 0 0 1 776 0)"' : ''}><circle cx="388" cy="366" r="48" fill="#2A0E04"/><circle cx="388" cy="366" r="44.5" fill="url(#${id}i)"/><circle cx="388" cy="366" r="29" fill="#160602"/><circle cx="404" cy="346" r="11.5" fill="#fff"/><circle cx="373" cy="386" r="5" fill="#fff" opacity=".55"/></g></g>
      <path d="M318 300H456V338C430 318 350 318 318 350Z" fill="#3B1B10" opacity=".2"/></g>
    <path d="M325 384C322 340 350 305 391 305C428 305 450 342 448 378" fill="none" stroke="#2A0E06" stroke-width="7" stroke-linecap="round"/></g>`;
  return `<svg class="lion-eyes" viewBox="0 0 1025 1228" aria-hidden="true"><defs><clipPath id="${id}c"><path d="${EYE}"/></clipPath>
    <linearGradient id="${id}w" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#D9CFCB"/><stop offset=".45" stop-color="#FBF7F4"/><stop offset="1" stop-color="#EDE3DE"/></linearGradient>
    <radialGradient id="${id}i" cx=".5" cy=".86" r=".95"><stop offset="0" stop-color="#FFC62B"/><stop offset=".3" stop-color="#F29A12"/><stop offset=".62" stop-color="#B55A0B"/><stop offset="1" stop-color="#6E2C08"/></radialGradient></defs>${eye(false)}${eye(true)}
    <g class="lion-lid"><image href="media/ui/lion/lids.webp" x="290" y="270" width="413" height="170" preserveAspectRatio="none"/><path class="lion-shut" d="M326 388Q390 428 449 388M544 388Q603 428 667 388"/><path class="lion-smile" d="M326 396Q388 326 449 396M544 396Q605 326 667 396"/></g></svg>`;
}
const lionPic = (n, cls = '') => `<img class="${cls}" src="media/ui/lion/${n}.webp" width="560" height="671" alt="" draggable="false">`;
const lionHead = id => `<span class="lion-head">${lionPic('head')}${lionEyes(id)}</span>`;
// The whole lion for the side of the lesson, and only his head for the top bar on phones.
const lionSeat = () => `<div class="lion-seat"><span class="lion-say" role="status" hidden></span><button type="button" class="lion" data-act="lion" aria-label="Львёнок">${lionPic('tail', 'lion-tail')}${lionPic('body')}${lionHead('lnA')}</button></div>`;
const lionMini = () => `<div class="lion-corner"><button type="button" class="lion-mini" data-act="lion" aria-label="Львёнок">${lionHead('lnB')}</button><span class="lion-say" role="status" hidden></span></div>`;

/* ---------- where he looks ---------- */
const lionShown = () => $$('.lion,.lion-mini').find(el => el.offsetParent);
function lionLook(x, y) {
  const el = lionShown(); if (!el) return;
  const r = $('.lion-head', el).getBoundingClientRect(), dx = x - (r.left + r.width / 2), dy = y - (r.top + r.height * .3);
  const far = Math.hypot(dx, dy) || 1, pull = Math.min(1, far / 220);
  lionAim(dx / far * pull, dy / far * pull);
  clearTimeout(LION.idle); LION.idle = setTimeout(() => lionAim(0, .75), 5000);   // nobody moves: back to the book
}
function lionAim(x, y) { LION.tx = x; LION.ty = y; if (!LION.raf) LION.raf = requestAnimationFrame(lionStep); }
function lionStep() {
  LION.raf = 0;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches, k = still ? 1 : .16;
  LION.x += (LION.tx - LION.x) * k; LION.y += (LION.ty - LION.y) * k;
  lionSet();
  if (Math.abs(LION.tx - LION.x) + Math.abs(LION.ty - LION.y) > .004 && lionShown()) LION.raf = requestAnimationFrame(lionStep);
}
function lionSet() { for (const el of $$('.lion,.lion-mini')) { el.style.setProperty('--gx', LION.x.toFixed(3)); el.style.setProperty('--gy', LION.y.toFixed(3)); } }
addEventListener('pointermove', e => { if (e.pointerType !== 'touch') lionLook(e.clientX, e.clientY); }, { passive: true });
addEventListener('pointerdown', e => lionLook(e.clientX, e.clientY), { passive: true });

/* ---------- when he is glad ---------- */
function lionGlad(text) {
  const el = lionShown(); if (!el) return;
  const say = $('.lion-say', el.parentElement);
  el.classList.remove('is-glad'); void el.offsetWidth; el.classList.add('is-glad');
  say.textContent = text; say.hidden = false;
  clearTimeout(LION.glad); LION.glad = setTimeout(() => { el.classList.remove('is-glad'); say.hidden = true; }, 2200);
}
// Called after every render and after every answer: one more task is done, so he is glad.
// He never says if the answer is right: some classes hide that.
function lionMount() {
  if (!LP || !$('.lion-seat')) { LION.key = ''; return; }
  const s = lessonStats(LP.l, LP.sid, LP.cid), key = `${LP.sid}|${LP.cid}|${LP.l.id}`, more = LION.key === key && s.done > LION.done && !s.finished;
  LION.key = key; LION.done = s.done;
  lionSet();
  const on = $('.lesson-aside.has-lion .toc-item.on'), box = on?.closest('.toc');
  if (box && box.scrollHeight > box.clientHeight) box.scrollTop = on.offsetTop - box.clientHeight / 2;
  if (more) lionGlad(s.done === s.total ? 'Все задания сделаны!' : 'Задание сделано!');
}
const LIONACT = { 'lion': () => lionGlad(LION_WORDS[LION.word++ % LION_WORDS.length]) };

/* ---------- the window after «Закончить урок» ---------- */
// The top of the window: the student's own district and the lion who jumps out; with the cup when a whole stage is passed.
function lionParty(lesson, classroom, sid, celebrate) {
  const p = classPath(classroom, sid), stage = p.stages.find(s => s.items.some(x => x.cl.id === lesson.id));
  const cup = !!stage?.done, place = stage ? stagePlace(stage.n, p.stages.length) : 'manhattan';
  const colors = ['#FFC93C', '#FF6F91', '#7FD8BE', '#FFFFFF', '#B18CFF'];
  const bits = celebrate ? `<div class="party-bits" aria-hidden="true">${Array.from({ length: 34 }, (_, i) => `<i style="left:${(i * 37) % 100}%;--c:${colors[i % 5]};--t:${(i * 53) % 360}deg;--s:${((i * 29) % 60) - 30}px;animation-delay:${(.25 + (i % 11) * .09).toFixed(2)}s"></i>`).join('')}</div>` : '';
  return {
    scene: `<div class="party ${celebrate ? 'is-live' : ''}" style="background-image:linear-gradient(180deg,rgba(58,22,112,0) 55%,rgba(43,18,92,.45)),url(media/ui/path/${place}-d-city.webp)" aria-hidden="true"><span class="party-rays"></span><span class="party-snow"></span><img class="party-lion" src="media/ui/path/lion-${cup ? 'cup' : 'jump'}.webp" alt=""></div>${bits}`,
    title: p.finished ? 'Поздравляем, класс окончен!' : cup && p.stages.length > 1 ? 'Поздравляем, этап пройден!' : 'Поздравляем, урок окончен!',
  };
}
