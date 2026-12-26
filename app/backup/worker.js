// Backup for the Bardi app. Neon keeps accounts (Neon Auth) and the list of files, R2 keeps their contents.
// The app only ever holds a person's own session, never a database or storage key.
import { neon } from '@neondatabase/serverless';
import { createRemoteJWKSet, jwtVerify } from 'jose';

const APP = ['tauri://localhost', 'http://tauri.localhost', 'https://tauri.localhost'];
const BIGGEST = 20 * 1024 * 1024, ROOM = 500 * 1024 * 1024; // one file, one account
const COOKIE = '__Secure-neon-auth.session_token';
const PATH = /^decks\/(list\.js|(?!\.)[^/\\:\0]+\.html|img\/(?!\.)[^/\\:\0]+\.(png|jpe?g|gif|webp|svg))$/i;

const json = (data, status = 200) => Response.json(data, { status });
const no = (status, message) => json({ message }, status);

export function backup({ sql, keys, auth, bucket, attempts, later }) {
  const issuer = new URL(auth).origin;

  // ---------- account ----------
  const ask = (request, path, { session, ...init } = {}) => fetch(auth + path, {
    ...init,
    headers: { 'Content-Type': 'application/json', Origin: new URL(request.url).origin, ...(session && { Cookie: `${COOKIE}=${session}` }) },
  });
  const sessionOf = response => response.headers.getSetCookie().map(c => c.split(';')[0]).find(c => c.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1);
  const enter = async (request, path) => {
    if (!(await attempts.limit({ key: request.headers.get('CF-Connecting-IP') || 'local' })).success) return no(429, 'Too many tries. Wait a minute, then try again.');
    const { email, password } = await request.json().catch(() => ({}));
    if (typeof email !== 'string' || typeof password !== 'string') return no(400, 'Enter an email and a password.');
    const answer = await ask(request, path, { method: 'POST', body: JSON.stringify({ email, password, ...(path.startsWith('/sign-up') && { name: email.split('@')[0] }) }) });
    const data = await answer.json().catch(() => null);
    if (!answer.ok) return no(answer.status, data?.message || 'The account service did not answer.');
    const session = sessionOf(answer);
    return json(session ? { session, email: data.user.email, id: data.user.id } : { confirm: true });
  };
  const token = async request => {
    const session = request.headers.get('X-Session') || '';
    if (!/^[\w.%+/=-]+$/.test(session)) return no(401, 'Please sign in again.');
    const answer = await ask(request, '/get-session', { session }), jwt = answer.headers.get('set-auth-jwt');
    if (answer.status >= 500) return no(502, 'The account service did not answer.');
    return jwt ? json({ token: jwt, session: sessionOf(answer) || session }) : no(401, 'Please sign in again.');
  };
  const leave = async request => {
    const session = request.headers.get('X-Session') || '';
    if (/^[\w.%+/=-]+$/.test(session)) await ask(request, '/sign-out', { method: 'POST', session, body: '{}' });
    return json({});
  };

  // ---------- files ----------
  const save = async (request, owner, path) => {
    const rev = Number(request.headers.get('If-Match')), length = Number(request.headers.get('Content-Length'));
    if (!Number.isSafeInteger(rev) || rev < 0) return no(400, 'Which version does this replace?');
    if (!(length <= BIGGEST)) return no(413, 'That file is larger than 20 MB.');
    const body = await request.arrayBuffer();
    if (body.byteLength > BIGGEST) return no(413, 'That file is larger than 20 MB.');
    const [{ used }] = await sql`select coalesce(sum(size), 0)::bigint as used from public.files where owner = ${owner} and path <> ${path}`;
    if (Number(used) + body.byteLength > ROOM) return no(413, 'Your backup is full (500 MB).');
    // every upload gets its own name, so a save that loses the race below cannot damage the winner's file
    const object = `${owner}/${crypto.randomUUID()}`;
    await bucket.put(object, body);
    let row;
    try {
      [row] = rev
        ? await sql`with old as (select object from public.files where owner = ${owner} and path = ${path} and rev = ${rev} for update)
            update public.files f set object = ${object}, size = ${body.byteLength}, rev = f.rev + 1, updated_at = now() from old
            where f.owner = ${owner} and f.path = ${path} and f.rev = ${rev} returning f.rev, old.object as old`
        : await sql`insert into public.files (owner, path, object, size) values (${owner}, ${path}, ${object}, ${body.byteLength}) on conflict do nothing returning rev, null as old`;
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

  return async request => {
    const { pathname, searchParams } = new URL(request.url), route = `${request.method} ${pathname}`;
    if (route === 'POST /sign-in') return enter(request, '/sign-in/email');
    if (route === 'POST /sign-up') return enter(request, '/sign-up/email');
    if (route === 'POST /token') return token(request);
    if (route === 'POST /sign-out') return leave(request);
    if (!['/files', '/file'].includes(pathname)) return no(404, 'Nothing here.');
    const bearer = /^Bearer (.+)$/.exec(request.headers.get('Authorization') || '')?.[1] || '';
    const owner = await jwtVerify(bearer, keys, { algorithms: ['EdDSA'], issuer, audience: issuer, requiredClaims: ['sub', 'exp'] })
      .then(t => t.payload.role === 'authenticated' && t.payload.sub, why => { if (why.code === 'ERR_JWKS_TIMEOUT') throw why; });
    if (!owner) return no(401, 'Please sign in again.');
    if (route === 'GET /files') return json((await sql`select path, rev from public.files where owner = ${owner} order by path`).map(f => ({ path: f.path, rev: Number(f.rev) })));
    const path = searchParams.get('path') || '';
    if (!PATH.test(path)) return no(400, 'That is not a deck file.');
    if (route === 'GET /file') return send(owner, path);
    if (route === 'PUT /file') return save(request, owner, path);
    return no(405, 'Not possible.');
  };
}

let keys; // the public keys are the same for every request, and jose refreshes them
export default {
  async fetch(request, env, ctx) {
    const origin = request.headers.get('Origin');
    const cors = { Vary: 'Origin', ...(APP.includes(origin) && { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'GET, POST, PUT', 'Access-Control-Allow-Headers': 'Authorization, Content-Type, If-Match, X-Session', 'Access-Control-Max-Age': '86400' }) };
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    const auth = env.NEON_AUTH_BASE_URL.replace(/\/$/, '');
    keys ||= createRemoteJWKSet(new URL(auth + '/.well-known/jwks.json'));
    const answer = await backup({ sql: neon(env.DATABASE_URL), keys, auth, bucket: env.DECKS, attempts: env.ATTEMPTS, later: p => ctx.waitUntil(p) })(request)
      .catch(why => { console.error(JSON.stringify({ path: new URL(request.url).pathname, error: String(why) })); return no(500, 'The backup service had a problem.'); });
    const out = new Response(answer.body, answer);
    for (const [name, value] of Object.entries(cors)) out.headers.set(name, value);
    return out;
  },
};
