// The page's rules: settings, which screens are menus, how one screen gives way to the next, and the
// scores: each mode's top 10, the initials, the stats and how they are kept on the device. Pure: no DOM. Loaded as a classic <script> by index.html and by require() in tests; screens.js wires it.
(function () {
  'use strict';

  const MOTION_KEY = 'vector-runner.motion'; // 'full' or 'reduced'; anything else means the OS's setting
  const MENUS = ['title', 'howto', 'scores', 'initials']; // every screen but Play
  const REELS = { normal: 'Side A · Normal', rush: 'Side B · Ink Rush' };
  const NAMES = { normal: 'Normal', rush: 'Ink Rush' };

  // Storage can be blocked (private windows, some browsers on file://), and even reading
  // window.localStorage can throw: then nothing is kept, and the page works on.
  // getStore returns the Storage to use, so the throw happens inside the try.
  function storage(getStore) {
    let failed = false;
    return {
      get(key) {
        try { return getStore().getItem(key); } catch (e) { failed = true; return null; }
      },
      set(key, value) {
        try { getStore().setItem(key, String(value)); return true; } catch (e) { failed = true; return false; }
      },
      // Whether what is set here is kept: false once a read or a write has failed.
      kept() {
        try { getStore().getItem(MOTION_KEY); } catch (e) { failed = true; }
        return !failed;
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

  // ---- Scores: each mode's top 10 {initials, score, date}, kept as a JSON array.
  const MODES = ['normal', 'rush'];
  const ROWS = 10;
  const TOP_KEYS = { normal: 'vector-runner.top.normal', rush: 'vector-runner.top.rush' };
  const STATS_KEYS = { normal: 'vector-runner.stats.normal', rush: 'vector-runner.stats.rush' };
  // The bests kept before the tables: carried into an empty table, and only ever raised after.
  const HIGH_KEYS = { normal: 'vector-runner.high', rush: 'vector-runner.high.rush' };
  const INITIALS_KEY = 'vector-runner.initials';
  const MODE_KEY = 'vector-runner.mode'; // the last mode played, kept by main.js
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function parse(text) {
    try { return JSON.parse(text); } catch (e) { return null; }
  }
  const count = (n) => Number.isSafeInteger(n) && n >= 0; // a whole number, 0 or more
  const isDay = (d) => typeof d === 'string' && /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(d);
  const isInitials = (s) => typeof s === 'string' && /^[A-Z]{3}$/.test(s);
  const goodRow = (r) => !!r && typeof r === 'object' && (isInitials(r.initials) || r.initials === '---') &&
    count(r.score) && r.score > 0 && (r.date === null || isDay(r.date));

  // A mode's table: a bad value reads as empty and bad rows are dropped. An empty table starts with
  // the old best, if there is one, under '---' and no date.
  function readTable(store, mode) {
    const v = parse(store.get(TOP_KEYS[mode]));
    const rows = (Array.isArray(v) ? v.filter(goodRow) : [])
      .map((r) => ({ initials: r.initials, score: r.score, date: r.date }))
      .sort((a, b) => b.score - a.score) // stable: the earlier of a tie stays above
      .slice(0, ROWS);
    const old = Math.floor(Number(store.get(HIGH_KEYS[mode])));
    if (!rows.length && count(old) && old > 0) rows.push({ initials: '---', score: old, date: null });
    return rows;
  }

  // Keeps the table, and raises the old best to its top score: never lowers or removes it.
  function saveTable(store, mode, rows) {
    const top = rows.length ? rows[0].score : 0;
    if (top > (Number(store.get(HIGH_KEYS[mode])) || 0)) store.set(HIGH_KEYS[mode], top);
    return store.set(TOP_KEYS[mode], JSON.stringify(rows));
  }

  const best = (rows) => (rows.length ? rows[0].score : 0);

  // A run makes the table when it scores and there is room, or it beats the 10th (a tie doesn't).
  function makes(rows, score) {
    return score > 0 && (rows.length < ROWS || score > rows[ROWS - 1].score);
  }

  // Puts the row in its place below any equal score, so the earlier entry ranks higher. Returns the
  // place, 1 to 10, or 0 if it didn't make the table.
  function insert(rows, row) {
    if (!makes(rows, row.score)) return 0;
    let i = rows.findIndex((r) => r.score < row.score);
    if (i < 0) i = rows.length;
    rows.splice(i, 0, row);
    rows.length = Math.min(rows.length, ROWS);
    return i + 1;
  }

  // ---- Stats per mode: runs played, the best combo, gates passed.
  function readStats(store, mode) {
    const v = parse(store.get(STATS_KEYS[mode]));
    const ok = v && typeof v === 'object' && !Array.isArray(v);
    const get = (k) => (ok && count(v[k]) ? v[k] : 0);
    return { runs: get('runs'), bestCombo: get('bestCombo'), gates: get('gates') };
  }
  // A run counts when it ends, from the game's state.
  function countRun(stats, state) {
    stats.runs++;
    stats.bestCombo = Math.max(stats.bestCombo, state.bestCombo || 0);
    stats.gates += state.gatesPassed || 0;
    return stats;
  }
  function saveStats(store, mode, stats) {
    return store.set(STATS_KEYS[mode], JSON.stringify(stats));
  }

  // ---- Initials: three letters A-Z and the letter being entered (at, 0 to 2).
  function readInitials(store) {
    const v = store.get(INITIALS_KEY);
    return isInitials(v) ? v : 'AAA';
  }
  function saveInitials(store, initials) {
    return store.set(INITIALS_KEY, initials);
  }
  const clamp = (i) => Math.max(0, Math.min(2, i));
  const put = (letters, i, ch) => letters.slice(0, i) + ch + letters.slice(i + 1);
  // What a key does to the entry, at the letter `slot` (the current one unless a control names
  // another): a letter fills it and moves right, Up and Down step it with wrap, Left, Right and
  // Backspace move. Returns the new entry, or null for a key it leaves alone.
  function initialsKey(entry, key, slot = entry.at) {
    const { letters } = entry;
    if (typeof key === 'string' && /^[a-z]$/i.test(key)) return { letters: put(letters, slot, key.toUpperCase()), at: clamp(slot + 1) };
    if (key === 'ArrowUp' || key === 'ArrowDown') {
      const n = (letters.charCodeAt(slot) - 65 + (key === 'ArrowUp' ? 1 : 25)) % 26;
      return { letters: put(letters, slot, String.fromCharCode(65 + n)), at: slot };
    }
    if (key === 'ArrowLeft' || key === 'Backspace') return { letters, at: clamp(slot - 1) };
    if (key === 'ArrowRight') return { letters, at: clamp(slot + 1) };
    return null;
  }

  // ---- Dates: the device's local day, kept as YYYY-MM-DD and shown as "29 Nov".
  const two = (n) => String(n).padStart(2, '0');
  const today = (d = new Date()) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
  const dayLabel = (day) => `${Number(day.slice(8))} ${MONTHS[Number(day.slice(5, 7)) - 1]}`;
  const ordinal = (n) => n + (n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th');

  // The Back cover's table body: places as tracks, A1 to A10 on Side A (Normal), B1 to B10 on Side B.
  // A carried-over row's '---' shows as three dashes and reads "no initials". Rows are checked on
  // reading (letters, whole numbers and dates only), so nothing here needs escaping. fresh: the place
  // of the row just entered, shown inverted.
  const track = (mode, place) => (mode === 'rush' ? 'B' : 'A') + place;
  function castRows(rows, fresh, mode = 'normal') {
    if (!rows.length) return '<tr><td class="empty" colspan="4">No one has played this side yet. Play it to be first.</td></tr>';
    return rows.map((r, i) => `<tr${i + 1 === fresh ? ' class="new"' : ''}><th scope="row">${track(mode, i + 1)}</th>` +
      `<td class="who"><span>${r.initials === '---' ? '<i aria-hidden="true">–&#8202;–&#8202;–</i><i class="sr">no initials</i>' : r.initials}</span></td><td class="score">${number(r.score)}</td>` +
      `<td class="date">${r.date ? `<time datetime="${r.date}">${dayLabel(r.date)}</time>` : '<span class="sr">no date</span>'}</td></tr>`).join('');
  }
  // The credits under a side's table: each figure under its name.
  function statsLine(stats) {
    return `<span>Runs played<b>${number(stats.runs)}</b></span>` +
      `<span>Best combo<b>×${number(stats.bestCombo)}</b></span>` +
      `<span>Gates passed<b>${number(stats.gates)}</b></span>`;
  }
  // The mode The Cast opens on: the one just played, else the last one kept, else Normal.
  const castMode = (played, store) => (MODES.includes(played) ? played : MODES.includes(store.get(MODE_KEY)) ? store.get(MODE_KEY) : 'normal');

  const api = {
    MOTION_KEY, MENUS, REELS, NAMES, MODES, ROWS, TOP_KEYS, STATS_KEYS, HIGH_KEYS, INITIALS_KEY,
    storage, readMotion, nextMotion, saveMotion, reducedMotion, motionLabel, transition, houseLights, number,
    readTable, saveTable, best, makes, insert, readStats, countRun, saveStats, readInitials, saveInitials, initialsKey,
    today, dayLabel, ordinal, track, castRows, statsLine, castMode,
  };
  if (typeof module !== 'undefined') module.exports = api;
  else window.TwoTonePage = api;
})();
