const test = require('node:test');
const assert = require('node:assert');
const G = require('../src/game.js');
const { createGame, step, TICK } = G;

// A track with nothing on it: the spawner never reaches its next pattern.
function emptyTrack(seed) {
  const s = createGame(seed);
  s.nextSpawnX = Infinity;
  return s;
}

function runFor(s, seconds, play) {
  const end = s.time + seconds - TICK / 2;
  while (s.time < end && !s.over) step(s, TICK, play ? play(s) : {});
  return s;
}

// A plain player: be the shade of the next gate not yet passed, and jump a rock 0.1 s before it.
function bot(s) {
  const ahead = s.obstacles.filter((o) => o.x + o.w > s.x - G.HALF_W).sort((a, b) => a.x - b.x);
  const gate = ahead.find((o) => o.kind === 'gate');
  const rock = ahead.find((o) => o.kind === 'rock');
  return {
    swap: !!gate && gate.shade !== s.shade,
    jump: !!rock && s.onGround && rock.x - (s.x + G.HALF_W) <= s.speed * 0.1,
  };
}

// The moves a placed pattern can't be passed without: a rock needs a jump, gates of both shades a swap.
function needsJumpAndSwap(obstacles) {
  const shades = new Set(obstacles.filter((o) => o.kind === 'gate').map((o) => o.shade));
  return obstacles.some((o) => o.kind === 'rock') && shades.size === 2;
}

test('score grows with distance', () => {
  const s = emptyTrack(1);
  assert.strictEqual(s.score, 0);
  let lastX = s.x;
  let lastScore = s.score;
  for (let i = 0; i < 10; i++) {
    runFor(s, 1);
    assert.ok(s.x > lastX && s.score > lastScore, `at ${s.time.toFixed(1)} s: score ${s.score}`);
    lastX = s.x;
    lastScore = s.score;
  }
});

test('a hit on a rock ends the run and a jump over it does not', () => {
  const rock = (s) => s.obstacles.push({ kind: 'rock', x: s.x + 200, w: 30, h: 30 });

  const hit = emptyTrack(1);
  rock(hit);
  runFor(hit, 2);
  assert.strictEqual(hit.over, true);
  const frozen = { x: hit.x, score: hit.score };
  runFor(hit, 1);
  assert.deepStrictEqual({ x: hit.x, score: hit.score }, frozen, 'nothing moves after game over');

  const clean = emptyTrack(1);
  rock(clean);
  runFor(clean, 2, bot);
  assert.strictEqual(clean.over, false);
  assert.ok(clean.x > 400, 'it ran past the rock');
});

test('a gate stops the other shade and lets its own shade through, swapped mid-air too', () => {
  const gate = (s, shade) => s.obstacles.push({ kind: 'gate', shade, x: s.x + 200, w: 24, h: Infinity });

  const wall = emptyTrack(1);
  gate(wall, 'white');
  runFor(wall, 2);
  assert.strictEqual(wall.over, true, 'a black runner hits a white gate');

  const own = emptyTrack(1);
  gate(own, 'black');
  runFor(own, 2);
  assert.strictEqual(own.over, false, 'a black runner passes a black gate');

  const air = emptyTrack(1);
  gate(air, 'white');
  step(air, TICK, { jump: true });
  step(air, TICK, { swap: true });
  assert.strictEqual(air.onGround, false);
  assert.strictEqual(air.shade, 'white');
  runFor(air, 2);
  assert.strictEqual(air.over, false, 'swapped in the air, it passes the white gate');
});

test('the speed is rising by 3 s', () => {
  const s = emptyTrack(1);
  const start = s.speed;
  runFor(s, 3);
  assert.ok(s.speed > start, `${start} -> ${s.speed}`);
});

test('top speed comes at 60 s: not before 55 s, reached by 65 s', () => {
  const s = emptyTrack(1);
  runFor(s, 55);
  assert.ok(s.speed < G.MAX_SPEED, `at 55 s: ${s.speed}`);
  runFor(s, 10);
  assert.strictEqual(s.speed, G.MAX_SPEED, `at 65 s: ${s.speed}`);
  assert.ok(G.MAX_SPEED / G.START_SPEED >= 13 / 6, 'it speeds up at least as much as Chrome');
});

test('jump-and-swap patterns unlock by 20 s, and every one of 100 seeds meets one before 30 s', () => {
  const multi = G.PATTERNS.filter((p) => needsJumpAndSwap(
    p.items.map(([kind, , shade]) => ({ kind, shade }))));
  assert.ok(multi.length > 0 && multi.some((p) => p.unlock <= 20));

  for (let seed = 1; seed <= 100; seed++) {
    const s = createGame(seed);
    const groups = new Map();
    let met = false;
    while (s.time < 30 && !met) {
      step(s, TICK, bot(s));
      assert.strictEqual(s.over, false, `seed ${seed} died at ${s.time.toFixed(2)} s`);
      for (const o of s.obstacles) {
        if (!groups.has(o.group)) groups.set(o.group, []);
        if (!groups.get(o.group).includes(o)) groups.get(o.group).push(o);
      }
      met = [...groups.values()].some(needsJumpAndSwap);
    }
    assert.ok(met, `seed ${seed}: no jump-and-swap pattern before 30 s`);
  }
});

test('every pattern is clearable at top speed', () => {
  for (const p of G.PATTERNS) {
    for (let seed = 1; seed <= 4; seed++) { // both shade orders
      const s = emptyTrack(seed);
      s.time = 60;
      step(s, TICK, {});
      assert.strictEqual(s.speed, G.MAX_SPEED);
      G.placePattern(s, p, s.x + G.SPAWN_AHEAD);
      const end = Math.max(...s.obstacles.map((o) => o.x + o.w));
      runFor(s, 5, bot);
      assert.strictEqual(s.over, false, `"${p.name}" (seed ${seed}) hit at top speed`);
      assert.ok(s.x - G.HALF_W > end, `"${p.name}" was run past`);
    }
  }
});

test('whole runs stay clearable: a plain player lasts 90 s on 20 seeds', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const s = runFor(createGame(seed * 7919), 90, bot);
    assert.strictEqual(s.over, false, `seed ${seed} died at ${s.time.toFixed(2)} s`);
    assert.strictEqual(s.speed, G.MAX_SPEED);
  }
});
