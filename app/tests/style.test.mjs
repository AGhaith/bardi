import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
// of two animations with one name the browser uses only the last, everywhere
const names = [...(await readFile(new URL('../ui/app.css', import.meta.url), 'utf8')).matchAll(/@keyframes ([\w-]+)/g)].map(m => m[1]);
assert.deepEqual(names.filter((name, i) => names.indexOf(name) !== i), []);
console.log('style ok');
