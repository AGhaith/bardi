# How Bardi works

This is for people changing Bardi itself. To build a deck, read [AGENTS.md](../AGENTS.md).

## Files

```
index.html          Menu. Reads decks/list.js and shows a picture of each deck, or the live deck until engine/picture.js has taken one.
serve.py            Local server. Serves files and saves decks.
start.bat           Starts serve.py on Windows.
decks/              Only decks: what a person makes.
  list.js           The decks shown in the menu.
  welcome.html      Demo deck: what the animation can do.
  dot.html          Demo deck: flat 2D animation, HTML and CSS only.
  lock.html         Example talk: one 3D object in four situations.
  blocks.html       Reference deck: every common layout block.
  img/              Pictures used on slides.
engine/             What every deck and the menu run on.
  deck.js           Navigation and scaling, for every deck.
  theme.css         Slide theme: colour variables, layout blocks, animations.
  theme.js          Light and dark, for the menu, the editor and the slides.
  kit.js, kit.css   The editor. Every class and variable starts with kit-.
  present.js        Presenter view, laser, spotlight and pen. kit.js imports it on first use.
  picture.js        Takes a small picture of a deck's first slide for the menu, and keeps it in the browser.
  water.js          Water over the slide the assistant is changing, in the desktop app, and only there. It bends a picture of the slide, never the slide.
  look.html, look.js  Pictures of slides at several moments of their animation, for the assistant in the desktop app.
  scene.js          3D scenes: clock, rendering, thumbnails. Only decks with 3D load it.
  three.js          three.js in one file. Do not edit.
  fonts/            Self-hosted fonts and their license.
  bardi-on-*.svg    The logo, for dark and light backgrounds.
app/                Desktop app for Mac and Windows.
service/            Online part of the app: backup, share links and the store.
tests/              Checks for serve.py, the slides and the editor. The app and the service keep their own.
docs/               This file, the privacy page and screenshots.
site/               The website's front page. .github/workflows/pages.yml puts it online with decks/ and engine/ beside it.
bardi.md            The skill that teaches agents to make good decks.
```

A change in `engine/` affects every deck, so check them all.

## The stage

Slides live in `.stage`, a fixed 1920 by 1080 box. `fitStage()` in `deck.js` scales it to the window. In edit mode, `window.stageArea()` (set in `kit.js`) returns the space left between the sidebar and the slide strip, and the stage fits there instead.

`show(n)` counts from 0. A slide with `data-skip` is left out while presenting: `near()` steps past it, `count()` leaves it out of the number, and `portableHTML()` takes it out of shared and exported copies. The editor shows and counts every slide. It sets `.is-active` on the current slide and `.is-past` on earlier ones, updates the counter and the address, and pauses SVG animations on hidden slides. The address is read only on load. `fitCode()` shrinks any `pre` that is too wide for its panel.

`show`, `fitStage` and `fitCode` are globals because `kit.js` uses them.

## Light and dark

`theme.js` runs in `<head>` and sets `data-theme` on `<html>`. It follows the system until someone chooses a theme, then remembers the choice in `localStorage`. Colours are variables in `theme.css`, `kit.css` and `index.html`, each with a `[data-theme="light"]` block. The attribute is never saved into a deck. An exported file keeps the theme that was showing.

## The editor

**The page is the document.** Every change edits the slides directly. `snapshot()` turns them into HTML, `commit()` adds that to the undo history (200 steps), and `load()` puts a snapshot back.

**Only some elements can be selected:** those matching `SEL` at the top of `kit.js`. If you add a layout block, add it there.

**Saving.** When a deck is opened through `serve.py`, a change is saved 0.8 seconds later by sending the whole page back with `PUT`. The save names the version of the file the tab opened (`ETag` and `If-Match`). If an agent or another tab has changed the file since, the server refuses it with a 412 and the editor offers to reload the deck. When a file is opened directly, the editor asks once for a file to save to, or offers a download if the browser does not support that.

