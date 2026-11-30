// The page's rules in src/page.js: settings, kept on the device, and how screens change.
const test = require('node:test');
const assert = require('node:assert');
const P = require('../src/page.js');

// A localStorage stand-in over a plain object, or one that throws on every use, as a blocked one does.
const memory = (data = {}) => ({ getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = String(v); } });
const blocked = () => { throw new Error('SecurityError: storage is blocked'); };

test('Motion follows the device until the page overrides it', () => {
  const store = P.storage(() => memory());
  const m = P.readMotion(store);
  assert.strictEqual(m, 'os', 'nothing saved: the device decides');
  assert.strictEqual(P.reducedMotion(m, false), false);
  assert.strictEqual(P.reducedMotion(m, true), true, 'a device asking for reduced motion gets it');
  assert.strictEqual(P.reducedMotion('full', true), false, 'Full overrides the device');
  assert.strictEqual(P.reducedMotion('reduced', false), true, 'Reduced overrides the device');
});

test('the Motion button steps Full, Reduced, then back to the device', () => {
  assert.strictEqual(P.nextMotion('os'), 'full');
  assert.strictEqual(P.nextMotion('full'), 'reduced');
  assert.strictEqual(P.nextMotion('reduced'), 'os');
  assert.deepStrictEqual(['os', 'full', 'reduced'].map(P.motionLabel), ['Motion: device', 'Motion: full', 'Motion: reduced']);
});

test('the Motion setting is kept on the device as vector-runner.motion', () => {
  const data = {};
  const store = P.storage(() => memory(data));
  assert.strictEqual(P.saveMotion(store, 'reduced'), true);
  assert.deepStrictEqual(data, { 'vector-runner.motion': 'reduced' });
  assert.strictEqual(P.readMotion(P.storage(() => memory(data))), 'reduced', 'read back on the next visit');
  P.saveMotion(store, 'os');
  assert.strictEqual(P.readMotion(store), 'os');
  for (const junk of ['', 'fast', 'null', '{"a":1}']) {
    assert.strictEqual(P.readMotion(P.storage(() => memory({ 'vector-runner.motion': junk }))), 'os', `"${junk}" means the device`);
  }
});

test('with storage blocked, settings read as the device default and saving fails quietly', () => {
  const store = P.storage(blocked); // reading window.localStorage itself throws
  assert.strictEqual(store.get('vector-runner.motion'), null);
  assert.strictEqual(P.readMotion(store), 'os');
  assert.strictEqual(P.saveMotion(store, 'full'), false);
  const throwing = P.storage(() => ({ getItem: blocked, setItem: blocked })); // or each call does
  assert.strictEqual(P.readMotion(throwing), 'os');
  assert.strictEqual(throwing.set('k', 1), false);
});

test('the iris plays only between two menu screens, and never under reduced motion', () => {
  assert.strictEqual(P.transition('title', 'howto', false), 'iris');
  assert.strictEqual(P.transition('scores', 'title', false), 'iris');
  assert.strictEqual(P.transition('title', 'play', false), 'cut', 'into a run');
  assert.strictEqual(P.transition('play', 'title', false), 'cut', 'out of a run');
  assert.strictEqual(P.transition('play', 'play', false), 'cut', 'a retry');
  assert.strictEqual(P.transition('title', 'howto', true), 'cut');
});

test('the house lights fade as a run starts from a menu, not on a retry, and not under reduced motion', () => {
  assert.strictEqual(P.houseLights('title', 'play', false), true);
  assert.strictEqual(P.houseLights('play', 'play', false), false);
  assert.strictEqual(P.houseLights('title', 'play', true), false);
  assert.strictEqual(P.houseLights('play', 'title', false), false);
});

test('reels and scores read as the page shows them', () => {
  assert.deepStrictEqual(P.REELS, { normal: 'Side A · Normal', rush: 'Side B · Ink Rush' });
  assert.strictEqual(P.number(1312), '1,312');
  assert.strictEqual(P.number(0), '0');
});

// ---- Scores: the top 10, initials, stats, and how they are kept.
const row = (initials, score, date = '2026-11-29') => ({ initials, score, date });
const scores = (...ns) => ns.map((n, i) => row(String.fromCharCode(65 + i).repeat(3), n));

test('a run makes the table when it scores and there is room, or it beats the 10th; a tie does not', () => {
  assert.strictEqual(P.makes([], 1), true);
  assert.strictEqual(P.makes([], 0), false, 'a run that scored nothing');
  const nine = scores(90, 80, 70, 60, 50, 40, 30, 20, 10);
  assert.strictEqual(P.makes(nine, 1), true, 'room for a tenth');
  const ten = scores(100, 90, 80, 70, 60, 50, 40, 30, 20, 10);
  assert.strictEqual(P.makes(ten, 10), false, 'a tie with the 10th');
  assert.strictEqual(P.makes(ten, 11), true);
  assert.strictEqual(P.makes(ten, 0), false);
});

