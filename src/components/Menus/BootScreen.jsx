import { useEffect, useState } from 'react';
import { useGameStore } from '../../store/useGameStore';
import { audio } from '../../systems/AudioSystem';

// "Press any key" splash. Browsers only allow audio after a user gesture,
// so this first interaction both unlocks sound and starts the ambient track.
const BOOT_LINES = [
  'PATHFINDER OS v7.21 — SECURE BOOT',
  'SUIT TELEMETRY ............ ONLINE',
  'DEEP-SPACE RELAY .......... LOCKED',
  'ANOMALOUS SIGNAL .......... DETECTED',
];

export function BootScreen() {
  const setScreen = useGameStore((s) => s.setScreen);
  const [shown, setShown] = useState(0);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (shown >= BOOT_LINES.length) return;
    const id = setTimeout(() => setShown((n) => n + 1), 380);
    return () => clearTimeout(id);
  }, [shown]);

  useEffect(() => {
    let done = false;
    const start = (e) => {
      if (done) return;
      // Ignore modifier/system keys like Alt-Tab.
      if (e.type === 'keydown' && (e.metaKey || e.altKey || e.ctrlKey || e.key === 'Tab')) return;
      done = true;
      audio.unlock();
      audio.ui('uplink');
      audio.startAmbient();
      setLeaving(true);
      setTimeout(() => setScreen('menu'), 650);
    };
    window.addEventListener('keydown', start);
    window.addEventListener('pointerdown', start);
    return () => {
      window.removeEventListener('keydown', start);
      window.removeEventListener('pointerdown', start);
    };
  }, [setScreen]);

  return (
    <div className={`layer boot ${leaving ? 'is-leaving' : ''}`}>
      <div className="boot__log" aria-hidden="true">
        {BOOT_LINES.slice(0, shown).map((line) => (
          <div key={line} className="boot__line">
            {line}
          </div>
        ))}
      </div>

      <div className="boot__center">
        <div className="boot__mark" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
        <h1 className="boot__title">NEXUS</h1>
        <p className="boot__sub">The Last Signal</p>
        <button className="boot__prompt" autoFocus>
          <span className="dot-live" /> Click or press any key to establish uplink
        </button>
        <p className="boot__note">Headphones recommended · Audio starts quietly</p>
      </div>
    </div>
  );
}
