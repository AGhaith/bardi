// Writes latest.json, the file every installed Bardi reads to find a newer version.
// node app/latest.mjs v0.2.0 <built files> > latest.json
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';

if (!JSON.parse(readFileSync(new URL('tauri.conf.json', import.meta.url), 'utf8')).plugins.updater.pubkey) throw new Error('tauri.conf.json has no public key, so installed apps would refuse every update');
const [tag, ...files] = process.argv.slice(2);
const platform = end => {
  const file = files.find(f => f.endsWith(end));
  if (!file || !files.includes(file + '.sig')) throw new Error(`No signed file ends in ${end}`);
  return { url: `https://github.com/AGhaith/bardi/releases/download/${tag}/${basename(file)}`, signature: readFileSync(file + '.sig', 'utf8') };
};
console.log(JSON.stringify({
  version: tag.slice(1),
  notes: readFileSync(new URL('NOTES.md', import.meta.url), 'utf8'),
  pub_date: new Date().toISOString(),
  platforms: { 'darwin-aarch64': platform('.app.tar.gz'), 'windows-x86_64': platform('-setup.exe') },
}, null, 2));
