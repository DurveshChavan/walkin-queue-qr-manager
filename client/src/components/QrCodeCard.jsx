import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Download } from 'lucide-react';

export default function QrCodeCard({ queue }) {
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [copied, setCopied] = useState(false);
  const frameRef = useRef(null);

  const publicUrl = `${window.location.origin}/q/${queue.slug}`;

  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(publicUrl, {
      width: 512,
      margin: 2,
      color: {
        dark: '#050E14',
        light: '#FFFFFF',
      },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });

    return () => {
      cancelled = true;
    };
  }, [publicUrl]);

  function handleMove(event) {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const el = frameRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width - 0.5;
    const y = (event.clientY - rect.top) / rect.height - 0.5;
    el.style.transform = `perspective(600px) rotateX(${(-y * 6).toFixed(2)}deg) rotateY(${(x * 6).toFixed(2)}deg)`;
  }

  function handleLeave() {
    if (frameRef.current) frameRef.current.style.transform = '';
  }

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(publicUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = publicUrl;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1800);
      } finally {
        document.body.removeChild(ta);
      }
    }
  }

  function handleDownload() {
    if (!qrDataUrl) return;
    const link = document.createElement('a');
    link.href = qrDataUrl;
    link.download = `qr-${queue.slug}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  return (
    <section className="card" aria-label="Desk QR pass">
      <div className="card-head" style={{ marginBottom: '10px' }}>
        <h3>Desk QR pass</h3>
      </div>

      <div className="qr-box">
        <div
          ref={frameRef}
          className="qr-frame"
          onMouseMove={handleMove}
          onMouseLeave={handleLeave}
          data-ring
        >
          {qrDataUrl ? (
            <img src={qrDataUrl} alt={`QR code for ${queue.name}`} />
          ) : (
            <div style={{ width: 164, height: 164, display: 'grid', placeItems: 'center', color: '#56636D' }}>
              Generating…
            </div>
          )}
        </div>

        <div className="qr-link-display mono" title={publicUrl}>
          {publicUrl}
        </div>

        {/* Stacked full-width buttons eliminate card overflow on narrow sidebars */}
        <div className="qr-actions">
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleDownload}
            disabled={!qrDataUrl}
            data-ring
          >
            <Download size={16} />
            <span>Download QR PNG</span>
          </button>

          <button type="button" className="btn btn-fill" onClick={handleCopy} data-ring>
            {copied ? <Check size={16} /> : <Copy size={16} />}
            <span>{copied ? 'Copied link' : 'Copy link'}</span>
          </button>

          <a
            href={`/q/${queue.slug}`}
            target="_blank"
            rel="noreferrer"
            className="pen-link"
            style={{ alignSelf: 'center', marginTop: 2 }}
            data-ring
          >
            Open public join page
          </a>
        </div>
      </div>
    </section>
  );
}
