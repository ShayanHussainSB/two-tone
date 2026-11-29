// The page's DOM wiring: one screen at a time, its heading focused on each change, Esc and Back to
// the title, the reels that start a run, the game-over card and the Motion setting. Its rules and
// what it keeps on the device go through page.js (window.TwoTonePage); the game through main.js
// (window.TwoToneGame), which also owns the Sound button and M.
(function () {
  'use strict';
  const P = window.TwoTonePage;
  const game = window.TwoToneGame;
  const root = document.documentElement;
  const $ = (id) => document.getElementById(id);
  const store = P.storage(() => window.localStorage);
  const screens = {};
  for (const el of document.querySelectorAll('[data-screen]')) screens[el.dataset.screen] = el;
  const over = $('over');
  let current = 'title';
  let pressed = 0; // when a pointer went down on Retry, 0 for none

  // Motion: the device's reduce-motion setting, unless the page's button overrides it. CSS and the
  // game read the outcome from <html data-motion>.
  const os = matchMedia('(prefers-reduced-motion: reduce)');
  let motion = P.readMotion(store);
  const reduced = () => P.reducedMotion(motion, os.matches);
  function showMotion() {
    root.dataset.motion = reduced() ? 'reduced' : 'full';
    $('motion').textContent = P.motionLabel(motion);
  }
  showMotion();
  os.addEventListener('change', showMotion); // a live change on the device, followed while on its setting
  $('motion').addEventListener('click', () => {
    motion = P.nextMotion(motion);
    P.saveMotion(store, motion);
    showMotion();
  });

  function show(name) {
    if (name === current) return;
    const from = current;
    const el = screens[name];
    current = name;
    el.classList.toggle('iris', P.transition(from, name, reduced()) === 'iris');
    el.classList.toggle('lights', P.houseLights(from, name, reduced()));
    for (const k in screens) screens[k].hidden = k !== name; // a shown screen's animations start afresh
    scrollTo(0, 0);
    el.querySelector('[data-focus]').focus({ preventScroll: true });
  }

  // Back or Esc: to the title from anywhere. A run left this way ends and is scored.
  function back() {
    if (current === 'play') {
      game.stop();
      over.hidden = true;
    }
    show('title');
  }

  game.onStart = (mode) => {
    $('p-reel').textContent = P.REELS[mode];
    over.hidden = true;
    show('play');
    $('screen').focus({ preventScroll: true }); // a retry stays on Play: its focus comes back here
  };
  game.onOver = ({ mode, score, best }) => {
    $('over-score').textContent = P.number(score);
    $('over-mode').textContent = P.NAMES[mode];
    $('over-best').textContent = P.number(best);
    over.hidden = false;
    pressed = 0;
    $('retry').focus({ preventScroll: true });
  };

  for (const b of document.querySelectorAll('[data-start]')) b.addEventListener('click', () => game.start(b.dataset.start));
  for (const b of document.querySelectorAll('[data-go]')) b.addEventListener('click', () => show(b.dataset.go));
  for (const b of document.querySelectorAll('[data-back]')) b.addEventListener('click', back);
  // Nothing within the guard after a hit, timed from the press: a tap or click lands on its release.
  $('retry').addEventListener('pointerdown', () => { pressed = performance.now(); });
  $('retry').addEventListener('click', () => {
    game.retry(pressed || undefined); // no pointer press (Enter): now
    pressed = 0;
  });

  addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || current === 'title') return;
    e.preventDefault();
    back();
  });
})();