**On a website.** On any address other than `localhost` or `127.0.0.1`, a deck opens in present mode and never sends a `PUT`. Visitors can still press `E` to try the editor; their changes stay in their browser.

**Drafts.** Each change is also kept in `localStorage` until it is saved to the file through `serve.py`, under a key that includes the deck's `deck-version`. Raising that number discards old drafts, which is why it must change whenever a deck is edited outside the editor.

**What gets saved.** `deckText()` starts from the file as it was opened and replaces only the slides that changed, so formatting and comments elsewhere survive and a small edit gives a small diff. `clean()` removes what the editor adds to a slide: `is-active`, `is-past`, `kit-sel`, `data-kit` and `contenteditable`. If the slides in the file do not match the slides on the page, `serialize()` writes the whole page instead, without the editor's own elements. If you add a new temporary class or attribute, remove it in both, or it ends up in people's decks.

**Hidden decoration.** `aria-hidden="true"` elements directly inside `body` or `.stage` are treated as background and copied behind each thumbnail.

**Previews.** Inside a frame, such as the menu, `kit.js` only adds `.kit-embed`, which freezes animations at their final state.

**Back button.** Back always leads to the menu. If a deck was opened some other way, `kit.js` adds one extra history entry, once, to make that true.

## Notes and presenting

A slide's notes are an `<aside class="notes" hidden>` that is its last child. The editor's Notes field writes it, so it shares undo, autosave and drafts with everything else. A save that changes only a note puts it into the author's own text of the slide. Export removes notes.

The presenter window is the deck's address with `?presenter=<tab>`. `kit.js` hands it straight to `present.js`, so it never runs the editor or saves. It shows the current and next slide in two frames of the deck, and talks to the deck's tab over a `BroadcastChannel`: it asks to move, and the tab answers with the slide number and, after edits, the slides. It works on its own if the tab is closed.

Laser, spotlight, pen and the black screen draw on one canvas added to `body` while a tool is on. Pen strokes are kept in stage pixels.

## 3D

`scene.js` draws every scene with one WebGL renderer that is never in the page, then copies the picture to the slide's own canvas. That keeps a deck to one graphics context, and thumbnails can copy the canvas. A scene's clock is the `scene-clock` CSS animation in `theme.css`, so pausing and replaying a slide also works for 3D.

`three.js` is a plain script instead of a module, so decks also work when opened as files and in an export. To update it, install `three` in an empty folder, create `entry.js` with the four lines below, and run `npx esbuild entry.js --bundle --minify --format=iife --global-name=THREE --outfile=three.js`. Keep the licence comment on the first line.

```js
export * from 'three';
export { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
export { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
export { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
```

## Export

`portableHTML()` takes the saved page, embeds styles, fonts and images from the page, removes `kit.js` and `theme.js`, and adds a full-screen key. It needs the server running to read the files.

## Chat

`app/src/chat.md` is what every assistant is told, on top of `AGENTS.md` and the skill `bardi.md`. Claude Code and Codex get it as instructions, Antigravity with the first message. Its limits are also enforced: `chat` in `agents.rs` reads the app's own files before a message and puts back any that changed, so only decks, the list and pictures can change.

A message also says where the user is: the deck, the slide and what is selected on it. The deck reports that itself (`report` in `kit.js`), and a deck can come from a stranger, so `picked` and `where` in `app/ui/agents.js` shorten it and keep it inside its quotes.

After an answer that changed slides, the assistant is shown them, twice at most. `app/ui/look.js` works out which slides look different, opens `engine/look.html` in a frame nobody sees, and passes the pictures on with a message of its own. `engine/look.js` holds the animations of a slide and sets them to seven moments, so nothing has to play. The pictures are deleted when the answer is done. If all is well the assistant says OK, and the chat does not show it.

## Updates

`app/src/update.rs` asks GitHub for `latest.json` when the app starts and every six hours. The person decides when to download and when to restart. Only a file signed with the release key is installed; the matching public key is `pubkey` in `app/tauri.conf.json`. Every installed app trusts that one key. Lose it and no installed app can update again, so keep a copy somewhere safe.

