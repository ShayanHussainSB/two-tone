// Look and sound: which sounds a step calls for, the name on the page, and no network.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const G = require('../src/game.js');
const { createGame, step, cues, TICK } = G;

// Steps once with `input`, and returns the cues for that step.
function cuesFor(s, input) {
  const before = { ...s };
  step(s, TICK, input);
  return cues(before, s);
}

function emptyTrack() {
  const s = createGame(1);
  s.nextSpawnX = Infinity;
  return s;
}

test('a plain step calls for no sound', () => {
  assert.deepStrictEqual(cuesFor(emptyTrack(), {}), []);
});

test('a jump calls for the jump sound, once, and not again in the air', () => {
  const s = emptyTrack();
  assert.deepStrictEqual(cuesFor(s, { jump: true }), ['jump']);
  assert.deepStrictEqual(cuesFor(s, { jump: true }), [], 'no second jump in the air');
});

test('a swap calls for the swap sound, on the ground and in the air', () => {
  const s = emptyTrack();
  assert.deepStrictEqual(cuesFor(s, { swap: true }), ['swap']);
  assert.strictEqual(s.shade, 'white');
  assert.deepStrictEqual(cuesFor(s, { jump: true, swap: true }), ['jump', 'swap']);
  assert.deepStrictEqual(cuesFor(s, { swap: true }), ['swap']);
});

test('a hit calls for the hit sound, once', () => {
  const s = emptyTrack();
  s.obstacles.push({ kind: 'rock', x: s.x + G.HALF_W + 1, w: 30, h: 30 });
  assert.deepStrictEqual(cuesFor(s, {}), ['hit']);
  assert.deepStrictEqual(cuesFor(s, {}), [], 'the run is over, nothing more');
});

test('every 100 points calls for the milestone sound', () => {
  const s = emptyTrack();
  let milestones = 0;
  while (s.score < 350) if (cuesFor(s, {}).includes('milestone')) milestones++;
  assert.strictEqual(milestones, 3);
});

