// Browser side: reads the game state to draw it, and feeds it keys. No game rules here.
(function () {
  'use strict';
  const G = window.VectorRunner;
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const GROUND_Y = 200; // canvas y of the ground line
  const RUNNER_X = 120; // the runner stays here on screen; the world scrolls

  const state = G.createGame(Date.now());
  let jumpPressed = false;

  addEventListener('keydown', (e) => {
    if (e.code === 'Space') {
      e.preventDefault(); // don't scroll the page
      jumpPressed = true;
    }
  });

  function draw() {
    ctx.fillStyle = '#f4f1ea';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.strokeStyle = '#2b2d42';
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

    // The runner: a rounded block that leans forward and bobs while it runs.
    const bob = state.onGround ? Math.abs(Math.sin(state.time * 18)) * 3 : 0;
    ctx.save();
    ctx.translate(RUNNER_X, GROUND_Y - state.y - bob);
    ctx.rotate(state.onGround ? 0.08 : -0.15);
    ctx.fillStyle = '#ef233c';
    ctx.beginPath();
    ctx.roundRect(-16, -40, 32, 40, 8);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(7, -28, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  let last = performance.now();
  function frame(now) {
    G.step(state, (now - last) / 1000, { jump: jumpPressed });
    jumpPressed = false;
    last = now;
    draw();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
