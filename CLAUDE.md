# Vector Runner (working name)

Orison upstream: /home/shayan/vector-runner main

A small browser game: an original 2D endless runner in vector art. Work stays in this repository on
this machine. There is no GitHub remote, and nothing is pushed anywhere.

## Play, serve, test

- Play: open `index.html` from disk (double-click it, or drag it into a browser). The page is a
  silent-film theatre with one screen at a time: the Title (two reels to start, How to play, The
  Cast, Sound and Motion), How to play and The Cast (placeholders for now), and Play, the game on
  its lit screen with a game-over card. Two modes: Normal ("Reel one"), which speeds up, and Ink
  Rush ("Reel two"), at top speed from the start; each keeps its own best. In a run, Space or Up
  jumps, Down swaps shade; on touch, tap the screen's left half to jump and its right half to swap.
  After a run, Retry (Space, Up, a tap or the button) runs the same reel again. M mutes anywhere;
  Esc or Back returns to the title, and a run left that way is scored. Motion follows the device's
  reduce-motion setting unless the page's Motion button overrides it.
- On a phone: copy the folder to the phone and open `index.html`, or serve it once from the laptop:
  run `python3 -m http.server` in this folder, then open the laptop's address on port 8000 from the
  phone's browser on the home network.
- Tests: `node --test` runs `test/*.test.js` (Node's built-in runner, nothing to install).

## Layout

- `index.html` is the whole page: its screens, and its CSS inline (no stylesheet file: one fewer
  render-blocking request on a phone). It loads four classic `<script>` tags (not ES modules, so it
  works when opened from disk): `game.js`, `page.js`, `main.js`, `screens.js`.
- `src/game.js`: pure game logic, no DOM. `createGame(seed, mode)`, `step(state, dt, input)` on a
  fixed timestep, `jump`, and a seeded `random`, so runs are reproducible and tests drive it in
  Node. It exports with `module.exports` under Node and sets `window.VectorRunner` in the page.
- `src/page.js`: the page's rules, pure, no DOM: settings and storage, which screens are menus, how
  one screen gives way to the next. `module.exports` under Node, `window.TwoTonePage` in the page.
- `src/main.js`: canvas drawing, game keys and taps, sounds, the Sound button and M. The page drives
  it through `window.TwoToneGame`: `start(mode)`, `retry()`, `stop()`, `onStart`, `onOver`. Its keys
  and taps reach the game only while Play shows.
- `src/screens.js`: the DOM wiring: screens, heading focus, Esc and Back, the reels, the game-over
  card and the Motion button. It reads and writes the device only through `page.js`.
- `fonts/`: Limelight and Libre Baskerville (latin, woff2), with their licence in `fonts/OFL.txt`.
- No network: the page loads only its own files (`index.html`, the four scripts, the two fonts), and
  no file the page loads names an outside address.
