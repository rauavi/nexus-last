import { useEffect, useState } from 'react';
import { Monitor, Smartphone, RotateCcw } from 'lucide-react';
import { isTouchDevice } from '../../utils/device';
import { useSettingsStore } from '../../store/useSettingsStore';
import { BINDING_LABELS, RESERVED_KEYS, keyLabel } from '../../config/controls';
import { audio } from '../../systems/AudioSystem';

// Controls reference + key rebinding.
// Desktop: every rebindable action shows its key; click it, then press a new key.
// If that key was used by another action, the two swap, so nothing is ever unbound.

const FIXED = [
  { keys: ['Mouse'], action: 'Look / aim camera' },
  { keys: ['LMB'], action: 'Fire' },
  { keys: ['RMB'], action: 'Aim (shoulder view)' },
  { keys: ['↑', '↓', '←', '→'], action: 'Move (always available)' },
  { keys: ['M'], action: 'Tactical map' },
  { keys: ['Esc'], action: 'Pause' },
];

const MOBILE = [
  { control: 'Left joystick', action: 'Move · push fully to sprint (uses suit energy)' },
  { control: 'Drag right side', action: 'Look / aim camera' },
  { control: 'Fire button', action: 'Shoot' },
  { control: 'Aim button', action: 'Toggle shoulder aim' },
  { control: 'Jump button', action: 'Jump' },
  { control: 'Reload button', action: 'Reload' },
  { control: 'Use button', action: 'Interact · appears near terminals, cores and logs' },
  { control: 'Pause icon', action: 'Pause menu' },
];

function Rebinder() {
  const bindings = useSettingsStore((s) => s.keyBindings);
  const bindKey = useSettingsStore((s) => s.bindKey);
  const resetBindings = useSettingsStore((s) => s.resetBindings);
  const [listening, setListening] = useState(null);
  const [note, setNote] = useState('');

  useEffect(() => {
    if (!listening) return undefined;
    // Capture phase on window: runs before the pause menu's Esc handler and the
    // game's own input, so the key press is used only for binding.
    const onKey = (e) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.code === 'Escape') {
        setListening(null);
        setNote('');
        return;
      }
      if (RESERVED_KEYS.has(e.code) || e.code.startsWith('Arrow')) {
        setNote(`${keyLabel(e.code)} is reserved — choose another key.`);
        audio.ui('denied');
        return;
      }
      const clash = Object.keys(bindings).find((a) => bindings[a] === e.code && a !== listening);
      bindKey(listening, e.code);
      setNote(clash ? `Swapped with ${BINDING_LABELS[clash]}.` : '');
      setListening(null);
      audio.ui('confirm');
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [listening, bindings, bindKey]);

  return (
    <>
      <div className="rebind">
        {Object.keys(BINDING_LABELS).map((action) => (
          <div key={action} className="rebind__row">
            <span className="binding__action">{BINDING_LABELS[action]}</span>
            <button
              className={`rebind__key ${listening === action ? 'is-listening' : ''}`}
              onClick={() => {
                audio.ui('select');
                setNote('');
                setListening(listening === action ? null : action);
              }}
              aria-label={`${BINDING_LABELS[action]}: ${keyLabel(bindings[action])}. Click to change.`}
            >
              {listening === action ? 'Press a key…' : keyLabel(bindings[action])}
            </button>
          </div>
        ))}
      </div>
      <p className="field__desc" role="status">
        {listening ? 'Press the new key, or Esc to cancel.' : note || 'Click a key to change it.'}
      </p>
      <button
        className="btn btn--ghost"
        onClick={() => {
          audio.ui('back');
          resetBindings();
          setNote('Default keys restored.');
        }}
      >
        <RotateCcw size={14} /> Restore default keys
      </button>
    </>
  );
}

export function ControlsPanel() {
  const [tab, setTab] = useState(isTouchDevice() ? 'mobile' : 'desktop');
  return (
    <div className="controls">
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'desktop'} className="tab" onClick={() => setTab('desktop')}>
          <Monitor size={16} /> Keyboard &amp; mouse
        </button>
        <button role="tab" aria-selected={tab === 'mobile'} className="tab" onClick={() => setTab('mobile')}>
          <Smartphone size={16} /> Touch
        </button>
      </div>

      {tab === 'desktop' ? (
        <>
          <h3 className="settings__heading">Key bindings</h3>
          <Rebinder />
          <h3 className="settings__heading" style={{ marginTop: 18 }}>
            Fixed controls
          </h3>
          <ul className="binding-list">
            {FIXED.map((b) => (
              <li key={b.action} className="binding">
                <span className="binding__keys">
                  {b.keys.map((k) => (
                    <kbd key={k} className="kbd">
                      {k}
                    </kbd>
                  ))}
                </span>
                <span className="binding__action">{b.action}</span>
              </li>
            ))}
          </ul>
          <p className="field__desc">
            Click the game to lock the mouse pointer for full camera control. Press Esc to release it. Sprinting uses suit energy, which
            refills when you stop.
          </p>
        </>
      ) : (
        <>
          <div className="touch-mock" aria-hidden="true">
            <div className="touch-mock__stick">
              <span />
            </div>
            <div className="touch-mock__look">drag to look</div>
            <div className="touch-mock__buttons">
              <span className="tm tm--fire">FIRE</span>
              <span className="tm tm--aim">AIM</span>
              <span className="tm tm--jump">JUMP</span>
              <span className="tm tm--reload">R</span>
              <span className="tm tm--use">USE</span>
            </div>
          </div>
          <ul className="binding-list">
            {MOBILE.map((b) => (
              <li key={b.control} className="binding">
                <span className="binding__keys">
                  <span className="kbd kbd--wide">{b.control}</span>
                </span>
                <span className="binding__action">{b.action}</span>
              </li>
            ))}
          </ul>
          <p className="field__desc">Landscape orientation is recommended. On phones the minimap is hidden; follow the orange objective marker.</p>
        </>
      )}
    </div>
  );
}
