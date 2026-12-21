import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import BrandMark from '../components/BrandMark.jsx';
import ThemeToggle from '../components/ThemeToggle.jsx';

/* 15 cols x 5 rows — bricks literally spell 4 0 4 */
const PATTERN = [
  '100100111001001',
  '100100101001001',
  '111100101001111',
  '000100101000001',
  '000100111000001',
];

const OVERLAY_COPY = {
  idle: {
    title: 'Token 404',
    note: 'Drag on screen, move your mouse, or use arrow keys to bounce the ball.',
    btn: 'Start game',
  },
  won: {
    title: 'Board cleared',
    note: 'Every 404 brick is gone. Head back whenever you are ready.',
    btn: 'Play again',
  },
  lost: {
    title: 'Out of slips',
    note: 'No problem — reset the board for another round.',
    btn: 'Try again',
  },
};

export default function NotFoundPage({ theme, onToggleTheme }) {
  const navigate = useNavigate();
  const wrapRef = useRef(null);
  const canvasRef = useRef(null);
  const themeRef = useRef(theme);
  const controllerRef = useRef(null);

  const [mode, setMode] = useState('idle'); // idle | playing | won | lost
  const [bricksLeft, setBricksLeft] = useState(0);
  const [lives, setLives] = useState(3);

  useEffect(() => {
    themeRef.current = theme;
    controllerRef.current?.draw?.();
  }, [theme]);

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let W = 640;
    let H = 360;
    let currentMode = 'idle';
    let currentLives = 3;
    let bricks = [];
    let particles = [];
    const paddle = { w: 104, h: 12, x: 268, y: 332 };
    const ball = { x: 320, y: 318, r: 7, vx: 4.1, vy: -4.6 };
    const keys = { left: false, right: false };
    let rafId = null;

    function syncBricksCount() {
      let left = 0;
      for (let i = 0; i < bricks.length; i += 1) {
        if (bricks[i].alive) left += 1;
      }
      setBricksLeft(left);
    }

    function buildBricks() {
      bricks = [];
      const rows = PATTERN.length;
      const cols = PATTERN[0].length;
      const padX = Math.max(18, W * 0.07);
      const padTop = Math.max(28, H * 0.13);
      const gap = Math.max(3, Math.round(W * 0.008));
      const brickW = (W - padX * 2 - gap * (cols - 1)) / cols;
      const brickH = Math.max(12, Math.min(26, (H * 0.34) / rows));

      for (let r = 0; r < rows; r += 1) {
        for (let c = 0; c < cols; c += 1) {
          if (PATTERN[r][c] === '1') {
            const tone = c >= 6 && c <= 8 ? 'orange' : c < 5 ? 'blue' : 'sand';
            bricks.push({
              x: padX + c * (brickW + gap),
              y: padTop + r * (brickH + gap),
              w: brickW,
              h: brickH,
              alive: true,
              tone,
            });
          }
        }
      }
      syncBricksCount();
    }

    function resetBallAndPaddle() {
      paddle.w = Math.max(76, Math.min(126, W * 0.2));
      paddle.h = Math.max(10, Math.min(13, H * 0.032));
      paddle.x = (W - paddle.w) / 2;
      paddle.y = H - Math.max(24, H * 0.075);

      ball.r = Math.max(6, Math.min(8, W * 0.012));
      ball.x = paddle.x + paddle.w / 2;
      ball.y = paddle.y - ball.r - 2;
      const speedBase = Math.max(3.6, Math.min(5.2, H * 0.013));
      ball.vx = (Math.random() > 0.5 ? 1 : -1) * speedBase * 0.85;
      ball.vy = -speedBase;
    }

    function draw() {
      const dark = themeRef.current === 'dark';
      ctx.fillStyle = dark ? '#0A151E' : '#050E14';
      ctx.fillRect(0, 0, W, H);

      for (let i = 0; i < bricks.length; i += 1) {
        const b = bricks[i];
        if (!b.alive) continue;
        ctx.fillStyle = b.tone === 'orange' ? '#EF8557' : b.tone === 'blue' ? '#226192' : '#EAE6DE';
        const r = 3;
        ctx.beginPath();
        ctx.moveTo(b.x + r, b.y);
        ctx.arcTo(b.x + b.w, b.y, b.x + b.w, b.y + b.h, r);
        ctx.arcTo(b.x + b.w, b.y + b.h, b.x, b.y + b.h, r);
        ctx.arcTo(b.x, b.y + b.h, b.x, b.y, r);
        ctx.arcTo(b.x, b.y, b.x + b.w, b.y, r);
        ctx.closePath();
        ctx.fill();
      }

      for (let p = 0; p < particles.length; p += 1) {
        const pt = particles[p];
        ctx.globalAlpha = Math.max(0, pt.life / 22);
        ctx.fillStyle = pt.color;
        ctx.fillRect(pt.x - 2, pt.y - 2, 4, 4);
      }
      ctx.globalAlpha = 1;

      ctx.fillStyle = '#EAE6DE';
      const pr = 5;
      ctx.beginPath();
      ctx.moveTo(paddle.x + pr, paddle.y);
      ctx.arcTo(paddle.x + paddle.w, paddle.y, paddle.x + paddle.w, paddle.y + paddle.h, pr);
      ctx.arcTo(paddle.x + paddle.w, paddle.y + paddle.h, paddle.x, paddle.y + paddle.h, pr);
      ctx.arcTo(paddle.x, paddle.y + paddle.h, paddle.x, paddle.y, pr);
      ctx.arcTo(paddle.x, paddle.y, paddle.x + paddle.w, paddle.y, pr);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#EF8557';
      ctx.beginPath();
      ctx.arc(ball.x, ball.y, ball.r, 0, Math.PI * 2);
      ctx.fill();
    }

    function spawnBurst(x, y, color) {
      for (let i = 0; i < 6; i += 1) {
        particles.push({
          x,
          y,
          vx: (Math.random() - 0.5) * 4.5,
          vy: (Math.random() - 0.5) * 4.5,
          life: 22,
          color,
        });
      }
    }

    function loop() {
      rafId = null;
      if (currentMode !== 'playing' || document.hidden) return;

      const moveSpeed = Math.max(5.5, W * 0.011);
      if (keys.left) paddle.x = Math.max(0, paddle.x - moveSpeed);
      if (keys.right) paddle.x = Math.min(W - paddle.w, paddle.x + moveSpeed);

      ball.x += ball.vx;
      ball.y += ball.vy;

      if (ball.x - ball.r < 0) {
        ball.x = ball.r;
        ball.vx = Math.abs(ball.vx);
      }
      if (ball.x + ball.r > W) {
        ball.x = W - ball.r;
        ball.vx = -Math.abs(ball.vx);
      }
      if (ball.y - ball.r < 0) {
        ball.y = ball.r;
        ball.vy = Math.abs(ball.vy);
      }

      if (
        ball.vy > 0 &&
        ball.y + ball.r >= paddle.y &&
        ball.y - ball.r <= paddle.y + paddle.h &&
        ball.x >= paddle.x - 4 &&
        ball.x <= paddle.x + paddle.w + 4
      ) {
        const hit = (ball.x - (paddle.x + paddle.w / 2)) / (paddle.w / 2);
        const speed = Math.hypot(ball.vx, ball.vy);
        const angle = hit * (Math.PI / 3);
        ball.vx = speed * Math.sin(angle);
        ball.vy = -Math.abs(speed * Math.cos(angle));
        ball.y = paddle.y - ball.r - 1;
      }

      let aliveCount = 0;
      for (let i = 0; i < bricks.length; i += 1) {
        const b = bricks[i];
        if (!b.alive) continue;
        aliveCount += 1;
        if (
          ball.x + ball.r > b.x &&
          ball.x - ball.r < b.x + b.w &&
          ball.y + ball.r > b.y &&
          ball.y - ball.r < b.y + b.h
        ) {
          b.alive = false;
          aliveCount -= 1;
          const color = b.tone === 'orange' ? '#EF8557' : b.tone === 'blue' ? '#7DB3DE' : '#EAE6DE';
          spawnBurst(b.x + b.w / 2, b.y + b.h / 2, color);
          ball.vy = -ball.vy;
          setBricksLeft(aliveCount);
          break;
        }
      }

      if (aliveCount === 0) {
        currentMode = 'won';
        setMode('won');
        draw();
        return;
      }

      if (ball.y - ball.r > H) {
        currentLives -= 1;
        setLives(currentLives);
        if (currentLives <= 0) {
          currentMode = 'lost';
          setMode('lost');
          draw();
          return;
        }
        resetBallAndPaddle();
      }

      for (let p = particles.length - 1; p >= 0; p -= 1) {
        particles[p].x += particles[p].vx;
        particles[p].y += particles[p].vy;
        particles[p].life -= 1;
        if (particles[p].life <= 0) particles.splice(p, 1);
      }

      draw();
      rafId = window.requestAnimationFrame(loop);
    }

    function resize() {
      const rect = wrap.getBoundingClientRect();
      W = Math.max(260, Math.round(rect.width));
      H = Math.max(240, Math.round(rect.height));
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      if (currentMode === 'idle') {
        buildBricks();
        resetBallAndPaddle();
      } else {
        const prevAlive = bricks.map((b) => b.alive);
        buildBricks();
        for (let i = 0; i < bricks.length && i < prevAlive.length; i += 1) {
          bricks[i].alive = prevAlive[i];
        }
        paddle.w = Math.max(76, Math.min(126, W * 0.2));
        paddle.y = H - Math.max(24, H * 0.075);
        paddle.x = Math.max(0, Math.min(W - paddle.w, paddle.x));
        ball.x = Math.max(ball.r, Math.min(W - ball.r, ball.x));
        ball.y = Math.max(ball.r, Math.min(H - ball.r, ball.y));
        syncBricksCount();
      }
      draw();
    }

    function startGame() {
      if (currentMode === 'won' || currentMode === 'lost') {
        currentLives = 3;
        setLives(3);
        buildBricks();
      }
      resetBallAndPaddle();
      particles = [];
      currentMode = 'playing';
      setMode('playing');
      if (!rafId) rafId = window.requestAnimationFrame(loop);
    }

    function resetAll() {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      currentLives = 3;
      setLives(3);
      particles = [];
      currentMode = 'idle';
      setMode('idle');
      buildBricks();
      resetBallAndPaddle();
      draw();
    }

    function movePaddleToClientX(clientX) {
      const r = canvas.getBoundingClientRect();
      const relX = clientX - r.left;
      paddle.x = Math.max(0, Math.min(W - paddle.w, relX - paddle.w / 2));
      if (currentMode === 'idle') {
        ball.x = paddle.x + paddle.w / 2;
        draw();
      }
    }

    function onPointerMove(e) {
      if (e.pointerType === 'touch' && e.buttons === 0 && currentMode !== 'playing') return;
      movePaddleToClientX(e.clientX);
    }
    function onPointerDown(e) {
      movePaddleToClientX(e.clientX);
    }
    function onKeyDown(e) {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') keys.left = true;
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') keys.right = true;
      if (e.key === ' ' && currentMode !== 'playing') {
        e.preventDefault();
        startGame();
      }
    }
    function onKeyUp(e) {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') keys.left = false;
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') keys.right = false;
    }
    function onVisibilityChange() {
      if (!document.hidden && currentMode === 'playing' && !rafId) {
        rafId = window.requestAnimationFrame(loop);
      }
    }

    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('keyup', onKeyUp);
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('resize', resize);

    controllerRef.current = { startGame, resetAll, draw };
    resize();

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('keyup', onKeyUp);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('resize', resize);
      controllerRef.current = null;
    };
  }, []);

  function handleGoBack() {
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate('/');
    }
  }

  const copy = OVERLAY_COPY[mode];

  return (
    <div className="nf-shell">
      <header className="auth-topbar">
        <Link to="/" style={{ color: 'inherit' }} data-ring>
          <BrandMark label="Walk-in Queue" />
        </Link>
        <ThemeToggle theme={theme} onToggle={onToggleTheme} />
      </header>

      <main className="nf-main">
        <div className="nf-head">
          <div>
            <h1 className="nf-title">Page not found.</h1>
            <p className="meta-quiet" style={{ fontSize: 16, marginTop: 6 }}>
              This counter link expired or does not exist.
            </p>
          </div>
          <span className="meta-quiet mono" style={{ fontSize: 15, fontWeight: 600 }}>
            <strong style={{ color: 'var(--ink)' }}>{bricksLeft}</strong> bricks ·{' '}
            <strong style={{ color: 'var(--ink)' }}>{lives}</strong> slips
          </span>
        </div>

        <section className="nf-arena" aria-label="Playable 404 Brick Breaker game">
          <div className="nf-canvas-wrap" ref={wrapRef}>
            <canvas ref={canvasRef} />
            {copy && (
              <div className="nf-overlay">
                <h2
                  style={{
                    fontFamily: 'var(--font-display)',
                    fontSize: 20,
                    fontWeight: 800,
                    letterSpacing: '-0.02em',
                  }}
                >
                  {copy.title}
                </h2>
                <p style={{ fontSize: 14, color: '#C7D1DA', maxWidth: '36ch' }}>{copy.note}</p>
                <button
                  type="button"
                  className="btn btn-primary btn-lg"
                  onClick={() => controllerRef.current?.startGame?.()}
                  data-ring
                >
                  {copy.btn}
                </button>
              </div>
            )}
          </div>
        </section>

        <div className="nf-actions">
          <div className="btn-group" style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-primary btn-lg" onClick={handleGoBack} data-ring>
              Go back
            </button>
            <button
              type="button"
              className="btn btn-fill btn-lg"
              onClick={() => controllerRef.current?.resetAll?.()}
              data-ring
            >
              Reset board
            </button>
          </div>
          <span className="meta-quiet">Touch drag, mouse, or left / right keys</span>
        </div>
      </main>
    </div>
  );
}
