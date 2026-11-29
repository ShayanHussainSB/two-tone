// The theatre: src/page.js, src/main.js and src/screens.js run in Node against a fake page, so keys,
// taps and clicks can be driven and what reaches the game seen. The fake has only what they touch.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const G = require('../src/game.js');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const SCRIPTS = ['src/page.js', 'src/main.js', 'src/screens.js'].map((f) => [f, read(f)]);
const WIDTH = 400; // the lit screen's width in CSS px

// An element with what the scripts use. tag decides what closest('button, ...') finds.
function element(doc, tag, props = {}) {
  const on = {};
  const classes = new Set();
  return Object.assign({
    tag, hidden: false, dataset: {}, textContent: '', attrs: {}, on, classes,
    classList: { toggle: (c, force) => (force ? classes.add(c) : classes.delete(c)) },
    addEventListener(type, fn, opts) { on[type] = { fn, opts }; },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    focus() { doc.activeElement = this; },
    closest(sel) { return sel.split(/,\s*/).includes(tag) ? this : null; },
    click() { if (on.click) on.click.fn({ target: this }); },
  }, props);
}

// store: the page's localStorage as a plain object, or 'blocked' for storage that throws.
// extra: more globals for the page, such as an AudioContext. reduce: the device asks for reduced motion.
function page({ store = {}, extra = {}, reduce = false } = {}) {
  const doc = { activeElement: null, documentElement: { dataset: {} } };
  const el = (tag, props) => element(doc, tag, props);
  doc.body = el('body');
  const listeners = {}; // window's: type -> [fn]
  const inputs = []; // the input each game step was given
  const games = []; // each state createGame made
  const calls = []; // [name, args, fillStyle] for each fillRect and clip in the last frame drawn
  const ctx = new Proxy({}, {
    get: (t, k) => (k === 'fillRect' || k === 'clip' ? (...a) => calls.push([k, a, t.fillStyle]) : k in t ? t[k] : () => {}),
  });
  const ids = {
    game: el('canvas', { width: 800, height: 240, getContext: () => ctx }),
    screen: el('div', { getBoundingClientRect: () => ({ left: 0, top: 0, width: WIDTH, height: 120 }) }),
    mute: el('button'), motion: el('button'), retry: el('button'), over: el('div', { hidden: true }),
    'p-reel': el('p'), 'over-score': el('b'), 'over-mode': el('span'), 'over-best': el('b'),
  };
  const headings = {};
  const screens = ['title', 'howto', 'scores', 'play'].map((name) => {
    headings[name] = name === 'play' ? ids.screen : el('h1');
    return el('section', { dataset: { screen: name }, hidden: name !== 'title', querySelector: () => headings[name] });
  });
  const buttons = (attr, values) => values.map((v) => el('button', { dataset: { [attr]: v } }));
  const all = {
    '[data-screen]': screens,
    '[data-start]': buttons('start', ['normal', 'rush']),
    '[data-go]': buttons('go', ['howto', 'scores']),
    '[data-back]': buttons('back', ['howto', 'scores', 'bar', 'over']),
  };
  doc.getElementById = (id) => ids[id];
  doc.querySelectorAll = (sel) => all[sel];
  const os = { matches: reduce, on: null, addEventListener(t, fn) { this.on = fn; } };
  let nextFrame = null;
  let now = 0;
  let armed = null; // the button a Space keydown armed, clicked on its keyup
  const keyEvent = (code, opts) => ({ code, key: code === 'Escape' ? 'Escape' : code, repeat: false, target: doc.activeElement || doc.body,
    ctrlKey: false, metaKey: false, altKey: false, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, ...opts });
  const win = {
    VectorRunner: {
      ...G,
      step: (s, dt, input) => { inputs.push({ ...input }); G.step(s, dt, input); },
      createGame: (seed, mode) => { const s = G.createGame(seed, mode); games.push(s); return s; },
    },
    document: doc,
    localStorage: store === 'blocked'
      ? { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } }
      : { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } },
    performance: { now: () => now },
    requestAnimationFrame: (fn) => { nextFrame = fn; },
    matchMedia: (q) => { assert.strictEqual(q, '(prefers-reduced-motion: reduce)'); return os; },
    scrollTo() {},
    addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
  };
  Object.assign(win, extra);
  win.window = win;
  vm.createContext(win);
  for (const [file, src] of SCRIPTS) vm.runInContext(src, win, { filename: file });
  return {
    win, doc, ids, all, inputs, games, store, listeners, calls, os,
    get state() { return games[games.length - 1]; },
    get focus() { return doc.activeElement; },
    get shown() { return screens.filter((s) => !s.hidden).map((s) => s.dataset.screen); },
    screen: (name) => screens.find((s) => s.dataset.screen === name),
    heading: (name) => headings[name],
    frame(ms = 16) { calls.length = 0; now += ms; nextFrame(now); },
    wait(ms) { now += ms; },
    // A key going down on the focused element. As in a browser, Space on a button the page left alone
    // arms the button, and the release (up) clicks it if the page leaves that alone too.
    down(code, opts = {}) {
      const e = keyEvent(code, opts);
      for (const fn of listeners.keydown) fn(e);
      if (code === 'Space' && !e.defaultPrevented && e.target.tag === 'button') armed = e.target;
      return e;
    },
    up(code) {
      const e = keyEvent(code);
      for (const fn of listeners.keyup || []) fn(e);
      const b = armed;
      armed = null;
      if (code === 'Space' && b && !e.defaultPrevented && e.target === b) b.click();
      return e;
    },
    key(code, opts) { const e = this.down(code, opts); this.up(code); return e; },
    // A finger down at x on the lit screen; returns whether the page stopped the browser's default.
    touch(x) {
      let prevented = false;
      ids.screen.on.touchstart.fn({ target: ids.screen, changedTouches: [{ clientX: x, clientY: 10 }], preventDefault: () => { prevented = true; } });
      for (const fn of listeners.touchend) fn({ target: ids.screen });
      return prevented;
    },
    start(mode) { all['[data-start]'].find((b) => b.dataset.start === mode).click(); },
    // Runs frames with no moves until the run ends.
    die() { for (let i = 0; i < 5000 && ids.over.hidden; i++) this.frame(); assert.strictEqual(ids.over.hidden, false, 'the run ended'); },
  };
}

