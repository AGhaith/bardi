// Makes files smaller before they are uploaded. The files on this computer are never changed.
const ZIPPED = /\.(html|js|svg)$/i, PICTURE = /\.(png|jpe?g|webp)$/i;
const SMALL = 300 * 1024, WIDEST = 2560; // pictures under 300 KB stay as they are; a slide is 1920 wide

const through = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());

/** A fingerprint of the original, so a shrunk copy in the backup is still recognised as the same picture. */
export function mark(bytes) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (const byte of bytes) { a = Math.imul(a ^ byte, 2654435761); b = Math.imul(b ^ byte, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return [b, a, bytes.length].map(n => (n >>> 0).toString(16).padStart(8, '0')).join('');
}

async function shrink(bytes) {
  const image = await createImageBitmap(new Blob([bytes])), scale = Math.min(1, WIDEST / Math.max(image.width, image.height));
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(image.width * scale), height: Math.round(image.height * scale) });
  const paint = canvas.getContext('2d', { willReadFrequently: true });
  paint.imageSmoothingQuality = 'high';
  paint.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  const to = type => new Promise(done => canvas.toBlob(done, type, .85));
  let blob = await to('image/webp');
  if (blob?.type !== 'image/webp') { // Safari's engine cannot write WebP, and JPEG would lose see-through parts
    const { data } = paint.getImageData(0, 0, canvas.width, canvas.height);
    let clear = false;
    for (let k = 3; k < data.length && !clear; k += 4) clear = data[k] < 255;
    blob = await to(clear ? 'image/png' : 'image/jpeg');
  }
  return blob && new Uint8Array(await blob.arrayBuffer());
}

export async function pack(path, bytes) {
  if (ZIPPED.test(path)) return through(bytes, new CompressionStream('gzip'));
  if (!PICTURE.test(path) || bytes.length < SMALL) return bytes;
  const small = await shrink(bytes).catch(() => null); // a picture that cannot be read is backed up as it is
  return small && small.length < bytes.length * .9 ? small : bytes;
}
export const unpack = (path, bytes) => ZIPPED.test(path) && bytes[0] === 0x1f && bytes[1] === 0x8b ? through(bytes, new DecompressionStream('gzip')) : bytes;
