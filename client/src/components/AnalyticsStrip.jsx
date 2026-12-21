export default function AnalyticsStrip({ analytics, stacked = false }) {
  if (!analytics) return null;

  const volume = analytics.hourlyVolume || [];
  const maxVolume = Math.max(1, ...volume.map((item) => item.count));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      <div className={stacked ? 'stat-stack' : 'stats-pair'}>
        <div className="stat-card">
          <span>Avg wait (last 10)</span>
          <strong>{analytics.rollingAvgWaitMinutes} min</strong>
        </div>
        <div className="stat-card">
          <span>Total served</span>
          <strong>{analytics.totalServed}</strong>
        </div>
        <div className="stat-card">
          <span>No-show rate</span>
          <strong>{analytics.noShowRatePercent}%</strong>
        </div>
        <div className="stat-card">
          <span>Active waiting</span>
          <strong>{analytics.activeWaiting}</strong>
        </div>
      </div>

      {volume.length > 0 && (
        <section className="card">
          <div className="card-head" style={{ marginBottom: '4px' }}>
            <h3 style={{ fontSize: '15px' }}>24-hour volume</h3>
            <span className="meta-quiet mono">
              {volume.reduce((sum, item) => sum + item.count, 0)}
            </span>
          </div>
          <div className="volume-chart" aria-label="Hourly token volume chart">
            {volume.slice(-6).map((item) => {
              const heightPct = Math.max(12, Math.round((item.count / maxVolume) * 100));
              const shortHour = item.hour.slice(11, 13);
              return (
                <div
                  key={item.hour}
                  className="volume-col"
                  title={`${item.hour} UTC: ${item.count} token(s)`}
                >
                  <div className="volume-bar" style={{ height: `${heightPct}%` }} />
                  <span className="volume-label">{shortHour}</span>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
