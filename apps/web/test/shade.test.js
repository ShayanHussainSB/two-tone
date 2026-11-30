// Two-Tone's mechanic: the shade swap, its splash, half gates and the close-call bonus.
const test = require('node:test');
const assert = require('node:assert');
const G = require('../src/game.js');
const { createGame, step, TICK } = G;

// An empty track at top speed, so distances turn into times exactly.
function topSpeed() {
  const s = createGame(1);
  s.nextSpawnX = Infinity;
  s.time = 60;
  step(s, TICK, {});
  return s;
}

// Puts an obstacle where the runner's front reaches it in `t` seconds.
function ahead(s, t, o) {
  const placed = { x: s.x + G.HALF_W + t * s.speed + 1, w: 24, ...o };
  s.obstacles.push(placed);
  return placed;
}
const gate = (shade) => ({ kind: 'gate', shade, h: Infinity });
const half = (top, bottom) => ({ kind: 'half', top, bottom, h: G.HALF_H });

function runFor(s, seconds, play) {
  const end = s.time + seconds - TICK / 2;
  while (s.time < end && !s.over) step(s, TICK, play ? play(s) : {});
  return s;
}

test('a swap changes the shade at once and splashes for 0.1 s', () => {
  const s = topSpeed();
  step(s, TICK, { swap: true });
  assert.strictEqual(s.shade, 'white');
  const ticks = Math.round(G.SPLASH / TICK);
  for (let i = 1; i < ticks; i++) {
    assert.ok(s.splash > 0, `still splashing after ${i} ticks`);
    step(s, TICK, {});
  }
  assert.strictEqual(s.splash, 0, 'the splash is over after 0.1 s');
  step(s, TICK, { swap: true });
  assert.strictEqual(s.shade, 'black', 'a second swap swaps back');
});

test('during the splash a gate of either shade is a wall, so mashing Down is punished', () => {
  // A white runner swaps to black 0.05 s before a black gate: still splashing when it gets there.
  const late = topSpeed();
  late.shade = 'white';
  ahead(late, 0.05, gate('black'));
  step(late, TICK, { swap: true });
  runFor(late, 1);
  assert.strictEqual(late.over, true, 'a swap too late into the gate hits it');

  // The same swap 0.15 s ahead: the splash is gone in time.
  const ok = topSpeed();
  ok.shade = 'white';
  ahead(ok, 0.15, gate('black'));
  step(ok, TICK, { swap: true });
  runFor(ok, 1);
  assert.strictEqual(ok.over, false, 'a swap 0.15 s before the gate passes');

  // A black runner already right for a black gate swaps twice on the way in.
  const mash = topSpeed();
  ahead(mash, 0.12, gate('black'));
  step(mash, TICK, { swap: true });
  runFor(mash, 3 * TICK);
  step(mash, TICK, { swap: true });
  assert.strictEqual(mash.shade, 'black');
  runFor(mash, 1);
  assert.strictEqual(mash.over, true, 'back in the right shade, but still splashing at the gate');
});

test('a half gate: run through in its bottom shade, jump through in its top shade', () => {
  const cases = [
    ['black', false, false, 'bottom shade, on the ground: through'],
    ['white', false, true, 'top shade, on the ground: the bottom part is a wall'],
    ['white', true, false, 'top shade, jumping: through the top part'],
    ['black', true, true, 'bottom shade, jumping: the top part is a wall'],
  ];
  for (const [shade, jumps, dies, what] of cases) {
    const s = topSpeed();
    s.shade = shade;
    ahead(s, 0.3, half('white', 'black'));
    const jumpAt = s.time + 0.2; // 0.1 s before the half gate
    runFor(s, 1, (st) => ({ jump: jumps && st.onGround && st.time >= jumpAt && st.time < jumpAt + TICK }));
    assert.strictEqual(s.over, dies, what);
  }
});

test('a swap just before a gate is a close call: bonus points, marked for the ink flick', () => {
  const close = topSpeed();
  close.shade = 'white';
  const g = ahead(close, 0.15, gate('black'));
  step(close, TICK, { swap: true });
  runFor(close, 0.5);
  assert.strictEqual(close.over, false);
  assert.strictEqual(g.close, true);
  assert.strictEqual(close.bonus, G.CLOSE_BONUS);
  assert.strictEqual(close.score, Math.floor(close.x / 40) + G.CLOSE_BONUS);

  const early = topSpeed();
  early.shade = 'white';
  const g2 = ahead(early, 0.6, gate('black'));
  step(early, TICK, { swap: true });
  runFor(early, 1);
  assert.strictEqual(early.over, false);
  assert.ok(!g2.close, 'a swap 0.6 s ahead is no close call');
  assert.strictEqual(early.bonus, 0);

  const none = topSpeed();
  ahead(none, 0.15, gate('black'));
  runFor(none, 0.5);
  assert.strictEqual(none.bonus, 0, 'no swap, no close call');
});

