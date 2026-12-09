'use strict';
/* =========================================================
   Winter look, on by itself from 1 December to the end of February.
   html.winter turns on the snow caps, icicles and frost in styles.css; this file draws the falling snow:
   one canvas behind the whole page (far pale flakes and near white ones) and one inside the hero banner.
   Snow pauses while the tab is hidden or the banner is off screen, and is not drawn at all for reduced motion.
   localStorage 'levelline:winter' = 'on' / 'off' overrides the season (for checking it in summer).
   ========================================================= */
const WINTER = (() => {
  let o = null;
  try { o = localStorage.getItem('levelline:winter'); } catch { /* storage blocked */ }
  if (o === 'on') return true;
  if (o === 'off') return false;
  const m = new Date().getMonth();
  return m === 11 || m <= 1;
})();
if (WINTER) document.documentElement.classList.add('winter');

const SNOW = { page: null, hero: null, sprites: null, raf: 0, last: 0 };
const snowStill = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// Flakes are drawn from small pre-rendered sprites: cheaper than arcs with shadows every frame.
function snowSprites() {
  const mk = draw => { const c = document.createElement('canvas'); c.width = c.height = 32; draw(c.getContext('2d')); return c; };
  const dot = (g, stops) => { const r = g.createRadialGradient(16, 16, 0, 16, 16, 16); stops.forEach(([p, c]) => r.addColorStop(p, c)); g.fillStyle = r; g.fillRect(0, 0, 32, 32); };
  return {
    far: mk(g => dot(g, [[0, 'rgba(190,196,234,1)'], [.45, 'rgba(198,203,236,.9)'], [1, 'rgba(198,203,236,0)']])),
    near: mk(g => {
      dot(g, [[0, 'rgba(84,66,150,.34)'], [.6, 'rgba(84,66,150,.12)'], [1, 'rgba(84,66,150,0)']]);
      const r = g.createRadialGradient(15, 13, 0, 16, 15, 10); r.addColorStop(0, '#fff'); r.addColorStop(.75, '#fff'); r.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = r; g.fillRect(0, 0, 32, 32);
    }),
    star: mk(g => {
      g.translate(16, 16); g.lineCap = 'round';
      for (const [w, c] of [[4, 'rgba(84,66,150,.22)'], [2, '#fff']]) {
        g.strokeStyle = c; g.lineWidth = w;
        for (let i = 0; i < 6; i++) { g.save(); g.rotate(i * Math.PI / 3); g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -12); g.moveTo(0, -7); g.lineTo(-3.5, -10); g.moveTo(0, -7); g.lineTo(3.5, -10); g.stroke(); g.restore(); }
      }
    }),
    glow: mk(g => dot(g, [[0, 'rgba(255,255,255,1)'], [.35, 'rgba(255,255,255,.85)'], [1, 'rgba(255,255,255,0)']])),
  };
}

