// npm test: the Worker's code against a real Postgres (PGlite), a pretend bucket and a pretend Neon Auth
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { PGlite } from '@electric-sql/pglite';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose';
import share from './share.js';
import { backup, bornOk } from './worker.js';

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
  keeper: '00000000-0000-4000-8000-00000000000c', shareUrl: 'https://share.example', shared: { head: async k => out.get(k) || null, put: async (k, v, { customMetadata }) => out.set(k, { v, customMetadata }), get: async k => out.has(k) ? { body: out.get(k).v } : null, delete: async k => [k].flat().forEach(x => out.delete(x)) },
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
assert.deepEqual(await call('POST', '/google/finish', { body: '{"challenge":"half%2E","verifier":"other"}' }), [200, { session: 'abc.def%3D', email: 'ann@example.com', id: ANN, name: '', joined: false }]);
for (const bad of ['{"challenge":"wrong","verifier":"other"}', '{"challenge":"half%2E","verifier":"wrong"}']) assert.equal((await call('POST', '/google/finish', { body: bad }))[0], 401);
for (const bad of ['{}', '{"challenge":"a; b=c","verifier":"other"}']) assert.equal((await call('POST', '/google/finish', { body: bad }))[0], 400);
const left = tries;
tries = 0;
assert.equal((await call('POST', '/google/start', { body: '{"port":8767}' }))[0], 429);
for (const path of ['/sign-in', '/sign-up']) assert.equal((await call('POST', path, { body: '{"email":"ann@example.com","password":"x"}' }))[0], 404, 'Google is the only way in');
tries = left + 99;

// the list of looks is kept too, but an older app, which could not write it, is not told about it
assert.equal((await put(ann, 0, '[]', '/file?path=decks/looks.json'))[0], 200);
assert.deepEqual([(await call('GET', '/files', { token: ann }))[1].length, (await call('GET', '/files?looks=1', { token: ann }))[1].map(f => f.path)], [0, ['decks/looks.json']]);
assert.equal((await put(ann, 0, '[]', '/file?path=decks/other.json'))[0], 400);
await db.query('delete from public.files');
store.clear();

// only a genuine, current token gets in
for (const bad of ['', 'junk', await sign(ANN, { key: other.privateKey }), await sign(ANN, { iss: 'https://evil.example' }), await sign(ANN, { aud: 'x' }), await sign(ANN, { role: 'anonymous' }), await sign(ANN, { exp: '-1m' })])
  assert.equal((await call('GET', '/files', { token: bad }))[0], 401);

