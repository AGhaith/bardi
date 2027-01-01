<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="engine/bardi-on-dark.svg">
    <img src="engine/bardi-on-light.svg" alt="Bardi" width="320">
  </picture>
</p>

<p align="center">Tell your coding agent about your talk. Present the slides it builds.</p>

<p align="center"><a href="https://aghaith.github.io/bardi/decks/welcome.html"><b>Watch the live demo</b></a></p>

<p align="center">
  <a href="https://aghaith.github.io/bardi/decks/welcome.html">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="docs/img/social.jpg">
      <img src="docs/img/demo.webp" alt="Slides from two Bardi mirages. Wind lifts sand off the dunes and it forms the word Bardi. One typed sentence draws four towers. The Moon passes in front of the Sun. Dots gather into a flying bird, and an orange dot opens into a landscape with windmills and a train." width="720">
    </picture>
  </a>
</p>

Bardi is a repo you clone and hand to an agent such as Claude Code, Codex or Antigravity. The agent reads [AGENTS.md](AGENTS.md), which explains how mirages, as Bardi calls its slide decks, are built, and the [Bardi skill](bardi.md), which teaches it to plan, animate and polish. It writes your mirage as plain HTML. You present it in the browser and fix the details by hand in the built-in editor.

Slides are real web pages, so anything a browser can animate, a slide can: diagrams that draw themselves, numbers that count up, a solar eclipse that plays out behind your heading. Open the [**Welcome** mirage](https://aghaith.github.io/bardi/decks/welcome.html) to see eight slides, from one typed sentence to a mirage you edit by hand. [**It’s only a dot**](https://aghaith.github.io/bardi/decks/dot.html) shows how far flat 2D shapes go with HTML and CSS alone.

*Bardi* (بردي) is Arabic for papyrus.

## Quick start

You need Python 3 and a desktop Chromium browser (Chrome, Edge, Brave). There is nothing to install.

```bash
git clone https://github.com/AGhaith/bardi.git
cd bardi
```

Open your agent in that folder and ask for a mirage:

> Read AGENTS.md, then build a 10-slide mirage about how coffee is made, for people who have only ever had instant.

Then start the server, which opens the menu at http://127.0.0.1:8765:

```bash
python3 serve.py
```

On Windows, double-click `start.bat` instead.

## Presenting and editing

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/img/editor-dark.jpg">
    <img src="docs/img/editor-light.jpg" alt="The Bardi editor: tools on the left, the current slide in the middle, all slides in a strip below" width="860">
  </picture>
</p>

A mirage opens in edit mode. Click to select, drag to move, double-click to change text. Changes save into the mirage's file as you make them.

| Key | Action |
| --- | --- |
| `P` | Present in full screen |
| `←` `→` | Previous or next slide |
| `D` | Switch between light and dark |
| `/` | In the menu: search your mirages |
| `O` | See, reorder and hide all slides |
| `S` | Open the presenter view in a second window |
| `L` | Laser pointer, while presenting |
| `H` | Spotlight, while presenting. Scroll to resize it |
| `I` | Pen (ink), while presenting. `Ctrl`/`Cmd` + `Z` takes back the last stroke. Drawings clear when the slide changes |
| `B` or `.` | Black screen, while presenting. The same key or the next slide brings the mirage back |
| `Esc` | Put the laser, spotlight or pen away, then leave full screen |
| `N` | Add a slide after this one |
| `T` | Add a text box |
| Double-click | Change words. A new number in a bar chart moves its bar |
| `Tab` | Select the next text or block on the slide, without a mouse. `Enter` types in it, the arrows move it, `F6` goes to the sidebar and back |
| `Ctrl+B` | Bold. The sidebar also has the mirage's three text colours |
| `Ctrl+D` `Delete` | Copy or remove what is selected. Bars, bullets and steps close the gap. `Alt`-click picks a whole step |
| `A` | Replay the slide's animations |
| `Ctrl+C` `Ctrl+X` `Ctrl+V` | Copy, cut and paste text, also between slides and mirages or from another app |
| `Ctrl+Z` | Undo |
| `M` | Back to the menu |

**Notes and presenter view.** Type what you want to say in the **Notes** field under each slide. Press `S` to open the presenter view: the current and next slide, your notes, a timer and the clock. Put it on your laptop screen, the mirage on the projector, and move through the slides from either window. If nothing opens, allow pop-ups for the page. The presenter view and the pointing tools need the mirage opened through `serve.py` or a website, not as a file.

**Export web page** in the sidebar gives you one file to send. It opens in any browser, offline, without Bardi. Your notes are left out of it. They are still in the mirage file, so anyone who has that file, or your website, can read them.

> [!IMPORTANT]
> If your agent changes a mirage you have open, reload the tab to see it. Until you do, the editor refuses to save, so your tab cannot overwrite the agent's work.

## Desktop app

There is also a small app for Mac and Windows, in [`app/`](app/), with your mirages, the editor and a chat in one window. Ask for a mirage or a change, and watch it appear on the slide.

- **Chat** uses the agent you already have: Claude Code, Codex or the Antigravity CLI. Pick the agent and model under the message box. You sign in to it yourself, and Bardi never sees your password. Usage counts towards your own plan.
- **Sounds** mark each change and the finish, so you can look away while the agent works. The speaker button turns them off.
- **Point at things.** Select something on a slide and write “make this bigger”. The chat knows what you mean.
- **Start without an assistant.** **New mirage** gives you five slides to fill in. Every mirage has a small menu to rename, duplicate or delete it. A deleted mirage moves to the `deleted` folder, and you can undo it.
- **No account needed.** Use it as a guest and everything Bardi saves stays on your computer. Sign in with Google only if you want a copy of your mirages on our server, up to 100 MB, or your chats on another computer. Videos and sounds are not in that copy yet. Backup is off until you turn it on, and you can delete it all from the app. See the [privacy notes](docs/PRIVACY.md).
- Your mirages are ordinary files in the `Bardi` folder in your home folder.

**[Download Bardi](https://github.com/AGhaith/bardi/releases/latest)**. Take the `.dmg` for a Mac with Apple silicon (M1 or newer), or the `.exe` for Windows. For an Intel Mac, [build it yourself](docs/ARCHITECTURE.md#the-desktop-app).

Bardi is not registered with Apple or Microsoft yet, so your computer warns you the first time:

- **Mac:** drag Bardi to Applications and open it. Close the warning, then go to **System Settings**, **Privacy & Security**, scroll down and choose **Open Anyway**.
- **Windows:** if a blue window appears, choose **More info**, then **Run anyway**.

## Good to know

- Slides are built for laptops and projectors. There is no phone layout: a phone shows the whole slide, small, and you tap to move on.
- The server only listens on your own computer.
- **Share a mirage** from the desktop app: open it, press **Share**, and send the link or show the round code. It opens in any browser, phones too.
- **Send a mirage as a file** from the desktop app: **Share**, then **Save as a file**. A `.bardi` file holds the slides, pictures, videos and your notes. A double-click opens it in Bardi, where you can watch it before you add it to your mirages.
- **Open a PowerPoint file** in the desktop app: press **Open PowerPoint** on the first page, or drop a `.pptx` file there. Bardi makes a mirage with every text, picture, shape and table where you put it, on its own background, and with your notes. It lists by slide what could not come along, such as charts, videos and animations. Your file stays as it is.
- **The mirage store** in the desktop app has mirages other people made. Add one to yours, or use it as a reference. To offer your own, open it and press **Share**. A whole dune can go there too, from **Edit dune**: it gets one card, and people take all of it or only one mirage. A look of your own goes there from the **Looks** page.
- **Open mirages only from people you trust.** A mirage is a web page and can run code. The desktop app stops mirages from sending anything to the internet, and a `.bardi` file can reach nothing until you add it. Once added, a mirage could still change your other mirages.
- To put your mirages online, host the repo on any static site, such as GitHub Pages. Visitors get them ready to watch, and their edits stay in their own browser.
- **Keep mirages together in a dune**, for example those of one course. **New dune** on the first page of the desktop app makes one. A mirage is in one dune at a time; duplicate it to have it in another too.
- Your mirages live in `decks/`. If they are private, keep them in a private copy of this repo.

## Contributing

You do not need to know the code: a mirage on a topic you like is a good first contribution. [Your first mirage](docs/FIRST-MIRAGE.md) shows every step, and the [first tasks](https://github.com/AGhaith/bardi/labels/good%20first%20issue) are kept for people who are new. [CONTRIBUTING.md](CONTRIBUTING.md) has the rest. [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) explains how the code works.

### People who made Bardi better

- [@ahmeddshaban](https://github.com/ahmeddshaban): the chat and a second start on Windows, sharing long titles, the date field, and mirages that another program has open
- [@aaqilmohamedkt](https://github.com/aaqilmohamedkt): the slide check on every pull request, and Mac keys in the shortcuts

## License

[MIT](LICENSE). The bundled fonts, Archivo, Bricolage Grotesque, JetBrains Mono and Newsreader, use the [SIL Open Font License](engine/fonts/OFL.txt). The Earth and Moon maps in the Welcome mirage are made from images by NASA Earth Observatory and NASA's Scientific Visualization Studio. The working habits in [bardi.md](bardi.md) are adapted from two MIT-licensed skills: caveman (Copyright (c) 2026 Julius Brussee) and ponytail (Copyright (c) 2026 DietrichGebert).