// The other way through half gates: stay in the top shade and jump, 0.1 s before each rock or half gate.
function jumper(s) {
  const next = s.obstacles.filter((o) => o.x + o.w > s.x - G.HALF_W).sort((a, b) => a.x - b.x);
  const g = next.find((o) => o.kind !== 'rock');
  const want = g && (g.kind === 'gate' ? !G.blinking(s, g) && G.shownShade(s, g) : g.top); // a flicker gate once settled
  const hop = next.find((o) => o.kind !== 'gate');
  return {
    swap: !!want && want !== s.shade,
    jump: !!hop && s.onGround && hop.x - (s.x + G.HALF_W) <= s.speed * 0.1,
  };
}

test('the half-gate patterns are clearable at top speed by jumping through, too', () => {
  const halves = G.PATTERNS.filter((p) => p.items.some((i) => i[0] === 'half'));
  assert.ok(halves.length >= 2, 'half gates shape some of the patterns');
  for (const p of halves) {
    for (let seed = 1; seed <= 4; seed++) {
      const s = topSpeed();
      s.rng = seed;
      G.placePattern(s, p, s.x + G.SPAWN_AHEAD);
      const end = Math.max(...s.obstacles.map((o) => o.x + o.w));
      runFor(s, 5, jumper);
      assert.strictEqual(s.over, false, `"${p.name}" (seed ${seed}) hit, jumping through`);
      assert.ok(s.x - G.HALF_W > end);
    }
  }
});

// Close-call combos. A play that presses at each of the given times, seconds from now.
function presses(s, swaps, jumps = []) {
  const due = (ts) => ts.map((t) => s.time + t - TICK / 2);
  const sw = due(swaps);
  const ju = due(jumps);
  const take = (q, st) => q.length > 0 && st.time >= q[0] && !!q.shift();
  return (st) => ({ swap: take(sw, st), jump: take(ju, st) });
}
// Gates 0.6 s apart from 0.6 s out, in these shades; a black runner swaps 0.15 s before each one
// that isn't its shade, so each of those is a close call.
function chain(s, shades) {
  const gates = shades.map((sh, i) => ahead(s, 0.6 * (i + 1), gate(sh)));
  const swaps = [];
  let shade = s.shade;
  shades.forEach((sh, i) => {
    if (sh !== shade) swaps.push(0.6 * (i + 1) - 0.15);
    shade = sh;
  });
  return { gates, swaps };
}

test('close calls in a row pay 10, 20, 30, then 40 from the fourth on', () => {
  const s = topSpeed();
  const { gates, swaps } = chain(s, ['white', 'black', 'white', 'black', 'white']);
  runFor(s, 3.5, presses(s, swaps));
  assert.strictEqual(s.over, false);
  assert.deepStrictEqual(gates.map((g) => g.mult * G.CLOSE_BONUS), [10, 20, 30, 40, 40]);
  assert.ok(gates.every((g) => g.close));
  assert.strictEqual(G.COMBO_MAX, 4);
  assert.strictEqual(s.bonus, 140);
  assert.strictEqual(s.combo, 5);
});

test('a hit ends the chain', () => {
  const s = topSpeed();
  const { swaps } = chain(s, ['white', 'black']);
  ahead(s, 1.6, { kind: 'rock', h: 30, w: 30 }); // never jumped
  runFor(s, 2.5, presses(s, swaps));
  assert.strictEqual(s.over, true);
  assert.strictEqual(s.combo, 0);
  assert.strictEqual(s.bestCombo, 2);
});

test('a swap more than 0.25 s before the next gate ends the chain', () => {
  const s = topSpeed();
  const { gates, swaps } = chain(s, ['white', 'black', 'white', 'black']);
  swaps[2] = 1.8 - 0.4; // the third gate's swap, 0.4 s out
  runFor(s, 3, presses(s, swaps));
  assert.strictEqual(s.over, false);
  assert.ok(!gates[2].close, 'a swap 0.4 s out is no close call');
  assert.deepStrictEqual(gates.map((g) => g.mult), [1, 2, undefined, 1], 'the chain starts again');
  assert.strictEqual(s.bonus, 10 + 20 + 10);
});

test('a gate passed with no swap keeps the chain', () => {
  const s = topSpeed();
  const { gates, swaps } = chain(s, ['white', 'black', 'black', 'white']);
  runFor(s, 3, presses(s, swaps));
  assert.strictEqual(s.over, false);
  assert.deepStrictEqual(gates.map((g) => g.mult), [1, 2, undefined, 3]);
  assert.strictEqual(s.bonus, 10 + 20 + 30);
});

