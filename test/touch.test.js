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

function page() {
  const listeners = {};
  const inputs = []; // the input each game step was given
  const ctx = new Proxy({}, { get: () => () => {} }); // drawing does nothing here
  const canvas = { width: 800, height: 240, getContext: () => ctx };
  const muteButton = {
    textContent: '', attrs: {}, on: {},
    setAttribute(k, v) { this.attrs[k] = v; },
    addEventListener(type, fn) { this.on[type] = fn; },
  };
  let nextFrame = null;
  let now = 0;
  const win = {
    VectorRunner: { ...G, step: (s, dt, input) => { inputs.push({ ...input }); G.step(s, dt, input); } },
    document: { getElementById: (id) => (id === 'game' ? canvas : muteButton) },
    localStorage: { getItem: () => null, setItem: () => {} },
    performance: { now: () => now },
    requestAnimationFrame: (fn) => { nextFrame = fn; },
    matchMedia: () => ({ matches: true }),
    innerWidth: WIDTH,
    addEventListener(type, fn, opts) { listeners[type] = { fn, opts }; },
  };
  win.window = win;
  vm.runInNewContext(MAIN, win);
  return {
    listeners, inputs, muteButton,
    frame() { now += 16; nextFrame(now); },
    // A finger down at x on `target`; returns whether the page stopped the browser's default.
    touch(x, target = canvas) {
      let prevented = false;
      listeners.touchstart.fn({ target, changedTouches: [{ clientX: x }], preventDefault: () => { prevented = true; } });
      listeners.touchend.fn({ target });
      return prevented;
    },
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
