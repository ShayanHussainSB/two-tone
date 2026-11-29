// The page's rules in src/page.js: settings, kept on the device, and how screens change.
const test = require('node:test');
const assert = require('node:assert');
const P = require('../src/page.js');

// A localStorage stand-in over a plain object, or one that throws on every use, as a blocked one does.
const memory = (data = {}) => ({ getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = String(v); } });
const blocked = () => { throw new Error('SecurityError: storage is blocked'); };

test('Motion follows the device until the page overrides it', () => {
  const store = P.storage(() => memory());
  const m = P.readMotion(store);
  assert.strictEqual(m, 'os', 'nothing saved: the device decides');
  assert.strictEqual(P.reducedMotion(m, false), false);
  assert.strictEqual(P.reducedMotion(m, true), true, 'a device asking for reduced motion gets it');
  assert.strictEqual(P.reducedMotion('full', true), false, 'Full overrides the device');
  assert.strictEqual(P.reducedMotion('reduced', false), true, 'Reduced overrides the device');
});

test('the Motion button steps Full, Reduced, then back to the device', () => {
  assert.strictEqual(P.nextMotion('os'), 'full');
  assert.strictEqual(P.nextMotion('full'), 'reduced');
  assert.strictEqual(P.nextMotion('reduced'), 'os');
  assert.deepStrictEqual(['os', 'full', 'reduced'].map(P.motionLabel), ['Motion: device', 'Motion: full', 'Motion: reduced']);
});

test('the Motion setting is kept on the device as vector-runner.motion', () => {
  const data = {};
  const store = P.storage(() => memory(data));
  assert.strictEqual(P.saveMotion(store, 'reduced'), true);
  assert.deepStrictEqual(data, { 'vector-runner.motion': 'reduced' });
  assert.strictEqual(P.readMotion(P.storage(() => memory(data))), 'reduced', 'read back on the next visit');
  P.saveMotion(store, 'os');
  assert.strictEqual(P.readMotion(store), 'os');
  for (const junk of ['', 'fast', 'null', '{"a":1}']) {
    assert.strictEqual(P.readMotion(P.storage(() => memory({ 'vector-runner.motion': junk }))), 'os', `"${junk}" means the device`);
  }
});

test('with storage blocked, settings read as the device default and saving fails quietly', () => {
  const store = P.storage(blocked); // reading window.localStorage itself throws
  assert.strictEqual(store.get('vector-runner.motion'), null);
  assert.strictEqual(P.readMotion(store), 'os');
  assert.strictEqual(P.saveMotion(store, 'full'), false);
  const throwing = P.storage(() => ({ getItem: blocked, setItem: blocked })); // or each call does
  assert.strictEqual(P.readMotion(throwing), 'os');
  assert.strictEqual(throwing.set('k', 1), false);
});

test('the iris plays only between two menu screens, and never under reduced motion', () => {
  assert.strictEqual(P.transition('title', 'howto', false), 'iris');
  assert.strictEqual(P.transition('scores', 'title', false), 'iris');
  assert.strictEqual(P.transition('title', 'play', false), 'cut', 'into a run');
  assert.strictEqual(P.transition('play', 'title', false), 'cut', 'out of a run');
  assert.strictEqual(P.transition('play', 'play', false), 'cut', 'a retry');
  assert.strictEqual(P.transition('title', 'howto', true), 'cut');
});

test('the house lights fade as a run starts from a menu, not on a retry, and not under reduced motion', () => {
  assert.strictEqual(P.houseLights('title', 'play', false), true);
  assert.strictEqual(P.houseLights('play', 'play', false), false);
  assert.strictEqual(P.houseLights('title', 'play', true), false);
  assert.strictEqual(P.houseLights('play', 'title', false), false);
});

test('reels and scores read as the page shows them', () => {
  assert.deepStrictEqual(P.REELS, { normal: 'Reel one · Normal', rush: 'Reel two · Ink Rush' });
  assert.strictEqual(P.number(1312), '1,312');
  assert.strictEqual(P.number(0), '0');
});
