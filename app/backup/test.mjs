// npm test: the Worker's code against a real Postgres (PGlite), a pretend bucket and a pretend Neon Auth
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { PGlite } from '@electric-sql/pglite';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose';
import share from './share.js';
import { backup } from './worker.js';

const db = new PGlite();
await db.exec('create schema neon_auth; create table neon_auth."user" (id uuid primary key)');
await db.exec(await readFile(new URL('schema.sql', import.meta.url), 'utf8'));
const sql = async (parts, ...values) => (await db.query(parts.reduce((q, part, k) => `${q}$${k}${part}`), values)).rows;

const { publicKey, privateKey } = await generateKeyPair('EdDSA'), other = await generateKeyPair('EdDSA');
const ANN = '00000000-0000-4000-8000-00000000000a', BOB = '00000000-0000-4000-8000-00000000000b';
await db.query('insert into neon_auth."user" values ($1), ($2)', [ANN, BOB]);
const seen = [];
const server = createServer((req, res) => {
  seen.push([req.url, req.headers.origin, req.headers.cookie]);
  const good = req.headers.cookie === '__Secure-neon-auth.session_token=abc.def%3D';
  if (req.url === '/db/auth/sign-in/social') { res.setHeader('Set-Cookie', '__Secure-neon-auth.session_challenge=half%2E; HttpOnly'); res.end(JSON.stringify({ url: 'https://ep-x.neon.tech/go', redirect: false })); }
  else if (req.url === '/db/auth/get-session?neon_auth_session_verifier=other' && req.headers.cookie === '__Secure-neon-auth.session_challenge=half%2E') { res.setHeader('Set-Cookie', '__Secure-neon-auth.session_token=abc.def%3D; HttpOnly'); res.end(JSON.stringify({ user: { id: ANN, email: 'ann@example.com' } })); }
  else if (req.url === '/db/auth/get-session' && good) { sign(ANN).then(t => { res.setHeader('set-auth-jwt', t); res.end('{}'); }); }
  else res.end('null');
}).listen(0);
await new Promise(r => server.once('listening', r));
const issuer = `http://127.0.0.1:${server.address().port}`;
const sign = (sub, { key = privateKey, iss = issuer, aud = issuer, role = 'authenticated', exp = '5m' } = {}) =>
  new SignJWT({ role }).setProtectedHeader({ alg: 'EdDSA', kid: 'k' }).setSubject(sub).setIssuer(iss).setAudience(aud).setIssuedAt().setExpirationTime(exp).sign(key);

const store = new Map(), out = new Map(), waiting = [];
let tries = 7;
const app = backup({
  sql, auth: issuer + '/db/auth', keys: createLocalJWKSet({ keys: [{ ...await exportJWK(publicKey), kid: 'k', alg: 'EdDSA' }] }),
  bucket: { put: async (k, v) => store.set(k, v), get: async k => store.has(k) ? { body: store.get(k) } : null, delete: async k => [k].flat().forEach(x => store.delete(x)),
    list: async ({ prefix }) => ({ objects: [...store.keys()].filter(k => k.startsWith(prefix)).slice(0, 2).map(key => ({ key })) }) },
  shareUrl: 'https://share.example', shared: { put: async (k, v, { customMetadata }) => out.set(k, { v, customMetadata }), delete: async k => [k].flat().forEach(x => out.delete(x)) },
  attempts: { limit: async () => ({ success: tries-- > 0 }) }, later: p => waiting.push(p),
});
const call = async (method, path, { token, body, headers = {} } = {}) => {
  const bytes = body && new TextEncoder().encode(body);
  const res = await app(new Request('https://backup.example' + path, { method, body: bytes, headers: { ...(token && { Authorization: `Bearer ${token}` }), ...(bytes && { 'Content-Length': bytes.length }), ...headers } }));
  if (res.status === 302) return [302, res.headers.get('Location')];
  const text = await res.text();
  await Promise.all(waiting.splice(0));
  return [res.status, text.startsWith('{') || text.startsWith('[') ? JSON.parse(text) : text];
};
const ann = await sign(ANN), bob = await sign(BOB), A = '/file?path=decks/a.html';
const put = (token, rev, body, path = A) => call('PUT', path, { token, body, headers: { 'If-Match': String(rev) } });