function snowField(canvas, kind) {
  const f = { canvas, ctx: canvas.getContext('2d'), kind, w: 0, h: 0, dpr: 1, flakes: [], visible: true };
  if (kind === 'hero') {
    f.io = new IntersectionObserver(([e]) => { f.visible = e.isIntersecting; snowLoop(); });
    f.io.observe(canvas);
  }
  return f;
}
function snowFlake(f, anywhere) {
  const hero = f.kind === 'hero', roll = Math.random();
  const type = hero ? (roll < .62 ? 'far' : roll < .92 ? 'near' : 'star') : (roll < .66 ? 'far' : roll < .94 ? 'near' : 'star');
  const near = type !== 'far', scale = hero ? .8 : 1;
  const r = (type === 'star' ? 7 + Math.random() * 4 : near ? 3 + Math.random() * 2.4 : 1.6 + Math.random() * 1.4) * scale;
  return {
    type, r, x: Math.random() * f.w, y: anywhere ? Math.random() * f.h : -r * 2,
    v: (near ? 48 + Math.random() * 36 : 18 + Math.random() * 16) * (hero ? .7 : 1),
    sway: 6 + Math.random() * 14, freq: .3 + Math.random() * .7, phase: Math.random() * 6.28,
    spin: type === 'star' ? (Math.random() - .5) * 1.2 : 0, rot: Math.random() * 6.28,
    a: near ? .95 : .55 + Math.random() * .4,
  };
}
// Match the canvas to its box; refill the flakes when the size changes noticeably.
function snowSize(f) {
  const w = f.canvas.clientWidth, h = f.canvas.clientHeight;
  if (!w || !h) return false;
  const dpr = Math.min(devicePixelRatio || 1, f.kind === 'page' ? 1.5 : 2);
  if (w !== f.w || h !== f.h || dpr !== f.dpr) {
    const grew = Math.abs(w * h - f.w * f.h) > f.w * f.h * .2;
    f.w = w; f.h = h; f.dpr = dpr;
    f.canvas.width = Math.round(w * dpr); f.canvas.height = Math.round(h * dpr);
    const want = Math.round(f.kind === 'hero' ? Math.min(90, w * h / 4200) : Math.min(150, w * h / 13000));
    if (grew || !f.flakes.length) f.flakes = Array.from({ length: want }, () => snowFlake(f, true));
    else f.flakes.length = Math.min(f.flakes.length, want);
    while (f.flakes.length < want) f.flakes.push(snowFlake(f, true));
  }
  return true;
}
function snowStep(f, dt, t) {
  if (!snowSize(f)) return;
  const { ctx, w, h } = f, sp = SNOW.sprites, glow = f.kind === 'hero';
  ctx.setTransform(f.dpr, 0, 0, f.dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  for (let i = 0; i < f.flakes.length; i++) {
    const p = f.flakes[i];
    p.y += p.v * dt;
    p.x += Math.sin(t * p.freq + p.phase) * p.sway * dt;
    p.rot += p.spin * dt;
    if (p.y - p.r > h) { f.flakes[i] = snowFlake(f, false); continue; }
    if (p.x < -p.r) p.x += w + p.r * 2; else if (p.x > w + p.r) p.x -= w + p.r * 2;
    const img = glow ? (p.type === 'star' ? sp.star : sp.glow) : sp[p.type], s = p.r * 2 * (p.type === 'star' ? 1 : 1.7);
    ctx.globalAlpha = glow && p.type === 'far' ? p.a * .7 : p.a;
    if (p.rot && p.type === 'star') { ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.drawImage(img, -s / 2, -s / 2, s, s); ctx.restore(); }
    else ctx.drawImage(img, p.x - s / 2, p.y - s / 2, s, s);
  }
  ctx.globalAlpha = 1;
}
function snowFrame(now) {
  SNOW.raf = 0;
  if (document.hidden) return;
  const dt = Math.min(.05, SNOW.last ? (now - SNOW.last) / 1000 : 0), t = now / 1000;
  SNOW.last = now;
  let busy = false;
  for (const f of [SNOW.page, SNOW.hero]) {
    if (!f || !f.canvas.isConnected || !f.visible) continue;
    snowStep(f, dt, t); busy = true;
  }
  if (busy) SNOW.raf = requestAnimationFrame(snowFrame);
}
function snowLoop() { if (!SNOW.raf && !document.hidden) { SNOW.last = 0; SNOW.raf = requestAnimationFrame(snowFrame); } }

// Called after every render: one page canvas for the whole visit, and one banner canvas moved into the current banner.
function mountSnow() {
  if (!WINTER || snowStill()) return;
  if (!SNOW.sprites) SNOW.sprites = snowSprites();
  if (!SNOW.page) {
    const c = document.createElement('canvas'); c.className = 'snow-page'; c.setAttribute('aria-hidden', 'true');
    document.body.prepend(c); SNOW.page = snowField(c, 'page');
  }
  const hero = document.querySelector('.ll-hero, .auth-art');
  if (hero) {
    if (!SNOW.hero) {
      const c = document.createElement('canvas'); c.className = 'hero-snow'; c.setAttribute('aria-hidden', 'true');
      SNOW.hero = snowField(c, 'hero');
    }
    hero.insertBefore(SNOW.hero.canvas, hero.querySelector('.hero-text, .auth-copy'));
  }
  snowLoop();
}
document.addEventListener('visibilitychange', snowLoop);
