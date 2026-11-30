// How to play's diagrams (src/diagrams.js): each scene follows game.js's rules and figures, read from
// it, not copied. Every check runs twice: on game.js, and on game.js with those figures changed.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const G = require('../src/game.js');
const make = require('../src/diagrams.js');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const TICK = 1 / 60; // the frames sampled, a second's worth at a time
const KINDS = ['rock', 'gate', 'half', 'flicker', 'splash', 'combo'];
const other = (shade) => (shade === 'black' ? 'white' : 'black');

// game.js run afresh with the figures the diagrams use changed: a scene that follows these reads them.
function doctored() {
  let src = read('src/game.js');
  for (const [a, b] of [
    ['FLICKER_HOLD = 0.2;', 'FLICKER_HOLD = 0.3;'], ['FLICKER_SETTLE = 0.5;', 'FLICKER_SETTLE = 0.6;'],
    ['SPLASH = 0.1;', 'SPLASH = 0.05;'], ['CLOSE_TIME = 0.25;', 'CLOSE_TIME = 0.3;'], ['CLOSE_BONUS = 10;', 'CLOSE_BONUS = 15;'],
    ['JUMP_SPEED = 820;', 'JUMP_SPEED = 760;'],
    ["{ name: 'flicker gate', unlock: 20,", "{ name: 'flicker gate', unlock: 25,"],
    ["{ name: 'gate, flicker gate', unlock: 20,", "{ name: 'gate, flicker gate', unlock: 25,"],
  ]) {
    assert.ok(src.includes(a), `game.js still has ${a}`);
    src = src.replace(a, b);
  }
  const m = { exports: {} };
  vm.runInNewContext(src, { module: m });
  assert.strictEqual(m.exports.FLICKER_HOLD, 0.3);
  return m.exports;
}
const GAMES = [['game.js', G], ['game.js with its figures changed', doctored()]];

// Each frame of `loops` loops of scene `kind`, at 60 a second. Sampled mid-frame: a frame landing just
// on the end of a hold could fall either side of it, by a rounding.
function frames(D, kind, loops = 2, reduced = false) {
  const n = Math.round((D.scenes[kind].loop * loops) / TICK);
  return Array.from({ length: n }, (_, i) => Object.assign({ t: (i + 0.5) * TICK }, D.pose(kind, (i + 0.5) * TICK, reduced)));
}
const inView = (D, o) => o.x < D.W && o.x + 12 > 0;

// Scene `kind`'s first loop played in the game itself, in Ink Rush (a steady speed): each thing on its
// track meets the runner's front when it meets the blot, and the swaps and jumps come when the blot's
// do. Returns the game's state and the obstacles it ran into.
function replay(g, D, kind) {
  const f = frames(D, kind, 1);
  const s = g.createGame(1, 'rush');
  s.nextSpawnX = Infinity;
  const end = f[f.length - 1];
  const obstacles = end.things.map((o, j) => {
    const meet = f.find((x) => x.things[j].x <= D.FRONT).t;
    const x = s.x + g.HALF_W + s.speed * meet;
    if (o.kind === 'rock') return { kind: 'rock', x, w: 30, h: 30 };
    if (o.kind === 'half') return { kind: 'half', top: o.top, bottom: o.bottom, x, w: 24, h: g.HALF_H };
    return { kind: 'gate', shade: o.shade, flicker: kind === 'flicker', x, w: 24, h: Infinity };
  });
  s.obstacles.push(...obstacles);
  for (let i = 0; i < f.length && !s.over; i++) {
    const swap = i > 0 && f[i].shade !== f[i - 1].shade;
    const jump = i > 0 && f[i].y > 0 && f[i - 1].y === 0;
    g.step(s, TICK, { swap, jump });
  }
  return { s, obstacles };
}