To release:

1. Raise `version` in `app/tauri.conf.json` and write what changed in `app/NOTES.md`. People read those notes in the app.
2. Run the **Release** workflow on `main`. It builds, signs and leaves a draft release.
3. Try the installers, then publish the draft as a normal release. GitHub leaves pre-releases out of "latest", so apps would not see one.

## Deck store

`app/ui/store.js` shows the store and `service/store.js` keeps it. An upload has two files: the page people watch, which runs in the same closed frame as a shared deck, and the deck they download, with its pictures. They are made on the author's computer and could differ, so the keeper sees every piece of code in the download before approving it. The author's decks that are waiting or were declined are listed at the top of the store, so they can be withdrawn even without the deck's file. A downloaded deck runs next to the person's other decks. `on_navigation` in `main.rs` and the server's policy keep it from sending anything away, but it could still change them.

A dune is not a thing of its own on the server: each of its decks carries `dune: { id, name, about, at }`, and `heaps()` in `bundle.js` puts those with the same id on one card. So an app that knows no dunes still shows every deck, and one deck can be taken, updated or withdrawn alone. The author's app copies each deck from a page opened out of sight (`copyUnseen` in `app.js`).

A look in the store is a row like the others, but it has no files: only its word, which the service checks with the same rule as the app (`WORD` in `looks.js`). Looks have a list of their own (`GET /store/looks`, and `looks` in `/store/mine`), because Bardi 1.1.11 and older would take them for mirages. Somebody who adds one gets it with a new id, so it never replaces a look they made.

`app/ui/sand.js` draws the desert behind it with one small WebGL shader. It stops when the store closes, and stands still for people who ask for less motion. Words sit straight on it, so keep its colours within the contrast rule in both themes.

## Deck files

A `.bardi` file is gzipped JSON: `{ "bardi": 1, "html": …, "images": { "decks/img/a.webp": base64 } }`. `images` also holds videos and sounds. The HTML is the deck file as it is, notes included. Raise the number only if an older app could not read the file. `app/ui/opened.js` writes and reads it, and `app/src/opened.rs` takes the file from the system: an event on the Mac, an argument on Windows, where a second start hands it to the app that is open.

A file can come from anyone, so it is shown before it is added. The server gives that page (`/opened/deck`) a sandbox policy: no address of its own, nothing but its own content and `engine/`. Adding uses `arrange()` in `bundle.js`, the same as the store, so no file here is replaced. From then on it runs next to the other decks, which is why the page warns about code and shows it.

`app/ui/pptx.js` makes such a deck from a PowerPoint file, and `opened.js` then treats it the same way. It has its own small XML reader, so its tests run in plain Node. Everything stays where PowerPoint had it: each slide has one `.sheet`, the slide of PowerPoint in stage pixels, and each text box, shape, picture and table in it has its own place, size and turn. What a placeholder does not say comes from its layout, its master and the theme, in that order. `pptx-draw.js` holds what is shared: the XML tree, colours, fills, places, and the outlines of the shapes PowerPoint knows by name. `pptx-back.js` makes the background: the fill of the slide, layout or theme and what the template draws on it become CSS, with one SVG for the shapes, and slides with the same background share one class. Fonts keep their names, with a similar font behind each, because Bardi cannot bring the font files: a line that is a little too wide in that font stays on one line when its box has no room for a second. All text is escaped, and the deck holds no code. Whatever it leaves out goes into `missing`, which the preview lists by slide; a new kind of content belongs there until it can be brought over.

The file type is declared twice: `fileAssociations` in `app/tauri.conf.json`, and `app/Info.plist`, which adds the Mac icon. `app/hooks.nsh` sets the Windows icon. PowerPoint files are only in `Info.plist` and `hooks.nsh`, as a choice under Open with, because `fileAssociations` would make Bardi their standard app on Windows. The drawings are `app/icons/source/deck*.svg`, packed like the app icon into `deck.icns` and `deck.ico`.

