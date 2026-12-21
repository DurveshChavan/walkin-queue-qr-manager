import { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  BellRing,
  CheckCircle2,
  Clock,
  LogOut,
  PauseCircle,
  PlayCircle,
  Plus,
  RefreshCw,
  Settings,
  Ticket,
  UserPlus,
  XCircle,
} from 'lucide-react';
import {
  clearAuthSession,
  getAuthToken,
  getStoredUser,
  queueApi,
  tokenApi,
} from '../api/client.js';
import AnalyticsStrip from '../components/AnalyticsStrip.jsx';
import HealthBanner from '../components/HealthBanner.jsx';
import QrCodeCard from '../components/QrCodeCard.jsx';

function formatCountdown(expiresAt, nowMs) {
  if (!expiresAt) return '--:--';
  const remaining = Math.max(0, Math.ceil((new Date(expiresAt).getTime() - nowMs) / 1000));
  const mins = Math.floor(remaining / 60);
  const secs = remaining % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export default function DashboardPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const user = getStoredUser();
  const isDemoAccount = user?.email?.toLowerCase() === 'demo@walkinqueue.dev';

  const [queues, setQueues] = useState([]);
  const [selectedSlug, setSelectedSlug] = useState(location.state?.initialSlug || '');
  const [activeTokens, setActiveTokens] = useState([]);
  const [recentClosed, setRecentClosed] = useState([]);
  const [analytics, setAnalytics] = useState(null);

  const [loadingQueues, setLoadingQueues] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [actionBusy, setActionBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [nowMs, setNowMs] = useState(Date.now());

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [createForm, setCreateForm] = useState({
    name: '',
    locationLabel: '',
    maxCapacity: 25,
    graceMinutes: 5,
  });

  const [showEditForm, setShowEditForm] = useState(false);
  const [editForm, setEditForm] = useState({ maxCapacity: 25, graceMinutes: 5 });

  useEffect(() => {
    if (!getAuthToken()) {
      navigate('/', { replace: true });
    }
  }, [navigate]);

  useEffect(() => {
    const tick = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(tick);
  }, []);

  const selectedQueue = queues.find((q) => q.slug === selectedSlug) || null;

  const handleUnauthorized = useCallback(
    (err) => {
      if (err?.status === 401) {
        clearAuthSession();
        navigate('/', { replace: true });
        return true;
      }
      return false;
    },
    [navigate]
  );

  const loadQueues = useCallback(async () => {
    try {
      const data = await queueApi.listMine();
      const list = data.queues || [];
      setQueues(list);
      setSelectedSlug((current) => {
        if (current && list.some((q) => q.slug === current)) return current;
        return list[0]?.slug || '';
      });
    } catch (err) {
      if (!handleUnauthorized(err)) {
        setError(err.message || 'Failed to load queues.');
      }
    } finally {
      setLoadingQueues(false);
    }
  }, [handleUnauthorized]);

  const loadQueueDetail = useCallback(
    async (slug, { silent = false } = {}) => {
      if (!slug) {
        setActiveTokens([]);
        setRecentClosed([]);
        setAnalytics(null);
        return;
      }
      if (!silent) setLoadingDetail(true);
      try {
        const [tokensRes, analyticsRes] = await Promise.all([
          queueApi.listTokens(slug),
          queueApi.analytics(slug),
        ]);
        setActiveTokens(tokensRes.activeTokens || []);
        setRecentClosed(tokensRes.recentClosed || []);
        setAnalytics(analyticsRes.analytics || null);
        if (tokensRes.queue) {
          setQueues((prev) =>
            prev.map((q) => (q.slug === tokensRes.queue.slug ? { ...q, ...tokensRes.queue } : q))
          );
        }
      } catch (err) {
        if (!handleUnauthorized(err)) {
          setError(err.message || 'Failed to refresh queue details.');
        }
      } finally {
        if (!silent) setLoadingDetail(false);
      }
    },
    [handleUnauthorized]
  );

  useEffect(() => {
    if (getAuthToken()) {
      loadQueues();
    }
  }, [loadQueues]);

  useEffect(() => {
    if (!selectedSlug) return;
    loadQueueDetail(selectedSlug);
    const interval = window.setInterval(() => {
      loadQueueDetail(selectedSlug, { silent: true });
    }, 8000);
    return () => window.clearInterval(interval);
  }, [selectedSlug, loadQueueDetail]);

  useEffect(() => {
    if (selectedQueue) {
      setEditForm({
        maxCapacity: selectedQueue.maxCapacity,
        graceMinutes: selectedQueue.graceMinutes,
      });
    }
  }, [selectedQueue?.slug, selectedQueue?.maxCapacity, selectedQueue?.graceMinutes]);

  function flashNotice(message) {
    setNotice(message);
    window.setTimeout(() => {
      setNotice((current) => (current === message ? '' : current));
    }, 3500);
  }

  async function handleCreateQueue(event) {
    event.preventDefault();
    setError('');
    setActionBusy('create');
    try {
      const res = await queueApi.create({
        name: createForm.name,
        locationLabel: createForm.locationLabel,
        maxCapacity: Number(createForm.maxCapacity),
        graceMinutes: Number(createForm.graceMinutes),
      });
      await loadQueues();
      setSelectedSlug(res.queue.slug);
      setCreateForm({ name: '', locationLabel: '', maxCapacity: 25, graceMinutes: 5 });
      setShowCreateForm(false);
      flashNotice(`Created "${res.queue.name}" and generated its QR link.`);
    } catch (err) {
      if (!handleUnauthorized(err)) setError(err.message);
    } finally {
      setActionBusy('');
    }
  }

  async function handleToggleOpen() {
    if (!selectedQueue) return;
    setError('');
    setActionBusy('toggle');
    try {
      const res = await queueApi.update(selectedQueue.slug, { isOpen: !selectedQueue.isOpen });
      setQueues((prev) =>
        prev.map((q) => (q.slug === res.queue.slug ? { ...q, ...res.queue } : q))
      );
      flashNotice(res.queue.isOpen ? 'Queue reopened for new walk-ins.' : 'Queue paused for new walk-ins.');
    } catch (err) {
      if (!handleUnauthorized(err)) setError(err.message);
    } finally {
      setActionBusy('');
    }
  }

  async function handleSaveSettings(event) {
    event.preventDefault();
    if (!selectedQueue) return;
    setError('');
    setActionBusy('settings');
    try {
      const res = await queueApi.update(selectedQueue.slug, {
        maxCapacity: Number(editForm.maxCapacity),
        graceMinutes: Number(editForm.graceMinutes),
      });
      setQueues((prev) =>
        prev.map((q) => (q.slug === res.queue.slug ? { ...q, ...res.queue } : q))
      );
      setShowEditForm(false);
      flashNotice('Counter capacity and grace period updated.');
    } catch (err) {
      if (!handleUnauthorized(err)) setError(err.message);
    } finally {
      setActionBusy('');
    }
  }

  async function handleSimulate() {
    if (!selectedQueue) return;
    setError('');
    setActionBusy('simulate');
    try {
      const res = await queueApi.simulate(selectedQueue.slug, 5);
      await loadQueueDetail(selectedQueue.slug, { silent: true });
      const msg =
        res.stopReason === 'QUEUE_FULL'
          ? `Added ${res.createdCount} walk-in(s) before reaching queue capacity.`
          : `Added ${res.createdCount} simulated walk-in visitor(s).`;
      flashNotice(msg);
    } catch (err) {
      if (!handleUnauthorized(err)) setError(err.message);
    } finally {
      setActionBusy('');
    }
  }

  async function handleCallNext() {
    if (!selectedQueue) return;
    setError('');
    setActionBusy('next');
    try {
      const res = await queueApi.callNext(selectedQueue.slug);
      await loadQueueDetail(selectedQueue.slug, { silent: true });
      const expiredNote =
        res.expiredPreviousCount > 0 ? ` (${res.expiredPreviousCount} overdue token expired.)` : '';
      flashNotice(`Called Token #${res.token.tokenNumber} — ${res.token.visitorName}.${expiredNote}`);
    } catch (err) {
      if (!handleUnauthorized(err)) setError(err.message);
    } finally {
      setActionBusy('');
    }
  }

  async function handleTransition(tokenId, status, label) {
    if (!selectedQueue) return;
    setError('');
    setActionBusy(`token-${tokenId}`);
    try {
      await tokenApi.updateStatus(tokenId, status);
      await loadQueueDetail(selectedQueue.slug, { silent: true });
      flashNotice(label);
    } catch (err) {
      if (!handleUnauthorized(err)) setError(err.message);
    } finally {
      setActionBusy('');
    }
  }

  function handleSignOut() {
    clearAuthSession();
    navigate('/', { replace: true });
  }

  const calledTokens = activeTokens.filter((t) => t.status === 'CALLED');
  const servingTokens = activeTokens.filter((t) => t.status === 'SERVING');
  const waitingTokens = activeTokens.filter((t) => t.status === 'WAITING');
  const capacityPct = selectedQueue
    ? Math.min(100, Math.round((selectedQueue.activeCount / selectedQueue.maxCapacity) * 100))
    : 0;

  return (
    <>
      <HealthBanner />
      <div className="page-wrap animate-in">
        <header className="topbar">
          <div className="brand-mark">
            <span className="brand-icon">
              <Ticket size={18} />
            </span>
            <span>Walk-in Queue Console</span>
          </div>

          <div className="topbar-actions">
            {user && (
              <span className="subtle" style={{ fontWeight: 600 }}>
                {user.name}
              </span>
            )}
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                loadQueues();
                if (selectedSlug) loadQueueDetail(selectedSlug);
              }}
            >
              <RefreshCw size={14} />
              <span>Refresh</span>
            </button>
            <button type="button" className="btn btn-sm btn-ghost" onClick={handleSignOut}>
              <LogOut size={14} />
              <span>Sign Out</span>
            </button>
          </div>
        </header>

        {error && (
          <div className="alert alert-error" role="alert">
            <span>{error}</span>
          </div>
        )}
        {notice && (
          <div className="alert alert-success" role="status">
            <span>{notice}</span>
          </div>
        )}

        <div className="dash-grid">
          {/* Left Column: Counters (max ~3 visible, scrollable) + Desk QR Pass below */}
          <aside className="dash-left">
            <div className="card">
              <div className="card-header" style={{ marginBottom: '0.85rem' }}>
                <div>
                  <h3>Counters</h3>
                  <p className="subtle">{queues.length} active desk{queues.length === 1 ? '' : 's'}</p>
                </div>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => setShowCreateForm((prev) => !prev)}
                >
                  <Plus size={14} />
                  <span>{showCreateForm ? 'Close' : 'New'}</span>
                </button>
              </div>

              {showCreateForm && (
                <form
                  onSubmit={handleCreateQueue}
                  style={{
                    padding: '0.9rem',
                    marginBottom: '1rem',
                    background: 'var(--surface-muted)',
                    borderRadius: 'var(--radius-sm)',
                    border: '1px solid var(--border)',
                  }}
                >
                  <div className="field">
                    <label htmlFor="q-name">Counter Name</label>
                    <input
                      id="q-name"
                      className="input"
                      placeholder="Fee Counter #2"
                      required
                      minLength={2}
                      value={createForm.name}
                      onChange={(e) => setCreateForm((f) => ({ ...f, name: e.target.value }))}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="q-loc">Location (optional)</label>
                    <input
                      id="q-loc"
                      className="input"
                      placeholder="Admin Block, Room 104"
                      value={createForm.locationLabel}
                      onChange={(e) => setCreateForm((f) => ({ ...f, locationLabel: e.target.value }))}
                    />
                  </div>
                  <div className="form-grid">
                    <div className="field" style={{ marginBottom: '0.75rem' }}>
                      <label htmlFor="q-cap">Max Cap</label>
                      <input
                        id="q-cap"
                        className="input"
                        type="number"
                        min={1}
                        max={500}
                        required
                        value={createForm.maxCapacity}
                        onChange={(e) => setCreateForm((f) => ({ ...f, maxCapacity: e.target.value }))}
                      />
                    </div>
                    <div className="field" style={{ marginBottom: '0.75rem' }}>
                      <label htmlFor="q-grace">Grace (min)</label>
                      <input
                        id="q-grace"
                        className="input"
                        type="number"
                        min={1}
                        max={60}
                        required
                        value={createForm.graceMinutes}
                        onChange={(e) => setCreateForm((f) => ({ ...f, graceMinutes: e.target.value }))}
                      />
                    </div>
                  </div>
                  <button type="submit" className="btn btn-primary btn-block btn-sm" disabled={actionBusy === 'create'}>
                    {actionBusy === 'create' ? 'Creating…' : 'Create Counter'}
                  </button>
                </form>
              )}

              {loadingQueues ? (
                <p className="subtle">Loading counters…</p>
              ) : queues.length === 0 ? (
                <div className="empty-state" style={{ padding: '1.25rem 0.75rem' }}>
                  <p style={{ fontSize: '0.86rem' }}>No counters yet. Create your first counter to generate a QR code.</p>
                </div>
              ) : (
                <div className="queue-list">
                  {queues.map((q) => (
                    <button
                      key={q.slug}
                      type="button"
                      className={`queue-item ${q.slug === selectedSlug ? 'active' : ''}`}
                      onClick={() => {
                        setSelectedSlug(q.slug);
                        setShowEditForm(false);
                      }}
                    >
                      <div className="queue-item-top">
                        <span className="queue-item-name">{q.name}</span>
                        <span className={`badge ${q.isOpen ? 'badge-open' : 'badge-closed'}`}>
                          {q.isOpen ? 'Open' : 'Closed'}
                        </span>
                      </div>
                      <div className="queue-item-meta">
                        <span className="mono">/{q.slug}</span>
                        <span className="mono">
                          {q.activeCount}/{q.maxCapacity}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {selectedQueue && <QrCodeCard queue={selectedQueue} />}
          </aside>

          {/* Center Column: Counter Header -> Live Queue Board -> Recent Closed Passes */}
          <main className="dash-center">
            {!selectedQueue ? (
              <section className="card empty-state" style={{ padding: '3rem 1.5rem' }}>
                <h2>Select or create a service counter</h2>
                <p className="subtle" style={{ marginTop: '0.45rem' }}>
                  Each counter gets a live public check-in link, printable QR PNG, and auto-expiring tokens.
                </p>
              </section>
            ) : (
              <>
                <section className="card">
                  <div className="counter-header-top">
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                      <h2>{selectedQueue.name}</h2>
                      <span className={`badge ${selectedQueue.isOpen ? 'badge-open' : 'badge-closed'}`}>
                        <span className="badge-dot" />
                        {selectedQueue.isOpen ? 'Accepting Walk-Ins' : 'Closed'}
                      </span>
                    </div>

                    <div className="counter-meta-corner">
                      <span>{selectedQueue.locationLabel || 'Walk-in desk'}</span>
                      <span>
                        Grace: <strong>{selectedQueue.graceMinutes} min</strong> · Capacity:{' '}
                        <strong className="mono">
                          {selectedQueue.activeCount} / {selectedQueue.maxCapacity}
                        </strong>
                      </span>
                    </div>
                  </div>

                  <div className="action-bar" style={{ marginBottom: '0.9rem' }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={handleToggleOpen}
                      disabled={actionBusy === 'toggle'}
                    >
                      {selectedQueue.isOpen ? <PauseCircle size={15} /> : <PlayCircle size={15} />}
                      <span>{selectedQueue.isOpen ? 'Pause Queue' : 'Reopen Queue'}</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => setShowEditForm((prev) => !prev)}
                    >
                      <Settings size={15} />
                      <span>Limits</span>
                    </button>
                    {isDemoAccount && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={handleSimulate}
                        disabled={actionBusy === 'simulate'}
                      >
                        <UserPlus size={15} />
                        <span>{actionBusy === 'simulate' ? 'Simulating…' : 'Simulate 5 Walk-Ins'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={handleCallNext}
                      disabled={actionBusy === 'next' || waitingTokens.length === 0}
                    >
                      <BellRing size={15} />
                      <span>{actionBusy === 'next' ? 'Calling…' : 'Call Next'}</span>
                    </button>
                  </div>

                  <div className="meter-track" aria-label="Queue capacity usage">
                    <div
                      className={`meter-fill ${capacityPct >= 100 ? 'full' : capacityPct >= 75 ? 'warn' : ''}`}
                      style={{ width: `${capacityPct}%` }}
                    />
                  </div>

                  {showEditForm && (
                    <form
                      onSubmit={handleSaveSettings}
                      style={{
                        marginTop: '1rem',
                        paddingTop: '1rem',
                        borderTop: '1px solid var(--border)',
                        display: 'flex',
                        alignItems: 'flex-end',
                        gap: '0.75rem',
                        flexWrap: 'wrap',
                      }}
                    >
                      <div className="field" style={{ marginBottom: 0, width: 150 }}>
                        <label htmlFor="edit-cap">Max Capacity</label>
                        <input
                          id="edit-cap"
                          type="number"
                          className="input"
                          min={1}
                          max={500}
                          required
                          value={editForm.maxCapacity}
                          onChange={(e) => setEditForm((f) => ({ ...f, maxCapacity: e.target.value }))}
                        />
                      </div>
                      <div className="field" style={{ marginBottom: 0, width: 160 }}>
                        <label htmlFor="edit-grace">Grace Period (min)</label>
                        <input
                          id="edit-grace"
                          type="number"
                          className="input"
                          min={1}
                          max={60}
                          required
                          value={editForm.graceMinutes}
                          onChange={(e) => setEditForm((f) => ({ ...f, graceMinutes: e.target.value }))}
                        />
                      </div>
                      <button type="submit" className="btn btn-dark btn-sm" disabled={actionBusy === 'settings'}>
                        Save Limits
                      </button>
                    </form>
                  )}
                </section>

                <section className="card">
                  <div className="card-header">
                    <div>
                      <h3>Live Queue Board</h3>
                      <p className="subtle">
                        {loadingDetail
                          ? 'Updating…'
                          : `${calledTokens.length} called · ${servingTokens.length} serving · ${waitingTokens.length} waiting`}
                      </p>
                    </div>
                  </div>

                  {(calledTokens.length > 0 || servingTokens.length > 0) && (
                    <div className="spotlight-grid">
                      {[...servingTokens, ...calledTokens].map((tok) => {
                        const isCalled = tok.status === 'CALLED';
                        return (
                          <div
                            key={tok.id}
                            className={`spotlight-card ${isCalled ? 'called' : 'serving'}`}
                          >
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                              <span className="spotlight-token-num">#{tok.tokenNumber}</span>
                              <span className={`badge ${isCalled ? 'badge-called' : 'badge-serving'}`}>
                                {tok.status}
                              </span>
                            </div>
                            <div>
                              <div style={{ fontWeight: 700 }}>{tok.visitorName}</div>
                              {tok.visitorNote && <div className="subtle">{tok.visitorNote}</div>}
                            </div>
                            {isCalled && (
                              <div
                                className="mono"
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: '0.35rem',
                                  fontSize: '0.84rem',
                                  fontWeight: 700,
                                  color: 'var(--amber)',
                                }}
                              >
                                <Clock size={14} />
                                <span>Expires in {formatCountdown(tok.checkInExpiresAt, nowMs)}</span>
                              </div>
                            )}
                            <div className="action-bar">
                              {isCalled ? (
                                <>
                                  <button
                                    type="button"
                                    className="btn btn-primary btn-sm"
                                    disabled={actionBusy === `token-${tok.id}`}
                                    onClick={() =>
                                      handleTransition(
                                        tok.id,
                                        'SERVING',
                                        `Token #${tok.tokenNumber} is now being served.`
                                      )
                                    }
                                  >
                                    <CheckCircle2 size={14} />
                                    <span>Start Serving</span>
                                  </button>
                                  <button
                                    type="button"
                                    className="btn btn-danger btn-sm"
                                    disabled={actionBusy === `token-${tok.id}`}
                                    onClick={() =>
                                      handleTransition(
                                        tok.id,
                                        'EXPIRED',
                                        `Token #${tok.tokenNumber} marked expired (no-show).`
                                      )
                                    }
                                  >
                                    <XCircle size={14} />
                                    <span>Mark Expired</span>
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  className="btn btn-dark btn-sm"
                                  disabled={actionBusy === `token-${tok.id}`}
                                  onClick={() =>
                                    handleTransition(
                                      tok.id,
                                      'COMPLETED',
                                      `Token #${tok.tokenNumber} completed.`
                                    )
                                  }
                                >
                                  <CheckCircle2 size={14} />
                                  <span>Complete</span>
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <h4 style={{ fontSize: '0.86rem', color: 'var(--ink-secondary)', marginBottom: '0.55rem' }}>
                    Waiting Line ({waitingTokens.length})
                  </h4>

                  {waitingTokens.length === 0 ? (
                    <div className="empty-state" style={{ padding: '1.5rem 1rem' }}>
                      <p style={{ fontSize: '0.88rem' }}>
                        {isDemoAccount ? (
                          <>
                            No visitors waiting right now. Click <strong>Simulate 5 Walk-Ins</strong> or share the QR code.
                          </>
                        ) : (
                          'No visitors waiting right now. Share the Desk QR Pass to invite walk-ins.'
                        )}
                      </p>
                    </div>
                  ) : (
                    <div className="table-wrap">
                      <table>
                        <thead>
                          <tr>
                            <th>Token</th>
                            <th>Visitor</th>
                            <th>Note</th>
                            <th>Joined</th>
                          </tr>
                        </thead>
                        <tbody>
                          {waitingTokens.map((tok) => (
                            <tr key={tok.id}>
                              <td className="mono" style={{ fontWeight: 700 }}>
                                #{tok.tokenNumber}
                              </td>
                              <td style={{ fontWeight: 600 }}>{tok.visitorName}</td>
                              <td className="subtle">{tok.visitorNote || '—'}</td>
                              <td className="mono subtle">
                                {new Date(tok.issuedAt).toLocaleTimeString([], {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>

                {recentClosed.length > 0 && (
                  <section className="card">
                    <div className="card-header" style={{ marginBottom: '0.65rem' }}>
                      <h3>Recent Closed Passes</h3>
                      <span className="subtle">Auto-cleaned by MongoDB TTL after 7 days</span>
                    </div>
                    <div className="table-wrap">
                      <table>
                        <thead>
                          <tr>
                            <th>Token</th>
                            <th>Visitor</th>
                            <th>Outcome</th>
                            <th>Closed At</th>
                          </tr>
                        </thead>
                        <tbody>
                          {recentClosed.map((tok) => (
                            <tr key={tok.id}>
                              <td className="mono" style={{ fontWeight: 700 }}>
                                #{tok.tokenNumber}
                              </td>
                              <td>{tok.visitorName}</td>
                              <td>
                                <span className={`badge badge-${tok.status.toLowerCase()}`}>
                                  {tok.status}
                                </span>
                              </td>
                              <td className="mono subtle">
                                {tok.closedAt
                                  ? new Date(tok.closedAt).toLocaleTimeString([], {
                                      hour: '2-digit',
                                      minute: '2-digit',
                                    })
                                  : '—'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>
                )}
              </>
            )}
          </main>

          {/* Right Column: Vertically Stacked Analytics Metrics */}
          <aside className="dash-right">
            {selectedQueue && analytics && <AnalyticsStrip analytics={analytics} stacked />}
          </aside>
        </div>
      </div>
    </>
  );
}
