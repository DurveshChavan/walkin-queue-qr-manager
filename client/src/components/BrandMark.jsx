import { Ticket } from 'lucide-react';

export default function BrandMark({ label = 'Walk-in Queue' }) {
  return (
    <div className="brand">
      <span className="brand-mark" aria-hidden="true">
        <Ticket size={18} strokeWidth={2} />
      </span>
      <span>{label}</span>
    </div>
  );
}
