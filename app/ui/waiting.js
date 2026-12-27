// What a person sees while the assistant works: a small desert where something is always going on, what the assistant does right now, and a tip.
// There is no clock on purpose: a counter only makes a wait feel longer. Only the scene in view moves (app.css, "the wait").
import { CAT } from './welcome.js';

const walker = k => `<g class="walker" style="--k:${k}"><path class="leg" d="M-8 10v14"/><path class="leg two" d="M8 10v14"/><g class="card"><rect x="-19" y="-14" width="38" height="25" rx="4"/>${['<path d="M-12-6H4M-12 1h12"/>', '<path d="M-10 6v-6M-2 6v-13M6 6v-9"/>', '<circle cx="0" cy="-2" r="5.5"/>'][k]}</g></g>`;
const SCENES = [
  `<g class="hop"><g class="bounce"><circle class="ball" cx="0" cy="-9" r="9"/></g></g>`,
  `<g transform="translate(160 50)"><rect class="sheet" x="-62" y="-36" width="124" height="72" rx="7"/><path class="title" d="M-48-20H8"/><g class="bars"><rect x="-48" y="-4" width="14" height="28"/><rect x="-27" y="-10" width="14" height="34"/><rect x="-6" y="4" width="14" height="20"/></g><circle class="spot" cx="36" cy="8" r="13"/></g>`,
  `<g class="caravan">${[0, 1, 2].map(k => `<g transform="translate(${-k * 58} 0)">${walker(k)}</g>`).join('')}</g>`,
  `<g transform="translate(72 -25) scale(.35)"><g class="cat">${CAT}</g><path class="purr" d="M206 246q-14-20 0-40M182 256q-20-30 0-60M484 236q14-20 0-40M508 246q20-30 0-60"/></g>`,
];
const TIPS = ['Point at something on a slide, then ask to change “this”.', 'Attach a picture, and ask for slides that look like it.', 'Undo changes, under each answer, brings the old slides back.', 'Press P to present and E to edit.', 'Click any text on a slide to write it yourself.',
  'Attach an old PowerPoint, and ask for something better.', 'Say who will watch. The slides get better.', 'Press O to see all slides, then drag them into another order.', 'You can open another chat while this one works.', 'Not happy with a slide? Say what bothers you, in your own words.'];
const LONGER = ['Thinking', 'Looking for the one idea that matters', 'Trying a stronger opening', 'Deciding what to leave out', 'Lining things up'];

/** Gives { el, say(words), end() }. `say` shows what the assistant is doing. */
export function waiting(make) {
  const stage = make('div', { className: 'stage-w', ariaHidden: 'true' }), now = make('span', { className: 'now-w', textContent: 'Thinking' }), tip = make('p', { className: 'tip', ariaHidden: 'true' });
  stage.innerHTML = `<svg viewBox="0 0 320 104" preserveAspectRatio="xMidYMax slice"><circle class="moon" cx="272" cy="26" r="11"/><path class="dune far" d="M-200 80C-60 48 60 62 150 76S330 58 520 74V110H-200z"/>${SCENES.map(s => `<g class="act">${s}</g>`).join('')}<path class="dune" d="M-200 94C-40 82 90 90 190 87S380 92 520 84V110H-200z"/></svg>`;
  const el = make('div', { className: 'wait busy-w' }, stage, make('div', { className: 'doing' }, make('i'), make('i'), make('i'), now), tip), acts = [...stage.querySelectorAll('.act')];
  let turn = Math.floor(Math.random() * 60), thought = 0, words = 'Thinking';
  const swap = (node, text) => { if (node.textContent === text) return; node.textContent = text; node.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 350, easing: 'ease-out' }); };
  const show = () => { acts.forEach((a, k) => a.classList.toggle('on', k === turn % acts.length)); swap(tip, TIPS[turn % TIPS.length]); turn++; };
  show();
  const clock = setInterval(() => { show(); if (words === 'Thinking') swap(now, LONGER[++thought % LONGER.length]); }, 7000);
  return {
    el,
    say(text) { if (text === words) return; words = text; thought = 0; swap(now, text); },
    end() {
      clearInterval(clock);
      if (matchMedia('(prefers-reduced-motion: reduce)').matches || !el.isConnected) return el.remove();
      el.style.overflow = 'hidden'; // closes instead of vanishing, so the answer does not jump
      el.animate([{ height: `${el.offsetHeight}px`, opacity: 1 }, { height: 0, opacity: 0 }], { duration: 260, easing: 'cubic-bezier(.23, 1, .32, 1)' }).finished.finally(() => el.remove());
    },
  };
}
