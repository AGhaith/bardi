// Shares one deck: its single-file copy goes to the service, which answers with a link that stays the same after updates.
import { code } from './code.js';
import { pack } from './pack.js';

const when = at => new Date(at).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export function startShare({ called, account, make, root, copy, invoke, play, offer, fileBox }) {
  let saving = null, offered = null; // kept while the panel is redrawn, so nothing typed is lost
  let deck = null, links = null, busy = '', failed = '', owner = null;
  const h = text => make('h2', { textContent: text }), p = (text, className = '') => make('p', { textContent: text, className });
  const button = (textContent, onclick, className = '') => make('button', { textContent, onclick, className, disabled: !!busy });
  const route = (name, path) => `/${name}?path=${encodeURIComponent(path)}`;
  const problem = () => { const line = p(failed, 'error'); line.setAttribute('role', 'alert'); return line; };
  const act = (word, work) => async () => {
    busy = word;
    failed = '';
    draw();
    try { await work(); }
    catch (why) { failed = why instanceof TypeError ? 'The server cannot be reached.' : why?.message || String(why || ''); }
    busy = '';
    draw();
  };
  const load = act('Looking for your links', async () => { links = await (await account.api('/shares')).json(); });
  const publish = path => act('Preparing your mirage', async () => {
    const { html, title } = await copy(path);
    const body = await pack('deck.html', new TextEncoder().encode(html));
    if (body.length > 20 * 1024 * 1024) throw new Error('This mirage is larger than 20 MB. Use smaller pictures or videos, then try again.');
    const link = await (await account.api(route('share', path), { method: 'PUT', body, headers: { 'X-Title': encodeURIComponent(title) } })).json();
    links = [...links.filter(l => l.path !== path), link];
    play('done');
  });
  const unshare = async path => {
    await account.api(route('unshare', path), { method: 'POST' });
    links = links?.filter(l => l.path !== path);
  };
  const stop = path => act('Turning the link off', () => unshare(path));
  const savePicture = (svg, name) => act('Saving the code', async () => {
    note = '';
    const image = new Image(), size = 2000, canvas = Object.assign(document.createElement('canvas'), { width: size, height: size });
    image.src = 'data:image/svg+xml,' + encodeURIComponent(svg.replace('<svg ', `<svg width="${size}" height="${size}" `));
    await image.decode();
    canvas.getContext('2d').drawImage(image, 0, 0, size, size);
    const blob = await new Promise(done => canvas.toBlob(done, 'image/png'));
    const saved = await invoke('save_deck', new Uint8Array(await blob.arrayBuffer()), { headers: { name: encodeURIComponent(`${name} code`) } });
    note = saved ? `Saved as ${saved}.` : ''; // nothing after the save window was closed
  });
  let note = '';
  // across the window, so phones read it from a few steps away
  const large = (svg, from) => {
    const box = make('dialog', { className: 'code-large', innerHTML: svg, onclick: () => box.close(), onclose: () => { box.remove(); from.focus(); } });
    box.setAttribute('aria-label', 'Code that opens the link. Press Escape to close');
    document.body.append(box);
    box.showModal();
  };

  const linkCard = link => {
    const field = make('input', { value: link.url.replace('https://', ''), readOnly: true, ariaLabel: 'Link', onfocus: e => e.target.select() });
    const svg = code(link.url.toUpperCase()), picture = make('button', { className: 'code', innerHTML: svg, title: 'Show it large', onclick: () => { play('tap'); large(svg, picture); } });
    picture.setAttribute('aria-label', 'Code that opens the link. Show it large');
    const copied = button('Copy link', async () => {
      try { await navigator.clipboard.writeText(link.url); } catch { field.value = link.url; field.select(); document.execCommand('copy'); }
      copied.textContent = 'Copied';
      play('tap');
      setTimeout(() => { copied.textContent = 'Copy link'; }, 1600);
    }, 'main');
    const end = make('div', { className: 'erase' });
    const ready = () => end.replaceChildren(button('Stop sharing', () => {
      const no = button('Keep it', ready);
      end.replaceChildren(p('The link and every printed code stop working. Sharing again makes a new link.'), make('div', { className: 'row' }, button('Stop sharing', stop(link.path), 'danger'), no));
      no.focus();
    }, 'link'));
    ready();
    return [h('Shared'), picture, field, make('div', { className: 'row' }, copied, button('Save as a PNG', savePicture(svg, link.path.slice(6, -5)), 'again')),
      ...(note ? [p(note)] : []),
      p(`People see the mirage as it was on ${when(link.at)}. Later changes stay with you until you update it.`),
      make('div', { className: 'row' }, button('Update shared mirage', publish(link.path), 'again')), problem(), end];
  };
  function draw() {
    const user = account.user();
    if (user?.id !== owner) { owner = user?.id; links = null; }
    const link = links?.find(l => l.path === deck), others = links?.filter(l => l.path !== deck) || [];
    let kids;
    if (!user) {
      const wait = button('Continue with Google', async e => {
        const own = e.target;
        if (own.dataset.waiting) return account.google.stop();
        own.dataset.waiting = '1';
        own.textContent = 'Waiting for your browser. Cancel';
        failed = '';
        try { await account.google(); return void load(); } catch (why) { failed = why ? why.message || String(why) : ''; }
        draw();
      }, 'google');
      kids = [h('Share this mirage'), p('Get a link and a code that open this mirage in any browser. Sign in first, so that only you can update it or turn it off.'), wait, problem()];
    } else if (busy) kids = [h(link ? 'Shared' : 'Share this mirage'), p(busy, 'wait')];
    else if (!links) kids = [h('Share this mirage'), problem(), button('Try again', load, 'again')];
    else if (link) kids = linkCard(link);
    else kids = [h('Share this mirage'), p(`Make a link and a code that open this mirage in any browser. Anyone who has the link can watch it, but not edit it. ${user.me?.username ? `It says “Made by @${user.me.username}”. ` : ''}Your notes and hidden slides are left out.`),
      button('Make a link', publish(deck), 'main'), problem()];
    if (user && !busy && others.length) kids.push(make('div', { className: 'foot' }, p('Your other shared mirages'), make('ul', {}, ...others.map(l => make('li', {}, make('span', { textContent: called(l.path), dir: 'auto' }), button('Stop sharing', stop(l.path)))))));
    if (user) { if (offered?.path !== deck || offered.user !== user.id) offered = { path: deck, user: user.id, box: offer(deck) }; kids.push(offered.box); }
    if (saving?.path !== deck) saving = { path: deck, box: fileBox(deck) };
    root.replaceChildren(...kids, saving.box);
  }
  return {
    /** Whether a deck has a link that works. */
    async linked(path) {
      const user = account.user();
      if (!user) return false;
      if (user.id !== owner) { owner = user.id; links = null; }
      links ??= await (await account.api('/shares')).json();
      return links.some(l => l.path === path);
    },
    unshare,
    /** Shows the panel for a deck. Called when it opens and when another deck comes on screen. */
    show(path) {
      if (path !== deck) { failed = note = ''; deck = path; }
      if (offered?.path === deck) offered.box.refresh();
      if (account.user() && !links && !busy) load(); else if (!busy) draw();
    },
  };
}
