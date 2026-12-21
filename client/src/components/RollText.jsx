export default function RollText({ text }) {
  return (
    <span className="roll-wrap">
      {Array.from(text).map((ch, idx) => (
        <span
          key={`${ch}-${idx}`}
          className="roll-char"
          style={{ transitionDelay: `${idx * 14}ms` }}
        >
          {ch === ' ' ? '\u00a0' : ch}
        </span>
      ))}
    </span>
  );
}
