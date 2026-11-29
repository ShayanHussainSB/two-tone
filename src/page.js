// The page's rules: settings, which screens are menus, how one screen gives way to the next. Pure:
// no DOM. Loaded as a classic <script> by index.html and by require() in tests; screens.js wires it.
(function () {
  'use strict';

  const MOTION_KEY = 'vector-runner.motion'; // 'full' or 'reduced'; anything else means the OS's setting
  const MENUS = ['title', 'howto', 'scores']; // every screen but Play
  const REELS = { normal: 'Reel one · Normal', rush: 'Reel two · Ink Rush' };
  const NAMES = { normal: 'Normal', rush: 'Ink Rush' };

  // Storage can be blocked (private windows, some browsers on file://), and even reading
  // window.localStorage can throw: then nothing is kept, and the page works on.
  // getStore returns the Storage to use, so the throw happens inside the try.
  function storage(getStore) {
    return {
      get(key) {
        try { return getStore().getItem(key); } catch (e) { return null; }
      },
      set(key, value) {
        try { getStore().setItem(key, String(value)); return true; } catch (e) { return false; }
      },
    };
  }

  // Motion: 'os' follows the device's reduce-motion setting; 'full' and 'reduced' override it.
  function readMotion(store) {
    const v = store.get(MOTION_KEY);
    return v === 'full' || v === 'reduced' ? v : 'os';
  }
  // The Motion button steps Full, Reduced, then back to the device's setting.
  function nextMotion(m) {
    return m === 'os' ? 'full' : m === 'full' ? 'reduced' : 'os';
  }
  function saveMotion(store, m) {
    return store.set(MOTION_KEY, m);
  }
  function reducedMotion(m, osReduced) {
    return m === 'os' ? !!osReduced : m === 'reduced';
  }
  function motionLabel(m) {
    return m === 'os' ? 'Motion: device' : m === 'full' ? 'Motion: full' : 'Motion: reduced';
  }

  // The iris plays only from one menu screen to another; into or out of Play is a straight cut.
  function transition(from, to, reduced) {
    return !reduced && from !== to && MENUS.includes(from) && MENUS.includes(to) ? 'iris' : 'cut';
  }
  // The house lights fade down as a run starts from a menu (a retry stays in the dark).
  function houseLights(from, to, reduced) {
    return !reduced && to === 'play' && MENUS.includes(from);
  }

  const number = (n) => Math.round(n).toLocaleString('en-GB');

  const api = {
    MOTION_KEY, MENUS, REELS, NAMES,
    storage, readMotion, nextMotion, saveMotion, reducedMotion, motionLabel, transition, houseLights, number,
  };
  if (typeof module !== 'undefined') module.exports = api;
  else window.TwoTonePage = api;
})();
