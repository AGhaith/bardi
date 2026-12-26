// Backs decks up through the small service in app/backup. It holds the keys to Neon and Cloudflare R2; the app only has the person's own session.
import { copyName, listMissing, plan } from './sync.js';

// The service everyone's app uses. Until it is filled in, people can connect their own under Backup.
const SERVICE = '';
const LIST = 'decks/list.js';

const load = name => { try { return JSON.parse(localStorage.getItem(name)); } catch { return null; } };
const keep = (name, value) => value ? localStorage.setItem(name, JSON.stringify(value)) : localStorage.removeItem(name);

export function startBackup({ invoke, make, root, dot, onPulled }) {
  let service = load('service') || SERVICE, user = load('user'), running = null, message = '', apart = [], pass = null;

  // ---------- account ----------
  const ask = async (path, init) => {
    const res = await fetch(service + path, init);
    if (!res.ok) throw Object.assign(new Error((await res.json().catch(() => null))?.message || `The server answered ${res.status}.`), { status: res.status });
    return res;
  };
  // the session stays on this computer; every request carries a pass that lasts a few minutes
  const api = async (path, init = {}) => {
    if (!pass || pass.ends < Date.now() + 60000) {
      const data = await ask('/token', { method: 'POST', headers: { 'X-Session': user.session } }).then(r => r.json(), why => {
        if (why.status === 401) { user = pass = null; keep('user'); draw(); }
        throw why;
      });
      pass = { token: data.token, ends: JSON.parse(atob(data.token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).exp * 1000 };
      if (data.session !== user.session) keep('user', user = { ...user, session: data.session });
    }
    return ask(path, { ...init, headers: { ...init.headers, Authorization: `Bearer ${pass.token}` } });
  };
  const signIn = async (path, body) => {
    const data = await (await ask('/' + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json();
    if (data.confirm) return false; // a new account that still has to confirm its email
    pass = null;
    keep('user', user = { id: data.id, email: data.email, session: data.session });
    return true;
  };

  // ---------- one backup run ----------
  const read = async path => new Uint8Array(await invoke('read_file', { path }));
  const write = (path, bytes) => invoke('write_file', bytes, { headers: { path: encodeURIComponent(path) } });
  const at = path => '/file?path=' + encodeURIComponent(path);
  const run = async () => {
    const memory = `known:${user.id}`, known = load(memory) || {}, first = !Object.keys(known).length;
    const local = await invoke('list_files'), remote = await (await api('/files')).json();
    const taken = new Set([...local, ...remote].map(f => f.path)), stamps = new Map(local.map(f => [f.path, f.stamp]));
    let pulled = false;
    apart = [];
    const fetchBody = async path => new Uint8Array(await (await api(at(path))).arrayBuffer());
    const pull = async (path, bytes, rev) => { await write(path, bytes); pulled = true; known[path] = { rev }; };
    const push = async (path, rev = 0) => {
      // the service refuses a write over a version this computer has not seen; the next run sorts that out
      const done = await api(at(path), { method: 'PUT', body: await read(path), headers: { 'If-Match': String(rev) } }).catch(why => { if (why.status !== 412) throw why; });
      if (done) known[path] = { stamp: stamps.get(path), rev: (await done.json()).rev };
    };
    for (const step of plan(local, remote, known)) {
      const { path, rev } = step;
      if (step.do === 'add') await push(path);
      if (step.do === 'send') await push(path, rev);
      if (step.do === 'fetch') await pull(path, await fetchBody(path), rev);
      if (step.do === 'only-in-backup') apart.push({ path, rev });
      if (step.do === 'both') {
        const theirs = await fetchBody(path), mine = await read(path);
        const same = theirs.length === mine.length && theirs.every((b, k) => b === mine[k]);
        if (same) known[path] = { stamp: stamps.get(path), rev };
        else if (path === LIST && first) await pull(path, theirs, rev); // missing entries are added below
        else {
          if (path !== LIST) { const name = copyName(path, taken); taken.add(name); await write(name, theirs); pulled = true; }
          await push(path, rev);
        }
      }
      keep(memory, known);
    }
    if (pulled) {
      const now = await invoke('list_files'), text = new TextDecoder();
      for (const f of now) if (known[f.path] && !known[f.path].stamp) known[f.path].stamp = f.stamp;
      const list = text.decode(await read(LIST));
      const decks = await Promise.all(now.filter(f => f.path.endsWith('.html') && !list.includes(f.path)).map(async f => {
        const page = new DOMParser().parseFromString(text.decode(await read(f.path)), 'text/html');
        return { path: f.path, title: page.title || f.path.slice(6, -5), slides: page.querySelectorAll('.stage > section').length, date: new Date().toISOString().slice(0, 10) };
      }));
      const next = listMissing(list, decks);
      if (next !== list) await write(LIST, new TextEncoder().encode(next));
      keep(memory, known);
      onPulled();
    }
  };
  const backUp = () => {
    if (!user || !service) return;
    return running ||= (async () => {
      light('busy');
      try { await run(); message = `Backed up at ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`; light('good'); }
      catch (why) { message = `Not backed up. ${why instanceof TypeError ? 'The server cannot be reached.' : why.message || why}`; light(user ? 'warn' : ''); }
      running = null;
      draw();
    })();
  };
  const light = name => { dot.className = `dot ${name}`; };

  // ---------- panel ----------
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
    if (!service) return root.replaceChildren(h('Back up your decks'), p('Bardi can keep a copy of your decks on a backup service you own. Set one up with Neon and Cloudflare by following app/backup/README.md, then paste its address here.'),
      form([field('Service address', { name: 'url', type: 'url', placeholder: 'https://bardi-backup.you.workers.dev' }), make('button', { className: 'main', textContent: 'Connect' })], ({ url }) => {
        const { origin, protocol, hostname } = new URL(url);
        if (!(protocol === 'https:' && hostname.endsWith('.workers.dev')) && hostname !== '127.0.0.1') return 'That is not the address of a Cloudflare Worker.';
        service = origin;
        keep('service', service);
        draw();
      }));
    if (!user) return root.replaceChildren(h('Sign in to back up'), p('Your decks stay on this computer too. Sign in with the same account on another computer to get them there.'), ...(message ? [p(message, 'error')] : []),
      form([field('Email', { name: 'email', type: 'email', autocomplete: 'username' }), field('Password', { name: 'password', type: 'password', minLength: 8, autocomplete: 'current-password' }),
        make('div', { className: 'row' }, make('button', { className: 'main', textContent: 'Sign in', value: 'sign-in' }), make('button', { textContent: 'Create account', value: 'sign-up' }))],
      async ({ email, password }, path = 'sign-in') => {
        if (!await signIn(path, { email, password })) return 'Check your email to confirm the account, then sign in.';
        message = '';
        draw();
        backUp();
      }));
    root.replaceChildren(h('Backup is on'), p(user.email), p(message || 'Checking your decks.'),
      make('div', { className: 'row' }, make('button', { className: 'main', textContent: 'Back up now', onclick: e => { e.target.disabled = true; backUp(); } }), make('button', { textContent: 'Sign out', onclick: async () => {
        await fetch(service + '/sign-out', { method: 'POST', headers: { 'X-Session': user.session } }).catch(() => {});
        user = pass = null; message = ''; apart = []; keep('user'); light(''); draw();
      } })),
      ...(apart.length ? [p('Deleted here, still in your backup:'), make('ul', {}, ...apart.map(f => make('li', {}, make('span', { textContent: f.path.split('/').pop() }), make('button', { textContent: 'Restore', onclick: () => {
        const memory = `known:${user.id}`, known = load(memory) || {};
        delete known[f.path];
        keep(memory, known);
        backUp();
      } }))))] : []));
  }
  draw();
  backUp();
  setInterval(() => { if (!document.hidden) backUp(); }, 60000);
}
