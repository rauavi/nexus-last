import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle } from 'lucide-react';
import { audio } from '../../systems/AudioSystem';

/** Modal confirmation for destructive actions (overwrite / reset progress). */
export function ConfirmDialog({ title, body, confirmLabel = 'Confirm', danger = true, onConfirm, onCancel }) {
  const cancelRef = useRef();

  useEffect(() => {
    cancelRef.current?.focus();
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        audio.ui('back');
        onCancel();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onCancel]);

  // Rendered into <body> through a portal so a parent panel's backdrop-filter
  // (which creates a new containing block) can't trap or clip the dialog.
  return createPortal(
    <div className="dialog-backdrop" role="presentation" onClick={onCancel}>
      <div
        className="dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="dialog-title"
        aria-describedby="dialog-body"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="dialog__icon">
          <AlertTriangle size={22} />
        </div>
        <h2 id="dialog-title" className="dialog__title">
          {title}
        </h2>
        <p id="dialog-body" className="dialog__body">
          {body}
        </p>
        <div className="dialog__actions">
          <button
            ref={cancelRef}
            className="btn btn--ghost"
            onClick={() => {
              audio.ui('back');
              onCancel();
            }}
          >
            Cancel
          </button>
          <button
            className={`btn ${danger ? 'btn--danger' : 'btn--primary'}`}
            onClick={() => {
              audio.ui('confirm');
              onConfirm();
            }}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
