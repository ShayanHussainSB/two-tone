// How to play's six scenes in the game's own ink: a rock, a gate, a half gate, a flicker gate, the
// ink splash and a combo. make(G) builds them from game.js: the flicker gate's blink and settle, the
// jump, the splash and the combo's words are the game's own, read from it and never copied. In the
// page each [data-diagram] gets its scene, which loops only while How to play shows; under reduced
// motion (the device's, or the page's Motion button, on <html data-motion>) each holds one still frame.
// Under Node, module.exports is make; in the page it draws with window.VectorRunner.
(function () {
  'use strict';
  const W = 240; // the view is W x H, the ground line at y GROUND
  const H = 120;
  const GROUND = 96;
  const SCALE = 0.48; // heights: the game's 200 px of sky, drawn in 96
  const SPEED = 100; // px/s the track runs past: slower than the game's, to be read
  const BLOT_X = 50; // the blot's centre
  const FRONT = BLOT_X + 13; // the blot's front: an obstacle meets it when its left edge is here
  const GATE_W = 12;
  const SEAM_W = 2; // main.js's 4 px settle seam on its 24 px gate, on this 12 px one
  const ROCK_W = 18;
  const EARLY = 0.6; // s before a plain gate the blot swaps to its shade: in good time
  const GAP = 0.85; // s between a combo's gates: room for a flick label before the next
  const GONE = (FRONT + GATE_W) / SPEED + 0.05; // s from a meet until the obstacle has left the view
  const BODY = 'M-20 4C-24-14-10-26 4-22C18-26 26-10 21 4C24 16 10 24-2 22C-16 26-26 16-20 4Z'; // the blot, from main.js

  const other = (shade) => (shade === 'black' ? 'white' : 'black');
  const n1 = (v) => Math.round(v * 10) / 10;

  function make(G) {
    // An obstacle meets the blot MEET s into its loop. A flicker gate's holds count back from its
    // settle, so MEET is the settle plus whole holds: each hold is whole (the first one seen may be
    // cut where the gate enters, as in the game), and each loop starts with the gate out of view, to the right.
    const MEET = G.FLICKER_SETTLE + Math.ceil(((W - FRONT) / SPEED - G.FLICKER_SETTLE) / G.FLICKER_HOLD) * G.FLICKER_HOLD;
    const LOOP = MEET + GONE;
    const at = (t, meet) => FRONT + SPEED * (meet - t); // the left edge of an obstacle that meets the blot at `meet`
    // The blot's shade at t: `from`, swapped at each time in `swaps`.
    const shadeAt = (t, from, swaps) => (swaps.filter((s) => t >= s).length % 2 ? other(from) : from);

    // The game's own jump: the height after each tick, from take-off to landing.
    const arc = [];
    const run = G.createGame(0);
    run.nextSpawnX = Infinity; // an empty track
    G.jump(run);
    do { G.step(run, G.TICK); arc.push(run.y * SCALE); } while (!run.onGround);
    const PEAK = (arc.indexOf(Math.max(...arc)) + 1) * G.TICK; // s from take-off to the top
    const lift = (t, top) => arc[Math.floor((t - top + PEAK) / G.TICK) - 1] || 0; // with the top of the jump at `top`
    const over = (w) => MEET + (FRONT - BLOT_X + w / 2) / SPEED; // when an obstacle w wide is centred on the blot

    // Where a flicker gate appears: from the start in Ink Rush (every pattern is open there), and in
    // Normal from the first pattern with one.
    const unlock = Math.min(...G.PATTERNS.filter((p) => p.items.some((i) => i[0] === 'flicker')).map((p) => p.unlock));
    const closeLead = (G.SPLASH + G.CLOSE_TIME) / 2; // a combo's swaps: the splash is over, and it is a close call
    const comboMeets = [0, 1, 2].map((i) => MEET + i * GAP);
    const labels = comboMeets.map((m, i) => G.closeLabel(Math.min(i + 1, G.COMBO_MAX)));

    // Each scene: its loop in s, its still frame for reduced motion, its label, whether the blot's
    // shade carries from one loop to the next (each loop then starts in the other shade), and its
    // pose at t s into a loop starting in shade a: the blot's height, shade and splash, and the things on the track.
    const scenes = {
      rock: {
        loop: LOOP, still: over(ROCK_W), label: 'The blot jumps a rock.',
        pose: (t, a) => ({ y: lift(t, over(ROCK_W)), shade: a, things: [{ kind: 'rock', x: at(t, MEET) }] }),
      },
      gate: {
        loop: LOOP, still: MEET - EARLY / 2, carry: true, label: 'The blot swaps to a gate\'s shade and runs through it.',
        pose: (t, a) => ({ shade: shadeAt(t, a, [MEET - EARLY]), things: [{ kind: 'gate', x: at(t, MEET), shade: other(a) }] }),
      },
      half: {
        loop: LOOP, still: over(GATE_W), label: 'The blot jumps through the top of a half gate, in the top\'s shade.',
        pose: (t, a) => ({ y: lift(t, over(GATE_W)), shade: a, things: [{ kind: 'half', x: at(t, MEET), top: a, bottom: other(a) }] }),
      },
      flicker: {
        loop: LOOP, still: MEET - G.FLICKER_SETTLE - 2 * G.FLICKER_HOLD, carry: true,
        label: 'A flicker gate hides its shade as it comes, then settles on it; the blot swaps to that shade and runs through.',
        pose: (t, a, reduced) => {
          // The game's own gate and runner, in seconds: the runner at t, the gate meeting it at MEET.
          const runner = { x: t, speed: 1 };
          const o = { flicker: true, shade: other(a), x: MEET + G.HALF_W };
          const blinking = G.blinking(runner, o);
          return {
            shade: shadeAt(t, a, [MEET - (G.FLICKER_SETTLE + G.SPLASH) / 2]), // after the settle, before the splash would block
            things: [{
              kind: 'gate', x: at(t, MEET), shade: G.shownShade(runner, o), blinking,
              hatched: reduced && blinking, seam: !reduced && !blinking ? other(o.shade) : null,
            }],
          };
        },
      },
      splash: {
        loop: LOOP, still: MEET, label: 'The blot swaps just before a gate of the new shade and hits it in its ink splash.',
        pose: (t, a) => {
          const swap = MEET - G.SPLASH / 2; // too late: the splash is still on at the meet
          const now = Math.min(t, MEET); // the hit stops the run, splash and all
          return { shade: shadeAt(now, a, [swap]), splash: now >= swap && now < swap + G.SPLASH,
            things: [{ kind: 'gate', x: at(now, MEET), shade: other(a) }] };
        },
      },
      combo: {
        loop: comboMeets[2] + GONE, still: comboMeets[1], carry: true,
        label: `The blot swaps just in time for three gates in a row: ${labels.join(', ')}.`,
        pose: (t, a) => ({
          shade: shadeAt(t, a, comboMeets.map((m) => m - closeLead)),
          things: comboMeets.map((m, i) => ({ kind: 'gate', x: at(t, m), shade: i % 2 ? a : other(a), flick: t >= m ? labels[i] : null })),
        }),
      },
    };

    // The pose of scene `kind` at t s since it started looping.
    function pose(kind, t, reduced) {
      const sc = scenes[kind];
      const n = Math.floor(t / sc.loop);
      const p = sc.pose(t - n * sc.loop, sc.carry && n % 2 ? 'white' : 'black', reduced);
      return Object.assign({ y: 0, splash: false }, p);
    }

    const blot = (y, shade) => `<g class="blot ${shade}" transform="translate(${BLOT_X} ${n1(GROUND - 13 - y)}) scale(.6)">` +
      `<path class="body" d="${BODY}"/><circle class="eye" cx="5" cy="-6" r="4"/><circle class="eye" cx="14" cy="-6" r="4"/></g>`;
    const drops = [0, 1, 2, 3, 4, 5].map((i) => {
      const a = (i / 6) * Math.PI * 2;
      return `<circle class="drop" cx="${n1(BLOT_X + Math.cos(a) * 20)}" cy="${n1(GROUND - 13 + Math.sin(a) * 20)}" r="2.6"/>`;
    }).join('');
    const ground = `<path class="ground" d="M0 ${GROUND}H${W}"/><path class="ticks" d="M18 ${GROUND + 9}h14M92 ${GROUND + 14}h9M150 ${GROUND + 8}h18M206 ${GROUND + 15}h10"/>`;
    const HATCH = '<defs><pattern id="dg-hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">' +
      '<rect class="paper" width="5" height="5"/><path class="hatch" d="M0 0V5"/></pattern></defs>';
    const SPLIT = n1(G.HALF_H * SCALE);

    function thing(o) {
      const x = n1(o.x);
      if (x > W || x + 80 < 0) return ''; // out of view, its flick label too
      if (o.kind === 'rock') {
        return `<path class="rock" d="M${x} ${GROUND}l3-17 12 3 3 14z"/>` +
          `<path class="hatch" d="M${n1(x + 4)} ${GROUND}l5-14M${n1(x + 9)} ${GROUND}l5-14M${n1(x + 14)} ${GROUND}l3-8"/>`;
      }
      if (o.kind === 'half') {
        return `<rect class="gate ${o.top}" x="${x}" y="0" width="${GATE_W}" height="${n1(GROUND - SPLIT)}"/>` +
          `<rect class="gate ${o.bottom}" x="${x}" y="${n1(GROUND - SPLIT)}" width="${GATE_W}" height="${SPLIT}"/>`;
      }
      let out = o.hatched
        ? `<rect class="gate hatched" x="${x}" y="0" width="${GATE_W}" height="${GROUND}" fill="url(#dg-hatch)"/>`
        : `<rect class="gate ${o.shade}" x="${x}" y="0" width="${GATE_W}" height="${GROUND}"/>`;
      if (o.seam) out += `<rect class="seam ${o.seam}" x="${n1(x + (GATE_W - SEAM_W) / 2)}" y="0" width="${SEAM_W}" height="${GROUND}"/>`;
      if (o.flick) { // the close call's ink flick, as main.js draws it, at half its size
        out += `<path class="flick" d="M${n1(x + GATE_W)} 20q12-5 15-16"/><text x="${n1(x + GATE_W + 17)}" y="16">${o.flick}</text>`;
      }
      return out;
    }

    // Scene `kind`'s drawing at t s, as the inside of its SVG; reduced draws as reduced motion does.
    function frame(kind, t, reduced) {
      const p = pose(kind, t, reduced);
      const things = p.things.map(thing).join('');
      return (things.includes('dg-hatch') ? HATCH : '') + ground + things + blot(p.y, p.shade) + (p.splash ? drops : '');
    }

    // The SVG for scene `kind`, a picture with a label, to draw frames into.
    const svg = (kind) => `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${scenes[kind].label}"></svg>`;

    return { W, FRONT, MEET, PEAK, SPLIT, unlock, labels, closeLead, scenes, pose, frame, svg };
  }

  if (typeof module !== 'undefined') {
    module.exports = make;
    return;
  }

  const D = make(window.VectorRunner);
  const root = document.documentElement;
  const howto = document.querySelector('[data-screen="howto"]');
  const figures = Array.prototype.map.call(document.querySelectorAll('[data-diagram]'), (el) => {
    el.innerHTML = D.svg(el.dataset.diagram);
    return { kind: el.dataset.diagram, svg: el.firstChild };
  });
  for (const el of document.querySelectorAll('[data-unlock]')) el.textContent = D.unlock;

  let raf = 0;
  let start = 0;
  function draw(t, reduced) {
    for (const f of figures) f.svg.innerHTML = D.frame(f.kind, reduced ? D.scenes[f.kind].still : t, reduced);
  }
  function loop(now) {
    draw((now - start) / 1000, false);
    raf = requestAnimationFrame(loop);
  }
  // Runs the scenes from their start while How to play shows; otherwise draws nothing.
  function sync() {
    cancelAnimationFrame(raf);
    raf = 0;
    if (howto.hidden) return;
    if (root.dataset.motion === 'reduced') draw(0, true);
    else {
      start = performance.now();
      draw(0, false);
      raf = requestAnimationFrame(loop);
    }
  }
  const watch = new MutationObserver(sync);
  watch.observe(howto, { attributes: true, attributeFilter: ['hidden'] });
  watch.observe(root, { attributes: true, attributeFilter: ['data-motion'] });
  sync();
})();