test('off the Play screen, game keys and taps reach no game, and taps are left to the page', () => {
  const p = page();
  const made = p.games.length;
  p.frame();
  for (const code of ['Space', 'ArrowUp', 'ArrowDown']) {
    assert.strictEqual(p.key(code).defaultPrevented, false, `${code} is left to the page`);
  }
  assert.strictEqual(p.touch(10), false, 'a tap is not swallowed');
  p.frame();
  assert.strictEqual(p.games.length, made, 'no run started');
  assert.strictEqual(p.inputs.length, 0, 'no step taken');
  assert.strictEqual(p.listeners.touchstart, undefined, 'nothing listens for touches on the whole window');
  assert.strictEqual(p.ids.screen.on.touchstart.opts.passive, false, 'on the lit screen, so its preventDefault takes effect');
  p.all['[data-go]'][0].click(); // How to play
  p.key('Space');
  p.touch(10);
  p.frame();
  assert.strictEqual(p.inputs.length, 0, 'nor on How to play');
});

test('Space on a focused button presses the button, and only that', () => {
  const p = page();
  const normal = p.all['[data-start]'][0];
  normal.focus();
  assert.strictEqual(p.key('Space').defaultPrevented, false);
  assert.strictEqual(p.state.mode, 'normal');
  assert.deepStrictEqual(p.shown, ['play']);
  assert.strictEqual(p.focus, p.ids.screen, 'Play focuses its labelled screen');
  p.frame();
  assert.deepStrictEqual(p.inputs, [{ jump: false, swap: false }], 'the press that started it is not also a jump');
  p.all['[data-back]'][2].focus(); // Back in the bar, mid-run
  p.key('Space');
  assert.deepStrictEqual(p.shown, ['title'], 'Space pressed Back');
});

test('each reel starts its own mode, and the bar names it', () => {
  for (const [mode, reel] of [['normal', 'Reel one · Normal'], ['rush', 'Reel two · Ink Rush']]) {
    const p = page();
    p.start(mode);
    assert.strictEqual(p.state.mode, mode);
    assert.strictEqual(p.ids['p-reel'].textContent, reel);
    assert.strictEqual(p.store['vector-runner.mode'], mode, 'kept as the last mode played');
    p.frame();
    assert.strictEqual(p.inputs.length, 1, `${mode} runs`);
  }
});

