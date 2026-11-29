// Flicker gates: a gate that blinks black/white as it comes in, then settles on its final shade
// 0.5 s of travel out. The blink is only drawn: hits and close calls use the final shade.
const test = require('node:test');
const assert = require('node:assert');
const G = require('../src/game.js');
const { play, REACT } = require('./player.js');
const { createGame, step, TICK, shownShade, blinking } = G;

const LONE = G.PATTERNS.find((p) => p.name === 'flicker gate');
const flickers = G.PATTERNS.filter((p) => p.items.some((i) => i[0] === 'flicker'));
const front = (s, o) => o.x - (s.x + G.HALF_W); // px from the runner's front to the gate

// An empty track at the speed of `time` s into a Normal run (or Ink Rush's).
function track(seed, mode = 'normal', time = 60) {
  const s = createGame(seed, mode);
  s.nextSpawnX = Infinity;
  if (mode === 'normal') s.time = time;
  step(s, TICK, {});
  return s;
}

// Each flicker gate's shown shade on every tick of a run, from the tick it is placed until the
// runner reaches it. Hits are ignored, so the track keeps coming without a player.
function watch(mode, seed, seconds) {
  const s = createGame(seed, mode);
  const seen = new Map(); // gate -> [{ time, shade, blinking, inView, front, speed }]
  while (s.time < seconds) {
    step(s, TICK, {});
    s.over = false;
    for (const o of s.obstacles) {
      if (!o.flicker || front(s, o) < 0) continue;
      if (!seen.has(o)) seen.set(o, []);
      seen.get(o).push({ time: s.time, shade: shownShade(s, o), blinking: blinking(s, o),
        inView: o.x - s.x <= G.VIEW_AHEAD, front: front(s, o), speed: s.speed });
    }
  }
  return seen;
}
const runs = [];
for (let seed = 1; seed <= 10; seed++) runs.push(['normal', seed, watch('normal', seed, 90)], ['rush', seed, watch('rush', seed, 60)]);

test('flicker patterns exist, and a flicker gate is a gate with a final shade fixed when placed', () => {
  assert.ok(flickers.length >= 2, flickers.map((p) => p.name).join());
  const s = track(1);
  G.placePattern(s, LONE, s.x + G.SPAWN_AHEAD);
  const [o] = s.obstacles;
  assert.strictEqual(o.kind, 'gate');
  assert.strictEqual(o.flicker, true);
  assert.ok(o.shade === 'black' || o.shade === 'white');
});

test("it's placed while still blinking", () => {
  let n = 0;
  for (const [mode, seed, seen] of runs) {
    for (const ticks of seen.values()) {
      n++;
      assert.ok(ticks[0].blinking, `${mode} seed ${seed}: placed at ${ticks[0].front} px, already settled`);
      assert.ok(!ticks[0].inView, `${mode} seed ${seed}: placed in view`);
    }
  }
  assert.ok(n > 50, `${n} flicker gates seen`);
});

test('its shown shade changes at least once in view at top speed', () => {
  for (const mode of G.MODES) {
    for (let seed = 1; seed <= 4; seed++) {
      const s = track(seed, mode);
      assert.strictEqual(s.speed, G.MAX_SPEED);
      G.placePattern(s, LONE, s.x + G.SPAWN_AHEAD);
      const o = s.obstacles[0];
      const shades = [];
      let blinkTicks = 0;
      while (front(s, o) > 0) {
        if (o.x - s.x <= G.VIEW_AHEAD) {
          shades.push(shownShade(s, o));
          if (blinking(s, o)) blinkTicks++;
        }
        step(s, TICK, {});
        s.over = false;
      }
      const changes = shades.filter((sh, i) => i > 0 && sh !== shades[i - 1]).length;
      assert.ok(changes >= 1, `${mode} seed ${seed}: ${changes} changes in view`);
      assert.strictEqual(shades[shades.length - 1], o.shade);
      // The brief's numbers: it blinks about 0.37 s of the 0.87 s it is in view.
      assert.ok(Math.abs(shades.length * TICK - 0.87) < 0.03, `${shades.length * TICK} s in view`);
      assert.ok(blinkTicks * TICK > 0.3 && blinkTicks * TICK < 0.4, `${blinkTicks * TICK} s blinking in view`);
    }
  }
});

// The photosensitivity cap: at least 1/6 s per shade, so at most 6 changes (3 flashes) a second.
test('it changes at most 6 times in any 1 s', () => {
  assert.ok(G.FLICKER_HOLD >= 1 / 6);
  for (const [mode, seed, seen] of runs) {
    for (const ticks of seen.values()) {
      const changes = ticks.filter((t, i) => i > 0 && t.shade !== ticks[i - 1].shade).map((t) => t.time);
      for (let i = 0; i + 6 < changes.length; i++) {
        assert.ok(changes[i + 6] - changes[i] >= 1 - 1e-9, `${mode} seed ${seed}: 7 changes in ${changes[i + 6] - changes[i]} s`);
      }
      for (let i = 1; i < changes.length; i++) {
        assert.ok(changes[i] - changes[i - 1] >= 1 / 6 - 1e-9, `${mode} seed ${seed}: a shade held ${changes[i] - changes[i - 1]} s`);
      }
    }
  }
});