// accounts
const [, fresh] = await call('POST', '/token', { headers: { 'X-Session': 'abc.def%3D' } });
assert.deepEqual(await call('GET', '/files', { token: fresh.token }), [200, []]);
assert.equal((await call('POST', '/token', { headers: { 'X-Session': 'expired' } }))[0], 401);
assert.equal((await call('POST', '/token', { headers: { 'X-Session': 'a; other=1' } }))[0], 401);
assert.deepEqual(await call('POST', '/google/start', { body: '{"port":8767}' }), [200, { url: 'https://ep-x.neon.tech/go', challenge: 'half%2E' }]);
assert.equal(seen.at(-1)[1], 'https://backup.example');
assert.equal((await call('POST', '/google/start', { body: '{"port":"8767/evil"}' }))[0], 400);
assert.deepEqual(await call('GET', '/google/done?port=8767&neon_auth_session_verifier=other'), [302, 'http://127.0.0.1:8767/signed-in?verifier=other&error=']);
assert.equal((await call('GET', '/google/done?port=80@evil.example&neon_auth_session_verifier=other'))[0], 400);
assert.deepEqual(await call('POST', '/google/finish', { body: '{"challenge":"half%2E","verifier":"other"}' }), [200, { session: 'abc.def%3D', email: 'ann@example.com', id: ANN }]);
for (const bad of ['{"challenge":"wrong","verifier":"other"}', '{"challenge":"half%2E","verifier":"wrong"}']) assert.equal((await call('POST', '/google/finish', { body: bad }))[0], 401);
for (const bad of ['{}', '{"challenge":"a; b=c","verifier":"other"}']) assert.equal((await call('POST', '/google/finish', { body: bad }))[0], 400);
const left = tries;
tries = 0;
assert.equal((await call('POST', '/google/start', { body: '{"port":8767}' }))[0], 429);
for (const path of ['/sign-in', '/sign-up']) assert.equal((await call('POST', path, { body: '{"email":"ann@example.com","password":"x"}' }))[0], 404, 'Google is the only way in');
tries = left + 99;

// only a genuine, current token gets in
for (const bad of ['', 'junk', await sign(ANN, { key: other.privateKey }), await sign(ANN, { iss: 'https://evil.example' }), await sign(ANN, { aud: 'x' }), await sign(ANN, { role: 'anonymous' }), await sign(ANN, { exp: '-1m' })])
  assert.equal((await call('GET', '/files', { token: bad }))[0], 401);

// saving, and refusing to overwrite what this computer has not seen
assert.deepEqual(await put(ann, 0, 'one'), [200, { rev: 1 }]);
assert.equal((await put(ann, 0, 'again'))[0], 412);
assert.deepEqual(await put(ann, 1, 'two'), [200, { rev: 2 }]);
assert.equal((await put(ann, 1, 'late'))[0], 412);
assert.deepEqual(await call('GET', A, { token: ann }), [200, 'two']);
assert.equal(store.size, 1, 'replaced and refused uploads are cleaned up');
const race = await Promise.all([put(ann, 2, 'x'), put(ann, 2, 'y')]);
assert.deepEqual(race.map(r => r[0]).sort(), [200, 412]);

// accounts cannot see each other
assert.deepEqual(await call('GET', '/files', { token: bob }), [200, []]);
assert.equal((await call('GET', A, { token: bob }))[0], 404);
assert.deepEqual(await put(bob, 0, 'bob'), [200, { rev: 1 }]);
assert.deepEqual(await call('GET', '/files', { token: ann }), [200, [{ path: 'decks/a.html', rev: 3, mark: null }]]);

// limits
for (const path of ['../x.html', 'decks/../x.html', 'decks/.a.html', 'decks/kit.js', 'decks/img/a.exe', 'decks/a:b.html']) assert.equal((await put(ann, 0, 'x', `/file?path=${encodeURIComponent(path)}`))[0], 400, path);
assert.equal((await put(ann, -1, 'x'))[0], 400);
assert.equal((await call('PUT', A, { token: ann, body: 'x', headers: { 'If-Match': '3', 'Content-Length': '99999999' } }))[0], 413);
await db.query(`insert into public.files (owner, path, object, size) values ($1, 'decks/big.html', 'big', 524288000)`, [ANN]);
assert.equal((await put(ann, 3, 'x'))[0], 413);

// the fingerprint is kept, and deleting an account takes everything of that account and nothing else
assert.deepEqual(await call('PUT', '/file?path=decks/m.html', { token: bob, body: 'm', headers: { 'If-Match': '0', 'X-Mark': 'ab12' } }), [200, { rev: 1 }]);
assert.equal((await call('GET', '/files', { token: bob }))[1].find(f => f.path === 'decks/m.html').mark, 'ab12');
await put(bob, 0, 'n', '/file?path=decks/n.html');
assert.equal((await call('POST', '/delete', { token: 'junk' }))[0], 401);
assert.equal((await call('POST', '/delete', { token: bob }))[0], 200);
assert.deepEqual([...store.keys()].map(k => k.split('/')[0]), [ANN]);
assert.deepEqual((await db.query('select distinct owner from public.files')).rows, [{ owner: ANN }]);
assert.deepEqual((await db.query('select id from neon_auth."user"')).rows, [{ id: ANN }]);
assert.equal((await put(bob, 0, 'late'))[0], 401);

