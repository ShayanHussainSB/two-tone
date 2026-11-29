// Touch and phone: src/main.js run in Node against a fake page, so taps can be driven and the
// moves they feed to the game seen. The fake has only what main.js touches.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const G = require('../src/game.js');

const root = path.join(__dirname, '..');
const MAIN = fs.readFileSync(path.join(root, 'src/main.js'), 'utf8');
const WIDTH = 400; // the phone's screen width in CSS px, portrait

const HEIGHT = (WIDTH * 240) / 800; // the canvas's height on that screen

// store: the page's localStorage as a plain object, or 'blocked' for storage that throws.
// extra: more globals for the page, such as an AudioContext.
function page(store = {}, extra = {}) {
  const listeners = {};
  const inputs = []; // the input each game step was given
  const modes = []; // the mode passed to each createGame
  let texts = []; // { str, x, y, fill } for each fillText in the last frame drawn
  // Drawing does nothing here but keep what it sets, and the text it writes.
  const ctx = new Proxy({}, {
    get: (t, k) => (k === 'fillText' ? (str, x, y) => texts.push({ str, x, y, fill: t.fillStyle })
      : k in t ? t[k] : () => {}),
  });
  const canvas = {
    width: 800, height: 240, getContext: () => ctx,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: WIDTH, height: HEIGHT }),
  };
  const muteButton = {
    textContent: '', attrs: {}, on: {},
    setAttribute(k, v) { this.attrs[k] = v; },
    addEventListener(type, fn) { this.on[type] = fn; },
  };
  let nextFrame = null;
  let now = 0;
  const win = {
    VectorRunner: {
      ...G,
      step: (s, dt, input) => { inputs.push({ ...input }); G.step(s, dt, input); },
      createGame: (seed, mode) => { modes.push(mode); return G.createGame(seed, mode); },
    },
    document: { getElementById: (id) => (id === 'game' ? canvas : muteButton) },
    localStorage: store === 'blocked'
      ? { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } }
      : { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } },
    performance: { now: () => now },
    requestAnimationFrame: (fn) => { nextFrame = fn; },
    matchMedia: () => ({ matches: true }),
    innerWidth: WIDTH,
    addEventListener(type, fn, opts) { listeners[type] = { fn, opts }; },
  };
  Object.assign(win, extra);
  win.window = win;
  vm.runInNewContext(MAIN, win);
  return {
    listeners, inputs, muteButton, modes, store,
    get texts() { return texts; },
    frame(ms = 16) { texts = []; now += ms; nextFrame(now); },
    // A finger down at (x, y) on `target`; returns whether the page stopped the browser's default.
    touch(x, target = canvas, y = 10) {
      let prevented = false;
      listeners.touchstart.fn({ target, changedTouches: [{ clientX: x, clientY: y }], preventDefault: () => { prevented = true; } });
      listeners.touchend.fn({ target });
      return prevented;
    },
    key(code) { listeners.keydown.fn({ code, repeat: false, preventDefault() {} }); },
    // The last frame's text containing str, and a tap on it (canvas px to the screen's px).
    textWith(str) { return texts.find((t) => t.str.includes(str)); },
    tapText(str) {
      const t = texts.find((u) => u.str === str);
      assert.ok(t, `"${str}" is drawn`);
      this.touch((t.x * WIDTH) / 800, canvas, ((t.y - 6) * HEIGHT) / 240);
    },
    // Runs frames until the run ends, with no moves; the last frame is drawn on the game-over card.
    die() { for (let i = 0; i < 2000 && !texts.some((t) => t.str === 'Game over'); i++) this.frame(); },
  };
}

test('a tap anywhere starts the run, and the tap stops the page scrolling or zooming', () => {
  const p = page();
  p.frame();
  assert.strictEqual(p.inputs.length, 0, 'waits on the start screen');
  assert.strictEqual(p.listeners.touchstart.opts.passive, false, 'so preventDefault takes effect');
  assert.strictEqual(p.touch(WIDTH - 10), true);
  p.frame();
  assert.strictEqual(p.inputs.length, 1, 'running');
});

test('while running, a tap on the left half jumps and on the right half swaps', () => {
  const p = page();
  p.touch(10);
  p.frame();
  p.touch(WIDTH / 2 - 1);
  p.frame();
  p.touch(WIDTH / 2);
  p.frame();
  p.frame();
  assert.deepStrictEqual(p.inputs.slice(1), [
    { jump: true, swap: false },
    { jump: false, swap: true },
    { jump: false, swap: false },
  ]);
});

