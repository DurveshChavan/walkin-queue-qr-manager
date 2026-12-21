import { useEffect, useState } from 'react';
import { Loader2, WifiOff } from 'lucide-react';
import { healthApi } from '../api/client.js';

export default function HealthBanner() {
  const [status, setStatus] = useState('checking');

  useEffect(() => {
    let active = true;
    const slowTimer = window.setTimeout(() => {
      if (active) {
        setStatus((current) => (current === 'checking' ? 'slow' : current));
      }
    }, 1500);

    healthApi
      .check()
      .then((res) => {
        if (!active) return;
        window.clearTimeout(slowTimer);
        setStatus(res?.ready === false ? 'error' : 'ok');
      })
      .catch(() => {
        if (!active) return;
        window.clearTimeout(slowTimer);
        setStatus('error');
      });

    return () => {
      active = false;
      window.clearTimeout(slowTimer);
    };
  }, []);

  if (status === 'ok' || status === 'checking') {
    return null;
  }

  if (status === 'slow') {
    return (
      <div className="health-banner" role="status" aria-live="polite">
        <Loader2 size={15} />
        <span>Waking up backend server…</span>
      </div>
    );
  }

  return (
    <div className="health-banner error" role="alert">
      <WifiOff size={15} />
      <span>Backend database is temporarily unreachable. Try refreshing shortly.</span>
    </div>
  );
}