test('the page is named Two-Tone, the concept the owner chose', () => {
  const root = path.join(__dirname, '..');
  assert.match(fs.readFileSync(path.join(root, 'concepts/README.md'), 'utf8'), /## Chosen\s+\*\*Two-Tone\.\*\*/);
  assert.match(fs.readFileSync(path.join(root, 'index.html'), 'utf8'), /<title>Two-Tone<\/title>/);
  assert.match(fs.readFileSync(path.join(root, 'index.html'), 'utf8'), /<h1 class="mark"[^>]*>Two-Tone<\/h1>/, 'on the title card');
});

// The one allowance: the SVG namespace in the sprocket strips' data URI, a name that is never fetched.
const SVG_NS = 'http://www.w3.org/2000/svg';
test('the page and its scripts name no outside address and fetch nothing', () => {
  const root = path.join(__dirname, '..');
  const scripts = fs.readdirSync(path.join(root, 'src')).map((f) => `src/${f}`);
  assert.deepStrictEqual(scripts.sort(), ['src/game.js', 'src/main.js', 'src/page.js', 'src/screens.js']);
  for (const f of ['index.html', ...scripts]) {
    const src = fs.readFileSync(path.join(root, f), 'utf8').split(SVG_NS).join('');
    assert.doesNotMatch(src, /https?:|\/\/www\.|fetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon|import\s*\(|@import|url\(\s*["']?\/\//i, f);
  }
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  for (const [, src] of html.matchAll(/url\("?([^")]+)"?\)/g)) {
    assert.match(src, /^(data:|fonts\/[\w-]+\.woff2$)/, `only data URIs and the bundled fonts: ${src.slice(0, 40)}`);
  }
  const loaded = [...html.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]);
  assert.deepStrictEqual(loaded, ['src/game.js', 'src/page.js', 'src/main.js', 'src/screens.js']);
});

test('the bundled fonts carry their licence: both copyright lines and the SIL OFL 1.1', () => {
  const root = path.join(__dirname, '..');
  const ofl = fs.readFileSync(path.join(root, 'fonts/OFL.txt'), 'utf8');
  assert.match(ofl, /Copyright \(c\) 2010 by Sorkin Type Co with Reserved Font Name Limelight\./);
  assert.match(ofl, /Copyright 2012 The Libre Baskerville Project Authors/);
  assert.match(ofl, /SIL OPEN FONT LICENSE Version 1\.1 - 26 February 2007/);
  assert.match(ofl, /OTHER DEALINGS IN THE FONT SOFTWARE\.\n$/, 'to its last line');
  for (const f of ['limelight-400-latin.woff2', 'libre-baskerville-latin.woff2']) {
    assert.strictEqual(fs.readFileSync(path.join(root, 'fonts', f)).toString('latin1', 0, 4), 'wOF2', f);
  }
});

test('the page names its own empty icon, so a browser asks for nothing but its three files', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(html, /<link rel="icon" href="data:,">/, 'without it Firefox and desktop Chrome ask for /favicon.ico');
});

// What src/ may not use: each came after Safari 15.0, the oldest browser the owner plays on (iOS 15).
// roundRect is allowed only behind its guard, `if (ctx.roundRect) ctx.roundRect(...)`.
const NEWER_THAN_SAFARI_15 = [
  ['.at()', /\.at\s*\(/],
  ['findLast', /\bfindLast/],
  ['structuredClone', /\bstructuredClone\b/],
  ['Object.hasOwn', /\bObject\.hasOwn\b/],
  ['class static {} block', /\bstatic\s*\{/],
  ['roundRect without its guard', /roundRect\s*\(/],
];
function newerThanSafari15(src) {
  const unguarded = src.replace(/if\s*\(\s*(\w+)\.roundRect\s*\)\s*\1\.roundRect\s*\(/g, '');
  return NEWER_THAN_SAFARI_15.filter(([, re]) => re.test(unguarded)).map(([name]) => name);
}

test('src/ uses no API newer than Safari 15.0', () => {
  // The check's teeth: each one is caught, and the guarded roundRect is not.
  for (const [bad, name] of [
    ['const last = list.at(-1);', '.at()'], ['xs.findLast((x) => x)', 'findLast'], ['xs.findLastIndex(f)', 'findLast'],
    ['const c = structuredClone(s);', 'structuredClone'], ['Object.hasOwn(o, k)', 'Object.hasOwn'],
    ['class A { static { init(); } }', 'class static {} block'], ['ctx.roundRect(0, 0, 9, 9, 2);', 'roundRect without its guard'],
  ]) assert.deepStrictEqual(newerThanSafari15(bad), [name], bad);
  assert.deepStrictEqual(newerThanSafari15('if (ctx.roundRect) ctx.roundRect(x, y, w, h, 8);\nelse ctx.rect(x, y, w, h);'), []);
  assert.deepStrictEqual(newerThanSafari15('class A { static create() {} }  const at = 1; state.at;'), [], 'look-alikes pass');

  const dir = path.join(__dirname, '..', 'src');
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.js'));
  for (const f of ['main.js', 'game.js', 'page.js', 'screens.js']) assert.ok(files.includes(f), f);
  for (const f of files) assert.deepStrictEqual(newerThanSafari15(fs.readFileSync(path.join(dir, f), 'utf8')), [], `src/${f}`);
});

// What index.html's CSS may not use: each came after Safari 15.0. dvh, svh and lvh need a plain vh
// line before them in the same rule, and an unprefixed mask its -webkit- line, for browsers without.
const CSS_NEWER_THAN_SAFARI_15 = [
  [':has()', /:has\(/],
  ['@container', /@container\b/],
  ['container units', /\d(cqw|cqh|cqi|cqb|cqmin|cqmax)\b/],
  ['@layer', /@layer\b/],
  ['color-mix()', /color-mix\(/],
  ['text-wrap', /text-wrap\s*:/],
];
function cssNewerThanSafari15(css) {
  const found = CSS_NEWER_THAN_SAFARI_15.filter(([, re]) => re.test(css)).map(([name]) => name);
  for (const m of css.matchAll(/\d[dsl]vh\b/g)) {
    const rule = css.slice(css.lastIndexOf('{', m.index) + 1, m.index);
    if (!/\dvh\b/.test(rule)) found.push('dvh/svh/lvh without a vh line');
  }
  for (const m of css.matchAll(/(?<![-\w])mask(-[a-z-]+)?\s*:/g)) {
    const rule = css.slice(css.lastIndexOf('{', m.index) + 1, m.index);
    if (!rule.includes(`-webkit-mask${m[1] || ''}`)) found.push('mask without -webkit-mask');
  }
  return found;
}

test('index.html uses no CSS newer than Safari 15.0', () => {
  // The check's teeth: each one is caught, and its safe form is not.
  for (const [bad, name] of [
    ['main:has(.x) { a: b }', ':has()'], ['@container (min-width: 1px) {}', '@container'], ['.a { width: 50cqw; }', 'container units'],
    ['@layer base {}', '@layer'], ['.a { color: color-mix(in srgb, #000, #fff); }', 'color-mix()'], ['.a { text-wrap: balance; }', 'text-wrap'],
    ['.a { height: 100dvh; }', 'dvh/svh/lvh without a vh line'], ['.a { min-height: 50svh; }', 'dvh/svh/lvh without a vh line'],
    ['.a { mask: url(#m); }', 'mask without -webkit-mask'], ['.a { mask-image: none; -webkit-mask-image: none; }', 'mask without -webkit-mask'],
  ]) assert.deepStrictEqual(cssNewerThanSafari15(bad), [name], bad);
  assert.deepStrictEqual(cssNewerThanSafari15('.a { height: 100vh; height: 100dvh; -webkit-mask: none; mask: none; }'), []);
  assert.deepStrictEqual(cssNewerThanSafari15('.has-x { -webkit-mask-image: none; mask-image: none; } .a { height: 9vh; }'), [], 'look-alikes pass');

  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.deepStrictEqual(cssNewerThanSafari15(html), []);
});

test('the page is ink and paper only; just the shimmer and the house lights pass through grey', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  for (const [hex] of html.matchAll(/(#|%23)[0-9a-f]{3,8}\b/gi)) assert.match(hex, /^(#|%23)(000|fff)$/i, hex);
  assert.doesNotMatch(html, /\b(rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(|\b(gr[ae]y|silver|gainsboro|whitesmoke)\b/i);
  const shimmer = html.match(/@keyframes shimmer \{([^\n]*)\}\n/)[1];
  const lights = html.match(/@keyframes lights \{([^\n]*)\}\n/)[1];
  const rest = html.replace(shimmer, '').replace(lights, '');
  for (const [, v] of rest.matchAll(/opacity:\s*([\d.]+)/g)) assert.ok(v === '0' || v === '1', `opacity ${v} outside the two fades`);
  const stops = [...shimmer.matchAll(/opacity:\s*([\d.]+)/g)].map((m) => Number(m[1]));
  assert.ok(stops.every((o) => o > 0.96), `the shimmer stays under 4%: ${stops}`);
  const [, secs] = html.match(/animation: shimmer ([\d.]+)s steps\(1, end\) infinite/);
  assert.ok(stops.length / Number(secs) <= 3, `at most 3 changes a second: ${stops.length} in ${secs} s`);
  const iris = html.match(/animation: iris ([\d.]+)s/);
  assert.ok(Number(iris[1]) <= 0.5, 'the iris takes at most 0.5 s');
  assert.match(html, /\.lights \.house \{ animation: lights \.3s ease-out both; \}/, 'the house lights fade in 0.3 s');
  assert.match(html, /\[data-motion="reduced"\] \.iris, \[data-motion="reduced"\] \.card \{ -webkit-animation: none; animation: none; \}/);
  assert.match(html, /\[data-motion="reduced"\] \.house \{ display: none; \}/);
});
