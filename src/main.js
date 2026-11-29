// Browser side: reads the game state to draw it, feeds it keys, and keeps the high score.
// No game rules here.
(function () {
  'use strict';
  const G = window.VectorRunner;
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const GROUND_Y = 200; // canvas y of the ground line
  const RUNNER_X = canvas.width - G.VIEW_AHEAD; // the runner stays here on screen; the world scrolls
  const INK = '#2b2d42';
  const PAPER = '#f4f1ea';
  const HIGH_KEY = 'vector-runner.high';
  const RESTART_DELAY = 400; // ms after a hit before a key restarts, so a late jump doesn't skip the score

  // Storage can be blocked (some browsers on file://, private windows): the game plays on without it.
  function loadHigh() {
    try { return Number(localStorage.getItem(HIGH_KEY)) || 0; } catch (e) { return 0; }
  }
  function saveHigh(v) {
    try { localStorage.setItem(HIGH_KEY, String(v)); } catch (e) { /* not kept this time */ }
  }

  let mode = 'start'; // 'start' | 'run' | 'over'
  let state = G.createGame(Date.now());
  let high = loadHigh();
  let overAt = 0;
  let input = { jump: false, swap: false };

  addEventListener('keydown', (e) => {
    const jumpKey = e.code === 'Space' || e.code === 'ArrowUp';
    const swapKey = e.code === 'ArrowDown';
    if (!jumpKey && !swapKey) return;
    e.preventDefault(); // don't scroll the page
    if (e.repeat) return; // one move per press, not one per auto-repeat
    if (mode === 'start') {
      if (jumpKey) mode = 'run';
    } else if (mode === 'over') {
      if (jumpKey && performance.now() - overAt > RESTART_DELAY) {
        state = G.createGame(Date.now());
        mode = 'run';
      }
    } else if (jumpKey) input.jump = true;
    else input.swap = true;
  });

  const pad = (n) => String(n).padStart(5, '0');

  function text(str, x, y, size, align) {
    ctx.font = `${size}px sans-serif`;
    ctx.textAlign = align || 'center';
    ctx.fillText(str, x, y);
  }

  function drawObstacle(o) {
    const sx = RUNNER_X + o.x - state.x;
    if (sx > canvas.width || sx + o.w < 0) return;
    ctx.lineWidth = 2;
    ctx.strokeStyle = INK;
    if (o.kind === 'rock') {
      ctx.fillStyle = '#8d99ae';
      ctx.beginPath();
      ctx.moveTo(sx, GROUND_Y);
      ctx.lineTo(sx + 6, GROUND_Y - o.h);
      ctx.lineTo(sx + o.w - 4, GROUND_Y - o.h + 6);
      ctx.lineTo(sx + o.w, GROUND_Y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      // A gate reaches the top of the canvas: too tall to jump. A half gate splits at o.h.
      const fill = (shade, top, bottom) => {
        ctx.fillStyle = shade === 'black' ? INK : '#fff';
        ctx.fillRect(sx, top, o.w, bottom - top);
        ctx.strokeRect(sx + 1, top + 1, o.w - 2, bottom - top - 1);
      };
      if (o.kind === 'gate') fill(o.shade, 0, GROUND_Y);
      else {
        fill(o.top, 0, GROUND_Y - o.h);
        fill(o.bottom, GROUND_Y - o.h, GROUND_Y);
      }
      if (o.close) { // the close-call ink flick: a brush stroke off the gate's top, and the bonus
        ctx.fillStyle = INK;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(sx + o.w, 40);
        ctx.quadraticCurveTo(sx + o.w + 24, 30, sx + o.w + 30, 8);
        ctx.stroke();
        text(`+${G.CLOSE_BONUS}`, sx + o.w + 34, 28, 14, 'left');
      }
    }
  }

  function draw() {
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, GROUND_Y);
    ctx.lineTo(canvas.width, GROUND_Y);
    ctx.stroke();

    ctx.fillStyle = '#8d99ae';
    for (const m of state.marks) {
      const sx = (((m - state.x) % G.MARK_SPAN) + G.MARK_SPAN) % G.MARK_SPAN;
      if (sx < canvas.width) ctx.fillRect(sx, GROUND_Y + 8, 10, 2);
    }

    for (const o of state.obstacles) drawObstacle(o);

    // The runner: a rounded block in its shade that leans forward and bobs while it runs.
    const bob = state.onGround && mode === 'run' ? Math.abs(Math.sin(state.time * 18)) * 3 : 0;
    const black = state.shade === 'black';
    ctx.save();
    ctx.translate(RUNNER_X, GROUND_Y - state.y - bob);
    ctx.rotate(state.onGround ? 0.08 : -0.15);
    ctx.fillStyle = black ? INK : '#fff';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-16, -40, 32, 40, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = black ? '#fff' : INK;
    ctx.beginPath();
    ctx.arc(7, -28, 4, 0, Math.PI * 2);
    ctx.fill();
    if (state.splash > 0) { // the swap's ink splash: no gate lets it through until it settles
      ctx.fillStyle = INK;
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + state.splash;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * 24, -20 + Math.sin(a) * 26, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();

    ctx.fillStyle = INK;
    text(`HI ${pad(high)}  ${pad(state.score)}`, canvas.width - 16, 28, 16, 'right');

    if (mode === 'start') {
      text('Vector Runner', canvas.width / 2, 80, 32);
      text('Space or Up: jump    Down: swap shade', canvas.width / 2, 116, 16);
      text('Rocks need a jump. A gate lets through only its own shade.', canvas.width / 2, 140, 14);
      text('Half gate: run through in its bottom shade, jump through in its top one.', canvas.width / 2, 158, 14);
      text('Press Space to start', canvas.width / 2, 186, 18);
    } else if (mode === 'over') {
      text('Game over', canvas.width / 2, 80, 32);
      text(`Score ${state.score}    High score ${high}`, canvas.width / 2, 116, 18);
      text('Press Space to run again', canvas.width / 2, 150, 16);
    }
  }

  let last = performance.now();
  function frame(now) {
    if (mode === 'run') {
      G.step(state, (now - last) / 1000, input);
      input = { jump: false, swap: false };
      if (state.over) {
        mode = 'over';
        overAt = now;
        if (state.score > high) {
          high = state.score;
          saveHigh(high);
        }
      }
    }
    last = now;
    draw();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