test('in a run, Space or Up jumps and Down swaps; a tap on the left half jumps, on the right half swaps', () => {
  const p = page();
  p.start('normal');
  for (const code of ['Space', 'ArrowUp', 'ArrowDown']) {
    assert.strictEqual(p.key(code).defaultPrevented, true, `${code} does not scroll the page`);
    p.frame();
  }
  assert.strictEqual(p.touch(WIDTH / 2 - 1), true);
  p.frame();
  assert.strictEqual(p.touch(WIDTH / 2), true);
  p.frame();
  p.frame();
  assert.deepStrictEqual(p.inputs, [
    { jump: true, swap: false }, { jump: true, swap: false }, { jump: false, swap: true },
    { jump: true, swap: false }, { jump: false, swap: true }, { jump: false, swap: false },
  ]);
});

test('game over shows the card with the score and the mode\'s best, focused on Retry', () => {
  const p = page({ store: { 'vector-runner.high.rush': '5000' } });
  p.start('rush');
  p.die();
  assert.strictEqual(p.focus, p.ids.retry);
  assert.strictEqual(p.ids['over-score'].textContent, String(p.state.score));
  assert.strictEqual(p.ids['over-mode'].textContent, 'Ink Rush');
  assert.strictEqual(p.ids['over-best'].textContent, '5,000', 'the best from today\'s key');
  assert.deepStrictEqual(p.shown, ['play'], 'over the stopped run');
});

test('Retry by Up, Space, a tap or the button is instant once 0.4 s have passed since the hit', () => {
  for (const how of ['ArrowUp', 'Space', 'tap', 'button']) {
    const p = page();
    p.start('normal');
    p.die();
    const before = p.games.length;
    const retry = () => {
      if (how === 'tap') p.touch(10);
      else if (how === 'button') p.ids.retry.click();
      else p.key(how); // Space lands on the focused Retry button and presses it
    };
    p.wait(300);
    retry();
    assert.strictEqual(p.games.length, before, `${how} within the guard does nothing`);
    assert.strictEqual(p.ids.over.hidden, false);
    p.wait(200);
    retry();
    assert.strictEqual(p.games.length, before + 1, `${how} after the guard runs again, once`);
    assert.strictEqual(p.state.mode, 'normal', 'the same reel');
    assert.strictEqual(p.ids.over.hidden, true, 'the card is gone at once, with no frame between');
    assert.strictEqual(p.focus, p.ids.screen);
    assert.strictEqual(p.screen('play').classes.has('lights'), true, 'the house was dimmed by the first start');
  }
});

test('a late jump can\'t skip the card: the guard is timed from the press, not the release', () => {
  const late = {
    'Space down inside the guard, up after it': (p) => {
      p.wait(300); p.down('Space'); p.wait(200);
      assert.ok(p.up('Space').defaultPrevented, 'its release is kept from the button too, for browsers that click on it anyway');
    },
    'Space held through the hit, repeating, let go after the guard': (p) => {
      for (let t = 0; t < 600; t += 50) { p.down('Space', { repeat: t > 0 }); p.wait(50); }
      p.up('Space');
    },
    'a tap on Retry begun inside the guard, lifted after it': (p) => {
      p.wait(300); p.ids.retry.on.pointerdown.fn({}); p.wait(200); p.ids.retry.click();
    },
  };
  for (const [name, press] of Object.entries(late)) {
    const p = page();
    p.start('normal');
    p.die();
    const before = p.games.length;
    press(p);
    assert.strictEqual(p.games.length, before, `${name}: no retry`);
    assert.strictEqual(p.ids.over.hidden, false, `${name}: the card stays`);
    p.key('Space');
    assert.strictEqual(p.games.length, before + 1, `${name}: then a fresh press retries`);
  }
});

test('Space on the card\'s Back still presses Back', () => {
  const p = page();
  p.start('normal');
  p.die();
  p.all['[data-back]'][3].focus();
  p.key('Space');
  assert.deepStrictEqual(p.shown, ['title']);
});

test('Back from the game-over card goes to the title', () => {
  const p = page();
  p.start('rush');
  p.die();
  p.all['[data-back]'][3].click();
  assert.deepStrictEqual(p.shown, ['title']);
  assert.strictEqual(p.ids.over.hidden, true);
  assert.strictEqual(p.focus, p.heading('title'));
});

