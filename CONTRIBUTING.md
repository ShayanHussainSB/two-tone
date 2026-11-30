# Contributing to Two-Tone

Thanks for wanting to help. Bug reports, ideas and pull requests are all welcome.

## Run it

You need nothing but a browser. Clone the repository and open `apps/web/index.html`. The page
works straight from disk (`file://`), with no build step and no install.

To test on a phone on the same network, serve the folder:

```sh
npm run dev            # serves apps/web on http://localhost:3000
```

## Test it

The tests use Node's built-in runner, so there is nothing to install (Node 20 or newer):

```sh
npm test
```

## Ground rules

These keep the game what it is. A pull request that breaks one needs a good reason in its
description.

- **No build step, no dependencies.** Plain HTML, CSS and classic `<script>` tags, so the page keeps
  working when opened from disk. Example: a helper goes in `src/`, not in an npm package.
- **Pure black and white.** `#000` and `#fff` only, no grey, in the game and on the page.
- **No network.** The page loads only its own files. No analytics, fonts from a CDN or online scores.
- **Logic stays pure and tested.** Game rules live in `src/game.js` and page rules in `src/page.js`,
  with no DOM, so tests drive them in Node. Every new rule gets a test. Example: a new gate type
  needs a test that it is passable at top speed (see `test/fair.test.js`).
- **Fair at speed.** Every pattern must stay reactable at top speed: 0.25 s to react and 0.15 s
  between chained presses. The fairness test player enforces this.
- **Accessible.** Keyboard throughout, visible focus, labels for screen readers, and reduced motion
  respected.

## Pull requests

1. Fork, and branch from `main`.
2. Keep one change per pull request, with tests.
3. Use [Conventional Commits](https://www.conventionalcommits.org/) for messages, for example
   `feat: add a mirror gate` or `fix: keep the combo label clear of the Sound button`.
4. Fill in the pull request checklist. CI runs the tests on Node 20, 22 and 24.

By contributing you agree that your work is released under the [MIT License](LICENSE), and you
follow our [Code of Conduct](CODE_OF_CONDUCT.md).
