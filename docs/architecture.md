# Architecture

Two-Tone is a static page: one HTML file, five classic scripts, two fonts. There is no build step,
no framework, no dependency and no server. It works opened straight from disk (`file://`) as well
as served.

## Layout

```
apps/web/
  index.html        every screen, with its CSS inline (one fewer render-blocking request on a phone)
  src/game.js       the game's rules: pure, no DOM, seeded and on a fixed timestep
  src/page.js       the page's rules: settings, storage, score tables, which screen follows which
  src/main.js       canvas drawing, keys and taps, Web Audio tones, the Sound button
  src/screens.js    DOM wiring: screens, focus, Esc and Back, the reels, game over, initials
  src/diagrams.js   the six looping How to play scenes, drawn with the game's own shapes
  fonts/            Limelight and Libre Baskerville, latin subset, woff2, with their licence
  test/             Node's built-in test runner; one file per area
```

## Why it is built this way

- **Classic `<script>` tags, not ES modules.** A module import fails from `file://` in most
  browsers, and the game must work from a downloaded folder. Each script attaches one global
  (`window.VectorRunner`, `window.TwoTonePage`, `window.TwoToneGame`) and also exports with
  `module.exports` under Node, so the tests load the same file the page does.
- **Pure rules, tested in Node.** `game.js` and `page.js` never touch the DOM. `createGame(seed,
  mode)` and `step(state, dt, input)` run at a fixed 1/60 s timestep with a seeded random, so a run
  is reproducible and a test can play a whole run in milliseconds.
- **A fairness test player.** `test/player.js` plays every pattern the game can serve, at top
  speed, with human limits: 0.25 s to react and 0.15 s between chained presses. A pattern it can't
  clear fails the suite, so no change can make the game unfair without a red test.
- **Storage that may be blocked.** Scores, stats and settings live in `localStorage`, read and
  written through `page.js` inside `try`/`catch`. In a private window, or with storage blocked, the
  game plays on and keeps the tables in memory for the visit.
- **No network.** The page loads only its own files. A test fails if any file names an outside
  address, and the deployed page sends a Content-Security-Policy with `connect-src 'none'`.

## The numbers that tune it

All in `src/game.js`:

| Constant | Value | Meaning |
|---|---|---|
| `START_SPEED` | 360 px/s | Normal's starting speed |
| `MAX_SPEED` | 780 px/s | top speed; Ink Rush runs at it from the start |
| `MULTI_UNLOCK` | 15 s | when patterns needing a jump and a swap begin |
| `SPLASH` | 0.1 s | after a swap, any gate is a wall |
| `CLOSE_TIME` | 0.25 s | a swap this close to a gate of its shade is a close call |
| `CLOSE_BONUS` | 10 | points per close call, times its place in the combo |
| `COMBO_MAX` | 4 | the combo multiplier's cap |
| `FLICKER_SETTLE` | 0.5 s | a flicker gate shows its final shade this far out |

## Tests

```sh
npm test            # from the repository root, or `node --test` in apps/web
```

The suite covers the rules, the fairness player, the page's rules and storage, the screens through
a fake DOM, the look (pure black and white, no CSS newer than Safari 15, no clip that breaks
clicks) and that nothing names an outside address.
