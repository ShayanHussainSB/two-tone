// Browser side: reads the game state to draw it, feeds it keys, plays its sounds, and keeps the
// high score and the mute setting. No game rules here.
(function () {
  'use strict';
  const G = window.VectorRunner;
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const muteButton = document.getElementById('mute');
  const GROUND_Y = 200; // canvas y of the ground line
  const RUNNER_X = canvas.width - G.VIEW_AHEAD; // the runner stays here on screen; the world scrolls
  const INK = '#000'; // Two-Tone is pure black and pure white, no grey
  const PAPER = '#fff';
  const HIGH_KEY = 'vector-runner.high';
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

  function play(name) {
    if (muted || !audio) return;
    try {
      if (audio.state === 'suspended') audio.resume();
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
  muteButton.addEventListener('mousedown', (e) => e.preventDefault()); // keep focus off it, so Space stays a jump
  muteButton.addEventListener('click', () => {
    startAudio();
    setMuted(!muted);
  });

  let mode = 'start'; // 'start' | 'run' | 'over'
  let state = G.createGame(Date.now());
  let high = Number(load(HIGH_KEY)) || 0;
  let overAt = 0;
  let input = { jump: false, swap: false };

  // One move from a key or a tap. Before and after a run, a jump starts it.
  function press(move) {
    startAudio();
    if (mode === 'start') {
      if (move === 'jump') mode = 'run';
    } else if (mode === 'over') {
      if (move === 'jump' && performance.now() - overAt > RESTART_DELAY) {
        state = G.createGame(Date.now());
        mode = 'run';
      }
    } else input[move] = true;
  }

  addEventListener('keydown', (e) => {
    const jumpKey = e.code === 'Space' || e.code === 'ArrowUp';
    const swapKey = e.code === 'ArrowDown';
    const muteKey = e.code === 'KeyM';
    if (!jumpKey && !swapKey && !muteKey) return;
    e.preventDefault(); // don't scroll the page
    if (e.repeat) return; // one move per press, not one per auto-repeat
    if (muteKey) {
      startAudio();
      setMuted(!muted);
    } else press(jumpKey ? 'jump' : 'swap');
  });

  // Touch (the owner's pick): a tap on the left half of the screen jumps, on the right half swaps.
  // Any tap starts or restarts a run. A tap on the mute button is left to the button.
  let touchUI = matchMedia('(pointer: coarse)').matches; // show tap hints instead of keys
  addEventListener('touchstart', (e) => {
    if (e.target === muteButton) return;
    e.preventDefault(); // no scroll, zoom or mouse click from this touch
    touchUI = true;
    for (const t of e.changedTouches) press(mode === 'run' && t.clientX >= innerWidth / 2 ? 'swap' : 'jump');
  }, { passive: false });
  // Phones unlock audio on touchend, not touchstart.
  addEventListener('touchend', () => {
    startAudio();
    if (audio && audio.state === 'suspended') audio.resume();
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
      if (o.kind === 'gate') fill(o.shade, 0, GROUND_Y);
      else {
        fill(o.top, 0, GROUND_Y - o.h);
        fill(o.bottom, GROUND_Y - o.h, GROUND_Y);
      }
      if (o.close) { // the close-call ink flick: a brush stroke off the gate's top, and the bonus
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(sx + o.w, 40);
        ctx.quadraticCurveTo(sx + o.w + 24, 30, sx + o.w + 30, 8);
        ctx.stroke();
        ctx.lineCap = 'butt';
        ctx.fillStyle = INK;
        text(`+${G.CLOSE_BONUS}`, sx + o.w + 34, 28, 14, 'left', 'bold');
      }
    }
  }

  // The ink-blot: a round splash of ink with two eyes, in its shade, that wobbles as it runs.
  function drawRunner() {
    const running = state.onGround && mode === 'run';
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

    panel(canvas.width - 172, 8, 164, 28);
    text(`HI ${pad(high)}  ${pad(state.score)}`, canvas.width - 16, 28, 16, 'right', 'bold');

    if (mode === 'start') {
      const cx = 470; // right of the runner, so it stays in view
      panel(cx - 290, 44, 580, 148);
      text('Two-Tone', cx, 82, 32, 'center', 'bold');
      if (touchUI) text('Tap left: jump    Tap right: swap shade', cx, 112, 18, 'center', 'bold');
      else text('Space or Up: jump    Down: swap shade    M: sound', cx, 112, 16);
      text('Rocks need a jump. A gate lets through only its own shade.', cx, 136, 14);
      text('Half gate: run through in its bottom shade, jump through in its top one.', cx, 154, 14);
      text(touchUI ? 'Tap to start' : 'Press Space to start', cx, 180, 18, 'center', 'bold');
    } else if (mode === 'over') {
      panel(220, 48, 360, 116);
      text('Game over', canvas.width / 2, 86, 32, 'center', 'bold');
      text(`Score ${state.score}    High score ${high}`, canvas.width / 2, 118, 18);
      text(touchUI ? 'Tap to run again' : 'Press Space to run again', canvas.width / 2, 148, 16);
    }
  }

  let last = performance.now();
  function frame(now) {
    if (mode === 'run') {
      const before = { ...state };
      G.step(state, (now - last) / 1000, input);
      input = { jump: false, swap: false };
      for (const c of G.cues(before, state)) play(c);
      if (state.over) {
        mode = 'over';
        overAt = now;
        if (state.score > high) {
          high = state.score;
          save(HIGH_KEY, high);
        }
      }
    }
    last = now;
    draw();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
