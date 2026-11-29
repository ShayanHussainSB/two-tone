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

test('the page names its own empty icon, so a browser asks for nothing but its three files', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(html, /<link rel="icon" href="data:,">/, 'without it Firefox and desktop Chrome ask for /favicon.ico');
});

// What src/ may not use: each came after Safari 15.0, the oldest browser the owner plays on (iOS 15).
// roundRect is allowed only behind its guard, `if (ctx.roundRect) ctx.roundRect(...)`.
const NEWER_THAN_SAFARI_15 = [
  ['.at()', /\.at\s*\(/],
  ['findLast', /\bfindLast/],
  ['structuredClone', /\bstructuredClone\b/],
  ['Object.hasOwn', /\bObject\.hasOwn\b/],
  ['class static {} block', /\bstatic\s*\{/],
  ['roundRect without its guard', /roundRect\s*\(/],
];
function newerThanSafari15(src) {
  const unguarded = src.replace(/if\s*\(\s*(\w+)\.roundRect\s*\)\s*\1\.roundRect\s*\(/g, '');
  return NEWER_THAN_SAFARI_15.filter(([, re]) => re.test(unguarded)).map(([name]) => name);
}

test('src/ uses no API newer than Safari 15.0', () => {
  // The check's teeth: each one is caught, and the guarded roundRect is not.
  for (const [bad, name] of [
    ['const last = list.at(-1);', '.at()'], ['xs.findLast((x) => x)', 'findLast'], ['xs.findLastIndex(f)', 'findLast'],
    ['const c = structuredClone(s);', 'structuredClone'], ['Object.hasOwn(o, k)', 'Object.hasOwn'],
    ['class A { static { init(); } }', 'class static {} block'], ['ctx.roundRect(0, 0, 9, 9, 2);', 'roundRect without its guard'],
  ]) assert.deepStrictEqual(newerThanSafari15(bad), [name], bad);
  assert.deepStrictEqual(newerThanSafari15('if (ctx.roundRect) ctx.roundRect(x, y, w, h, 8);\nelse ctx.rect(x, y, w, h);'), []);
  assert.deepStrictEqual(newerThanSafari15('class A { static create() {} }  const at = 1; state.at;'), [], 'look-alikes pass');

  const dir = path.join(__dirname, '..', 'src');
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.js'));
  assert.ok(files.includes('main.js') && files.includes('game.js'));
  for (const f of files) assert.deepStrictEqual(newerThanSafari15(fs.readFileSync(path.join(dir, f), 'utf8')), [], `src/${f}`);
});