test('Esc or Back mid-run ends the run and scores it like any other end', () => {
  for (const leave of [(p) => p.key('Escape'), (p) => p.all['[data-back]'][2].click()]) {
    const p = page({ store: { 'vector-runner.high': '3' } });
    p.start('normal');
    for (let i = 0; i < 120; i++) p.frame(); // 2 s on an open track
    const score = p.state.score;
    assert.ok(score > 3 && !p.state.over, `running, at ${score}`);
    leave(p);
    assert.strictEqual(p.state.over, true, 'the run ended');
    assert.strictEqual(p.store['vector-runner.high'], String(score), 'and its score is kept as the best');
    assert.deepStrictEqual(p.shown, ['title']);
    assert.strictEqual(p.focus, p.heading('title'));
    const steps = p.inputs.length;
    p.frame();
    p.key('Space');
    assert.strictEqual(p.inputs.length, steps, 'nothing runs on');
  }
});

test('Esc or Back returns to the title from every screen, with its heading focused', () => {
  const p = page();
  for (const [i, name] of ['howto', 'scores'].entries()) {
    p.all['[data-go]'][i].click();
    assert.deepStrictEqual(p.shown, [name]);
    assert.strictEqual(p.focus, p.heading(name));
    p.key('Escape');
    assert.deepStrictEqual(p.shown, ['title']);
    assert.strictEqual(p.focus, p.heading('title'));
    p.all['[data-go]'][i].click();
    p.all['[data-back]'][i].click();
    assert.deepStrictEqual(p.shown, ['title']);
  }
  assert.strictEqual(p.key('Escape').defaultPrevented, false, 'Esc on the title is left alone');
});

test('the iris runs only between menu screens; Play is a straight cut, under a house-lights fade', () => {
  const p = page();
  p.all['[data-go]'][0].click();
  assert.strictEqual(p.screen('howto').classes.has('iris'), true);
  p.key('Escape');
  assert.strictEqual(p.screen('title').classes.has('iris'), true);
  p.start('normal');
  assert.strictEqual(p.screen('play').classes.has('iris'), false);
  assert.strictEqual(p.screen('play').classes.has('lights'), true);
  p.key('Escape');
  assert.strictEqual(p.screen('title').classes.has('iris'), false, 'out of Play: a cut');
});

test('under reduced motion there is no iris and no fade', () => {
  const p = page({ reduce: true });
  assert.strictEqual(p.doc.documentElement.dataset.motion, 'reduced');
  p.all['[data-go]'][0].click();
  assert.strictEqual(p.screen('howto').classes.has('iris'), false);
  p.key('Escape');
  p.start('rush');
  assert.strictEqual(p.screen('play').classes.has('lights'), false);
});

test('Motion: the button steps Full, Reduced and the device, is kept, and follows a live device change', () => {
  const p = page();
  const motion = p.ids.motion;
  const html = p.doc.documentElement.dataset;
  assert.deepStrictEqual([motion.textContent, html.motion], ['Motion: device', 'full']);
  p.os.matches = true;
  p.os.on();
  assert.strictEqual(html.motion, 'reduced', 'the device changed and the page followed');
  motion.click();
  assert.deepStrictEqual([motion.textContent, html.motion, p.store['vector-runner.motion']], ['Motion: full', 'full', 'full']);
  p.os.matches = false;
  p.os.on();
  p.os.matches = true;
  p.os.on();
  assert.strictEqual(html.motion, 'full', 'an override holds whatever the device says');
  motion.click();
  assert.deepStrictEqual([motion.textContent, html.motion], ['Motion: reduced', 'reduced']);
  motion.click();
  assert.deepStrictEqual([motion.textContent, html.motion], ['Motion: device', 'reduced']);
  const again = page({ store: p.store });
  assert.strictEqual(again.ids.motion.textContent, 'Motion: device');
  p.store['vector-runner.motion'] = 'reduced';
  assert.strictEqual(page({ store: p.store }).doc.documentElement.dataset.motion, 'reduced', 'kept for the next visit');
});

test('M mutes on every screen and in a run, in step with the Sound button, but types in a text field', () => {
  const p = page();
  const mute = p.ids.mute;
  p.key('KeyM');
  assert.deepStrictEqual([mute.textContent, mute.attrs['aria-pressed'], p.store['vector-runner.muted']], ['Sound off', 'true', 'true']);
  mute.click();
  assert.deepStrictEqual([mute.textContent, mute.attrs['aria-pressed'], p.store['vector-runner.muted']], ['Sound on', 'false', 'false']);
  p.all['[data-go]'][0].click();
  p.key('KeyM');
  assert.strictEqual(mute.attrs['aria-pressed'], 'true', 'on How to play');
  p.key('Escape');
  p.start('normal');
  p.key('KeyM');
  assert.strictEqual(mute.attrs['aria-pressed'], 'false', 'in a run');
  p.key('KeyM', { target: element(p.doc, 'input') });
  assert.strictEqual(mute.attrs['aria-pressed'], 'false', 'a letter typed in a field');
  p.key('KeyM', { ctrlKey: true });
  assert.strictEqual(mute.attrs['aria-pressed'], 'false', 'a shortcut is the browser\'s');
  assert.strictEqual(page({ store: p.store }).ids.mute.textContent, 'Sound on', 'kept');
});

