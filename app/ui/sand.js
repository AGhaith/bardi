// The desert behind the deck store: dunes under a white moon in the dark theme and a sun in the light one. One WebGL rectangle, no library.
const SHADER = `precision highp float;
uniform vec2 size, light; uniform float time, day, slide, disc;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f *= f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x), f.y); }
// sharp crests, long backs; k 0 is the farthest dune
float dune(float x, float k) {
  x = x * (2.3 - k * .3) + k * 3.7 + time * (.004 + k * .003) + (light.x - .8) * k * .025;
  float crest = 1. - abs(sin(x + .35 * sin(x * 1.7 + k)));
  return .4 - k * .105 + (.085 + k * .022) * pow(crest, 1.6) + .022 * sin(x * 2.3 + k * 2.) + slide * k * .05;
}
void main() {
  vec2 p = gl_FragCoord.xy / size.y; float px = 1.5 / size.y, far = distance(p, light);
  float horizon = smoothstep(.95, .35, p.y);
  vec3 low = mix(vec3(.080, .081, .080), mix(vec3(.800, .868, .925), vec3(.965, .955, .935), horizon), day), glow = mix(vec3(.86, .90, .97), vec3(1., .975, .92), day);
  vec3 color = low + (glow - low * day) * (exp(-far * 3.2) * mix(.13, .45, day) + exp(-max(far - disc, 0.) * 15.) * mix(.13, .50, day));
  float round = smoothstep(disc + px, disc - px, far);
  if (round > 0.) {
    vec2 q = (p - light) / disc; float z = sqrt(max(0., 1. - dot(q, q)));
    vec2 on = q / (.55 + .45 * z); // spots crowd together toward the edge, as on a ball
    float seas = smoothstep(.42, .74, noise(on * 2.3 + 17.3) * .5 + noise(on * 5.1 + 2.) * .33 + noise(on * 12.) * .17), pits = noise(on * 15. + 3.) * .6 + noise(on * 31.) * .4;
    vec3 moon = vec3(.955, .962, .975) * (1. - seas * .20) * (.90 + pits * .17) * (.70 + .30 * z) * mix(.62, 1., smoothstep(-.95, .15, dot(vec3(q, z), vec3(-.55, .45, .55))));
    vec3 sun = mix(vec3(1., .95, .80), vec3(1., .998, .985), pow(z, .5));
    color = mix(color, mix(moon, sun, day), round);
  }
  vec2 cell = floor(p * 46.); float star = hash(cell);
  color += (1. - day) * step(.955, star) * smoothstep(.09, .0, length(fract(p * 46.) - .5 - (star - .977) * 12.)) * (.17 + .12 * sin(time * (.5 + star) + star * 90.)) * smoothstep(.07, .22, far);
  for (int n = 0; n < 4; n++) {
    float k = float(n), h = dune(p.x, k), deep = h - p.y, under = max(deep, 0.);
    // the edge between the lit and the dark side winds down from the crest
    float x = p.x - under * (.9 - k * .1) + .035 * sin(under * 17. + k * 2.) * smoothstep(0., .1, under), wide = .003 + under * .12;
    float slope = (dune(x + wide, k) - dune(x - wide, k)) / (2. * wide);
    vec2 to = normalize(light - vec2(p.x, h));
    float lit = clamp(dot(normalize(vec2(-slope, .55)), to), 0., 1.);
    // wind takes sand off the crest
    float gust = noise(vec2(p.x * 5. + time * .55 + k * 9., p.y * 70. - time * .2)) * noise(vec2(p.x * 1.6 + time * .22, k * 5.));
    color = mix(color, mix(vec3(.50, .49, .47), vec3(1., .975, .93), day), step(deep, 0.) * exp(deep * (46. - k * 6.)) * gust * mix(.42, .7, day));
    float ripple = sin((deep * (150. - k * 22.) + noise(vec2(p.x * 7., deep * 9. + k)) * 5. + p.x * 16.) * 1.5) * smoothstep(0., .05, deep) * (.25 + k * .25);
    float shade = lit * (1. - smoothstep(0., .34, deep) * .55) + ripple * .075 * (.4 + lit);
    vec3 sand = mix(mix(vec3(.070, .073, .078), vec3(.206, .212, .222), shade), mix(vec3(.852, .824, .815), vec3(.990, .930, .835), shade), day);
    sand += glow * exp(-under * 190.) * lit * mix(.12, .10, day);
    sand = mix(sand, low, (3. - k) * .13); // haze
    color = mix(color, sand, smoothstep(-px, px, deep));
  }
  color += (hash(gl_FragCoord.xy + fract(time)) - .5) * .012; // no bands in the dark
  gl_FragColor = vec4(color, 1.);
}`;

