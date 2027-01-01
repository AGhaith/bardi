// Backup for the Bardi app. Neon keeps accounts (Neon Auth) and the list of files, R2 keeps their contents.
// The app only ever holds a person's own session, never a database or storage key.
import { neon } from '@neondatabase/serverless';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { LOOK, cut, store } from './store.js';

const APP = ['tauri://localhost', 'http://tauri.localhost', 'https://tauri.localhost'];
const BIGGEST = 20 * 1024 * 1024, ROOM = 100 * 1024 * 1024; // one file, one account
const TALK = 1000000, TALKS = 20000000, MANY = 5000; // one chat, all chats of one account, and how many
const COOKIE = '__Secure-neon-auth.session_token', CHALLENGE = '__Secure-neon-auth.session_challenge';
const PATH = /^decks\/(list\.js|looks\.json|(?!\.)[^/\\:\0]+\.html|img\/(?!\.)[^/\\:\0]+\.(png|jpe?g|gif|webp|svg))$/i;

const ID = 'abcdefghijkmnpqrstuvwxyz23456789'; // 32 letters and digits nobody mixes up; ten of them cannot be guessed
const newId = () => [...crypto.getRandomValues(new Uint8Array(10))].map(n => ID[n % 32]).join('');

// a real calendar day, long enough ago; the app checks the same, for a quicker answer
const YOUNGEST = 7;
export const bornOk = (born, now = new Date()) => {
  if (!/^\d{4}-\d\d-\d\d$/.test(born) || born < '1900' || new Date(`${born}T00:00:00Z`).toJSON()?.slice(0, 10) !== born) return false;
  return born <= `${now.getUTCFullYear() - YOUNGEST}${now.toJSON().slice(4, 10)}`;
};

const RENAME = 14 * 24 * 60 * 60 * 1000, USERNAME = /^[a-z0-9_]{3,20}$/i, NAMING = 'A username has 3 to 20 letters, numbers or underscores.';

const json = (data, status = 200) => Response.json(data, { status });
const no = (status, message) => json({ message }, status);

