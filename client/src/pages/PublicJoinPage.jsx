import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowRight, Clock, MapPin, RefreshCw, Ticket, Users } from 'lucide-react';
import {
  clearActivePassForQueue,
  getActivePassForQueue,
  queueApi,
  saveActivePassForQueue,
  saveVisitorSecret,
  tokenApi,
} from '../api/client.js';
import HealthBanner from '../components/HealthBanner.jsx';

const ACTIVE_STATUSES = new Set(['WAITING', 'CALLED', 'SERVING']);

export default function PublicJoinPage() {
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
    const interval = window.setInterval(loadQueue, 10000);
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
      <main className="mobile-wrap animate-in">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
          <Link to="/" className="brand-mark" style={{ fontSize: '0.92rem' }}>
            <span className="brand-icon" style={{ width: 28, height: 28, borderRadius: 8 }}>
              <Ticket size={15} />
            </span>
            <span>Walk-in Queue</span>
          </Link>
          <button type="button" className="btn btn-sm btn-ghost" onClick={loadQueue}>
            <RefreshCw size={14} />
            <span>Refresh</span>
          </button>
        </div>

        {loading ? (
          <section className="card" style={{ textAlign: 'center', padding: '2.5rem 1.25rem' }}>
            <p className="muted">Loading live queue status…</p>
          </section>
        ) : notFound ? (
          <section className="card empty-state" style={{ padding: '2.5rem 1.25rem' }}>
            <h2>Queue not found</h2>
            <p className="subtle" style={{ margin: '0.5rem 0 1.25rem' }}>
              No walk-in queue exists for <code className="mono">{slug}</code>.
            </p>
            <Link to="/" className="btn btn-primary btn-sm">
              Go Home
            </Link>
          </section>
        ) : (
          <section className="card" style={{ boxShadow: 'var(--shadow-md)' }}>
            {resumePass && (
              <div
                className="alert alert-amber"
                style={{
                  flexDirection: 'column',
                  alignItems: 'stretch',
                  gap: '0.6rem',
                  marginBottom: '1.15rem',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                  <strong>Already in line — Token #{resumePass.tokenNumber}</strong>
                  <span className={`badge badge-${resumePass.status.toLowerCase()}`}>
                    {resumePass.status}
                  </span>
                </div>
                <span style={{ fontSize: '0.84rem' }}>
                  We found an active pass for <strong>{resumePass.visitorName}</strong> on this device.
                </span>
                <Link to={`/pass/${resumePass.tokenId}`} className="btn btn-dark btn-sm btn-block">
                  <Ticket size={14} />
                  <span>Resume Your Live Pass (#{resumePass.tokenNumber})</span>
                </Link>
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.75rem', marginBottom: '0.75rem' }}>
              <div>
                <h1 style={{ fontSize: '1.5rem' }}>{queue.name}</h1>
                {queue.locationLabel && (
                  <p className="subtle" style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', marginTop: '0.25rem' }}>
                    <MapPin size={14} />
                    <span>{queue.locationLabel}</span>
                  </p>
                )}
              </div>
              <span className={`badge ${queue.isOpen && !isFull ? 'badge-open' : 'badge-closed'}`}>
                <span className="badge-dot" />
                {!queue.isOpen ? 'Closed' : isFull ? 'Full' : 'Open'}
              </span>
            </div>

            <div className="ticket-meta-grid" style={{ marginTop: '1rem' }}>
              <div className="ticket-meta-cell">
                <div className="ticket-meta-label" style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                  <Users size={12} />
                  <span>Waiting Ahead</span>
                </div>
                <div className="ticket-meta-value tabular">{queue.waitingCount}</div>
              </div>
              <div className="ticket-meta-cell">
                <div className="ticket-meta-label" style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                  <Clock size={12} />
                  <span>Est. Wait</span>
                </div>
                <div className="ticket-meta-value tabular">
                  {queue.estimatedWaitMinutes > 0 ? `~${queue.estimatedWaitMinutes} min` : 'Right away'}
                </div>
              </div>
            </div>

            <div style={{ marginBottom: '1.15rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem', marginBottom: '0.3rem' }}>
                <span className="muted">Capacity used</span>
                <span className="mono" style={{ fontWeight: 700 }}>
                  {queue.activeCount} / {queue.maxCapacity}
                </span>
              </div>
              <div className="meter-track">
                <div
                  className={`meter-fill ${capacityPct >= 100 ? 'full' : capacityPct >= 75 ? 'warn' : ''}`}
                  style={{ width: `${capacityPct}%` }}
                />
              </div>
            </div>

            {(queue.currentlyServing || queue.calledToken) && (
              <div className="alert" style={{ justifyContent: 'space-between', marginBottom: '1.15rem' }}>
                <span>
                  {queue.currentlyServing
                    ? `Now Serving: #${queue.currentlyServing.tokenNumber}`
                    : `Last Called: #${queue.calledToken.tokenNumber}`}
                </span>
                <span className="mono" style={{ fontWeight: 700, fontSize: '0.78rem' }}>
                  {queue.graceMinutes}m check-in window
                </span>
              </div>
            )}

            {error && (
              <div className="alert alert-error" role="alert">
                <span>{error}</span>
              </div>
            )}

            {!queue.isOpen && (
              <div className="alert alert-amber">
                <span>This counter is currently paused and not issuing new tokens. Check back shortly.</span>
              </div>
            )}

            {queue.isOpen && isFull && (
              <div className="alert alert-error">
                <span>This queue is currently at full capacity. A spot opens as soon as a visitor finishes or expires.</span>
              </div>
            )}

            <form onSubmit={handleJoin}>
              <div className="field">
                <label htmlFor="visitor-name">Your Name</label>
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
                />
              </div>

              <div className="field">
                <label htmlFor="visitor-note">
                  Short Note <span className="subtle">(optional)</span>
                </label>
                <input
                  id="visitor-note"
                  className="input"
                  type="text"
                  placeholder="e.g. Lab report pickup"
                  maxLength={200}
                  disabled={!canJoin || submitting}
                  value={visitorNote}
                  onChange={(e) => setVisitorNote(e.target.value)}
                />
              </div>

              <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={!canJoin || submitting}>
                <span>{submitting ? 'Issuing Your Token…' : 'Get Walk-in Token'}</span>
                <ArrowRight size={17} />
              </button>
              <p className="field-hint" style={{ textAlign: 'center', marginTop: '0.65rem' }}>
                No account required. Keep your live pass open to catch your {queue.graceMinutes}-minute check-in timer.
              </p>
            </form>
          </section>
        )}
      </main>
    </>
  );
}
