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
  // 'normal' ramps from START_SPEED and unlocks patterns over time; 'rush' (Ink Rush) runs at
  // MAX_SPEED from the first tick with every pattern open, spaced with top speed's breathing room.
  const MODES = ['normal', 'rush'];
  const VIEW_AHEAD = 680;  // px of track in view ahead of the runner's centre (main.js draws this much)
  const SPLASH = 0.1;      // seconds of ink splash after a swap: any gate is a wall meanwhile
  const SPLASH_TICKS = Math.round(SPLASH / TICK);
  const CLOSE_TIME = 0.25; // a swap at most this long before touching a gate of its shade is a close call
  const CLOSE_BONUS = 10;  // points for a close call, times its place in a combo
  const COMBO_MAX = 4;     // the nth close call in a row pays CLOSE_BONUS x min(n, COMBO_MAX)

  const ROCK = { w: 30, h: 30 }; // jump it, whatever your shade
  const GATE = { w: 24 };        // too tall to jump: pass only in its shade
  const HALF_H = 50;             // a half gate's split height: its bottom part is taller than the runner
  // A flicker gate blinks black/white until the runner's front is FLICKER_SETTLE s of travel away,
  // then shows its final shade: 0.25 s to react, 0.1 s of splash, and a margin. Each blink holds
  // FLICKER_HOLD s (2.5 flashes/s), above the photosensitivity cap of 1/6 s (3 flashes/s, WCAG 2.3.1).
  const FLICKER_SETTLE = 0.5;
  const FLICKER_HOLD = 0.2;

  // Each item: [kind, at (seconds after the pattern starts, at the speed it spawns), shade].
  // Shade 'a' is picked at random per spawn and 'b' is the other one; 'r' is a draw of its own. A half
  // gate's shade is its top part's; its bottom part is the other shade. A flicker gate is a gate
  // whose shade shows only FLICKER_SETTLE s out.
  const PATTERNS = [
    { name: 'rock', unlock: 0, items: [['rock', 0]] },
    { name: 'gate', unlock: 0, items: [['gate', 0, 'a']] },
    { name: 'two rocks', unlock: 8, items: [['rock', 0], ['rock', 0.75]] },
    { name: 'half gate', unlock: 4, items: [['half', 0, 'a']] },
    { name: 'gate pair', unlock: 8, items: [['gate', 0, 'a'], ['gate', 0.4, 'b']] },
    { name: 'rock, gate, gate', unlock: MULTI_UNLOCK,
      items: [['rock', 0], ['gate', 0.45, 'a'], ['gate', 0.85, 'b']] },
    { name: 'gate, rock, gate', unlock: MULTI_UNLOCK,
      items: [['gate', 0, 'a'], ['rock', 0.4], ['gate', 0.8, 'b']] },
    { name: 'gauntlet', unlock: 30,
      items: [['rock', 0], ['gate', 0.45, 'a'], ['rock', 0.9], ['gate', 1.3, 'b'], ['gate', 1.7, 'a']] },
    // Stay in 'a' and jump through the half gate's top, or swap down to its bottom and back.
    { name: 'gate, half, gate', unlock: 20, items: [['gate', 0, 'a'], ['half', 0.45, 'a'], ['gate', 0.9, 'a']] },
    { name: 'rock, half, gate', unlock: 25, items: [['rock', 0], ['half', 0.75, 'a'], ['gate', 1.15, 'a']] },
    // A flicker gate's shade is known 0.25 s after it settles, leaving 0.15 s to press: so it comes
    // last, alone or 0.45 s after a plain gate (that gate's swap is then 0.3 s or more before it).
    { name: 'flicker gate', unlock: 20, items: [['flicker', 0, 'a']] },
    { name: 'gate, flicker gate', unlock: 20, items: [['gate', 0, 'a'], ['flicker', 0.45, 'r']] },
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

  function createGame(seed, mode) {
    const rush = mode === 'rush';
    const state = {
      mode: rush ? 'rush' : 'normal',
      rng: seed >>> 0,
      time: 0,          // seconds of simulated play
      x: 0,             // distance run, px (the runner's centre)
      y: 0,             // height above the ground, px
      vy: 0,            // vertical speed, px/s, up is positive
      speed: rush ? MAX_SPEED : START_SPEED,
      onGround: true,
      shade: 'black',   // 'black' or 'white'
      splash: 0,        // ticks of ink splash left from the last swap
      swapAt: -Infinity, // time of the last swap
      burstShade: 'black', // shade held before the latest burst (swaps each within CLOSE_TIME of the one before, none across a gate)
      swapSinceGate: false, // a swap since the previous gate was touched
      bonus: 0,         // close-call points, part of the score
      combo: 0,         // close calls in a row
      bestCombo: 0,
      gatesPassed: 0,   // gates and half gates the runner got fully past
      score: 0,
      over: false,      // set by a hit; the run stops
      jumpQueued: false,
      swapQueued: false,
      acc: 0,           // unsimulated time carried to the next step
      // { kind, x, w, h, group } plus shade (gate, and flicker: true on a flicker gate) or top and
      // bottom (half gate); x is the left edge in world px. A gate or half gate gets touched on first
      // contact, close and mult (its combo multiplier) on a close call, and passed once the runner is
      // fully past it.
      obstacles: [],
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
      const sh = shade === 'a' ? a : shade === 'b' ? b : random(state) < 0.5 ? 'black' : 'white';
      if (kind === 'rock') state.obstacles.push({ kind, x: last, w: ROCK.w, h: ROCK.h, group });
      else if (kind === 'gate') state.obstacles.push({ kind, shade: sh, x: last, w: GATE.w, h: Infinity, group });
      else if (kind === 'flicker') {
        state.obstacles.push({ kind: 'gate', shade: sh, flicker: true, x: last, w: GATE.w, h: Infinity, group });
      }
      else state.obstacles.push({ kind, top: sh, bottom: sh === a ? b : a, x: last, w: GATE.w, h: HALF_H, group });
    }
    if (p.multi) state.multiSeen = true;
    return last;
  }

  function spawn(state) {
    if (state.x + SPAWN_AHEAD < state.nextSpawnX) return;
    let pool = PATTERNS.filter((p) => state.mode === 'rush' || p.unlock <= state.time);
    // The first pattern after the unlock is always a jump-and-swap one, so every run meets one early.
    if (!state.multiSeen && pool.some((p) => p.multi)) pool = pool.filter((p) => p.multi);
    const p = pool[Math.floor(random(state) * pool.length)];
    const last = placePattern(state, p, state.nextSpawnX);
    // Breathing room between patterns shrinks as the run speeds up; never under 0.9 s (Rush's, at top speed).
    const ease = 1 - (state.speed - START_SPEED) / (MAX_SPEED - START_SPEED);
    state.nextSpawnX = last + (0.9 + 0.5 * random(state) + 0.8 * ease) * state.speed;
  }

  function overlaps(state, o) {
    return state.x + HALF_W > o.x && state.x - HALF_W < o.x + o.w;
  }

  // Whether a runner in `shade` at height y is stopped by gate or half gate o, splash aside.
  function blocks(o, shade, y) {
    if (o.kind === 'gate') return shade !== o.shade;
    // Half gate: the runner's body (y .. y + RUNNER_H) must be in the shade of each part it touches.
    return (y < o.h && shade !== o.bottom) || (y + RUNNER_H > o.h && shade !== o.top);
  }

  // Seconds of travel, at the current speed, before flicker gate o settles (0 or less: settled).
  function blinkLeft(state, o) {
    return (o.x - state.x - HALF_W) / state.speed - FLICKER_SETTLE;
  }

  // Whether o is a flicker gate not yet settled on its final shade.
  function blinking(state, o) {
    return !!o.flicker && blinkLeft(state, o) > 0;
  }

  // The shade to draw gate o in. Hits and close calls use only o.shade. The blink is the same for
  // either final shade, so it gives no hint of it. It is counted back from the settle point, so the
  // last hold is a whole FLICKER_HOLD and settling is never a short flash: a black gate changes then,
  // and a white one just holds white longer. So main.js marks the settle with a seam, for either shade.
  function shownShade(state, o) {
    if (!blinking(state, o)) return o.shade;
    return Math.floor(blinkLeft(state, o) / FLICKER_HOLD) % 2 === 0 ? 'white' : 'black';
  }

  function hits(state, o) {
    if (!overlaps(state, o)) return false;
    if (o.kind === 'rock') return state.y < o.h;
    if (state.splash > 0) return true; // mid-swap, a gate of either shade is a wall
    return blocks(o, state.shade, state.y);
  }

  // A gate's first touch: a close call adds to the combo, a swap made too early ends it, and no
  // swap, or a swap away and back (the old shade would have passed too), leaves it as it is.
  function touchGate(state, o) {
    const swapped = state.swapSinceGate;
    state.swapSinceGate = false;
    if (!swapped) return;
    if (state.time - state.swapAt > CLOSE_TIME) { state.combo = 0; return; }
    if (!blocks(o, state.burstShade, state.y)) return;
    state.combo++;
    state.bestCombo = Math.max(state.bestCombo, state.combo);
    o.close = true;
    o.mult = Math.min(state.combo, COMBO_MAX);
    state.bonus += CLOSE_BONUS * o.mult;
  }

  function tick(state) {
    if (state.jumpQueued) jump(state);
    if (state.swapQueued) { // mid-air too
      // A new burst: a swap more than CLOSE_TIME after the one before, or the first since a gate's touch.
      if (state.time - state.swapAt > CLOSE_TIME || !state.swapSinceGate) state.burstShade = state.shade;
      state.swapSinceGate = true;
      state.shade = state.shade === 'black' ? 'white' : 'black';
      state.splash = SPLASH_TICKS;
      state.swapAt = state.time;
    }
    state.jumpQueued = state.swapQueued = false;
    state.time += TICK;
    state.speed = state.mode === 'rush' ? MAX_SPEED : speedAt(state.time);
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
    if (state.obstacles.some((o) => hits(state, o))) {
      state.over = true;
      state.combo = 0;
    }
    for (const o of state.obstacles) {
      if (o.kind === 'rock' || state.over) continue;
      if (!o.touched && overlaps(state, o)) {
        o.touched = true;
        touchGate(state, o);
      }
      if (!o.passed && state.x - HALF_W >= o.x + o.w) {
        o.passed = true;
        state.gatesPassed++;
      }
    }
    if (state.splash > 0) state.splash--;
    state.score = Math.floor(state.x / SCORE_PX) + state.bonus;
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

  // The sounds a step calls for, from a copy of the state before it and the state after it.
  // main.js plays them; a hit drowns out a milestone reached on the same step.
  const MILESTONE = 100; // points between milestone sounds
  function cues(before, after) {
    const out = [];
    if (before.onGround && !after.onGround) out.push('jump');
    if (after.shade !== before.shade) out.push('swap');
    if (after.over && !before.over) out.push('hit');
    else if (Math.floor(after.score / MILESTONE) > Math.floor(before.score / MILESTONE)) out.push('milestone');
    return out;
  }

  // The words of a close call's ink flick, as main.js and the How to play diagrams draw them.
  const closeLabel = (mult) => `+${CLOSE_BONUS * mult} x${mult}`;

  const api = {
    TICK, MARK_SPAN, START_SPEED, MAX_SPEED, MODES, HALF_W, RUNNER_H, SPAWN_AHEAD, MULTI_UNLOCK, PATTERNS,
    VIEW_AHEAD, SPLASH, CLOSE_TIME, CLOSE_BONUS, COMBO_MAX, HALF_H, MILESTONE, FLICKER_SETTLE, FLICKER_HOLD,
    createGame, step, jump, random, speedAt, placePattern, cues, shownShade, blinking, closeLabel,
  };
  if (typeof module !== 'undefined') module.exports = api;
  else window.VectorRunner = api;
})();