// sharing: one address per deck, kept when it is updated, gone when it is stopped
await db.query('delete from public.files');
const zip = text => new Uint8Array([0x1f, 0x8b, ...new TextEncoder().encode(text)]);
const publish = (token, path, body, title = 'A <b> deck') => app(new Request(`https://backup.example/share?path=${encodeURIComponent(path)}`, { method: 'PUT', body, headers: { Authorization: `Bearer ${token}`, 'Content-Length': body.length, 'X-Title': encodeURIComponent(title) } })).then(async r => [r.status, await r.json()]);
assert.equal((await publish('junk', 'decks/a.html', zip('x')))[0], 401);
const [ok, link] = await publish(ann, 'decks/a.html', zip('one')), id = link.url.split('/').pop();
assert.equal(ok, 200);
assert.match(link.url, /^https:\/\/share\.example\/[a-z2-9]{10}$/);
assert.equal((await publish(ann, 'decks/a.html', zip('two')))[1].url, link.url);
assert.equal(out.size, 1);
assert.equal((await publish(ann, 'decks/list.js', zip('x')))[0], 400);
assert.equal((await publish(ann, 'decks/b.html', new TextEncoder().encode('<html>')))[0], 400);
assert.deepEqual((await call('GET', '/shares', { token: ann }))[1].map(s => [s.path, s.url]), [['decks/a.html', link.url]]);
await db.query('insert into neon_auth."user" values ($1)', [BOB]);
assert.deepEqual(await call('GET', '/shares', { token: bob }), [200, []]);
await call('POST', '/unshare?path=decks/a.html', { token: bob });
assert.equal(out.size, 1, 'nobody else can stop it');

// the page around a shared deck, and the deck itself
const SHARED = { head: async k => out.get(k) || null, get: async k => out.has(k) ? { ...out.get(k), body: out.get(k).v } : null };
const visit = (path, headers = {}, method = 'GET') => share.fetch(new Request('https://share.example' + path, { method, headers }), { SHARED });
const page = await visit('/' + id.toUpperCase()), html = await page.text();
assert.equal(page.status, 200);
assert.ok(html.includes('A &lt;b&gt; deck') && !html.includes('A <b> deck'));
assert.match(html, new RegExp(`<iframe[^>]+src="/${id}/deck"[^>]+sandbox="allow-scripts allow-popups`));
assert.ok(!html.includes('allow-same-origin') && page.headers.get('Content-Security-Policy').includes("frame-src 'self'"));
const inner = await visit(`/${id}/deck`), rules = inner.headers.get('Content-Security-Policy');
assert.equal(inner.headers.get('Content-Encoding'), 'gzip');
for (const rule of ['sandbox allow-scripts', "default-src 'none'", "form-action 'none'", "frame-ancestors 'self'"]) assert.ok(rules.includes(rule), rule);
assert.ok(!/https?:|allow-same-origin|connect-src [^;]*\*/.test(rules), 'a shared deck cannot reach the network');
assert.equal((await visit(`/${id}/deck`, { 'Sec-Fetch-Dest': 'document' })).headers.get('Location'), `/${id}`);
for (const path of ['/aaaaaaaaaa', '/aaaaaaaaaa/deck', '/x', `/${id}/../x`]) assert.equal((await visit(path)).status, 404, path);
assert.equal((await visit('/' + id, {}, 'POST')).status, 405);

await call('POST', '/unshare?path=decks/a.html', { token: ann });
assert.equal(out.size, 0);
assert.equal((await visit('/' + id)).status, 404);
await publish(ann, 'decks/a.html', zip('again'));
await publish(bob, 'decks/a.html', zip('bob'));
await call('POST', '/delete', { token: ann });
assert.equal(out.size, 1, 'a deleted account takes its links with it, and nobody else\'s');
await db.query(`update public.shares set size = 99999999`);
assert.equal((await publish(bob, 'decks/c.html', zip('x'.repeat(5e6))))[0], 413);
tries = 0;
assert.equal((await publish(bob, 'decks/a.html', zip('x')))[0], 429);
server.close();
console.log('backup ok');