test("it shows its final shade whenever the runner's front is within 0.5 s of travel, at every speed", () => {
  const speeds = new Set();
  const check = (where, t, o) => {
    speeds.add(Math.round(t.speed));
    if (t.front <= 0.5 * t.speed) {
      assert.strictEqual(t.shade, o.shade, `${where}: blinking ${t.front} px out at ${t.speed} px/s`);
      assert.strictEqual(t.blinking, false);
    }
  };
  for (const [mode, seed, seen] of runs) for (const [o, ticks] of seen) for (const t of ticks) check(`${mode} seed ${seed}`, t, o);
  // And placed at every speed of the ramp, from the first second to top speed.
  for (let time = 0; time <= 60; time += 5) {
    const s = track(1, 'normal', time);
    G.placePattern(s, LONE, s.x + G.SPAWN_AHEAD);
    const o = s.obstacles[0];
    let blinked = false;
    while (front(s, o) >= 0) {
      blinked = blinked || blinking(s, o);
      check(`placed at ${time} s`, { front: front(s, o), speed: s.speed, shade: shownShade(s, o), blinking: blinking(s, o) }, o);
      step(s, TICK, {});
      s.over = false;
    }
    assert.ok(blinked, `placed at ${time} s, it never blinked`);
  }
  assert.ok(speeds.has(G.START_SPEED) && speeds.has(G.MAX_SPEED), [...speeds].join());
});

test('the blink gives no hint of the final shade', () => {
  // Two gates in the same place, one of each final shade, show the same shade until they settle.
  for (const mode of G.MODES) {
    for (const time of [0, 10, 20, 30, 60]) {
      const s = track(1, mode, time);
      const [b, w] = ['black', 'white'].map((shade) => ({ kind: 'gate', shade, flicker: true, x: s.x + G.SPAWN_AHEAD, w: 24, h: Infinity }));
      s.obstacles.push(b, w);
      let ticks = 0;
      while (blinking(s, b)) {
        assert.strictEqual(shownShade(s, b), shownShade(s, w), `${mode} at ${time} s: ${front(s, b)} px out`);
        step(s, TICK, {});
        s.over = false;
        ticks++;
      }
      assert.ok(ticks > 0);
    }
  }
  // And over natural runs, the first shade seen in view is the final one only about half the time.
  let same = 0, n = 0;
  for (const [, , seen] of runs) {
    for (const [o, ticks] of seen) {
      const first = ticks.find((t) => t.inView);
      if (!first) continue;
      n++;
      if (first.shade === o.shade) same++;
    }
  }
  assert.ok(n > 50 && same > n * 0.3 && same < n * 0.7, `first shade in view was the final one for ${same} of ${n}`);
});

test('collisions and close calls ignore the blink: tick for tick the same as a plain gate of its final shade', () => {
  // A black runner meets a black flicker gate (passes, no swap), and a white one (hit with no swap;
  // a swap 0.15 s before it is a close call).
  for (const [final, swapAt, dies] of [['black', null, false], ['white', null, true], ['white', 0.15, false]]) {
    const games = [true, false].map((flicker) => {
      const s = track(1);
      s.obstacles.push({ kind: 'gate', shade: final, flicker: flicker || undefined, x: s.x + G.HALF_W + 1.0 * s.speed, w: 24, h: Infinity });
      return s;
    });
    const [f, plain] = games;
    const o = f.obstacles[0];
    let showedOther = false;
    while (f.time < 61.5 && !f.over) {
      showedOther = showedOther || shownShade(f, o) !== final;
      const swap = swapAt !== null && Math.abs(front(f, o) - swapAt * f.speed) < f.speed * TICK / 2;
      for (const s of games) step(s, TICK, { swap });
      for (const k of ['over', 'shade', 'score', 'bonus', 'combo', 'gatesPassed']) {
        assert.strictEqual(f[k], plain[k], `${final} gate, swap ${swapAt}: ${k} at ${f.time.toFixed(2)} s`);
      }
    }
    assert.ok(showedOther, 'the flicker gate showed the other shade on the way in');
    assert.strictEqual(f.over, dies, `${final} gate, swap ${swapAt}`);
    if (swapAt) assert.strictEqual(o.close, true, 'a close call on its final shade');
  }
});

test('Normal has none before 20 s on 100 seeds', () => {
  for (const p of flickers) assert.strictEqual(p.unlock, 20, p.name);
  let later = 0;
  for (let seed = 1; seed <= 100; seed++) {
    const s = createGame(seed);
    while (s.time < 40) {
      step(s, TICK, {});
      s.over = false;
      const f = s.obstacles.find((o) => o.flicker);
      if (f && s.time < 20) assert.fail(`seed ${seed}: a flicker gate placed at ${s.time.toFixed(2)} s`);
      if (f) { later++; break; }
    }
  }
  assert.ok(later > 80, `only ${later} of 100 seeds met one by 40 s`);
});

test('Ink Rush offers it from the start', () => {
  let early = 0;
  for (let seed = 1; seed <= 100; seed++) {
    const s = createGame(seed, 'rush');
    while (s.time < 3 && !s.obstacles.some((o) => o.flicker)) {
      step(s, TICK, {});
      s.over = false;
    }
    if (s.time < 3) early++;
  }
  // Rush's first pattern is always a jump-and-swap one, so a flicker gate can come second, about 1 in 6.
  assert.ok(early >= 5, `only ${early} of 100 Rush seeds placed one in the first 3 s`);
});

// The fair judge isn't told the shade early: it swaps for a flicker gate no sooner than 0.25 s after it settles.
test('the fair player learns a flicker gate\'s shade only 0.25 s after it settles', () => {
  for (const mode of G.MODES) {
    const s = track(1, mode);
    const o = { kind: 'gate', shade: 'white', flicker: true, x: s.x + G.SPAWN_AHEAD, w: 24, h: Infinity };
    s.obstacles.push(o);
    const settles = s.time + (front(s, o) / s.speed - G.FLICKER_SETTLE);
    assert.strictEqual(play(s, 2), null);
    assert.strictEqual(s.shade, 'white');
    assert.ok(s.swapAt >= settles + REACT - TICK, `${mode}: swapped ${(settles - s.swapAt).toFixed(3)} s before it settled`);
  }
});
