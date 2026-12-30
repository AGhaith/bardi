// Looks for a newer Bardi, shows what changed and how far the download is, and restarts into it.
const size = bytes => `${(bytes / 1e6).toFixed(1)} MB`;

export function startUpdate({ make, root, tab, write, invoke, Channel, isBusy, play }) {
  let state = 'idle', found = null, failed = '', version = '';
  const h = text => make('h2', { textContent: text }), p = (text, className = '') => make('p', { textContent: text, className });
  const button = (textContent, onclick, className) => make('button', { textContent, onclick, className });
  const problem = () => { const line = p(failed, 'error'); line.setAttribute('role', 'alert'); return line; };
  const go = next => { state = next; draw(); };
  const why = error => { failed = String(error?.message || error); };

  const look = async quiet => {
    if (state !== 'idle' && state !== 'found') return;
    failed = '';
    if (!quiet) go('looking');
    try { found = await invoke('find_update'); }
    catch (error) { if (!quiet) why(error); } // nobody asked, so nobody is told
    tab.hidden = !found;
    go(found ? 'found' : 'idle');
  };
  const bar = make('progress', { max: 1 }), amount = p('');
  bar.setAttribute('aria-label', 'Download');
  const download = async () => {
    failed = '';
    bar.removeAttribute('value');
    amount.textContent = 'Starting the download';
    go('loading');
    const progress = new Channel();
    progress.onmessage = ([done, total]) => {
      if (total) bar.value = done / total;
      amount.textContent = total ? `${Math.floor(done / total * 100)}% of ${size(total)}` : size(done);
    };
    try { await invoke('download_update', { progress }); play('done'); go('ready'); }
    catch (error) { why(error); play('fail'); go('found'); }
  };
  const restart = async () => {
    failed = '';
    if (isBusy()) { failed = 'The chat is still working. Restart when it has finished.'; return draw(); }
    go('restarting');
    await new Promise(r => setTimeout(r, 1200)); // a deck saves itself 0.8 s after the last change
    try { await invoke('install_update'); } catch (error) { why(error); go('ready'); }
  };

  function draw() {
    const notes = () => { const box = make('div', { className: 'body' }); write(box, found.notes || ''); return box; };
    root.replaceChildren(...({
      idle: () => [h(failed ? 'Could not check' : 'Bardi is up to date'), p(`You have version ${version}.`), problem(), button('Check again', () => look(), 'again')],
      looking: () => [h('Updates'), p('Looking for a new version', 'wait')],
      found: () => [h(`Bardi ${found.version}`), p(`You have version ${version}. Your mirages stay as they are.`), button(failed ? 'Try again' : 'Download update', download, 'main'), problem(), notes()],
      loading: () => [h(`Bardi ${found.version}`), p('You can keep working while it downloads.'), bar, amount],
      ready: () => [h(`Bardi ${found.version} is ready`), p('Restarting takes a few seconds. Your mirages are saved.'), button('Restart Bardi', restart, 'main'), problem()],
      restarting: () => [h(`Bardi ${found.version}`), p('Restarting', 'wait')],
    })[state]());
  }
  invoke('plugin:app|version').then(v => { version = v; draw(); });
  look(true);
  setInterval(() => { if (state === 'idle') look(true); }, 6 * 3600e3);
  return { look: () => { if (!found) look(); } };
}
