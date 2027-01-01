// The deck store. A deck has two files in the bardi-shared bucket: `object` is the page people watch, `object.source`
// the deck they download. Nothing is listed before the store's keeper (STORE_KEEPER, a Neon Auth user id) approves it.
// A look has no files: it is one checked word (app/ui/looks.js), and its path is `looks/` with the id in that word.
import { WORD } from '../app/ui/looks.js';

export const LOOK = /^looks\/[a-z0-9]{6}$/;
const DECKS = 40, LOOKS = 40, REPORTS = 20, MARKS = 8; // per person; kept for one mirage; in one report
export const cut = (text, most) => text.slice(0, most).replace(/[\ud800-\udbff]$/, ''); // half an emoji cannot be stored
const line = (value, most) => typeof value === 'string' ? cut(value.replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').trim(), most) : '';
const part = n => typeof n === 'number' && n >= 0 && n <= 1, places = marks => (Array.isArray(marks) ? marks : []).filter(m => m && Number.isInteger(m.slide) && m.slide > 0 && m.slide < 1000 && [m.x, m.y, m.w, m.h].every(part)).slice(0, MARKS).map(({ slide, x, y, w, h }) => ({ slide, x, y, w, h }));
const zipped = bytes => bytes[0] === 0x1f && bytes[1] === 0x8b;

export function store({ sql, shared, shareUrl, keeper, attempts, bulk, later, newId, json, no, BIGGEST }) {
  const files = object => [object, `${object}.source`];
  const drop = object => { if (object) later(shared.delete(files(object))); };
  // `author` is a name people typed before usernames were shown
  const show = (id, deck, more, username) => ({ id, title: deck.title, about: deck.about, author: username ? `@${username}` : deck.author, slides: deck.slides, object: deck.object, ...(deck.look ? { look: deck.look } : { view: `${shareUrl}/${deck.object}` }), ...(deck.dune && { dune: deck.dune }), ...more });

  // shortcut: the newest 200, searched in the app; page through them here when there are more
  // looks have a list of their own, because Bardi 1.1.11 and older would take them for mirages
  const list = async looks => json((await sql`select id, live, downloads, live_at, username from public.store left join public.people using (owner) where live is not null and (live->>'look' is not null) = ${looks}::boolean order by live_at desc limit 200`)
    .map(d => show(d.id, d.live, { downloads: d.downloads, at: new Date(d.live_at).toISOString() }, d.username)));
  const source = async (request, id) => {
    if (!(await bulk.limit({ key: `store:${request.headers.get('CF-Connecting-IP') || 'local'}` })).success) return no(429, 'Too many downloads. Wait a minute, then try again.');
    const [row] = await sql`select live->>'object' as object, live->>'look' as look, live->>'title' as title from public.store where id = ${id} and live is not null`;
    const file = row && !row.look && await shared.get(`${row.object}.source`);
    if (!file && !row?.look) return no(404, 'This is no longer in the store.');
    later(sql`update public.store set downloads = downloads + 1 where id = ${id}`);
    if (row.look) return json({ name: row.title, look: row.look });
    return new Response(file.body, { headers: { 'Content-Type': 'application/octet-stream' } });
  };

  // ---------- reports ----------
  // `object` is what the address of a mirage ends with, in the store and behind a link. No account is needed
  const report = async request => {
    if (!(await attempts.limit({ key: `report:${request.headers.get('CF-Connecting-IP') || 'local'}` })).success) return no(429, 'Too many reports. Wait a minute, then try again.');
    if (!(Number(request.headers.get('Content-Length')) <= 8000)) return no(413, 'That is too long.');
    const { object, why, marks } = await request.json().catch(() => null) || {}, words = line(why, 1000);
    if (typeof object !== 'string') return no(400, 'Which mirage?');
    if (!words) return no(400, 'Say what is wrong with it.');
    const [found] = await sql`select id from public.store where live->>'object' = ${object} union all select id from public.shares where id = ${object}`;
    if (!found) return no(404, 'This mirage is no longer shared.');
    await sql`insert into public.reports (subject, why, marks) select ${found.id}::text, ${words}::text, ${JSON.stringify(places(marks))}::jsonb where (select count(*) from public.reports where subject = ${found.id}) < ${REPORTS}::int`;
    return json({});
  };
  const reported = async () => {
    await sql`delete from public.reports r where not exists (select from public.store s where s.id = r.subject and s.live is not null) and not exists (select from public.shares l where l.id = r.subject)`;
    const rows = await sql`select r.subject, json_agg(json_build_object('why', r.why, 'marks', r.marks, 'at', r.at) order by r.id) as said, s.live, coalesce(p.username, '') as username
      from public.reports r left join public.store s on s.id = r.subject left join public.shares l on l.id = r.subject left join public.people p on p.owner = coalesce(s.owner, l.owner)
      group by r.subject, s.live, p.username order by max(r.id) desc`;
    return Promise.all(rows.map(async r => {
      const about = r.live || { title: decodeURIComponent((await shared.head(r.subject))?.customMetadata?.title || '') || 'A Bardi mirage', about: '', object: r.subject };
      return show(r.subject, about, { link: !r.live, reports: r.said.map(s => ({ why: s.why, marks: s.marks, at: new Date(s.at).toISOString() })) }, r.username);
    }));
  };
  const settle = async (request, owner) => {
    if (!keeper || owner !== keeper) return no(403, 'Only the keeper of the store can do that.');
    const { id, down, why } = await request.json().catch(() => null) || {};
    if (typeof id !== 'string') return no(400, 'Which mirage?');
    if (down === true) {
      const [link] = await sql`select id from public.shares where id = ${id}`;
      if (link) { await shared.delete(id); await sql`delete from public.shares where id = ${id}`; } // the file goes first, as in `unpublish`
      const [was] = await sql`with was as (select id, live->>'object' as object from public.store where id = ${id} and live is not null for update)
        update public.store s set live = null, declined = ${line(why, 300) || 'It was reported.'} from was where s.id = was.id returning was.object as object`;
      drop(was?.object);
    }
    await sql`delete from public.reports where subject = ${id}`;
    return json({});
  };

  const mine = async owner => {
    const own = await sql`select id, path, live, waiting, declined from public.store where owner = ${owner} order by path`;
    const queue = owner === keeper ? await sql`select id, live, waiting, username from public.store left join public.people using (owner) where waiting is not null order by updated_at` : [];
    const about = own.map(d => ({ path: d.path, live: !!d.live, waiting: !!d.waiting, declined: d.declined, ...show(d.id, d.waiting || d.live || {}) })), isLook = d => LOOK.test(d.path);
    const queued = queue.map(d => show(d.id, d.waiting, { update: !!d.live }, d.username));
    return json({
      keeper: owner === keeper,
      own: about.filter(d => !isLook(d)),
      waiting: queued.filter(d => !d.look),
      looks: { own: about.filter(isLook), waiting: queued.filter(d => d.look) }, // apart, for the same older apps
      reports: owner === keeper ? await reported() : [],
    });
  };
  // gives who may send something, or the answer that says why not
  const sender = async (owner, path) => {
    const look = LOOK.test(path), most = look ? LOOKS : DECKS;
    const [{ known, username, others }] = await sql`select exists(select from neon_auth."user" where id = ${owner}) as known, (select username from public.people where owner = ${owner}) as username, (select count(*) from public.store where owner = ${owner} and path <> ${path} and (path like 'looks/%') = ${look}::boolean) as others`;
    if (!known) return no(401, 'This account was deleted.');
    if (!username) return no(400, 'Choose a username first. Open Account to do that.');
    if (Number(others) >= most) return no(413, `You can have ${most} ${look ? 'looks' : 'mirages'} in the store.`);
    return username;
  };
  const queueUp = async (owner, path, deck) => {
    const [row] = await sql`with was as (select waiting->>'object' as object from public.store where owner = ${owner} and path = ${path})
      insert into public.store (id, owner, path, waiting) values (${newId()}, ${owner}, ${path}, ${JSON.stringify(deck)}::jsonb)
      on conflict (owner, path) do update set waiting = excluded.waiting, declined = null, updated_at = now() returning (select object from was) as old`;
    return row.old;
  };
  const submitLook = async (request, owner) => {
    if (!(await bulk.limit({ key: `offer:${owner}` })).success) return no(429, 'Too many changes. Wait a minute, then try again.');
    if (!(Number(request.headers.get('Content-Length')) <= 8000)) return no(413, 'That is too long.');
    const { look, title, about } = await request.json().catch(() => null) || {}, id = typeof look === 'string' && WORD.exec(look)?.[1];
    if (!id) return no(400, 'That is not a look.');
    const made = { title: line(title, 40), about: line(about, 240), look, object: newId() }, path = `looks/${id}`;
    if (!made.title) return no(400, 'Give the look a name.');
    const who = await sender(owner, path);
    if (typeof who !== 'string') return who;
    await queueUp(owner, path, made);
    return json({});
  };
  // the body is the page and the source, one after the other; X-Split says where the first ends
  const submit = async (request, owner, path) => {
    if (!(await bulk.limit({ key: `offer:${owner}` })).success) return no(429, 'Too many changes. Wait a minute, then try again.');
    if (!(Number(request.headers.get('Content-Length')) <= BIGGEST)) return no(413, 'That mirage is larger than 20 MB.');
    let about;
    try { about = JSON.parse(decodeURIComponent(request.headers.get('X-About'))); } catch { return no(400, 'That mirage has no title.'); }
    const deck = { title: line(about?.title, 80), about: line(about?.about, 240), slides: Math.min(999, Math.max(1, Number(about?.slides) | 0)), object: newId() };
    if (!deck.title) return no(400, 'Give the mirage a title.');
    const body = new Uint8Array(await request.arrayBuffer()), split = Number(request.headers.get('X-Split'));
    if (body.length > BIGGEST) return no(413, 'That mirage is larger than 20 MB.');
    if (!Number.isSafeInteger(split) || split < 2 || split > body.length - 2 || !zipped(body) || !zipped(body.subarray(split))) return no(400, 'That is not a packed mirage.');
    // decks that came with the same dune have its id. Without a word about a dune the deck stays in the one it is in
    if (about.dune) {
      const name = line(about.dune.name, 60);
      if (!name) return no(400, 'Give the dune a name.');
      const [same] = await sql`select d->>'id' as id from public.store, lateral (values (waiting->'dune'), (live->'dune')) as v(d) where owner = ${owner} and d->>'name' = ${name} limit 1`;
      deck.dune = { id: same?.id || newId(), name, about: line(about.dune.about, 240), at: Math.min(999, Math.max(0, Number(about.dune.at) | 0)) };
    } else if (about.dune === undefined) {
      const [was] = await sql`select coalesce(waiting->'dune', live->'dune') as dune from public.store where owner = ${owner} and path = ${path}`;
      if (was?.dune) deck.dune = was.dune;
    }
    const username = await sender(owner, path);
    if (typeof username !== 'string') return username;
    const [view, whole] = files(deck.object);
    try {
      await shared.put(view, body.slice(0, split), { customMetadata: { title: encodeURIComponent(deck.title), by: username } });
      await shared.put(whole, body.slice(split), {});
      drop(await queueUp(owner, path, deck));
    } catch (why) { drop(deck.object); throw why; }
    return json({});
  };
  const withdraw = async (owner, path) => {
    const [row] = await sql`delete from public.store where owner = ${owner} and path = ${path} returning live->>'object' as live, waiting->>'object' as waiting`;
    drop(row?.live);
    drop(row?.waiting);
    return json({});
  };
  // names the exact upload, so a newer one that arrived while the keeper was reading is not approved by accident
  const decide = async (request, owner) => {
    if (!keeper || owner !== keeper) return no(403, 'Only the keeper of the store can do that.');
    const { object, approve, why } = await request.json().catch(() => ({}));
    if (typeof object !== 'string') return no(400, 'Which mirage?');
    if (approve === true) {
      const [row] = await sql`with was as (select id, live->>'object' as object from public.store where waiting->>'object' = ${object} for update)
        update public.store s set live = s.waiting, waiting = null, declined = null, live_at = now() from was where s.id = was.id returning was.object as old`;
      if (!row) return no(409, 'This mirage changed or was withdrawn. Look again.');
      drop(row.old);
      return json({});
    }
    const reason = line(why, 300) || 'No reason was given.';
    const [row] = await sql`update public.store set declined = ${reason}, live = case when live->>'object' = ${object} then null else live end, waiting = case when waiting->>'object' = ${object} then null else waiting end
      where live->>'object' = ${object} or waiting->>'object' = ${object} returning id`;
    if (!row) return no(409, 'This mirage changed or was withdrawn. Look again.');
    drop(object);
    return json({});
  };
  // the keeper reads the code of a deck that is waiting; the page alone could look harmless
  const open = async (request, owner) => {
    if (!keeper || owner !== keeper) return no(403, 'Only the keeper of the store can do that.');
    const { object } = await request.json().catch(() => ({}));
    const [row] = await sql`select id from public.store where waiting->>'object' = ${String(object)}`, file = row && await shared.get(`${object}.source`);
    return file ? new Response(file.body, { headers: { 'Content-Type': 'application/octet-stream' } }) : no(409, 'This mirage changed or was withdrawn. Look again.');
  };
  const forget = async owner => {
    const rows = await sql`delete from public.store where owner = ${owner} returning live->>'object' as live, waiting->>'object' as waiting`;
    const gone = rows.flatMap(r => [r.live, r.waiting]).filter(Boolean).flatMap(files);
    if (gone.length) await shared.delete(gone);
  };
  return { list, source, report, settle, mine, submit, submitLook, withdraw, decide, open, forget };
}
