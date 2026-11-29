// Look and sound: which sounds a step calls for, the name on the page, and no network.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const G = require('../src/game.js');
const { createGame, step, cues, TICK } = G;

// Steps once with `input`, and returns the cues for that step.
function cuesFor(s, input) {
  const before = { ...s };
  step(s, TICK, input);
  return cues(before, s);
}

function emptyTrack() {
  const s = createGame(1);
  s.nextSpawnX = Infinity;
  return s;
}

test('a plain step calls for no sound', () => {
  assert.deepStrictEqual(cuesFor(emptyTrack(), {}), []);
});

test('a jump calls for the jump sound, once, and not again in the air', () => {
  const s = emptyTrack();
  assert.deepStrictEqual(cuesFor(s, { jump: true }), ['jump']);
  assert.deepStrictEqual(cuesFor(s, { jump: true }), [], 'no second jump in the air');
});

test('a swap calls for the swap sound, on the ground and in the air', () => {
  const s = emptyTrack();
  assert.deepStrictEqual(cuesFor(s, { swap: true }), ['swap']);
  assert.strictEqual(s.shade, 'white');
  assert.deepStrictEqual(cuesFor(s, { jump: true, swap: true }), ['jump', 'swap']);
  assert.deepStrictEqual(cuesFor(s, { swap: true }), ['swap']);
});

test('a hit calls for the hit sound, once', () => {
  const s = emptyTrack();
  s.obstacles.push({ kind: 'rock', x: s.x + G.HALF_W + 1, w: 30, h: 30 });
  assert.deepStrictEqual(cuesFor(s, {}), ['hit']);
  assert.deepStrictEqual(cuesFor(s, {}), [], 'the run is over, nothing more');
});

test('every 100 points calls for the milestone sound', () => {
  const s = emptyTrack();
  let milestones = 0;
  while (s.score < 350) if (cuesFor(s, {}).includes('milestone')) milestones++;
  assert.strictEqual(milestones, 3);
});

test('the page is named Two-Tone, the concept the owner chose', () => {
  const root = path.join(__dirname, '..');
  assert.match(fs.readFileSync(path.join(root, 'concepts/README.md'), 'utf8'), /## Chosen\s+\*\*Two-Tone\.\*\*/);
  assert.match(fs.readFileSync(path.join(root, 'index.html'), 'utf8'), /<title>Two-Tone<\/title>/);
  assert.match(fs.readFileSync(path.join(root, 'src/main.js'), 'utf8'), /'Two-Tone'/, 'on the start screen');
});

test('the page and its scripts name no outside address and fetch nothing', () => {
  const root = path.join(__dirname, '..');
  for (const f of ['index.html', 'src/game.js', 'src/main.js']) {
    const src = fs.readFileSync(path.join(root, f), 'utf8');
    assert.doesNotMatch(src, /https?:|\/\/www\.|fetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon|import\s*\(/i, f);
  }
});
