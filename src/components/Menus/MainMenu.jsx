import { useEffect, useRef, useState } from 'react';
import { Maximize, Minimize, Volume2, VolumeX } from 'lucide-react';
import { useGameStore } from '../../store/useGameStore';
import { useProgressStore } from '../../store/useProgressStore';
import { useSettingsStore } from '../../store/useSettingsStore';
import { getMission } from '../../data/missions';
import { audio } from '../../systems/AudioSystem';
import { toggleFullscreen, useFullscreen, isFullscreenSupported } from '../../utils/fullscreen';
import { SignalWave } from './SignalWave';
import { ConfirmDialog } from './ConfirmDialog';
import { MenuPanel } from './MenuPanel';
import { MissionsPanel } from './MissionsPanel';
import { SettingsPanel } from './SettingsPanel';
import { ControlsPanel } from './ControlsPanel';
import { AboutPanel } from './AboutPanel';

const PANELS = {
  missions: { title: 'Missions', eyebrow: 'Operations log', Component: MissionsPanel },
  settings: { title: 'Settings', eyebrow: 'Suit configuration', Component: SettingsPanel },
  controls: { title: 'Controls', eyebrow: 'Input reference', Component: ControlsPanel },
  about: { title: 'About', eyebrow: 'Mission file', Component: AboutPanel },
};

export function MainMenu() {
  const setScreen = useGameStore((s) => s.setScreen);
  const panel = useGameStore((s) => s.panel);
  const openPanel = useGameStore((s) => s.openPanel);
  const closePanel = useGameStore((s) => s.closePanel);
  const { hasSave, currentMission, highScore, xp, startNewGame } = useProgressStore();
  const muted = useSettingsStore((s) => s.muted);
  const setSetting = useSettingsStore((s) => s.setSetting);
  const fullscreen = useFullscreen();
  const [confirmNew, setConfirmNew] = useState(false);
  const listRef = useRef();

  const beginNewGame = () => {
    startNewGame();
    setScreen('intro');
  };

  const items = [
    {
      id: 'new',
      label: 'New Game',
      hint: 'Begin the investigation',
      action: () => (hasSave ? setConfirmNew(true) : beginNewGame()),
    },
    {
      id: 'continue',
      label: 'Continue',
      hint: hasSave
        ? `M-0${currentMission} · ${getMission(currentMission).title}`
        : 'No saved signal found',
      disabled: !hasSave,
      action: () => setScreen('deploy'),
    },
    { id: 'missions', label: 'Missions', hint: 'Four operations', action: () => openPanel('missions') },
    { id: 'settings', label: 'Settings', hint: 'Graphics · audio · input', action: () => openPanel('settings') },
    { id: 'controls', label: 'Controls', hint: 'Keyboard, mouse & touch', action: () => openPanel('controls') },
    { id: 'about', label: 'About', hint: 'Story & credits', action: () => openPanel('about') },
  ];

  // Arrow-key navigation through the menu, like a console game.
  useEffect(() => {
    if (panel || confirmNew) return;
    const onKey = (e) => {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      const buttons = [...listRef.current.querySelectorAll('button:not(:disabled)')];
      if (!buttons.length) return;
      e.preventDefault();
      const i = buttons.indexOf(document.activeElement);
      const next = e.key === 'ArrowDown' ? (i + 1) % buttons.length : (i - 1 + buttons.length) % buttons.length;
      buttons[i === -1 ? 0 : next].focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [panel, confirmNew]);

  // Focus the first menu item on arrival so keyboard players can start at once.
  useEffect(() => {
    if (!panel) listRef.current?.querySelector('button:not(:disabled)')?.focus({ preventScroll: true });
  }, [panel]);

  const ActivePanel = panel ? PANELS[panel] : null;

  return (
    <div className={`layer menu ${panel ? 'has-panel' : ''}`}>
      <div className="menu__shade" aria-hidden="true" />

      <header className="menu__topbar">
        <div className="menu__status">
          <span className="dot-live" />
          <span>Pathfinder uplink · Halcyon City, Meridian-4</span>
        </div>
        <div className="menu__tools">
          <button
            className="icon-btn"
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            onClick={() => setSetting('muted', !muted)}
          >
            {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
          </button>
          {isFullscreenSupported() && (
            <button
              className="icon-btn"
              aria-label={fullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
              onClick={toggleFullscreen}
            >
              {fullscreen ? <Minimize size={18} /> : <Maximize size={18} />}
            </button>
          )}
        </div>
      </header>

      <main className="menu__main">
        <div className="menu__brand">
          <div className="eyebrow">Transmission · Year 2189</div>
          <h1 className="title" data-text="NEXUS">
            NEXUS
          </h1>
          <div className="subtitle">
            <span className="subtitle__rule" />
            The Last Signal
            <span className="subtitle__rule" />
          </div>
          <p className="tagline">“The future is silent. Something is still alive.”</p>
        </div>

        <nav className="menu__list" ref={listRef} aria-label="Main menu">
          {items.map((item, i) => (
            <button
              key={item.id}
              className="menu-item"
              style={{ '--i': i }}
              disabled={item.disabled}
              onMouseEnter={() => !item.disabled && audio.ui('hover')}
              onFocus={() => audio.ui('hover')}
              onClick={() => {
                audio.ui('select');
                item.action();
              }}
            >
              <span className="menu-item__index">0{i + 1}</span>
              <span className="menu-item__text">
                <span className="menu-item__label">{item.label}</span>
                <span className="menu-item__hint">{item.hint}</span>
              </span>
              <span className="menu-item__arrow" aria-hidden="true">
                ▸
              </span>
            </button>
          ))}
        </nav>
      </main>

      <footer className="menu__footer">
        <div className="menu__signal">
          <SignalWave />
          <div>
            <div className="menu__meta-label">Signal source</div>
            <div className="menu__meta-value">1420.405 MHz · 2.4 km</div>
          </div>
        </div>
        <div className="menu__meta">
          <div>
            <div className="menu__meta-label">Best score</div>
            <div className="menu__meta-value">{String(highScore).padStart(6, '0')}</div>
          </div>
          <div>
            <div className="menu__meta-label">Operative XP</div>
            <div className="menu__meta-value">{xp}</div>
          </div>
          <div>
            <div className="menu__meta-label">Build</div>
            <div className="menu__meta-value">v1.0</div>
          </div>
        </div>
        <div className="menu__rotate-hint">Rotate to landscape for gameplay</div>
      </footer>

      {ActivePanel && (
        <MenuPanel
          title={ActivePanel.title}
          eyebrow={ActivePanel.eyebrow}
          onClose={() => {
            audio.ui('back');
            closePanel();
          }}
        >
          <ActivePanel.Component />
        </MenuPanel>
      )}

      {confirmNew && (
        <ConfirmDialog
          title="Start a new campaign?"
          body="Your saved mission progress will be replaced. Settings and best score are kept."
          confirmLabel="Start new game"
          onCancel={() => setConfirmNew(false)}
          onConfirm={() => {
            setConfirmNew(false);
            beginNewGame();
          }}
        />
      )}
    </div>
  );
}
