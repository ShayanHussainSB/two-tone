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
  assert.match(fs.readFileSync(path.join(root, '../../docs/concepts/README.md'), 'utf8'), /## Chosen\s+\*\*Two-Tone\.\*\*/);
  assert.match(fs.readFileSync(path.join(root, 'index.html'), 'utf8'), /<title>Two-Tone<\/title>/);
  assert.match(fs.readFileSync(path.join(root, 'index.html'), 'utf8'), /<h1 class="mark"[^>]*>Two-Tone<\/h1>/, 'on the title card');
});

// The one allowance: the SVG namespace in the sprocket strips' data URI, a name that is never fetched.
const SVG_NS = 'http://www.w3.org/2000/svg';
test('the page and its scripts name no outside address and fetch nothing', () => {
  const root = path.join(__dirname, '..');
  const scripts = fs.readdirSync(path.join(root, 'src')).map((f) => `src/${f}`);
  assert.deepStrictEqual(scripts.sort(), ['src/diagrams.js', 'src/game.js', 'src/main.js', 'src/page.js', 'src/screens.js']);
  for (const f of ['index.html', ...scripts]) {
    const src = fs.readFileSync(path.join(root, f), 'utf8').split(SVG_NS).join('');
    assert.doesNotMatch(src, /https?:|\/\/www\.|fetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon|import\s*\(|@import|url\(\s*["']?\/\//i, f);
  }
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  for (const [, src] of html.matchAll(/url\("?([^")]+)"?\)/g)) {
    assert.match(src, /^(data:|fonts\/[\w-]+\.woff2$)/, `only data URIs and the bundled fonts: ${src.slice(0, 40)}`);
  }
  const loaded = [...html.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]);
  assert.deepStrictEqual(loaded, ['src/game.js', 'src/page.js', 'src/main.js', 'src/screens.js', 'src/diagrams.js']);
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
  for (const f of ['main.js', 'game.js', 'page.js', 'screens.js', 'diagrams.js']) assert.ok(files.includes(f), f);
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
  // The How to play diagrams' markup, as written and as drawn.
  const D = require('../src/diagrams.js')(G);
  const drawn = Object.keys(D.scenes).map((k) => D.svg(k) + D.frame(k, D.scenes[k].still, true) + D.frame(k, D.MEET, false)).join('');
  assert.deepStrictEqual(cssNewerThanSafari15(fs.readFileSync(path.join(__dirname, '..', 'src/diagrams.js'), 'utf8') + drawn), []);
});

test('the page is ink and paper only; just the shimmer and the house lights pass through grey', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  for (const [hex] of html.matchAll(/(#|%23)[0-9a-f]{3,8}\b/gi)) assert.match(hex, /^(#|%23)(000|fff)$/i, hex);
  // The How to play diagrams take their ink and paper from the page's classes: no colour of their own.
  const colour = /#[0-9a-f]{3}\b|\b(rgba?|hsla?)\(|\b(gr[ae]y|silver)\b|opacity|fill="(?!url\(#dg-hatch\))|stroke="/i;
  for (const bad of ['<rect fill="#888"/>', '<path stroke="black"/>', 'opacity: .5', 'rgba(0, 0, 0, .5)']) assert.match(bad, colour, bad);
  assert.doesNotMatch('<rect class="gate hatched" fill="url(#dg-hatch)"/>', colour, 'the hatch pattern passes');
  assert.doesNotMatch(fs.readFileSync(path.join(__dirname, '..', 'src/diagrams.js'), 'utf8'), colour);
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
  assert.match(html, /\[data-motion="reduced"\] \.ink \{ display: none; \}/, 'no iris cover under reduced motion');
  assert.match(html, /\[data-motion="reduced"\] \.card \{ animation: none; \}/);
  assert.match(html, /\[data-motion="reduced"\] \.house \{ display: none; \}/);
});

// What would let the iris swallow presses (task 25): while a clip-path animates on a screen,
// Chromium hit-tests its controls to <main>. So no keyframes animate clip-path, nothing transitions
// it, the screen itself (.iris) is not clipped, moved or faded, the iris runs only on the .ink cover,
// and the cover lets presses through. Enough CSS for index.html's own: flat rules, keyframes, @media.
function irisFaults(html) {
  const css = html.match(/<style>([\s\S]*?)<\/style>/)[1].replace(/\/\*[\s\S]*?\*\//g, '');
  const keyframes = /@(-webkit-)?keyframes ([\w-]+)\s*\{((?:[^{}]*\{[^{}]*\})*)[^{}]*\}/g;
  const faults = [...css.matchAll(keyframes)].filter((m) => /clip-path/.test(m[3])).map((m) => `@keyframes ${m[2]} animates clip-path`);
  const rules = [...css.replace(keyframes, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => [m[1].trim(), m[2]]);
  for (const [sel, body] of rules) {
    if (/transition[^;]*clip-path/.test(body)) faults.push(`${sel}: a clip-path transition`);
    if (/animation(-name)?\s*:[^;]*\biris\b/.test(body) && sel !== '.iris .ink circle') faults.push(`${sel}: the iris runs off its cover`);
    if (/\.iris$/.test(sel) && /clip|transform|opacity|animation/.test(body)) faults.push(`${sel}: the screen itself changes in the iris`);
  }
  const cover = rules.find(([sel]) => sel === '.ink');
  if (!cover || !/pointer-events: none/.test(cover[1])) faults.push('.ink: the cover does not let presses through');
  return faults;
}

test('the iris is ink on a cover that presses go through, never a running clip on the screen', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const rule = '.iris .ink circle { animation: iris .45s cubic-bezier(.16, 1, .3, 1); }';
  const frames = '@keyframes iris { from { stroke-width: 150%; } to { stroke-width: 0%; } }';
  const cover = '.ink { position: absolute; top: 0; left: 0; width: 100%; height: 100%; pointer-events: none; }';
  assert.ok(html.includes(rule) && html.includes(frames) && html.includes(cover), 'the plants match the page');
  // The check's teeth: a05449d's iris, which lost presses, and each near miss is caught.
  const was = '.iris { -webkit-animation: iris .45s cubic-bezier(.16, 1, .3, 1); animation: iris .45s cubic-bezier(.16, 1, .3, 1); }';
  const wasFrames = '@keyframes iris { from { -webkit-clip-path: circle(0% at 50% 50%); clip-path: circle(0% at 50% 50%); }\n'
    + '                    to { -webkit-clip-path: circle(75% at 50% 50%); clip-path: circle(75% at 50% 50%); } }';
  for (const [what, plant] of [
    ["a05449d's clip on the screen", (h) => h.replace(rule, was).replace(frames, wasFrames)],
    ['a clip moved onto the cover', (h) => h.replace(frames, wasFrames)],
    ['a -webkit- clip alone', (h) => h.replace(frames, '@-webkit-keyframes iris { from { -webkit-clip-path: circle(0%); } to { -webkit-clip-path: circle(75%); } }')],
    ['a clip-path transition on the screen', (h) => h.replace(rule, `${rule}\n  .iris { transition: clip-path .45s; }`)],
    ['the screen faded', (h) => h.replace(rule, `${rule}\n  .iris { opacity: 1; }`)],
    ['a cover that takes presses', (h) => h.replace(cover, cover.replace(' pointer-events: none;', ''))],
  ]) assert.notDeepStrictEqual(irisFaults(plant(html)), [], what);
  assert.deepStrictEqual(irisFaults(html), []);
  // One cover per menu screen, after its content so it paints over it; none on Play.
  const ink = '<svg class="ink" aria-hidden="true"><circle cx="50%" cy="50%" r="75%"/></svg>';
  const { MENUS } = require('../src/page.js'); // every screen an iris can open on
  for (const name of [...MENUS, 'play']) {
    const at = html.search(new RegExp(`<section[^>]* data-screen="${name}"`));
    assert.ok(at >= 0, name);
    const section = html.slice(at, html.indexOf('</section>', at));
    assert.strictEqual(section.split(ink).length - 1, name === 'play' ? 0 : 1, name);
    if (name !== 'play') assert.ok(section.trimEnd().endsWith(ink), `${name}: the cover comes last`);
  }
  assert.strictEqual(html.split('class="ink"').length - 1, MENUS.length);
});

// The direct children of the element whose opening tag starts at `at`, as their opening tags, plus
// any loose text among them. Enough HTML for index.html's own markup: no comments, no raw <, no void tags but these.
const VOID = /^(br|hr|img|input|meta|link|source|wbr)$/i;
function children(html, at) {
  const tags = /<(\/?)([a-z][\w-]*)[^>]*>/gi;
  tags.lastIndex = html.indexOf('>', at) + 1;
  const kids = [];
  let depth = 0;
  let from = tags.lastIndex;
  for (let m; (m = tags.exec(html));) {
    if (depth === 0 && html.slice(from, m.index).trim()) kids.push(`text: ${html.slice(from, m.index).trim()}`);
    if (m[1]) { if (depth-- === 0) return kids; }
    else if (!VOID.test(m[2])) { if (depth++ === 0) kids.push(m[0]); }
    else if (depth === 0) kids.push(m[0]);
    from = tags.lastIndex;
  }
  throw new Error('unclosed element');
}

// What would sit over the canvas while a run is live (the flick label scrolls along its top, from
// x ~177 to 0 at y 28): the stage may hold only the screen and the game-over card, the screen only
// the canvas, and no Sound control may be on the play screen outside its bar.
function overCanvas(html) {
  const start = html.indexOf('<section data-screen="play"');
  const play = html.slice(start, html.indexOf('</section>', start));
  const problems = [];
  const stage = children(play, play.indexOf('<div class="stage"'));
  if (stage.length !== 2 || !/^<div class="screen" id="screen"/.test(stage[0]) || !/^<div class="over" id="over"/.test(stage[1])) {
    problems.push(`stage: ${stage.join(' | ')}`);
  }
  const screen = children(play, play.indexOf('<div class="screen" id="screen"'));
  if (screen.length !== 1 || !/^<canvas id="game"/.test(screen[0])) problems.push(`screen: ${screen.join(' | ')}`);
  const barAt = play.indexOf('<div class="playbar"');
  const barEnd = play.indexOf('</div>', barAt) + 6; // shortcut: the bar holds no div; a nested div ends it early
  const offBar = play.slice(0, barAt) + play.slice(barEnd);
  if (/id="mute"|<button[^>]*>[^<]*sound|<button[^>]*(title|aria-label)="[^"]*sound/i.test(offBar)) problems.push('a Sound control off the bar');
  return problems;
}

test('while a run is live nothing sits over the canvas: Sound is on the title, or in the play bar', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  // The check's teeth: each plant is caught, and Sound in the bar is not.
  const mute = '<button class="link" type="button" id="mute" aria-pressed="false" title="Sound (M)">Sound on</button>';
  const canvas = '<canvas id="game" width="800" height="240" aria-hidden="true"></canvas>';
  const bar = '<div class="playbar">';
  assert.ok(html.includes(mute) && html.includes(canvas) && html.includes(bar), 'the plants match the page');
  for (const [where, plant] of [
    ['in the stage', ['<div class="stage">', `<div class="stage">${mute}`]],
    ['in the screen', [canvas, canvas + mute]],
    ['a loose word in the screen', [canvas, `${canvas}Sound`]],
    ['under the bar', ['<p class="subtitle">', `<button type="button">Sound off</button><p class="subtitle">`]],
    ['titled Sound, under the bar', ['<p class="subtitle">', `<button type="button" title="Sound (M)">M</button><p class="subtitle">`]],
  ]) assert.notDeepStrictEqual(overCanvas(html.replace(...plant)), [], where);
  const play = html.indexOf('<section data-screen="play"');
  const inBar = html.slice(0, play) + html.slice(play).replace(bar, bar + mute);
  assert.deepStrictEqual(overCanvas(inBar.replace(mute, '')), [], 'Sound moved from the title into the bar');

  assert.deepStrictEqual(overCanvas(html), []);
  assert.strictEqual(html.match(/id="mute"/g).length, 1);
  assert.ok(html.indexOf('id="mute"') < play, 'Sound is on the title page');
});

// The lit screen's rounded corners are cut by the canvas itself (src/main.js), never clipped by the page.
// An overflow clip, a clip-path or a mask on the canvas or its wrapper, or a border-radius on the canvas,
// clips the canvas to an ellipse: Chromium draws that through a mask layer, and its software compositor
// redraws it every frame (task 24: about 10 ms of each frame at 1280x800, against 1 ms without).
function canvasClips(html) {
  const css = html.slice(html.indexOf('<style>'), html.indexOf('</style>')).replace(/\/\*[\s\S]*?\*\//g, '');
  const found = [];
  for (const [, selectors, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    for (const sel of selectors.split(',')) {
      const subject = sel.trim().split(/[\s>+~]+/).pop();
      const canvas = /^(#game|canvas)([:.[#]|$)/.test(subject);
      if (!canvas && !/^(\.screen|#screen)([:.[#]|$)/.test(subject)) continue;
      if (/(^|[^-\w])overflow(-[xy])?\s*:\s*(hidden|clip|auto|scroll)/.test(body)) found.push(`${subject}: overflow`);
      if (/(^|[^-\w])(-webkit-)?(clip-path|mask)(-[a-z]+)?\s*:/.test(body)) found.push(`${subject}: clip-path or mask`);
      const radius = body.match(/(^|[^-\w])border-[a-z-]*radius\s*:\s*([^;]+)/);
      if (canvas && radius && !/^0(px)?$/.test(radius[2].trim())) found.push(`${subject}: border-radius`);
    }
  }
  return found;
}

test('the lit screen is rounded at laptop width with no clip on the canvas: the canvas cuts its own corners', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const rule = '.screen { background: var(--paper); border-radius: 22px / 14px; outline: 1px solid var(--paper); outline-offset: 6px;';
  assert.ok(html.includes(rule), 'the plants match the page');
  // The check's teeth: the clip as it was (the line before task 24), and the other ways to round the canvas.
  for (const [bad, name] of [
    [rule.replace('outline: 1px', 'overflow: hidden; outline: 1px'), '.screen: overflow'],
    [rule.replace('{', '{ -webkit-clip-path: inset(0 round 22px / 14px); clip-path: inset(0 round 22px / 14px);'), '.screen: clip-path or mask'],
    [`${rule}\n.screen:focus { overflow: clip; }`, '.screen:focus: overflow'],
    ['#game { display: block; border-radius: inherit; }', '#game: border-radius'],
    ['.stage canvas { -webkit-mask-image: none; }', 'canvas: clip-path or mask'],
  ]) assert.deepStrictEqual(canvasClips(html.replace(rule, bad)).slice(0, 1), [name], bad);
  assert.deepStrictEqual(canvasClips(`<style>${rule} }\n.screens { overflow: hidden; } #game { border-radius: 0; }\n</style>`), [], 'look-alikes pass');

  assert.deepStrictEqual(canvasClips(html), []);
  assert.match(html, /\.screen \{[^}]*border-radius: 22px \/ 14px;/, 'rounded at laptop width');
  assert.match(html, /@media \(max-width: 699px\) \{[^@]*\.screen \{ border-radius: 0; outline: 0; \}/, 'square under 700 px');
});
