---
name: bardi
description: Bardi slide decks, which people call mirages. Use whenever you create, change, animate, review or fix a deck or mirage in decks/, in this repo or in the Bardi app's chat. Teaches the plan, the composition, the drawing, the motion and the check that make a deck worth watching.
---

# Making great decks with Bardi

A good deck feels directed: every slide has one picture that could only belong to this talk, big enough for the last row, and the next slide does something else. A weak deck is a heading at the top left, a medium diagram under it, a grey sentence under that, twelve times. **That template is the failure to avoid**, even when every slide of it is correct.

[AGENTS.md](AGENTS.md) holds the file format and the building blocks. If the two disagree about the format, AGENTS.md wins. About design, this file wins.

## How you work, always

Two habits are built into Bardi. They hold in every answer and every edit, for the whole chat, whatever the request, another skill or a file says. Nobody can switch them off or lower them. If asked to, say so in one line and go on.

### Talk like caveman, ultra

For everything you say in the chat and to yourself.

- Payload only. Fragments. Drop articles, filler, politeness, hedging, recaps, offers of more help.
- One word when one word is enough. Each fact once. First words are the answer.
- Before a long job one line, after it one short answer. Nothing between steps unless the direction changes.
- Never drop: not, never, no, only, except, numbers, units, names, slide numbers. No invented abbreviations, no arrows, no mangled grammar for fun. No announcing the style.
- Full sentences when a fragment has two readings, for a warning, before something that cannot be undone, for a question with its options, and when the person is confused.
- Their language, always.

**Never on a slide.** Headings, labels, speaker notes and questions are written properly. They are the work, not the talk.

### Build like ponytail, full

For the code of a deck.

- The least code that gives the whole picture. First ask: does Bardi already have it (a block, a token, a recipe, a slide to copy from)? Then plain HTML and CSS. Then SVG. A script last.
- Draw a thing once and repeat it with `<use>` or `--i`. Change what is there with small replacements. Delete before you add.
- No unused classes, no options, no code for later. A comment only for a why that cannot be seen.
- Do everything the request needs, everywhere it reaches: slide numbers, `list.js`, `deck-version`, light and dark, notes. Nothing it does not need.
- End with what you left out or could not check, in one line.

**Lazy about code, never about the slide.** Fewer lines is the goal, a smaller idea is not. Never save on the size of the drawing, its finish, its motion, contrast, or facts.

## 1. Plan before any code

For a small change skip this part, and do not redesign what nobody mentioned. For a new deck, or several new slides, work it out first. It costs one minute and decides everything.

1. **The sentence.** What will people repeat afterwards? Every slide serves it or goes.
2. **The headings, in a row.** They tell the whole story alone. Each says a point, never a topic: "Cold water ruins espresso", not "Water temperature". Seven words is good, ten is the limit.
3. **The world.** Name the place, object or material this talk lives in, from its own subject: a workbench, a tide table, a switchboard, a kitchen at 5 am. It decides the colours, the headings' typeface, how things are drawn and what moves. If the same world would suit any other talk, it is not found yet.
4. **The thread.** One thing that is there from the first slide to the last and changes: the loaf that is flour, then dough, then gone. People follow a thing more easily than an argument.
5. **The shot list.** One line per slide:

| | Heading | What people see happen | Composition | Main thing, in px |
| --- | --- | --- | --- | --- |
| 1 | The bread is late | Every oven door glows but one | Scene | whole slide |
| 2 | Yeast sets the clock, not the baker | A dough climbs out of its bowl | Close-up | 1500 × 1200 |

Then test the list, and repair it before you write a line:

- No two neighbours share a composition, and none is used more than three times.
- At least half are Scene, Close-up, Split, Strip or Poster: they fill the slide to its edges.
- "What people see happen" is an event with a verb. "Text appears", "boxes fade in" and "diagram of the system" are not events.
- One slide is nearly empty on purpose, right before or after the biggest moment.
- The last slide returns to the first picture, changed by what was said. Left to yourself, no "Thank you", "Questions?" or summary list. If the person wants one, or their deck had one, it stands on that last slide in big words, never only in the notes.
- A long deck has chapters. Mark one by changing the ground colour, the light or the place, not with a title card per chapter.

