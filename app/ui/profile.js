// The top of the Account panel: picture, name and username. The service keeps them and holds the 14 day rule.
const SIDE = 256, VIEW = 200; // pixels that are kept, and the size of the round window you place it in

const open = async file => { // through a data: address, because the app's own rules allow no other kind
  const img = new Image();
  img.src = await new Promise((done, stop) => { const r = new FileReader(); r.onload = () => done(r.result); r.onerror = stop; r.readAsDataURL(file); });
  await img.decode();
  if (!img.naturalWidth) throw new Error('empty');
  return img;
};

/** `user()` is the signed-in account, `keep(me)` remembers the answer for the next start, `finish()` asks the questions of a first sign-in. */
export function startProfile({ make, api, user, keep, finish, play, root }) {
  const p = (textContent, className = '') => make('p', { textContent, className });
  const button = (textContent, onclick, className = '') => make('button', { type: 'button', textContent, onclick, className });
  const why = e => e instanceof TypeError ? 'The server cannot be reached.' : e.message;
  const problem = p('', 'error');
  problem.setAttribute('role', 'alert');
  const pick = make('input', { type: 'file', accept: 'image/*', hidden: true, onchange: async () => {
    const [file] = pick.files;
    pick.value = '';
    if (!file) return;
    try { place(await open(file)); } catch { portrait(); problem.textContent = 'That picture cannot be opened. Try a JPEG or PNG.'; }
  } });
  const send = async (path, body, said) => {
    const id = user()?.id, me = await (await api(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json();
    if (user()?.id !== id) return; // signed out while it was on its way
    keep(me);
    play('done');
    draw(said);
  };
  const face = me => {
    const el = make('span', { className: 'face' });
    if (me?.picture) el.append(make('img', { src: me.picture, alt: '' }));
    else el.textContent = [...(me?.name || user().email)][0].toUpperCase();
    return el;
  };

  function draw(said = '') {
    const me = user()?.me;
    root.hidden = !user();
    problem.textContent = '';
    if (!user()) return root.replaceChildren();
    const who = make('div', { className: 'who' }, face(me), make('div', {}, ...(me?.joined ? [make('strong', { textContent: me.name }), p(`@${me.username}`, 'at')] : []), p(user().email)));
    if (!me) return root.replaceChildren(who); // offline before the first answer, or a service from before usernames
    if (!me.joined) return root.replaceChildren(who, p('You have not chosen a username yet.'), make('div', { className: 'row' }, button('Finish your profile', finish, 'main')));
    const later = me.next && new Date(me.next) > new Date();
    const note = p(said || (later ? `You can change your username again on ${new Date(me.next).toLocaleDateString([], { day: 'numeric', month: 'long', year: 'numeric' })}.` : ''), 'note');
    note.setAttribute('role', 'status');
    const edit = button('', portrait, 'edit');
    edit.title = edit.ariaLabel = me.picture ? 'Change your picture' : 'Add a picture';
    who.firstChild.replaceWith(edit);
    edit.append(face(me));
    edit.insertAdjacentHTML('beforeend', '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l1-4.5L16.5 4a2.1 2.1 0 0 1 3 0l.5.5a2.1 2.1 0 0 1 0 3L8.5 19zM14.5 6l3.5 3.5"/></svg>');
    root.replaceChildren(who, ...(later ? [] : [make('div', { className: 'row' }, button('Change username', rename))]), note, problem);
  }

  const back = () => { draw(); root.querySelector('.edit')?.focus(); };
  // what you have now, and what to do with it
  function portrait() {
    const me = user().me, all = [];
    const choose = button(me.picture ? 'Change picture' : 'Choose a picture', () => pick.click(), 'main');
    all.push(choose);
    if (me.picture) all.push(button('Remove', async () => {
      all.forEach(b => { b.disabled = true; });
      try { await send('/me/picture', { picture: '' }); }
      catch (x) { problem.textContent = why(x); all.forEach(b => { b.disabled = false; }); }
    }));
    all.push(button('Cancel', back));
    problem.textContent = '';
    const view = make('div', { className: 'place', onkeydown: e => { if (e.key === 'Escape') back(); } }, face(me), p(me.picture ? 'Do you want to change your picture?' : 'Do you want to add a picture?'), make('div', { className: 'row' }, ...all), problem, pick);
    root.replaceChildren(view);
    choose.focus({ preventScroll: true });
  }

  function rename() {
    const me = user().me, input = make('input', { name: 'username', value: me.username, required: true, pattern: '[A-Za-z0-9_]{3,20}', title: '3 to 20 letters, numbers or underscores', maxLength: 20, autocomplete: 'off', autocapitalize: 'off', spellcheck: false });
    const ok = make('button', { className: 'main', textContent: 'Save' }), no = button('Cancel', () => { draw(); root.querySelector('.row button')?.focus(); });
    input.setAttribute('aria-describedby', 'rename-hint');
    problem.textContent = '';
    const form = make('form', { onkeydown: e => { if (e.key === 'Escape' && !ok.disabled) no.click(); }, onsubmit: async e => {
      e.preventDefault();
      if (input.value.toLowerCase() === me.username) return no.click();
      ok.disabled = no.disabled = true;
      problem.textContent = '';
      try { await send('/me/username', { username: input.value }); }
      catch (x) { problem.textContent = why(x); ok.disabled = no.disabled = false; if (x.status === 409) refresh(true); }
    } }, make('label', {}, 'New username', input), make('p', { id: 'rename-hint', textContent: 'After this change you have to wait 14 days before the next one.' }), problem, make('div', { className: 'row' }, ok, no));
    root.replaceChildren(root.firstChild, form);
    input.select();
  }

  // ---------- placing the picture: drag it, zoom it, or use the arrow keys ----------
  function place(img) {
    const fit = VIEW / Math.min(img.naturalWidth, img.naturalHeight), canvas = make('canvas', { width: VIEW * 2, height: VIEW * 2, tabIndex: 0 });
    let zoom = 1, x = 0, y = 0; // how far the middle of the picture is from the middle of the circle
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', 'Your picture. Drag it, or move it with the arrow keys.');
    const paint = (on, side) => {
      const ink = on.getContext('2d'), s = side / VIEW, w = img.naturalWidth * fit * zoom, h = img.naturalHeight * fit * zoom, edge = v => (v - VIEW) / 2;
      x = Math.max(-edge(w), Math.min(edge(w), x));
      y = Math.max(-edge(h), Math.min(edge(h), y));
      ink.fillStyle = '#f3e3c8'; // behind a see-through picture
      ink.fillRect(0, 0, side, side);
      ink.imageSmoothingQuality = 'high';
      ink.drawImage(img, (VIEW / 2 + x - w / 2) * s, (VIEW / 2 + y - h / 2) * s, w * s, h * s);
    };
    const show = () => paint(canvas, VIEW * 2);
    const size = make('input', { type: 'range', min: 1, max: 4, step: .01, value: 1, oninput: () => { const was = zoom; zoom = Number(size.value); x *= zoom / was; y *= zoom / was; show(); } });
    canvas.onpointerdown = e => { canvas.setPointerCapture(e.pointerId); canvas.onpointermove = m => { x += m.movementX; y += m.movementY; show(); }; };
    canvas.onpointerup = canvas.onlostpointercapture = () => { canvas.onpointermove = null; };
    canvas.onwheel = e => { e.preventDefault(); size.value = Number(size.value) - e.deltaY * .004; size.oninput(); };
    canvas.onkeydown = e => { const step = { ArrowLeft: [-8, 0], ArrowRight: [8, 0], ArrowUp: [0, -8], ArrowDown: [0, 8] }[e.key]; if (step) { e.preventDefault(); x += step[0]; y += step[1]; show(); } };
    const ok = make('button', { type: 'button', className: 'main', textContent: 'Save picture', onclick: async () => {
      const small = make('canvas', { width: SIDE, height: SIDE });
      paint(small, SIDE);
      ok.disabled = no.disabled = true;
      problem.textContent = '';
      try { await send('/me/picture', { picture: small.toDataURL('image/jpeg', .85) }); }
      catch (x) { problem.textContent = why(x); ok.disabled = no.disabled = false; }
    } }), no = button('Cancel', back);
    show();
    problem.textContent = '';
    root.replaceChildren(make('div', { className: 'place' }, canvas, make('label', {}, 'Zoom', size)), problem, make('div', { className: 'row' }, ok, no));
    canvas.focus({ preventScroll: true });
  }

  const refresh = async quiet => {
    const id = user()?.id;
    if (!id) return;
    try {
      const me = await (await api('/me')).json();
      if (user()?.id !== id || typeof me.joined !== 'boolean') return;
      keep(me);
      if (!quiet && !root.querySelector('form, .place')) draw(); // never under somebody's hands
    } catch { /* an older service, or no connection: what was known stays */ }
  };
  return { draw, refresh };
}
