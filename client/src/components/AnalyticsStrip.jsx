import { BarChart3 } from 'lucide-react';

export default function AnalyticsStrip({ analytics, stacked = false }) {
  if (!analytics) return null;

  const volume = analytics.hourlyVolume || [];
  const maxVolume = Math.max(1, ...volume.map((item) => item.count));

  return (
    <div>
      <div className={`stats-grid ${stacked ? 'stacked' : ''}`}>
        <div className="stat-card">
          <div className="stat-label">Avg Wait (Last 10)</div>
          <div className="stat-value">{analytics.rollingAvgWaitMinutes}m</div>
          <div className="stat-sub">MongoDB rolling average</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Total Served</div>
          <div className="stat-value">{analytics.totalServed}</div>
          <div className="stat-sub">{analytics.totalTokensIssued} total issued</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">No-Show Rate</div>
          <div className="stat-value">{analytics.noShowRatePercent}%</div>
          <div className="stat-sub">{analytics.totalExpired} expired passes</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Active Waiting</div>
          <div className="stat-value">{analytics.activeWaiting}</div>
          <div className="stat-sub">
            {analytics.calledCount} called · {analytics.servingCount} serving
          </div>
        </div>
      </div>

      {volume.length > 0 && (
        <div className="card" style={{ padding: '0.95rem 1.15rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
            <h4 style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.9rem' }}>
              <BarChart3 size={15} />
              <span>24-Hour Check-In Volume</span>
            </h4>
            <span className="subtle mono">{volume.reduce((sum, item) => sum + item.count, 0)} tokens</span>
          </div>
          <div className="volume-chart" aria-label="Hourly token volume chart">
            {volume.map((item) => {
              const heightPct = Math.max(10, Math.round((item.count / maxVolume) * 100));
              const shortHour = item.hour.slice(11, 16);
              return (
                <div key={item.hour} className="volume-col" title={`${item.hour} UTC: ${item.count} token(s)`}>
                  <div className="volume-bar" style={{ height: `${heightPct}%` }} />
                  <span className="volume-label">{shortHour}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
