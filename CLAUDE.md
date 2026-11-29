# Vector Runner (working name)

Orison upstream: /home/shayan/vector-runner main

A small browser game: an original 2D endless runner in vector art. Work stays in this repository on
this machine. There is no GitHub remote, and nothing is pushed anywhere.

## Play, serve, test

- Play: open `index.html` from disk (double-click it, or drag it into a browser). Two modes:
  Normal, which speeds up, and Ink Rush, at top speed from the start; each keeps its own best. On
  the start and game-over cards, Left/Right picks the mode and Space or Up starts it. In a run,
  Space or Up jumps, Down swaps shade, M mutes. On touch, tap a mode's name to start it (or tap
  anywhere for the picked one), then tap the left half to jump and the right half to swap.
- On a phone: copy the folder to the phone and open `index.html`, or serve it once from the laptop:
  run `python3 -m http.server` in this folder, then open the laptop's address on port 8000 from the
  phone's browser on the home network.
- Tests: `node --test` runs `test/*.test.js` (Node's built-in runner, nothing to install).

## Layout

- `index.html` loads two classic `<script>` tags (not ES modules, so it works when opened from disk).
- `src/game.js`: pure game logic, no DOM. `createGame(seed)`, `step(state, dt, input)` on a fixed
  timestep, `jump`, and a seeded `random`, so runs are reproducible and tests drive it in Node.
  It exports with `module.exports` under Node and sets `window.VectorRunner` in the page.
- `src/main.js`: canvas drawing and keys only; it reads the state and feeds input.
- No network: the page loads only its own two scripts, and no file names an outside address.
