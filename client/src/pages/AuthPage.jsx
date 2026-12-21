import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Clock, Plus, QrCode, ShieldCheck } from 'lucide-react';
import { authApi, getAuthToken, saveAuthSession } from '../api/client.js';
import ArrowRelay from '../components/ArrowRelay.jsx';
import BrandMark from '../components/BrandMark.jsx';
import HealthBanner from '../components/HealthBanner.jsx';
import RollText from '../components/RollText.jsx';
import ThemeToggle from '../components/ThemeToggle.jsx';

function formatSampleTimer(totalSeconds) {
  const safe = Math.max(0, totalSeconds);
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export default function AuthPage({ theme, onToggleTheme }) {
  const navigate = useNavigate();
  const ticketRef = useRef(null);

  const [mode, setMode] = useState('login'); // login | register
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [quickJoinOpen, setQuickJoinOpen] = useState(false);
  const [quickSlug, setQuickSlug] = useState('');
  const [busy, setBusy] = useState(false);
  const [demoBusy, setDemoBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const [sampleSeconds, setSampleSeconds] = useState(258); // 04:18

  const alreadySignedIn = Boolean(getAuthToken());

  useEffect(() => {
    const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return undefined;

    const timer = window.setInterval(() => {
      if (document.hidden) return;
      setSampleSeconds((prev) => (prev <= 1 ? 299 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  function handleTicketMove(event) {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const el = ticketRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width - 0.5;
    const y = (event.clientY - rect.top) / rect.height - 0.5;
    el.style.transform = `perspective(900px) rotateX(${(-y * 6).toFixed(2)}deg) rotateY(${(x * 6).toFixed(2)}deg)`;
  }

  function handleTicketLeave() {
    if (ticketRef.current) ticketRef.current.style.transform = '';
  }

  async function handleDemoLogin() {
    setError('');
    setDemoBusy(true);
    try {
      const result = await authApi.demo();
      saveAuthSession({ token: result.token, user: result.user });
      navigate('/dashboard', { state: { initialSlug: result.queue?.slug } });
    } catch (err) {
      setError(err.message || 'Demo login failed.');
    } finally {
      setDemoBusy(false);
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      const result =
        mode === 'register'
          ? await authApi.register({ name, email, password })
          : await authApi.login({ email, password });
      saveAuthSession({ token: result.token, user: result.user });
      setSent(true);
      navigate('/dashboard');
    } catch (err) {
      setError(err.message || 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  }

  function handleQuickJoin(event) {
    event.preventDefault();
    const cleanSlug = quickSlug.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '');
    if (cleanSlug) {
      navigate(`/q/${cleanSlug}`);
    }
  }

  return (
    <>
      <HealthBanner />
      <div className="auth-viewport">
        <header className="auth-topbar">
          <BrandMark label="Walk-in Queue" />

          <div className="top-actions">
            {alreadySignedIn && (
              <button
                type="button"
                className="pen-link"
                onClick={() => navigate('/dashboard')}
                data-ring
              >
                Open dashboard
              </button>
            )}
            <ThemeToggle theme={theme} onToggle={onToggleTheme} />
          </div>
        </header>

        <main className="auth-main">
          <div className="hero-col">
            <div className="hero-intro">
              <h1 className="hero-title">Walk-in queues without the waiting room crowd.</h1>
              <p className="hero-sub">
                Create a service counter, print its desk QR code, and call tokens from one screen.
                Expired turns clear themselves when the grace window runs out.
              </p>
            </div>

            <div className="hero-extras">
              <div className="product-preview-wrap">
                <div
                  ref={ticketRef}
                  className="product-ticket"
                  onMouseMove={handleTicketMove}
                  onMouseLeave={handleTicketLeave}
                  data-ring
                >
                  <div className="product-ticket-inner">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                      <span className="pt-num">#14</span>
                      <div className="pt-meta">
                        <strong>City Clinic — OPD</strong>
                        <span>
                          Check in within <span className="mono">{formatSampleTimer(sampleSeconds)}</span>
                        </span>
                      </div>
                    </div>
                    <span className="pt-pill">Called</span>
                  </div>
                </div>
              </div>

              <div className="guarantees">
                <div className="guarantee-row">
                  <ShieldCheck size={18} strokeWidth={2} aria-hidden="true" />
                  <span>
                    <strong>No duplicate numbers.</strong> Atomic guards reject joins when full.
                  </span>
                </div>
                <div className="guarantee-row">
                  <Clock size={18} strokeWidth={2} aria-hidden="true" />
                  <span>
                    <strong>Self-clearing grace windows.</strong> Missed calls free the spot automatically.
                  </span>
                </div>
                <div className="guarantee-row">
                  <QrCode size={18} strokeWidth={2} aria-hidden="true" />
                  <span>
                    <strong>Zero-login visitor passes.</strong> Scan, wait on your phone, or leave any time.
                  </span>
                </div>
              </div>

              <div className="quick-join-wrap">
                <button
                  type="button"
                  className="plus-toggle"
                  aria-expanded={quickJoinOpen}
                  aria-controls="quick-join-form"
                  onClick={() => setQuickJoinOpen((prev) => !prev)}
                  data-ring
                >
                  <span className="plus-spin" aria-hidden="true">
                    <Plus size={16} strokeWidth={2} />
                  </span>
                  <span>Have a queue code? Join as a visitor</span>
                </button>

                <form
                  id="quick-join-form"
                  className={`quick-join-form ${quickJoinOpen ? 'open' : ''}`}
                  onSubmit={handleQuickJoin}
                >
                  <div className="bracket-field">
                    <label htmlFor="quick-slug" className="sr-only">
                      Queue code
                    </label>
                    <input
                      id="quick-slug"
                      type="text"
                      className="input mono"
                      placeholder="city-clinic-morning-opd"
                      value={quickSlug}
                      onChange={(e) => setQuickSlug(e.target.value)}
                      data-ring
                    />
                  </div>
                  <button type="submit" className="btn btn-fill" data-ring>
                    <span>Join queue</span>
                    <ArrowRelay size={16} />
                  </button>
                </form>
              </div>
            </div>
          </div>

          <section className="auth-card" aria-labelledby="auth-heading">
            <div className="auth-card-inner">
              <h2 className="card-title" id="auth-heading" style={{ marginBottom: 16 }}>
                Organizer access
              </h2>

              <div
                className="hop-tabs"
                data-mode={mode}
                role="tablist"
                aria-label="Authentication mode"
                style={{ marginBottom: 16 }}
              >
                <span className="hop-pill" aria-hidden="true" />
                <button
                  type="button"
                  className="hop-btn"
                  role="tab"
                  aria-selected={mode === 'login'}
                  onClick={() => {
                    setMode('login');
                    setError('');
                  }}
                  data-ring
                >
                  Sign in
                </button>
                <button
                  type="button"
                  className="hop-btn"
                  role="tab"
                  aria-selected={mode === 'register'}
                  onClick={() => {
                    setMode('register');
                    setError('');
                  }}
                  data-ring
                >
                  Create account
                </button>
              </div>

              {error && (
                <div className="alert alert-error" role="alert">
                  <span>{error}</span>
                </div>
              )}

              <form onSubmit={handleSubmit}>
                {mode === 'register' && (
                  <div className="field">
                    <label htmlFor="auth-name">Full name</label>
                    <div className="bracket-field">
                      <input
                        id="auth-name"
                        className="input"
                        type="text"
                        placeholder="Dr. Meera Patel"
                        autoComplete="name"
                        required
                        minLength={2}
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        data-ring
                      />
                    </div>
                  </div>
                )}

                <div className="field">
                  <label htmlFor="auth-email">Email address</label>
                  <div className="bracket-field">
                    <input
                      id="auth-email"
                      className="input"
                      type="email"
                      placeholder="organizer@clinic.org"
                      autoComplete="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      data-ring
                    />
                  </div>
                </div>

                <div className="field">
                  <label htmlFor="auth-password">Password</label>
                  <div className="bracket-field">
                    <input
                      id="auth-password"
                      className="input"
                      type="password"
                      placeholder={mode === 'register' ? 'Minimum 8 characters' : 'Enter your password'}
                      autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                      required
                      minLength={mode === 'register' ? 8 : 1}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      data-ring
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  className={`btn btn-primary btn-lg btn-block ${sent ? 'is-sent' : ''}`}
                  style={{ marginTop: 8 }}
                  disabled={busy || demoBusy}
                  data-ring
                >
                  <span>
                    {sent
                      ? 'Opening dashboard…'
                      : busy
                        ? 'Please wait…'
                        : mode === 'register'
                          ? 'Create organizer account'
                          : 'Sign in to dashboard'}
                  </span>
                </button>
              </form>

              <div className="divider">or</div>

              <button
                type="button"
                className="btn-demo-trace"
                onClick={handleDemoLogin}
                disabled={demoBusy || busy}
                data-ring
              >
                <svg
                  className="trace-svg"
                  viewBox="0 0 400 50"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                >
                  <rect className="trace-rect" x="1" y="1" width="398" height="48" rx="8" />
                </svg>
                {demoBusy ? (
                  <span>Preparing demo counter…</span>
                ) : (
                  <RollText text="Instant demo login" />
                )}
              </button>
            </div>
          </section>
        </main>
      </div>
    </>
  );
}
