# Product

<!-- impeccable:product-schema 1 -->

Facts marked *(inferred)* come from the task brief and the repository, not from an interview: the
seat that wrote this had no one at the keyboard to ask.

## Platform

web

## Users

- The owner, and *(inferred)* the people around them: friends and family playing short runs on the
  same laptop or phone and chasing each other on that device's score table.
- Played on laptops (keyboard) and phones (touch, portrait included), in short sessions.

## Product Purpose

Two-Tone is an original 2D endless runner in vector ink. The owner's ask: "make this game
interesting, harder, a good webpage with all highscores and stuff… everything has to be production
ready and perfect." Success is a page people return to for one more run and one more line on the
table.

## Positioning

The runner is an ink blot that swaps its own shade, black to white, to pass gates of its shade.
Rocks still need a jump. Nothing in Chrome's runner, or most runners, passes a wall by changing
yourself.

## Operating Context

- Open `index.html` from disk, or serve the folder once over the home network to a phone.
- Keyboard: Space or Up jumps, Down swaps shade, M mutes. Touch: tap the left half to jump, the
  right half to swap.
- Two modes: Normal, which speeds up, and Ink Rush, at top speed from the start; each keeps its own
  best on the device. The title page starts either one: "Reel one: Normal" or "Reel two: Ink Rush".

## Capabilities and Constraints

- Vanilla JS, two classic `<script>` tags, no ES modules, no build step, works from `file://`.
- `src/game.js` is pure logic (seeded, fixed timestep, tested under `node --test`); `src/main.js`
  draws on canvas and reads input.
- Nothing fetched from the network; no file names an outside address. Scores, stats and settings
  live on the device (localStorage, which may be blocked: the game must play on without it).
- Terms: rock, gate, half gate, flicker gate, ink splash (0.1 s after a swap, any gate is a wall),
  close call, combo, shade.
- The page needs: title, a start per mode, sound and reduced-motion settings, a top-10 per mode
  with three-letter initials, score and date, personal stats (runs played, best combo, gates
  passed), a short how-to with small animated diagrams.
- Production bar: no console errors, 60 fps on a mid-range phone, current Chrome, Firefox, Safari
  and iOS 15+, first paint under a second, no layout shift, tests for every rule.

## Brand Commitments

- Name: Two-Tone. Character: an ink blot with two white eyes that wobbles as it runs.
- The game is pure black and pure white, no grey: ink strokes, hatching, a paper-white sky. The
  owner left out stretches where the paper turns black. A page direction frames this identity; it
  changes the game's own look only with a stated reason.
- Sounds are short tones made in the browser: a dry click to jump, a two-note toggle on a swap, a
  scratchy burst on a hit, a brush-swish every 100 points.

## Evidence on Hand

- The running game (`index.html`, `src/`), concept sketches in `concepts/`.
- No real score history exists: any table shown in a mock is example data and says so.

## Product Principles

1. The game is the hero; the page exists to get people into a run and back again.
2. Black ink on white paper, held strictly.
3. Fair and readable at speed, on a phone in portrait as well as a laptop.
4. Works offline from a file, on old and new browsers alike.

## Accessibility & Inclusion

Keyboard throughout, visible focus, strong contrast, screen-reader labels, and reduced motion
respected (a setting on the page as well as the OS preference).