for (const [name, g] of GAMES) {
  const D = make(g);

  test(`each scene is a run the game agrees with (${name})`, () => {
    for (const kind of ['rock', 'gate', 'half', 'flicker', 'combo']) {
      const { s, obstacles } = replay(g, D, kind);
      assert.strictEqual(s.over, false, `${kind}: the blot gets through`);
      assert.strictEqual(s.gatesPassed, obstacles.filter((o) => o.kind !== 'rock').length, kind);
    }
    const { s } = replay(g, D, 'splash');
    assert.strictEqual(s.over, true, 'splash: the late swap hits the gate');
    assert.ok(s.time - s.swapAt <= g.SPLASH + 1e-9, 'in its splash');
  });

  test(`the flicker gate blinks and holds each shade as the game does, then settles before the blot reaches it (${name})`, () => {
    const all = frames(D, 'flicker');
    const loop = D.scenes.flicker.loop;
    const blinks = [];
    const finals = [];
    for (const k of [0, 1]) {
      const f = all.filter((x) => Math.floor(x.t / loop + 1e-9) === k).map((x) => Object.assign({}, x, { gate: x.things[0] }));
      const settle = f.find((x) => !x.gate.blinking).t;
      const meet = f.find((x) => x.gate.x <= D.FRONT).t;
      assert.ok(Math.abs(meet - settle - g.FLICKER_SETTLE) < TICK + 1e-9, `settles FLICKER_SETTLE s before the meet: ${meet - settle}`);
      // While it blinks: each hold is FLICKER_HOLD, all of them whole, from the loop's start to the settle.
      const changes = f.filter((x, i) => i > 0 && x.gate.blinking && x.gate.shade !== f[i - 1].gate.shade).map((x) => x.t);
      assert.ok(changes.length >= 3, `${changes.length} changes`);
      [k * loop, ...changes, settle].reduce((a, b) => {
        assert.ok(Math.abs(b - a - g.FLICKER_HOLD) < TICK + 1e-9, `a hold of ${b - a} s`);
        return b;
      });
      blinks.push(f.filter((x) => x.gate.blinking).map((x) => x.gate.shade).join());
      // From the settle: its shade, and the seam down its middle in the other tone, still until it has left.
      const final = f[f.length - 1].gate.shade;
      finals.push(final);
      for (const x of f) assert.strictEqual(x.gate.seam, x.gate.blinking ? null : other(final), `t ${x.t}`);
      assert.strictEqual(f.find((x) => x.t >= meet).shade, final, 'the blot is in its shade when they meet');
    }
    assert.deepStrictEqual(finals.sort(), ['black', 'white'], 'it settles on either shade');
    assert.strictEqual(blinks[0], blinks[1], 'and blinks the same for both, so the blink gives no hint');
    // What shows: no more than 3 flashes in any second (a flash is a change and its change back, as
    // game.js counts them for WCAG 2.3.1), the wrap from one loop to the next included.
    const looks = all.map((x) => (inView(D, x.things[0]) ? `${x.things[0].shade} ${x.things[0].seam}` : 'gone'));
    const at = looks.map((l, i) => (i > 0 && l !== looks[i - 1] && l !== 'gone' && looks[i - 1] !== 'gone' ? i * TICK : null)).filter((t) => t !== null);
    for (const t of at) assert.ok(at.filter((u) => u >= t && u < t + 1).length <= 6, `changes in the second from ${t}`);
    assert.ok(at.length >= 4, 'it does blink in view');
  });

  test(`under reduced motion the flicker gate is hatched until it settles, then plain, with no seam (${name})`, () => {
    for (const x of frames(D, 'flicker', 2, true)) {
      assert.strictEqual(x.things[0].hatched, x.things[0].blinking);
      assert.strictEqual(x.things[0].seam, null);
    }
    const still = D.frame('flicker', D.scenes.flicker.still, true);
    assert.match(still, /class="gate hatched"/, 'its still frame shows the hatched gate');
    assert.doesNotMatch(still, /seam/);
    assert.ok(inView(D, D.pose('flicker', D.scenes.flicker.still, true).things[0]), 'in view');
  });

  test(`the combo's flicks read as the game's own: its close calls in a row (${name})`, () => {
    const labels = [1, 2, 3].map(g.closeLabel);
    assert.deepStrictEqual(D.labels, labels);
    const { s, obstacles } = replay(g, D, 'combo');
    assert.deepStrictEqual(obstacles.map((o) => o.close && g.closeLabel(o.mult)), labels, 'the game scores each as a close call, with those words');
    assert.strictEqual(s.combo, 3);
    // Each flick shows from its gate's meet on, as main.js draws it from the touch.
    const f = frames(D, 'combo', 1);
    for (const j of [0, 1, 2]) {
      const meet = f.find((x) => x.things[j].x <= D.FRONT).t;
      for (const x of f) assert.strictEqual(x.things[j].flick, x.t >= meet ? labels[j] : null);
    }
    const end = D.frame('combo', D.scenes.combo.still, false);
    for (const l of labels.slice(0, 2)) assert.ok(end.includes(`>${l}</text>`), `its still frame shows ${l}`);
  });

  test(`the flicker gate's tag says where it appears: from the start in Ink Rush, after its unlock in Normal (${name})`, () => {
    const flickers = g.PATTERNS.filter((p) => p.items.some((i) => i[0] === 'flicker'));
    assert.strictEqual(D.unlock, Math.min(...flickers.map((p) => p.unlock)));
    // The first flicker gate each of ten runs places, in s, hits ignored: never before the unlock in
    // Normal, and well before it in Ink Rush.
    const first = (mode, seed) => {
      const s = g.createGame(seed, mode);
      while (!s.obstacles.some((o) => o.flicker) && s.time < 60) {
        g.step(s, TICK, {});
        s.over = false;
      }
      return s.time;
    };
    const seeds = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    assert.ok(seeds.every((seed) => first('normal', seed) >= D.unlock), 'Normal: none before the unlock');
    assert.ok(seeds.some((seed) => first('rush', seed) < 5), 'Ink Rush: from the start');
  });
}