test('insert returns the new place, ranks ties earliest first, and never holds more than 10 rows', () => {
  const t = [];
  assert.strictEqual(P.insert(t, row('AAA', 50)), 1);
  assert.strictEqual(P.insert(t, row('BBB', 50)), 2, 'a tie goes under the earlier entry');
  assert.strictEqual(P.insert(t, row('CCC', 70)), 1);
  assert.strictEqual(P.insert(t, row('DDD', 10)), 4);
  assert.deepStrictEqual(t.map((r) => r.initials), ['CCC', 'AAA', 'BBB', 'DDD']);
  const ten = scores(100, 90, 80, 70, 60, 50, 40, 30, 20, 10);
  assert.strictEqual(P.insert(ten, row('NEW', 55)), 6);
  assert.strictEqual(ten.length, 10);
  assert.deepStrictEqual(ten.map((r) => r.score), [100, 90, 80, 70, 60, 55, 50, 40, 30, 20], 'the old 10th drops off');
  assert.strictEqual(P.insert(ten, row('TIE', 20)), 0, 'a tie with the 10th: no place');
  assert.strictEqual(P.insert(ten, row('TOP', 100)), 2, 'a tie at the top goes second');
  assert.strictEqual(ten.length, 10);
});

test('initials: typing fills the letter and moves right; Up and Down step with wrap; Left, Right and Backspace move', () => {
  let e = { letters: 'AAA', at: 0 };
  e = P.initialsKey(e, 'k');
  assert.deepStrictEqual(e, { letters: 'KAA', at: 1 });
  e = P.initialsKey(P.initialsKey(e, 'A'), 'I');
  assert.deepStrictEqual(e, { letters: 'KAI', at: 2 }, 'the last letter stays current');
  assert.deepStrictEqual(P.initialsKey(e, 'Z'), { letters: 'KAZ', at: 2 });
  assert.deepStrictEqual(P.initialsKey({ letters: 'ZAA', at: 0 }, 'ArrowUp'), { letters: 'AAA', at: 0 }, 'Z to A');
  assert.deepStrictEqual(P.initialsKey({ letters: 'AAA', at: 0 }, 'ArrowDown'), { letters: 'ZAA', at: 0 }, 'A to Z');
  assert.deepStrictEqual(P.initialsKey({ letters: 'AAA', at: 1 }, 'ArrowUp'), { letters: 'ABA', at: 1 });
  assert.deepStrictEqual(P.initialsKey({ letters: 'ABC', at: 1 }, 'ArrowLeft'), { letters: 'ABC', at: 0 });
  assert.deepStrictEqual(P.initialsKey({ letters: 'ABC', at: 0 }, 'ArrowLeft'), { letters: 'ABC', at: 0 });
  assert.deepStrictEqual(P.initialsKey({ letters: 'ABC', at: 1 }, 'ArrowRight'), { letters: 'ABC', at: 2 });
  assert.deepStrictEqual(P.initialsKey({ letters: 'ABC', at: 2 }, 'ArrowRight'), { letters: 'ABC', at: 2 });
  assert.deepStrictEqual(P.initialsKey({ letters: 'ABC', at: 2 }, 'Backspace'), { letters: 'ABC', at: 1 });
  assert.deepStrictEqual(P.initialsKey({ letters: 'ABC', at: 0 }, 'ArrowUp', 2), { letters: 'ABD', at: 2 }, 'a letter\'s own button steps it');
  for (const k of ['1', ' ', 'Enter', 'Tab', 'é', 'Shift']) assert.strictEqual(P.initialsKey({ letters: 'ABC', at: 0 }, k), null, k);
});

test('initials start as the last used on this device, AAA the first time', () => {
  const data = {};
  const store = P.storage(() => memory(data));
  assert.strictEqual(P.readInitials(store), 'AAA');
  P.saveInitials(store, 'KAI');
  assert.deepStrictEqual(data, { 'vector-runner.initials': 'KAI' });
  assert.strictEqual(P.readInitials(store), 'KAI');
  for (const junk of ['ka', 'kai', 'KA1', 'KAIS', '---', '']) {
    assert.strictEqual(P.readInitials(P.storage(() => memory({ 'vector-runner.initials': junk }))), 'AAA', junk);
  }
  assert.strictEqual(P.readInitials(P.storage(blocked)), 'AAA');
});

