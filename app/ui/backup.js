// Backs decks up through the small service in service. It holds the keys to Neon and Cloudflare R2; the app only has the person's own session.
import { join } from './join.js';
import { startProfile } from './profile.js';
import { mark, pack, unpack } from './pack.js';
import { listAll } from './list.js';
import { same as oneFile } from './bundle.js';
import { copyName, plan } from './sync.js';
import { FILE as LOOKS, parse, together } from './looks.js';
import { syncChats } from './chatsync.js';

// The service everyone's app uses. Your own (service/README.md) goes here; without one, the panel asks for an address.
const SERVICE = 'https://bardi-backup.bardi-backup.workers.dev';
const LIST = 'decks/list.js', TAKES = /\.(html|js|png|jpe?g|gif|webp|svg)$|^decks\/looks\.json$/i; // PATH in service/worker.js: one other file would stop the whole backup

const load = name => { try { return JSON.parse(localStorage.getItem(name)); } catch { return null; } };
const keep = (name, value) => value ? localStorage.setItem(name, JSON.stringify(value)) : localStorage.removeItem(name);

export function startBackup({ show, play, updates, invoke, listen, port, make, privacy, root, dot, onPulled, chats }) {
  let service = load('service') || SERVICE, user = load('user'), running = null, message = '', apart = [], twins = [], left = 0, pass = null, told = ''; // `message` is about the backup, `told` about the chats
  const face = make('div', { className: 'me' }), rest = make('div', { className: 'rest' }); // apart, so a backup that ends does not disturb somebody typing
  root.append(face, rest);

  // ---------- account ----------
  const ask = async (path, init) => {
    // a server that never answers counts as one that cannot be reached; an upload or a deletion takes as long as it needs, and so does a download that has begun
    const stop = new AbortController(), late = init?.method && path !== '/token' ? 0 : setTimeout(() => stop.abort(), 20000);
    const res = await fetch(service + path, { ...init, signal: stop.signal }).catch(why => { throw stop.signal.aborted ? new TypeError('No answer') : why; }).finally(() => clearTimeout(late));
    if (!res.ok) throw Object.assign(new Error((await res.json().catch(() => null))?.message || `The server answered ${res.status}.`), { status: res.status });
    return res;
  };
  // the session stays on this computer; every request carries a pass that lasts a few minutes
  const api = async (path, init = {}) => {
    if (!pass || pass.ends < Date.now() + 60000) {
      const data = await ask('/token', { method: 'POST', headers: { 'X-Session': user.session } }).then(r => r.json(), why => {
        if (why.status === 401) { user = pass = null; keep('user'); draw(); profile.draw(); }
        throw why;
      });
      pass = { token: data.token, ends: JSON.parse(atob(data.token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).exp * 1000 };
      if (data.session !== user.session) keep('user', user = { ...user, session: data.session });
    }
    return ask(path, { ...init, headers: { ...init.headers, Authorization: `Bearer ${pass.token}` } });
  };
  const post = async (path, body) => (await ask('/' + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json();
  const signIn = data => {
    pass = null;
    message = told = '';
    keep('user', user = { id: data.id, email: data.email, session: data.session, backup: false, chats: false }); // nothing is uploaded until they turn it on
    draw();
    profile.draw();
    profile.refresh();
    return user;
  };
  const introduce = async (found, about) => {
    const { token, session } = await (await ask('/token', { method: 'POST', headers: { 'X-Session': found.session } })).json();
    found.session = session;
    await ask('/me', { method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(about) });
  };
  // someone who signed in before Bardi asked these questions
  const finish = () => join({ make, leave: 'Not now', name: '', privacy, show, tick: () => play('change', 2), save: about => introduce(user, about) }).then(saved => { if (saved) profile.refresh(); });
  const profile = startProfile({ make, api: (...a) => api(...a), user: () => user, keep: me => keep('user', user = { ...user, me }), finish, play, root: face });
  // Google's page opens in the browser, which then calls this app back on its own address (src/server.rs)
  let back = null;
  listen('signed-in', e => back?.(new URLSearchParams(e.payload)));
  const google = async (page = show) => { // `page` shows the questions of a first sign-in
    google.stop();
    let on = true;
    const answer = new Promise((done, stop) => { back = done; google.stop = () => { on = false; back = null; stop(null); }; });
    answer.catch(() => {}); // cancelled before the address arrived
    try {
      const { url, challenge } = await post('google/start', { port });
      if (on) await invoke('open_page', { url });
      const params = await answer;
      const found = await post('google/finish', { challenge, verifier: params.get('verifier') });
      // an older service does not say `joined`, and has nowhere to keep the answers
      if (found.joined === false && !await join({ make, name: found.name, privacy, show: page, tick: () => play('change', 2), save: about => introduce(found, about) })) {
        fetch(service + '/sign-out', { method: 'POST', headers: { 'X-Session': found.session } }).catch(() => {});
        throw null; // cancelled
      }
      return signIn(found);
    } catch (why) { throw why instanceof TypeError ? new Error('The server cannot be reached. You can continue as a guest.') : why; }
  };
  google.stop = () => {};
  const forget = () => { user = pass = null; message = told = ''; apart = []; twins = []; keep('user'); light(''); draw(); profile.draw(); };

  // ---------- one backup run ----------
  const read = async path => new Uint8Array(await invoke('read_file', { path }));
  const write = (path, bytes) => invoke('write_file', bytes, { headers: { path: encodeURIComponent(path) } });
  const at = path => '/file?path=' + encodeURIComponent(path);
  const run = async () => {
    const memory = `known:${user.id}`, known = load(memory) || {}, first = !Object.keys(known).length;
    const here = await invoke('list_files'), local = here.filter(f => TAKES.test(f.path)), remote = await (await api('/files?looks=1')).json(), marks = new Map(remote.map(f => [f.path, f.mark]));
    const taken = new Set([...local, ...remote].map(f => f.path)), stamps = new Map(local.map(f => [f.path, f.stamp]));
    let pulled = false;
    left = here.length - local.length;
    apart = [];
    twins = [];
    const fetchBody = async path => unpack(path, new Uint8Array(await (await api(at(path))).arrayBuffer()));
    const pull = async (path, bytes, rev) => { await write(path, bytes); pulled = true; known[path] = { rev }; };
    const push = async (path, rev = 0) => {
      // the service refuses a write over a version this computer has not seen; the next run sorts that out
      const bytes = await read(path);
      const done = await api(at(path), { method: 'PUT', body: await pack(path, bytes), headers: { 'If-Match': String(rev), 'X-Mark': mark(bytes) } }).catch(why => { if (why.status !== 412 && !(why.status === 400 && path === LOOKS)) throw why; }); // 400: a service from before looks
      if (done) known[path] = { stamp: stamps.get(path), rev: (await done.json()).rev };
    };
    for (const step of plan(local, remote, known, oneFile)) {
      const { path, rev } = step;
      if (step.do === 'add') await push(path);
      if (step.do === 'send') await push(path, rev);
      if (step.do === 'fetch') await pull(path, await fetchBody(path), rev);
      if (step.do === 'only-in-backup') apart.push({ path, rev });
      if (step.do === 'twin') twins.push(path);
      if (step.do === 'both') {
        const mine = await read(path), theirs = marks.get(path) === mark(mine) ? mine : await fetchBody(path);
        const same = theirs.length === mine.length && theirs.every((b, k) => b === mine[k]);
        if (same) known[path] = { stamp: stamps.get(path), rev };
        else if (path === LIST && first) await pull(path, theirs, rev); // missing entries are added below
        else if (path === LOOKS) {
          const words = new TextDecoder();
          await write(path, new TextEncoder().encode(JSON.stringify(together(parse(words.decode(mine)), parse(words.decode(theirs))), null, 2) + '\n'));
          pulled = true;
          stamps.delete(path);
          await push(path, rev);
        } else {
          if (path !== LIST) { const name = copyName(path, taken); taken.add(name); await write(name, theirs); pulled = true; }
          await push(path, rev);
        }
      }
      keep(memory, known);
    }
    if (pulled) {
      for (const f of await invoke('list_files')) if (known[f.path] && !known[f.path].stamp) known[f.path].stamp = f.stamp;
      await listAll(invoke);
      keep(memory, known);
      onPulled();
    }
  };
  const backUp = () => {
    if (!user || !service || user.backup === false) return;
    return running ||= (async () => {
      light('busy');
      try { await run(); message = `Backed up at ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`; light(user?.backup === false ? '' : 'good'); }
      catch (why) { message = `Not backed up. ${why instanceof TypeError ? 'The server cannot be reached.' : why.message || why}`; light(user && user.backup !== false ? 'warn' : ''); }
      running = null;
      draw();
    })();
  };
  // the chats have a switch of their own
  let talking = null;
  const sync = () => {
    if (!user?.chats || !service || !chats.ready()) return;
    return talking ||= (async () => {
      const memory = `chats:${user.id}`, owner = user.id;
      try {
        const { long } = await syncChats({ api, box: chats, known: load(memory) || {}, save: known => { if (user?.id === owner) keep(memory, known); } });
        told = `Synced at ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.${long ? ` ${long === 1 ? 'One chat is' : `${long} chats are`} too long to sync.` : ''}`;
      } catch (why) { told = `Not synced. ${why instanceof TypeError ? 'The server cannot be reached.' : why.message || why}`; }
      talking = null;
      draw();
    })();
  };
  const syncOn = () => { keep('user', user = { ...user, chats: true }); draw(); sync(); };
  const light = name => { dot.className = `dot ${name}`; };

  // ---------- panel ----------
  const turnOn = () => { keep('user', user = { ...user, backup: true }); draw(); backUp(); };
  const h = text => make('h2', { textContent: text }), p = (text, className = '') => make('p', { textContent: text, className });
  const field = (label, props) => make('label', {}, label, make('input', { required: true, ...props }));
  const form = (kids, act) => {
    const problem = p('', 'error');
    return make('form', { onsubmit: async e => {
      e.preventDefault();
      const buttons = e.target.querySelectorAll('button');
      buttons.forEach(b => { b.disabled = true; });
      problem.textContent = '';
      try { problem.textContent = await act(Object.fromEntries(new FormData(e.target)), e.submitter?.value) || ''; }
      catch (why) { problem.textContent = why instanceof TypeError ? 'The server cannot be reached.' : why.message; }
      buttons.forEach(b => { b.disabled = false; });
    } }, ...kids, problem);
  };
  function draw() {
    if (!service) return rest.replaceChildren(h('Back up your mirages'), p('Bardi can keep a copy of your mirages on a backup service you own. Set one up with Neon and Cloudflare by following service/README.md, then paste its address here.'),
      form([field('Service address', { name: 'url', type: 'url', placeholder: 'https://bardi-backup.you.workers.dev' }), make('button', { className: 'main', textContent: 'Connect' })], ({ url }) => {
        const { origin, protocol, hostname } = new URL(url);
        if (!(protocol === 'https:' && hostname.endsWith('.workers.dev')) && hostname !== '127.0.0.1') return 'That is not the address of a Cloudflare Worker.';
        service = origin;
        keep('service', service);
        draw();
      }));
    const notes = make('button', { className: 'link', textContent: 'Read the privacy notes', onclick: privacy });
    const version = make('button', { className: 'link', textContent: 'Check for updates', onclick: updates });
    const problem = p('', 'error');
    problem.setAttribute('role', 'alert');
    if (!user) return rest.replaceChildren(h('You are a guest'), p('Your mirages stay on this computer. Sign in only if you want Bardi to keep a copy, or to open your mirages on another computer.'), ...(message ? [p(message, 'error')] : []),
      make('button', { className: 'google', textContent: 'Continue with Google', onclick: async e => {
        const own = e.target;
        if (own.dataset.waiting) return google.stop();
        own.dataset.waiting = '1';
        own.textContent = 'Waiting for your browser. Cancel';
        problem.textContent = '';
        try { await google(); } catch (why) { if (why) problem.textContent = why.message || String(why); }
        delete own.dataset.waiting;
        own.textContent = 'Continue with Google';
      } }), problem, make('div', { className: 'foot' }, notes, version));
    const on = user.backup !== false;
    const leave = make('button', { textContent: 'Sign out', onclick: async () => {
      await fetch(service + '/sign-out', { method: 'POST', headers: { 'X-Session': user.session } }).catch(() => {});
      forget();
    } });
    const erase = make('div', { className: 'erase' });
    const ready = () => erase.replaceChildren(make('button', { className: 'link', textContent: 'Delete my account and backup', onclick: () => {
      const no = make('button', { textContent: 'Keep it', onclick: ready });
      erase.replaceChildren(p('This removes your account and every mirage and chat on our server. It cannot be undone. What is on this computer stays.'),
        make('div', { className: 'row' }, make('button', { className: 'danger', textContent: 'Delete everything', onclick: async e => {
          e.target.disabled = no.disabled = true;
          try {
            await Promise.all([running, talking]); // a run that is under way must not add anything again
            keep('user', user = { ...user, backup: false, chats: false });
            await api('/delete', { method: 'POST' });
            keep(`known:${user.id}`);
            keep(`chats:${user.id}`);
            forget();
          } catch (why) { ready(); erase.prepend(p(`Not deleted. ${why instanceof TypeError ? 'The server cannot be reached.' : why.message}`, 'error')); }
        } }), no));
      no.focus();
    } }));
    ready();
    rest.replaceChildren(h(on ? 'Backup is on' : 'Backup is off'), p(on ? message || 'Checking your mirages.' : 'Your mirages are only on this computer. Turn backup on to keep a copy on our server, up to 100 MB.'),
      ...(on && left ? [p(`${left === 1 ? 'One video, sound or AVIF picture is' : `${left} videos, sounds or AVIF pictures are`} not in the backup. Keep a copy yourself.`)] : []),
      make('div', { className: 'row' }, on ? make('button', { className: 'main', textContent: 'Back up now', onclick: e => { e.target.disabled = true; backUp(); } }) : make('button', { className: 'main', textContent: 'Turn backup on', onclick: turnOn }),
        ...(on ? [make('button', { textContent: 'Turn off', onclick: () => { keep('user', user = { ...user, backup: false }); light(''); draw(); } })] : []), leave),
      ...(twins.length ? [p('Only in your backup, because this computer has another file of that name. To get it here, rename yours and back up again:'), make('ul', {}, ...twins.map(path => make('li', {}, make('span', { textContent: path.split('/').pop() }))))] : []),
      ...(apart.length ? [p('Deleted here, still in your backup:'), make('ul', {}, ...apart.map(f => make('li', {}, make('span', { textContent: f.path.split('/').pop() }), make('button', { textContent: 'Restore', onclick: () => {
        const memory = `known:${user.id}`, known = load(memory) || {};
        delete known[f.path];
        keep(memory, known);
        backUp();
      } }))))] : []),
      h(user.chats ? 'Chat sync is on' : 'Chat sync is off'), p(user.chats ? told || 'Checking your chats.' : 'Your chats are only on this computer. Turn this on to go on with them on another one. We then keep your messages on our server. Attached files stay here.'),
      make('div', { className: 'row' }, make('button', { className: user.chats ? '' : 'main', textContent: user.chats ? 'Stop syncing chats' : 'Sync my chats', onclick: () => { if (!user.chats) return syncOn(); keep('user', user = { ...user, chats: false }); told = ''; draw(); } })),
      make('div', { className: 'foot' }, notes, version, erase));
  }
  draw();
  profile.draw();
  profile.refresh();
  backUp();
  setTimeout(sync); // the chats are ready once the app has started
  setInterval(() => { if (!document.hidden) { backUp(); sync(); } }, 60000);
  return { google, turnOn, syncOn, api, open: ask, user: () => user };
}
