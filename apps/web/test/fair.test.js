// Fair: a person with 0.25 s to react and 0.15 s between presses can clear it (test/player.js).
const test = require('node:test');
const assert = require('node:assert');
const G = require('../src/game.js');
const { play, GAP } = require('./player.js');
const { createGame, step, TICK } = G;

// The track at top speed with nothing on it; the seed picks the shade order of what is placed.
// Normal gets there at 60 s; Ink Rush is there from the start.
function topSpeed(seed, mode = 'normal') {
  const s = createGame(seed, mode);
  s.nextSpawnX = Infinity;
  if (mode === 'normal') s.time = 60;
  step(s, TICK, {});
  assert.strictEqual(s.speed, G.MAX_SPEED);
  return s;
}

const gate = (shade, x) => ({ kind: 'gate', shade, x, w: 24, h: Infinity });
const other = (shade) => (shade === 'black' ? 'white' : 'black');

for (const mode of G.MODES) {
test(`${mode}: the fair player clears every pattern at top speed, in both shade orders`, () => {
  for (const p of G.PATTERNS) {
    for (let seed = 1; seed <= 4; seed++) {
      const s = topSpeed(seed, mode);
      G.placePattern(s, p, s.x + G.SPAWN_AHEAD);
      const end = Math.max(...s.obstacles.map((o) => o.x + o.w));
      const why = play(s, 5);
      assert.strictEqual(why, null, `"${p.name}" (seed ${seed}): ${why}`);
      assert.ok(s.x - G.HALF_W > end, `"${p.name}" was run past`);
    }
  }
});

test(`${mode}: the fair player clears every pair of patterns back to back at the tightest spacing`, () => {
  for (const p of G.PATTERNS) {
    for (const q of G.PATTERNS) {
      for (let seed = 1; seed <= 4; seed++) {
        const s = topSpeed(seed, mode);
        const last = G.placePattern(s, p, s.x + G.SPAWN_AHEAD);
        G.placePattern(s, q, last + 0.9 * s.speed); // the spawner's least breathing room
        const end = Math.max(...s.obstacles.map((o) => o.x + o.w));
        const why = play(s, 6);
        assert.strictEqual(why, null, `"${p.name}" then "${q.name}" (seed ${seed}): ${why}`);
        assert.ok(s.x - G.HALF_W > end, `"${p.name}" then "${q.name}" was run past`);
      }
    }
  }
});
}

// Whole Ink Rush runs are in rush.test.js, so they run alongside these.

test('the fair player lasts whole Normal runs: 50 seeds, 120 s each', () => {
  for (let seed = 1; seed <= 50; seed++) {
    const s = createGame(seed);
    const why = play(s, 120);
    assert.strictEqual(why, null, `seed ${seed}: ${why}`);
    assert.ok(s.time > 120 - TICK, `seed ${seed} ran ${s.time} s`);
  }
});

// Teeth: what no person could clear, it can't either; just inside the limit, it can.
// Squeezed on a copy, so the failure must also name the pattern it happened in.
test('the fair player fails a gate pair 0.15 s apart, and names the pattern', () => {
  const pair = G.PATTERNS.find((p) => p.name === 'gate pair');
  for (const [apart, fails] of [[0.15, true], [0.2, false]]) {
    const s = topSpeed(1);
    G.placePattern(s, { ...pair, items: [pair.items[0], ['gate', apart, 'b']] }, s.x + G.SPAWN_AHEAD);
    const why = play(s, 4);
    assert.strictEqual(why !== null, fails, `gates ${apart} s apart: ${why}`);
    if (fails) assert.match(why, /\("gate pair"\)$/);
  }
});

// The gate pair above fails whatever the press gap (0.15 s is shorter than the splash plus the
// runner's width), so this set pins the gap: it clears only with two presses under 0.15 s apart.
test('the fair player presses at least 0.15 s apart', () => {
  assert.strictEqual(GAP, 0.15);
  for (const [gap, fails] of [[undefined, true], [0.1, false]]) { // undefined: the player's own gap
    const s = topSpeed(1);
    const x = s.x + G.SPAWN_AHEAD;
    const v = s.speed;
    const o = other(s.shade);
    s.obstacles.push(gate(s.shade, x), { kind: 'half', top: o, bottom: s.shade, x: x + 0.1 * v, w: 24, h: 50 },
      { kind: 'rock', x: x + 0.25 * v, w: 30, h: 30 }, gate(o, x + 0.38 * v));
    assert.strictEqual(play(s, 3, { gap }) !== null, fails, `pressing ${gap ?? GAP} s apart`);
  }
});

test('the fair player fails a gate that needs a swap and arrives 0.3 s after it shows', () => {
  for (const [after, fails] of [[0.3, true], [0.4, false]]) {
    const s = topSpeed(1);
    // Inside the view at once, so it shows now; the runner's front reaches it `after` s later.
    s.obstacles.push(gate(other(s.shade), s.x + G.HALF_W + after * s.speed + 1));
    assert.ok(s.obstacles[0].x - s.x <= G.VIEW_AHEAD);
    assert.strictEqual(play(s, 2) !== null, fails, `a gate arriving ${after} s after it shows`);
  }
});