// who somebody is, asked once
const me = (token, about) => call('PUT', '/me', { token, body: JSON.stringify({ name: 'Ann Lee', username: 'Ann_1', born: '1990-02-28', ...about }) });
assert.equal((await me('', {}))[0], 401);
for (const bad of [{ name: ' ' }, { name: 'x'.repeat(81) }, { username: 'ab' }, { username: 'a b c' }, { username: 'ann-lee' }, { username: null }, { born: '2001-02-29' }, { born: '1' }, { born: '1899-01-01' }, { born: '9999-01-01' }]) assert.equal((await me(ann, bad))[0], 400, JSON.stringify(bad));
assert.deepEqual(await me(ann, {}), [200, {}]);
assert.deepEqual(await me(bob, { username: 'aNN_1' }), [409, { message: 'That username is taken. Try another one.' }]);
assert.equal((await me(ann, { name: 'Ann B. Lee' }))[0], 200, 'keeping your own username is fine');
assert.equal((await me(bob, { username: 'bob' }))[0], 200);
assert.equal((await call('POST', '/google/finish', { body: '{"challenge":"half%2E","verifier":"other"}' }))[1].joined, true);
// a username can be changed once every 14 days, and sending the first answers again does not get round that
const post = (path, token, body) => call('POST', path, { token, body: JSON.stringify(body) }), mine = async token => (await call('GET', '/me', { token }))[1], ago = days => sql`update public.people set renamed_at = now() - make_interval(mins => ${Math.round(days * 1440)}) where owner = ${ANN}`;
await me(ann, { username: 'sneaky' });
assert.deepEqual(await mine(ann), { joined: true, name: 'Ann Lee', username: 'ann_1', picture: '', next: null });
for (const bad of ['ab', 'a b c', null, 'x'.repeat(21)]) assert.equal((await post('/me/username', ann, { username: bad }))[0], 400);
assert.deepEqual(await post('/me/username', ann, { username: 'BOB' }), [409, { message: 'That username is taken. Try another one.' }]);
assert.equal((await post('/me/username', ann, { username: 'Ann_1' }))[1].next, null, 'the same name does not start the clock');
const twice = await Promise.all(['ann_2', 'ann_3'].map(username => post('/me/username', ann, { username })));
assert.deepEqual(twice.map(r => r[0]).sort(), [200, 409], 'two computers at once');
const { username: now, next } = await mine(ann);
assert.ok(Math.abs(new Date(next) - Date.now() - 14 * 864e5) < 6e4);
assert.deepEqual(await post('/me/username', ann, { username: 'ann_4' }), [409, { message: 'You can change your username once every 14 days.' }]);
await ago(13.9);
assert.equal((await post('/me/username', ann, { username: 'ann_4' }))[0], 409);
assert.equal((await mine(ann)).username, now);
await ago(14.01);
assert.equal((await post('/me/username', ann, { username: 'ann_4' }))[1].username, 'ann_4');
// a picture is a small JPEG or nothing
const JPEG = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
for (const bad of [null, 5, 'https://evil.example/x.jpg', 'data:image/svg+xml;base64,PHN2Zz4=', 'data:image/jpeg;base64,PHN2Zz4=', JPEG + '"onload="x', 'data:image/jpeg;base64,/9j/' + 'A'.repeat(1e5)]) assert.equal((await post('/me/picture', ann, { picture: bad }))[0], 400, String(bad).slice(0, 40));
assert.equal((await post('/me/picture', ann, { picture: JPEG }))[1].picture, JPEG);
assert.equal((await mine(bob)).picture, '', 'only on their own account');
assert.equal((await post('/me/picture', ann, { picture: '' }))[1].picture, '');
const day = new Date('2026-12-26T12:00:00Z');
assert.deepEqual(['2019-12-26', '2019-12-27', '2024-02-29'].map(b => bornOk(b, day)), [true, false, false]);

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
// chats
const chat = (token, rev, body, id = 'c1') => call('PUT', `/chat?id=${id}`, { token, body, headers: { 'If-Match': String(rev), ...(!body && { 'Content-Length': '0' }) } }), talk = '{"title":"T","turns":[]}';
assert.deepEqual(await chat(ann, 0, talk), [200, { rev: 1 }]);
assert.equal((await chat(ann, 0, talk))[0], 412, 'made on two computers');
assert.deepEqual(await chat(ann, 1, talk), [200, { rev: 2 }]);
assert.equal((await chat(ann, 1, talk))[0], 412);
assert.deepEqual(await call('GET', '/chat?id=c1', { token: ann }), [200, { title: 'T', turns: [] }]);
assert.deepEqual([(await call('GET', '/chat?id=c1', { token: bob }))[0], (await call('GET', '/chats', { token: bob }))[1], (await chat(bob, 2, talk))[0]], [404, [], 412], 'nobody else can reach it');
for (const [body, id] of [['{}', 'c2'], ['no', 'c2'], ['', 'c2'], [talk, 'a/b'], [talk, '']]) assert.equal((await chat(ann, 0, body, id))[0], 400, body + id);
assert.equal((await chat(ann, 0, JSON.stringify({ turns: ['x'.repeat(1000000)] }), 'c2'))[0], 413);
assert.deepEqual(await chat(ann, 2, ''), [200, { rev: 3 }]);
assert.deepEqual([await call('GET', '/chats', { token: ann }), (await call('GET', '/chat?id=c1', { token: ann }))[0]], [[200, [{ id: 'c1', rev: 3, gone: true }]], 404]);
assert.equal((await call('GET', '/chats'))[0], 401);
assert.equal((await call('POST', '/chat?id=c1', { token: ann }))[0], 405);
await chat(bob, 0, talk);

