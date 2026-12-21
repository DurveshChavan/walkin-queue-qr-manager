import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  MapPin,
  RefreshCw,
  RotateCcw,
  Ticket,
  XCircle,
} from 'lucide-react';
import {
  clearActivePassForQueue,
  getActivePassForQueue,
  getVisitorSecret,
  queueApi,
  removeVisitorSecret,
  saveActivePassForQueue,
  saveVisitorSecret,
  tokenApi,
} from '../api/client.js';
import HealthBanner from '../components/HealthBanner.jsx';

const TERMINAL_STATUSES = new Set(['COMPLETED', 'EXPIRED', 'CANCELLED']);

function formatTimer(totalSeconds) {
  const safe = Math.max(0, totalSeconds);
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export default function VisitorPassPage() {
  const { tokenId } = useParams();
  const navigate = useNavigate();

  const [pass, setPass] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notFound, setNotFound] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(null);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [rejoining, setRejoining] = useState(false);

  const loadPass = useCallback(async () => {
    try {
      const data = await tokenApi.getPass(tokenId);
      setPass(data);
      setNotFound(false);
      setError('');

      const slug = data?.queue?.slug;
      const status = data?.token?.status;

      if (slug && TERMINAL_STATUSES.has(status)) {
        const saved = getActivePassForQueue(slug);
        if (saved?.tokenId === data.token.id) {
          clearActivePassForQueue(slug);
        }
      } else if (slug && data?.token?.id) {
        const secret = getVisitorSecret(data.token.id) || getActivePassForQueue(slug)?.publicSecret || null;
        if (secret) saveVisitorSecret(data.token.id, secret);
        saveActivePassForQueue(slug, {
          tokenId: data.token.id,
          tokenNumber: data.token.tokenNumber,
          visitorName: data.token.visitorName,
          publicSecret: secret,
        });
      }

      if (status === 'CALLED' && data.token?.checkInExpiresAt) {
        const remaining = Math.max(
          0,
          Math.ceil((new Date(data.token.checkInExpiresAt).getTime() - Date.now()) / 1000)
        );
        setSecondsLeft(remaining);
      } else {
        setSecondsLeft(null);
      }
    } catch (err) {
      if (err.status === 404 || err.status === 400) {
        setNotFound(true);
      } else {
        setError(err.message || 'Unable to refresh pass status.');
      }
    } finally {
      setLoading(false);
    }
  }, [tokenId]);

  useEffect(() => {
    loadPass();
  }, [loadPass]);

  // Auto-poll every 5 seconds while token is active.
  useEffect(() => {
    if (!pass || TERMINAL_STATUSES.has(pass.token?.status)) {
      return undefined;
    }
    const poll = window.setInterval(loadPass, 5000);
    return () => window.clearInterval(poll);
  }, [pass?.token?.status, loadPass]);

  // Live 1-second ticking countdown when status is CALLED.
  useEffect(() => {
    if (pass?.token?.status !== 'CALLED' || !pass?.token?.checkInExpiresAt) {
      return undefined;
    }
    const expiresAtMs = new Date(pass.token.checkInExpiresAt).getTime();
    const tick = window.setInterval(() => {
      const remaining = Math.max(0, Math.ceil((expiresAtMs - Date.now()) / 1000));
      setSecondsLeft(remaining);
      if (remaining === 0) {
        loadPass();
      }
    }, 1000);
    return () => window.clearInterval(tick);
  }, [pass?.token?.status, pass?.token?.checkInExpiresAt, loadPass]);

  async function handleLeaveQueue() {
    const slug = pass?.queue?.slug;
    const secret = getVisitorSecret(tokenId) || (slug ? getActivePassForQueue(slug)?.publicSecret : null);
    if (!secret) return;
    setLeaving(true);
    setError('');
    try {
      await tokenApi.updateStatus(tokenId, 'CANCELLED', {
        publicSecret: secret,
        auth: false,
      });
      removeVisitorSecret(tokenId);
      if (slug) clearActivePassForQueue(slug);
      setConfirmLeave(false);
      await loadPass();
    } catch (err) {
      setError(err.message || 'Unable to leave queue.');
    } finally {
      setLeaving(false);
    }
  }

  async function handleRejoinSameDetails() {
    if (!pass?.queue?.slug || !pass?.token?.visitorName) return;
    setRejoining(true);
    setError('');
    try {
      const data = await queueApi.join(pass.queue.slug, {
        visitorName: pass.token.visitorName,
        visitorNote: pass.token.visitorNote || '',
      });
      if (data.token?.id) {
        if (data.token.publicSecret) {
          saveVisitorSecret(data.token.id, data.token.publicSecret);
        }
        saveActivePassForQueue(pass.queue.slug, {
          tokenId: data.token.id,
          tokenNumber: data.token.tokenNumber,
          visitorName: data.token.visitorName,
          publicSecret: data.token.publicSecret || null,
        });
        navigate(`/pass/${data.token.id}`);
      }
    } catch (err) {
      setError(err.message || 'Could not rejoin queue right now.');
    } finally {
      setRejoining(false);
    }
  }

  const status = pass?.token?.status || 'WAITING';
  const statusClass = status.toLowerCase();
  const isCalled = status === 'CALLED';
  const isTerminal = TERMINAL_STATUSES.has(status);
  const canQuickRejoin = status === 'EXPIRED' || status === 'CANCELLED';
  const visitorSecret =
    getVisitorSecret(tokenId) ||
    (pass?.queue?.slug ? getActivePassForQueue(pass.queue.slug)?.publicSecret : null);
  const canLeave = status === 'WAITING' && Boolean(visitorSecret);

  const totalGraceSeconds = Math.max(1, (pass?.queue?.graceMinutes ?? 5) * 60);
  const currentLeft = secondsLeft ?? pass?.remainingSeconds ?? 0;
  const countdownPct = Math.max(0, Math.min(100, Math.round((currentLeft / totalGraceSeconds) * 100)));

  return (
    <>
      <HealthBanner />
      <main className="mobile-wrap animate-in">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
          <Link to={pass?.queue?.slug ? `/q/${pass.queue.slug}` : '/'} className="brand-mark" style={{ fontSize: '0.92rem' }}>
            <span className="brand-icon" style={{ width: 28, height: 28, borderRadius: 8 }}>
              <Ticket size={15} />
            </span>
            <span>Live Queue Pass</span>
          </Link>
          <button type="button" className="btn btn-sm btn-ghost" onClick={loadPass}>
            <RefreshCw size={14} />
            <span>Refresh</span>
          </button>
        </div>

        {loading ? (
          <section className="card" style={{ textAlign: 'center', padding: '2.5rem 1.25rem' }}>
            <p className="muted">Loading your token pass…</p>
          </section>
        ) : notFound ? (
          <section className="card empty-state" style={{ padding: '2.5rem 1.25rem' }}>
            <h2>Pass not found</h2>
            <p className="subtle" style={{ margin: '0.5rem 0 1.25rem' }}>
              This token ID may be invalid or may have expired and been cleaned up.
            </p>
            <Link to="/" className="btn btn-primary btn-sm">
              Back to Home
            </Link>
          </section>
        ) : (
          <article className={`ticket ${isCalled ? 'called-pulse' : ''}`}>
            <div className={`ticket-top status-${statusClass}`}>
              <span className={`badge badge-${statusClass}`}>
                <span className="badge-dot" />
                {status}
              </span>

              <div className="ticket-number">#{pass.token.tokenNumber}</div>

              <div style={{ fontWeight: 700, fontSize: '1.05rem' }}>{pass.token.visitorName}</div>
              {pass.token.visitorNote && <div className="subtle">{pass.token.visitorNote}</div>}

              <div
                className="subtle"
                style={{
                  marginTop: '0.6rem',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.3rem',
                }}
              >
                <MapPin size={13} />
                <span>
                  {pass.queue.name}
                  {pass.queue.locationLabel ? ` · ${pass.queue.locationLabel}` : ''}
                </span>
              </div>
            </div>

            <div className="ticket-tear" aria-hidden="true">
              <div className="ticket-dashed" />
            </div>

            <div className="ticket-bottom">
              {error && (
                <div className="alert alert-error" role="alert">
                  <span>{error}</span>
                </div>
              )}

              {isCalled && (
                <div className="countdown-box" role="status" aria-live="polite">
                  <div style={{ fontSize: '0.78rem', textTransform: 'uppercase', letterSpacing: '0.07em', color: '#d7dde7', marginBottom: '0.3rem' }}>
                    Check in at the desk within
                  </div>
                  <div className="countdown-time">{formatTimer(currentLeft)}</div>
                  <div className="countdown-bar-track" aria-hidden="true">
                    <div className="countdown-bar-fill" style={{ width: `${countdownPct}%` }} />
                  </div>
                  <div style={{ fontSize: '0.82rem', color: '#b7c0cf' }}>
                    Please walk up to the counter before the timer runs out.
                  </div>
                </div>
              )}

              {status === 'SERVING' && (
                <div className="alert alert-success">
                  <CheckCircle2 size={18} />
                  <span>You are currently being served at the counter.</span>
                </div>
              )}

              {status === 'COMPLETED' && (
                <div className="alert alert-success">
                  <CheckCircle2 size={18} />
                  <span>Visit completed. Thank you for waiting with us!</span>
                </div>
              )}

              {status === 'EXPIRED' && (
                <div className="alert alert-error">
                  <AlertTriangle size={18} />
                  <span>Your check-in window expired. Rejoin with the same details in one click, or enter different details below.</span>
                </div>
              )}

              {status === 'CANCELLED' && (
                <div className="alert alert-error">
                  <XCircle size={18} />
                  <span>You left this queue and released your spot.</span>
                </div>
              )}

              <div className="ticket-meta-grid">
                <div className="ticket-meta-cell">
                  <div className="ticket-meta-label">
                    {status === 'WAITING' ? 'People Ahead' : 'Issued At'}
                  </div>
                  <div className="ticket-meta-value tabular">
                    {status === 'WAITING'
                      ? pass.positionAhead === 0
                        ? "You're next"
                        : pass.positionAhead
                      : new Date(pass.token.issuedAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                  </div>
                </div>
                <div className="ticket-meta-cell">
                  <div className="ticket-meta-label">Grace Window</div>
                  <div className="ticket-meta-value tabular">{pass.queue.graceMinutes} min</div>
                </div>
              </div>

              {!isTerminal && (
                <p
                  className="subtle"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.35rem',
                    marginBottom: canLeave ? '1rem' : 0,
                  }}
                >
                  <Clock size={13} />
                  <span>Auto-updates every 5 seconds</span>
                </p>
              )}

              {canLeave && !confirmLeave && (
                <button
                  type="button"
                  className="btn btn-danger btn-block"
                  onClick={() => setConfirmLeave(true)}
                >
                  Leave Queue
                </button>
              )}

              {canLeave && confirmLeave && (
                <div
                  style={{
                    padding: '0.85rem',
                    borderRadius: 'var(--radius-sm)',
                    background: 'var(--crimson-soft)',
                    border: '1px solid #efbfb9',
                  }}
                >
                  <p style={{ fontSize: '0.85rem', color: '#8f1b12', marginBottom: '0.65rem', fontWeight: 600 }}>
                    Release Token #{pass.token.tokenNumber} and leave the line?
                  </p>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => setConfirmLeave(false)}
                      disabled={leaving}
                    >
                      Keep Spot
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={handleLeaveQueue}
                      disabled={leaving}
                    >
                      {leaving ? 'Leaving…' : 'Yes, Leave'}
                    </button>
                  </div>
                </div>
              )}

              {canQuickRejoin && pass.queue?.slug && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                  <button
                    type="button"
                    className="btn btn-primary btn-block"
                    onClick={handleRejoinSameDetails}
                    disabled={rejoining}
                  >
                    <RotateCcw size={15} />
                    <span>
                      {rejoining
                        ? 'Rejoining Line…'
                        : `Rejoin with Same Details (${pass.token.visitorName})`}
                    </span>
                  </button>
                  <Link to={`/q/${pass.queue.slug}`} className="btn btn-block">
                    Use Different Details
                  </Link>
                </div>
              )}

              {status === 'COMPLETED' && pass.queue?.slug && (
                <Link to={`/q/${pass.queue.slug}`} className="btn btn-primary btn-block">
                  Rejoin {pass.queue.name}
                </Link>
              )}
            </div>
          </article>
        )}
      </main>
    </>
  );
}
