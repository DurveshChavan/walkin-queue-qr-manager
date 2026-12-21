import { ArrowRight } from 'lucide-react';

export default function ArrowRelay({ size = 16 }) {
  return (
    <span className="arrow-track" aria-hidden="true">
      <ArrowRight size={size} className="arrow-out" strokeWidth={2} />
      <ArrowRight size={size} className="arrow-in" strokeWidth={2} />
    </span>
  );
}
