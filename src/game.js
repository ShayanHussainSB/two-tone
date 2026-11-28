// Pure game logic: no DOM. Loaded as a classic <script> by index.html and by require() in tests.
(function () {
  'use strict';

  const TICK = 1 / 60;     // fixed timestep, seconds
  const GRAVITY = 2600;    // px/s^2
  const JUMP_SPEED = 820;  // px/s upward at take-off (peak about 130 px)
  const RUN_SPEED = 300;   // px/s along the ground
  const MARK_SPAN = 1200;  // ground marks repeat every this many px

  // mulberry32: a small seeded generator; its whole state is one number kept in the game state.
  function random(state) {
    let t = (state.rng = (state.rng + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function createGame(seed) {
    const state = {
      rng: seed >>> 0,
      time: 0,          // seconds of simulated play
      x: 0,             // distance run, px
      y: 0,             // height above the ground, px
      vy: 0,            // vertical speed, px/s, up is positive
      onGround: true,
      jumpQueued: false,
      acc: 0,           // unsimulated time carried to the next step
      marks: [],        // ground decoration, positions within MARK_SPAN
    };
    for (let i = 0; i < 24; i++) state.marks.push(random(state) * MARK_SPAN);
    return state;
  }

  function jump(state) {
    if (!state.onGround) return;
    state.vy = JUMP_SPEED;
    state.onGround = false;
  }

  function tick(state) {
    if (state.jumpQueued) jump(state);
    state.jumpQueued = false;
    state.time += TICK;
    state.x += RUN_SPEED * TICK;
    if (!state.onGround) {
      state.vy -= GRAVITY * TICK;
      state.y += state.vy * TICK;
      if (state.y <= 0) {
        state.y = 0;
        state.vy = 0;
        state.onGround = true;
      }
    }
  }

  // Advances by dt seconds in fixed ticks. input.jump asks for a jump; it is kept until a tick runs.
  function step(state, dt, input) {
    if (input && input.jump) state.jumpQueued = true;
    state.acc += Math.min(dt, 0.25); // a long pause (hidden tab) doesn't fast-forward the run
    while (state.acc >= TICK) {
      state.acc -= TICK;
      tick(state);
    }
    return state;
  }

  const api = { TICK, MARK_SPAN, createGame, step, jump, random };
  if (typeof module !== 'undefined') module.exports = api;
  else window.VectorRunner = api;
})();