test('with storage blocked, every screen works and both reels play', () => {
  for (const mode of ['normal', 'rush']) {
    const p = page({ store: 'blocked' });
    p.ids.motion.click();
    p.key('KeyM');
    p.all['[data-go]'][0].click();
    p.key('Escape');
    p.start(mode);
    assert.strictEqual(p.state.mode, mode);
    p.frame();
    p.die();
    p.wait(500);
    p.key('ArrowUp');
    assert.strictEqual(p.ids.over.hidden, true, `${mode} runs again`);
  }
});

// Each full-height gate fill drawn in the last frame, for the gate at screen x sx.
const gateFills = (p, sx) => p.calls.filter(([k, a]) => k === 'fillRect' && Math.round(a[0]) === Math.round(sx) && a[1] === 0);

test('reduced motion draws a blinking flicker gate hatched, then in its final shade; full motion blinks it', () => {
  for (const reduce of [false, true]) {
    const p = page({ reduce });
    p.start('normal');
    const s = p.state;
    s.nextSpawnX = Infinity;
    s.obstacles.push({ kind: 'gate', shade: 'black', flicker: true, x: s.x + G.VIEW_AHEAD - 40, w: 24, h: Infinity });
    const o = s.obstacles[0];
    const seen = new Set();
    let hatched = 0;
    let settled = null;
    for (let i = 0; i < 200; i++) {
      p.frame();
      const sx = 800 - G.VIEW_AHEAD + o.x - s.x;
      const fills = gateFills(p, sx);
      if (G.blinking(s, o)) {
        for (const f of fills) seen.add(f[2]);
        if (p.calls.some(([k]) => k === 'clip')) hatched++;
      } else if (fills.length) settled = fills[0][2];
    }
    if (reduce) {
      assert.deepStrictEqual([...seen], ['#fff'], 'paper only while blinking');
      assert.ok(hatched > 10, 'hatched');
    } else assert.deepStrictEqual([...seen].sort(), ['#000', '#fff'], 'it blinks');
    assert.strictEqual(settled, '#000', 'then shows its shade');
    assert.deepStrictEqual([s.over, s.gatesPassed], [false, 1], 'the black runner passes it either way: collisions are unchanged');
  }
});

test("a browser that can't start audio stays silent: its rejected resume is never an error on the page", async () => {
  // WebKit with no output device: the context stays suspended and every resume() rejects.
  let resumes = 0;
  class AudioContext {
    constructor() { this.state = 'suspended'; this.sampleRate = 8000; }
    createBuffer(c, n) { return { getChannelData: () => new Float32Array(n) }; }
    resume() { resumes++; return Promise.reject(new Error('Failed to start the audio device')); }
  }
  const unhandled = [];
  const onUnhandled = (e) => unhandled.push(e);
  process.on('unhandledRejection', onUnhandled);
  try {
    const p = page({ extra: { AudioContext } });
    p.start('normal');
    p.touch(10); // a tap jumps, and its touchend wakes the audio
    p.frame();
    p.touch(WIDTH - 10); // a swap plays its sound
    p.frame();
    await new Promise((r) => setTimeout(r, 10));
    assert.ok(resumes >= 2, 'both the touchend and the sound woke it');
    assert.strictEqual(p.inputs.length, 2, 'the run goes on');
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
  assert.deepStrictEqual(unhandled, []);
});

test('the viewport lets menus pinch-zoom; only the lit screen takes every touch', () => {
  const html = read('index.html');
  const viewport = html.match(/<meta name="viewport" content="([^"]*)">/)[1];
  assert.doesNotMatch(viewport, /user-scalable|maximum-scale/);
  const touchNone = [...html.matchAll(/([^{}]*)\{[^}]*touch-action:\s*none/g)].map((m) => m[1].trim());
  assert.deepStrictEqual(touchNone, ['.screen'], 'touch-action: none on the play surface only');
  assert.match(html, /<div class="screen" id="screen"/);
});