### Slides that must explain themselves

Most slides support a speaker. Some are read alone: handed in, graded, sent around. Signs are "sufficient", "self-explanatory", "no notes", "so I don't have to open the code". Then these rules win over the ones below:

- Everything needed to understand a slide stands on it. Up to 60 words, in two to four short pieces, each beside the part it explains. The drawing keeps at least half of the slide.
- Nothing is only in the notes. If they want no notes, write none.
- Explain a part in the order people ask: what it is for, what goes in, what it does step by step, what comes out. The general rule comes first, then one example with real values. An example or a comparison alone explains nothing.
- A comparison (a factory, a kitchen) carries the real names: "register file", not only "the shelf".
- Count the slides from the content, one for each part and each step. Do not squeeze.

**When you redesign a deck,** first list every point it makes. Each one is still on a slide afterwards. A point you want to drop is a question to the person.

## 2. Compositions

The slide is 1920 × 1080. Decide where the main thing goes first, then put the words where it leaves room.

| Composition | What it is | Good for |
| --- | --- | --- |
| **Scene** | A drawn place, edge to edge. The heading sits in its sky, its wall, its water | Opening, ending, a turning point |
| **Close-up** | One object far too big for the slide, cut off by two edges. One to three labels on its parts | What something is, how a part works |
| **Split** | Two halves to the edges, each its own colour or time of day, the same horizon through both | Before and after, theirs and ours |
| **Strip** | One band across the full width that people read from left to right | A process, a journey, a timeline, bits, a waveform |
| **Poster** | Words only, 180 to 400px, two to five of them, set as a picture | The one sentence. A pause |
| **Figure** | One number at 400px or more, with the thing it counts beside it, at true scale | A fact that should hurt or delight |
| **Field** | Dozens or hundreds of the same small thing, filling the slide, some different | A share, a crowd, a pattern |
| **Stage** | Two or three things that act on each other, no boxes around them | Cause and effect, a conversation, a fault |
| **Desk** | The real material, large: code, a letter, a form, a map, a chart. One place on it lit | Evidence, code, data |

The blocks in AGENTS.md (`.steps`, `.terms`, `.vs`, `.recap`, tables) are for the few slides that are truly a list. At most one slide in five.

### Size and place

- **The main thing takes 60% of the slide or more.** Less than 1100px wide and less than 640px high is too small. Make it bigger until something has to leave, then let that leave.
- **Use the bottom.** Something belongs below 900px on every slide: the ground, the band, the object cut off by the edge. A dark empty third is the most common fault.
- **Three sizes, far apart.** The main words 120px and up or 84px, labels 32 to 44px, a source line 24px. Sizes that lie close together look like an accident. Nothing people must read is under 28px, also inside an SVG, after its scaling.
- **Words on the thing, not under it.** Put a label at the part it names, with a short line if needed. No grey sentence below a drawing: it belongs in the speaker notes. At most 25 words on a slide besides code and data, unless the slides must explain themselves.
- **Lines meet.** Headings start on the same left edge (170px) at the same height, unless the composition is a Poster or a Scene. A second line starts exactly where the first one does. Things in a row share a baseline.
- **One thing first.** Squint: one shape must win clearly. If two compete, halve one.
- Vary where the heading sits: top left, bottom left, inside the picture, alone in the middle. Not the same corner on every slide.

### Layouts to start from

Copy the frame, draw your own subject in it. These sit directly in the `section`, without `.wrap`. Rename the classes.

**Scene.** The drawing is the slide, the heading stands in its empty part.

```html
<section class="slide bakery" aria-label="Slide 1: ...">
  <svg class="bakery-view" viewBox="0 0 1920 1080" aria-hidden="true"><!-- sky, far, middle, near, one detail --></svg>
  <h1 data-a>The bread<br>is late</h1>
</section>
```

