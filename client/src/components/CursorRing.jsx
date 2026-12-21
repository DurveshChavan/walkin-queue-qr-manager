import { useEffect, useRef } from 'react';

export default function CursorRing() {
  const ringRef = useRef(null);

  useEffect(() => {
    const canHover =
      window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    const prefersReduced =
      window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!canHover || prefersReduced || !ringRef.current) return undefined;

    const ring = ringRef.current;
    let mx = -100;
    let my = -100;
    let rx = -100;
    let ry = -100;
    let rafId = null;

    const tick = () => {
      rx += (mx - rx) * 0.2;
      ry += (my - ry) * 0.2;
      ring.style.transform = `translate3d(${rx.toFixed(1)}px, ${ry.toFixed(1)}px, 0)`;
      rafId = window.requestAnimationFrame(tick);
    };

    const onMove = (event) => {
      mx = event.clientX;
      my = event.clientY;
      ring.classList.add('visible');
      const interactive = event.target?.closest?.('a, button, input, [data-ring]');
      ring.classList.toggle('active', Boolean(interactive));
      if (!rafId) rafId = window.requestAnimationFrame(tick);
    };

    const onLeave = () => {
      ring.classList.remove('visible', 'active');
    };

    document.addEventListener('mousemove', onMove, { passive: true });
    document.addEventListener('mouseleave', onLeave);

    return () => {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseleave', onLeave);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  return <div ref={ringRef} className="cursor-ring" aria-hidden="true" />;
}