A file's own icon has the background, text and accent colour of its first slide. The app writes those nine bytes into the gzip header, where unzipping skips them. `app/shell/src/tint.rs` paints `app/icons/masks` with them; `node app/icons/source/masks.mjs` draws the masks again after a change to the icon. On the Mac the app puts the icon on a file when it saves or opens it (`app/src/icon.rs`). On Windows, Explorer asks `icon.dll` (`app/shell`), which `app/build.rs` builds and `app/hooks.nsh` registers; `app/tests/icon.ps1` checks it after a real installation. A file without colours keeps the usual icon.

## Sharing

The desktop app asks the open deck for `portableHTML()` with a `portable` message, packs it and sends it to the service in `service/`. `kit.js` answers only the app's own address, so a website that frames a local deck gets nothing. `app/ui/code.js` draws the round code: an ordinary QR code with bars for modules, and rings that are only decoration. Keep the rings pale, and two empty modules around the square, or phones have trouble reading it.

## The server

`serve.py` listens only on `127.0.0.1`. It writes only to existing `.html` files directly inside `decks/`, and replaces them in one step so a crash cannot leave half a file. It refuses saves whose `Host` header is not the local address, so a website cannot write to your decks by pointing its own domain at your computer. It also refuses saves from a tab whose copy is out of date. Keep all four protections. The desktop app's server (`app/src/server.rs`) adds a fifth: a policy that stops pages from loading or sending anything outside it.

## The desktop app

