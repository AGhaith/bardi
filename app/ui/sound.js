// Short sounds for the moments that matter, made in code. Every pitch comes from D major pentatonic, so any two fit together.
const D4 = 293.66, SCALE = [0, 2, 4, 7, 9];
const pitch = step => D4 * 2 ** ((SCALE[((step % 5) + 5) % 5] + 12 * Math.floor(step / 5)) / 12);

/** One struck-glass note: a pure tone, plus two quiet overtones that fade much faster, like a real bar or bell. */
function strike(ctx, out, step, at, { gain = .1, length = .9, pan = 0, bright = 1 } = {}) {
  const place = new StereoPannerNode(ctx, { pan });
  place.connect(out.dry);
  place.connect(out.room);
  for (const [ratio, level, fade] of [[1, 1, 1], [2.76, .22 * bright, .35], [5.4, .07 * bright, .14]]) {
    const osc = new OscillatorNode(ctx, { frequency: pitch(step) * ratio }), env = new GainNode(ctx, { gain: 0 }), end = at + length * fade;
    env.gain.setValueAtTime(0, at);
    env.gain.linearRampToValueAtTime(gain * level, at + .004);
    env.gain.exponentialRampToValueAtTime(.0001, end);
    osc.connect(env).connect(place);
    osc.start(at);
    osc.stop(end + .02);
  }
}
/** A breath of air that sweeps from one tone to another. */
function air(ctx, out, at, { from, to, length, gain }) {
  const noise = new AudioBufferSourceNode(ctx, { buffer: out.noise }), band = new BiquadFilterNode(ctx, { type: 'bandpass', Q: 1.4, frequency: from }), env = new GainNode(ctx, { gain: 0 });
  band.frequency.setValueAtTime(from, at);
  band.frequency.exponentialRampToValueAtTime(to, at + length);
  env.gain.setValueAtTime(0, at);
  env.gain.linearRampToValueAtTime(gain, at + length * .35);
  env.gain.linearRampToValueAtTime(0, at + length);
  noise.connect(band).connect(env);
  env.connect(out.dry);
  env.connect(out.room);
  noise.start(at);
  noise.stop(at + length);
}

export const SOUNDS = {
  tap: (c, o, t) => { strike(c, o, 10, t, { gain: .07, length: .14 }); },
  send: (c, o, t) => { air(c, o, t, { from: 500, to: 2600, length: .26, gain: .05 }); strike(c, o, 5, t, { gain: .07, length: .5, pan: -.15 }); strike(c, o, 8, t + .075, { gain: .08, length: .8, pan: .15 }); },
  // each change in one run is a step higher
  change: (c, o, t, n = 0) => { strike(c, o, 5 + Math.min(n, 9), t, { gain: .06, length: .7, pan: n % 2 ? .25 : -.25 }); },
  done: (c, o, t) => { [[0, 0, -.2], [5, .02, 0], [7, .11, .2], [9, .2, -.1], [12, .3, .1]].forEach(([s, d, pan], k) => strike(c, o, s, t + d, { gain: k ? .065 : .08, length: 1.9 - k * .15, pan, bright: .7 })); },
  stop: (c, o, t) => { strike(c, o, 5, t, { gain: .06, length: .3 }); strike(c, o, 2, t + .08, { gain: .06, length: .45 }); },
  fail: (c, o, t) => { strike(c, o, 1, t, { gain: .09, length: .5, bright: .3 }); strike(c, o, -1, t + .14, { gain: .1, length: .9, bright: .3 }); },
};

/** Where sounds go: straight out, and through a small warm room. */
export function output(ctx) {
  const rate = ctx.sampleRate, noise = new AudioBuffer({ length: rate, sampleRate: rate }), echo = new AudioBuffer({ length: rate * 1.4, sampleRate: rate, numberOfChannels: 2 });
  noise.getChannelData(0).forEach((_, k, d) => { d[k] = Math.random() * 2 - 1; });
  for (const side of [0, 1]) { let soft = 0; echo.getChannelData(side).forEach((_, k, d) => { const x = k / d.length; soft += ((Math.random() * 2 - 1) - soft) * (.5 - .4 * x); d[k] = soft * (1 - x) ** 3.5; }); }
  const limit = new DynamicsCompressorNode(ctx, { threshold: -12, ratio: 8, attack: .002, release: .12 });
  const dry = new GainNode(ctx), room = new GainNode(ctx, { gain: .3 });
  dry.connect(limit);
  room.connect(new ConvolverNode(ctx, { buffer: echo })).connect(limit);
  limit.connect(ctx.destination);
  return { dry, room, noise };
}

let ctx = null, out = null, rest = 0;
export const muted = () => localStorage.getItem('muted') === '1';
export const mute = off => localStorage.setItem('muted', off ? '1' : '0');
export function play(name, n) {
  if (muted() || document.fullscreenElement) return; // never during a presentation
  try {
    if (!ctx) { ctx = new AudioContext({ latencyHint: 'interactive' }); out = output(ctx); }
    clearTimeout(rest);
    ctx.resume().then(() => SOUNDS[name](ctx, out, ctx.currentTime + .005, n)).catch(() => {});
    rest = setTimeout(() => ctx.suspend(), 4000); // an idle audio device costs battery
  } catch { /* no audio device */ }
}
