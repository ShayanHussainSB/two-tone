// A fair test player: it plays as a person could, not as the code could.
// - Sees an obstacle REACT s after its front first comes within VIEW_AHEAD of the runner (when
//   main.js draws it), and never reads one before that. A flicker gate's position is known then
//   too, but its shade only REACT s after it settles (G.blinking turns false).
// - Presses at least GAP s apart (a test may pass a smaller gap), jump or swap, mid-air too.
// - Plans: each tick, a depth-first search over a copy of the game holding only the obstacles it
//   knows, for a press schedule that clears them all; it takes that schedule's first press and plans
//   again next tick. Fewest presses first, then earliest, so it never presses for nothing.
const G = require('../src/game.js');
const { TICK, HALF_W, VIEW_AHEAD, step } = G;

const REACT = 0.25;
const GAP = 0.15;
const GRID = 2; // the search may press only every GRID ticks from now, to keep node --test quick

// The game GRID ticks on from c, pressing `press` ('jump', 'swap' or null) on the first tick.
// Obstacles are shared between copies: a tick only marks them touched, which no hit depends on.
function advance(c, press) {
  const n = { ...c };
  step(n, TICK, press ? { [press]: true } : {});
  for (let i = 1; i < GRID && !n.over; i++) step(n, TICK, {});
  return n;
}

// The presses worth trying from c, earliest first: none if the gap (in ticks) isn't up or the
// budget is spent.
function presses(c, since, budget, gap) {
  const out = [];
  if (since >= gap && budget > 0) {
    out.push('swap');
    if (c.onGround) out.push('jump'); // a jump press in the air does nothing
  }
  out.push(null);
  return out;
}

// Can c clear everything up to `end` with at most `budget` more presses? `since` is ticks since the
// last press; `memo` holds the states already found hopeless.
function clears(c, end, since, budget, gap, depth, memo) {
  if (c.over) return false;
  if (c.x - HALF_W > end) return true;
  const key = `${depth} ${c.y} ${c.vy} ${c.shade} ${c.splash} ${Math.min(since, gap)} ${budget}`;
  if (memo.has(key)) return false;
  for (const p of presses(c, since, budget, gap)) {
    if (clears(advance(c, p), end, p ? GRID : since + GRID, budget - (p ? 1 : 0), gap, depth + 1, memo)) return true;
  }
  memo.add(key);
  return false;
}

// The press to make now (or null) for a schedule clearing `known`; undefined if there is none.
// The gates in `unsure` (flicker gates whose shade it doesn't know yet) could be either shade, so the
// press must start a clearing schedule for every shade they could turn out to be.
function choose(s, known, unsure, since, gap) {
  const roots = [];
  for (let m = 0; m < 1 << unsure.length; m++) {
    roots.push({ ...s, nextSpawnX: Infinity, obstacles: known.map((o) => {
      const i = unsure.indexOf(o);
      return i < 0 ? { ...o } : { ...o, shade: (m >> i) & 1 ? 'white' : 'black' };
    }) });
  }
  const end = Math.max(...known.map((o) => o.x + o.w));
  const memos = roots.map(() => new Set());
  for (let budget = 0; budget <= 2 * known.length; budget++) {
    for (const p of presses(s, since, budget, gap)) {
      if (roots.every((r, i) => clears(advance(r, p), end, p ? GRID : since + GRID, budget - (p ? 1 : 0),
        gap, 1, memos[i]))) return p;
    }
  }
  return undefined;
}

// The patterns the obstacles in `at` belong to, in track order, e.g. ' ("rock" then "gate pair")'.
// A pattern is told by its kinds in order (no two patterns share them); `seen` holds every obstacle
// so far, since the first items of a pattern may have left the state already.
function patterns(at, seen) {
  const groups = [...new Set(at.map((o) => o.group))].filter((g) => g !== undefined);
  const names = groups.map((g) => {
    const kinds = [...seen].filter((o) => o.group === g).sort((a, b) => a.x - b.x).map((o) => (o.flicker ? 'flicker' : o.kind)).join();
    const p = G.PATTERNS.find((q) => q.items.map((i) => i[0]).join() === kinds);
    return `"${p ? p.name : kinds}"`;
  });
  return names.length ? ` (${names.join(' then ')})` : '';
}

// Plays s for `seconds`, pressing at least `gap` s apart. Returns null if it got through, else what
// stopped it, when, and in which patterns.
function play(s, seconds, { gap = GAP } = {}) {
  const gapTicks = Math.round(gap / TICK);
  const shown = new Map(); // obstacle -> time it was first drawn
  const settled = new Map(); // flicker gate -> time it first showed its final shade
  let since = gapTicks;
  const end = s.time + seconds - TICK / 2;
  while (s.time < end) {
    for (const o of s.obstacles) {
      if (!shown.has(o) && o.x - s.x <= VIEW_AHEAD) shown.set(o, s.time);
      if (o.flicker && !settled.has(o) && !G.blinking(s, o)) settled.set(o, s.time);
    }
    const seen = (m, o) => m.has(o) && s.time - m.get(o) >= REACT - 1e-9;
    const known = s.obstacles.filter((o) => seen(shown, o) && o.x + o.w > s.x - HALF_W);
    const unsure = known.filter((o) => o.flicker && !seen(settled, o));
    const where = () => patterns(known, new Set([...shown.keys(), ...s.obstacles]));
    let press = null;
    if (known.length) {
      press = choose(s, known, unsure, since, gapTicks);
      if (press === undefined) return `no press schedule clears what it knows at ${s.time.toFixed(2)} s${where()}`;
    }
    step(s, TICK, press ? { [press]: true } : {});
    since = press ? 1 : since + 1;
    if (s.over) return `hit at ${s.time.toFixed(2)} s${where()}`;
  }
  return null;
}

module.exports = { play, REACT, GAP };
