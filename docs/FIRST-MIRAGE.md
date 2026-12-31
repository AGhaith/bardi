# Your first mirage

A mirage is a slide deck that is a web page. This takes you from nothing to a pull request. You need [Git](https://git-scm.com), Python 3, a Chromium browser (Chrome, Edge, Brave) and a GitHub account. There is nothing else to install.

## 1. Take a task

Pick one from the [first tasks](https://github.com/AGhaith/bardi/labels/good%20first%20issue) and write "I'd like this one" under it. You can start straight away.

## 2. Get Bardi

Press **Fork** at the top of the [project page](https://github.com/AGhaith/bardi), then, with your own name in the address:

```bash
git clone https://github.com/YOUR-NAME/bardi.git
cd bardi
git switch -c my-mirage
python3 serve.py
```

On Windows, start the server with `start.bat` instead. The menu opens at http://127.0.0.1:8765. Look at **It’s only a dot** and **How a lock knows its key** first: they show what slides can do here.

## 3. Make it

**By hand.** Copy the [skeleton](../AGENTS.md#create-a-deck) into `decks/my-topic.html`. Each slide is a `<section class="slide">`. Ready-made parts, such as charts and tables, are in [Building blocks](../decks/blocks.html), and [AGENTS.md](../AGENTS.md#blocks) lists them.

**With a coding agent.** Open it in the `bardi` folder and write:

> Read AGENTS.md, then build a 6-slide mirage about how a bike stays up, for people who have never thought about it.

You are responsible for the result, so check its facts and look at every slide.

Then add it to `decks/list.js`, at the end:

```js
  {
    file: 'decks/my-topic.html',
    title: 'How a bike stays up',
    session: 'Example · by Your Name',
    about: 'One sentence on what it shows.',
    slides: 6,
    date: '2027-01-15',
  },
```

Reload the menu, and your mirage is there. Open it to move things and change words with the mouse. It saves by itself.

## 4. Check it

- Does every slide have one clear picture, big enough for the last row?
- Press `D`: does it look right in light and in dark?
- Run the [slide check](../AGENTS.md#check-your-work). Every slide should say `ok,0`.

## 5. Send it

```bash
git status
git add decks
git commit -m "Add a mirage about bikes"
git push -u origin my-mirage
```

If `git status` shows a mirage you only looked at, take it back with `git restore decks/its-name.html` before `git add`. GitHub answers the push with a link that opens the pull request. Add a screenshot or two.

Stuck? Send what you have as a **draft** pull request and ask there. Half a mirage is a good question.
