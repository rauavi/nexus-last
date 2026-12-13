import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';

/** Slide-in side panel used by Missions, Settings, Controls and About. */
export function MenuPanel({ title, eyebrow, onClose, children }) {
  const ref = useRef();

  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <>
      <div className="panel-scrim" onClick={onClose} aria-hidden="true" />
      <section className="panel" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={ref}>
        <header className="panel__header">
          <div>
            <div className="eyebrow">{eyebrow}</div>
            <h2 className="panel__title">{title}</h2>
          </div>
          <button className="icon-btn" aria-label="Close panel" onClick={onClose}>
            <X size={18} />
          </button>
        </header>
        <div className="panel__body">{children}</div>
        <footer className="panel__footer">
          <span className="kbd">Esc</span> to close
        </footer>
      </section>
    </>
  );
}
