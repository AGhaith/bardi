// Asked once, after the first sign-in: full name, username and date of birth. The service checks all three again.
import { dateField } from './date.js';

const YOUNGEST = 7;

/** `show(title, form)` puts it on screen and returns how to take it away. Resolves true once `save` accepts the answers, false when the person cancels. */
export function join({ make, name, privacy, save, show, tick, leave: out = 'Cancel sign-in' }) {
  const day = new Date();
  day.setFullYear(day.getFullYear() - YOUNGEST);
  const latest = [day.getFullYear(), day.getMonth() + 1, day.getDate()].map(n => String(n).padStart(2, '0')).join('-');
  const problem = make('p', { className: 'error' });
  problem.setAttribute('role', 'alert');
  const field = (label, hint, props) => {
    const input = props.min ? dateField({ make, id: `join-${props.name}`, ...props }) : make('input', { required: true, id: `join-${props.name}`, ...props }), title = make('label', { textContent: label, htmlFor: `join-${props.name}` });
    if (!hint) return make('div', {}, title, input);
    if (!props.min) input.setAttribute('aria-describedby', `join-${props.name}-hint`);
    return make('div', {}, title, input, make('p', { textContent: hint, id: `join-${props.name}-hint` }));
  };
  const ok = make('button', { className: 'main big', textContent: 'Continue' }), no = make('button', { type: 'button', textContent: out, onclick: () => end(false) });
  const form = make('form', { className: 'join' },
    field('Full name', '', { name: 'name', value: name, maxLength: 80, autocomplete: 'name' }),
    field('Username', '3 to 20 letters, numbers or underscores.', { name: 'username', pattern: '[A-Za-z0-9_]{3,20}', title: '3 to 20 letters, numbers or underscores', maxLength: 20, autocomplete: 'username', autocapitalize: 'off', spellcheck: false }),
    field('Date of birth', 'Only for our own statistics. Nobody else sees it.', { name: 'born', min: '1900-01-01', max: latest, start: 2000, tick, late: `Bardi is for people aged ${YOUNGEST} and over.` }),
    problem, make('div', { className: 'row' }, ok, no), make('div', { className: 'small' }, make('button', { type: 'button', textContent: 'Read the privacy notes', onclick: privacy })));
  let end;
  return new Promise(done => {
    const leave = show('Tell us who you are', form);
    end = saved => { form.inert = true; leave(); done(saved); };
    form.onkeydown = e => { if (e.key === 'Escape' && !ok.disabled) end(false); }; // not while the answers are on their way
    form.onsubmit = async e => {
      e.preventDefault();
      ok.disabled = no.disabled = true;
      problem.textContent = '';
      try { await save(Object.fromEntries(new FormData(form))); return end(true); }
      catch (why) { problem.textContent = why instanceof TypeError ? 'The server cannot be reached. Try again.' : why.message; }
      ok.disabled = no.disabled = false;
    };
  });
}