assert.equal((await call('POST', '/delete', { token: 'junk' }))[0], 401);
assert.equal((await call('POST', '/delete', { token: bob }))[0], 200);
assert.deepEqual((await sql`select owner from public.chats`).map(r => r.owner), [ANN], 'chats go with the account, and only that one');
assert.equal((await chat(bob, 0, talk))[0], 401, 'and do not come back');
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
assert.equal((await publish(ann, 'decks/a.html', zip('two'), 'x'.repeat(119) + '🏜'))[0], 200, 'an emoji on the limit is dropped whole');
assert.equal(decodeURIComponent(out.get(id).customMetadata.title), 'x'.repeat(119));
await publish(ann, 'decks/a.html', zip('two'));
assert.equal((await publish(ann, 'decks/list.js', zip('x')))[0], 400);
assert.equal((await publish(ann, 'decks/b.html', new TextEncoder().encode('<html>')))[0], 400);
assert.deepEqual((await call('GET', '/shares', { token: ann }))[1].map(s => [s.path, s.url]), [['decks/a.html', link.url]]);
await db.query('insert into neon_auth."user" values ($1)', [BOB]);
assert.deepEqual(await call('GET', '/shares', { token: bob }), [200, []]);
await call('POST', '/unshare?path=decks/a.html', { token: bob });
assert.equal(out.size, 1, 'nobody else can stop it');

// the page around a shared deck, and the deck itself
const SHARED = { head: async k => out.get(k) || null, get: async k => out.has(k) ? { ...out.get(k), body: out.get(k).v } : null };
const visit = (path, headers = {}, method = 'GET') => share.fetch(new Request('https://share.example' + path, { method, headers }), { SHARED, SERVICE_URL: 'https://backup.example' });
const page = await visit('/' + id.toUpperCase()), html = await page.text();
assert.equal(page.status, 200);
assert.ok(html.includes('<small>Made by @ann_4</small>') && html.includes('content="Made by @ann_4 with Bardi"'));
assert.ok(html.includes('A &lt;b&gt; deck') && !html.includes('A <b> deck'));
assert.match(html, new RegExp(`<iframe[^>]+src="/${id}/deck"[^>]+sandbox="allow-scripts allow-popups`));
assert.ok(!html.includes('allow-same-origin') && page.headers.get('Content-Security-Policy').includes("frame-src 'self'"));
const inner = await visit(`/${id}/deck`), rules = inner.headers.get('Content-Security-Policy');
assert.equal(inner.headers.get('Content-Encoding'), 'gzip');
for (const rule of ['sandbox allow-scripts', "default-src 'none'", "form-action 'none'", "frame-ancestors 'self'"]) assert.ok(rules.includes(rule), rule);
assert.ok(!/https?:|allow-same-origin|connect-src [^;]*\*/.test(rules.replace(/frame-ancestors.*/, '')), 'a shared deck cannot reach the network');
assert.equal((await visit(`/${id}/deck`, { 'Sec-Fetch-Dest': 'document' })).headers.get('Location'), `/${id}`);
const marks = await visit(`/${id}/marks`), marking = marks.headers.get('Content-Security-Policy').replace(/frame-ancestors.*/, ''), report = await visit(`/${id}/report`), around = report.headers.get('Content-Security-Policy');
assert.ok(marking.startsWith('sandbox allow-scripts') && !marking.includes('allow-same-origin'));
assert.deepEqual(marking.match(/https?:[^ ;]+/g), [`https://share.example/${id}/deck`], 'with the marking layer it reaches only itself');
assert.ok((await report.text()).includes(`<iframe src="/${id}/marks" title="A &lt;b&gt; deck" sandbox="allow-scripts">`));
assert.ok(around.includes("frame-ancestors 'self' tauri://localhost") && around.includes('connect-src https://backup.example;') && /script-src 'nonce-[\w-]+'/.test(around));
for (const path of ['/aaaaaaaaaa', '/aaaaaaaaaa/deck', '/aaaaaaaaaa/marks', '/aaaaaaaaaa/report', '/x', `/${id}/../x`]) assert.equal((await visit(path)).status, 404, path);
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

