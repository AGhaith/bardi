// Backs decks up to a Supabase project. The database only lets each account see its own rows (app/supabase.sql).
import { copyName, listMissing, plan } from './sync.js';

// The project everyone's app uses. Until it is filled in, people can connect their own under Backup.
const PROJECT = { url: '', key: '' };
const LIST = 'decks/list.js';

const load = name => { try { return JSON.parse(localStorage.getItem(name)); } catch { return null; } };
const keep = (name, value) => value ? localStorage.setItem(name, JSON.stringify(value)) : localStorage.removeItem(name);
const encode = bytes => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.slice(r.result.indexOf(',') + 1)); r.onerror = no; r.readAsDataURL(new Blob([bytes])); });
const decode = text => Uint8Array.from(atob(text), c => c.charCodeAt(0));

export function startBackup({ invoke, make, root, dot, onPulled }) {
  let project = load('project') || (PROJECT.url ? PROJECT : null), user = load('user'), running = null, message = '', apart = [];

  // ---------- account ----------
  const api = async (path, { method = 'GET', body, auth = true, headers = {} } = {}) => {
    if (auth && user.expires < Date.now() + 60000) await signIn('token?grant_type=refresh_token', { refresh_token: user.refresh });
    const res = await fetch(project.url + path, {
      method,
      headers: { apikey: project.key, 'Content-Type': 'application/json', ...(auth && { Authorization: `Bearer ${user.token}` }), ...headers },
      body: body && JSON.stringify(body),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) throw Object.assign(new Error(data?.msg || data?.error_description || data?.message || `The server answered ${res.status}.`), { status: res.status });
    return data;
  };
  const signIn = async (path, body) => {
    const data = await api('/auth/v1/' + path, { method: 'POST', body, auth: false }).catch(why => {
      if (user && why.status >= 400 && why.status < 500) { user = null; keep('user'); draw(); throw new Error('Please sign in again.'); }
      throw why;
    });
    if (!data.access_token) return false; // a new account that still has to confirm its email
    user = { id: data.user.id, email: data.user.email, token: data.access_token, refresh: data.refresh_token, expires: Date.now() + data.expires_in * 1000 };
    keep('user', user);
    return true;
  };

  // ---------- one backup run ----------
  const read = async path => new Uint8Array(await invoke('read_file', { path }));
  const write = (path, bytes) => invoke('write_file', bytes, { headers: { path: encodeURIComponent(path) } });
  const row = path => `/rest/v1/files?path=eq.${encodeURIComponent(path)}`;
  const run = async () => {
    const memory = `known:${user.id}`, known = load(memory) || {}, first = !Object.keys(known).length;
    const local = await invoke('list_files'), remote = await api('/rest/v1/files?select=path,rev');
    const taken = new Set([...local, ...remote].map(f => f.path)), stamps = new Map(local.map(f => [f.path, f.stamp]));
    let pulled = false;
    apart = [];
    const fetchBody = async path => decode((await api(row(path) + '&select=body'))[0].body);
    const pull = async (path, bytes, rev) => { await write(path, bytes); pulled = true; known[path] = { rev }; };
    const push = async (path, rev) => {
      const body = await encode(await read(path));
      // the rev filter makes the database refuse a write over a version this computer has not seen
      const done = rev
        ? await api(`${row(path)}&rev=eq.${rev}`, { method: 'PATCH', body: { body, rev: rev + 1 }, headers: { Prefer: 'return=representation' } })
        : await api('/rest/v1/files', { method: 'POST', body: { path, body }, headers: { Prefer: 'return=representation' } }).catch(why => { if (why.status === 409) return []; throw why; });
      if (done.length) known[path] = { stamp: stamps.get(path), rev: done[0].rev }; // otherwise the next run sorts it out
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
    if (!user || !project) return;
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
    if (!project) return root.replaceChildren(h('Back up your decks'), p('Bardi can keep a copy of your decks in a database you own. Create a free Supabase project, run app/supabase.sql in its SQL editor, then paste its address and publishable key here.'),
      form([field('Project address', { name: 'url', type: 'url', placeholder: 'https://example.supabase.co' }), field('Publishable key', { name: 'key', autocomplete: 'off' }), make('button', { className: 'main', textContent: 'Connect' })], ({ url, key }) => {
        const { origin, protocol, hostname } = new URL(url);
        if (!(protocol === 'https:' && hostname.endsWith('.supabase.co')) && hostname !== '127.0.0.1') return 'That is not a Supabase project address.';
        if (key.startsWith('sb_secret_')) return 'That is a secret key. Use the publishable key instead.';
        project = { url: origin, key: key.trim() };
        keep('project', project);
        draw();
      }));
    if (!user) return root.replaceChildren(h('Sign in to back up'), p('Your decks stay on this computer too. Sign in with the same account on another computer to get them there.'), ...(message ? [p(message, 'error')] : []),
      form([field('Email', { name: 'email', type: 'email', autocomplete: 'username' }), field('Password', { name: 'password', type: 'password', minLength: 8, autocomplete: 'current-password' }),
        make('div', { className: 'row' }, make('button', { className: 'main', textContent: 'Sign in', value: 'token?grant_type=password' }), make('button', { textContent: 'Create account', value: 'signup' }))],
      async ({ email, password }, path = 'token?grant_type=password') => {
        if (!await signIn(path, { email, password })) return 'Check your email to confirm the account, then sign in.';
        message = '';
        draw();
        backUp();
      }));
    root.replaceChildren(h('Backup is on'), p(user.email), p(message || 'Checking your decks.'),
      make('div', { className: 'row' }, make('button', { className: 'main', textContent: 'Back up now', onclick: e => { e.target.disabled = true; backUp(); } }), make('button', { textContent: 'Sign out', onclick: async () => {
        await api('/auth/v1/logout?scope=local', { method: 'POST' }).catch(() => {});
        user = null; message = ''; apart = []; keep('user'); light(''); draw();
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
