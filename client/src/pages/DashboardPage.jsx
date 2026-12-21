import { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  CheckCircle2,
  Clock,
  LogOut,
  PauseCircle,
  PlayCircle,
  Plus,
  RefreshCw,
  Settings,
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
import ArrowRelay from '../components/ArrowRelay.jsx';
import BrandMark from '../components/BrandMark.jsx';
import HealthBanner from '../components/HealthBanner.jsx';
import QrCodeCard from '../components/QrCodeCard.jsx';
import RollText from '../components/RollText.jsx';
import ThemeToggle from '../components/ThemeToggle.jsx';

function formatCountdown(expiresAt, nowMs) {
  if (!expiresAt) return '--:--';
  const remaining = Math.max(0, Math.ceil((new Date(expiresAt).getTime() - nowMs) / 1000));
  const mins = Math.floor(remaining / 60);
  const secs = remaining % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export default function DashboardPage({ theme, onToggleTheme }) {
  const navigate = useNavigate();
  const location = useLocation();
  const user = getStoredUser();
  const isDemoAccount = user?.email?.toLowerCase() === 'demo@walkinqueue.dev';

  const [queues, setQueues] = useState([]);
  const [selectedSlug, setSelectedSlug] = useState(location.state?.initialSlug || '');
  const [activeTokens, setActiveTokens] = useState([]);
  const [recentClosed, setRecentClosed] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [boardView, setBoardView] = useState('active'); // active | closed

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
    if (!selectedSlug) return undefined;
    loadQueueDetail(selectedSlug);
    const interval = window.setInterval(() => {
      if (!document.hidden) {
        loadQueueDetail(selectedSlug, { silent: true });
      }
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
      flashNotice(`Called token #${res.token.tokenNumber} — ${res.token.visitorName}.${expiredNote}`);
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
      <div className="dash-wrap">
        <header className="dash-topbar">
          <BrandMark label="Walk-in Queue Console" />

          <div className="top-actions">
            {user?.name && <span className="user-name">{user.name}</span>}
            <button
              type="button"
              className="btn btn-fill"
              onClick={() => {
                loadQueues();
                if (selectedSlug) loadQueueDetail(selectedSlug);
              }}
              data-ring
            >
              <RefreshCw size={15} strokeWidth={2} />
              <span>Refresh</span>
            </button>
            <button type="button" className="btn btn-fill" onClick={handleSignOut} data-ring>
              <LogOut size={15} strokeWidth={2} />
              <span>Sign out</span>
            </button>
            <ThemeToggle theme={theme} onToggle={onToggleTheme} />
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
          {/* Left column: Counters list + Desk QR Pass (overflow fixed) */}
          <aside className="dash-col">
            <section className="card">
              <div className="card-head">
                <div>
                  <h2>Counters</h2>
                  <span className="meta-quiet">
                    {queues.length} desk{queues.length === 1 ? '' : 's'}
                  </span>
                </div>
                <button
                  type="button"
                  className="btn btn-primary"
                  aria-expanded={showCreateForm}
                  onClick={() => setShowCreateForm((prev) => !prev)}
                  data-ring
                >
                  <span className="plus-spin" aria-hidden="true">
                    <Plus size={15} strokeWidth={2} />
                  </span>
                  <span>{showCreateForm ? 'Close' : 'New'}</span>
                </button>
              </div>

              {showCreateForm && (
                <form
                  onSubmit={handleCreateQueue}
                  style={{
                    padding: 12,
                    marginBottom: 14,
                    background: 'var(--surface-sub)',
                    borderRadius: 'var(--r-inner)',
                    border: '1px solid var(--border)',
                  }}
                >
                  <div className="field">
                    <label htmlFor="q-name">Counter name</label>
                    <input
                      id="q-name"
                      className="input"
                      placeholder="Fee Counter #2"
                      required
                      minLength={2}
                      value={createForm.name}
                      onChange={(e) => setCreateForm((f) => ({ ...f, name: e.target.value }))}
                      data-ring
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
                      data-ring
                    />
                  </div>
                  <div className="form-grid">
                    <div className="field">
                      <label htmlFor="q-cap">Max cap</label>
                      <input
                        id="q-cap"
                        className="input mono"
                        type="number"
                        min={1}
                        max={500}
                        required
                        value={createForm.maxCapacity}
                        onChange={(e) => setCreateForm((f) => ({ ...f, maxCapacity: e.target.value }))}
                        data-ring
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="q-grace">Grace (m)</label>
                      <input
                        id="q-grace"
                        className="input mono"
                        type="number"
                        min={1}
                        max={60}
                        required
                        value={createForm.graceMinutes}
                        onChange={(e) => setCreateForm((f) => ({ ...f, graceMinutes: e.target.value }))}
                        data-ring
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    className="btn btn-primary btn-block"
                    disabled={actionBusy === 'create'}
                    data-ring
                  >
                    {actionBusy === 'create' ? 'Creating…' : 'Create counter'}
                  </button>
                </form>
              )}

              {loadingQueues ? (
                <p className="meta-quiet">Loading counters…</p>
              ) : queues.length === 0 ? (
                <div className="empty-state" style={{ padding: '20px 12px' }}>
                  <p>No counters yet. Create your first counter to generate a QR code.</p>
                </div>
              ) : (
                <div className="counter-list">
                  {queues.map((q) => (
                    <button
                      key={q.slug}
                      type="button"
                      className={`counter-item ${q.slug === selectedSlug ? 'active' : ''}`}
                      onClick={() => {
                        setSelectedSlug(q.slug);
                        setShowEditForm(false);
                      }}
                      data-ring
                    >
                      <div className="counter-item-top">
                        <strong>{q.name}</strong>
                        <span className={`status ${q.isOpen ? 'status-open' : 'status-closed'}`}>
                          {q.isOpen ? 'Open' : 'Closed'}
                        </span>
                      </div>
                      <div className="counter-item-meta">
                        <span className="mono">/{q.slug}</span>
                        <span className="mono">
                          {q.activeCount}/{q.maxCapacity}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </section>

            {selectedQueue && <QrCodeCard queue={selectedQueue} />}
          </aside>

          {/* Center column: Counter header, active board, closed history */}
          <main className="dash-col">
            {!selectedQueue ? (
              <section className="card empty-state" style={{ padding: '48px 24px' }}>
                <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 22, marginBottom: 8 }}>
                  Select or create a service counter
                </h2>
                <p className="meta-quiet">
                  Each counter gets a live public check-in link, printable QR PNG, and auto-expiring tokens.
                </p>
              </section>
            ) : (
              <>
                <section className="card">
                  <div className="counter-head-top">
                    <div className="counter-title-row">
                      <h1>{selectedQueue.name}</h1>
                      <span className={`status ${selectedQueue.isOpen ? 'status-open' : 'status-closed'}`}>
                        {selectedQueue.isOpen ? 'Accepting walk-ins' : 'Closed'}
                      </span>
                    </div>

                    <div className="counter-corner">
                      <div>{selectedQueue.locationLabel || 'Walk-in desk'}</div>
                      <div>
                        Grace <strong>{selectedQueue.graceMinutes} min</strong> ·{' '}
                        <strong className="mono">
                          {selectedQueue.activeCount} / {selectedQueue.maxCapacity}
                        </strong>
                      </div>
                    </div>
                  </div>

                  <div className="action-bar">
                    <button
                      type="button"
                      className="btn btn-fill"
                      onClick={handleToggleOpen}
                      disabled={actionBusy === 'toggle'}
                      data-ring
                    >
                      {selectedQueue.isOpen ? (
                        <PauseCircle size={15} strokeWidth={2} />
                      ) : (
                        <PlayCircle size={15} strokeWidth={2} />
                      )}
                      <span>{selectedQueue.isOpen ? 'Pause queue' : 'Reopen queue'}</span>
                    </button>

                    <button
                      type="button"
                      className="btn btn-fill"
                      aria-expanded={showEditForm}
                      onClick={() => setShowEditForm((prev) => !prev)}
                      data-ring
                    >
                      <span className="plus-spin" aria-hidden="true">
                        <Settings size={15} strokeWidth={2} />
                      </span>
                      <span>Limits</span>
                    </button>

                    {isDemoAccount && (
                      <button
                        type="button"
                        className="btn btn-fill"
                        onClick={handleSimulate}
                        disabled={actionBusy === 'simulate'}
                        data-ring
                      >
                        <UserPlus size={15} strokeWidth={2} />
                        <span>{actionBusy === 'simulate' ? 'Simulating…' : 'Simulate 5 walk-ins'}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={handleCallNext}
                      disabled={actionBusy === 'next' || waitingTokens.length === 0}
                      data-ring
                    >
                      {actionBusy === 'next' ? (
                        <span>Calling…</span>
                      ) : (
                        <>
                          <RollText text="Call next" />
                          <ArrowRelay size={16} />
                        </>
                      )}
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
                        marginTop: 14,
                        paddingTop: 14,
                        borderTop: '1px solid var(--border)',
                        display: 'flex',
                        alignItems: 'flex-end',
                        gap: 10,
                        flexWrap: 'wrap',
                      }}
                    >
                      <div className="field" style={{ marginBottom: 0, width: 150 }}>
                        <label htmlFor="edit-cap">Max capacity</label>
                        <input
                          id="edit-cap"
                          type="number"
                          className="input mono"
                          min={1}
                          max={500}
                          required
                          value={editForm.maxCapacity}
                          onChange={(e) => setEditForm((f) => ({ ...f, maxCapacity: e.target.value }))}
                          data-ring
                        />
                      </div>
                      <div className="field" style={{ marginBottom: 0, width: 150 }}>
                        <label htmlFor="edit-grace">Grace (min)</label>
                        <input
                          id="edit-grace"
                          type="number"
                          className="input mono"
                          min={1}
                          max={60}
                          required
                          value={editForm.graceMinutes}
                          onChange={(e) => setEditForm((f) => ({ ...f, graceMinutes: e.target.value }))}
                          data-ring
                        />
                      </div>
                      <button
                        type="submit"
                        className="btn btn-primary"
                        disabled={actionBusy === 'settings'}
                        data-ring
                      >
                        {actionBusy === 'settings' ? 'Saving…' : 'Save limits'}
                      </button>
                    </form>
                  )}
                </section>

                <section className="card">
                  <div className="card-head" style={{ marginBottom: 14 }}>
                    <div>
                      <h2>Live queue board</h2>
                      <span className="meta-quiet">
                        {loadingDetail
                          ? 'Updating…'
                          : `${calledTokens.length} called · ${servingTokens.length} serving · ${waitingTokens.length} waiting`}
                      </span>
                    </div>

                    <div
                      className="hop-tabs"
                      data-view={boardView}
                      role="tablist"
                      aria-label="Queue board view"
                      style={{ minWidth: 210 }}
                    >
                      <span className="hop-pill" aria-hidden="true" />
                      <button
                        type="button"
                        className="hop-btn"
                        role="tab"
                        aria-selected={boardView === 'active'}
                        onClick={() => setBoardView('active')}
                        data-ring
                      >
                        Active ({activeTokens.length})
                      </button>
                      <button
                        type="button"
                        className="hop-btn"
                        role="tab"
                        aria-selected={boardView === 'closed'}
                        onClick={() => setBoardView('closed')}
                        data-ring
                      >
                        Closed ({recentClosed.length})
                      </button>
                    </div>
                  </div>

                  {boardView === 'active' ? (
                    <>
                      {(calledTokens.length > 0 || servingTokens.length > 0) &&
                        [...servingTokens, ...calledTokens].map((tok) => {
                          const isCalled = tok.status === 'CALLED';
                          return (
                            <div
                              key={tok.id}
                              className={`spotlight ${isCalled ? 'called' : ''}`}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
                                <span className="spotlight-num">#{tok.tokenNumber}</span>
                                <div>
                                  <div style={{ fontWeight: 700, fontSize: 16 }}>
                                    {tok.visitorName}{' '}
                                    <span
                                      className={`status ${isCalled ? 'status-called' : 'status-serving'}`}
                                      style={{ marginLeft: 6 }}
                                    >
                                      {isCalled ? 'Called' : 'Serving'}
                                    </span>
                                  </div>
                                  <div className="meta-quiet" style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 4 }}>
                                    {isCalled ? (
                                      <>
                                        <Clock size={14} strokeWidth={2} />
                                        <span>
                                          Expires in{' '}
                                          <strong className="mono">
                                            {formatCountdown(tok.checkInExpiresAt, nowMs)}
                                          </strong>
                                        </span>
                                      </>
                                    ) : (
                                      <span>{tok.visitorNote || 'At counter now'}</span>
                                    )}
                                  </div>
                                </div>
                              </div>

                              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                                {isCalled ? (
                                  <>
                                    <button
                                      type="button"
                                      className="btn btn-primary"
                                      disabled={actionBusy === `token-${tok.id}`}
                                      onClick={() =>
                                        handleTransition(
                                          tok.id,
                                          'SERVING',
                                          `Token #${tok.tokenNumber} is now being served.`
                                        )
                                      }
                                      data-ring
                                    >
                                      <CheckCircle2 size={15} strokeWidth={2} />
                                      <span>Start serving</span>
                                    </button>
                                    <button
                                      type="button"
                                      className="btn btn-danger"
                                      disabled={actionBusy === `token-${tok.id}`}
                                      onClick={() =>
                                        handleTransition(
                                          tok.id,
                                          'EXPIRED',
                                          `Token #${tok.tokenNumber} marked expired (no-show).`
                                        )
                                      }
                                      data-ring
                                    >
                                      <XCircle size={15} strokeWidth={2} />
                                      <span>Mark expired</span>
                                    </button>
                                  </>
                                ) : (
                                  <button
                                    type="button"
                                    className="btn btn-primary"
                                    disabled={actionBusy === `token-${tok.id}`}
                                    onClick={() =>
                                      handleTransition(
                                        tok.id,
                                        'COMPLETED',
                                        `Token #${tok.tokenNumber} completed.`
                                      )
                                    }
                                    data-ring
                                  >
                                    <CheckCircle2 size={15} strokeWidth={2} />
                                    <span>Complete</span>
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}

                      <h3
                        style={{
                          fontFamily: 'var(--font-display)',
                          fontSize: 15,
                          color: 'var(--ink-2)',
                          margin: '14px 0 8px',
                        }}
                      >
                        Waiting line ({waitingTokens.length})
                      </h3>

                      {waitingTokens.length === 0 ? (
                        <div className="empty-state">
                          <p>
                            {isDemoAccount ? (
                              <>
                                No visitors waiting right now. Click <strong>Simulate 5 walk-ins</strong> or share the desk QR code.
                              </>
                            ) : (
                              'No visitors waiting right now. Share the desk QR pass to invite walk-ins.'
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
                                  <td className="meta-quiet">{tok.visitorNote || '—'}</td>
                                  <td className="mono meta-quiet">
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
                    </>
                  ) : recentClosed.length === 0 ? (
                    <div className="empty-state">
                      <p>No closed passes yet for this counter.</p>
                    </div>
                  ) : (
                    <>
                      <p className="meta-quiet" style={{ marginBottom: 10 }}>
                        Auto-cleaned by MongoDB TTL index 7 days after closing.
                      </p>
                      <div className="table-wrap">
                        <table>
                          <thead>
                            <tr>
                              <th>Token</th>
                              <th>Visitor</th>
                              <th>Outcome</th>
                              <th>Closed</th>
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
                                  <span className={`status status-${tok.status.toLowerCase()}`}>
                                    {tok.status}
                                  </span>
                                </td>
                                <td className="mono meta-quiet">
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
                    </>
                  )}
                </section>
              </>
            )}
          </main>

          {/* Right column: Vertically stacked analytics */}
          <aside className="dash-col">
            {selectedQueue && analytics && <AnalyticsStrip analytics={analytics} stacked />}
          </aside>
        </div>
      </div>
    </>
  );
}
