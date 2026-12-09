'use strict';
/* =========================================================
   Waving flag (WebGL2): the US flag in the hero banner, the Union Jack (data-kind="uk") on the sign-in page,, the same cloth model as the Figma shader:
   travelling waves anchored at the hoist, folds lit from the upper left, soft fade on the left.
   It pauses while the tab is hidden or the banner is off screen, and draws a single still frame for reduced motion.
   Without WebGL2 the canvas stays empty and the banner shows its purple background and photo.
   ========================================================= */
const FLAG = { canvas: null, item: null, failed: false, raf: 0, start: performance.now() };
const FLAG_VS = `#version 300 es
in vec2 p; out vec2 uv;
void main(){ uv = vec2(p.x * .5 + .5, .5 - p.y * .5); gl_Position = vec4(p, 0., 1.); }`;
const FLAG_FS = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform float tm, wave, folds, fadeL, fadeR, kind;
uniform vec2 res;
float cloth(float s, float t){
  float env = smoothstep(0., .3, s) * (.3 + .7 * s), k = 6.28318 * folds;
  return env * (.62 * sin(k * s - tm * 3. + t * 1.3) + .22 * sin(k * 1.85 * s - tm * 4.6 + t * 2.4 + 1.7) + .3 * sin(k * .5 * s - tm * 1.8 - t * .8 + .4));
}
float star5(vec2 p, float r, float rf){
  vec2 k1 = vec2(.809016994, -.587785252), k2 = vec2(-k1.x, k1.y);
  p.x = abs(p.x); p -= 2. * max(dot(k1, p), 0.) * k1; p -= 2. * max(dot(k2, p), 0.) * k2;
  p.x = abs(p.x); p.y -= r;
  vec2 ba = rf * vec2(-k1.y, k1.x) - vec2(0, 1);
  float h = clamp(dot(p, ba) / dot(ba, ba), 0., r);
  return length(p - ba * h) * sign(p.y * ba.x - p.x * ba.y);
}
float band(float d, float hw, float fw){ return clamp((hw - abs(d)) / fw + .5, 0., 1.); }
float span(float k, float w, float fw){ return clamp(k / fw + .5, 0., 1.) * clamp((w - k) / fw + .5, 0., 1.); }
// Union Jack in 60 x 30 flag units, y down: white and counterchanged red saltires, then the St George cross.
vec3 unionJack(float s, float t){
  vec2 p = vec2((s - .5) * 60., (t - .5) * 30.);
  float fw = max(max(fwidth(p.x), fwidth(p.y)), 1e-3);
  float d1 = (p.x - 2. * p.y) / 2.2360680, d2 = (p.x + 2. * p.y) / 2.2360680, sx = p.x >= 0. ? 1. : -1.;
  vec3 col = mix(vec3(.004, .129, .412), vec3(.975, .97, .96), max(band(d1, 3., fw), band(d2, 3., fw)));
  col = mix(col, vec3(.784, .063, .18), max(span(-sx * d1, 2., fw), span(-sx * d2, 2., fw)));
  col = mix(col, vec3(.975, .97, .96), max(band(p.x, 5., fw), band(p.y, 5., fw)));
  return mix(col, vec3(.784, .063, .18), max(band(p.x, 3., fw), band(p.y, 3., fw)));
}
void main(){
  float amp = .085 * wave, mx = .01, my = amp + .012;
  float X = (uv.x - mx) / (1. - 2. * mx), Y = (uv.y - my) / (1. - 2. * my), ampT = amp / (1. - 2. * my);
  float s = X, t = Y;
  for (int i = 0; i < 4; i++){ float hh = cloth(s, t); t = Y - ampT * hh; s = X + .018 * wave * (1. - cos(hh * 1.2)) * s; }
  float h = cloth(s, t), e = .003;
  float dzs = (cloth(s + e, t) - cloth(s - e, t)) / (2. * e), dzt = (cloth(s, t + e) - cloth(s, t - e)) / (2. * e);
  float slope = (-dzs * .9 - dzt * .35) * amp * 7.;
  float lit = clamp((1. + .7 * .55 * slope) * (1. - .7 * .12 * (1. - h)), .35, 1.45);
  float spec = .7 * .28 * pow(max(slope, 0.), 2.);
  vec3 red = vec3(.698, .133, .204), blue = vec3(.235, .231, .431), white = vec3(.975, .97, .96);
  float st = t * 13.;
  float rs = clamp(sin(3.14159 * st) / (3.14159 * max(fwidth(st), 1e-4)) + .5, 0., 1.);
  vec3 col = mix(white, red, rs);
  float cx = s / .4, cy = t / (7. / 13.);
  float inC = clamp((1. - cx) / max(fwidth(cx), 1e-4) + .5, 0., 1.) * clamp((1. - cy) / max(fwidth(cy), 1e-4) + .5, 0., 1.);
  float gx = cx * 12., gy = cy * 10.;
  float row = clamp(floor(gy + .5) - 1., 0., 8.), odd = mod(row, 2.);
  float xe = clamp(2. * floor((gx - 1.) * .5 + .5) + 1., 1., 11.), xo = clamp(2. * floor((gx - 2.) * .5 + .5) + 2., 2., 10.);
  float d = star5(vec2(gx - mix(xe, xo, odd), -(gy - (row + 1.)) * .85), .5, .42), fwd = max(fwidth(d), 1e-4);
  col = mix(col, mix(blue, white, 1. - smoothstep(-fwd, fwd, d)), inC);
  col = mix(col, unionJack(s, t), kind);
  float weave = 1. + .018 * sin(uv.x * res.x * 1.7) * sin(uv.y * res.y * 1.7);
  col = col * lit * weave + vec3(spec);
  col = mix(col, vec3(.71, .6, .91), .14 * (.55 + .45 * clamp(1.2 - lit, 0., 1.)));
  float fs = max(fwidth(s), 1e-4), ft = max(fwidth(t), 1e-4);
  float a = clamp(s / fs + .5, 0., 1.) * clamp((1. - s) / fs + .5, 0., 1.) * clamp(t / ft + .5, 0., 1.) * clamp((1. - t) / ft + .5, 0., 1.);
  a *= smoothstep(0., max(fadeL, 1e-4), uv.x) * (1. - smoothstep(1. - max(fadeR, 1e-4), 1., uv.x));
  col = clamp(col, 0., 1.);
  o = vec4(col * a, a);
}`;
function flagSetup(canvas) {
  const gl = canvas.getContext('webgl2', { premultipliedAlpha: true, alpha: true, antialias: false });
  if (!gl) return null;
  const sh = (type, src) => { const x = gl.createShader(type); gl.shaderSource(x, src); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, FLAG_VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FLAG_FS)); gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const u = n => gl.getUniformLocation(prog, n);
  const item = { gl, u: { tm: u('tm'), wave: u('wave'), folds: u('folds'), fadeL: u('fadeL'), fadeR: u('fadeR'), kind: u('kind'), res: u('res') }, visible: true };
  item.io = new IntersectionObserver(([entry]) => { item.visible = entry.isIntersecting; flagLoop(); });
  item.io.observe(canvas);
  return item;
}
function flagDraw(canvas, item, seconds) {
  const { gl, u } = item, dpr = Math.min(devicePixelRatio || 1, 2);
  const w = Math.max(1, Math.round(canvas.clientWidth * dpr)), h = Math.max(1, Math.round(canvas.clientHeight * dpr));
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  gl.viewport(0, 0, w, h);
  gl.uniform1f(u.tm, seconds); gl.uniform1f(u.wave, Number(canvas.dataset.wave) || .6); gl.uniform1f(u.folds, 1.6);
  gl.uniform1f(u.fadeL, Number(canvas.dataset.fade ?? .32)); gl.uniform1f(u.fadeR, 0); gl.uniform1f(u.kind, canvas.dataset.kind === 'uk' ? 1 : 0); gl.uniform2f(u.res, w, h);
  gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.drawArrays(gl.TRIANGLES, 0, 6);
}
const flagStill = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
function flagFrame(now) {
  FLAG.raf = 0;
  const canvas = FLAG.canvas, item = FLAG.item;
  if (!item || !canvas.isConnected || !item.visible || document.hidden) return;
  flagDraw(canvas, item, flagStill() ? 1.2 : (now - FLAG.start) / 1000);
  if (!flagStill()) FLAG.raf = requestAnimationFrame(flagFrame);
}
function flagLoop() { if (!FLAG.raf) FLAG.raf = requestAnimationFrame(flagFrame); }
// The page is re-rendered as HTML, so the banner only has an empty .flag-slot; one canvas (one WebGL
// context) is kept for the whole visit and moved into the current slot.
function mountFlags() {
  const slot = document.querySelector('.flag-slot');
  if (!slot || FLAG.failed) return;
  if (!FLAG.canvas) {
    FLAG.canvas = document.createElement('canvas');
    FLAG.canvas.className = 'flag-canvas';
    FLAG.canvas.setAttribute('aria-hidden', 'true');
    try { FLAG.item = flagSetup(FLAG.canvas); } catch { FLAG.item = null; }
    if (!FLAG.item) { FLAG.failed = true; return; }
  }
  delete FLAG.canvas.dataset.kind;
  Object.assign(FLAG.canvas.dataset, slot.dataset);
  slot.appendChild(FLAG.canvas);
  flagLoop();
}
document.addEventListener('visibilitychange', flagLoop);
