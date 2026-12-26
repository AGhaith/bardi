// Asked once, after the first sign-in: full name, username and date of birth. The service checks all three again.
const YOUNGEST = 7;

/** Resolves true once `save` accepts the answers, false when the person cancels. */
export function join({ make, name, privacy, save }) {
  const day = new Date();
  day.setFullYear(day.getFullYear() - YOUNGEST);
  const latest = [day.getFullYear(), day.getMonth() + 1, day.getDate()].map(n => String(n).padStart(2, '0')).join('-');
  const problem = make('p', { className: 'error' });
  problem.setAttribute('role', 'alert');
  const field = (label, hint, props) => {
    const input = make('input', { required: true, id: `join-${props.name}`, ...props }), title = make('label', { textContent: label, htmlFor: input.id });
    if (!hint) return make('div', {}, title, input);
    input.setAttribute('aria-describedby', `${input.id}-hint`);
    return make('div', {}, title, input, make('p', { textContent: hint, id: `${input.id}-hint` }));
  };
  const ok = make('button', { className: 'main', textContent: 'Continue' }), no = make('button', { type: 'button', textContent: 'Cancel sign-in', onclick: () => box.close() });
  const form = make('form', {},
    make('h2', { textContent: 'Tell us who you are', id: 'join-title' }),
    field('Full name', '', { name: 'name', value: name, maxLength: 80, autocomplete: 'name' }),
    field('Username', '3 to 20 letters, numbers or underscores.', { name: 'username', pattern: '[A-Za-z0-9_]{3,20}', title: '3 to 20 letters, numbers or underscores', maxLength: 20, autocomplete: 'username', autocapitalize: 'off', spellcheck: false }),
    field('Date of birth', 'Only for our own statistics. Nobody else sees it.', { name: 'born', type: 'date', min: '1900-01-01', max: latest, autocomplete: 'bday' }),
    problem, make('div', { className: 'row' }, ok, no), make('button', { type: 'button', className: 'link', textContent: 'Read the privacy notes', onclick: privacy }));
  const box = make('dialog', { className: 'join' }, form);
  box.setAttribute('aria-labelledby', 'join-title');
  document.body.append(box);
  box.showModal();
  form.elements[name ? 'username' : 'name'].focus();
  return new Promise(done => {
    let saved = false;
    box.onclose = () => { box.remove(); done(saved); };
    box.oncancel = e => { if (ok.disabled) e.preventDefault(); }; // Escape while the answers are on their way
    form.onsubmit = async e => {
      e.preventDefault();
      ok.disabled = no.disabled = true;
      problem.textContent = '';
      try { await save(Object.fromEntries(new FormData(form))); saved = true; box.close(); }
      catch (why) { problem.textContent = why instanceof TypeError ? 'The server cannot be reached. Try again.' : why.message; }
      ok.disabled = no.disabled = false;
    };
  });
}
