// The page's DOM wiring: one screen at a time, its heading focused on each change, Esc and Back to
// the title, the reels that start a run, the game-over card, the Motion setting, The Cast and the
// initials. Its rules and what it keeps on the device go through page.js (window.TwoTonePage); the
// game through main.js (window.TwoToneGame), which also owns the Sound button and M.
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

  // Scores: read once, then kept in memory for the visit and written through, so with storage
  // blocked they still last until the page closes.
  const tables = {};
  const stats = {};
  for (const m of P.MODES) {
    tables[m] = P.readTable(store, m);
    stats[m] = P.readStats(store, m);
    game.best[m] = P.best(tables[m]);
  }
  let initials = P.readInitials(store);
  let played = null; // the mode last played on this visit
  let pending = null; // the run that made its table: { mode, row, place }
  let entry = { letters: initials, at: 0 }; // the initials being entered
  let fresh = 0; // the place of the row just kept, inverted on The Cast
  let hold = 0; // the timer that opens the initials screen once the guard has passed
  const slots = [0, 1, 2].map((i) => $('i-' + i));
  const castButtons = document.querySelectorAll('[data-cast]');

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
    if (name === 'scores') drawCast();
    el.classList.toggle('iris', P.transition(from, name, reduced()) === 'iris');
    el.classList.toggle('lights', P.houseLights(from, name, reduced()));
    for (const k in screens) screens[k].hidden = k !== name; // a shown screen's animations start afresh
    scrollTo(0, 0);
    el.querySelector('[data-focus]').focus({ preventScroll: true });
  }

  // A run that ended, by a hit or by leaving Play: counted in its mode's stats, and put in its table
  // at once under the last initials used, so nothing is lost if the page closes on the initials
  // screen. Returns { mode, row, place } when it is a new best (1st place: a tie goes below), the
  // only run that asks for initials; else null, and the game-over card shows.
  function record(s) {
    const mode = s.mode;
    P.saveStats(store, mode, P.countRun(stats[mode], s));
    const row = { initials, score: s.score, date: P.today() };
    const place = P.insert(tables[mode], row);
    if (place) P.saveTable(store, mode, tables[mode]);
    game.best[mode] = P.best(tables[mode]);
    return place === 1 ? { mode, row, place } : null;
  }

  // The initials screen ends by Enter, Esc or Back: the row keeps the letters shown, as do the next.
  function keep() {
    const { mode, row } = pending;
    row.initials = initials = entry.letters;
    P.saveInitials(store, initials);
    P.saveTable(store, mode, tables[mode]);
    pending = null;
  }

  // Back or Esc: to the title from anywhere. A run left this way ends and is scored.
  function back() {
    clearTimeout(hold);
    if (current === 'play') {
      const s = game.stop();
      if (s) record(s);
      over.hidden = true;
    }
    if (pending) keep(); // from the initials screen, or the hold before it
    show('title');
  }

  game.onStart = (mode) => {
    played = mode;
    $('p-reel').textContent = P.REELS[mode];
    over.hidden = true;
    show('play');
    $('screen').focus({ preventScroll: true }); // a retry stays on Play: its focus comes back here
  };
  game.onOver = (s) => {
    pending = record(s);
    if (pending) {
      game.stop(); // no retry from here: the stopped run holds for the guard, then the initials open
      hold = setTimeout(openInitials, game.GUARD);
      return;
    }
    $('over-score').textContent = P.number(s.score);
    $('over-mode').textContent = P.NAMES[s.mode];
    $('over-best').textContent = P.number(game.best[s.mode]);
    over.hidden = false;
    pressed = 0;
    $('retry').focus({ preventScroll: true });
  };

  // ---- Your name in lights.
  function openInitials() {
    entry = { letters: initials, at: 0 };
    $('i-score').textContent = P.number(pending.row.score);
    $('i-place').textContent = `${P.ordinal(pending.place)} place on ${P.NAMES[pending.mode]}`;
    drawEntry(false);
    show('initials');
  }
  function drawEntry(focus) {
    slots.forEach((el, i) => { el.value = entry.letters[i]; });
    if (focus) slots[entry.at].focus();
  }
  function enter() {
    const mode = pending.mode;
    fresh = pending.place;
    keep();
    played = mode;
    show('scores');
  }
  // Keys while the screen shows, wherever focus is (a click on the score leaves it on <body>), and on
  // the document so before the window's (M types M here and never mutes): letters, Up, Down, Left,
  // Right and Backspace go to the letters; Enter keeps, unless a button takes it.
  document.addEventListener('keydown', (e) => {
    if (current !== 'initials' || e.ctrlKey || e.metaKey || e.altKey) return;
    const onButton = !!(e.target.closest && e.target.closest('button'));
    if (e.key === 'Enter') {
      if (onButton) return;
      e.preventDefault();
      enter();
      return;
    }
    const slot = e.target.dataset && e.target.dataset.slot !== undefined ? Number(e.target.dataset.slot) : entry.at;
    const next = P.initialsKey(entry, e.key, slot);
    if (!next) return;
    e.preventDefault();
    entry = next;
    drawEntry(true);
  });
  for (const el of slots) {
    const slot = Number(el.dataset.slot);
    el.addEventListener('focus', () => { entry.at = slot; });
    // A phone's keyboard may send no key name (Android): read what it typed into the field instead.
    el.addEventListener('input', (e) => {
      const typed = ((e.data || el.value).toUpperCase().match(/[A-Z]/g) || []).pop();
      const key = typed || (/^delete/.test(e.inputType || '') ? 'Backspace' : '');
      entry = P.initialsKey(entry, key, slot) || entry;
      drawEntry(true);
    });
  }
  for (const b of document.querySelectorAll('[data-step]')) {
    b.addEventListener('click', () => {
      entry = P.initialsKey(entry, b.dataset.step === '1' ? 'ArrowUp' : 'ArrowDown', Number(b.dataset.slot));
      drawEntry(false);
    });
  }
  $('keep').addEventListener('click', enter);

  // ---- The Cast: both tables, side by side; on a phone one at a time behind the switch.
  function showCast(mode) {
    $('cast').dataset.mode = mode;
    for (const b of castButtons) b.setAttribute('aria-pressed', String(b.dataset.cast === mode));
  }
  function drawCast() {
    const mode = P.castMode(played, store);
    for (const m of P.MODES) {
      $('top-' + m).innerHTML = P.castRows(tables[m], m === mode ? fresh : 0, m);
      $('stats-' + m).innerHTML = P.statsLine(stats[m]);
    }
    fresh = 0;
    $('cast-note').hidden = store.kept();
    showCast(mode);
  }
  for (const b of castButtons) b.addEventListener('click', () => showCast(b.dataset.cast));

  for (const b of document.querySelectorAll('[data-start]')) b.addEventListener('click', () => game.start(b.dataset.start));
  // The title's record turns to the side a button points at.
  const deck = $('deck');
  if (deck) {
    for (const b of document.querySelectorAll('[data-start]')) {
      const turn = () => { deck.dataset.side = b.dataset.start; };
      b.addEventListener('mouseenter', turn);
      b.addEventListener('focus', turn);
    }
  }
  for (const b of document.querySelectorAll('[data-go]')) b.addEventListener('click', () => show(b.dataset.go));
  for (const b of document.querySelectorAll('[data-back]')) b.addEventListener('click', back);
  // Nothing within the guard after a hit, timed from the press: a tap or click lands on its release.
  // A keyboard's click (detail 0) is timed now, so a pointer press that slid off leaves nothing behind.
  $('retry').addEventListener('pointerdown', () => { pressed = performance.now(); });
  $('retry').addEventListener('click', (e) => {
    game.retry(e.detail && pressed ? pressed : undefined);
    pressed = 0;
  });

  addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || current === 'title') return;
    e.preventDefault();
    back();
  });
})();
