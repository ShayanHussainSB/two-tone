// Ink Rush: createGame(seed, 'rush') runs at top speed from the first tick, with every pattern open.
// Its own file so its whole runs go alongside fair.test.js's, keeping node --test quick.
const test = require('node:test');
const assert = require('node:assert');
const G = require('../src/game.js');
const { play } = require('./player.js');
const { createGame, step, TICK, MAX_SPEED } = G;

test('the modes: Normal is the default and unchanged, Rush is named', () => {
  assert.deepStrictEqual(G.MODES, ['normal', 'rush']);
  assert.strictEqual(createGame(1).mode, 'normal');
  assert.strictEqual(createGame(1, 'rush').mode, 'rush');
  assert.strictEqual(createGame(1, 'nonsense').mode, 'normal');
  // Normal from either call, tick for tick on today's curve, obstacles and all.
  const a = createGame(7);
  const b = createGame(7, 'normal');
  assert.deepStrictEqual(a, b);
  while (a.time < 70) {
    step(a, TICK, {});
    step(b, TICK, {});
    a.over = b.over = false; // keep the track coming without a player
    assert.strictEqual(a.speed, G.speedAt(a.time));
  }
  assert.deepStrictEqual(a, b);
});

test('Rush runs at exactly 780 px/s on every tick of a 90 s run', () => {
  assert.strictEqual(MAX_SPEED, 780);
  const s = createGame(1, 'rush');
  assert.strictEqual(s.speed, MAX_SPEED, 'before the first tick');
  let ticks = 0;
  while (s.time < 90 - TICK / 2) {
    const x = s.x;
    step(s, TICK, {});
    s.over = false; // the speed rule holds whatever is hit; the fair runs below play it for real
    ticks++;
    assert.strictEqual(s.speed, MAX_SPEED, `at ${s.time.toFixed(2)} s`);
    assert.ok(Math.abs(s.x - x - MAX_SPEED * TICK) < 1e-6, `moved ${s.x - x} px at ${s.time.toFixed(2)} s`);
  }
  assert.strictEqual(ticks, 90 * 60);
});

// The pattern each new group belongs to, read off its kinds in order (as test/player.js does).
function patternsPlaced(mode, seed, seconds) {
  const s = createGame(seed, mode);
  const names = [];
  while (s.time < seconds) {
    step(s, TICK, {});
    const kinds = new Map();
    for (const o of s.obstacles) kinds.set(o.group, (kinds.get(o.group) || []).concat(o.flicker ? 'flicker' : o.kind));
    for (const k of kinds.values()) names.push(G.PATTERNS.find((p) => p.items.map((i) => i[0]).join() === k.join()).name);
    s.obstacles = []; // each pattern is read the tick it is placed, then cleared so nothing hits
  }
  return names;
}

test('Rush draws from the full pool in its first seconds; Normal holds back its later patterns', () => {
  const rush = new Set();
  const normal = new Set();
  for (let seed = 1; seed <= 100; seed++) {
    const first = patternsPlaced('rush', seed, 5);
    assert.ok(first.length >= 2, `seed ${seed}: ${first.length} patterns in 5 s`);
    first.forEach((n) => rush.add(n));
    patternsPlaced('normal', seed, 5).forEach((n) => normal.add(n));
  }
  assert.deepStrictEqual([...rush].sort(), G.PATTERNS.map((p) => p.name).sort(), 'every pattern within 5 s');
  for (const p of G.PATTERNS) if (p.unlock > 5) assert.ok(!normal.has(p.name), `Normal met "${p.name}" early`);
});

test('the fair player lasts whole Rush runs: 50 seeds, 90 s each', () => {
  for (let seed = 1; seed <= 50; seed++) {
    const s = createGame(seed, 'rush');
    const why = play(s, 90);
    assert.strictEqual(why, null, `seed ${seed}: ${why}`);
    assert.ok(s.time > 90 - TICK, `seed ${seed} ran ${s.time} s`);
    assert.strictEqual(s.speed, MAX_SPEED);
  }
});
