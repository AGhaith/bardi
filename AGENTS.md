# Building decks with Bardi

You are in a repo of HTML slide decks. Each deck is one file in `decks/`. There is no framework, build step or dependency; do not add any. If you are changing Bardi itself rather than a deck, read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) first.

## Before you write

1. Make sure you know the audience, the length, and the one thing people should remember. If the request does not say and you cannot reasonably infer it, ask once, briefly.
2. Read [decks/blocks.html](decks/blocks.html) for the layout blocks, and [decks/welcome.html](decks/welcome.html) for how far animation can go. Copy their patterns.
3. After editing a deck, tell the user to reload any open tab of it. That tab refuses to save until it is reloaded. Before you edit, read the file again: the user may have changed it in the editor.

## Create a deck

1. Create `decks/<name>.html` from the skeleton below. Use a lowercase name with hyphens.
2. Add an entry to `decks/list.js`: `file`, `title`, `session` (a short label, may be empty), `about`, `slides`, `date`.
3. Write the slides, then [check your work](#check-your-work).

```html
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="deck-version" content="1">
<title>Deck title</title>
<script src="theme.js"></script>
<link rel="stylesheet" href="fonts/fonts.css">
<link rel="stylesheet" href="theme.css">
<link rel="stylesheet" href="kit.css">
<script src="kit.js" defer></script>
<style>
  /* styles only this deck needs */
</style>
</head>
<body>
<div class="aurora" id="aurora" aria-hidden="true"><i></i><i></i><i></i></div>
<div class="stage">

<section class="slide" aria-label="Slide 1: Title">
  <div class="wrap">
    <h1 data-a>Deck <span class="hl">title</span></h1>
    <p class="lead" data-a style="--i:2">One sentence on what this is about.</p>
  </div>
</section>

  <div class="counter" aria-live="polite"><b id="cur">01</b> / <span id="tot">01</span></div>
  <div class="progress" id="bar"></div>
</div>
<script src="deck.js"></script>
</body>
</html>
```

Keep this structure and these ids; the scripts depend on them. For a small label in the bottom-left corner, add `<div class="brand" aria-hidden="true">name</div>` before the counter.

## Edit a deck

- After any edit by hand, raise `<meta name="deck-version">` by 1. Otherwise the browser may restore an older copy.
- After adding, removing or reordering slides, update the `Slide N:` numbers in `aria-label`, the `#tot` number, and `slides` in `decks/list.js`.
- Files saved by the editor look slightly different (`data-a=""`, no blank lines). That is normal; do not reformat them.

## The canvas

Every slide is exactly 1920 by 1080 pixels and is scaled to fit the screen. Size everything in `px`, never `vw`, `vh` or media queries. `.wrap` holds the content and is 1580px wide. Text is 28px by default; keep anything people must read at 22px or more.

## Blocks

| Need | Markup |
| --- | --- |
| Two columns | `.cols` with two children |
| Three short points | `.steps` or `.terms` with child `div`s: `<b>` or `<h3>`, then `<p>` |
| Stacked points | `.why` or `.rules` with child `div`s: `<h3>`, then `<p>` |
| Side by side comparison | `.vs`: a `div`, `<div class="vs-mid"></div>`, a `div` |
| Definition | `.defn` with `.big` and `<p>` |
| Summary list | `ul.recap` with `li`: `<b>`, then `<p>` |
| Code or terminal | `.term` with `.term-bar` (`<i></i><i></i><i></i><span>name</span>`), then `<pre>` |
| Table | `.table-wrap` around a `table`; give each body `tr` a `style="--i:N"` |
| Highlighted table row | `tr.hit` lights up while the other rows dim |
| Diagram | `svg.graph`: `path` with `pathLength="1"`, `circle`, `text`, each with `--d` as its delay |
| Moving dot in a diagram | `<circle class="packet" r="7">` with an `animateMotion` inside |
| Small label | `.pill` |
| HTTP method | `.verb`, plus `.post`, `.put` or `.del` |

In code, escape `<`, `>` and `&`. Colour it with spans: `.k` keyword, `.s` string, `.c` comment, `.n` name, `.p` prompt. `pre.type` with one `<span style="--i:N">` per line types the lines out.

## Motion

Animation is the main reason people use Bardi, so give every deck at least one moment built for its subject: a diagram that draws itself, a chart that counts up, a process that plays out. `welcome.html` has nine to learn from.

- Put `data-a` on a block to animate it in, and `style="--i:N"` to set its turn. Higher numbers arrive later.
- Animate one idea per slide, and make the motion explain something. Do not animate every word.
- Scope your own animations to `.is-active` so they run only on the visible slide. Stop looping ones in edit mode with a `.kit-edit` rule.
- End every animation on the finished picture: put the final look in the normal styles and the starting look in `from`. Thumbnails, edit mode and reduced motion all show that final state.
- Do not use `.slide` in a deck's own selectors for anything thumbnails need. Thumbnails are copies without that class. Add a class of your own to the `section` instead, such as `class="slide tall"`, and use `.tall`.
- Prefer animating `transform`, `opacity`, `clip-path` and `stroke-dashoffset`; they stay smooth.
- For reveals or effects, use CSS keyed to `.is-active`. Scripts must not leave attributes, classes or elements on a slide, because the editor saves them into the file.

## Colour and type

- Use the variables at the top of `decks/theme.css`, never fixed colours. That is what makes a deck work in both light and dark.
- `--accent` is for text and lines. `--accent-fill` is for filled areas, with `--on-accent` text on it.
- `.hl` marks the key words in a heading. Use it at most once per slide.
- To give one deck its own colours, override the variables in that deck's `<style>`, for both the default (dark) and `[data-theme="light"]`.
- Text contrast must meet WCAG AA in both themes.
- Do not use sparkle or "AI magic" icons, and do not use emoji as icons.
- Do not load fonts, scripts or images from the internet; decks must work offline. Put images in `decks/img/`.

## Writing slides

- One idea per slide. The heading says the point, not the topic: "Cold water ruins espresso", not "Water temperature".
- Slides support a speaker. Cut any sentence the speaker will say aloud.
- Vary the layout. Three slides in a row with the same block feels like a form.
- Do not invent facts, figures or quotes. Ask, or mark them clearly as placeholders.

## Check your work

Run `python3 serve.py`, open the deck, and run this in the browser console. Every slide must report `ok,0`:

```js
const slides = [...document.querySelectorAll('.stage > .slide')], out = [];
for (let k = 0; k < slides.length; k++) {
  show(k); await new Promise(r => setTimeout(r, 1500));
  const cut = [...slides[k].querySelectorAll('pre')].filter(p => p.scrollWidth > p.clientWidth + 1).length;
  out.push(`${k + 1}: ${slides[k].scrollHeight > slides[k].clientHeight ? 'OVERFLOW' : 'ok'},${cut}`);
}
out.join(' | ');
```

Then look at a screenshot of every slide you changed, in light and in dark (press `D`). Check for overlaps, awkward line breaks and empty-looking slides. If you have no browser access, say so and ask the user to look. Do not report a check you did not run.

Commit only when the user asks.