test('a tap on the mute button mutes, and does not jump, start the run or block its click', () => {
  const p = page();
  assert.strictEqual(p.touch(20, p.muteButton), false, 'the browser still sends the button its click');
  p.muteButton.on.click();
  p.frame();
  assert.strictEqual(p.muteButton.attrs['aria-pressed'], 'true');
  assert.strictEqual(p.inputs.length, 0, 'still on the start screen');
  p.touch(10);
  p.frame();
  p.touch(20, p.muteButton);
  p.muteButton.on.click();
  p.frame();
  assert.strictEqual(p.muteButton.attrs['aria-pressed'], 'false');
  assert.deepStrictEqual(p.inputs.slice(1), [{ jump: false, swap: false }], 'no move from the mute tap');
});

test('the page turns off touch scrolling and zoom, and fits the canvas to the screen', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.match(html, /user-scalable=no/);
  assert.match(html, /touch-action: none/);
  assert.match(html, /overflow: hidden/);
  assert.match(html, /width: min\(100vw, 800px, calc\(100vh \* 800 \/ 240\)\)/, 'the tighter side sets the size');
});

// The mode pick on the start and game-over cards (task 12 replaces it).
const started = (p) => p.modes[p.modes.length - 1];
const nameFill = (p, name) => p.texts.find((t) => t.str === name).fill;

test('Left and Right pick a mode, the picked one marked; Space or Up starts it', () => {
  const p = page();
  p.frame();
  assert.strictEqual(nameFill(p, 'Normal'), '#fff', 'Normal is picked at first: paper letters on ink');
  assert.strictEqual(nameFill(p, 'Ink Rush'), '#000');
  p.key('ArrowRight');
  p.frame();
  assert.strictEqual(nameFill(p, 'Ink Rush'), '#fff', 'Ink Rush marked');
  assert.strictEqual(nameFill(p, 'Normal'), '#000');
  p.key('ArrowRight'); // already the last
  p.key('Space');
  p.frame();
  assert.strictEqual(started(p), 'rush');
  assert.strictEqual(p.inputs.length, 1, 'running');
  p.key('ArrowLeft'); // during a run it picks nothing
  p.die();
  p.frame(500); // past the restart delay
  assert.strictEqual(nameFill(p, 'Ink Rush'), '#fff', 'the game-over card marks the mode just played');
  p.key('ArrowLeft');
  p.key('ArrowUp');
  p.frame();
  assert.strictEqual(started(p), 'normal');
});

test('on touch, a tap on a mode name starts that mode, and a tap anywhere else the picked one', () => {
  const p = page();
  p.frame();
  p.tapText('Ink Rush');
  p.frame();
  assert.strictEqual(started(p), 'rush');
  p.die();
  p.frame(500);
  p.touch(WIDTH - 10, undefined, HEIGHT - 5); // away from the names
  p.frame();
  assert.strictEqual(started(p), 'rush', 'the picked mode is the one last played');
  p.die();
  p.frame(500);
  p.tapText('Normal');
  p.frame();
  assert.strictEqual(started(p), 'normal');
});

test('the last mode played is remembered, and each mode keeps its best under its own key', () => {
  const store = { 'vector-runner.high': '120' }; // a best saved before Ink Rush
  const p = page(store);
  p.frame();
  assert.match(p.textWith('HI').str, /^HI 00120 /, 'Normal reads its best from today\'s key');
  assert.match(p.textWith(' best ').str, /^Normal best 120 /);
  p.key('ArrowRight');
  p.frame();
  assert.match(p.textWith('HI').str, /^HI 00000 /, 'Ink Rush has no best yet');
  assert.match(p.textWith(' best ').str, /^Ink Rush best 0 /);
  p.key('Space');
  assert.strictEqual(store['vector-runner.mode'], 'rush');
  p.die();
  const rushBest = Number(store['vector-runner.high.rush']);
  assert.ok(rushBest > 0, 'Ink Rush saved its best under its key');
  assert.strictEqual(store['vector-runner.high'], '120', 'Normal\'s best untouched');
  assert.match(p.textWith(' best ').str, new RegExp(`Ink Rush best ${rushBest}$`));

  const again = page(store); // the page opened again
  again.frame();
  assert.strictEqual(nameFill(again, 'Ink Rush'), '#fff', 'Ink Rush is picked');
  assert.match(again.textWith('HI').str, new RegExp(`^HI ${String(rushBest).padStart(5, '0')} `));
  again.key('ArrowLeft');
  again.frame();
  assert.match(again.textWith('HI').str, /^HI 00120 /);
});

test('with storage blocked, both modes still pick and play', () => {
  for (const [key, mode] of [['ArrowLeft', 'normal'], ['ArrowRight', 'rush']]) {
    const p = page('blocked');
    p.frame();
    p.key(key);
    p.key('Space');
    p.frame();
    assert.strictEqual(started(p), mode);
    assert.strictEqual(p.inputs.length, 1, `${mode} runs`);
    p.die();
    assert.ok(p.textWith('Game over'), `${mode} ends and shows its card`);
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
    const p = page({}, { AudioContext });
    p.touch(10); // a tap starts the run, and its touchend wakes the audio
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