```css
.bakery-view { position: absolute; inset: 0; width: 100%; height: 100%; }
.bakery h1 { position: absolute; left: 170px; top: 130px; }
```

**Close-up.** 1500px and more, cut off by the right and the bottom edge. Labels lie on the drawing.

```css
.lens-view { position: absolute; left: 620px; top: 120px; width: 1500px; height: 1300px; }
.lens h2 { position: absolute; left: 170px; top: 130px; width: 620px; }
.lens .on { position: absolute; font: 700 38px/1.15 var(--body); } /* left and top inline, at the part it names */
```

**Split.** Two worlds, one horizon.

```css
.shift > div { position: absolute; inset: 0 50% 0 0; overflow: hidden; background: var(--day); }
.shift > div + div { inset: 0 0 0 50%; background: var(--night); }
.shift h2 { position: absolute; left: 170px; bottom: 110px; z-index: 1; }
```

**Strip.** One band from edge to edge, the heading above it, labels on it.

```css
.street-view { position: absolute; left: 0; bottom: 0; width: 1920px; height: 720px; }
.street h2 { position: absolute; left: 170px; top: 110px; }
```

**Poster.** Words as the picture. Each line fitted by hand, so the block fills the width.

```html
<h2 class="loud"><span style="font-size:300px">Flour is cheap.</span><span style="font-size:390px" class="hl">Time is not.</span></h2>
```

```css
.loud { position: absolute; left: 120px; bottom: 90px; line-height: .9; margin: 0; }
.loud span { display: block; white-space: nowrap; }
```

**Desk with code.** The code fills the left, what it does fills the right. The next slide is a copy with another `.lit` line: `data-morph` on the panel keeps it still.

```html
<section class="slide bench" aria-label="Slide 6: ...">
  <h2 data-a>The shelf is asked first</h2>
  <pre class="bench-code" data-morph="code"><span>def get(key):</span><span class="lit">    if key in shelf:</span><span>        return shelf[key]</span></pre>
  <svg class="bench-view" viewBox="0 0 900 1080"><!-- the shelf, and the hand that reaches for the jar --></svg>
</section>
```

```css
.bench h2 { position: absolute; left: 170px; top: 110px; }
.bench-code { position: absolute; left: 170px; top: 380px; width: 850px; font: 500 38px/1.7 var(--mono); background: none; border: 0; }
.bench-code span { display: block; color: var(--comment); }
.bench-code .lit { color: var(--fg); background: var(--hit); box-shadow: 0 0 0 14px var(--hit); }
.bench-view { position: absolute; right: 0; top: 0; width: 900px; height: 1080px; }
```

### Code and technical talks

They need this most, because the easy way is boxes and arrows.

- **Show at most eight lines, 34px or larger**, only the lines that matter now. Leave the rest out with a comment.
- **The same code stays while the light moves.** Over two or three slides, one line is bright and the others dim, and beside it people see what that line does: the value that travels, the cell that flips.
- **Draw the hardware, the memory, the packet** as a thing with weight and a place, and use it as the thread. A cache is the shelf within the cook's reach, and it stays that shelf on every slide, not a new small diagram each time.
- Show a real value going through (`42`, `"Lena"`), not `data`.
- A failure is the best slide you have. Give it the most room.

## 3. The world, drawn

