// Water over the slide the assistant is working on, in the desktop app. A picture of the slide is bent by waves in a small
// WebGL canvas above the stage, so the slide itself, and what is saved, is never touched. theme.js loads this on first use.
import { copy, image, settled } from './picture.js';

const VERT = 'attribute vec2 a; varying vec2 v; void main() { v = a * .5 + .5; gl_Position = vec4(a, 0., 1.); }';
const FRAG = `precision highp float;
varying vec2 v; uniform sampler2D slide, was; uniform float t, level, stir, has, light, fade; uniform vec3 ground;
// how far the swell pushes the picture. Every wave is long for its height, so letters sway and never tear
vec2 swell(vec2 q) {
  vec2 b = vec2(0.);
  b += vec2(.8, .6) * sin(dot(q, vec2(3.1, 2.2)) + t * .85) * .0165;
  b += vec2(-.5, .87) * sin(dot(q, vec2(-3.4, 5.3)) + t * 1.1 + 1.7) * .0102;
  b += vec2(.97, -.26) * sin(dot(q, vec2(2.4, 9.2)) - t * 1.35 + b.y * 26.) * .0055;
  b += vec2(.3, .95) * sin(dot(q, vec2(13., -4.)) + t * 1.8 + b.x * 40.) * .002;
  return b;
}
float net(vec2 p) { // light that the surface gathers into a net
  p = p * 4.2 - 250.;
  vec2 i = p; float c = .005;
  for (int n = 1; n < 5; n++) {
    float s = t * .42 * (1. - 2.6 / float(n));
    i = p + vec2(cos(s - i.x) + sin(s + i.y), sin(s - i.y) + cos(s + i.x));
    c += 1. / length(vec2(p.x / sin(i.x + s), p.y / cos(i.y + s)) + 1e-4);
  }
  return c;
}
vec3 through(sampler2D s, vec2 o, vec2 split, float soft) { return vec3(texture2D(s, o + split, soft).r, texture2D(s, o, soft).g, texture2D(s, o - split, soft).b); }
void main() {
  vec2 q = v * vec2(1.778, 1.);
  float tall = .009 + .024 * stir, line = level * 1.1 - .05 + tall * (sin(q.x * 3.6 + t * 1.5) + .5 * sin(q.x * 8.3 - t * 2.1) + .2 * sin(q.x * 17. + t * 3.1));
  float deep = line - v.y, in_ = smoothstep(0., .0022, deep);
  if (deep < -.03) { gl_FragColor = vec4(0.); return; }
  float d = smoothstep(0., .3, deep);
  vec2 bend = swell(q) * (.35 + .65 * d) + vec2(0., .018 * exp(-deep * 30.)); // the picture is pulled up right under the line
  vec2 p = clamp(v + bend, .001, .999);
  float soft = d * (1. + .8 * sin(dot(q, vec2(1.7, 2.6)) - t * .6)); // the blur wanders, so some of the slide is always clear
  vec2 r = vec2(.5625, 1.) * soft * .0042, split = bend * .06;
  vec3 c = vec3(0.), old = vec3(0.);
  for (int k = 0; k < 9; k++) {
    float a = float(k) * 2.4, far = sqrt((float(k) + .5) / 9.);
    vec2 o = p + vec2(cos(a), sin(a)) * r * far;
    c += through(slide, o, split, soft * .9);
    if (fade < 1.) old += through(was, o, split, soft * .9);
  }
  c = mix(old, c, fade); // what changed comes in while everything moves
  c = mix(ground, c / 9., has);
  float web = clamp(LIGHT, 0., 1.);
  // clear water: it only makes the slide's own colours lighter or darker
  c = c * (1. + mix(.55, -.13, light) * web * d) + (1. - light) * .07 * web * d;
  float rim = exp(-pow(deep / .0032, 2.)), under = exp(-max(deep, 0.) * 46.);
  c += mix(.12, -.06, light) * under;
  vec3 edge = mix(vec3(1.), c * .55, light);
  float a = max(in_, rim * .8);
  gl_FragColor = vec4(mix(c * in_, edge * a, rim * .75), a);
}`.replace('LIGHT', 'pow(max(0., 1.17 - pow(net(q) / 4. / .005, 1.4)), 8.)');

