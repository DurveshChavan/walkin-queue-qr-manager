import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  MapPin,
  RefreshCw,
  RotateCcw,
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
import BrandMark from '../components/BrandMark.jsx';
import HealthBanner from '../components/HealthBanner.jsx';
import RollText from '../components/RollText.jsx';
import ThemeToggle from '../components/ThemeToggle.jsx';

const TERMINAL_STATUSES = new Set(['COMPLETED', 'EXPIRED', 'CANCELLED']);

function formatTimer(totalSeconds) {
  const safe = Math.max(0, totalSeconds);
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export default function VisitorPassPage({ theme, onToggleTheme }) {
  const { tokenId } = useParams();
  const navigate = useNavigate();
  const ticketRef = useRef(null);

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

  useEffect(() => {
    if (!pass || TERMINAL_STATUSES.has(pass.token?.status)) {
      return undefined;
    }
    const poll = window.setInterval(() => {
      if (!document.hidden) loadPass();
    }, 5000);
    return () => window.clearInterval(poll);
  }, [pass?.token?.status, loadPass]);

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

  function handleTicketMove(event) {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const el = ticketRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width - 0.5;
    const y = (event.clientY - rect.top) / rect.height - 0.5;
    el.style.transform = `perspective(900px) rotateX(${(-y * 4).toFixed(2)}deg) rotateY(${(x * 4).toFixed(2)}deg)`;
  }

  function handleTicketLeave() {
    if (ticketRef.current) ticketRef.current.style.transform = '';
  }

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
      <div className="mobile-shell">
        <header className="auth-topbar">
          <Link
            to={pass?.queue?.slug ? `/q/${pass.queue.slug}` : '/'}
            style={{ color: 'inherit' }}
            data-ring
          >
            <BrandMark label="Live pass" />
          </Link>
          <div className="top-actions">
            <button
              type="button"
              className="btn btn-fill"
              onClick={loadPass}
              aria-label="Refresh live pass"
              data-ring
            >
              <RefreshCw size={15} strokeWidth={2} />
            </button>
            <ThemeToggle theme={theme} onToggle={onToggleTheme} />
          </div>
        </header>

        <main className="mobile-main">
          {loading ? (
            <section className="card" style={{ textAlign: 'center', padding: '40px 20px' }}>
              <p className="meta-quiet">Loading your token pass…</p>
            </section>
          ) : notFound ? (
            <section className="card empty-state" style={{ padding: '40px 20px' }}>
              <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 24, marginBottom: 8 }}>
                Pass not found
              </h1>
              <p className="meta-quiet" style={{ marginBottom: 20 }}>
                This token ID may be invalid or may have expired and been cleaned up.
              </p>
              <Link to="/" className="btn btn-primary btn-lg" data-ring>
                Back to home
              </Link>
            </section>
          ) : (
            <div className="ticket-wrap">
              <article
                ref={ticketRef}
                className="ticket"
                onMouseMove={handleTicketMove}
                onMouseLeave={handleTicketLeave}
                data-ring
              >
                <div className={`ticket-top status-${statusClass}`}>
                  <span className={`status status-${statusClass}`}>{status}</span>
                  <div className="ticket-number">#{pass.token.tokenNumber}</div>
                  <div style={{ fontWeight: 700, fontSize: 18 }}>{pass.token.visitorName}</div>
                  {pass.token.visitorNote && (
                    <div className="meta-quiet" style={{ marginTop: 2 }}>
                      {pass.token.visitorNote}
                    </div>
                  )}
                  <div
                    className="meta-quiet"
                    style={{
                      marginTop: 10,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                    }}
                  >
                    <MapPin size={14} strokeWidth={2} />
                    <span>
                      {pass.queue.name}
                      {pass.queue.locationLabel ? ` · ${pass.queue.locationLabel}` : ''}
                    </span>
                  </div>
                </div>

                <div className="tear" aria-hidden="true">
                  <div className="dash" />
                </div>

                <div className="ticket-body">
                  {error && (
                    <div className="alert alert-error" role="alert">
                      <span>{error}</span>
                    </div>
                  )}

                  {isCalled && (
                    <div className="countdown-box" role="status" aria-live="polite">
                      <div className="countdown-label">Check in at the desk within</div>
                      <div className="countdown-digits">{formatTimer(currentLeft)}</div>
                      <div className="countdown-track" aria-hidden="true">
                        <div className="countdown-fill" style={{ width: `${countdownPct}%` }} />
                      </div>
                      <div className="countdown-label">
                        Walk up to the counter before the timer ends.
                      </div>
                    </div>
                  )}

                  {status === 'SERVING' && (
                    <div className="alert alert-success">
                      <CheckCircle2 size={18} strokeWidth={2} />
                      <span>You are currently being served at the counter.</span>
                    </div>
                  )}

                  {status === 'COMPLETED' && (
                    <div className="alert alert-success">
                      <CheckCircle2 size={18} strokeWidth={2} />
                      <span>Visit completed. Thank you for waiting with us.</span>
                    </div>
                  )}

                  {status === 'EXPIRED' && (
                    <div className="alert alert-error">
                      <AlertTriangle size={18} strokeWidth={2} />
                      <span>
                        Your check-in window expired. Rejoin with the same details in one tap, or enter different details below.
                      </span>
                    </div>
                  )}

                  {status === 'CANCELLED' && (
                    <div className="alert alert-error">
                      <XCircle size={18} strokeWidth={2} />
                      <span>You left this queue and released your spot.</span>
                    </div>
                  )}

                  <div className="stats-pair" style={{ marginTop: 0 }}>
                    <div className="stat-cell">
                      <span>{status === 'WAITING' ? 'People ahead' : 'Issued at'}</span>
                      <strong>
                        {status === 'WAITING'
                          ? pass.positionAhead === 0
                            ? 'Next'
                            : pass.positionAhead
                          : new Date(pass.token.issuedAt).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                      </strong>
                    </div>
                    <div className="stat-cell">
                      <span>Grace window</span>
                      <strong>{pass.queue.graceMinutes} min</strong>
                    </div>
                  </div>

                  {!isTerminal && (
                    <p
                      className="meta-quiet"
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 6,
                        marginBottom: canLeave ? 14 : 0,
                      }}
                    >
                      <Clock size={14} strokeWidth={2} />
                      <span>Auto-updates every 5 seconds</span>
                    </p>
                  )}

                  {canLeave && !confirmLeave && (
                    <button
                      type="button"
                      className="btn btn-danger btn-lg btn-block"
                      onClick={() => setConfirmLeave(true)}
                      data-ring
                    >
                      Leave queue
                    </button>
                  )}

                  {canLeave && confirmLeave && (
                    <div className="confirm-box">
                      <p style={{ fontSize: 14, color: 'var(--danger)', fontWeight: 700 }}>
                        Release token #{pass.token.tokenNumber} and leave the line?
                      </p>
                      <div className="confirm-row">
                        <button
                          type="button"
                          className="btn btn-fill"
                          onClick={() => setConfirmLeave(false)}
                          disabled={leaving}
                          data-ring
                        >
                          Keep spot
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger"
                          onClick={handleLeaveQueue}
                          disabled={leaving}
                          data-ring
                        >
                          {leaving ? 'Leaving…' : 'Yes, leave'}
                        </button>
                      </div>
                    </div>
                  )}

                  {canQuickRejoin && pass.queue?.slug && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                      <button
                        type="button"
                        className="btn btn-primary btn-lg btn-block"
                        onClick={handleRejoinSameDetails}
                        disabled={rejoining}
                        data-ring
                      >
                        <RotateCcw size={16} strokeWidth={2} />
                        {rejoining ? (
                          <span>Rejoining line…</span>
                        ) : (
                          <RollText text={`Rejoin as ${pass.token.visitorName}`} />
                        )}
                      </button>
                      <Link
                        to={`/q/${pass.queue.slug}`}
                        className="btn btn-fill btn-lg btn-block"
                        data-ring
                      >
                        Use different details
                      </Link>
                    </div>
                  )}

                  {status === 'COMPLETED' && pass.queue?.slug && (
                    <Link
                      to={`/q/${pass.queue.slug}`}
                      className="btn btn-primary btn-lg btn-block"
                      data-ring
                    >
                      Rejoin {pass.queue.name}
                    </Link>
                  )}
                </div>
              </article>
            </div>
          )}
        </main>
      </div>
    </>
  );
}
