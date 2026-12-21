import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Clock, MapPin, RefreshCw, Ticket, Users } from 'lucide-react';
import {
  clearActivePassForQueue,
  getActivePassForQueue,
  queueApi,
  saveActivePassForQueue,
  saveVisitorSecret,
  tokenApi,
} from '../api/client.js';
import ArrowRelay from '../components/ArrowRelay.jsx';
import BrandMark from '../components/BrandMark.jsx';
import HealthBanner from '../components/HealthBanner.jsx';
import RollText from '../components/RollText.jsx';
import ThemeToggle from '../components/ThemeToggle.jsx';

const ACTIVE_STATUSES = new Set(['WAITING', 'CALLED', 'SERVING']);

export default function PublicJoinPage({ theme, onToggleTheme }) {
  const { slug } = useParams();
  const navigate = useNavigate();

  const [queue, setQueue] = useState(null);
  const [resumePass, setResumePass] = useState(null);
  const [loading, setLoading] = useState(true);
  const [visitorName, setVisitorName] = useState('');
  const [visitorNote, setVisitorNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [notFound, setNotFound] = useState(false);

  const loadQueue = useCallback(async () => {
    try {
      const data = await queueApi.getPublic(slug);
      setQueue(data.queue);
      setNotFound(false);
    } catch (err) {
      if (err.status === 404) {
        setNotFound(true);
      } else {
        setError(err.message || 'Could not load queue status.');
      }
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    loadQueue();
    const interval = window.setInterval(() => {
      if (!document.hidden) loadQueue();
    }, 10000);
    return () => window.clearInterval(interval);
  }, [loadQueue]);

  // Recover an active pass if the visitor pressed Back, closed the tab, or re-scanned the QR.
  useEffect(() => {
    let active = true;
    const saved = getActivePassForQueue(slug);
    if (!saved?.tokenId) {
      setResumePass(null);
      return () => {
        active = false;
      };
    }

    tokenApi
      .getPass(saved.tokenId)
      .then((res) => {
        if (!active) return;
        const status = res?.token?.status;
        if (ACTIVE_STATUSES.has(status)) {
          if (saved.publicSecret) {
            saveVisitorSecret(saved.tokenId, saved.publicSecret);
          }
          setResumePass({
            tokenId: res.token.id,
            tokenNumber: res.token.tokenNumber,
            visitorName: res.token.visitorName,
            status,
          });
        } else {
          clearActivePassForQueue(slug);
          setResumePass(null);
        }
      })
      .catch(() => {
        if (!active) return;
        clearActivePassForQueue(slug);
        setResumePass(null);
      });

    return () => {
      active = false;
    };
  }, [slug]);

  async function handleJoin(event) {
    event.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const data = await queueApi.join(slug, { visitorName, visitorNote });
      if (data.token?.id) {
        if (data.token.publicSecret) {
          saveVisitorSecret(data.token.id, data.token.publicSecret);
        }
        saveActivePassForQueue(slug, {
          tokenId: data.token.id,
          tokenNumber: data.token.tokenNumber,
          visitorName: data.token.visitorName,
          publicSecret: data.token.publicSecret || null,
        });
      }
      navigate(`/pass/${data.token.id}`);
    } catch (err) {
      setError(err.message || 'Could not issue a token.');
      loadQueue();
    } finally {
      setSubmitting(false);
    }
  }

  const isFull = queue ? queue.activeCount >= queue.maxCapacity : false;
  const canJoin = Boolean(queue && queue.isOpen && !isFull);
  const capacityPct = queue ? Math.min(100, Math.round((queue.activeCount / queue.maxCapacity) * 100)) : 0;

  return (
    <>
      <HealthBanner />
      <div className="mobile-shell">
        <header className="auth-topbar">
          <Link to="/" style={{ color: 'inherit' }} data-ring>
            <BrandMark label="Walk-in Queue" />
          </Link>
          <div className="top-actions">
            <button
              type="button"
              className="btn btn-fill"
              onClick={loadQueue}
              aria-label="Refresh queue status"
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
              <p className="meta-quiet">Loading live queue status…</p>
            </section>
          ) : notFound ? (
            <section className="card empty-state" style={{ padding: '40px 20px' }}>
              <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 24, marginBottom: 8 }}>
                Queue not found
              </h1>
              <p className="meta-quiet" style={{ marginBottom: 20 }}>
                No walk-in queue exists for <code className="mono">{slug}</code>.
              </p>
              <Link to="/" className="btn btn-primary btn-lg" data-ring>
                Go home
              </Link>
            </section>
          ) : (
            <>
              {resumePass && (
                <section className="resume-card" aria-label="Resume your active pass">
                  <div className="resume-top">
                    <strong style={{ fontSize: 16 }}>
                      Already in line — <span className="mono">#{resumePass.tokenNumber}</span>
                    </strong>
                    <span className={`status status-${resumePass.status.toLowerCase()}`}>
                      {resumePass.status}
                    </span>
                  </div>
                  <p className="meta-quiet">
                    We found an active pass for <strong>{resumePass.visitorName}</strong> on this device.
                  </p>
                  <Link
                    to={`/pass/${resumePass.tokenId}`}
                    className="btn btn-primary btn-lg btn-block"
                    data-ring
                  >
                    <Ticket size={16} strokeWidth={2} />
                    <span>Resume live pass (#{resumePass.tokenNumber})</span>
                  </Link>
                </section>
              )}

              <section className="card" style={{ borderRadius: 'var(--r-outer)', padding: 20 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
                  <div>
                    <h1
                      style={{
                        fontFamily: 'var(--font-display)',
                        fontSize: 26,
                        fontWeight: 800,
                        letterSpacing: '-0.025em',
                        lineHeight: 1.12,
                      }}
                    >
                      {queue.name}
                    </h1>
                    {queue.locationLabel && (
                      <p
                        className="meta-quiet"
                        style={{ display: 'flex', alignItems: 'center', gap: 5, marginTop: 6 }}
                      >
                        <MapPin size={14} strokeWidth={2} />
                        <span>{queue.locationLabel}</span>
                      </p>
                    )}
                  </div>
                  <span className={`status ${queue.isOpen && !isFull ? 'status-open' : 'status-closed'}`}>
                    {!queue.isOpen ? 'Closed' : isFull ? 'Full' : 'Open'}
                  </span>
                </div>

                <div className="stats-pair">
                  <div className="stat-cell">
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <Users size={14} strokeWidth={2} />
                      Waiting ahead
                    </span>
                    <strong>{queue.waitingCount}</strong>
                  </div>
                  <div className="stat-cell">
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <Clock size={14} strokeWidth={2} />
                      Est. wait
                    </span>
                    <strong>
                      {queue.estimatedWaitMinutes > 0 ? `~${queue.estimatedWaitMinutes} min` : 'Right away'}
                    </strong>
                  </div>
                </div>

                <div style={{ marginBottom: 18 }}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: 14,
                      marginBottom: 6,
                    }}
                  >
                    <span className="meta-quiet">Capacity used</span>
                    <strong className="mono">
                      {queue.activeCount} / {queue.maxCapacity}
                    </strong>
                  </div>
                  <div className="meter-track">
                    <div
                      className={`meter-fill ${capacityPct >= 100 ? 'full' : capacityPct >= 75 ? 'warn' : ''}`}
                      style={{ width: `${capacityPct}%` }}
                    />
                  </div>
                </div>

                {(queue.currentlyServing || queue.calledToken) && (
                  <div className="alert" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                    <span>
                      {queue.currentlyServing
                        ? `Now serving: #${queue.currentlyServing.tokenNumber}`
                        : `Last called: #${queue.calledToken.tokenNumber}`}
                    </span>
                    <strong className="mono">{queue.graceMinutes}m window</strong>
                  </div>
                )}

                {error && (
                  <div className="alert alert-error" role="alert">
                    <span>{error}</span>
                  </div>
                )}

                {!queue.isOpen && (
                  <div className="alert alert-called">
                    <span>This counter is paused and not issuing new tokens right now.</span>
                  </div>
                )}

                {queue.isOpen && isFull && (
                  <div className="alert alert-error">
                    <span>This queue is at full capacity. A spot opens when someone finishes or expires.</span>
                  </div>
                )}

                <form onSubmit={handleJoin}>
                  <div className="field">
                    <label htmlFor="visitor-name">Your name</label>
                    <div className="bracket-field">
                      <input
                        id="visitor-name"
                        className="input"
                        type="text"
                        placeholder="Enter your name"
                        required
                        maxLength={80}
                        disabled={!canJoin || submitting}
                        value={visitorName}
                        onChange={(e) => setVisitorName(e.target.value)}
                        data-ring
                      />
                    </div>
                  </div>

                  <div className="field">
                    <label htmlFor="visitor-note">
                      Short note <span className="meta-quiet">(optional)</span>
                    </label>
                    <div className="bracket-field">
                      <input
                        id="visitor-note"
                        className="input"
                        type="text"
                        placeholder="e.g. Lab report pickup"
                        maxLength={200}
                        disabled={!canJoin || submitting}
                        value={visitorNote}
                        onChange={(e) => setVisitorNote(e.target.value)}
                        data-ring
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    className="btn btn-primary btn-lg btn-block"
                    style={{ marginTop: 6 }}
                    disabled={!canJoin || submitting}
                    data-ring
                  >
                    {submitting ? (
                      <span>Issuing your token…</span>
                    ) : (
                      <>
                        <RollText text="Get walk-in token" />
                        <ArrowRelay size={16} />
                      </>
                    )}
                  </button>

                  <p className="meta-quiet" style={{ textAlign: 'center', marginTop: 12 }}>
                    No account needed. Keep your pass open to catch your {queue.graceMinutes}-minute check-in window.
                  </p>
                </form>
              </section>
            </>
          )}
        </main>
      </div>
    </>
  );
}
