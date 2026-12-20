import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Download, ExternalLink, QrCode } from 'lucide-react';

export default function QrCodeCard({ queue }) {
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [copied, setCopied] = useState(false);

  const publicUrl = `${window.location.origin}/q/${queue.slug}`;

  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(publicUrl, {
      width: 512,
      margin: 2,
      color: {
        dark: '#14181F',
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
    <section className="card">
      <div className="card-header" style={{ marginBottom: '0.75rem' }}>
        <div>
          <h3 style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
            <QrCode size={18} />
            <span>Desk QR Pass</span>
          </h3>
          <p className="subtle">Scan to join without login.</p>
        </div>
      </div>

      <div className="qr-card-body">
        <div className="qr-frame">
          {qrDataUrl ? (
            <img src={qrDataUrl} alt={`QR code for ${queue.name}`} />
          ) : (
            <div style={{ width: 176, height: 176, display: 'grid', placeItems: 'center', color: 'var(--ink-muted)' }}>
              Generating…
            </div>
          )}
        </div>

        <div className="qr-link-box" title={publicUrl}>
          {publicUrl}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem', width: '100%' }}>
          <button type="button" className="btn btn-primary btn-sm" onClick={handleDownload} disabled={!qrDataUrl}>
            <Download size={14} />
            <span>Download PNG</span>
          </button>
          <button type="button" className="btn btn-sm" onClick={handleCopy}>
            {copied ? <Check size={14} /> : <Copy size={14} />}
            <span>{copied ? 'Copied' : 'Copy Link'}</span>
          </button>
        </div>

        <a
          href={`/q/${queue.slug}`}
          target="_blank"
          rel="noreferrer"
          className="btn btn-ghost btn-sm btn-block"
        >
          <ExternalLink size={14} />
          <span>Open Public Join Page</span>
        </a>
      </div>
    </section>
  );
}
