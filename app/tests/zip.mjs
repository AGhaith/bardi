// Office files for the tests.
import { deflateRawSync } from 'node:zlib';

export const zip = files => { // the smallest zip that Office files need
  const parts = [], list = []; let at = 0;
  for (const [name, text] of Object.entries(files)) {
    const n = Buffer.from(name), raw = Buffer.from(text), body = deflateRawSync(raw), head = Buffer.alloc(30), row = Buffer.alloc(46);
    head.writeUInt32LE(0x04034b50); head.writeUInt16LE(8, 8); head.writeUInt32LE(body.length, 18); head.writeUInt32LE(raw.length, 22); head.writeUInt16LE(n.length, 26);
    row.writeUInt32LE(0x02014b50); row.writeUInt16LE(8, 10); row.writeUInt32LE(body.length, 20); row.writeUInt32LE(raw.length, 24); row.writeUInt16LE(n.length, 28); row.writeUInt32LE(at, 42);
    parts.push(head, n, body); list.push(row, n); at += 30 + n.length + body.length;
  }
  const middle = Buffer.concat(list), end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50); end.writeUInt16LE(Object.keys(files).length, 10); end.writeUInt32LE(middle.length, 12); end.writeUInt32LE(at, 16);
  return new Uint8Array(Buffer.concat([...parts, middle, end]));
};
export const rels = o => `<Relationships>${Object.entries(o).map(([id, to]) => `<Relationship Id="${id}" Target="${to}"/>`).join('')}</Relationships>`;
