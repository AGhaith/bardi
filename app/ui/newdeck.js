// A new deck, in three steps: its title, its look, and who writes it. The slide next to the questions fills in while you answer.
import { desert } from './desert.js';
import { LAND, size, RTL } from './starter.js';

const LOOKS = [['', 'Papyrus'], ['broadsheet', 'Broadsheet'], ['blueprint', 'Blueprint'], ['glacier', 'Glacier'], ['fig', 'Fig']]; // as in engine/kit.js
const WAYS = [['hand', 'Fill it in yourself', 'You get five slides that already move. Replace the words.'], ['chat', 'Let the chat write it', 'You get the first slide, with the chat open next to it.']];

/** `create` makes the deck and opens it behind this page; `chat` opens the chat with a message to send. */
export function newDeck({ make, play, shown, done, create, chat }) {
  const art = make('div', { className: 'pile', ariaHidden: 'true' }), name = make('b'), words = make('p', { className: 'bubble' });
  for (let k = 4; k >= 0; k--) {
    const leaf = make('div', { className: k ? 'leaf' : 'leaf front', style: `--k:${k}` });
    leaf.innerHTML = `<i class="disc"></i><svg class="hills" viewBox="0 0 2040 620" preserveAspectRatio="none">${LAND}</svg>`;
    if (!k) leaf.append(name);
    art.append(leaf);
  }
  art.append(words);
  const { root, still, show, paint, close, button, h, p } = desert({ make, art, done });
  root.classList.add('new-deck');
  let title = '', look = '', way = 'hand', at = 0, busy = false;

  const message = () => `Write the rest of this mirage about ${title}`;
  const picture = () => {
    name.textContent = title || 'Your title';
    name.classList.toggle('blank', !title);
    name.style.fontSize = `${size(title) / 19.2}cqw`;
    art.dir = RTL.test(title) ? 'rtl' : 'ltr';
    art.dataset.wear = look;
    words.textContent = message();
    root.dataset.way = way;
  };
  const leave = () => { removeEventListener('keydown', keys, true); close(); };
  const keys = e => { if (e.key === 'Escape' && !busy) { e.preventDefault(); e.stopPropagation(); leave(); } };
  const go = step => { play('tap'); page(step); };
  const options = (all, now, pick, draw, className) => {
    const box = make('div', { className });
    box.setAttribute('role', 'radiogroup');
    box.setAttribute('aria-labelledby', 'welcome-title');
    box.append(...all.map((one, k) => make('label', {}, make('input', { type: 'radio', name: className, value: one[0], checked: one[0] === now, onclick: e => e.target.focus() /* Safari does not, and then Enter does nothing */, onchange: () => { pick(one[0]); play('change', k); picture(); } }), ...draw(one))));
    return box;
  };

  const page = step => {
    at = step;
    const wrong = p('', 'error'), dots = make('div', { className: 'steps' }, ...[0, 1, 2].map(k => make('i', { className: k === step ? 'on' : '' })));
    wrong.setAttribute('role', 'alert');
    dots.setAttribute('role', 'img');
    dots.setAttribute('aria-label', `Step ${step + 1} of 3`);
    const yes = make('button', { className: 'main', textContent: step < 2 ? 'Next' : 'Create mirage' });
    let ask, field;
    if (step === 0) {
      field = make('input', { value: title, maxLength: 120, autocomplete: 'off', placeholder: 'How coffee is made', oninput: () => { title = field.value.trim(); wrong.textContent = ''; picture(); } });
      ask = make('label', { className: 'title' }, 'Title', field);
    }
    if (step === 1) ask = options(LOOKS, look, v => { look = v; }, ([v, label]) => { const dot = make('i'); dot.dataset.wear = v; return [dot, make('span', { textContent: label })]; }, 'looks');
    if (step === 2) ask = options(WAYS, way, v => { way = v; }, ([, label, about]) => [make('span', {}, make('b', { textContent: label }), make('small', { textContent: about }))], 'ways');
    const next = async e => {
      e.preventDefault();
      if (busy) return;
      if (step === 0 && !title) { wrong.textContent = 'Type a title first.'; play('fail'); return field.focus(); }
      if (step < 2) return go(step + 1);
      busy = true;
      form.inert = true;
      try {
        const { there } = await create(title, look, way === 'chat'); // the file is written; from here on nothing can go wrong
        play('done');
        paint('made', false, h('Here is your mirage')); // the night ends and the sun comes up
        root.classList.add('made');
        await Promise.all([there, new Promise(done => setTimeout(done, still ? 0 : 1500))]);
        if (way === 'chat') chat(message()); // under the page, so the circle closes on the deck with the chat next to it
        leave();
      } catch (why) {
        busy = false;
        form.inert = false;
        wrong.textContent = why?.message || String(why);
        yes.focus(); // so Enter tries again
        play('fail');
      }
    };
    const form = make('form', { onsubmit: next }, ask, ...(step === 1 ? [p('You can change it later, or ask the chat for a look of your own.', 'note')] : []), wrong, make('div', { className: 'row' }, yes, step ? button('Back', () => go(step - 1)) : button('Cancel', () => { play('tap'); leave(); }), dots));
    form.querySelectorAll('.row button:not(.main)').forEach(b => { b.type = 'button'; });
    paint(['title', 'look', 'way'][step], true, h(['What is your mirage about?', 'Pick a look', 'Who writes it?'][step]), form);
    (field || form.querySelector('input:checked')).focus({ preventScroll: true });
    picture();
  };
  addEventListener('keydown', keys, true);
  root.classList.add('calm');
  picture();
  show(shown).finally(() => page(0));
}
