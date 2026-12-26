// npm test: the Worker's code against a real Postgres (PGlite), a pretend bucket and a pretend Neon Auth
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { PGlite } from '@electric-sql/pglite';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose';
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
  if (req.url === '/db/auth/sign-in/email') { res.setHeader('Set-Cookie', ['x=1; Path=/', '__Secure-neon-auth.session_token=abc.def%3D; HttpOnly']); res.end(JSON.stringify({ user: { id: ANN, email: 'ann@example.com' } })); }
  else if (req.url === '/db/auth/sign-up/email') res.end(JSON.stringify({ token: null, user: { id: ANN } }));
  else if (req.url === '/db/auth/sign-in/social') { res.setHeader('Set-Cookie', '__Secure-neon-auth.session_challenge=half%2E; HttpOnly'); res.end(JSON.stringify({ url: 'https://ep-x.neon.tech/go', redirect: false })); }
  else if (req.url === '/db/auth/get-session?neon_auth_session_verifier=other' && req.headers.cookie === '__Secure-neon-auth.session_challenge=half%2E') { res.setHeader('Set-Cookie', '__Secure-neon-auth.session_token=abc.def%3D; HttpOnly'); res.end(JSON.stringify({ user: { id: ANN, email: 'ann@example.com' } })); }
  else if (req.url === '/db/auth/get-session' && good) { sign(ANN).then(t => { res.setHeader('set-auth-jwt', t); res.end('{}'); }); }
  else res.end('null');
}).listen(0);
await new Promise(r => server.once('listening', r));
const issuer = `http://127.0.0.1:${server.address().port}`;
const sign = (sub, { key = privateKey, iss = issuer, aud = issuer, role = 'authenticated', exp = '5m' } = {}) =>
  new SignJWT({ role }).setProtectedHeader({ alg: 'EdDSA', kid: 'k' }).setSubject(sub).setIssuer(iss).setAudience(aud).setIssuedAt().setExpirationTime(exp).sign(key);

const store = new Map(), waiting = [];
let tries = 7;
const app = backup({
  sql, auth: issuer + '/db/auth', keys: createLocalJWKSet({ keys: [{ ...await exportJWK(publicKey), kid: 'k', alg: 'EdDSA' }] }),
  bucket: { put: async (k, v) => store.set(k, v), get: async k => store.has(k) ? { body: store.get(k) } : null, delete: async k => [k].flat().forEach(x => store.delete(x)),
    list: async ({ prefix }) => ({ objects: [...store.keys()].filter(k => k.startsWith(prefix)).slice(0, 2).map(key => ({ key })) }) },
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
assert.deepEqual(await call('POST', '/sign-in', { body: '{"email":"ann@example.com","password":"x"}' }), [200, { session: 'abc.def%3D', email: 'ann@example.com', id: ANN }]);
assert.equal(seen[0][1], 'https://backup.example');
assert.deepEqual(await call('POST', '/sign-up', { body: '{"email":"ann@example.com","password":"x"}' }), [200, { confirm: true }]);
const [, fresh] = await call('POST', '/token', { headers: { 'X-Session': 'abc.def%3D' } });
assert.deepEqual(await call('GET', '/files', { token: fresh.token }), [200, []]);
assert.equal((await call('POST', '/token', { headers: { 'X-Session': 'expired' } }))[0], 401);
assert.equal((await call('POST', '/token', { headers: { 'X-Session': 'a; other=1' } }))[0], 401);
assert.deepEqual(await call('POST', '/google/start', { body: '{"port":8767}' }), [200, { url: 'https://ep-x.neon.tech/go', challenge: 'half%2E' }]);
assert.equal((await call('POST', '/google/start', { body: '{"port":"8767/evil"}' }))[0], 400);
assert.deepEqual(await call('GET', '/google/done?port=8767&neon_auth_session_verifier=other'), [302, 'http://127.0.0.1:8767/signed-in?verifier=other&error=']);
assert.equal((await call('GET', '/google/done?port=80@evil.example&neon_auth_session_verifier=other'))[0], 400);
assert.deepEqual(await call('POST', '/google/finish', { body: '{"challenge":"half%2E","verifier":"other"}' }), [200, { session: 'abc.def%3D', email: 'ann@example.com', id: ANN }]);
for (const bad of ['{"challenge":"wrong","verifier":"other"}', '{"challenge":"half%2E","verifier":"wrong"}']) assert.equal((await call('POST', '/google/finish', { body: bad }))[0], 401);
for (const bad of ['{}', '{"challenge":"a; b=c","verifier":"other"}']) assert.equal((await call('POST', '/google/finish', { body: bad }))[0], 400);
tries = 0;
assert.equal((await call('POST', '/sign-in', { body: '{}' }))[0], 429);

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
server.close();
console.log('backup ok');
