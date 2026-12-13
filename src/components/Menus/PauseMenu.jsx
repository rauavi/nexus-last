import { useEffect, useRef, useState } from 'react';
import { ConfirmDialog } from './ConfirmDialog';
import { useGameStore } from '../../store/useGameStore';
import { audio } from '../../systems/AudioSystem';
import { MenuPanel } from './MenuPanel';
import { SettingsPanel } from './SettingsPanel';
import { ControlsPanel } from './ControlsPanel';

const PANELS = {
  settings: { title: 'Settings', eyebrow: 'Suit configuration', Component: SettingsPanel },
  controls: { title: 'Controls', eyebrow: 'Input reference', Component: ControlsPanel },
};

/** In-game pause menu. `onResume` is called from the click so pointer lock can re-engage. */
export function PauseMenu({ onResume, onMap, onRestart }) {
  const setScreen = useGameStore((s) => s.setScreen);
  const panel = useGameStore((s) => s.panel);
  const openPanel = useGameStore((s) => s.openPanel);
  const closePanel = useGameStore((s) => s.closePanel);
  const debug = useGameStore((s) => s.debug);
  const toggleDebug = useGameStore((s) => s.toggleDebug);
  const first = useRef();
  // Restart and Main menu throw away the current run, so they ask first.
  const [confirm, setConfirm] = useState(null);

  useEffect(() => {
    if (!panel && !confirm) first.current?.focus();
  }, [panel, confirm]);

  const items = [
    { label: 'Resume', action: onResume, ref: first },
    { label: 'Restart mission', action: () => setConfirm('restart') },
    { label: 'Tactical map', action: onMap },
    { label: debug ? 'Hide debug overlay' : 'Show debug overlay', action: toggleDebug },
    { label: 'Settings', action: () => openPanel('settings') },
    { label: 'Controls', action: () => openPanel('controls') },
    { label: 'Main menu', action: () => setConfirm('menu') },
  ];
  const CONFIRMS = {
    restart: {
      title: 'Restart mission?',
      body: 'Objectives, score and checkpoints from this attempt will be lost. Campaign progress is kept.',
      label: 'Restart',
      run: onRestart,
    },
    menu: {
      title: 'Leave the mission?',
      body: 'This attempt will end and its score will not be saved. Completed missions and XP are kept.',
      label: 'Main menu',
      run: () => setScreen('menu'),
    },
  };
  const ask = confirm ? CONFIRMS[confirm] : null;

  const Active = panel ? PANELS[panel] : null;

  return (
    <div className="pause">
      <div className="pause__card" role="dialog" aria-modal="true" aria-label="Paused">
        <div className="eyebrow">Suit systems on standby</div>
        <h2 className="pause__title">Paused</h2>
        <nav className="pause__list">
          {items.map((item) => (
            <button
              key={item.label}
              ref={item.ref}
              className="menu-item menu-item--compact"
              onMouseEnter={() => audio.ui('hover')}
              onClick={() => {
                audio.ui('select');
                item.action();
              }}
            >
              <span className="menu-item__text">
                <span className="menu-item__label">{item.label}</span>
              </span>
              <span className="menu-item__arrow" aria-hidden="true">
                ▸
              </span>
            </button>
          ))}
        </nav>
      </div>
      {ask && (
        <ConfirmDialog
          title={ask.title}
          body={ask.body}
          confirmLabel={ask.label}
          onCancel={() => setConfirm(null)}
          onConfirm={() => {
            setConfirm(null);
            ask.run();
          }}
        />
      )}
      {Active && (
        <MenuPanel title={Active.title} eyebrow={Active.eyebrow} onClose={closePanel}>
          <Active.Component />
        </MenuPanel>
      )}
    </div>
  );
}