test('stats per mode: a run counts when it ends, from bestCombo and gatesPassed', () => {
  const data = {};
  const store = P.storage(() => memory(data));
  const s = P.readStats(store, 'rush');
  assert.deepStrictEqual(s, { runs: 0, bestCombo: 0, gates: 0 });
  P.countRun(s, { bestCombo: 3, gatesPassed: 12 });
  P.countRun(s, { bestCombo: 2, gatesPassed: 5 });
  assert.deepStrictEqual(s, { runs: 2, bestCombo: 3, gates: 17 });
  P.saveStats(store, 'rush', s);
  assert.deepStrictEqual(Object.keys(data), ['vector-runner.stats.rush']);
  assert.deepStrictEqual(P.readStats(store, 'rush'), s);
  assert.deepStrictEqual(P.readStats(store, 'normal'), { runs: 0, bestCombo: 0, gates: 0 }, 'kept per mode');
});

test('tables are kept as JSON arrays of {initials, score, date} under vector-runner.top.<mode>', () => {
  const data = {};
  const store = P.storage(() => memory(data));
  const t = [row('KAI', 300, '2026-11-29'), row('ZOE', 200, '2026-01-02')];
  assert.strictEqual(P.saveTable(store, 'normal', t), true);
  assert.deepStrictEqual(JSON.parse(data['vector-runner.top.normal']), t);
  assert.deepStrictEqual(P.readTable(store, 'normal'), t);
  assert.deepStrictEqual(P.readTable(store, 'rush'), [], 'each mode its own');
  P.saveTable(store, 'rush', [row('INK', 9)]);
  assert.ok('vector-runner.top.rush' in data);
});

test('a malformed or wrong-shaped stored value reads as empty without throwing, and bad rows are dropped', () => {
  const read = (v, key = 'vector-runner.top.normal') => P.readTable(P.storage(() => memory({ [key]: v })), 'normal');
  for (const junk of ['', '{', 'null', '42', '"KAI"', '{"initials":"KAI","score":5}', 'true', '[[1,2]]']) {
    assert.deepStrictEqual(read(junk), [], junk);
  }
  const good = row('KAI', 300);
  const bad = [
    null, 5, 'KAI', [], { initials: 'kai', score: 9, date: null }, { initials: 'KA', score: 9, date: null },
    { initials: ['KAI'], score: 9, date: null }, { initials: 'KAI', score: '9', date: null }, { initials: 'KAI', score: 0, date: null },
    { initials: 'KAI', score: -3, date: null }, { initials: 'KAI', score: 1.5, date: null }, { initials: 'KAI', score: 9 },
    { initials: 'KAI', score: 9, date: '29 Nov' }, { initials: 'KAI', score: 9, date: '2026-13-01' }, { initials: '<b>', score: 9, date: null },
  ];
  assert.deepStrictEqual(read(JSON.stringify([...bad, good])), [good]);
  const extra = { ...row('ZOE', 100), note: 'x' };
  assert.deepStrictEqual(read(JSON.stringify([extra])), [row('ZOE', 100)], 'only the three fields are kept');
  const many = Array.from({ length: 14 }, (_, i) => row('AAA', 10 + i));
  const t = read(JSON.stringify(many));
  assert.deepStrictEqual(t.map((r) => r.score), [23, 22, 21, 20, 19, 18, 17, 16, 15, 14], 'in order, ten at most');
  const stats = (v) => P.readStats(P.storage(() => memory({ 'vector-runner.stats.normal': v })), 'normal');
  for (const junk of ['', '[1,2,3]', 'null', '7', '{"runs":"3"}', '{"runs":-1,"bestCombo":2.5,"gates":null}']) {
    assert.deepStrictEqual(stats(junk), { runs: 0, bestCombo: 0, gates: 0 }, junk);
  }
  assert.deepStrictEqual(stats('{"runs":4,"bestCombo":"x","gates":7}'), { runs: 4, bestCombo: 0, gates: 7 }, 'bad fields alone are zero');
});

test('old bests carry over into an empty table as ---, with no date', () => {
  const store = P.storage(() => memory({ 'vector-runner.high': '1312', 'vector-runner.high.rush': '640' }));
  assert.deepStrictEqual(P.readTable(store, 'normal'), [{ initials: '---', score: 1312, date: null }]);
  assert.deepStrictEqual(P.readTable(store, 'rush'), [{ initials: '---', score: 640, date: null }]);
  for (const v of ['0', '', 'abc', '-5']) {
    assert.deepStrictEqual(P.readTable(P.storage(() => memory({ 'vector-runner.high': v })), 'normal'), [], `"${v}" carries nothing`);
  }
  const both = P.storage(() => memory({ 'vector-runner.high': '9999', 'vector-runner.top.normal': JSON.stringify([row('KAI', 50)]) }));
  assert.deepStrictEqual(P.readTable(both, 'normal'), [row('KAI', 50)], 'only into an empty table');
});

