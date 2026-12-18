import { BrowserRouter, Route, Routes, useParams } from 'react-router-dom';
import { QrCode, Ticket, Users } from 'lucide-react';

function HomePage() {
  return (
    <main className="app-shell">
      <section className="card">
        <h1 className="title-row">
          <Users size={24} />
          <span>Walk-in Queue &amp; QR Token Manager</span>
        </h1>
        <p className="muted">
          Organizer console and walk-in queue management scaffold ready.
        </p>
      </section>
    </main>
  );
}

function JoinQueuePage() {
  const { slug } = useParams();
  return (
    <main className="app-shell">
      <section className="card">
        <h1 className="title-row">
          <QrCode size={24} />
          <span>Join Queue: {slug}</span>
        </h1>
        <p className="muted">Walk-in check-in view placeholder for queue "{slug}".</p>
      </section>
    </main>
  );
}

function TokenPassPage() {
  const { tokenId } = useParams();
  return (
    <main className="app-shell">
      <section className="card">
        <h1 className="title-row">
          <Ticket size={24} />
          <span>Token Pass: {tokenId}</span>
        </h1>
        <p className="muted">Live auto-expiring QR token pass placeholder.</p>
      </section>
    </main>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/q/:slug" element={<JoinQueuePage />} />
        <Route path="/pass/:tokenId" element={<TokenPassPage />} />
      </Routes>
    </BrowserRouter>
  );
}
