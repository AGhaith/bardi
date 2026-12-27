// Packs a deck with its pictures for the store, and works out how a downloaded one fits among the decks already here.
const PICTURE = /(?<![\w./-])img\/([^"'()\s\\?#<>&]+\.(?:png|jpe?g|gif|webp|svg))/gi;
const plain = name => { try { return decodeURIComponent(name); } catch { return name; } };

/** Every picture a deck names: [{ref: as written, path: on disk}]. */
export const pictures = html => [...new Set([...html.matchAll(PICTURE)].map(m => m[0]))].map(ref => ({ ref, path: 'decks/' + plain(ref) }));

/** A file name made from a title that no file has yet. */
export function freeName(title, taken, folder = 'decks/', end = '.html') {
  const slug = title.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'deck';
  for (let n = 1; ; n++) {
    const path = `${folder}${slug}${n > 1 ? `-${n}` : ''}${end}`;
    if (!taken.has(path)) return path;
  }
}

/** Without the speaker notes, like a shared deck. */
export function withoutNotes(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('aside.notes').forEach(n => n.remove());
  return { html: '<!doctype html>\n' + doc.documentElement.outerHTML + '\n', slides: doc.querySelectorAll('.stage > .slide').length };
}

export const toText = bytes => { let s = ''; for (let k = 0; k < bytes.length; k += 32768) s += String.fromCharCode(...bytes.subarray(k, k + 32768)); return btoa(s); };
export const toBytes = text => Uint8Array.from(atob(text), c => c.charCodeAt(0));

/** What to write for a downloaded deck. `has(path)` gives the bytes of a file here. Pictures already here are used again; other pictures of the same name keep theirs. */
export async function arrange({ html, images }, title, taken, has) {
  if (typeof html !== 'string' || !images || typeof images !== 'object') throw new Error('This deck is damaged.');
  const files = [], names = new Set(taken);
  for (const { ref, path } of pictures(html)) {
    if (typeof images[path] !== 'string' || !/^decks\/img\/[^/\\]+$/.test(path)) continue;
    const bytes = toBytes(images[path]);
    let to = path;
    if (taken.has(path)) {
      const here = await has(path);
      if (here.length === bytes.length && here.every((b, k) => b === bytes[k])) continue;
      const end = path.slice(path.lastIndexOf('.'));
      to = freeName(`${title} ${path.slice(10, -end.length)}`, names, 'decks/img/', end);
      html = html.split(ref).join(encodeURI(to.slice(6)));
    }
    names.add(to);
    files.push({ path: to, bytes });
  }
  const path = freeName(title, taken);
  return { path, files: [...files, { path, bytes: new TextEncoder().encode(html) }] };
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
