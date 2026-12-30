// Packs a deck with its pictures and videos for the store, and works out how a downloaded one fits among the decks already here.
const FILE = /(?<![\w./-])(?:\.\/)?img\/[^"'()\s\\?#<>&]+\.(?:png|jpe?g|gif|webp|avif|svg|mp4|m4v|mov|webm|mp3|m4a|wav|ogg)(?![\w-])/gi;
const plain = name => { try { return decodeURIComponent(name); } catch { return name; } };

const onDisk = ref => 'decks/' + plain(ref.replace(/^\.\//, ''));

/** Every picture, video and sound a deck names, as paths on disk. */
export const pictures = html => [...new Set((html.match(FILE) || []).map(onDisk))];
/** The deck with other addresses for them. `to(path)` gives the new one, or nothing to leave it as it is. */
export const readdress = (html, to) => html.replace(FILE, ref => to(onDisk(ref)) ?? ref);

/** A file name made from a title that no file has yet. */
export function freeName(title, taken, folder = 'decks/', end = '.html') {
  const slug = title.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'deck';
  for (let n = 1; ; n++) {
    const path = `${folder}${slug}${n > 1 ? `-${n}` : ''}${end}`;
    if (!taken.has(path)) return path;
  }
}

/** Without the speaker notes and the hidden slides, like a shared deck (portableHTML in engine/kit.js). */
export function forOthers(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('aside.notes').forEach(n => n.remove());
  if (doc.querySelector('.stage > .slide:not([data-skip])')) doc.querySelectorAll('.stage > .slide[data-skip]').forEach(n => n.remove());
  doc.querySelectorAll('.stage > .slide[aria-label]').forEach((s, k) => s.setAttribute('aria-label', s.getAttribute('aria-label').replace(/^Slide \d+/, `Slide ${k + 1}`)));
  return { html: '<!doctype html>\n' + doc.documentElement.outerHTML + '\n', slides: doc.querySelectorAll('.stage > .slide').length };
}

export const toText = bytes => { let s = ''; for (let k = 0; k < bytes.length; k += 32768) s += String.fromCharCode(...bytes.subarray(k, k + 32768)); return btoa(s); };
export const toBytes = text => Uint8Array.from(atob(text), c => c.charCodeAt(0));

/** What to write for a downloaded deck. `has(path)` gives the bytes of a file here. Pictures already here are used again; other pictures of the same name keep theirs. */
export async function arrange({ html, images }, title, taken, has) {
  if (typeof html !== 'string' || !images || typeof images !== 'object') throw new Error('This mirage is damaged.');
  const files = [], names = new Set(taken), moved = new Map();
  for (const path of pictures(html)) {
    if (typeof images[path] !== 'string' || !/^decks\/img\/[^/\\]+$/.test(path)) continue;
    const bytes = toBytes(images[path]);
    let to = path;
    if (taken.has(path)) {
      const here = await has(path);
      if (here.length === bytes.length && here.every((b, k) => b === bytes[k])) continue;
      const end = path.slice(path.lastIndexOf('.'));
      to = freeName(`${title} ${path.slice(10, -end.length)}`, names, 'decks/img/', end);
      moved.set(path, encodeURI(to.slice(6)));
    }
    names.add(to);
    files.push({ path: to, bytes });
  }
  const path = freeName(title, taken);
  return { path, files: [...files, { path, bytes: new TextEncoder().encode(readdress(html, p => moved.get(p))) }] };
}

/** Decks of the store as the page shows them: those of one dune are together, where the first of them was. One that is alone in its dune stays a deck. */
export function heaps(decks) {
  const of = new Map();
  for (const d of decks) if (d.dune) of.set(d.dune.id, [...(of.get(d.dune.id) || []), d]);
  return decks.flatMap(d => {
    const own = d.dune && of.get(d.dune.id);
    if (!own || own.length < 2) return [d];
    if (own[0] !== d) return [];
    const all = own.toSorted((a, b) => a.dune.at - b.dune.at);
    return [{ id: d.dune.id, title: d.dune.name, about: d.dune.about, author: d.author, decks: all, downloads: Math.max(...all.map(o => o.downloads || 0)), update: all.some(o => o.update) }];
  });
}

/** The parts of a deck that can do something, for the person who approves it. */
export function scripts(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html'), own = new Set(['theme.js', 'kit.js', 'deck.js', 'three.js', 'scene.js'].map(f => '../engine/' + f));
  // an SVG script has href instead of src, and runs its text even when it has a src
  const out = [...doc.querySelectorAll('script')].filter(s => !(s instanceof HTMLScriptElement && own.has(s.getAttribute('src')))).map(s => {
    const from = ['src', 'href', 'xlink:href'].map(a => s.getAttribute(a)).filter(Boolean);
    return [...from.map(f => `Loads ${f.slice(0, 2000)}`), s.textContent.trim()].filter(Boolean).join('\n');
  });
  for (const el of doc.querySelectorAll('*')) for (const a of el.attributes) if (/^on/i.test(a.name) || /javascript:/i.test(a.value.replace(/[\0-\x20]/g, ''))) out.push(`<${el.localName} ${a.name}="${a.value}">`);
  // the page reads noscript differently from this check, so show it as it is written
  out.push(...(html.match(/<noscript[\s\S]{0,2000}/gi) || []));
  for (const el of doc.querySelectorAll('iframe, frame, object, embed, base, meta[http-equiv], template')) out.push(el.outerHTML.slice(0, 2000));
  return out.filter(Boolean);
}
