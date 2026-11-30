// Browser side: reads the game state to draw it, feeds it keys and taps, plays its sounds, and keeps
// the mute setting. No game rules here. The page (screens.js) drives it through window.TwoToneGame:
// start(mode), retry(), stop(), the onStart and onOver callbacks, and best, each mode's best for the
// HUD, which the page keeps from its tables.
(function () {
  'use strict';
  const G = window.VectorRunner;
  const P = window.TwoTonePage;
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const surface = document.getElementById('screen'); // the lit screen around the canvas: taps land here
  const muteButton = document.getElementById('mute');
  const retryButton = document.getElementById('retry');
  const scoreText = document.getElementById('p-score'); // the score and best in page type, on a phone
  const bestText = document.getElementById('p-best');
  // A phone: a canvas this narrow would draw the HUD under 14 CSS px, so the score is page type there.
  const phone = matchMedia('(pointer: coarse)');
  const GROUND_Y = 200; // canvas y of the ground line
  const RUNNER_X = canvas.width - G.VIEW_AHEAD; // the runner stays here on screen; the world scrolls
  const INK = '#000'; // Two-Tone is pure black and pure white, no grey
  const PAPER = '#fff';
  const MODE_KEY = 'vector-runner.mode'; // the last mode played
  const MUTE_KEY = 'vector-runner.muted';
  const RESTART_DELAY = 400; // ms after a hit before a key restarts, so a late jump doesn't skip the score

  // Storage can be blocked (some browsers on file://, private windows): the game plays on without it.
  function load(key) {
    try { return localStorage.getItem(key); } catch (e) { return null; }
  }
  function save(key, v) {
    try { localStorage.setItem(key, String(v)); } catch (e) { /* not kept this time */ }
  }

  // Sound: short tones and noise made here with Web Audio, no files. Browsers only allow audio
  // after a user gesture, so the context is made on the first key or click.
  let audio = null;
  let noiseBuffer = null;
  let muted = load(MUTE_KEY) === 'true';

  function startAudio() {
    if (audio) return;
    try {
      audio = new (window.AudioContext || window.webkitAudioContext)();
      noiseBuffer = audio.createBuffer(1, audio.sampleRate, audio.sampleRate); // 1 s of white noise
      const d = noiseBuffer.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    } catch (e) {
      audio = null; // no Web Audio here: the game plays silent
    }
  }

  // A gain that rises to `vol` over `attack` s and dies away by `dur` s after `at`.
  function envelope(at, attack, dur, vol) {
    const g = audio.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(vol, at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    g.connect(audio.destination);
    return g;
  }

  function tone(type, freq, at, dur, vol) {
    const o = audio.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, at);
    o.connect(envelope(at, 0.005, dur, vol));
    o.start(at);
    o.stop(at + dur);
  }

  // Filtered noise; the filter's centre slides from `from` to `to` Hz.
  function noise(filter, from, to, at, attack, dur, vol) {
    const src = audio.createBufferSource();
    src.buffer = noiseBuffer;
    const f = audio.createBiquadFilter();
    f.type = filter;
    f.frequency.setValueAtTime(from, at);
    f.frequency.exponentialRampToValueAtTime(to, at + dur);
    src.connect(f); // not chained: connect() may return undefined in some browsers
    f.connect(envelope(at, attack, dur, vol));
    src.start(at, Math.random() * 0.5);
    src.stop(at + dur);
  }

  const SOUNDS = {
    jump: (t) => noise('highpass', 3000, 2500, t, 0.002, 0.03, 0.5), // a dry click
    swap: (t, shade) => { // a two-note toggle: low for black, high for white
      const [a, b] = shade === 'black' ? [330, 220] : [440, 660];
      tone('triangle', a, t, 0.07, 0.25);
      tone('triangle', b, t + 0.07, 0.09, 0.25);
    },
    hit: (t) => { // a short scratchy burst
      noise('bandpass', 1400, 300, t, 0.003, 0.3, 0.6);
      tone('sawtooth', 110, t, 0.15, 0.12);
    },
    milestone: (t) => noise('bandpass', 500, 3500, t, 0.12, 0.35, 0.3), // a soft brush-swish
  };

  // Wakes a suspended context. A browser that can't start audio (no output device) rejects the
  // resume, or throws: that means silence, not an error on the page.
  function wake() {
    if (audio && audio.state === 'suspended') new Promise((r) => r(audio.resume())).catch(() => {});
  }

  function play(name) {
    if (muted || !audio) return;
    try {
      wake();
      SOUNDS[name](audio.currentTime + 0.01, state.shade);
    } catch (e) {
      // a sound failure means silence, as in startAudio(), never a frozen frame loop
    }
  }

  function setMuted(m) {
    muted = m;
    save(MUTE_KEY, m);
    muteButton.textContent = m ? 'Sound off' : 'Sound on';
    muteButton.setAttribute('aria-pressed', String(m));
  }
  setMuted(muted);
  muteButton.addEventListener('click', () => {
    startAudio();
    setMuted(!muted);
  });

  let phase = 'idle'; // 'idle' (off the Play screen) | 'run' | 'over'
  const saved = load(MODE_KEY);
  let state = G.createGame(Date.now(), G.MODES.includes(saved) ? saved : 'normal');
  let overAt = 0;
  let input = { jump: false, swap: false };

  const game = { start, retry, stop, onStart: null, onOver: null, best: { normal: 0, rush: 0 }, GUARD: RESTART_DELAY };
  window.TwoToneGame = game;

  function begin(mode) {
    startAudio();
    state = G.createGame(Date.now(), mode);
    save(MODE_KEY, state.mode);
    input = { jump: false, swap: false };
    phase = 'run';
    if (game.onStart) game.onStart(state.mode);
  }

  // A run ends by a hit, or by leaving Play mid-run; either way the page scores it.
  function end(now) {
    state.over = true;
    overAt = now;
  }

  function start(mode) {
    begin(G.MODES.includes(mode) ? mode : 'normal');
  }

  // Another run of the same mode, at once, but not within RESTART_DELAY of the hit: a jump pressed
  // late would otherwise skip the score. at: when the press began (a click lands on its release).
  // Returns whether it started.
  function retry(at = performance.now()) {
    if (phase !== 'over' || at - overAt <= RESTART_DELAY) return false;
    begin(state.mode);
    return true;
  }

  // Off the Play screen: keys and taps go back to the page. Returns the state of a run this ended,
  // for the page to score, or null when no run was under way.
  function stop() {
    const ran = phase === 'run';
    if (ran) end(performance.now());
    phase = 'idle';
    return ran ? state : null;
  }

  // Controls the page's keys belong to: Space presses a focused button, and a text field types M.
  const isControl = (t) => !!(t && t.closest && t.closest('button, a, input, select, textarea'));
  const isTyping = (t) => !!(t && t.closest && t.closest('input, select, textarea'));

  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return; // browser and system shortcuts
    if (e.code === 'KeyM') {
      if (isTyping(e.target) || e.defaultPrevented) return; // typed, or taken by the page (initials)
      if (!e.repeat) {
        startAudio();
        setMuted(!muted);
      }
      return;
    }
    const jumpKey = e.code === 'Space' || e.code === 'ArrowUp';
    const swapKey = e.code === 'ArrowDown';
    // Space on the focused Retry is taken here, on the press: the button would click on the release,
    // so a late jump held past the guard would skip the score.
    const onRetry = phase === 'over' && e.target === retryButton;
    if (phase === 'idle' || (!jumpKey && !swapKey) || (e.code === 'Space' && !onRetry && isControl(e.target))) return;
    e.preventDefault(); // don't scroll the page
    if (e.repeat) return; // one move per press, not one per auto-repeat
    startAudio();
    if (phase === 'run') input[jumpKey ? 'jump' : 'swap'] = true;
    else if (jumpKey) retry();
  });
  // Nor a release: some browsers click a button on Space's keyup even when its keydown was prevented.
  addEventListener('keyup', (e) => {
    if (e.code === 'Space' && phase === 'over' && e.target === retryButton) e.preventDefault();
  });

  // Touch (the owner's pick): on the lit screen, a tap on its left half jumps and on its right half
  // swaps; on a phone in portrait the Jump and Swap pads under it do the same. After a run a tap on
  // either runs again. Taps anywhere else belong to the page. move(touch) names the touch's move.
  function touched(e, move) {
    if (phase === 'idle') return;
    e.preventDefault(); // no scroll, zoom or mouse click (and so no 300 ms wait) from this touch
    startAudio();
    for (const t of e.changedTouches) {
      if (phase === 'run') input[move(t)] = true;
      else retry();
    }
  }
  surface.addEventListener('touchstart', (e) => {
    const r = surface.getBoundingClientRect();
    touched(e, (t) => (t.clientX >= r.left + r.width / 2 ? 'swap' : 'jump'));
  }, { passive: false });
  // Each pad listens for its own touches, so two thumbs down at once make both moves.
  for (const move of ['jump', 'swap']) {
    document.getElementById('pad-' + move).addEventListener('touchstart', (e) => touched(e, () => move), { passive: false });
  }
  // Phones unlock audio on touchend, not touchstart.
  addEventListener('touchend', () => {
    startAudio();
    wake();
  });

  const pad = (n) => String(n).padStart(5, '0');

  function text(str, x, y, size, align, weight) {
    ctx.font = `${weight ? weight + ' ' : ''}${size}px sans-serif`;
    ctx.textAlign = align || 'center';
    ctx.fillText(str, x, y);
  }

  // A paper card with an ink edge, so text stays readable over a black gate.
  function panel(x, y, w, h) {
    ctx.fillStyle = PAPER;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, w, h, 8);
    else ctx.rect(x, y, w, h); // older Safari/Chrome/Firefox lack roundRect: square corners, same card
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = INK;
  }

  // Reduced motion (the device's setting or the page's, set on <html> by screens.js): a flicker gate
  // is drawn hatched, not blinking, until it settles on its shade, and gets no settle seam: the hatch
  // turning plain is its settle. In full motion drawObstacle draws the seam from the settle on.
  const reduced = () => document.documentElement.dataset.motion === 'reduced';
  function hatched(sx, w) {
    ctx.fillStyle = PAPER;
    ctx.fillRect(sx, 0, w, GROUND_Y);
    ctx.strokeRect(sx + 1.5, 1.5, w - 3, GROUND_Y - 3);
    ctx.save();
    ctx.beginPath();
    ctx.rect(sx, 0, w, GROUND_Y);
    ctx.clip();
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let y = -w; y < GROUND_Y; y += 10) {
      ctx.moveTo(sx, y + w);
      ctx.lineTo(sx + w, y);
    }
    ctx.stroke();
    ctx.restore();
  }

  function drawObstacle(o) {
    const sx = RUNNER_X + o.x - state.x;
    if (sx > canvas.width || sx + o.w < 0) return;
    ctx.strokeStyle = INK;
    if (o.kind === 'rock') { // a hatched rock, white with an ink edge
      ctx.lineWidth = 3;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(sx, GROUND_Y);
      ctx.lineTo(sx + 6, GROUND_Y - o.h);
      ctx.lineTo(sx + o.w - 4, GROUND_Y - o.h + 6);
      ctx.lineTo(sx + o.w, GROUND_Y);
      ctx.closePath();
      ctx.fillStyle = PAPER;
      ctx.fill();
      ctx.stroke();
      ctx.save();
      ctx.clip(); // hatch inside the outline
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let i = -o.h; i < o.w; i += 7) {
        ctx.moveTo(sx + i, GROUND_Y);
        ctx.lineTo(sx + i + o.h * 0.7, GROUND_Y - o.h);
      }
      ctx.stroke();
      ctx.restore();
    } else {
      // A gate reaches the top of the canvas: too tall to jump. A half gate splits at o.h.
      ctx.lineWidth = 3;
      const fill = (shade, top, bottom) => {
        ctx.fillStyle = shade === 'black' ? INK : PAPER;
        ctx.fillRect(sx, top, o.w, bottom - top);
        if (shade === 'white') ctx.strokeRect(sx + 1.5, top + 1.5, o.w - 3, bottom - top - 3);
      };
      if (o.kind === 'gate' && reduced() && G.blinking(state, o)) hatched(sx, o.w);
      else if (o.kind === 'gate') {
        // A flicker gate blinks, then settles. In full motion the settle seam marks it, for either shade:
        // a 4 px rule down the gate's middle in the other tone, from the settle on (not a pulse).
        fill(G.shownShade(state, o), 0, GROUND_Y);
        if (o.flicker && !reduced() && !G.blinking(state, o)) {
          ctx.fillStyle = o.shade === 'black' ? PAPER : INK;
          ctx.fillRect(sx + (o.w - 4) / 2, 0, 4, GROUND_Y);
        }
      } else {
        fill(o.top, 0, GROUND_Y - o.h);
        fill(o.bottom, GROUND_Y - o.h, GROUND_Y);
      }
      if (o.close) { // the close-call ink flick: a brush stroke off the gate's top, the bonus and its multiplier
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(sx + o.w, 40);
        ctx.quadraticCurveTo(sx + o.w + 24, 30, sx + o.w + 30, 8);
        ctx.stroke();
        ctx.lineCap = 'butt';
        ctx.fillStyle = INK;
        // 14 CSS px or more on a phone, where the canvas is drawn smaller than its 800 px
        const size = phone.matches && canvas.clientWidth ? Math.max(14, (14 * canvas.width) / canvas.clientWidth) : 14;
        text(`+${G.CLOSE_BONUS * o.mult} x${o.mult}`, sx + o.w + 34, Math.max(28, size + 6), size, 'left', 'bold');
      }
    }
  }

  // The ink-blot: a round splash of ink with two eyes, in its shade, that wobbles as it runs.
  function drawRunner() {
    const running = state.onGround && phase === 'run';
    const wob = running ? Math.sin(state.time * 20) * 0.07 : 0;
    const black = state.shade === 'black';
    ctx.save();
    ctx.translate(RUNNER_X, GROUND_Y - state.y - 19);
    ctx.scale(0.75 * (1 + wob), 0.75 * (1 - wob) * (state.onGround ? 1 : 1.08));
    ctx.beginPath();
    ctx.moveTo(-20, 4);
    ctx.bezierCurveTo(-24, -14, -10, -26, 4, -22);
    ctx.bezierCurveTo(18, -26, 26, -10, 21, 4);
    ctx.bezierCurveTo(24, 16, 10, 24, -2, 22);
    ctx.bezierCurveTo(-16, 26, -26, 16, -20, 4);
    ctx.closePath();
    ctx.lineJoin = 'round';
    ctx.lineWidth = 4;
    if (black) { // a paper edge, so the black blot still shows inside a black gate
      ctx.strokeStyle = PAPER;
      ctx.stroke();
      ctx.fillStyle = INK;
      ctx.fill();
    } else {
      ctx.fillStyle = PAPER;
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.stroke();
    }
    ctx.fillStyle = black ? PAPER : INK;
    for (const ex of [5, 14]) {
      ctx.beginPath();
      ctx.arc(ex, -6, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    // Ink drops flung behind it as it runs.
    ctx.fillStyle = INK;
    ctx.strokeStyle = PAPER;
    ctx.lineWidth = 1.5;
    const drip = running ? (state.time * 4) % 1 : 0.5;
    for (const [dx, dy, r] of [[-26, 18, 3], [-34, 12, 2]]) {
      ctx.beginPath();
      ctx.arc(dx - drip * 10, dy - Math.sin(drip * Math.PI) * 6, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    if (state.splash > 0) { // the swap's ink splash: no gate lets it through until it settles
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + state.splash;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * 32, Math.sin(a) * 34, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function draw() {
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // The horizon: one brush stroke that swells and thins along the world.
    ctx.fillStyle = INK;
    ctx.beginPath();
    for (let sx = 0; sx <= canvas.width; sx += 20) ctx.lineTo(sx, GROUND_Y - 1.5);
    for (let sx = canvas.width; sx >= 0; sx -= 20) {
      ctx.lineTo(sx, GROUND_Y + 1.5 + 1.5 * Math.sin((sx + state.x) * 0.013));
    }
    ctx.fill();

    // Ink strokes on the paper below the line.
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (const m of state.marks) {
      const sx = (((m - state.x) % G.MARK_SPAN) + G.MARK_SPAN) % G.MARK_SPAN;
      if (sx > canvas.width) continue;
      const y = GROUND_Y + 10 + ((m * 7) % 24);
      ctx.moveTo(sx, y);
      ctx.lineTo(sx + 8 + (m % 30), y);
    }
    ctx.stroke();

    for (const o of state.obstacles) drawObstacle(o);
    drawRunner();

    if (!phone.matches) {
      panel(canvas.width - 172, 8, 164, 28);
      text(`HI ${pad(game.best[state.mode])}  ${pad(state.score)}`, canvas.width - 16, 28, 16, 'right', 'bold');
    }
    cutCorners();
  }

  // The page-type score on a phone, written only when it changes.
  let tallied = '';
  function tally() {
    const best = game.best[state.mode];
    if (tallied === `${state.score} ${best}`) return;
    tallied = `${state.score} ${best}`;
    scoreText.textContent = P.number(state.score);
    bestText.textContent = P.number(best);
  }

  // The lit screen's rounded corners (its border-radius), cut out of the picture so the page around
  // shows through. The page doesn't clip the canvas: an elliptical clip costs a mask layer that a
  // software compositor redraws every frame.
  let corners = null; // [rx, ry] in canvas pixels; null until measured on a shown canvas
  addEventListener('resize', () => { corners = null; });
  function cutCorners() {
    if (!corners) {
      if (!canvas.clientWidth) return;
      const [x, y = x] = getComputedStyle(surface).borderTopLeftRadius.split(' ').map(parseFloat);
      corners = [x * canvas.width / canvas.clientWidth, y * canvas.height / canvas.clientHeight];
    }
    const [rx, ry] = corners;
    if (!rx || !ry) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath();
    // each corner: from the canvas's corner point, along the quarter ellipse, and back
    for (const [px, py, cx, cy, from] of [[0, 0, rx, ry, Math.PI], [w, 0, w - rx, ry, -Math.PI / 2],
      [w, h, w - rx, h - ry, 0], [0, h, rx, h - ry, Math.PI / 2]]) {
      ctx.moveTo(px, py);
      ctx.ellipse(cx, cy, rx, ry, 0, from, from + Math.PI / 2);
      ctx.closePath();
    }
    ctx.fill();
    ctx.restore();
  }

  let last = performance.now();
  function frame(now) {
    if (phase === 'run') {
      const before = { ...state };
      G.step(state, (now - last) / 1000, input);
      input = { jump: false, swap: false };
      for (const c of G.cues(before, state)) play(c);
      if (state.over) {
        end(now);
        phase = 'over';
        if (game.onOver) game.onOver(state);
        overAt = performance.now(); // the guard runs from when the card is up, not from the hit frame's start
      }
    }
    last = now;
    if (phone.matches) tally(); // even on the frame a run ends and leaves Play for the initials
    if (phase !== 'idle') draw(); // off Play the canvas is hidden
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
