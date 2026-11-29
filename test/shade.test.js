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
  const want = g && (g.kind === 'gate' ? g.shade : g.top);
  const hop = next.find((o) => o.kind !== 'gate');
  return {
    swap: !!g && want !== s.shade,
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
