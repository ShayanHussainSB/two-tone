// The theatre: src/page.js, src/main.js and src/screens.js run in Node against a fake page, so keys,
// taps and clicks can be driven and what reaches the game seen. The fake has only what they touch.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const G = require('../src/game.js');
const P = require('../src/page.js');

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
    focus() { doc.activeElement = this; if (on.focus) on.focus.fn({ target: this }); },
    closest(sel) { return sel.split(/,\s*/).includes(tag) ? this : null; },
    // detail: 0 for a keyboard's click (Enter, or Space's release), 1 for a mouse's or a tap's
    click(detail = 0) { if (on.click) on.click.fn({ target: this, detail }); },
  }, props);
}

// Both tables full of scores no test run reaches, so a run ends on the game-over card.
const TOP = 100000;
const fullTables = () => {
  const rows = Array.from({ length: 10 }, (_, i) => ({ initials: 'TOP', score: TOP + 9 - i, date: '2026-11-01' }));
  return { 'vector-runner.top.normal': JSON.stringify(rows), 'vector-runner.top.rush': JSON.stringify(rows) };
};

// store: the page's localStorage as a plain object (full tables if not given), or 'blocked' for
// storage that throws.
// extra: more globals for the page, such as an AudioContext. reduce: the device asks for reduced motion.
// coarse: a phone's pointer (pointer: coarse).
function page({ store = fullTables(), extra = {}, reduce = false, coarse = false } = {}) {
  const docKeys = []; // the document's keydown listeners, run after the target's and before the window's
  const doc = { activeElement: null, documentElement: { dataset: {} }, addEventListener(type, fn) { assert.strictEqual(type, 'keydown'); docKeys.push(fn); } };
  const el = (tag, props) => element(doc, tag, props);
  doc.body = el('body');
  const listeners = {}; // window's: type -> [fn]
  const inputs = []; // the input each game step was given
  const games = []; // each state createGame made
  const calls = []; // [name, args, fillStyle, font] for each fillRect, fillText and clip in the last frame drawn; ellipse: its composite
  const ctx = new Proxy({}, {
    get: (t, k) => (['fillRect', 'fillText', 'clip'].includes(k) ? (...a) => calls.push([k, a, t.fillStyle, t.font])
      : k === 'ellipse' ? (...a) => calls.push([k, a, t.globalCompositeOperation]) : k in t ? t[k] : () => {}),
  });
  const ids = {
    game: el('canvas', { width: 800, height: 240, clientWidth: WIDTH, getContext: () => ctx }),
    screen: el('div', { getBoundingClientRect: () => ({ left: 0, top: 0, width: WIDTH, height: 120 }) }),
    mute: el('button'), motion: el('button'), retry: el('button'), over: el('div', { hidden: true }),
    'p-reel': el('p'), 'over-score': el('b'), 'over-mode': el('span'), 'over-best': el('b'),
    keep: el('button'), cast: el('div', { dataset: { mode: 'normal' } }), 'cast-note': el('p', { hidden: true }),
    'top-normal': el('tbody'), 'top-rush': el('tbody'), 'stats-normal': el('p'), 'stats-rush': el('p'),
    'i-score': el('b'), 'i-place': el('span'),
    'pad-jump': el('div'), 'pad-swap': el('div'), 'p-score': el('b'), 'p-best': el('b'),
  };
  for (const i of [0, 1, 2]) ids['i-' + i] = el('input', { dataset: { slot: String(i) }, value: 'A' });
  const headings = {};
  const screens = ['title', 'howto', 'scores', 'initials', 'play'].map((name) => {
    headings[name] = name === 'play' ? ids.screen : el('h1');
    return el('section', { dataset: { screen: name }, hidden: name !== 'title', querySelector: () => headings[name] });
  });
  const buttons = (attr, values) => values.map((v) => el('button', { dataset: { [attr]: v } }));
  const steps = [0, 1, 2].flatMap((i) => ['1', '-1'].map((d) => el('button', { dataset: { step: d, slot: String(i) } })));
  const all = {
    '[data-screen]': screens,
    '[data-start]': buttons('start', ['normal', 'rush']),
    '[data-go]': buttons('go', ['howto', 'scores']),
    '[data-back]': buttons('back', ['howto', 'scores', 'bar', 'over', 'initials']),
    '[data-step]': steps,
    '[data-cast]': buttons('cast', ['normal', 'rush']),
  };
  // What sits on the initials screen: a key there bubbles through it, then the document, then the window.
  const initials = screens.find((s) => s.dataset.screen === 'initials');
  for (const e of [headings.initials, ids['i-0'], ids['i-1'], ids['i-2'], ids.keep, ...steps, all['[data-back]'][4]]) e.parent = initials;
  doc.getElementById = (id) => ids[id];
  doc.querySelectorAll = (sel) => all[sel];
  const os = { matches: reduce, on: null, addEventListener(t, fn) { this.on = fn; } };
  let nextFrame = null;
  let now = 0;
  let timers = []; // [due, fn, id]
  let timerId = 0;
  const advance = (ms) => {
    now += ms;
    for (const t of timers.filter((x) => x[0] <= now)) { timers = timers.filter((x) => x !== t); t[1](); }
  };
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
    setTimeout: (fn, ms) => { timers.push([now + ms, fn, ++timerId]); return timerId; },
    clearTimeout: (id) => { timers = timers.filter((t) => t[2] !== id); },
    requestAnimationFrame: (fn) => { nextFrame = fn; },
    matchMedia: (q) => {
      if (q === '(pointer: coarse)') return { matches: coarse };
      assert.strictEqual(q, '(prefers-reduced-motion: reduce)');
      return os;
    },
    scrollTo() {},
    getComputedStyle: () => ({ borderTopLeftRadius: '0px' }), // square corners: no cut, unless a test says otherwise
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
    frame(ms = 16) { calls.length = 0; advance(ms); nextFrame(now); },
    wait(ms) { advance(ms); },
    // A key going down on the focused element. As in a browser, Space on a button the page left alone
    // arms the button, and the release (up) clicks it if the page leaves that alone too.
    down(code, opts = {}) {
      const e = keyEvent(code, opts);
      for (let t = e.target; t; t = t.parent) if (t.on && t.on.keydown) t.on.keydown.fn(e); // the target, then its screen
      for (const fn of docKeys) fn(e);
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
    // A thumb down on a pad ('jump' or 'swap'); returns whether the page stopped the browser's default.
    pad(name) {
      let prevented = false;
      const target = ids['pad-' + name];
      target.on.touchstart.fn({ target, changedTouches: [{ clientX: 10, clientY: 10 }], preventDefault: () => { prevented = true; } });
      for (const fn of listeners.touchend) fn({ target });
      return prevented;
    },
    start(mode) { all['[data-start]'].find((b) => b.dataset.start === mode).click(); },
    // Runs frames with no moves until the run ends.
    die() { for (let i = 0; i < 5000 && !this.state.over; i++) this.frame(); assert.ok(this.state.over, 'the run ended'); },
    // A letter or other key on the initials screen, as a browser names it (key) on the focused element.
    type(key) { return this.down(key.length === 1 ? 'Key' + key.toUpperCase() : key, { key }); },
    get letters() { return [0, 1, 2].map((i) => ids['i-' + i].value).join(''); },
    table: (mode) => JSON.parse(store['vector-runner.top.' + mode]),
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
  for (const [mode, reel] of [['normal', 'Side A · Normal'], ['rush', 'Side B · Ink Rush']]) {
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

test('a run that doesn\'t make the table gets the card with the score and the table\'s top as best, focused on Retry', () => {
  const p = page();
  p.start('rush');
  p.die();
  assert.strictEqual(p.ids.over.hidden, false);
  assert.strictEqual(p.focus, p.ids.retry);
  assert.strictEqual(p.ids['over-score'].textContent, String(p.state.score));
  assert.strictEqual(p.ids['over-mode'].textContent, 'Ink Rush');
  assert.strictEqual(p.ids['over-best'].textContent, '100,009', 'the top of the Ink Rush table');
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
      p.wait(300); p.ids.retry.on.pointerdown.fn({}); p.wait(200); p.ids.retry.click(1);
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

// The first call of page.js's `name` takes `ms` on the fake clock, as the first toLocaleString('en-GB')
// after a page load can in a browser.
function slowFirst(p, name, ms = 150) {
  const P = p.win.TwoTonePage, fn = P[name];
  let first = true;
  P[name] = (...a) => { if (first) { first = false; p.wait(ms); } return fn(...a); };
}

test('the guard runs from when the card is up: a slow first game over takes nothing off it', () => {
  for (const how of ['Space', 'ArrowUp', 'tap', 'button']) {
    const p = page();
    slowFirst(p, 'number'); // the card's score, inside onOver
    p.start('normal');
    p.die(); // returns as onOver does: nothing after it moves the clock
    const before = p.games.length;
    const press = () => {
      if (how === 'tap') p.touch(10);
      else if (how === 'button') { p.ids.retry.on.pointerdown.fn({}); p.ids.retry.click(1); }
      else p.key(how);
    };
    p.wait(300);
    press();
    assert.strictEqual(p.games.length, before, `${how} 0.3 s after the card is up does nothing`);
    assert.strictEqual(p.ids.over.hidden, false, `${how}: the card stays`);
    p.wait(110);
    press();
    assert.strictEqual(p.games.length, before + 1, `${how} 0.41 s after runs again, once`);
    assert.strictEqual(p.ids.over.hidden, true);
  }
});

test('a press on Retry begun inside the guard that slides off leaves nothing behind: Enter after the guard retries', () => {
  const p = page();
  p.start('normal');
  p.die();
  const before = p.games.length;
  p.wait(300);
  p.ids.retry.on.pointerdown.fn({}); // and no click: the pointer left the button before its release
  p.wait(200);
  p.ids.retry.click(); // Enter on the focused Retry: a keyboard click
  assert.strictEqual(p.games.length, before + 1, 'the first Enter retries');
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

test('with storage blocked, every screen works, both reels play, and scores last for the visit', () => {
  for (const mode of ['normal', 'rush']) {
    const p = page({ store: 'blocked' });
    p.ids.motion.click();
    p.key('KeyM');
    p.all['[data-go]'][0].click();
    p.key('Escape');
    p.all['[data-go]'][1].click();
    assert.deepStrictEqual(p.shown, ['scores']);
    assert.strictEqual(p.ids['cast-note'].hidden, false, 'a line says this browser isn\'t keeping scores');
    assert.match(p.ids['top-' + mode].innerHTML, /No one has played this side yet/);
    p.key('Escape');
    p.start(mode);
    assert.strictEqual(p.state.mode, mode);
    p.frame();
    p.die();
    const score = p.state.score;
    p.wait(500);
    assert.deepStrictEqual(p.shown, ['initials'], 'an empty table: the run makes it');
    p.type('z');
    p.type('Enter');
    assert.deepStrictEqual(p.shown, ['scores']);
    assert.match(p.ids['top-' + mode].innerHTML, new RegExp(`<tr class="new"><th scope="row">${mode === 'rush' ? 'B' : 'A'}1</th><td class="who"><span>ZAA</span></td><td class="score">${score}<`));
    assert.match(p.ids['stats-' + mode].innerHTML, /Runs played<b>1<\/b>/);
    p.key('Escape');
    p.start(mode);
    p.die();
    p.wait(500);
    assert.strictEqual(p.letters, 'ZAA', 'the last initials, kept for the visit');
    p.key('Escape');
    p.start(mode);
    assert.strictEqual(p.state.mode, mode, `${mode} runs again`);
  }
});

// Each full-height gate fill drawn in the last frame, for the gate at screen x sx.
const gateFills = (p, sx) => p.calls.filter(([k, a]) => k === 'fillRect' && Math.round(a[0]) === Math.round(sx) && a[1] === 0);

// The settle seam drawn in the last frame for the gate at screen x sx: a 4 px rule down its middle, full height.
const seams = (p, sx, w) => p.calls.filter(([k, a]) => k === 'fillRect' && Math.abs(a[0] - (sx + (w - 4) / 2)) < 1e-6 && a[1] === 0 && a[2] === 4 && a[3] === 200);
// The gate's fillRects in the last frame, placed relative to its screen x sx so frames compare, and
// the hatch's clip (the only clip with a lone gate on screen).
const drawnGate = (p, sx, w) => JSON.stringify(p.calls.filter(([k, a]) => k === 'clip' || (a[1] === 0 && a[0] > sx - 1e-6 && a[0] < sx + w))
  .map(([k, a, f]) => (k === 'clip' ? [k] : [k, Math.round((a[0] - sx) * 100) / 100, ...a.slice(1), f])));

test('reduced motion draws a blinking flicker gate hatched, then in its final shade; full motion blinks it, then marks the settle with a seam', () => {
  for (const shade of ['white', 'black']) {
    for (const reduce of [false, true]) {
      const at = `${shade} gate, ${reduce ? 'reduced' : 'full'} motion`;
      const p = page({ reduce });
      p.start('normal');
      const s = p.state;
      s.nextSpawnX = Infinity;
      s.shade = shade; // a runner of the gate's shade, so it passes with no press
      s.obstacles.push({ kind: 'gate', shade, flicker: true, x: s.x + G.VIEW_AHEAD - 40, w: 24, h: Infinity });
      const o = s.obstacles[0];
      const ink = shade === 'black' ? '#000' : '#fff';
      const other = shade === 'black' ? '#fff' : '#000';
      const seen = new Set();
      let hatched = 0;
      let settled = null;
      let lastBlink = null;
      let firstSettled = null;
      let blinkFrames = 0;
      let settledFrames = 0;
      for (let i = 0; i < 200; i++) {
        p.frame();
        const sx = 800 - G.VIEW_AHEAD + o.x - s.x;
        if (sx > 800 || sx + o.w < 0) continue; // off the canvas: not drawn
        const fills = gateFills(p, sx);
        const seam = seams(p, sx, o.w);
        if (G.blinking(s, o)) {
          blinkFrames++;
          for (const f of fills) seen.add(f[2]);
          if (p.calls.some(([k]) => k === 'clip')) hatched++;
          assert.deepStrictEqual(seam, [], `${at}: no seam while blinking`);
          lastBlink = drawnGate(p, sx, o.w);
        } else {
          settledFrames++;
          if (fills.length) settled = fills[0][2];
          if (firstSettled === null) firstSettled = drawnGate(p, sx, o.w);
          if (reduce) assert.deepStrictEqual(seam, [], `${at}: no seam`);
          else assert.deepStrictEqual(seam.map((c) => c[2]), [other], `${at}: the seam, in the other tone, on every settled frame`);
        }
      }
      assert.ok(blinkFrames > 10 && settledFrames > 10, `${at}: blinking and settled frames seen (${blinkFrames}, ${settledFrames})`);
      if (reduce) {
        assert.deepStrictEqual([...seen], ['#fff'], `${at}: paper only while blinking`);
        assert.ok(hatched > 10, `${at}: hatched`);
      } else assert.deepStrictEqual([...seen].sort(), ['#000', '#fff'], `${at}: it blinks`);
      assert.notStrictEqual(firstSettled, lastBlink, `${at}: the settle is a visible change`);
      assert.strictEqual(settled, ink, `${at}: then shows its shade`);
      assert.deepStrictEqual([s.over, s.gatesPassed], [false, 1], `${at}: the runner passes it either way: collisions are unchanged`);
    }
  }
});

test('the settle seam is drawn on flicker gates only: no plain gate, no half gate', () => {
  const p = page();
  p.start('normal');
  const s = p.state;
  s.nextSpawnX = Infinity;
  s.obstacles.push({ kind: 'gate', shade: 'white', x: s.x + 300, w: 24, h: Infinity },
    { kind: 'half', top: 'black', bottom: 'white', x: s.x + 400, w: 24, h: 60 });
  for (let i = 0; i < 10; i++) {
    p.frame();
    for (const o of s.obstacles) {
      const sx = 800 - G.VIEW_AHEAD + o.x - s.x;
      assert.strictEqual(gateFills(p, sx).length, 1, `the ${o.kind} is drawn`);
      assert.deepStrictEqual(seams(p, sx, o.w), [], o.kind);
    }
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

test('the viewport lets menus pinch-zoom; only the lit screen and the pads take every touch', () => {
  const html = read('index.html');
  const viewport = html.match(/<meta name="viewport" content="([^"]*)">/)[1];
  assert.doesNotMatch(viewport, /user-scalable|maximum-scale/);
  const touchNone = [...html.matchAll(/([^{}]*)\{[^}]*touch-action:\s*none/g)].map((m) => m[1].trim());
  assert.deepStrictEqual(touchNone, ['.screen', '.pads'], 'touch-action: none on the play surface and the pads only');
  assert.match(html, /<div class="screen" id="screen"/);
});

// ---- The Cast, the initials and the flow between them.

test('a run that makes its table holds 0.4 s on the stopped run, then opens the initials; Enter keeps it and opens The Cast', () => {
  const p = page({ store: { 'vector-runner.high': '3', 'vector-runner.muted': 'false', 'vector-runner.initials': 'KAI' } });
  p.start('normal');
  p.die();
  const s = p.state;
  assert.ok(s.score > 3, `scored ${s.score}`);
  assert.strictEqual(p.ids.over.hidden, true, 'no game-over card');
  assert.deepStrictEqual(p.shown, ['play'], 'the stopped run holds');
  const made = p.games.length;
  p.wait(100);
  p.key('Space');
  p.touch(10);
  p.wait(250);
  assert.deepStrictEqual(p.shown, ['play'], 'still holding at 0.35 s');
  p.wait(60);
  assert.deepStrictEqual(p.shown, ['initials'], 'then the initials, after the guard');
  assert.strictEqual(p.games.length, made, 'a late press inside the hold started nothing');
  assert.strictEqual(p.focus, p.heading('initials'));
  assert.strictEqual(p.screen('initials').classes.has('iris'), false, 'out of Play: a cut');
  assert.strictEqual(p.letters, 'KAI', 'the last initials used here');
  assert.strictEqual(p.ids['i-score'].textContent, String(s.score));
  assert.strictEqual(p.ids['i-place'].textContent, '1st place on Normal');
  p.key('Space');
  p.touch(10);
  assert.deepStrictEqual(p.shown, ['initials'], 'no retry from the initials screen');
  // Enter it: type, step, move.
  p.type('j');
  assert.deepStrictEqual([p.letters, p.focus], ['JAI', p.ids['i-1']], 'a letter fills and moves right');
  p.type('m');
  assert.strictEqual(p.letters, 'JMI', 'M types M here');
  assert.strictEqual(p.ids.mute.attrs['aria-pressed'], 'false', 'and does not mute');
  p.type('ArrowUp');
  assert.strictEqual(p.letters, 'JMJ');
  p.type('Backspace');
  p.type('ArrowDown');
  assert.strictEqual(p.letters, 'JLJ');
  p.type('Enter');
  assert.deepStrictEqual(p.shown, ['scores']);
  assert.strictEqual(p.focus, p.heading('scores'));
  assert.strictEqual(p.screen('scores').classes.has('iris'), true);
  assert.strictEqual(p.ids.cast.dataset.mode, 'normal', 'on the mode just played');
  // The table, the stats and the old key.
  assert.deepStrictEqual(p.table('normal'), [{ initials: 'JLJ', score: s.score, date: P.today() }, { initials: '---', score: 3, date: null }]);
  assert.match(p.ids['top-normal'].innerHTML, new RegExp(`^<tr class="new"><th scope="row">A1</th><td class="who"><span>JLJ</span></td><td class="score">${P.number(s.score)}</td>`));
  assert.match(p.ids['top-normal'].innerHTML, /<span class="sr">no date<\/span>/, 'the carried-over row');
  assert.deepStrictEqual(JSON.parse(p.store['vector-runner.stats.normal']), { runs: 1, bestCombo: s.bestCombo, gates: s.gatesPassed });
  assert.match(p.ids['stats-normal'].innerHTML, /Runs played<b>1<\/b>/);
  assert.strictEqual(p.store['vector-runner.high'], String(s.score), 'the old key raised to the top');
  assert.strictEqual(p.store['vector-runner.initials'], 'JLJ');
  assert.strictEqual(p.store['vector-runner.muted'], 'false', 'kept as it was');
  assert.strictEqual(p.ids['cast-note'].hidden, true, 'this browser keeps scores');
  // Leaving and coming back: the row is no longer new.
  p.key('Escape');
  p.all['[data-go]'][1].click();
  assert.doesNotMatch(p.ids['top-normal'].innerHTML, /class="new"/);
});

test('a run that makes the top ten but not a new best gets the Retry card, and its row is kept under the last initials', () => {
  const best = [{ initials: 'TOP', score: TOP, date: '2026-11-01' }];
  const p = page({ store: { 'vector-runner.top.normal': JSON.stringify(best), 'vector-runner.initials': 'KAI' } });
  p.start('normal');
  p.die();
  const s = p.state;
  p.wait(500);
  assert.deepStrictEqual(p.shown, ['play'], 'no initials screen');
  assert.strictEqual(p.ids.over.hidden, false, 'the game-over card, with Retry');
  assert.strictEqual(p.focus, p.ids.retry);
  assert.strictEqual(p.ids['over-best'].textContent, P.number(TOP), 'the best it did not beat');
  assert.deepStrictEqual(p.table('normal'), [...best, { initials: 'KAI', score: s.score, date: P.today() }]);
});

test('a slow first game over takes nothing off the hold before the initials either', () => {
  for (const how of ['Space', 'ArrowUp', 'tap']) {
    const p = page({ store: { 'vector-runner.high': '3' } });
    slowFirst(p, 'today'); // the row's date, inside onOver, before the hold starts
    p.start('normal');
    p.die();
    const made = p.games.length;
    const press = () => (how === 'tap' ? p.touch(10) : p.key(how));
    p.wait(300);
    press();
    assert.deepStrictEqual(p.shown, ['play'], `${how} 0.3 s after: still holding`);
    assert.strictEqual(p.games.length, made, `${how} 0.3 s after starts nothing`);
    p.wait(110);
    assert.deepStrictEqual(p.shown, ['initials'], 'the initials open after the guard');
    press();
    assert.deepStrictEqual(p.shown, ['initials'], `${how} 0.41 s after: no retry from the initials screen`);
    assert.strictEqual(p.games.length, made);
  }
});

test('the up and down buttons step their own letter, with wrap', () => {
  const p = page({ store: {} });
  p.start('rush');
  p.die();
  p.wait(500);
  const [up0, down0, up1, , , down2] = p.all['[data-step]'];
  up0.click(1);
  up1.click(1);
  up1.click(1);
  down2.click(1);
  assert.strictEqual(p.letters, 'BCZ');
  down0.click(1);
  down0.click(1);
  assert.strictEqual(p.letters, 'ZCZ');
  p.ids.keep.click(1);
  assert.strictEqual(p.table('rush')[0].initials, 'ZCZ');
  assert.strictEqual(p.ids.cast.dataset.mode, 'rush');
  assert.match(p.ids['top-rush'].innerHTML, /class="new"/);
  assert.doesNotMatch(p.ids['top-normal'].innerHTML, /class="new"/);
});

test('Esc or Back on the initials screen keeps the score under the letters shown and goes to the title', () => {
  for (const leave of [(p) => p.key('Escape'), (p) => p.all['[data-back]'][4].click()]) {
    const p = page({ store: {} });
    p.start('normal');
    p.die();
    p.wait(500);
    p.type('x');
    p.type('y');
    leave(p);
    assert.deepStrictEqual(p.shown, ['title']);
    assert.strictEqual(p.focus, p.heading('title'));
    assert.strictEqual(p.table('normal')[0].initials, 'XYA');
    assert.strictEqual(p.table('normal')[0].score, p.state.score);
    assert.strictEqual(p.store['vector-runner.initials'], 'XYA');
  }
});

test('a click on the initials screen that leaves focus on the page: letters, M and Enter still go to the initials', () => {
  const p = page({ store: { 'vector-runner.muted': 'false' } });
  p.start('normal');
  p.die();
  p.wait(500);
  assert.deepStrictEqual(p.shown, ['initials']);
  p.doc.activeElement = p.doc.body; // a click on the score, the place line or the marquee's border
  p.type('q');
  assert.deepStrictEqual([p.letters, p.focus], ['QAA', p.ids['i-1']], 'the letter fills, and focus goes to the next');
  p.doc.activeElement = p.doc.body;
  p.type('m');
  assert.strictEqual(p.letters, 'QMA', 'M types M');
  assert.strictEqual(p.ids.mute.attrs['aria-pressed'], 'false', 'and does not mute');
  assert.strictEqual(p.store['vector-runner.muted'], 'false');
  p.doc.activeElement = p.doc.body;
  p.type('Enter');
  assert.deepStrictEqual(p.shown, ['scores'], 'Enter keeps');
  assert.strictEqual(p.table('normal')[0].initials, 'QMA');
  p.doc.activeElement = p.doc.body;
  p.type('m');
  assert.strictEqual(p.ids.mute.attrs['aria-pressed'], 'true', 'off the initials screen, M mutes again');
});

test('Esc in the hold before the initials keeps the score under the last initials and goes to the title', () => {
  const p = page({ store: { 'vector-runner.initials': 'INK' } });
  p.start('normal');
  p.die();
  p.wait(100);
  p.key('Escape');
  assert.deepStrictEqual(p.shown, ['title']);
  p.wait(1000);
  assert.deepStrictEqual(p.shown, ['title'], 'the initials never open after');
  assert.strictEqual(p.table('normal')[0].initials, 'INK');
  assert.strictEqual(JSON.parse(p.store['vector-runner.stats.normal']).runs, 1);
});

test('a run left mid-way with Esc is counted, and put in the table under the last initials', () => {
  const p = page({ store: { 'vector-runner.initials': 'BOB' } });
  p.start('rush');
  for (let i = 0; i < 120; i++) p.frame();
  const s = p.state;
  p.key('Escape');
  assert.deepStrictEqual(p.shown, ['title'], 'straight to the title');
  assert.deepStrictEqual(p.table('rush'), [{ initials: 'BOB', score: s.score, date: P.today() }]);
  assert.deepStrictEqual(JSON.parse(p.store['vector-runner.stats.rush']), { runs: 1, bestCombo: s.bestCombo, gates: s.gatesPassed });
  assert.strictEqual(p.store['vector-runner.high.rush'], String(s.score));
  p.start('rush');
  assert.ok(p.state !== s);
  p.die();
  p.frame();
  assert.strictEqual(JSON.parse(p.store['vector-runner.stats.rush']).runs, 2, 'and a hit counts once');
});

test('a run that misses the table is still counted, and leaves the table and old key alone', () => {
  const store = { ...fullTables(), 'vector-runner.high': '100009' };
  const before = store['vector-runner.top.normal'];
  const p = page({ store });
  p.start('normal');
  p.die();
  assert.strictEqual(p.ids.over.hidden, false);
  assert.strictEqual(p.store['vector-runner.top.normal'], before);
  assert.strictEqual(p.store['vector-runner.high'], '100009');
  assert.strictEqual(JSON.parse(p.store['vector-runner.stats.normal']).runs, 1);
});

test('The Cast opens on the mode just played, else the last mode played; its switch shows one table and says which', () => {
  const p = page({ store: { ...fullTables(), 'vector-runner.mode': 'rush' } });
  p.all['[data-go]'][1].click();
  assert.strictEqual(p.ids.cast.dataset.mode, 'rush', 'the last mode played, from the device');
  const [normal, rush] = p.all['[data-cast]'];
  assert.deepStrictEqual([normal.attrs['aria-pressed'], rush.attrs['aria-pressed']], ['false', 'true']);
  normal.click(1);
  assert.strictEqual(p.ids.cast.dataset.mode, 'normal');
  assert.deepStrictEqual([normal.attrs['aria-pressed'], rush.attrs['aria-pressed']], ['true', 'false']);
  assert.match(p.ids['top-normal'].innerHTML, /<th scope="row">A10<\/th>/);
  assert.strictEqual(p.ids['cast-note'].hidden, true);
  p.key('Escape');
  p.start('normal');
  p.key('Escape');
  p.all['[data-go]'][1].click();
  assert.strictEqual(p.ids.cast.dataset.mode, 'normal', 'the mode just played');
});

test('the HUD\'s best is the table\'s top', () => {
  const p = page({ store: { 'vector-runner.high.rush': '640' } });
  assert.deepStrictEqual({ ...p.win.TwoToneGame.best }, { normal: 0, rush: 640 }, 'carried over from the old key');
  p.start('rush');
  p.key('Escape');
  assert.strictEqual(p.win.TwoToneGame.best.rush, Math.max(640, p.state.score));
});

// ---- Play on a phone.

test('the pads feed jump and swap at once, on the touch itself, and two thumbs together; after a run a pad retries', () => {
  const p = page({ coarse: true });
  for (const name of ['jump', 'swap']) {
    assert.strictEqual(p.ids['pad-' + name].on.touchstart.opts.passive, false, `the ${name} pad's preventDefault takes effect`);
    assert.strictEqual(p.pad(name), false, `off Play the ${name} pad leaves the touch to the page`);
  }
  p.frame();
  assert.strictEqual(p.inputs.length, 0, 'no step taken off Play');
  p.start('normal');
  // Each move lands in the very next frame: acted on at touchstart, never left to a click 300 ms on.
  assert.strictEqual(p.pad('jump'), true, 'no scroll, zoom or late mouse click from the touch');
  p.frame();
  assert.strictEqual(p.pad('swap'), true);
  p.frame();
  p.pad('jump');
  p.pad('swap');
  p.frame();
  p.frame();
  assert.deepStrictEqual(p.inputs, [
    { jump: true, swap: false }, { jump: false, swap: true }, { jump: true, swap: true }, { jump: false, swap: false },
  ]);
  p.die();
  const runs = p.games.length;
  p.pad('swap');
  assert.strictEqual(p.games.length, runs, 'not within 0.4 s of the hit');
  p.wait(401);
  p.pad('swap');
  assert.strictEqual(p.games.length, runs + 1, 'then a pad runs the reel again');
  assert.strictEqual(p.ids.over.hidden, true);
});

const hud = (p) => p.calls.filter(([k, a]) => k === 'fillText' && /^HI /.test(a[0]));

test('on a phone the score and best are page type that follows state.score, and the canvas draws no HUD; a laptop keeps the HUD', () => {
  const p = page({ coarse: true, store: { 'vector-runner.high.rush': '640' } });
  p.start('rush');
  p.frame();
  assert.deepStrictEqual(hud(p), [], 'no HUD on the canvas');
  assert.strictEqual(p.ids['p-best'].textContent, '640', 'the mode\'s best');
  let seen = 0;
  for (let i = 0; i < 200 && !p.state.over; i++) {
    p.frame();
    assert.strictEqual(p.ids['p-score'].textContent, P.number(p.state.score));
    seen = p.state.score;
  }
  assert.ok(seen > 5, `the score moved: ${seen}`);

  const laptop = page({ store: { 'vector-runner.high.rush': '640' } });
  laptop.start('rush');
  laptop.frame();
  assert.deepStrictEqual(hud(laptop).map(([, a]) => a[0]), [`HI 00640  ${String(laptop.state.score).padStart(5, '0')}`], 'the laptop draws its HUD');
});

test('the close-call label is drawn at 14 CSS px or more on a phone, and as before on a laptop', () => {
  for (const coarse of [false, true]) {
    const p = page({ coarse });
    p.start('normal');
    const s = p.state;
    s.nextSpawnX = Infinity;
    s.obstacles.push({ kind: 'gate', shade: 'black', x: s.x + 200, w: 24, h: Infinity, close: true, mult: 2 });
    p.frame();
    const label = p.calls.find(([k, a]) => k === 'fillText' && a[0] === '+20 x2');
    assert.ok(label, 'the label is drawn');
    const px = Number(label[3].match(/(\d+(\.\d+)?)px/)[1]);
    if (coarse) assert.ok(px * WIDTH / 800 >= 14, `${px} canvas px on a ${WIDTH} px wide canvas`);
    else assert.strictEqual(px, 14);
  }
});

test('the drawn view reaches VIEW_AHEAD ahead of the runner, and the page only scales the canvas, never crops it', () => {
  for (const coarse of [false, true]) {
    const p = page({ coarse });
    p.start('normal');
    const s = p.state;
    s.nextSpawnX = Infinity;
    // A gate whose far edge is exactly VIEW_AHEAD ahead of the runner: drawn whole, its edge on the canvas's.
    const w = 24;
    s.obstacles.push({ kind: 'gate', shade: 'black', x: s.x + G.VIEW_AHEAD - w, w, h: Infinity });
    p.frame(0);
    const runner = 800 - G.VIEW_AHEAD;
    const gate = p.calls.find(([k, a]) => k === 'fillRect' && a[1] === 0 && a[2] === w);
    assert.ok(gate, 'drawn');
    assert.strictEqual(gate[1][0] + w, p.ids.game.width, 'its far edge is the canvas edge');
    assert.strictEqual(gate[1][0] + w - runner, G.VIEW_AHEAD, 'VIEW_AHEAD ahead of the runner');
  }
  const html = read('index.html');
  assert.match(html, /<canvas id="game" width="800" height="240"/, 'the canvas keeps 800x240');
  const sizing = [...html.matchAll(/([^{}]*(#game|canvas)[^{}]*)\{([^}]*)\}/g)].map((m) => `${m[1].trim()} {${m[3]}}`);
  assert.deepStrictEqual(sizing, ['#game { display: block; width: 100%; height: auto; }'], 'one rule sizes it: full width, its own ratio');
  assert.doesNotMatch(html, /object-fit|object-position|aspect-ratio/, 'nothing fits, crops or reshapes it');
  for (const [, body] of html.matchAll(/\.screen\s*\{([^}]*)\}/g)) assert.doesNotMatch(body, /(^|[\s;])(max-)?height\s*:|(^|[\s;])(max-)?width\s*:/, '.screen takes its size from the canvas');
});

test('on a phone in portrait the game-over card lies over the pads, out of the flow, so nothing moves when it shows', () => {
  const html = read('index.html');
  // The last .over rule that places it wins, being as specific as the others: it must be the phone portrait one.
  const placing = [...html.matchAll(/\.over \{([^}]*position:[^}]*)\}/g)];
  const last = placing[placing.length - 1];
  assert.match(last[1], /position: absolute/);
  const media = html.slice(0, last.index).lastIndexOf('@media');
  const block = html.slice(media, last.index);
  assert.match(block, /^@media \(pointer: coarse\) and \(orientation: portrait\) \{/);
  assert.doesNotMatch(block, /\n  \}/, 'still inside that block');
});

test('the canvas cuts the lit screen\'s rounded corners out of its picture, and none where the screen is square', () => {
  // The screen 1000x300 CSS px for an 800x240 canvas: 22px / 14px is 17.6 x 11.2 canvas pixels.
  for (const [radius, want] of [['22px 14px', [17.6, 11.2]], ['0px', null]]) {
    const p = page({ extra: { getComputedStyle: (el) => { assert.strictEqual(el, p.ids.screen); return { borderTopLeftRadius: radius }; } } });
    Object.assign(p.ids.game, { clientWidth: 1000, clientHeight: 300 });
    p.start('rush');
    p.frame();
    const cuts = p.calls.filter(([k]) => k === 'ellipse').map(([, a, op]) => [...a.slice(0, 4).map((v) => Math.round(v * 10) / 10), op]);
    if (!want) { assert.deepStrictEqual(cuts, [], `${radius}: no cut`); continue; }
    const [rx, ry] = want;
    assert.deepStrictEqual(cuts, [[rx, ry], [800 - rx, ry], [800 - rx, 240 - ry], [rx, 240 - ry]]
      .map(([cx, cy]) => [Math.round(cx * 10) / 10, Math.round(cy * 10) / 10, rx, ry, 'destination-out']), 'one quarter ellipse at each corner');
    p.frame();
    assert.strictEqual(p.calls.filter(([k]) => k === 'ellipse').length, 4, 'every frame');
  }
});