// the store: nothing is seen before the keeper approves it, and an update waits while the old version stays
tries = 999;
out.clear();
const KIM = '00000000-0000-4000-8000-00000000000c', kim = await sign(KIM);
await db.query('insert into neon_auth."user" values ($1)', [ANN]);
const submit = (token, path, view, source, about = { title: ' My\ndeck ', about: 'x'.repeat(999), slides: 3 }, split = zip(view).length) => {
  const body = new Uint8Array([...zip(view), ...zip(source)]);
  return app(new Request(`https://backup.example/store?path=${encodeURIComponent(path)}`, { method: 'PUT', body, headers: { Authorization: `Bearer ${token}`, 'Content-Length': body.length, 'X-Split': split, 'X-About': encodeURIComponent(JSON.stringify(about)) } })).then(async r => { await Promise.all(waiting.splice(0)); return [r.status, await r.json()]; });
};
const read = file => new TextDecoder().decode(out.get(file).v.subarray(2)), listed = async () => (await call('GET', '/store'))[1], queue = async () => (await call('GET', '/store/mine', { token: kim }))[1].waiting;
const decide = (token, body) => call('POST', '/store/decide', { token, body: JSON.stringify(body) });
assert.equal((await submit('junk', 'decks/a.html', 'v1', 's1'))[0], 401);
assert.equal((await submit(ann, 'decks/list.js', 'v1', 's1'))[0], 400);
assert.equal((await submit(ann, 'decks/a.html', 'v1', 's1', { title: ' ' }))[0], 400);
assert.equal((await submit(ann, 'decks/a.html', 'v1', 's1'))[0], 400, 'needs a username');
await me(ann, {});
await me(bob, { username: 'bob' });
for (const split of [0, 3, 9999, 'x']) assert.equal((await submit(ann, 'decks/a.html', 'v1', 's1', undefined, split))[0], 400);
assert.equal(out.size, 0);
assert.equal((await submit(ann, 'decks/a.html', 'v1', 's1', { title: 'x'.repeat(79) + '🏜' }))[0], 200);
assert.equal((await queue())[0].title, 'x'.repeat(79));
assert.equal((await submit(ann, 'decks/a.html', 'v1', 's1'))[0], 200);
assert.deepEqual(await listed(), []);
const [first] = await queue();
assert.equal(first.title, 'My deck');
assert.equal(first.author, '@ann_1');
assert.equal(first.about.length, 240);
assert.equal((await call('GET', `/store/source?id=${first.id}`))[0], 404, 'not to be had before it is approved');
const anns = (await call('GET', '/store/mine', { token: ann }))[1];
assert.deepEqual([anns.keeper, anns.waiting, anns.own[0].waiting, anns.own[0].live], [false, [], true, false]);
for (const token of [ann, bob]) assert.equal((await call('POST', '/store/read', { token, body: JSON.stringify({ object: first.object }) }))[0], 403);
assert.equal((await call('POST', '/store/read', { token: kim, body: JSON.stringify({ object: first.object }) }))[0], 200);
for (const token of [ann, bob]) assert.equal((await decide(token, { object: first.object, approve: true }))[0], 403);
await submit(ann, 'decks/a.html', 'v2', 's2');
assert.equal(out.size, 2, 'the upload it replaced is gone');
assert.equal((await decide(kim, { object: first.object, approve: true }))[0], 409, 'not the one the keeper looked at');
const [second] = await queue();
assert.equal((await decide(kim, { object: second.object, approve: true }))[0], 200);
const [deck] = await listed();
assert.deepEqual([deck.view, deck.downloads, Object.keys(deck).includes('owner')], [`https://share.example/${second.object}`, 0, false]);
assert.equal(deck.author, '@ann_1');
await sql`update public.people set username = 'ann_9' where owner = ${ANN}`;
assert.equal((await listed())[0].author, '@ann_9', 'the store follows a new username');
assert.equal((await call('GET', `/store/source?id=${deck.id}`))[0], 200);
assert.equal((await listed())[0].downloads, 1);
assert.equal(read(`${deck.object}.source`), 's2');
assert.equal((await visit(`/${deck.object}.source`)).status, 404, 'the source is not a page');
await submit(ann, 'decks/a.html', 'v3', 's3');
assert.equal((await listed())[0].object, deck.object);
const [third] = await queue();
assert.equal(third.update, true);
await decide(kim, { object: third.object, approve: false, why: 'Too short' });
assert.deepEqual([(await listed()).length, (await call('GET', '/store/mine', { token: ann }))[1].own[0].declined, out.size], [1, 'Too short', 2]);
await submit(ann, 'decks/a.html', 'v4', 's4');
await decide(kim, { object: (await queue())[0].object, approve: true });
assert.equal(read((await listed())[0].object), 'v4');
assert.equal(out.size, 2, 'the old version is gone');
await decide(kim, { object: (await listed())[0].object, approve: false, why: 'Reported' });
assert.deepEqual([await listed(), out.size], [[], 0], 'the keeper can take a deck down');
await call('POST', '/store/withdraw?path=decks/a.html', { token: bob });
assert.equal((await call('GET', '/store/mine', { token: ann }))[1].own.length, 1, 'nobody else can withdraw it');
await submit(ann, 'decks/a.html', 'v5', 's5');
await call('POST', '/store/withdraw?path=decks/a.html', { token: ann });
assert.deepEqual([(await call('GET', '/store/mine', { token: ann }))[1].own, out.size], [[], 0]);
// a report: from anyone, about the store or a link, seen only by the keeper, who takes the mirage down or lets the report go
await submit(ann, 'decks/r.html', 'r', 's');
await decide(kim, { object: (await queue())[0].object, approve: true });
const [live] = await listed(), said = async () => (await call('GET', '/store/mine', { token: kim }))[1].reports, tell = (object, why) => call('POST', '/report', { body: JSON.stringify({ object, why }) });
const annLink = (await publish(ann, 'decks/r.html', zip('r')))[1].url.split('/').pop();
assert.deepEqual([(await tell('nothing', 'x'))[0], (await tell(live.object, ' '))[0], (await tell({ a: 1 }, 'x'))[0], (await tell(live.object, 'x'.repeat(9000)))[0]], [404, 400, 400, 413]);
assert.equal((await tell(live.object, 'Rude\nwords'))[0], 200);
await tell(live.object, 'Mine');
await tell(annLink, 'Not nice');
const spot = { slide: 2, x: .1, y: .2, w: .3, h: .4 };
await call('POST', '/report', { body: JSON.stringify({ object: annLink, why: 'There', marks: [{ ...spot, more: '<b>' }, { ...spot, x: 2 }, { ...spot, slide: '1' }, null, ...Array(9).fill(spot)] }) });
await call('POST', '/report', { body: JSON.stringify({ object: annLink, why: 'Odd', marks: 'x' }) });
assert.deepEqual((await said())[0].reports.map(s => s.marks), [[], Array(8).fill(spot), []], 'only places on a slide are kept, eight at most');
await db.query(`delete from public.reports where why in ('There', 'Odd')`);
assert.deepEqual((await said()).map(r => [r.id, r.link, r.author, r.title, r.view, r.reports.map(s => s.why)]), [[annLink, true, '@ann_9', 'A <b> deck', `https://share.example/${annLink}`, ['Not nice']], [live.id, false, '@ann_9', 'My deck', live.view, ['Rude words', 'Mine']]]);
assert.deepEqual((await call('GET', '/store/mine', { token: ann }))[1].reports, [], 'nobody else sees them');
const settle = (token, body) => call('POST', '/store/settle', { token, body: JSON.stringify(body) });
assert.equal((await settle(ann, { id: live.id, down: true }))[0], 403);
await settle(kim, { id: live.id });
assert.deepEqual([(await listed()).length, (await said()).length], [1, 1], 'let go: the mirage stays');
await tell(live.object, 'Again');
await settle(kim, { id: live.id, down: true, why: 'Rude' });
await settle(kim, { id: annLink, down: true });
assert.deepEqual([await listed(), await said(), (await call('GET', '/shares', { token: ann }))[1], (await call('GET', '/store/mine', { token: ann }))[1].own[0].declined, out.has(annLink), out.has(live.object)], [[], [], [], 'Rude', false, false]);
const again = (await publish(ann, 'decks/r.html', zip('r')))[1].url.split('/').pop();
for (let n = 0; n < 25; n++) await tell(again, 'x');
assert.equal((await said())[0].reports.length, 20);
await call('POST', '/unshare?path=decks/r.html', { token: ann });
assert.deepEqual(await said(), [], 'gone with the mirage');
await call('POST', '/store/withdraw?path=decks/r.html', { token: ann });
// a dune: decks that belong together share an id, and one that is sent again alone stays in it
const inDune = (dune, more) => ({ title: 'T', slides: 1, dune, ...more });
assert.equal((await submit(ann, 'decks/d1.html', 'v', 's', inDune({ name: ' ' })))[0], 400);
for (const [k, path] of ['decks/d1.html', 'decks/d2.html'].entries()) assert.equal((await submit(ann, path, 'v', 's', inDune({ name: 'Physics', about: 'Two', at: k })))[0], 200);
const pair = await queue();
assert.deepEqual(pair.map(d => [d.dune.name, d.dune.about, d.dune.at]), [['Physics', 'Two', 0], ['Physics', 'Two', 1]]);
assert.equal(pair[0].dune.id, pair[1].dune.id);
for (const d of pair) await decide(kim, { object: d.object, approve: true });
assert.deepEqual([...new Set((await listed()).map(d => d.dune.id))], [pair[0].dune.id]);
await submit(ann, 'decks/d1.html', 'v2', 's', { title: 'T', slides: 1 });
assert.deepEqual((await queue())[0].dune, pair[0].dune, 'an app that knows no dunes leaves it where it is');
await submit(ann, 'decks/d3.html', 'v', 's', inDune({ name: 'Physics' }));
assert.equal((await queue())[1].dune.id, pair[0].dune.id, 'joins the dune that is already live');
await submit(bob, 'decks/d1.html', 'v', 's', inDune({ name: 'Physics' }));
assert.notEqual((await queue()).at(-1).dune.id, pair[0].dune.id, 'the same name from somebody else is another dune');
await submit(ann, 'decks/d1.html', 'v3', 's', inDune(null));
assert.equal((await queue()).some(d => d.object && d.title === 'T' && !d.dune), true, 'and can leave it');
await db.query('delete from public.store');
out.clear();
// a look: one checked word, no files, the same approval, and apart from the mirages so that older apps do not trip over it
const hexes = '151513fdfcf9ebbe70ebbe701919178fd0c3ffa08c', word = (id, tone = hexes) => `mine-${id}-${tone}-fdfcf919191780560febbe7019191717645aa8341c-bricolage-800-100-40`;
const offer = (token, body) => call('PUT', '/store/look', { token, body: JSON.stringify(body) }), worn = async () => (await call('GET', '/store/looks'))[1], looksOf = async token => (await call('GET', '/store/mine', { token }))[1];
assert.equal((await offer('junk', { look: word('aaaaaa'), title: 'Rain' }))[0], 401);
for (const look of [undefined, 7, 'glacier', word('aaaaaa') + '-colours', word('aaaaaa') + '"><script>', word('AAAAAA'), word('aaaaaa', 'red')]) assert.equal((await offer(ann, { look, title: 'Rain' }))[0], 400, String(look));
assert.equal((await offer(ann, { look: word('aaaaaa'), title: ' ' }))[0], 400);
assert.equal((await offer(ann, { look: word('aaaaaa'), title: 'Rain', about: 'x'.repeat(9000) }))[0], 413);
assert.equal((await offer(ann, { look: word('aaaaaa'), title: 'Night\nrain', about: 'Wet streets' }))[0], 200);
assert.deepEqual([await worn(), await listed(), await queue()], [[], [], []]);
const [lookOne] = (await looksOf(kim)).looks.waiting, annLooks = await looksOf(ann);
assert.deepEqual([lookOne.title, lookOne.about, lookOne.look, lookOne.author, 'view' in lookOne], ['Night rain', 'Wet streets', word('aaaaaa'), '@ann_9', false]);
assert.deepEqual([annLooks.own, annLooks.looks.own.map(d => [d.path, d.waiting, d.live]), annLooks.looks.waiting], [[], [['looks/aaaaaa', true, false]], []]);
assert.equal((await call('GET', `/store/source?id=${lookOne.id}`))[0], 404);
assert.equal((await decide(ann, { object: lookOne.object, approve: true }))[0], 403);
assert.equal((await decide(kim, { object: lookOne.object, approve: true }))[0], 200);
assert.deepEqual(await call('GET', `/store/source?id=${lookOne.id}`), [200, { name: 'Night rain', look: word('aaaaaa') }]);
assert.deepEqual([(await worn()).map(d => [d.title, d.downloads]), await listed()], [[['Night rain', 1]], []]);
const warmer = word('aaaaaa', hexes.replace('ebbe70', 'ff8a3d'));
await offer(ann, { look: warmer, title: 'Night rain' });
assert.equal((await worn())[0].look, word('aaaaaa'), 'the version before stays until the new one is approved');
await decide(kim, { object: (await looksOf(kim)).looks.waiting[0].object, approve: true });
assert.deepEqual((await worn()).map(d => d.look), [warmer]);
await offer(bob, { look: word('aaaaaa'), title: 'Mine too' });
assert.equal((await worn())[0].author, '@ann_9', 'the same id from somebody else is another look');
await tell((await worn())[0].object, 'Ugly');
assert.deepEqual((await said()).map(r => [r.title, r.look, r.link]), [['Night rain', warmer, false]]);
await call('POST', '/store/withdraw?path=looks/aaaaaa', { token: bob });
assert.equal((await worn()).length, 1, 'nobody else can withdraw it');
assert.equal((await call('POST', '/store/withdraw?path=looks/../x', { token: ann }))[0], 400);
await settle(kim, { id: lookOne.id, down: true, why: 'No' });
assert.deepEqual([await worn(), (await looksOf(ann)).looks.own[0].declined], [[], 'No']);
await call('POST', '/store/withdraw?path=looks/aaaaaa', { token: ann });
assert.deepEqual((await looksOf(ann)).looks.own, []);
for (let n = 0; n < 40; n++) assert.equal((await offer(ann, { look: word(`a${String(n).padStart(5, '0')}`), title: 'L' }))[0], 200);
assert.equal((await offer(ann, { look: word('bbbbbb'), title: 'L' }))[0], 413);
for (let n = 0; n < 40; n++) assert.equal((await submit(ann, `decks/n${n}.html`, 'v', 's'))[0], 200);
assert.equal((await submit(ann, 'decks/n40.html', 'v', 's'))[0], 413);
await submit(bob, 'decks/b.html', 'v', 's');
await call('POST', '/delete', { token: ann });
assert.deepEqual([(await queue()).length, (await looksOf(kim)).looks.waiting.length, out.size], [1, 0, 2], 'a deleted account takes its store decks and looks with it');
tries = 0;
assert.equal((await submit(bob, 'decks/b.html', 'v', 's'))[0], 429);
assert.equal((await publish(bob, 'decks/a.html', zip('x')))[0], 429);
server.close();
console.log('backup ok');
