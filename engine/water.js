// Water over the slide the assistant is working on, in the desktop app. A picture of the slide is bent by waves in a small
// WebGL canvas above the stage, so the slide itself, and what is saved, is never touched. kit.js loads this on first use.
import { copy, image } from './picture.js';

const VERT = 'attribute vec2 a; varying vec2 v; void main() { v = a * .5 + .5; gl_Position = vec4(a, 0., 1.); }';
const FRAG = `precision highp float;
varying vec2 v; uniform sampler2D slide; uniform float t, power, has, light;
float drop(vec2 q, float k) { // rings where something touches the water, each time somewhere else
  float beat = t * .55 + k * .37, n = floor(beat), age = fract(beat);
  vec2 at = fract(sin(vec2(n + k * 7., n * 1.7 + k * 3.) * vec2(127.1, 311.7)) * 437.5) * vec2(1.5, .8) + vec2(.14, .1);
  float d = distance(q, at), front = age * 1.1;
  return sin((d - front) * 34.) * exp(-abs(d - front) * 8.) * (1. - age) * smoothstep(0., .06, age);
}
float sea(vec2 q) {
  q += .06 * vec2(sin(q.y * 5. + t * .9), cos(q.x * 4. - t * .7));
  float h = sin(q.x * 9. + t * 1.3) + sin(q.y * 11. - t * 1.1 + q.x * 3.) * .8 + sin((q.x + q.y) * 15. + t * 1.9) * .45 + sin((q.x * .6 - q.y) * 23. - t * 2.3) * .22;
  return h * .16 + (drop(q, 0.) + drop(q, 1.) + drop(q, 2.)) * .5;
}
void main() {
  vec2 q = v * vec2(1.778, 1.), e = vec2(.004, 0.);
  float h = sea(q), deep = max(0., power - .16) * 1.19; // below that the water only shines, so nothing is seen twice while it comes and goes
  vec2 slope = vec2(sea(q + e.xy) - h, sea(q + e.yx) - h) / e.x, bend = slope * .0052 * deep, soft = vec2(.5625, 1.) * deep * (.002 + .008 * smoothstep(-.1, .5, h));
  vec3 c = vec3(0.);
  for (int k = 0; k < 14; k++) { // a disc of points, so the blur is even
    float a = float(k) * 2.4, far = sqrt((float(k) + .5) / 14.);
    vec2 p = v + bend + vec2(cos(a), sin(a)) * soft * far;
    c += vec3(texture2D(slide, p + bend * .08).r, texture2D(slide, p).g, texture2D(slide, p - bend * .08).b);
  }
  vec3 face = normalize(vec3(-slope * .35, 1.));
  float shine = pow(max(0., dot(face, normalize(vec3(.35, .5, .8)))), 28.), glow = shine * mix(.34, .2, light) * smoothstep(0., .2, power);
  float shown = has * smoothstep(.12, .16, power), edge = smoothstep(0., .02, v.x) * smoothstep(0., .02, 1. - v.x) * smoothstep(0., .03, v.y) * smoothstep(0., .03, 1. - v.y);
  vec3 body = c / 14. * (1. + slope.y * .05 * power);
  gl_FragColor = vec4(body * shown + vec3(1., .86, .62) * glow * edge, max(shown, glow * edge * .6));
}`;

const calm = matchMedia('(prefers-reduced-motion: reduce)');
let pool = null; // what is running
// whoever works on the slide meanwhile gets to see it as it is
for (const kind of ['pointerdown', 'keydown']) addEventListener(kind, e => { if (pool && e.isTrusted) { pool.hands = true; pool.want = Math.min(pool.want, .15); } }, true);

const start = stage => {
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
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  for (const [k, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, value);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  const at = name => gl.getUniformLocation(program, name), u = { t: at('t'), power: at('power'), has: at('has'), light: at('light') };
  const p = { canvas, gl, power: 0, want: 0, has: 0, seen: null, of: null, frame: 0 };
  let last = 0, place = 0;
  const born = performance.now();
  const draw = now => {
    p.frame = requestAnimationFrame(draw);
    if (now - last < 30) return; // 30 pictures a second are enough for water
    const step = Math.min(.1, (now - last) / 1000);
    last = now;
    if (now - place > 250) { // the stage moves with the window and the panels
      const { left, top, width, height } = stage.getBoundingClientRect(), w = Math.round(Math.min(960, width));
      Object.assign(canvas.style, { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` });
      if (canvas.width !== w) { canvas.width = w; canvas.height = Math.round(w * 9 / 16); gl.viewport(0, 0, canvas.width, canvas.height); }
      place = now;
    }
    p.power += (p.want - p.power) * (1 - Math.exp(-step * (p.want > p.power ? 3.5 : 2.2)));
    p.has += ((p.seen ? 1 : 0) - p.has) * (1 - Math.exp(-step * 6));
    if (!p.want && p.power < .02) return stop();
    gl.uniform1f(u.t, (now - born) / 1000); gl.uniform1f(u.power, p.power); gl.uniform1f(u.has, p.has); gl.uniform1f(u.light, document.documentElement.dataset.theme === 'light' ? 1 : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  p.frame = requestAnimationFrame(draw);
  document.body.append(canvas); // the save leaves out what is called kit- (kit.js)
  return p;
};
const stop = () => { if (!pool) return; cancelAnimationFrame(pool.frame); pool.canvas.remove(); pool.gl.getExtension('WEBGL_lose_context')?.loseContext(); pool = null; };

// the slide without the editor around it
const look = async p => {
  const slide = document.querySelector('.stage > .slide.is-active'), html = slide.outerHTML;
  if (p.of === html) return;
  p.of = html;
  p.seen = null;
  const page = copy(document, c => {
    c.classList.add('kit-embed');
    c.querySelector('body').className = '';
    [...c.querySelector('body').children].forEach(e => { if (/^kit-/.test(e.className?.baseVal ?? e.className)) e.remove(); });
    c.querySelectorAll('.kit-sel').forEach(e => e.classList.remove('kit-sel'));
  });
  const img = await image(page, document), flat = Object.assign(document.createElement('canvas'), { width: 960, height: 540 }), g = flat.getContext('2d');
  for (let k = 0; k < 4 && p === pool && p.of === html; k++) { // WebKit draws it before its fonts and pictures are there
    await new Promise(r => setTimeout(r, k ? 150 : 40));
    g.clearRect(0, 0, 960, 540);
    g.drawImage(img, 0, 0);
    if (p !== pool || p.of !== html) return;
    p.gl.texImage2D(p.gl.TEXTURE_2D, 0, p.gl.RGBA, p.gl.RGBA, p.gl.UNSIGNED_BYTE, flat);
    if (k) p.seen = true;
  }
};

/** How strongly the water moves: 0 none, up to .2 only light on the surface, 1 the whole slide. `from` is where it starts when a slide was just changed. */
export const water = (power, from = 0) => {
  if (calm.matches) return;
  if (!pool) { if (!power && !from) return; pool = start(document.querySelector('.stage')); if (!pool) return; }
  pool.want = pool.hands ? Math.min(power, .15) : power;
  if (from) pool.power = Math.max(pool.power, from);
  if (power > .2 || from > .2) look(pool).catch(err => console.info(`No water on this slide: ${err.message}`));
};
