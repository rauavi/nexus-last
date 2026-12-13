import { useEffect, useRef } from 'react';

/**
 * Developer FPS readout. Counts animation frames and updates twice a second.
 * It writes straight to the DOM (no React state) so measuring FPS doesn't
 * itself cause re-renders.
 */
export function FpsCounter() {
  const ref = useRef();

  useEffect(() => {
    let frames = 0;
    let last = performance.now();
    let raf;
    const loop = (now) => {
      frames++;
      if (now - last >= 500) {
        const fps = Math.round((frames * 1000) / (now - last));
        if (ref.current) {
          ref.current.textContent = `${fps} FPS`;
          ref.current.dataset.level = fps >= 50 ? 'good' : fps >= 30 ? 'ok' : 'bad';
        }
        frames = 0;
        last = now;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  return <div ref={ref} className="fps" aria-hidden="true" />;
}
