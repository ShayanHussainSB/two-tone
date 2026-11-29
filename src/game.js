// Pure game logic: no DOM. Loaded as a classic <script> by index.html and by require() in tests.
(function () {
  'use strict';

  const TICK = 1 / 60;     // fixed timestep, seconds
  const GRAVITY = 2600;    // px/s^2
  const JUMP_SPEED = 820;  // px/s upward at take-off (peak about 130 px, 0.63 s in the air)
  const START_SPEED = 360; // px/s along the ground (Chrome's 6 px/frame at 60 fps)
  const MAX_SPEED = 780;   // px/s (Chrome's 13 px/frame)
  const RAMP_TIME = 60;    // seconds from start to top speed (Chrome takes about 117)
  const SCORE_PX = 40;     // one point per this many px run
  const MARK_SPAN = 1200;  // ground marks repeat every this many px
  const HALF_W = 12;       // runner hitbox: x - HALF_W .. x + HALF_W, height RUNNER_H
  const RUNNER_H = 34;
  const SPAWN_AHEAD = 900; // patterns are placed this far ahead of the runner, off screen
  const MULTI_UNLOCK = 15; // seconds; patterns needing a jump and a swap start here

  const ROCK = { w: 30, h: 30 }; // jump it, whatever your shade
  const GATE = { w: 24 };        // too tall to jump: pass only in its shade

  // Each item: [kind, at (seconds after the pattern starts, at the speed it spawns), shade].
  // Shade 'a' is picked at random per spawn and 'b' is the other one.
  const PATTERNS = [
    { name: 'rock', unlock: 0, items: [['rock', 0]] },
    { name: 'gate', unlock: 0, items: [['gate', 0, 'a']] },
    { name: 'two rocks', unlock: 8, items: [['rock', 0], ['rock', 0.75]] },
    { name: 'gate pair', unlock: 8, items: [['gate', 0, 'a'], ['gate', 0.4, 'b']] },
    { name: 'rock, gate, gate', unlock: MULTI_UNLOCK,
      items: [['rock', 0], ['gate', 0.45, 'a'], ['gate', 0.85, 'b']] },
    { name: 'gate, rock, gate', unlock: MULTI_UNLOCK,
      items: [['gate', 0, 'a'], ['rock', 0.4], ['gate', 0.8, 'b']] },
    { name: 'gauntlet', unlock: 30,
      items: [['rock', 0], ['gate', 0.45, 'a'], ['rock', 0.9], ['gate', 1.3, 'b'], ['gate', 1.7, 'a']] },
  ];
  // A jump and a swap in a row: a rock, and gates of both shades (so at least one swap).
  for (const p of PATTERNS) {
    const shades = new Set(p.items.filter((i) => i[0] === 'gate').map((i) => i[2]));
    p.multi = p.items.some((i) => i[0] === 'rock') && shades.size === 2;
  }

  // mulberry32: a small seeded generator; its whole state is one number kept in the game state.
  function random(state) {
    let t = (state.rng = (state.rng + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function speedAt(time) {
    return Math.min(MAX_SPEED, START_SPEED + ((MAX_SPEED - START_SPEED) * time) / RAMP_TIME);
  }

  function createGame(seed) {
    const state = {
      rng: seed >>> 0,
      time: 0,          // seconds of simulated play
      x: 0,             // distance run, px (the runner's centre)
      y: 0,             // height above the ground, px
      vy: 0,            // vertical speed, px/s, up is positive
      speed: START_SPEED,
      onGround: true,
      shade: 'black',   // 'black' or 'white'
      score: 0,
      over: false,      // set by a hit; the run stops
      jumpQueued: false,
      swapQueued: false,
      acc: 0,           // unsimulated time carried to the next step
      obstacles: [],    // { kind, shade, x, w, h, group }, x is the left edge in world px
      nextSpawnX: 1000, // world x where the next pattern starts
      groups: 0,        // patterns placed so far
      multiSeen: false, // a jump-and-swap pattern has been placed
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

  // Places pattern p starting at world x, spaced for the current speed; returns its last item's x.
  function placePattern(state, p, x) {
    const a = random(state) < 0.5 ? 'black' : 'white';
    const b = a === 'black' ? 'white' : 'black';
    const group = ++state.groups;
    let last = x;
    for (const [kind, at, shade] of p.items) {
      last = x + at * state.speed;
      if (kind === 'rock') state.obstacles.push({ kind, x: last, w: ROCK.w, h: ROCK.h, group });
      else state.obstacles.push({ kind, shade: shade === 'a' ? a : b, x: last, w: GATE.w, h: Infinity, group });
    }
    if (p.multi) state.multiSeen = true;
    return last;
  }

  function spawn(state) {
    if (state.x + SPAWN_AHEAD < state.nextSpawnX) return;
    let pool = PATTERNS.filter((p) => p.unlock <= state.time);
    // The first pattern after the unlock is always a jump-and-swap one, so every run meets one early.
    if (!state.multiSeen && pool.some((p) => p.multi)) pool = pool.filter((p) => p.multi);
    const p = pool[Math.floor(random(state) * pool.length)];
    const last = placePattern(state, p, state.nextSpawnX);
    // Breathing room between patterns shrinks as the run speeds up; never under 0.9 s.
    const ease = 1 - (state.speed - START_SPEED) / (MAX_SPEED - START_SPEED);
    state.nextSpawnX = last + (0.9 + 0.5 * random(state) + 0.8 * ease) * state.speed;
  }

  function hits(state, o) {
    if (state.x + HALF_W <= o.x || state.x - HALF_W >= o.x + o.w) return false;
    return o.kind === 'rock' ? state.y < o.h : state.shade !== o.shade;
  }

  function tick(state) {
    if (state.jumpQueued) jump(state);
    if (state.swapQueued) state.shade = state.shade === 'black' ? 'white' : 'black'; // mid-air too
    state.jumpQueued = state.swapQueued = false;
    state.time += TICK;
    state.speed = speedAt(state.time);
    state.x += state.speed * TICK;
    if (!state.onGround) {
      state.vy -= GRAVITY * TICK;
      state.y += state.vy * TICK;
      if (state.y <= 0) {
        state.y = 0;
        state.vy = 0;
        state.onGround = true;
      }
    }
    spawn(state);
    state.obstacles = state.obstacles.filter((o) => o.x + o.w > state.x - 200);
    if (state.obstacles.some((o) => hits(state, o))) state.over = true;
    state.score = Math.floor(state.x / SCORE_PX);
  }

  // Advances by dt seconds in fixed ticks. input.jump and input.swap ask for a move; each is kept
  // until a tick runs. Nothing moves once the run is over.
  function step(state, dt, input) {
    if (input && input.jump) state.jumpQueued = true;
    if (input && input.swap) state.swapQueued = true;
    state.acc += Math.max(0, Math.min(dt, 0.25)); // a long pause (hidden tab) doesn't fast-forward
    while (state.acc >= TICK && !state.over) {
      state.acc -= TICK;
      tick(state);
    }
    return state;
  }

  const api = {
    TICK, MARK_SPAN, START_SPEED, MAX_SPEED, HALF_W, SPAWN_AHEAD, MULTI_UNLOCK, PATTERNS,
    createGame, step, jump, random, speedAt, placePattern,
  };
  if (typeof module !== 'undefined') module.exports = api;
  else window.VectorRunner = api;
})();