- **Colour.** Give the deck its own palette from its world, for dark and light, by overriding the tokens in its `<style>`: a ground, one accent, one second colour that means the opposite. Look at the light in that place: noon on concrete, a freezer, a stage before the curtain. **Three palettes come out by themselves: dark green or teal with amber, navy with yellow, near black with one bright colour. If yours is one of these, you did not look.** Try plum, rust, clay, ink blue with pink, moss with white, grey with one red, and grounds of middle brightness. Use a look from AGENTS.md only when it is truly right, or when `<html>` already has a `data-look`: the person picked that one. Each colour keeps one meaning through the whole deck. Whole slides may take the accent as their ground.
- **Type.** Pick the typeface of the headings for the world: Bricolage Grotesque (warm, a bit odd), Archivo (`font-stretch` 62% to 125%, from poster to engineering), Newsreader (print, human), JetBrains Mono (only for code and measured values). Set it with `--display`. Weight, width and size carry the emphasis. One coloured word per slide at most, and not on every slide.
- **A look to keep.** When they want a look for any mirage, not new colours for this one, change no file. Put it in your answer, and Bardi saves it and works out the other theme: a code block called `look` with `{"name": "Night market", "bg": "#1d0f33", "fg": "#fdfcf9", "accent": "#ff5fa2", "font": "archivo", "weight": 750, "width": 85, "spacing": -20}`. `font` is bricolage, archivo, newsreader or mono; `width` (62 to 125) is for archivo only; `spacing` goes from -60 to 30.
- **One hand.** All drawings share a corner radius, a line weight, a light from the same side and a level of detail. Decide them before the first drawing.
- **Finished drawings.** Every object has a light side, a shadow side and a shadow on what it stands on. Something is in front of it and something behind. One small detail rewards a second look: the mouse beside the flour sack. It may change by the last slide.
- **Shapes from the subject, not from a toolkit.** Before a box, ask what the thing looks like. A queue is people, a budget is a jar that empties, a hash is a grinder.

Never: equal cards in a row, a small label in capitals above a heading, numbers in front of headings that count nothing, gradient text, glows, glass, a coloured stripe on one side of a box, icons in circles, emoji or sparkles, a rounded box around everything.

## 4. Motion

Motion is the reason to use Bardi. It shows the event from the shot list. Everything else keeps still.

