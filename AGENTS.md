# Building decks with Bardi

You are in a repo of HTML slide decks. People know a deck as a **mirage** and a group of decks as a **dune**; use those words when you talk to them, and `deck` in files and code. Each deck is one file in `decks/`; what makes them run is in `engine/`. There is no framework, build step or dependency; do not add any. If you are changing Bardi itself rather than a deck, read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) first.

## Before you write

Read [bardi.md](bardi.md) first. It holds how you work and talk, the plan, the compositions, the motion and ready-made animations. This file holds the format.

1. Make sure you know the audience, the length, and the one thing people should remember. If the request does not say and you cannot reasonably infer it, ask once, briefly.
2. Look in [decks/blocks.html](decks/blocks.html) when you need one of its blocks. It is a parts list, not an example of a good deck. The other decks are long, so read only [the slides you need](bardi.md#read-little-know-a-lot). [decks/welcome.html](decks/welcome.html) shows how far animation can go. [decks/lock.html](decks/lock.html) is a whole short talk with one idea per slide and speaker notes. [decks/dot.html](decks/dot.html) shows flat 2D animation with HTML and CSS only: bounces, a line that draws itself, a crowd that forms a shape, moving type, layers that slide, a chain reaction. Copy their patterns.
3. After editing a deck, tell the user to reload any open browser tab of it: that tab refuses to save until then. The Bardi app shows every change by itself. Before you edit, read the file again: the user may have changed it in the editor.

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
<script src="../engine/theme.js"></script>
<link rel="stylesheet" href="../engine/fonts/fonts.css">
<link rel="stylesheet" href="../engine/theme.css">
<link rel="stylesheet" href="../engine/kit.css">
<script src="../engine/kit.js" defer></script>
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
<script src="../engine/deck.js"></script>
</body>
</html>
```

Keep this structure and these ids; the scripts depend on them. For a small label in the bottom-left corner, add `<div class="brand" aria-hidden="true">name</div>` before the counter.

## Edit a deck

- After any edit by hand, raise `<meta name="deck-version">` by 1. Otherwise the browser may restore an older copy.
- `dune: '<name>'` in an entry of `decks/list.js` puts the deck in that dune. Decks with the same name are together; keep it when you change an entry.
- `data-skip` on a slide's `<section>` leaves it out while presenting; it stays in the file. `data-uncounted` on `<html>` hides the slide counter. The editor sets both, so keep them when you change a slide.
- After adding, removing or reordering slides, update the `Slide N:` numbers in `aria-label`, the `#tot` number, and `slides` in `decks/list.js`.
- Slides changed in the editor look slightly different (`data-a=""`). That is normal; do not reformat them.

## The canvas

Every slide is exactly 1920 by 1080 pixels and is scaled to fit the screen. Size everything in `px`, never `vw`, `vh` or media queries. `.wrap` holds the content and is 1580px wide. Text is 28px by default. Someone at the back of a room has to read it: use 28px or more for anything that matters, and 22px only for captions, code and axis labels.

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
| Bar chart | `ul.bars` with `--max`; each `li` has `--v` (its value) and holds `<span>name</span><i></i><b>value</b>`, see [Charts](#charts) |
| Line chart | `figure.trend`, see [Charts](#charts) |
| Real 3D | `canvas` with `data-scene`, see [3D](#3d) |
| The same thing on two slides | `data-morph="name"` on both, see [Morph](#morph) |
| Diagram | `svg.graph`: `path` with `pathLength="1"`, `circle`, `text`, each with `--d` as its delay |
| Moving dot in a diagram | `<circle class="packet" r="7">` with an `animateMotion` inside |
| Small label | `.pill` |
| HTTP method | `.verb`, plus `.post`, `.put` or `.del` |

In code, escape `<`, `>` and `&`. Colour it with spans: `.k` keyword, `.s` string, `.c` comment, `.n` name, `.p` prompt. `pre.type` with one `<span style="--i:N">` per line types the lines out.

## Motion

Animation is the main reason people use Bardi. A deck of headings, lists and tables is a failed deck, however correct it is.

- **Follow the shot list from [bardi.md](bardi.md#1-plan-before-any-code).** Its compositions decide each slide.
- **Open with a scene, not a title beside a picture.** The first slide fills the whole 1920 by 1080 canvas with something from the subject, moving, with the title set into it.
- **Build two or three more big moments** for a deck of about ten slides: a process that plays out, a cutaway that comes apart, a camera that travels, a chart that grows. Draw them at 900px or larger, or edge to edge.
- **At most one slide in five may be only text, a list or a table.** For each of the others, ask what the audience should see happen, and draw that.
- **Give drawings depth:** several layers, light and shadow, small details and secondary movement. One flat shape in the middle of a slide looks unfinished.

`welcome.html` shows the level to aim for. Read how the slide closest to your idea is built, then make something new for your subject instead of copying its scenes. The techniques:

| Effect | How |
| --- | --- |
| Scene that fills the slide | An `svg` or `div` with `position: absolute; inset: 0`, placed before `.wrap` in the `section` |
| Depth | Three or more layers that move by different amounts |
| Camera move | One wide SVG group, animated with `transform` between stops |
| Line that draws itself | `pathLength="1"` with `stroke-dasharray` and `stroke-dashoffset` |
| Reveal | `clip-path` or a mask that grows from the point of interest |
| Many small parts | Repeat one element, with `--i` or `--d` for its delay |

Rules for every animation:

- Put `data-a` on a block to animate it in, and `style="--i:N"` to set its turn. Higher numbers arrive later.
- Animate one idea per slide, and make the motion explain something. Do not animate every word.
- Scope your own animations to `.is-active` so they run only on the visible slide. Stop looping ones in edit mode with a `.kit-edit` rule.
- End every animation on the finished picture: put the final look in the normal styles and the starting look in `from`. Thumbnails, edit mode and reduced motion all show that final state.
- Prefer animating `transform`, `opacity`, `clip-path` and `stroke-dashoffset`; they stay smooth.
- For reveals or effects, use CSS keyed to `.is-active`. Scripts must not leave attributes, classes or elements on a slide, because the editor saves them into the file.

## Charts

Slides 10 and 11 of `blocks.html` are examples. Both charts are plain HTML and draw themselves when the slide opens.

- **Say the finding in the heading**, and mark it in the chart with `.hit`. Everything else stays quiet.
- Use bars to compare things, sorted by size, seven at most. Use a line for change over time. For a single number, write it large instead.
- **Bars start at zero.** Set `--max` to the largest value. The widths follow from `--v`, so the drawing cannot disagree with the data.
- In `figure.trend`, positions run from 0 to 100, left to right and top to bottom. Work them out from the data for the `path`, for each labelled point (`<b style="--x:47;--y:11">`), for the grid lines (`<i style="--y:33">`) and for the dates (`<span style="--x:47">`). Label two or three points, not all of them. A label sits above its point; add `.below` for a low point.
- One scale per chart. Never put two different units on one chart.
- Give the `figure` a `role="img"` and an `aria-label` that says what it shows. Put the source in `<p class="source">`.
- **Never invent numbers.** If you have no data, ask for it. If the user wants placeholders, write "Example data" in the source line.

## Morph

When something stays on screen from one slide to the next, let it travel instead of fading out and in. Give it the same `data-morph` name on both slides:

```html
<i class="dot" data-morph="sales"></i>   <!-- slide 4: a small circle -->
<i class="bar" data-morph="sales"></i>   <!-- slide 5: a wide bar -->
```

Position, size, corners and colours change over in one move, forwards and backwards. Everything else on the new slide fades in. Slides 8 and 9 of `blocks.html` are an example.

- Use it when the audience should keep track of one thing: a part that becomes the topic, dots that become a chart, a title that moves to the corner.
- Names are unique within a slide. Put them on HTML elements or on a whole `svg`, not on parts inside an `svg`.
- Keep a shape and its text in separate elements. Text keeps its proportions, shapes stretch.
- Duplicating a slide in the editor keeps the names, so moving things on the copy is enough.
- With reduced motion the slides change as usual.

## 3D

Use real 3D when seeing the thing from more than one side explains it: an object that comes apart, a landscape, a molecule, a building, data with a third dimension. For cards that tilt or layers that slide, CSS `perspective` and `transform` are lighter. One or two 3D slides in a deck is plenty.

three.js is included; do not load it from the internet. Slide 7 of `blocks.html` is a complete example. Put the canvas in the slide, and the scripts after `deck.js`:

```html
<canvas data-scene="planet" width="1920" height="1080" aria-label="What the scene shows, in a sentence"></canvas>
```

```html
<script src="../engine/three.js"></script>
<script src="../engine/scene.js"></script>
<script>
  scene3d('planet', ({ THREE, scene, camera }) => {
    const planet = new THREE.Mesh(new THREE.SphereGeometry(2, 64, 48), new THREE.MeshStandardMaterial({ color: '#e0a03c', roughness: .6 }));
    scene.add(planet);
    return (t, light) => { planet.rotation.y = t * .2; }; // t: seconds since the slide opened, light: true in the light theme
  }, { still: 6 });
</script>
```

`scene.js` runs the clock, renders only the slide on screen, shares one graphics context, lowers the resolution on slow computers, and adds soft studio light. The background is transparent, so the slide's colours show through. `THREE` also has `RoundedBoxGeometry` and `mergeGeometries`.

**Rules that keep it correct**

- Work out every position from `t` alone. Do not add to the last frame's value, and do not start your own `requestAnimationFrame`, timer or renderer. Replay, thumbnails and Export depend on it.
- Set `still` to a second when everything has arrived. Thumbnails, edit mode and reduced motion show that moment.
- Keep words in HTML, over the canvas, never inside the scene. Give `.wrap` `position: relative` so it sits in front of a full-slide canvas.
- Check the scene in light and dark. Something nearly black or nearly white disappears in one of them.

**Limits that keep it smooth**

| | Aim for | How |
| --- | --- | --- |
| Draw calls | under 100 | `InstancedMesh` for anything repeated more than about 20 times, `mergeGeometries` for parts that never move apart |
| Triangles | under 200,000 | 32 to 64 segments on a sphere that fills the slide, 12 to 16 on a small one |
| Lights | the built-in light plus one or two | each extra light costs every pixel |
| Shadows | none, or one light at 1024px | a soft dark ellipse under the object is often enough |
| Textures | 1024px, or up to 2500px for the one object that fills the slide | draw them on a canvas, or use a [picture](#realistic-scenes) |

- Create geometries, materials and vectors once, in the setup. Creating them inside the returned function makes the animation stutter.
- Move, turn and scale objects instead of rebuilding geometry. To move thousands of points, use a small vertex shader with a time value.
- Avoid `transmission` (glass) and post-processing effects. Use `transparent` with low `roughness` for glass.
- Add bevels, varied roughness and a slow camera move. Plain cubes under flat light look unfinished.

### Realistic scenes

Slides 1 and 4 of `welcome.html` show how far this goes: a desert, and an eclipse with the real Earth and Moon.

- **Pictures as textures.** Put `<img id="moon-map" src="img/moon.webp" alt="" hidden>` in the slide and call `picture('moon-map')`, which `scene3d` passes in next to `THREE`. The picture then loads and exports with the slide. Use WebP, crop it to the side the camera sees, and keep a slide under 1.5 MB. Pack several grey maps into one file, one above the other.
- **Use real data where it exists.** NASA's maps of the Earth and Moon are free to use. Only use pictures you have the right to share, and credit them in the README.
- **Light decides whether it looks real.** One strong, low Sun, dark shadows and a little coloured light from the sky beat many lamps. In a shader, calculate in linear colour and apply a film curve at the end.
- **Work out once what never changes.** The desert renders its slopes and shadows into a texture during setup, so each frame only reads it.
- **Fade fine detail with distance.** Use `fwidth()` to blend out ripples and grain before they are smaller than a pixel, or they flicker.

## Colour and type

- Use the variables at the top of `engine/theme.css`, never fixed colours. That is what makes a deck work in both light and dark.
- `--accent` is for text and lines. `--accent-fill` is for filled areas, with `--on-accent` text on it.
- `.hl` marks the key words in a heading. Use it at most once per slide, and not on every slide.
- **Pick a look that fits the subject.** `<html lang="en" data-look="blueprint">` changes colours and headings together. `broadsheet` is a newspaper with serif headings, `blueprint` is technical, `glacier` is cold and clean, `fig` is warm and loud. Without the attribute a deck uses Papyrus, the sand look. All of them have a light and a dark version.
- To give one deck its own colours, override the variables in that deck's `<style>`, for both the default (dark) and `[data-theme="light"]`, and leave out `data-look`.
- A `data-look` that is already on `<html>` was picked by the person. A long one that starts with `mine-` is a look they made themselves. Keep it as it is, use its variables and set no colours over them.
- People can pick another look at any time, so mix the extra colours of a drawing from the variables: `--floor: color-mix(in oklab, var(--bg), var(--fg) 12%)`. A fixed colour stays behind when the look changes. Keep fixed colours for things that have one, such as a tomato.
- Give everything inside `<defs>` or `<symbol>` its own class and style it by that class alone. A rule with a parent in it, such as `.hall .name`, does not reach the copies that `<use>` makes in every browser, and their text turns black.
- Text contrast must meet WCAG AA in both themes.
- Do not use sparkle or "AI magic" icons, and do not use emoji as icons.
- Do not load fonts, scripts or images from the internet; decks must work offline. Put images in `decks/img/`.

## Writing slides

- One idea per slide. The heading says the point, not the topic: "Cold water ruins espresso", not "Water temperature".
- Slides support a speaker. Cut any sentence the speaker will say aloud. Slides that are read without a speaker follow [other rules](bardi.md#slides-that-must-explain-themselves).
- Vary the layout. Three slides in a row with the same block feels like a form.
- Fill the canvas: the main thing takes 60% of it, and something belongs below 900px on every slide.
- Do not invent facts, figures or quotes. Ask, or mark them clearly as placeholders. When you finish, list every number and claim that came from your own knowledge, with its slide, so the user can check it.

### Other languages

- Set `lang` on `<html>` to the language of the slides. For Arabic, Hebrew, Persian or Urdu add `dir="rtl"`: text, lists, tables, bars and the progress bar then run from right to left, and code stays as it is.
- In a deck's own CSS use `inset-inline-start`, `margin-inline-end` and `text-align: start` instead of left and right, so that drawings stay clear of the words. `dir="rtl"` does not turn an `svg` around.
- The bundled fonts have Latin letters only. Other scripts use the computer's own font, so leave some room around the text.

## Speaker notes

Give each slide notes for the person presenting it, as the last thing inside its `section`:

```html
<aside class="notes" hidden>Ask who has tried this. Then tell the story of the first run, which failed.</aside>
```

- Write what to say, not what the slide already shows: the example, the story, the link to the next slide.
- Two to four short sentences, plain text, one `aside` per slide.
- They show in the presenter view (`S`) and are left out of Export. Do not put anything private in them: the deck file still holds them.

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