test("task 9's farm: swapping away and back before a gate of your shade pays 0 and keeps the chain", () => {
  // The repro as filed: a black runner, a black gate, a swap 0.4 s out and back 0.2 s out.
  const farm = topSpeed();
  assert.strictEqual(farm.speed, G.MAX_SPEED);
  const g = ahead(farm, 0.6, gate('black'));
  runFor(farm, 1, presses(farm, [0.6 - 0.4, 0.6 - 0.2]));
  assert.strictEqual(farm.over, false);
  assert.strictEqual(farm.shade, 'black');
  assert.ok(!g.close);
  assert.strictEqual(farm.bonus, 0);

  // The same inside a chain: two close calls, the farm, then a close call that pays x3.
  const s = topSpeed();
  const { gates, swaps } = chain(s, ['white', 'black', 'black', 'white']);
  swaps.splice(2, 0, 1.8 - 0.4, 1.8 - 0.2);
  runFor(s, 3, presses(s, swaps));
  assert.strictEqual(s.over, false);
  assert.deepStrictEqual(gates.map((g) => g.mult), [1, 2, undefined, 3]);
  assert.strictEqual(s.bonus, 10 + 20 + 30);
});

test("a gate's touch ends the swap burst: no farm off the last close call, and quick real ones pay", () => {
  // A close call on white gate A leaves the runner white; white gate B needs no swap, so swapping
  // away and back before it, each within 0.25 s of the swap before, pays nothing.
  const farm = topSpeed();
  const fa = ahead(farm, 0.6, gate('white'));
  const fb = ahead(farm, 0.95, gate('white'));
  runFor(farm, 1.5, presses(farm, [0.483, 0.667, 0.8]));
  assert.strictEqual(farm.over, false);
  assert.deepStrictEqual([fa.mult, fb.mult], [1, undefined]);
  assert.strictEqual(farm.bonus, 10);
  assert.strictEqual(farm.combo, 1);

  // White gate A, then black gate B 0.2 s later, a swap 0.12 s before each: both are close calls.
  const s = topSpeed();
  const a = ahead(s, 0.6, gate('white'));
  const b = ahead(s, 0.8, gate('black'));
  runFor(s, 1.5, presses(s, [0.48, 0.68]));
  assert.strictEqual(s.over, false);
  assert.deepStrictEqual([a.mult, b.mult], [1, 2]);
  assert.strictEqual(s.bonus, 10 + 20);
});

test("a half gate's close call counts by the runner's height", () => {
  // A black runner swaps to white and jumps through a half gate's white top: black would have hit
  // the top, so it's a close call.
  const up = topSpeed();
  const h1 = ahead(up, 0.6, half('white', 'black'));
  runFor(up, 1.5, presses(up, [0.6 - 0.15], [0.6 - 0.1]));
  assert.strictEqual(up.over, false);
  assert.strictEqual(h1.mult, 1);
  assert.strictEqual(up.bonus, G.CLOSE_BONUS);

  // On the ground, black already fits its black bottom: swapping away and back pays nothing.
  const down = topSpeed();
  const h2 = ahead(down, 0.6, half('white', 'black'));
  runFor(down, 1.5, presses(down, [0.6 - 0.4, 0.6 - 0.2]));
  assert.strictEqual(down.over, false);
  assert.ok(!h2.close);
  assert.strictEqual(down.bonus, 0);
});

test('bestCombo keeps the longest chain; gatesPassed counts gates fully passed, not rocks', () => {
  const s = topSpeed();
  const { gates, swaps } = chain(s, ['white', 'black', 'black', 'white', 'black']);
  swaps[2] = 2.4 - 0.4; // the fourth gate's swap is early: the chain ends there
  const half1 = ahead(s, 3.6, half('white', 'black')); // run under in black, no swap: keeps it
  ahead(s, 4.2, { kind: 'rock', h: 30, w: 30 });
  const play = presses(s, swaps, [4.2 - 0.1]);
  while (!gates[0].touched) step(s, TICK, play(s));
  assert.strictEqual(s.gatesPassed, 0, 'touched is not passed');
  runFor(s, 5, play);
  assert.strictEqual(s.over, false);
  assert.deepStrictEqual([...gates, half1].map((g) => g.mult), [1, 2, undefined, undefined, 1, undefined]);
  assert.strictEqual(s.bestCombo, 2);
  assert.strictEqual(s.combo, 1);
  assert.strictEqual(s.gatesPassed, 6);
});