`app/` is a [Tauri 2](https://tauri.app) app: a small Rust program that shows the pages in the system's own web view. To run it, install [Rust](https://rustup.rs) and Node, then:

```bash
cd app
npx @tauri-apps/cli@2.13.1 dev
```

`build` instead of `dev` makes the app. The **Desktop app** workflow on GitHub builds it for Mac and Windows. No Apple or Microsoft certificate is used, so both systems warn before opening one. The Mac app is signed ad hoc (`"signingIdentity": "-"`); without that, macOS calls a downloaded copy damaged and will not open it.

The icon has three drawings in `app/icons/source/`: `icon-16.svg` for 16 and 24 pixels, `icon-32.svg` for 32, and `icon.svg` for everything larger. The B is larger and the edge thicker the smaller the icon, so `tauri icon` with one file is not enough: render each drawing at its own sizes, then pack them into `icon.icns` and `icon.ico`.

`Bardi.icon` is the Mac icon for macOS 26 and later, with two layers, the B and the dune, and always on the dark ground. `icons/Assets.car` is that icon compiled, and is the file the build uses, because compiling needs Xcode 26. After changing `Bardi.icon`, put it in the `icon` list in `tauri.conf.json` in place of `icons/Assets.car`, build with Xcode 26, copy `Contents/Resources/Assets.car` out of the app, and restore the list.

```
app/src/main.rs     Starts everything and opens the window.
app/src/server.rs   serve.py again, in Rust, with the same four protections.
app/src/library.rs  The folder with the decks. The first start copies the repo's files there; updates add new example decks and refresh the ones nobody changed (`.delivered` holds them as delivered). A deck the person edited, deleted or made is never touched. Any other file they changed, such as one in `engine/`, is replaced, and their version is kept in `replaced-by-update/`.
app/src/agents.rs   Runs Claude Code, Codex or the Antigravity CLI for the chat.
app/ui/             The window: app.js (panel and chat), agents.js (reads what the agents print), desert.js (a full page with the dunes from img/ behind it), welcome.js (first launch) and newdeck.js (a new deck), which both use it, backup.js (account and backup), profile.js (picture and username in Account), join.js (the questions after a first sign-in), date.js (the date field; use it wherever a date is asked), sync.js, pack.js (makes uploads smaller), sound.js (made in code, no audio files).
app/tests/          Tests of the window's scripts.
```

**The deck is in a frame from another origin** (`http://127.0.0.1:8767`), so a script in a deck cannot reach the app. They talk only through `postMessage`, in `theme.js`: the page says what is on screen and which theme it has, the app asks it to take in a new version or to switch the theme. When the assistant has saved the open deck, its slides, words and styles come into the page as it is (`takeNew()` in `kit.js`), and the person stays on their slide. Only a changed script needs a new page, which the app loads behind the old one. A deck with its own scripts is loaded once more when the answer is complete. With each message the app also asks the deck for a picture of the slide on screen (`sight()` in `water.js`), so the assistant sees what the person sees. The deck gives it to the app only. Set `BARDI_HOME` to use another folder while testing.

**Chat.** Each message starts the agent's own command line tool once, and later messages continue its session. `agents.rs` gives every agent the same limits: it may read and change files in the library, but not outside it, and it may read the web but not run commands. Claude Code and Codex search and open pages. Antigravity only searches, because it opens pages with a command. `agents.js` turns their three output formats into the same few events. To add an agent, add its arguments in `arguments()`, its reader and name in `agents.js`, and a case in `agents.test.mjs`. If someone switches agents in the middle of a chat, the new one is sent what it missed.

**Undo.** Before each message `library.rs` copies the decks to `.history/` in the library and keeps the last 30 copies. A deck that did not change shares one file with the copy before. Undo puts the changed files back, after making another copy, so it can be undone too. In `decks/list.js` it puts back only the entries that answer changed, because the person may have made or renamed decks since.

**Looks.** A person’s looks are in `decks/looks.json`, each as one checked word (`app/ui/looks.js`). They are made on one page (`lookmaker.js`), by hand or with the chat, which moves into that page while it is open (`talk` in `app.js`), and shown on a page of their own (`lookspage.js`). The assistant never writes that file: it puts three colours and the letters in a `look` code block in its answer, and the app checks it, works out the rest and saves it. A look changed by hand is not replaced by the chat without a click. The file is in the backup too; when it changed on two computers, both lists are put together (`together` in `looks.js`).

**New, rename, duplicate, delete.** The menu page (`index.html`) only says which deck was clicked. The questions and the changes to files are in the app’s own page (`app/ui/manage.js`), so a deck’s code cannot do any of it, and the app listens only while the menu is open. `list.js` in `app/ui/` changes one entry of `decks/list.js` as text and never runs the file. `newdeck.js` asks for a title, a look and who writes it; `starter.js` holds the slides of a new deck. `listAll` adds an entry for any deck file without one, when the app starts and after each answer. The app keeps the text of the last list the menu could read. If `list.js` gets a mistake, a button in the menu puts that text back. Links, store entries and backups go by file name, so a new deck never takes the name of a deleted one (`taken_names` in `library.rs`).

**Backup.** `sync.js` decides what to do with each file by comparing three things: this computer, the backup, and what both had last time. A deck changed on two computers is kept twice, never overwritten. Deleting a deck does not delete its backup. Videos, sounds and AVIF pictures are not backed up yet, because the service refuses them, and Account says how many are left out. `pack.js` compresses decks and shrinks large pictures in the uploaded copy only. A fingerprint of the original goes with it, so the smaller copy is not taken for a different picture.

**Chat sync.** Off until the person turns it on, apart from the backup. `app/ui/chatsync.js` uses the same `plan` on the chats: one row per chat in `public.chats`. If one side only has more messages, that side wins; if a chat went on differently on two computers, both are kept. Attached files, undo and the assistants' own sessions stay on the computer: an assistant without a session gets the earlier messages with the next one. A deleted chat leaves an empty row, so other computers delete it too.

**Google sign-in.** The app asks the service to start, keeps a secret half called `challenge`, and opens Google's page in the browser. Google returns through the service to `http://127.0.0.1:<port>/signed-in` with the other half. `server.rs` passes that to the window, and only both halves together give a session. To see the welcome screens again, remove `welcomed` from the app's local storage.

Tests: `cargo test` and `node tests/<name>.test.mjs` for each file there, all in `app/`. `npm test` in `service/` checks the service.
