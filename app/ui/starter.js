// The deck behind "New deck": five slides that already look and move well, with words to replace.
export const safe = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const STARTER_SLIDES = 5;
export const RTL = /^\P{L}*[\u0590-\u08ff\ufb1d-\ufefc]/u; // the first letter decides, as it does in a browser
// shortcut: every title in Arabic letters counts as Arabic, so Persian and Urdu decks need their own `lang`
export const language = title => RTL.test(title) ? `lang="${/^\P{L}*[\u0590-\u05ff]/u.test(title) ? 'he' : 'ar'}" dir="rtl"` : 'lang="en"';
export const LAND = `<path class="far" d="M0 260C300 120 560 90 860 210S1500 330 2040 130V620H0Z"/>
    <path class="mid" d="M0 420C360 420 620 220 1010 300S1640 470 2040 330V620H0Z"/>
    <path class="near" d="M0 520C420 380 760 560 1180 480S1760 440 2040 540V620H0Z"/>`;
export const size = title => title.length > 60 ? 84 : title.length > 32 ? 112 : 160;
/** `alone` leaves only the opening, with just the title: the chat writes the rest. */
export const starter = (title, look = '', alone = false) => {
  const all = deck(title, look);
  return alone ? all.replace(/(<\/section>\n)[^]*<\/section>\n/, '$1').replace(/\n    <p class="lead".*/, '').replace('<span id="tot">05', '<span id="tot">01') : all;
};
/** A whole deck file around its slides. `attributes` are those of <html>. */
export const page = (title, attributes, style, slides, count) => `<!doctype html>
<html ${attributes}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="deck-version" content="1">
<title>${safe(title)}</title>
<script src="../engine/theme.js"></script>
<link rel="stylesheet" href="../engine/fonts/fonts.css">
<link rel="stylesheet" href="../engine/theme.css">
<link rel="stylesheet" href="../engine/kit.css">
<script src="../engine/kit.js" defer></script>
<style>
${style}
</style>
</head>
<body>
<div class="aurora" id="aurora" aria-hidden="true"><i></i><i></i><i></i></div>
<div class="stage">

${slides}

  <div class="counter" aria-live="polite"><b id="cur">01</b> / <span id="tot">${String(count).padStart(2, '0')}</span></div>
  <div class="progress" id="bar"></div>
</div>
<script src="../engine/deck.js"></script>
</body>
</html>
`;
const deck = (title, look) => page(title, `${language(title)}${look && ` data-look="${look}"`}`, `  /* one sun travels through the whole deck: it has the same data-morph name on every slide */
  .sun { position: absolute; border-radius: 50%; background: var(--accent-fill); }
  .land { position: absolute; left: -60px; bottom: 0; width: 2040px; height: 480px; }
  .land path { transform-box: fill-box; }
  .land .far { fill: color-mix(in oklab, var(--accent-fill) 22%, var(--bg)); }
  .land .mid { fill: color-mix(in oklab, var(--accent-fill) 38%, var(--bg)); }
  .land .near { fill: color-mix(in oklab, var(--accent-fill) 58%, var(--bg)); }
  .is-active .land path { animation: settle 1.6s cubic-bezier(.2, .8, .2, 1) backwards; }
  .is-active .land .mid { animation-delay: .12s; }
  .is-active .land .near { animation-delay: .24s; }
  @keyframes settle { from { transform: translateY(160px); opacity: 0; } }
  .open .wrap { position: absolute; inset-inline-start: 170px; top: 130px; width: 1400px; }
  .open h1 { font-size: ${size(title)}px; overflow-wrap: break-word; }
  .open h2 { font-size: 160px; }
  .open .lead { margin-top: 36px; }
  .say h2 { font-size: 132px; max-width: 1240px; }${RTL.test(title) ? '\n  .wrap :is(h2, h3, p) { unicode-bidi: plaintext; text-align: right; } /* the English words to replace keep their full stops in place */' : ''}`, `<section class="slide open" aria-label="Slide 1: Opening">
  <i class="sun" data-morph="sun" style="inset-inline-end: 210px; bottom: 230px; width: 380px; height: 380px" aria-hidden="true"></i>
  <svg class="land" viewBox="0 0 2040 620" preserveAspectRatio="none" aria-hidden="true">
    ${LAND}
  </svg>
  <div class="wrap">
    <h1 data-a>${safe(title)}</h1>
    <p class="lead" data-a style="--i:2">Say in one sentence what this is about.</p>
  </div>
</section>

<section class="slide say" aria-label="Slide 2: The main point">
  <i class="sun" data-morph="sun" style="inset-inline-end: -180px; top: -180px; width: 660px; height: 660px" aria-hidden="true"></i>
  <div class="wrap">
    <h2 data-a>The one thing people should remember.</h2>
    <p class="lead" data-a style="--i:2">Why it matters to them, in a line or two.</p>
  </div>
</section>

<section class="slide" aria-label="Slide 3: Three points">
  <i class="sun" data-morph="sun" style="inset-inline-end: 170px; top: 120px; width: 110px; height: 110px" aria-hidden="true"></i>
  <div class="wrap">
    <h2 data-a>Three things to know</h2>
    <div class="steps" data-a style="--i:2">
      <div><h3>First point</h3><p>One short sentence that explains it.</p></div>
      <div><h3>Second point</h3><p>One short sentence that explains it.</p></div>
      <div><h3>Third point</h3><p>One short sentence that explains it.</p></div>
    </div>
  </div>
</section>

<section class="slide" aria-label="Slide 4: The numbers">
  <i class="sun" data-morph="sun" style="inset-inline-end: 170px; top: 120px; width: 110px; height: 110px" aria-hidden="true"></i>
  <div class="wrap">
    <h2 data-a>One of these is <span class="hl">far ahead</span></h2>
    <ul class="bars" style="--max:64">
      <li class="hit" style="--v:64"><span>This one</span><i></i><b>64</b></li>
      <li style="--v:38"><span>Second</span><i></i><b>38</b></li>
      <li style="--v:27"><span>Third</span><i></i><b>27</b></li>
      <li style="--v:12"><span>Fourth</span><i></i><b>12</b></li>
    </ul>
    <p class="source">Example data. Double-click a number to put in yours.</p>
  </div>
</section>

<section class="slide open" aria-label="Slide 5: Closing">
  <i class="sun" data-morph="sun" style="inset-inline-end: 330px; bottom: 90px; width: 560px; height: 560px" aria-hidden="true"></i>
  <svg class="land" viewBox="0 0 2040 620" preserveAspectRatio="none" aria-hidden="true">
    <path class="mid" d="M0 420C360 420 620 220 1010 300S1640 470 2040 330V620H0Z"/>
    <path class="near" d="M0 520C420 380 760 560 1180 480S1760 440 2040 540V620H0Z"/>
  </svg>
  <div class="wrap">
    <h2 data-a>Thank you.</h2>
    <p class="lead" data-a style="--i:2">What should people do next?</p>
  </div>
</section>`, STARTER_SLIDES);