export function backup({ sql, keys, auth, bucket, shared, shareUrl, keeper, attempts, bulk = attempts, later }) {
  const issuer = new URL(auth).origin, shop = store({ sql, shared, shareUrl, keeper, attempts, bulk, later, newId, json, no, BIGGEST });

  // ---------- account ----------
  const ask = (request, path, { session, cookie = session && `${COOKIE}=${session}`, ...init } = {}) => fetch(auth + path, {
    ...init,
    headers: { 'Content-Type': 'application/json', Origin: new URL(request.url).origin, ...(cookie && { Cookie: cookie }) },
  });
  const cookieOf = (response, name) => response.headers.getSetCookie().map(c => c.split(';')[0]).find(c => c.startsWith(name + '='))?.slice(name.length + 1);
  const sessionOf = response => cookieOf(response, COOKIE);
  const tooOften = async request => (await attempts.limit({ key: request.headers.get('CF-Connecting-IP') || 'local' })).success ? null : no(429, 'Too many tries. Wait a minute, then try again.');
  // Google: the app keeps `challenge` and opens `url` in the browser. The browser comes back with only the other half,
  // so a sign-in link sent to somebody else, or a stolen return address, is worth nothing without the app that asked.
  const googleStart = async request => {
    const wait = await tooOften(request);
    if (wait) return wait;
    const { port } = await request.json().catch(() => ({})), { origin } = new URL(request.url);
    if (!Number.isInteger(port) || port < 1024 || port > 65535) return no(400, 'Which app is asking?');
    const back = `${origin}/google/done?port=${port}`;
    const answer = await ask(request, '/sign-in/social', { method: 'POST', body: JSON.stringify({ provider: 'google', callbackURL: back, errorCallbackURL: back, disableRedirect: true }) });
    const { url } = await answer.json().catch(() => null) || {}, challenge = cookieOf(answer, CHALLENGE);
    return answer.ok && url && challenge ? json({ url, challenge }) : no(502, 'Google sign-in is not available right now.');
  };
  const googleDone = params => {
    const port = Number(params.get('port')), verifier = params.get('neon_auth_session_verifier') || '', why = params.get('error') || '';
    if (!Number.isInteger(port) || port < 1024 || port > 65535) return no(400, 'Which app is asking?');
    return new Response(null, { status: 302, headers: { Location: `http://127.0.0.1:${port}/signed-in?verifier=${encodeURIComponent(verifier)}&error=${encodeURIComponent(why)}`, 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store' } });
  };
  const googleFinish = async request => {
    const { challenge, verifier } = await request.json().catch(() => ({}));
    if (![challenge, verifier].every(v => typeof v === 'string' && /^[\w.%+/=-]+$/.test(v))) return no(400, 'Google did not finish the sign-in. Please try again.');
    const answer = await ask(request, `/get-session?neon_auth_session_verifier=${encodeURIComponent(verifier)}`, { cookie: `${CHALLENGE}=${challenge}` });
    const data = await answer.json().catch(() => null), session = sessionOf(answer);
    return answer.ok && session && data?.user ? json({ session, email: data.user.email, id: data.user.id, name: data.user.name || '', joined: (await sql`select from public.people where owner = ${data.user.id}`).length > 0 }) : no(401, 'Google did not finish the sign-in. Please try again.');
  };
  const token = async request => {
    const session = request.headers.get('X-Session') || '';
    if (!/^[\w.%+/=-]+$/.test(session)) return no(401, 'Please sign in again.');
    const answer = await ask(request, '/get-session', { session }), jwt = answer.headers.get('set-auth-jwt');
    if (answer.status >= 500) return no(502, 'The account service did not answer.');
    return jwt ? json({ token: jwt, session: sessionOf(answer) || session }) : no(401, 'Please sign in again.');
  };
  const join = async (request, owner) => {
    if (!(await attempts.limit({ key: `join:${owner}` })).success) return no(429, 'Too many tries. Wait a minute, then try again.');
    const about = await request.json().catch(() => null) || {}, [name, username, born] = [about.name, about.username, about.born].map(v => typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim() : '');
    if (!name || name.length > 80) return no(400, 'Enter your full name.');
    if (!USERNAME.test(username)) return no(400, NAMING);
    if (!bornOk(born)) return no(400, `Check your date of birth. You must be at least ${YOUNGEST}.`);
    if (!(await sql`select from neon_auth."user" where id = ${owner}`).length) return no(401, 'This account was deleted.');
    try { // sent twice, the first answers stay: a username changes only through `rename`
      await sql`insert into public.people (owner, name, username, born) values (${owner}, ${name}, ${username.toLowerCase()}, ${born}) on conflict (owner) do nothing`;
    } catch (why) { if (why.code === '23505') return no(409, 'That username is taken. Try another one.'); throw why; }
    return json({});
  };
  const me = async owner => {
    const [row] = await sql`select name, username, picture, renamed_at from public.people where owner = ${owner}`;
    if (!row) return json({ joined: false });
    const next = row.renamed_at ? new Date(row.renamed_at).getTime() + RENAME : 0;
    return json({ joined: true, name: row.name, username: row.username, picture: row.picture || '', next: next > Date.now() ? new Date(next).toISOString() : null });
  };
  const rename = async (request, owner) => {
    if (!(await attempts.limit({ key: `rename:${owner}` })).success) return no(429, 'Too many tries. Wait a minute, then try again.');
    const { username } = await request.json().catch(() => null) || {};
    if (typeof username !== 'string' || !USERNAME.test(username.trim())) return no(400, NAMING);
    const wanted = username.trim().toLowerCase(), before = new Date(Date.now() - RENAME).toISOString();
    try { // the limit is part of the update, so two computers at once cannot both change it
      const done = await sql`update public.people set username = ${wanted}, renamed_at = now() where owner = ${owner} and username <> ${wanted} and (renamed_at is null or renamed_at <= ${before}) returning owner`;
      if (!done.length && !(await sql`select from public.people where owner = ${owner} and username = ${wanted}`).length) return no(409, 'You can change your username once every 14 days.');
    } catch (why) { if (why.code === '23505') return no(409, 'That username is taken. Try another one.'); throw why; }
    return me(owner);
  };
  const portrait = async (request, owner) => {
    if (!(await attempts.limit({ key: `picture:${owner}` })).success) return no(429, 'Too many tries. Wait a minute, then try again.');
    if (!(Number(request.headers.get('Content-Length')) <= 110000)) return no(413, 'That picture is too large.');
    const { picture } = await request.json().catch(() => null) || {};
    // only a JPEG (/9j/ is how every one starts); an empty one takes the picture away
    if (typeof picture !== 'string' || picture.length > 100000 || (picture && !/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(picture))) return no(400, 'That is not a picture Bardi can use.');
    await sql`update public.people set picture = ${picture || null} where owner = ${owner}`;
    return me(owner);
  };
  const leave = async request => {
    const session = request.headers.get('X-Session') || '';
    if (/^[\w.%+/=-]+$/.test(session)) await ask(request, '/sign-out', { method: 'POST', session, body: '{}' });
    return json({});
  };

  // the account goes last: if a step fails, the person is still signed in and can try again
  const remove = async owner => {
    for (let found; (found = await bucket.list({ prefix: `${owner}/` })).objects.length;) await bucket.delete(found.objects.map(o => o.key));
    const links = await sql`select id from public.shares where owner = ${owner}`;
    if (links.length) await shared.delete(links.map(l => l.id));
    await sql`delete from public.shares where owner = ${owner}`;
    await shop.forget(owner);
    await sql`delete from public.files where owner = ${owner}`;
    await sql`delete from public.chats where owner = ${owner}`;
    await sql`delete from public.people where owner = ${owner}`;
    await sql`delete from neon_auth."user" where id = ${owner}`; // its sessions and Google link go with it
    return json({});
  };

  // ---------- files ----------
  const save = async (request, owner, path) => {
    const rev = Number(request.headers.get('If-Match')), length = Number(request.headers.get('Content-Length')), mark = request.headers.get('X-Mark');
    if (!Number.isSafeInteger(rev) || rev < 0) return no(400, 'Which version does this replace?');
    if (mark && !/^[0-9a-f]{1,32}$/.test(mark)) return no(400, 'That mark is not valid.');
    if (!(length <= BIGGEST)) return no(413, 'That file is larger than 20 MB.');
    const body = await request.arrayBuffer();
    if (body.byteLength > BIGGEST) return no(413, 'That file is larger than 20 MB.');
    const [{ used, known }] = await sql`select coalesce(sum(size), 0)::bigint as used, exists(select from neon_auth."user" where id = ${owner}) as known from public.files where owner = ${owner} and path <> ${path}`;
    if (!known) return no(401, 'This account was deleted.'); // another computer may hold a pass for a few more minutes
    if (Number(used) + body.byteLength > ROOM) return no(413, 'Your backup is full (100 MB).');
    // every upload gets its own name, so a save that loses the race below cannot damage the winner's file
    const object = `${owner}/${crypto.randomUUID()}`;
    await bucket.put(object, body);
    let row;
    try {
      [row] = rev
        ? await sql`with old as (select object from public.files where owner = ${owner} and path = ${path} and rev = ${rev} for update)
            update public.files f set object = ${object}, size = ${body.byteLength}, mark = ${mark}, rev = f.rev + 1, updated_at = now() from old
            where f.owner = ${owner} and f.path = ${path} and f.rev = ${rev} returning f.rev, old.object as old`
        : await sql`insert into public.files (owner, path, object, size, mark) values (${owner}, ${path}, ${object}, ${body.byteLength}, ${mark}) on conflict do nothing returning rev, null as old`;
    } catch (why) {
      later(bucket.delete(object));
      throw why;
    }
    if (!row) { later(bucket.delete(object)); return no(412, 'Changed on another computer.'); }
    if (row.old) later(bucket.delete(row.old));
    return json({ rev: Number(row.rev) });
  };
  const send = async (owner, path) => {
    const [row] = await sql`select object from public.files where owner = ${owner} and path = ${path}`;
    const file = row && await bucket.get(row.object);
    return file ? new Response(file.body, { headers: { 'Content-Type': 'application/octet-stream' } }) : no(404, 'Not in the backup.');
  };

  // ---------- chats ----------
  const saveChat = async (request, owner, id) => { // an empty body: deleted
    const rev = Number(request.headers.get('If-Match'));
    if (!Number.isSafeInteger(rev) || rev < 0) return no(400, 'Which version does this replace?');
    if (!(Number(request.headers.get('Content-Length')) <= 4 * TALK)) return no(413, 'That chat is too long to sync.');
    const body = await request.text();
    if (body.length > TALK) return no(413, 'That chat is too long to sync.');
    if (body) try { if (!Array.isArray(JSON.parse(body).turns)) throw 0; } catch { return no(400, 'That is not a chat.'); }
    const [{ used, many, known }] = await sql`select coalesce(sum(length(body)), 0)::bigint as used, count(*)::int as many, exists(select from neon_auth."user" where id = ${owner}) as known from public.chats where owner = ${owner} and id <> ${id}`;
    if (!known) return no(401, 'This account was deleted.');
    if (!body && !rev) return no(400, 'There is nothing to delete.');
    if (Number(used) + body.length > TALKS && body || !rev && many >= MANY) return no(413, 'Your synced chats are full. Delete some old ones.');
    const [row] = rev
      ? await sql`update public.chats set body = ${body}, rev = rev + 1, updated_at = now() where owner = ${owner} and id = ${id} and rev = ${rev} returning rev`
      : await sql`insert into public.chats (owner, id, body) values (${owner}, ${id}, ${body}) on conflict do nothing returning rev`;
    return row ? json({ rev: Number(row.rev) }) : no(412, 'Changed on another computer.');
  };
  const sendChat = async (owner, id) => {
    const [row] = await sql`select body from public.chats where owner = ${owner} and id = ${id}`;
    return row?.body ? new Response(row.body, { headers: { 'Content-Type': 'application/json' } }) : no(404, 'Not in the synced chats.');
  };

  // ---------- shared decks: one file each, in a bucket of their own, shown by share.js at another address ----------
  const publish = async (request, owner, path) => {
    if (!(await attempts.limit({ key: `share:${owner}` })).success) return no(429, 'Too many changes. Wait a minute, then try again.');
    if (!(Number(request.headers.get('Content-Length')) <= BIGGEST)) return no(413, 'That mirage is larger than 20 MB.');
    const body = new Uint8Array(await request.arrayBuffer());
    if (body.length > BIGGEST) return no(413, 'That mirage is larger than 20 MB.');
    if (body[0] !== 0x1f || body[1] !== 0x8b) return no(400, 'That is not a packed mirage.');
    let title = '';
    try { title = cut(decodeURIComponent(request.headers.get('X-Title') || ''), 120); } catch { /* no title */ }
    const [{ used, known, username }] = await sql`select (select username from public.people where owner = ${owner}) as username, (select coalesce(sum(size), 0) from public.files where owner = ${owner}) + (select coalesce(sum(size), 0) from public.shares where owner = ${owner} and path <> ${path}) as used, exists(select from neon_auth."user" where id = ${owner}) as known`;
    if (!known) return no(401, 'This account was deleted.');
    if (Number(used) + body.length > ROOM) return no(413, 'Your backup and shared mirages are full (100 MB).');
    const fresh = newId();
    const [{ id }] = await sql`insert into public.shares (owner, path, id, size) values (${owner}, ${path}, ${fresh}, ${body.length}) on conflict (owner, path) do update set size = excluded.size, updated_at = now() returning id`;
    // shortcut: after a new username the page says the old one until the link is updated; write these files again in `rename` if that matters
    try { await shared.put(id, body, { customMetadata: { title: encodeURIComponent(title), ...(username && { by: username }) } }); }
    catch (why) { if (id === fresh) await sql`delete from public.shares where id = ${id}`; throw why; }
    // stopped on another computer while this was uploading
    if (!(await sql`select from public.shares where id = ${id}`).length) { await shared.delete(id); return no(409, 'Sharing was stopped. Try again.'); }
    return json({ path, url: `${shareUrl}/${id}`, at: new Date().toISOString() });
  };
  const links = async owner => json((await sql`select path, id, updated_at from public.shares where owner = ${owner} order by path`).map(s => ({ path: s.path, url: `${shareUrl}/${s.id}`, at: new Date(s.updated_at).toISOString() })));
  const unpublish = async (owner, path) => { // the file goes first: if that fails, the link is still listed and can be stopped again
    const [row] = await sql`select id from public.shares where owner = ${owner} and path = ${path}`;
    if (row) { await shared.delete(row.id); await sql`delete from public.shares where id = ${row.id}`; }
    return json({});
  };

  return async request => {
    const { pathname, searchParams } = new URL(request.url), route = `${request.method} ${pathname}`;
    if (route === 'POST /google/start') return googleStart(request);
    if (route === 'GET /google/done') return googleDone(searchParams);
    if (route === 'POST /google/finish') return googleFinish(request);
    if (route === 'POST /token') return token(request);
    if (route === 'POST /sign-out') return leave(request);
    if (route === 'GET /store') return shop.list(false);
    if (route === 'GET /store/looks') return shop.list(true);
    if (route === 'POST /report') return shop.report(request);
    if (route === 'GET /store/source') return shop.source(request, searchParams.get('id') || '');
    if (!['/me', '/me/username', '/me/picture', '/files', '/file', '/chats', '/chat', '/delete', '/shares', '/share', '/unshare', '/store', '/store/look', '/store/mine', '/store/decide', '/store/settle', '/store/read', '/store/withdraw'].includes(pathname)) return no(404, 'Nothing here.');
    const bearer = /^Bearer (.+)$/.exec(request.headers.get('Authorization') || '')?.[1] || '';
    const owner = await jwtVerify(bearer, keys, { algorithms: ['EdDSA'], issuer, audience: issuer, requiredClaims: ['sub', 'exp'] })
      .then(t => t.payload.role === 'authenticated' && t.payload.sub, why => { if (why.code === 'ERR_JWKS_TIMEOUT') throw why; });
    if (!owner) return no(401, 'Please sign in again.');
    // Bardi 1.1.11 and older cannot write the list of looks, and would stop at it. A newer one asks for it
    if (route === 'GET /files') return json((await sql`select path, rev, mark from public.files where owner = ${owner} and (path <> 'decks/looks.json' or ${searchParams.has('looks')}::boolean) order by path`).map(f => ({ path: f.path, rev: Number(f.rev), mark: f.mark })));
    if (route === 'GET /chats') return json((await sql`select id, rev, body = '' as gone from public.chats where owner = ${owner} order by id`).map(c => ({ id: c.id, rev: Number(c.rev), gone: c.gone })));
    if (pathname === '/chat') {
      const id = searchParams.get('id') || '';
      if (!/^[A-Za-z0-9-]{1,64}$/.test(id)) return no(400, 'That is not a chat.');
      return request.method === 'GET' ? sendChat(owner, id) : request.method === 'PUT' ? saveChat(request, owner, id) : no(405, 'Not possible.');
    }
    if (route === 'GET /me') return me(owner);
    if (route === 'PUT /me') return join(request, owner);
    if (route === 'POST /me/username') return rename(request, owner);
    if (route === 'POST /me/picture') return portrait(request, owner);
    if (route === 'POST /delete') return remove(owner);
    if (route === 'GET /shares') return links(owner);
    if (route === 'GET /store/mine') return shop.mine(owner);
    if (route === 'POST /store/read') return shop.open(request, owner);
    if (route === 'POST /store/decide') return shop.decide(request, owner);
    if (route === 'POST /store/settle') return shop.settle(request, owner);
    if (route === 'PUT /store/look') return shop.submitLook(request, owner);
    const path = searchParams.get('path') || '';
    if (route === 'POST /store/withdraw' && LOOK.test(path)) return shop.withdraw(owner, path);
    if (!PATH.test(path)) return no(400, 'That is not a mirage file.');
    if (route === 'POST /store/withdraw') return shop.withdraw(owner, path);
    if (route === 'PUT /store') return path.endsWith('.html') ? shop.submit(request, owner, path) : no(400, 'That is not a mirage.');
    if (route === 'POST /unshare') return unpublish(owner, path);
    if (route === 'PUT /share') return path.endsWith('.html') ? publish(request, owner, path) : no(400, 'That is not a mirage.');
    if (route === 'GET /file') return send(owner, path);
    if (route === 'PUT /file') return save(request, owner, path);
    return no(405, 'Not possible.');
  };
}

let keys; // the public keys are the same for every request, and jose refreshes them
export default {
  async fetch(request, env, ctx) {
    const origin = request.headers.get('Origin');
    const cors = { Vary: 'Origin', ...((APP.includes(origin) || (origin === env.SHARE_URL && new URL(request.url).pathname === '/report')) && { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'GET, POST, PUT', 'Access-Control-Allow-Headers': 'Authorization, Content-Type, If-Match, X-Mark, X-Session, X-Title, X-About, X-Split', 'Access-Control-Max-Age': '86400' }) };
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    const auth = env.NEON_AUTH_BASE_URL.replace(/\/$/, '');
    keys ||= createRemoteJWKSet(new URL(auth + '/.well-known/jwks.json'));
    const answer = await backup({ sql: neon(env.DATABASE_URL), keys, auth, bucket: env.DECKS, shared: env.SHARED, shareUrl: env.SHARE_URL, keeper: env.STORE_KEEPER, attempts: env.ATTEMPTS, bulk: env.BULK, later: p => ctx.waitUntil(p) })(request)
      .catch(why => { console.error(JSON.stringify({ path: new URL(request.url).pathname, error: String(why) })); return no(500, 'The backup service had a problem.'); });
    const out = new Response(answer.body, answer);
    for (const [name, value] of Object.entries(cors)) out.headers.set(name, value);
    return out;
  },
};
