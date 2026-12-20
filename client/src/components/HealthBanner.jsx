import { useEffect, useState } from 'react';
import { Loader2, WifiOff } from 'lucide-react';
import { healthApi } from '../api/client.js';

export default function HealthBanner() {
  const [status, setStatus] = useState('checking'); // checking | ok | slow | error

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
        if (res?.ready === false) {
          setStatus('error');
        } else {
          setStatus('ok');
        }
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
        <span>Waking up backend server… this may take a few seconds on first load.</span>
      </div>
    );
  }

  return (
    <div className="health-banner error" role="alert">
      <WifiOff size={15} />
      <span>Backend database is temporarily unreachable. Please try refreshing in a moment.</span>
    </div>
  );
}
