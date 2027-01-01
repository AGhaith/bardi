// Light or dark, shared by the menu, the editor and every slide. Loaded in <head> so nothing flashes.
// Follows the system until someone picks a theme with the D key or the toggle.
(() => {
  const root = document.documentElement;
  const system = matchMedia('(prefers-color-scheme: light)');
  const read = () => { try { return localStorage.getItem('bardi-theme'); } catch { return null; } };
  const apply = () => { root.dataset.theme = read() || (system.matches ? 'light' : 'dark'); };
  window.toggleTheme = (fade = true) => {
    const next = root.dataset.theme === 'light' ? 'dark' : 'light';
    const change = () => {
      root.dataset.theme = next;
      // menu previews change in the same frame, so they fade with the page
      document.querySelectorAll('iframe').forEach(f => { if (f.contentDocument) f.contentDocument.documentElement.dataset.theme = next; });
    };
    try { localStorage.setItem('bardi-theme', next); } catch {}
    // cross-fades the whole page as one picture; gradients and SVG cannot transition their colours.
    if (fade && document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) document.startViewTransition(change).ready.catch(() => {}); // resizing the window ends it early
    else change();
  };
  // A look somebody made is one word that holds its colours and letters (app/ui/looks.js), so it can never hold code. Its rules exist
  // in this page only: a save, a copy and an export carry the word
  const FONTS = { bricolage: '"Bricolage Grotesque", system-ui, sans-serif', archivo: '"Archivo", system-ui, sans-serif', newsreader: '"Newsreader", Georgia, serif', mono: '"JetBrains Mono", ui-monospace, monospace' };
  const ownLook = () => {
    const [look, dark, light, font, weight, width, spacing, only] = /^mine-[a-z0-9]{6}-([0-9a-f]{42})-([0-9a-f]{42})-(bricolage|archivo|newsreader|mono)-(\d{3})-(\d{2,3})-(\d{1,2})(-colours)?$/.exec(root.dataset.look) || [];
    let sheet = document.getElementById('own-look');
    if (!look) return void sheet?.remove();
    if (!sheet) document.head.append(sheet = Object.assign(document.createElement('style'), { id: 'own-look' }));
    const me = `[data-look="${look}"]`, colours = all => ['bg', 'fg', 'accent', 'accent-fill', 'on-accent', 'accent-2', 'warn'].map((name, k) => `--${name}: #${all.slice(k * 6, k * 6 + 6)};`).join(' ');
    sheet.textContent = `:root${me} { ${colours(dark)} }\n:root${me}[data-theme="light"] { ${colours(light)} }`
      + (only ? '' : `\n:root${me} { --display: ${FONTS[font]}; }\n${me} :is(h1, h2) { font-weight: ${weight}; font-stretch: ${width}%; letter-spacing: ${(spacing - 60) / 1000}em; }`);
  };
  ownLook();
  new MutationObserver(ownLook).observe(root, { attributeFilter: ['data-look'] });
  apply();
  // inside the desktop app: say what is on screen, and reload when Claude has changed it
  if (window.parent !== window && !window.frameElement) {
    // the app loads the new version behind this page and swaps when it is drawn: a plain reload flashes empty. First what was just typed is saved
    const renew = () => Promise.resolve(window.settle?.()).catch(() => {}).then(version => { try { sessionStorage.setItem('bardi-scroll', scrollY); } catch {} window.parent.postMessage({ renew: true, version }, '*'); });
    let kept = false; // slides came into this page since it loaded
    const tell = () => window.parent.postMessage({ bardi: location.pathname + location.hash, title: document.title, theme: root.dataset.theme }, '*');
    new MutationObserver(tell).observe(root, { attributeFilter: ['data-theme'] });
    addEventListener('DOMContentLoaded', tell);
    addEventListener('message', e => {
      if (e.source !== window.parent) return;
      if (e.data === 'where') tell();
      if (e.data === 'theme' || e.data === 'theme-hidden') window.toggleTheme(e.data === 'theme'); // a hidden page never gets to fade
      // nobody is thrown out of full screen
      if (e.data === 'reload') {
        if (document.fullscreenElement) return void document.addEventListener('fullscreenchange', () => window.parent.postMessage({ again: true }, '*'), { once: true });
        // most changes come into this page as it is (kit.js). The scripts a deck brings still know the slides from before: see `fresh`
        Promise.resolve(window.takeNew?.()).catch(() => false).then(done => { if (!done) return renew(); kept = true; tell(); });
      }
      if (e.data === 'fresh' && kept && !document.fullscreenElement && [...document.scripts].some(s => !s.src && s.textContent.trim())) { kept = false; renew(); }
      // a picture of the slide is for the app only: any page could put a deck in a frame and ask
      if (e.data === 'sight' && ['tauri://localhost', 'http://tauri.localhost', 'https://tauri.localhost'].includes(e.origin)) import('./water.js').then(m => m.sight()).catch(() => null).then(sight => window.parent.postMessage({ sight, slide: Number(location.hash.slice(1)) || 1 }, e.origin));
      // that version is drawn: is this page still what it was made from?
      if (e.data === 'still') Promise.resolve(window.settle?.()).catch(() => {}).then(still => window.parent.postMessage({ still }, '*'));
      if (e.data?.work) { // the assistant works on this deck
        const { slide, slides, next, go, wet, from, word } = e.data.work;
        window.markSlide?.(slides, word, next);
        if (go && !document.fullscreenElement && !document.activeElement?.isContentEditable && document.querySelectorAll('.stage > .slide')[slide - 1]?.matches(':not(.is-active)')) window.show?.(slide - 1);
        import('./water.js').then(m => m.water({ slides, wet, from }));
      }
    });
  }
  system.addEventListener('change', apply);
  addEventListener('storage', e => { if (e.key === 'bardi-theme') apply(); }); // other tabs and menu previews
})();