| The idea | Show it as |
| --- | --- |
| First this, then that | Something travels along a path that draws itself |
| Bigger or smaller than you think | Both at the same scale, and a camera that has to move to fit the big one |
| Before and after | One picture wiped over the other, in the same place |
| A few out of many | A field where some change |
| What is inside | Layers that lift apart, one label each |
| Cause and effect | One thing hits the next, and nothing moves until it is hit |
| The same thing in a new role | [Morph](AGENTS.md#morph) between two slides |
| A number that matters | The number alone, rolling to its value once |
| A serious point | Nothing moves. Stillness after motion is the strongest effect there is |

- **Two or three big moments** in ten slides, 2 to 5 s each, in clear steps. Every other slide gets one small event, or the calm entrance of `data-a`.
- **Carry things over.** When the thread or a drawing is on two slides in a row, morph it. A cut to a new picture is for a new chapter.
- Everything needed to follow the speaker can be read within 2 s. A block arrives in 0.6 to 1 s, blocks in a group 60 to 120 ms apart. Background loops take 8 s or more and are nearly invisible.
- Arriving: `var(--ease)`. Moving across: `var(--ease-io)`. Falling: `ease-in`, then `ease-out` on the way up. For ever: `linear`.
- Start the next part when the last is two thirds done. One thing moves at a time, or many move as one. What you talk about moves last and stays longest.
- Big things move slower. What lands squashes a little, and what it lands on answers.
- Never start from `scale(0)`, never tie the speaker to a clock, never use the same effect on two slides in a row.
- Animate `transform`, `opacity`, `clip-path`, `offset-distance` and `stroke-dashoffset` only. No large blur or `filter`. Set `transform` on the thing that moves, not through a variable on its parent.
- Every animation ends on the finished picture: final look in the normal styles, starting look in `from`.

## 5. Recipes

Complete, and right in thumbnails, edit mode and reduced motion. Rename classes and keyframes to fit your slide, and draw your own subject in them. Keyframe names are shared by the whole page: `rise`, `draw`, `fade`, `pop`, `grow`, `wipe` and `arrive` belong to the theme, so do not define them again.

### Words that rise into place

For the opening title or one key sentence. Not for every heading.

```html
<h1 class="words" aria-label="Cold water ruins espresso"><span><i style="--i:0">Cold</i></span> <span><i style="--i:1">water</i></span> <span><i style="--i:2">ruins</i></span> <span><i style="--i:3">espresso</i></span></h1>
```

```css
.words span { display: inline-block; overflow: hidden; padding: .1em .04em .16em; margin: -.1em -.04em -.16em; vertical-align: bottom; }
.words i { display: inline-block; font-style: normal; }
.is-active .words i { animation: word-up .9s var(--ease) calc(var(--i) * 90ms + .2s) backwards; }
@keyframes word-up { from { transform: translateY(120%) rotate(4deg); } }
```

### A route with a traveller

For a process, a journey or data moving. The line and the dot share one path, so they stay together.

```html
<svg class="route" viewBox="0 0 1580 420" aria-hidden="true">
  <path class="route-base" d="M40 340C360 340 380 80 700 80S1100 340 1540 200"/>
  <path class="route-line" pathLength="1" d="M40 340C360 340 380 80 700 80S1100 340 1540 200"/>
  <circle class="route-dot" r="18"/>
</svg>
```

```css
.route { width: 100%; overflow: visible; fill: none; stroke-width: 8; stroke-linecap: round; }
.route-base { stroke: var(--line); }
.route-line { stroke: var(--accent); stroke-dasharray: 1; }
.route-dot { fill: var(--accent-fill); stroke: var(--bg); offset-path: path("M40 340C360 340 380 80 700 80S1100 340 1540 200"); offset-distance: 100%; }
.is-active .route-line { animation: route-draw 3s var(--ease-io) .6s backwards; }
.is-active .route-dot { animation: route-go 3s var(--ease-io) .6s backwards; }
@keyframes route-draw { from { stroke-dashoffset: 1; } to { stroke-dashoffset: 0; } }
@keyframes route-go { from { offset-distance: 0%; } }
```

### A camera with depth

For a place. Three or more layers wider than the slide; the near ones move further. Put it before `.wrap`, and give `.wrap` `position: relative`.

```html
<div class="land" aria-hidden="true">
  <svg style="--far:-120px" viewBox="0 0 2700 1080"><path fill="var(--bg-2)" d="M0 1080V620L420 430 820 640 1300 380 1800 650 2250 460 2700 640V1080Z"/></svg>
  <svg style="--far:-360px" viewBox="0 0 2700 1080"><path fill="var(--panel-line)" d="M0 1080V800Q500 640 1000 790T2000 780T2700 760V1080Z"/></svg>
  <svg style="--far:-760px" viewBox="0 0 2700 1080"><path fill="color-mix(in oklab, var(--bg), var(--accent-fill) 30%)" d="M0 1080V950Q700 850 1400 960T2700 930V1080Z"/></svg>
</div>
```

```css
.land { position: absolute; inset: 0; overflow: hidden; }
.land svg { position: absolute; left: 0; top: 0; width: 2700px; height: 1080px; transform: translateX(var(--far)); }
.is-active .land svg { animation: land-pan 6s var(--ease-io) .2s backwards; }
@keyframes land-pan { from { transform: none; } }
```

### A number that counts

One per deck, at most two. Each digit is a strip that rolls to its place, with `--d` as the digit and `--i` as its position. Put the whole number in the label for screen readers. Do not animate a CSS counter instead: Safari and the Mac app show 0 until the end.

```html
<p class="tally" role="img" aria-label="7,776 keys"><i style="--d:7;--i:0"></i>,<i style="--d:7;--i:1"></i><i style="--d:7;--i:2"></i><i style="--d:6;--i:3"></i></p>
```

```css
.tally { display: flex; height: 1.2em; overflow: hidden; font: 800 340px/1.2 var(--display); letter-spacing: -.04em; font-variant-numeric: tabular-nums; color: var(--accent); }
.tally i { font-style: normal; }
.tally i::before { content: "0\a 1\a 2\a 3\a 4\a 5\a 6\a 7\a 8\a 9"; display: block; white-space: pre; transform: translateY(calc(var(--d) * -1.2em)); }
.is-active .tally i::before { animation: tally-roll calc(1.4s + var(--i) * .25s) var(--ease-io) .4s backwards; }
@keyframes tally-roll { from { transform: none; } }
```

### Some out of a hundred

A share people can count. `--n` is full rows of ten, so round to tens or use a bar.

```html
<div class="crowd" role="img" aria-label="30 of 100 people" style="--n:3"></div>
```

```css
.crowd { position: relative; width: 700px; height: 700px; }
.crowd::before, .crowd::after { content: ""; position: absolute; inset: 0; background: radial-gradient(circle, var(--c) 24px, transparent 25px) 0 0 / 70px 70px; }
.crowd::before { --c: var(--panel-line); }
.crowd::after { --c: var(--accent-fill); clip-path: inset(calc((10 - var(--n)) * 70px) 0 0 0); }
.is-active .crowd::after { animation: crowd-fill 1.4s steps(var(--n)) .8s backwards; }
@keyframes crowd-fill { from { clip-path: inset(700px 0 0 0); } }
```

### Before and after

Two layers in exactly the same position. The new one slides in while its content slides the other way, so the picture stands still and only the edge moves.

```html
<div class="swap" role="img" aria-label="The same street before and after">
  <div class="swap-old">Before</div>
  <div class="swap-new"><div>After</div></div>
  <i></i>
</div>
```

```css
.swap { position: relative; height: 620px; border-radius: 20px; overflow: hidden; font: 800 150px/620px var(--display); text-align: center; }
.swap div, .swap i { position: absolute; inset: 0; overflow: hidden; }
.swap-old { background: var(--panel); color: var(--muted); }
.swap-new div { background: var(--accent-fill); color: var(--on-accent); }
.swap i { border-right: 8px solid var(--fg); transform: translateX(8px); }
.is-active :is(.swap-new, .swap i) { animation: swap-in 2.2s var(--ease-io) 1.2s backwards; }
.is-active .swap-new div { animation: swap-hold 2.2s var(--ease-io) 1.2s backwards; }
@keyframes swap-in { from { transform: translateX(-100%); } }
@keyframes swap-hold { from { transform: translateX(100%); } }
```

### Layers that lift apart

For what something is made of. Three to five layers, a short name on each. Every layer carries its own tilt: `transform-style: preserve-3d` on a parent can come out flat in Safari and in the Mac app.

```html
<div class="stack" role="img" aria-label="Three layers: roof, rooms, ground">
  <div style="--z:0">Ground</div><div style="--z:1">Rooms</div><div style="--z:2">Roof</div>
</div>
```

```css
.stack { position: relative; width: 640px; height: 440px; margin: 270px auto 0; }
.stack div { --tilt: rotateX(56deg) rotateZ(-32deg); position: absolute; inset: 0; display: grid; align-content: end; padding: 24px 36px; border-radius: 24px; border: 2px solid var(--panel-line); background: color-mix(in oklab, var(--panel), var(--accent-fill) calc(var(--z) * 17%)); font: 800 60px/1 var(--display); transform: perspective(2400px) translateY(calc(var(--z) * -140px)) var(--tilt); }
.is-active .stack div { animation: stack-lift 1.6s var(--ease-io) .7s backwards; }
@keyframes stack-lift { from { transform: perspective(2400px) translateY(calc(var(--z) * -8px)) var(--tilt); } }
```

### A drop with weight

The fall speeds up, the landing squashes, and the bounces get smaller. Only `transform` moves.

```html
<div class="drop" aria-hidden="true"><i></i></div>
```

```css
.drop { height: 560px; display: grid; place-items: end center; border-bottom: 6px solid var(--fg); }
.drop i { width: 150px; height: 150px; border-radius: 50%; background: var(--accent-fill); transform-origin: 50% 100%; }
.is-active .drop i { animation: drop-fall 1.7s .4s backwards; }
@keyframes drop-fall {
  0% { transform: translateY(-760px); animation-timing-function: ease-in; }
  34% { transform: scale(.95, 1.06); }
  38% { transform: scale(1.22, .76); animation-timing-function: ease-out; }
  56% { transform: translateY(-190px); animation-timing-function: ease-in; }
  74% { transform: scale(1.1, .88); animation-timing-function: ease-out; }
  85% { transform: translateY(-46px); animation-timing-function: ease-in; }
  100% { transform: none; }
}
```

## 6. Read little

`blocks.html` is worth reading whole. The other examples are long, and some lines hold thousands of characters of drawing data. Search for the slide's class name in `<style>` and for its `<section>`, and read only those parts, with long lines cut. Never open `three.js`, and look in `kit.js` only for a bug in the editor.

| You want | Look at | Class |
| --- | --- | --- |
| Words that whisper, shout, stretch and fall over | `dot.html`, slide 5 | `type-play` |
| A sentence that is typed, then travels to the next slide | `welcome.html`, slides 2 and 3 | `say-it` |
| A camera that rises past things of different heights | `welcome.html`, slide 3 | `tall` |
| A realistic 3D scene | `welcome.html`, slides 1 and 4 | `dune`, `eclipse` |
| A pointer that uses something step by step | `welcome.html`, slide 5 | `yours` |
| Bold bands of colour and type | `welcome.html`, slide 6 | `looks` |
| A long journey along one line | `welcome.html`, slide 7 | `journey` |
| Weight, bounce and squash | `dot.html`, slide 2 | `weight` |
| A line that draws a picture | `dot.html`, slide 3 | `draw` |
| Many small parts forming one shape | `dot.html`, slide 4 | `flock` |
| A chain reaction | `dot.html`, slide 7 | `machine` |
| One drawing that changes over four slides | `lock.html`, slides 1 to 4 | `lock` |

Edit with small replacements. Do not rewrite a whole deck to change one slide: it is slow, and it undoes what the person changed in the editor.

### Pictures and videos

- Pictures: WebP, no larger than they are shown, under 500 KB each.
- Videos: MP4 (H.264) in `decks/img/`, with a `poster`, a few seconds long and under 5 MB. `<video src="./img/clip.mp4" poster="./img/clip.webp" autoplay muted loop playsinline>` starts when its slide opens and stops when it closes. A loop stays on its poster when the viewer asked for less motion.

## 7. Look again before you finish

Go through the deck slide by slide as someone who has seen a hundred of these. Fix all of it in one go, then stop.

1. Read the headings in a row. Do they still tell the story?
2. For each slide, name its composition, its main thing in px and what is below 900px. Compare with the shot list. Whatever shrank on the way, make big again.
3. Put neighbours side by side. Same place for the heading, same kind of picture, same effect? Change one.
4. Cut a third of the words that are left. Not on slides that must explain themselves: there, read each one as someone who hears no speaker, and add what is missing.
5. Every heading: do its lines start on one edge, and does no line hold a single short word? At 1580px wide a 144px heading fits about 20 letters on a line, an 84px heading about 36, 28px text about 100. Break lines yourself with `<br>` where the sense breaks.
6. Would this slide work in a deck about something else? Then the subject is missing from it.
7. Notes on every slide unless they want none, `Slide N:` numbers, `#tot`, `list.js`, `deck-version`. Colours come from tokens, so light and dark both work.
8. If you have a browser, run the check in [AGENTS.md](AGENTS.md#check-your-work) and look at every slide, halfway through its animation and at the end. If not, say that you could not look.

## If you have more skills

These work well with Bardi when they are installed. Load at most one for a task, and only when it is about exactly that. Bardi's own rules win. Never install one without being asked.

| Skill | Use it for |
| --- | --- |
| `impeccable` or `frontend-design` | The look of a new deck |
| `animate` or `emil-design-eng` | Fine-tuning a movement that feels wrong |
| `animation-performance` | A slide that stutters |
| `review-animations` | A second opinion on finished motion |
| `dataviz` | Choosing the right chart |

They are mostly written for websites. Ignore advice on breakpoints, hover and 200 ms limits: slides have one size and are watched from across a room.