const calm = matchMedia('(prefers-reduced-motion: reduce)');
let pool = null; // what is running
const start = (stage, slide, full) => {
  const canvas = Object.assign(document.createElement('canvas'), { className: 'kit-water', ariaHidden: 'true' }), gl = canvas.getContext('webgl', { alpha: true, antialias: false, depth: false, powerPreference: 'low-power' });
  if (!gl) return null;
  const program = gl.createProgram();
  for (const [kind, code] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) { const s = gl.createShader(kind); gl.shaderSource(s, code); gl.compileShader(s); gl.attachShader(program, s); }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { console.error('Water:', gl.getProgramInfoLog(program)); return null; }
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.bindAttribLocation(program, 0, 'a');
  gl.vertexAttribPointer(gl.getAttribLocation(program, 'a'), 2, gl.FLOAT, false, 0, 0);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  const sheets = [0, 1].map(() => { // the slide, and the slide as it was
    const sheet = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, sheet);
    for (const [k, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, value);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    return sheet;
  });
  const at = name => gl.getUniformLocation(program, name), u = { t: at('t'), level: at('level'), stir: at('stir'), has: at('has'), light: at('light'), ground: at('ground'), fade: at('fade') };
  gl.uniform1i(at('was'), 1);
  const probe = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d'); // reads any way to write a colour
  probe.fillStyle = getComputedStyle(document.body).backgroundColor;
  probe.fillRect(0, 0, 1, 1);
  const p = { canvas, gl, slide, level: full ? 1 : 0, speed: 0, want: 0, has: 0, fade: 1, sheets, turn: 0, seen: false, frame: 0, ground: [...probe.getImageData(0, 0, 1, 1).data].slice(0, 3).map(v => v / 255) };
  let last = 0, place = '', moved = 0, sized = false;
  const born = performance.now();
  const draw = now => {
    p.frame = requestAnimationFrame(draw);
    // it stays on the slide in every frame, also while the window or a panel moves it
    const { left, top, width, height } = stage.getBoundingClientRect(), where = `left:${left}px;top:${top}px;width:${width}px;height:${height}px`;
    if (where !== place) { canvas.style.cssText = place = where; moved = now; }
    if (now - last < (Math.abs(p.speed) > .02 ? 14 : 30)) return; // 30 pictures a second are enough for water that stands
    const step = Math.min(.05, (now - last) / 1000);
    last = now;
    const w = Math.round(Math.min(1440, width * devicePixelRatio));
    if (canvas.width !== w && (!sized || now - moved > 150)) { sized = true; canvas.width = w; canvas.height = Math.round(w * 9 / 16); gl.viewport(0, 0, canvas.width, canvas.height); }
    p.has += ((p.seen ? 1 : 0) - p.has) * (1 - Math.exp(-step * 7));
    p.fade = Math.min(1, p.fade + step / .7);
    p.sheets.forEach((sheet, k) => { gl.activeTexture(gl.TEXTURE0 + k); gl.bindTexture(gl.TEXTURE_2D, sheet); });
    if (p.seen) { // it rises and falls like something heavy, and can turn round halfway
      const pull = p.want ? 7 : 4.5;
      p.speed += (pull * ((p.want ? 1 : -.04) - p.level) - 2 * Math.sqrt(pull) * p.speed) * step;
      p.level += p.speed * step;
    }
    if (!p.want && p.level < .002 && p.seen) return stop();
    gl.uniform1f(u.t, (now - born) / 1000); gl.uniform1f(u.level, p.level); gl.uniform1f(u.stir, Math.min(1, Math.abs(p.speed) * 1.1)); gl.uniform1f(u.has, p.has); gl.uniform1f(u.fade, p.fade * p.fade * (3 - 2 * p.fade)); gl.uniform1f(u.light, document.documentElement.dataset.theme === 'light' ? 1 : 0); gl.uniform3fv(u.ground, p.ground);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  p.frame = requestAnimationFrame(draw);
  document.body.append(canvas); // the save leaves out what is called kit- (kit.js)
  return p;
};
const stop = () => { if (!pool) return; cancelAnimationFrame(pool.frame); pool.canvas.remove(); pool.gl.getExtension('WEBGL_lose_context')?.loseContext(); pool = null; };

// the slide without the editor around it
const plain = () => image(copy(document, c => {
    c.classList.add('kit-embed');
    c.querySelector('body').className = '';
    [...c.querySelector('body').children].forEach(e => { if (/^kit-/.test(e.className?.baseVal ?? e.className)) e.remove(); });
    c.querySelectorAll('.kit-sel').forEach(e => e.classList.remove('kit-sel'));
  }), document);
/** The slide on screen as a JPEG, for the assistant: what the person sees while they write their message. */
export const sight = async () => {
  const img = await plain(), sheet = Object.assign(document.createElement('canvas'), { width: 1280, height: 720 }), ground = getComputedStyle(document.body).backgroundColor;
  return (await settled(sheet, g => { g.fillStyle = ground; g.fillRect(0, 0, 1280, 720); g.drawImage(img, 0, 0, 1280, 720); }, 'image/jpeg')).arrayBuffer();
};
const look = async p => {
  const turn = ++p.turn, again = p.seen, img = await plain(), flat = Object.assign(document.createElement('canvas'), { width: 2048, height: 1024 }), g = flat.getContext('2d'); // sizes the graphics card can blur by itself
  for (let k = 0; k < 4 && p === pool && turn === p.turn; k++) { // WebKit draws it before its fonts and pictures are there
    await new Promise(r => setTimeout(r, k ? 150 : 40));
    g.fillStyle = `rgb(${p.ground.map(v => v * 255)})`;
    g.fillRect(0, 0, 2048, 1024);
    g.drawImage(img, 0, 0, 2048, 1024);
    if (p !== pool || turn !== p.turn) return;
    if (again && !k) continue;
    if (again && k === 1) { p.sheets.reverse(); p.fade = 0; }
    p.gl.activeTexture(p.gl.TEXTURE0);
    p.gl.bindTexture(p.gl.TEXTURE_2D, p.sheets[0]);
    p.gl.texImage2D(p.gl.TEXTURE_2D, 0, p.gl.RGBA, p.gl.RGBA, p.gl.UNSIGNED_BYTE, flat);
    p.gl.generateMipmap(p.gl.TEXTURE_2D);
    if (k) p.seen = true;
  }
};

// ---------- only on the slide that is being changed, and only while it is on screen ----------
let work = { slides: [], wet: false }, hands = null; // hands: the slide the person took hold of
const active = () => document.querySelector('.stage > .slide.is-active'), number = () => [...document.querySelectorAll('.stage > .slide')].indexOf(active()) + 1;
const begin = full => {
  if (pool) return;
  pool = start(document.querySelector('.stage'), active(), full);
  if (pool) look(pool).catch(err => { console.info(`No water on this slide: ${err.message}`); stop(); });
};
const check = () => {
  const same = pool && !pool.slide.isConnected && work.slides.includes(number()); // the new version of the slide under water took its place
  if (same) { pool.slide = active(); look(pool).catch(stop); }
  if (pool && pool.slide !== active()) stop(); // another slide is there to be read
  const wet = work.wet && !document.fullscreenElement && work.slides.includes(number()) && active() !== hands;
  if (wet) begin();
  if (pool) pool.want = wet ? 1 : 0;
};
const watch = new MutationObserver(check);
document.addEventListener('fullscreenchange', () => { if (document.fullscreenElement) stop(); check(); }); // an audience never sees it
// whoever works on the slide meanwhile gets to see it as it is
addEventListener('pointerdown', e => { if (pool && e.isTrusted && e.target.closest('.stage:not(.kit-thumb)')) { hands = pool.slide; check(); } }, true);

/** `slides` are being changed or checked, `wet` while that goes on. `from`: they were just saved, so the new ones come out of the water. */
export const water = ({ slides = [], wet = false, from = false }) => {
  if (calm.matches) return;
  if (wet && !work.wet || !slides.some(n => work.slides.includes(n))) hands = null;
  work = { slides, wet };
  watch.disconnect();
  if (wet || pool) watch.observe(document.querySelector('.stage'), { subtree: true, attributeFilter: ['class'] });
  if (from && !document.fullscreenElement && slides.includes(number())) begin(true);
  check();
};
