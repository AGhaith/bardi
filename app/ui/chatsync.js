// Keeps the chats the same on a person's computers, if they turned that on. Only the words travel: attached files, what
// "Undo changes" needs and the assistants' own memory stay on the computer where they were made.
import { plan } from './sync.js';

const LONGEST = 1000000; // TALK in service/worker.js

const light = ({ who, text, files, failed, stopped, given }) => ({ who, text, ...(files && { files }), ...(failed && { failed }), ...(stopped && { stopped }), ...(given?.length && { given: given.map(g => ({ name: g.name, away: true })) }) });
export const wire = ({ title, deck, at, turns }) => ({ title, deck, at, turns: turns.map(light) });
/** Changes whenever something that travels changes. Cheap, because it is asked for every chat once a minute. */
export const stamp = c => [c.at, c.title, c.deck, c.turns.length, c.turns.at(-1)?.text.length].join('\n');
const alike = (a, b) => a.who === b.who && a.text === b.text;
const begins = (long, short) => short.turns.every((t, k) => long.turns[k] && alike(long.turns[k], t));

/** What to do when a chat went on here and elsewhere: 'theirs' or 'mine' holds everything the other has, or 'apart'. */
export const settle = (mine, theirs) => begins(mine, theirs) ? 'mine' : begins(theirs, mine) ? 'theirs' : 'apart';
/** Their version, with the files and undo that only this computer has. An assistant that remembers another course of the chat starts afresh. */
export const merge = (mine, theirs) => ({ ...mine, ...theirs, sessions: mine && begins(theirs, mine) ? mine.sessions : {}, turns: theirs.turns.map((t, k) => mine?.turns[k] && alike(mine.turns[k], t) ? mine.turns[k] : t) });

/** One run. `box` holds this computer's chats: all(), skip(chat), put(chat, old), drop(chat), and deleted: a Set of ids the person
 * deleted here. A chat that is only missing is fetched again. `known` is what the last run saw. */
export async function syncChats({ api, box, known, save }) {
  const remote = await (await api('/chats')).json(), gone = new Map(remote.filter(r => r.gone).map(r => [r.id, r.rev]));
  const here = new Map(box.all().map(c => [c.id, c])), at = id => `/chat?id=${encodeURIComponent(id)}`;
  let long = 0;
  const push = async (chat, rev = 0) => {
    const now = stamp(chat), body = JSON.stringify(wire(chat)); // it may go on while this is on its way
    if (body.length > LONGEST) { long++; return; }
    const done = await api(at(chat.id), { method: 'PUT', body, headers: { 'If-Match': String(rev) } }).catch(why => { if (why.status !== 412) throw why; });
    if (done) known[chat.id] = { stamp: now, rev: (await done.json()).rev };
  };
  const pull = async id => ({ ...await (await api(at(id))).json(), id });
  const take = (chat, theirs, rev, was) => {
    if (box.deleted.has(theirs.id) || chat && (box.skip(chat) || was !== undefined && stamp(chat) !== was)) return; // meanwhile: the next run sorts it out
    const next = merge(chat, theirs);
    box.put(next, chat);
    known[next.id] = { stamp: stamp(next), rev };
  };
  for (const [id, rev] of gone) { // deleted on another computer, unless it went on here since then
    const chat = here.get(id);
    if (chat && box.skip(chat)) continue;
    if (chat && known[id]?.rev !== rev && known[id]?.stamp !== stamp(chat)) await push(chat, rev);
    else { if (chat) box.drop(chat); known[id] = { rev }; }
    save(known);
  }
  for (const id of box.deleted) { // deleted here
    const there = remote.find(r => r.id === id && !r.gone);
    if (there) {
      const done = await api(at(id), { method: 'PUT', body: '', headers: { 'If-Match': String(there.rev) } }).catch(why => { if (why.status !== 412) throw why; });
      if (!done) continue;
      known[id] = { rev: (await done.json()).rev };
      gone.set(id, known[id].rev);
      save(known);
    }
    box.deleted.delete(id);
  }
  const steps = plan([...here.values()].map(c => ({ path: c.id, stamp: stamp(c) })), remote.map(r => ({ path: r.id, rev: r.rev })), known);
  for (const { do: what, path: id, rev } of steps) {
    const chat = here.get(id);
    if (gone.has(id) || chat && box.skip(chat)) continue;
    if (what === 'add') await push(chat);
    if (what === 'send') await push(chat, rev);
    if (what === 'fetch' || what === 'only-in-backup') { const was = chat && stamp(chat); take(chat, await pull(id), rev, was); }
    if (what === 'both') {
      const was = stamp(chat), theirs = await pull(id);
      if (box.skip(chat) || stamp(chat) !== was) continue;
      const who = settle(chat, theirs);
      if (who === 'mine') await push(chat, rev);
      else {
        if (who === 'apart') { const copy = { ...chat, id: crypto.randomUUID(), title: `${chat.title} (other version)` }; box.put(copy); await push(copy); }
        take(chat, theirs, rev);
      }
    }
    save(known);
  }
  return { long };
}
