---
name: bardi
description: Bardi slide decks. Use whenever you create, change, animate, review or fix a deck in decks/, in this repo or in the Bardi app's chat. Teaches planning, animation recipes, timing, polish and checking, without wasted work.
---

# Making great decks with Bardi

[AGENTS.md](AGENTS.md) holds the rules and the building blocks. This file is about judgement: where to look, what to animate, and how to tell good from finished. If the two disagree, AGENTS.md wins.

## Work in this order

1. **Say the talk in one sentence.** Who watches, and what should they repeat afterwards? If a slide does not serve that sentence, leave it out.
2. **Write only the headings first.** Read them in a row. They should tell the story without the slides. Fix the story now, while it is cheap.
3. **Pick the two or three big moments.** For each one, finish this sentence: "The audience sees ___ happen, so they understand ___." If you cannot, it is decoration.
4. **Build the first slide and one big moment to a finished standard.** They set the colours, the drawing style and the pace. Then build the rest to match.
5. **Check everything once, fix it all in one go, and check again.** Do not polish one slide ten times.

For a small change, skip to the change. Do not redesign what nobody mentioned.

## Read little, know a lot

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

## Choose the motion

Start from the idea, not from the effect.

| The idea | Show it as |
| --- | --- |
| First this, then that | A path that draws itself, with something travelling along it |
| Bigger or smaller than you think | Both at the same scale, and a camera that has to move to fit the big one |
| Before and after | One picture wiped over the other, in the same position |
| A few out of many | A crowd where some change colour |
| What is inside | Layers that lift apart, one label each |
| Cause and effect | One thing hits the next, and nothing moves until it is hit |
| The same thing in a new role | [Morph](AGENTS.md#morph) between two slides |
| A number that matters | The number alone, very large, counting up once |
| A quiet or serious point | Nothing moves. Stillness after motion is the strongest effect there is |

If two slides in a row use the same effect, change one of them.

## Timing

| What | How long |
| --- | --- |
| A block arriving | 0.6 to 1 s |
| Between two blocks in a group | 60 to 120 ms |
| A big moment | 2 to 5 s, in clear steps |
| Everything needed to follow the speaker is readable | within 2 s |
| Background loops | 8 s or longer, small enough to ignore |

- **Arriving: `var(--ease)`.** It starts fast and settles. **Moving across the slide: `var(--ease-io)`.** **Falling: `ease-in`**, and `ease-out` on the way back up. **Turning or drifting for ever: `linear`.**
- **Overlap.** Start the next part when the last one is about two thirds done. Waiting for each to finish feels slow.
- **Lead the eye.** One thing moves at a time, or many things move as one. The thing you are talking about moves last and stays still longest.
- **Give things weight.** Big things move slower than small ones. Something that lands squashes a little, and what it lands on reacts.
- **Never start from `scale(0)`** unless it is a dot that grows. Start from 0.9 with `opacity: 0`.
- **Do not tie the speaker to a clock.** If a step needs explaining, make it its own slide and join the two with a morph.

## Recipes

Each one is complete and ends on its finished picture, so thumbnails, edit mode and reduced motion are right without extra work. Rename the classes and keyframes to fit your slide. Keyframe names are shared by the whole page: `rise`, `draw`, `fade`, `pop`, `grow`, `wipe` and `arrive` belong to the theme, so do not define them again.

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

## Keep it smooth

- Animate `transform`, `opacity`, `clip-path`, `offset-distance` and `stroke-dashoffset`. Never `width`, `height`, `top`, `left`, `margin` or `box-shadow`.
- Large blurs and `filter` on something that fills the slide are the usual cause of stutter. Fade in a soft gradient instead.
- A few hundred moving elements are fine. For thousands, use one [3D scene](AGENTS.md#3d).
- Set `transform` on the thing that moves. A changing variable on a parent makes the browser recalculate every child.
- Pictures: WebP, no larger than they are shown, under 500 KB each.
- Videos: MP4 (H.264) in `decks/img/`, with a `poster`, a few seconds long and under 5 MB. `<video src="./img/clip.mp4" poster="./img/clip.webp" autoplay muted loop playsinline>` starts when its slide opens and stops when it closes. A loop stays on its poster when the viewer asked for less motion.

## From fine to excellent

Look at each slide and ask:

- **Is there one thing to look at first?** Make it at least twice as big as the next thing, or remove the next thing.
- **Could I cut half the words?** Try it. The speaker says the rest.
- **Does it look like a web page?** Rows of equal cards with an icon, a heading and two lines are the sign. Draw the subject instead.
- **Is the space deliberate?** Group what belongs together and leave clear space around it. Line edges up with the heading.
- **Is the drawing finished?** Add a light side and a dark side, something in front, something behind, and one small detail that rewards a second look.
- **Is the colour doing a job?** One accent, on the thing that matters. If everything is highlighted, nothing is.
- **Does the ending land?** Finish on the sentence people should repeat, not on "Thank you" or "Questions?".

Avoid gradient text, glowing outlines, glass panels, small capital labels above headings, numbered headings that mean nothing, and emoji or sparkles as icons.

## Check it

1. Run the check in [AGENTS.md](AGENTS.md#check-your-work) if you have a browser, and look at every slide you changed, light and dark.
2. Look once halfway through each big moment, and once at the end. Text must not be covered at either time. The Mac app draws with Safari's engine, so look there too if you can.
3. Without a browser, count: a 144px heading fits about 20 letters on a line, an 84px heading about 36, and 28px text about 100. Say that you could not look.
4. Read the headings in a row once more. They still have to tell the story.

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