export function sand(canvas, scroller) {
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  let gl, at = {}, on = false, last = 0, time = 40, day = null, light = null, lean = [0, 0], scrolled = 0, asleep = false;
  const start = () => {
    gl = canvas.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'low-power' });
    if (!gl) return; // the plain background stays
    const program = gl.createProgram();
    for (const [kind, code] of [[gl.VERTEX_SHADER, 'attribute vec2 a; void main() { gl_Position = vec4(a, 0., 1.); }'], [gl.FRAGMENT_SHADER, SHADER]]) {
      const shader = gl.createShader(kind);
      gl.shaderSource(shader, code);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { console.warn('No dunes:', gl.getProgramInfoLog(program)); gl = null; return; }
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.bindAttribLocation(program, 0, 'a');
    gl.vertexAttribPointer(gl.getAttribLocation(program, 'a'), 2, gl.FLOAT, false, 0, 0);
    for (const name of ['size', 'light', 'time', 'day', 'slide', 'disc']) at[name] = gl.getUniformLocation(program, name);
  };
  const paint = step => {
    const { clientWidth: w, clientHeight: h } = canvas, sharp = 1, sun = document.documentElement.dataset.theme === 'light' ? 1 : 0;
    if (!gl || !w || !h) return;
    if (canvas.width !== Math.round(w * sharp) || canvas.height !== Math.round(h * sharp)) { canvas.width = Math.round(w * sharp); canvas.height = Math.round(h * sharp); gl.viewport(0, 0, canvas.width, canvas.height); }
    const ease = 1 - Math.exp(-step * 1.6), radius = Math.min(.06, 50 / h, w * .033 / h);
    // it hangs beside the heading, clear of the words and the decks, and moves up with the page; a narrow store has no room and only gets its glow
    const goal = w > 880 ? [w / h * .6 + lean[0] * .008, 1 - 62 / h + lean[1] * .005] : [w / h * .8, 1.1], up = scroller.scrollTop / h;
    time += step;
    day = day === null || !step ? sun : day + (sun - day) * Math.min(1, step * 3);
    light = goal.map((v, k) => step && light ? light[k] + (v - light[k]) * ease : v);
    gl.uniform2f(at.size, canvas.width, canvas.height);
    gl.uniform2f(at.light, light[0], light[1] + up);
    gl.uniform1f(at.disc, radius);
    gl.uniform1f(at.time, time);
    gl.uniform1f(at.day, day);
    gl.uniform1f(at.slide, Math.min(1, scroller.scrollTop / 900));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  const tick = now => {
    if (!on || calm.matches) return;
    // slow sand needs 24 pictures a second; while you scroll it keeps up with the page. Behind another window it stands still
    if (!document.hasFocus()) return void (asleep = true);
    if (now - scrolled < 200) requestAnimationFrame(tick); else setTimeout(requestAnimationFrame, 34, tick);
    paint(Math.min(.1, (now - last) / 1000));
    last = now;
  };
  // the pointer only makes it lean a few pixels
  scroller.addEventListener('pointermove', e => { const box = canvas.getBoundingClientRect(); lean = [(e.clientX - box.left) / box.width * 2 - 1, 1 - (e.clientY - box.top) / box.height * 2]; });
  scroller.addEventListener('pointerleave', () => { lean = [0, 0]; });
  const still = () => { if (on && (calm.matches || asleep)) paint(0); };
  new ResizeObserver(still).observe(canvas);
  scroller.addEventListener('scroll', () => { scrolled = performance.now(); still(); }, { passive: true });
  const awake = () => { if (!asleep) return; asleep = false; last = performance.now(); requestAnimationFrame(tick); };
  addEventListener('focus', awake);
  new MutationObserver(still).observe(document.documentElement, { attributeFilter: ['data-theme'] });
  return on_ => {
    canvas.hidden = !on_;
    if (on_ === on) return;
    on = on_;
    if (!on) return;
    if (gl === undefined) start();
    paint(0);
    last = performance.now();
    requestAnimationFrame(tick);
  };
}
