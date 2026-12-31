# Contributing to Bardi

Thanks for helping. You can write the code yourself or with an agent; either way, you are responsible for what you submit.

**New here?** [Your first mirage](docs/FIRST-MIRAGE.md) takes you from nothing to a pull request. Please follow the [code of conduct](CODE_OF_CONDUCT.md).

## Taking a task

- Pick one marked [good first issue](https://github.com/AGhaith/bardi/labels/good%20first%20issue) and comment "I'd like this one". The first to comment has it, and you can start straight away. If somebody has it already, take another, or ask for one.
- These tasks are for people from outside. The maintainer and the maintainer's coding agents leave them alone.
- Not sure? Open a draft pull request early. If a task has been silent for two weeks, somebody else may take it.
- We try to answer a pull request within a day. When yours is merged, your name goes into the [README](README.md#people-who-made-bardi-better), and into the release notes if the app changes.

## What we accept

- **Editor and tooling:** everything in `engine/`, `serve.py`, the menu, `AGENTS.md`, and the skill in `bardi.md`.
- **The README in your language**, as `docs/README.<language>.md`. Some languages have a [task](https://github.com/AGhaith/bardi/labels/translation); for another one, just open a pull request.
- **Translations of Bardi itself.** Neither of these exists yet, so open an issue before starting:
  - Right-to-left decks, so that Arabic slides lay out and animate correctly.
  - The menu and editor in other languages. Their text is currently written directly in `index.html` and `engine/kit.js`.
- **Example decks** that show something the current ones don't. See [below](#example-decks).

## Issue first, or straight to a pull request?

| Change | Do this |
| --- | --- |
| Typo, small bug fix, docs | Open a pull request |
| New feature, or a change to how something works | Open an issue and wait for agreement |
| New example deck | Take a [task](https://github.com/AGhaith/bardi/labels/mirage), or open an issue with your own topic |
| New dependency or build step | Please don't. Bardi has none on purpose. |

For a bug, include your browser, your operating system, the steps, and what you expected.

## Making a change

1. Fork the repo and create a branch from `main`.
2. Run `python3 serve.py` and open http://127.0.0.1:8765.
3. Read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the part you are changing.
4. Make one focused change. Match the code around it.
5. Run the checks below.
6. Open a pull request that says what changed and why. Link the issue if there is one, and add before and after screenshots for anything visible.

The editor saves into deck files as you test. Run `git status` before you commit and leave out changes you did not mean to make.

## Checks

Run `python3 tests/test_serve.py` if you changed `serve.py`, `node tests/editor.mjs` if you changed `engine/kit.js`, `node tests/marks.mjs` if you changed `service/report.js`, and `node tests/app.mjs` if you changed the chat or the menu in `app/ui` (the last three need `npm install --no-save playwright`; GitHub also runs them on every pull request). Everything else is checked by hand:

- [ ] The [slide check](AGENTS.md#check-your-work) reports `ok,0` for every slide in every deck you touched. If you changed a shared file, that means every deck.
- [ ] It looks right in both light and dark (`D`).
- [ ] Text contrast meets WCAG AA: 4.5:1 for normal text, 3:1 for large text.
- [ ] With reduced motion turned on in your system settings, everything is still readable.
- [ ] For editor changes: move something, edit text, undo, reorder a slide and reload. Then read the `git diff` of the deck to confirm nothing temporary was saved into it.
- [ ] For changes to saving or export: export a deck and open the file with the server stopped.

## Example decks

Follow [AGENTS.md](AGENTS.md) to build it, and add it to `decks/list.js` with `session: 'Example · by <your name>'`.

- Keep it under about 12 slides, and useful to someone outside your class or company.
- Use only text, images and data you have the right to share. Credit sources on the slide.
- Leave out private information and photos of people who have not agreed to it.
- Use the shared theme. Deck-specific styles go in the deck's own `<style>`.

## License

By contributing, you agree that your work is released under the [MIT license](LICENSE).
