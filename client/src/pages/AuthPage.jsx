import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Clock, ShieldCheck, Sparkles, Ticket, Users } from 'lucide-react';
import { authApi, getAuthToken, saveAuthSession } from '../api/client.js';
import HealthBanner from '../components/HealthBanner.jsx';

export default function AuthPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState('login'); // login | register
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [quickSlug, setQuickSlug] = useState('');
  const [busy, setBusy] = useState(false);
  const [demoBusy, setDemoBusy] = useState(false);
  const [error, setError] = useState('');

  const alreadySignedIn = Boolean(getAuthToken());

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
      <main className="auth-shell animate-in">
        <section>
          <div className="hero-eyebrow">
            <Ticket size={14} />
            <span>Zero-Login QR Check-In · Atomic Queue Control</span>
          </div>

          <h1 className="hero-title">Walk-in Queue &amp; Auto-expiring QR Token Manager</h1>

          <p className="hero-sub">
            Replace crowded physical lines at clinics, campus labs, and service desks with printable QR codes,
            live numbered passes, capacity-safe token issuance, and automatic check-in grace expiry.
          </p>

          <div className="hero-demo-cta">
            <div>
              <strong>Evaluating this app?</strong>
              <span>Jump straight into a pre-seeded clinic counter with 1 click.</span>
            </div>
            <button
              type="button"
              className="btn btn-amber btn-lg"
              onClick={handleDemoLogin}
              disabled={demoBusy || busy}
            >
              <Sparkles size={17} />
              <span>{demoBusy ? 'Launching Demo…' : 'Try Demo Organizer (1-Click)'}</span>
            </button>
          </div>

          <div className="feature-strip">
            <div className="feature-mini">
              <ShieldCheck size={16} color="var(--accent)" style={{ marginBottom: '0.35rem' }} />
              <strong>Race-Safe Issuance</strong>
              <span>Atomic MongoDB capacity guards prevent duplicate tokens.</span>
            </div>
            <div className="feature-mini">
              <Clock size={16} color="var(--amber)" style={{ marginBottom: '0.35rem' }} />
              <strong>Grace Expiry Timer</strong>
              <span>Live countdown switches to expired the moment time runs out.</span>
            </div>
            <div className="feature-mini">
              <Users size={16} color="var(--emerald)" style={{ marginBottom: '0.35rem' }} />
              <strong>Zero-Login Visitors</strong>
              <span>Scan, grab a token, watch position ahead, or leave anytime.</span>
            </div>
          </div>

          <form onSubmit={handleQuickJoin} style={{ marginTop: '1.5rem', display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <input
              type="text"
              className="input"
              style={{ maxWidth: 280 }}
              placeholder="Have a queue slug? e.g. city-clinic-morning-opd"
              value={quickSlug}
              onChange={(e) => setQuickSlug(e.target.value)}
              aria-label="Queue slug"
            />
            <button type="submit" className="btn">
              <span>Join Queue</span>
              <ArrowRight size={15} />
            </button>
          </form>
        </section>

        <section className="auth-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem' }}>
            <div className="brand-mark">
              <span className="brand-icon">
                <Ticket size={18} />
              </span>
              <span>Organizer Access</span>
            </div>
            {alreadySignedIn && (
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => navigate('/dashboard')}>
                Dashboard →
              </button>
            )}
          </div>

          <div className="segmented" role="tablist" aria-label="Authentication mode">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              className={mode === 'login' ? 'active' : ''}
              onClick={() => {
                setMode('login');
                setError('');
              }}
            >
              Sign In
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'register'}
              className={mode === 'register' ? 'active' : ''}
              onClick={() => {
                setMode('register');
                setError('');
              }}
            >
              Create Account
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
                <label htmlFor="auth-name">Full Name</label>
                <input
                  id="auth-name"
                  className="input"
                  type="text"
                  placeholder="Dr. Meera Patel"
                  required
                  minLength={2}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
            )}

            <div className="field">
              <label htmlFor="auth-email">Email Address</label>
              <input
                id="auth-email"
                className="input"
                type="email"
                placeholder="organizer@clinic.org"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="auth-password">Password</label>
              <input
                id="auth-password"
                className="input"
                type="password"
                placeholder={mode === 'register' ? 'Minimum 8 characters' : 'Enter your password'}
                required
                minLength={mode === 'register' ? 8 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>

            <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={busy || demoBusy}>
              <span>{busy ? 'Please wait…' : mode === 'register' ? 'Create Organizer Account' : 'Sign In to Dashboard'}</span>
            </button>
          </form>

          <div className="divider">or</div>

          <button
            type="button"
            className="btn btn-dark btn-block"
            onClick={handleDemoLogin}
            disabled={demoBusy || busy}
          >
            <Sparkles size={15} />
            <span>{demoBusy ? 'Preparing Demo Counter…' : 'Instant Demo Organizer Login'}</span>
          </button>
        </section>
      </main>
    </>
  );
}
