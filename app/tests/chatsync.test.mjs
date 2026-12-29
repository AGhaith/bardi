// node app/tests/chatsync.test.mjs: two computers and a pretend server with the rules of service/worker.js
import assert from 'node:assert/strict';
import { settle, stamp, syncChats, wire } from '../ui/chatsync.js';

const rows = new Map();
let during = null; // what happens on this computer while a request is on its way
const api = async (path, init = {}) => {
  const id = new URL(path, 'http://x').searchParams.get('id'), row = rows.get(id), answer = data => ({ json: async () => structuredClone(data) });
  const act = during; during = null; await act?.(path, init);
  if (path === '/chats') return answer([...rows].map(([id, r]) => ({ id, rev: r.rev, gone: !r.body })));
  if (init.method !== 'PUT') return answer(JSON.parse(row.body));
  if (Number(init.headers['If-Match']) !== (row?.rev || 0)) throw Object.assign(new Error('changed'), { status: 412 });
  const rev = (row?.rev || 0) + 1;
  rows.set(id, { rev, body: init.body });
  return answer({ rev });
};
const computer = () => {
  const c = { chats: [], known: {}, busy: null, deleted: new Set() };
  const box = { all: () => c.chats, skip: x => x === c.busy, deleted: c.deleted, put: (next, old) => { if (old) Object.assign(old, next); else c.chats.push(next); }, drop: x => { c.chats = c.chats.filter(y => y !== x); } };
  c.sync = () => syncChats({ api, box, known: c.known, save: () => {} });
  c.remove = id => { c.chats = c.chats.filter(x => x.id !== id); c.deleted.add(id); };
  c.words = () => c.chats.map(x => `${x.title}: ${x.turns.map(t => t.text).join(' ')}`).sort();
  return c;
};
const say = (chat, ...texts) => { for (const text of texts) chat.turns.push({ who: chat.turns.length % 2 ? 'claude' : 'you', text }); chat.at++; };
const a = computer(), b = computer(), tea = { id: 'tea', title: 'Tea', deck: 'decks/tea.html', at: 1, turns: [], sessions: { claude: { id: 's', seen: 2 } } };
tea.turns.push({ who: 'you', text: 'Hi', given: [{ id: 'g1', name: 'a.pdf', thumb: 'data:x', parts: ['1.png'] }] }, { who: 'claude', text: 'Hello', files: ['decks/tea.html'], version: '7' });

assert.deepEqual(wire(tea).turns, [{ who: 'you', text: 'Hi', given: [{ name: 'a.pdf', away: true }] }, { who: 'claude', text: 'Hello', files: ['decks/tea.html'] }], 'files, undo and sessions stay');
a.chats.push(tea);
await a.sync(); await b.sync();
assert.deepEqual(b.words(), ['Tea: Hi Hello']);
assert.deepEqual(b.chats[0].sessions, {});
assert.equal((await a.sync(), rows.get('tea').rev), 1, 'nothing changed, nothing sent');

say(b.chats[0], 'More', 'Sure'); await b.sync(); await a.sync();
assert.deepEqual(a.words(), ['Tea: Hi Hello More Sure']);
assert.deepEqual([tea.turns[0].given[0].id, tea.turns[1].version, tea.sessions.claude.seen], ['g1', '7', 2], 'what only this computer has is still here');

say(a.chats[0], 'On A', 'A answers'); say(b.chats[0], 'On B', 'B answers');
await a.sync(); await b.sync(); await a.sync();
assert.deepEqual(a.words(), ['Tea (other version): Hi Hello More Sure On B B answers', 'Tea: Hi Hello More Sure On A A answers'], 'both are kept');
assert.deepEqual(a.words(), b.words());

const c = a.chats.find(x => x.id === 'tea');
a.busy = c; say(b.chats.find(x => x.id === 'tea'), 'Later', 'Ok'); await b.sync(); await a.sync();
assert.equal(c.turns.length, 6, 'a chat being answered is left alone');
a.busy = null; await a.sync(); assert.equal(c.turns.length, 8);

say(b.chats.find(x => x.id === 'tea'), 'Again', 'Yes'); await b.sync();
during = () => { during = path => { if (path.startsWith('/chat?')) say(c, 'Typed meanwhile', 'Fine'); }; };
await a.sync();
assert.equal(c.turns.at(-1).text, 'Fine', 'nothing said meanwhile is lost');
await a.sync(); assert.equal(a.chats.length, 3);

await b.sync(); a.remove('tea'); await a.sync(); await b.sync();
assert.equal(b.chats.some(x => x.id === 'tea'), false, 'deleted on both');
await a.sync(); await b.sync(); assert.deepEqual(a.words(), b.words());

const other = a.chats[0].id;
b.chats = b.chats.filter(x => x.id !== other); await b.sync();
assert.ok(b.chats.some(x => x.id === other), 'a chat that is only missing comes back');
b.remove(other); say(a.chats.find(x => x.id === other), 'Still using it', 'Good'); await b.sync(); await a.sync(); await b.sync();
assert.ok(a.chats.some(x => x.id === other) && b.chats.some(x => x.id === other), 'a chat somebody went on with is not deleted');

const long = { id: 'long', title: 'Long', deck: '', at: 1, turns: [{ who: 'you', text: 'x'.repeat(1000001) }], sessions: {} };
a.chats.push(long); assert.equal((await a.sync()).long, 1); assert.equal(rows.has('long'), false);
assert.equal(settle({ turns: [] }, { turns: [] }), 'mine');
assert.notEqual(stamp(long), stamp({ ...long, title: 'Other' }));
console.log('chatsync ok');
