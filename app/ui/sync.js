// Decides what a backup run does. No network or files here, so it can be tested on its own (sync.test.mjs).
// local: [{path, stamp}], remote: [{path, rev}], known: {path: {stamp, rev}} from the last run on this computer.
// one(path): the same for two paths that this computer takes for one file. What would be written over another file stays where it is ('twin').
export function plan(local, remote, known, one = path => path) {
  const here = new Map(local.map(f => [f.path, f])), there = new Map(remote.map(f => [f.path, f]));
  const steps = [], held = new Set(local.map(f => one(f.path)));
  for (const path of new Set([...here.keys(), ...there.keys()])) {
    const l = here.get(path), r = there.get(path), k = known[path];
    if (!r) steps.push({ do: 'add', path });
    else if (!l) {
      steps.push({ do: k ? 'only-in-backup' : held.has(one(path)) ? 'twin' : 'fetch', path, rev: r.rev }); // deleted here on purpose: keep it in the backup
      if (!k) held.add(one(path));
    }
    else {
      const mine = l.stamp !== k?.stamp, theirs = r.rev !== k?.rev;
      if (mine && theirs) steps.push({ do: 'both', path, rev: r.rev });
      else if (mine) steps.push({ do: 'send', path, rev: r.rev });
      else if (theirs) steps.push({ do: 'fetch', path, rev: r.rev });
    }
  }
  return steps;
}

// a name for the other computer's version that is not taken yet
export function copyName(path, taken) {
  const dot = path.lastIndexOf('.');
  for (let n = 1; ; n++) {
    const name = `${path.slice(0, dot)}-other-version${n > 1 ? `-${n}` : ''}${path.slice(dot)}`;
    if (!taken.has(name)) return name;
  }
}

export const entry = d => `  {\n    file: ${JSON.stringify(d.path)},\n    title: ${JSON.stringify(d.title)},\n${d.dune ? `    dune: ${JSON.stringify(d.dune)},\n` : ''}    session: '',\n    about: ${d.about ? JSON.stringify(d.about) : "''"},\n    slides: ${d.slides},\n    date: '${d.date}',\n  },\n`;

// the menu only shows decks named in list.js, so give every deck an entry
export function listMissing(list, decks) {
  const missing = decks.filter(d => !list.includes(d.path)), end = list.lastIndexOf('];');
  if (!missing.length || end < 0) return list;
  const before = list.slice(0, end).trimEnd();
  return `${before}${/[[,]$/.test(before) ? '' : ','}\n${missing.map(entry).join('')}${list.slice(end)}`;
}
