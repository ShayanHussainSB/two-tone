const test = require('node:test');
const assert = require('node:assert');
const { createGame, step, TICK } = require('../src/game.js');

test('a jump leaves the ground and lands', () => {
  const s = createGame(1);
  assert.strictEqual(s.onGround, true);

  step(s, TICK, { jump: true });
  assert.strictEqual(s.onGround, false);
  assert.ok(s.y > 0);

  let peak = 0;
  for (let i = 0; i < 600 && !s.onGround; i++) {
    step(s, TICK, {});
    peak = Math.max(peak, s.y);
  }
  assert.ok(peak > 50, `peak ${peak}`);
  assert.strictEqual(s.onGround, true);
  assert.strictEqual(s.y, 0);
  assert.ok(s.x > 0, 'it kept running');
});