test('the old best keys are only ever raised to the table\'s top, never lowered or removed; muted and mode are kept', () => {
  const data = { 'vector-runner.high': '500', 'vector-runner.high.rush': '80', 'vector-runner.muted': 'true', 'vector-runner.mode': 'rush' };
  const store = P.storage(() => memory(data));
  const t = P.readTable(store, 'normal');
  P.insert(t, row('KAI', 300));
  P.saveTable(store, 'normal', t);
  assert.strictEqual(data['vector-runner.high'], '500', 'a lower run leaves it');
  P.insert(t, row('ZOE', 700));
  P.saveTable(store, 'normal', t);
  assert.strictEqual(data['vector-runner.high'], '700', 'raised to the new top');
  P.saveTable(store, 'normal', [row('LOW', 5)]);
  assert.strictEqual(data['vector-runner.high'], '700', 'a lower table never lowers it');
  P.saveTable(store, 'normal', []);
  assert.strictEqual(data['vector-runner.high'], '700', 'an empty one never removes it');
  P.saveTable(store, 'rush', [row('INK', 90)]);
  assert.strictEqual(data['vector-runner.high.rush'], '90');
  assert.deepStrictEqual([data['vector-runner.muted'], data['vector-runner.mode']], ['true', 'rush']);
});

test('dates are the device\'s local day, kept as YYYY-MM-DD and shown as "29 Nov"', () => {
  assert.strictEqual(P.today(new Date(2026, 10, 29, 23, 59)), '2026-11-29', 'the local day, not UTC\'s');
  assert.strictEqual(P.today(new Date(2027, 0, 3, 0, 1)), '2027-01-03');
  assert.strictEqual(P.dayLabel('2026-11-29'), '29 Nov');
  assert.strictEqual(P.dayLabel('2027-01-03'), '3 Jan');
  assert.deepStrictEqual([1, 2, 3, 4, 10].map(P.ordinal), ['1st', '2nd', '3rd', '4th', '10th']);
});

test('The Back cover\'s rows: place as a track (A1, B1), initials, score and date in <time>; a carried-over row reads "no date"; the new row is marked', () => {
  const html = P.castRows([row('KAI', 2184, '2026-11-27'), { initials: '---', score: 900, date: null }], 2, 'normal');
  assert.strictEqual(html,
    '<tr><th scope="row">A1</th><td class="who"><span>KAI</span></td><td class="score">2,184</td>' +
    '<td class="date"><time datetime="2026-11-27">27 Nov</time></td></tr>' +
    '<tr class="new"><th scope="row">A2</th><td class="who"><span><i aria-hidden="true">–&#8202;–&#8202;–</i><i class="sr">no initials</i></span></td><td class="score">900</td>' +
    '<td class="date"><span class="sr">no date</span></td></tr>');
  assert.match(P.castRows([]), /<td class="empty" colspan="4">No one has played this side yet/, 'an empty table says so');
  assert.strictEqual(P.statsLine({ runs: 214, bestCombo: 7, gates: 3180 }),
    '<span>Runs played<b>214</b></span><span>Best combo<b>×7</b></span><span>Gates passed<b>3,180</b></span>');
  assert.match(P.castRows([row('ZOE', 3412, '2026-11-28')], 0, 'rush'), /^<tr><th scope="row">B1<\/th>/, 'Side B counts B1 to B10');
});

test('The Cast opens on the mode just played, else the last mode played, else Normal', () => {
  const store = P.storage(() => memory({ 'vector-runner.mode': 'rush' }));
  assert.strictEqual(P.castMode('normal', store), 'normal');
  assert.strictEqual(P.castMode(null, store), 'rush');
  assert.strictEqual(P.castMode(null, P.storage(() => memory({ 'vector-runner.mode': 'x' }))), 'normal');
  assert.strictEqual(P.castMode(null, P.storage(blocked)), 'normal');
});

test('with storage blocked, scores read empty, saving fails quietly, and the store says it keeps nothing', () => {
  const store = P.storage(blocked);
  assert.strictEqual(store.kept(), false);
  assert.deepStrictEqual(P.readTable(store, 'normal'), []);
  assert.deepStrictEqual(P.readStats(store, 'rush'), { runs: 0, bestCombo: 0, gates: 0 });
  assert.strictEqual(P.saveTable(store, 'normal', [row('KAI', 5)]), false);
  assert.strictEqual(P.saveStats(store, 'normal', { runs: 1, bestCombo: 0, gates: 0 }), false);
  assert.strictEqual(P.saveInitials(store, 'KAI'), false);
  assert.strictEqual(P.storage(() => memory()).kept(), true);
  const full = P.storage(() => ({ getItem: () => null, setItem: blocked })); // a write that fails, as a full store's does
  full.set('k', 1);
  assert.strictEqual(full.kept(), false);
});