test('the combo shows +10 x1, +20 x2 and +30 x3, as the game\'s flick draws them', () => {
  assert.deepStrictEqual(make(G).labels, ['+10 x1', '+20 x2', '+30 x3']);
  assert.strictEqual(make(G).unlock, 20);
});

test('six scenes, each a picture with a role and a label, a title and a caption; no figure is written twice', () => {
  const D = make(G);
  const html = read('index.html');
  const items = [...html.matchAll(/<li><span class="no">[AB][1-3]<\/span><h2>([^<]+)<\/h2><div class="dg" data-diagram="(\w+)"><\/div><p>([^<]+)<\/p>/g)];
  assert.deepStrictEqual(items.map((m) => m[2]), KINDS);
  for (const kind of KINDS) assert.match(D.svg(kind), /^<svg viewBox="0 0 240 120" role="img" aria-label="[^"<]{10,}"><\/svg>$/, kind);
  assert.match(html, /<p class="when"><span>Side B: from the start<\/span><span>Side A: after <span data-unlock><\/span> seconds<\/span><\/p>/);
  // The figures come from game.js only: the page names no bonus, multiplier or unlock time.
  const howto = html.slice(html.indexOf('<section data-screen="howto"'), html.indexOf('<section data-screen="scores"'));
  assert.doesNotMatch(howto.replace(/<span class="no">[AB][1-3]<\/span>/g, '').replace(/<[^>]*>/g, ''), /\d/, 'How to play has no figure of its own (its track numbers aside)');
  const src = read('src/diagrams.js');
  for (const [k, v] of Object.entries({ FLICKER_HOLD: G.FLICKER_HOLD, FLICKER_SETTLE: G.FLICKER_SETTLE, SPLASH: G.SPLASH, CLOSE_TIME: G.CLOSE_TIME })) {
    assert.ok(!new RegExp(`[^\\d.]${String(v).replace('.', '\\.')}(?!\\d)`).test(src.replace(/^\s*\/\/.*$/gm, '')), `diagrams.js copies ${k} (${v})`);
  }
});

test('each scene holds one still frame under reduced motion, and moves in full motion', () => {
  const D = make(G);
  for (const kind of KINDS) {
    const still = D.scenes[kind].still;
    assert.ok(still >= 0 && still < D.scenes[kind].loop, kind);
    const seen = new Set(frames(D, kind, 1).map((x) => D.frame(kind, x.t, false)));
    assert.ok(seen.size > 30, `${kind} moves`);
    assert.doesNotMatch(D.frame(kind, still, true), /#[0-9a-f]{3}|rgb|opacity|style=/i, `${kind}: ink and paper by class only`);
  }
  // The scenes' telling frames: the blot over the rock and through the half gate's top, the splash on the hit.
  assert.ok(D.pose('rock', D.scenes.rock.still).y > 17, 'over the rock');
  assert.ok(D.pose('half', D.scenes.half.still).y > D.SPLIT, 'above the half gate\'s split');
  assert.strictEqual(D.pose('splash', D.scenes.splash.still).splash, true, 'the splash shows on the hit');
});

test('in full motion the seam is a rule down the gate\'s middle, the gate\'s full height, as main.js draws it', () => {
  const D = make(G);
  const f = frames(D, 'flicker', 1).find((x) => !x.things[0].blinking && inView(D, x.things[0]));
  const svg = D.frame('flicker', f.t, false);
  const gate = svg.match(/<rect class="gate (black|white)" x="([\d.-]+)" y="0" width="12" height="96"\/>/);
  const seam = svg.match(/<rect class="seam (black|white)" x="([\d.-]+)" y="0" width="2" height="96"\/>/);
  assert.ok(gate && seam, svg);
  assert.strictEqual(seam[1], other(gate[1]), 'in the other tone to its fill');
  assert.ok(Math.abs(Number(seam[2]) - (Number(gate[2]) + 5)) < 0.11, 'centred: (12 - 2) / 2 in');
  // main.js: a 4 px rule on the 24 px gate, at sx + (o.w - 4) / 2, from y 0 to GROUND_Y.
  assert.match(read('src/main.js'), /ctx\.fillRect\(sx \+ \(o\.w - 4\) \/ 2, 0, 4, GROUND_Y\);/);
});
