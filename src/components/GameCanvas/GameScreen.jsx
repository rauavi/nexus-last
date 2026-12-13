import { useCallback, useEffect, useState } from 'react';
import { MousePointer2, Map as MapIcon, User } from 'lucide-react';
import { useGameStore } from '../../store/useGameStore';
import { usePlayerStore } from '../../store/usePlayerStore';
import { useMissionStore } from '../../store/useMissionStore';
import { input } from '../../systems/InputSystem';
import { missions } from '../../systems/MissionSystem';
import { audio } from '../../systems/AudioSystem';
import { MissionComplete, MissionFailed } from '../HUD/MissionOverlays';
import { isTouchDevice } from '../../utils/device';
import { GameCanvas } from './GameCanvas';
import { GameHUD } from '../HUD/GameHUD';
import { Tutorial } from '../HUD/Tutorial';
import { TouchControls } from '../HUD/TouchControls';
import { PauseMenu } from '../Menus/PauseMenu';

// The 'game' screen: the gameplay canvas plus its HTML overlays (HUD, touch
// controls, tutorial, pause, "click to take control"). Also owns the
// screen-level hotkeys.
//
// Pointer lock flow (desktop):
//   click overlay → lock → play → Esc (browser releases lock) → pause menu
//   → Resume (a click, so the browser allows locking again).
// Touch devices never lock the pointer; the TouchControls overlay is used instead.
export function GameScreen() {
  const paused = useGameStore((s) => s.paused);
  const viewMode = useGameStore((s) => s.viewMode);
  const setPaused = useGameStore((s) => s.setPaused);
  const setViewMode = useGameStore((s) => s.setViewMode);
  const toggleDebug = useGameStore((s) => s.toggleDebug);
  const dead = usePlayerStore((s) => s.dead);
  const status = useMissionStore((s) => s.status);
  const setScreen = useGameStore((s) => s.setScreen);
  const [locked, setLocked] = useState(false);
  // Which end-of-mission screen is up (they appear after a short beat).
  const [overlay, setOverlay] = useState(null); // null | 'complete' | 'failed'
  const touch = isTouchDevice();

  // Losing pointer lock while playing means the player pressed Esc → pause.
  useEffect(
    () =>
      input.onLockChange((isLocked) => {
        setLocked(isLocked);
        const s = useGameStore.getState();
        const isDead = usePlayerStore.getState().dead;
        const ended = useMissionStore.getState().status !== 'active';
        if (!isLocked && s.viewMode === 'walk' && !s.paused && s.screen === 'game' && !isDead && !ended) s.setPaused(true);
      }),
    []
  );

  // Mission over: let the moment play (explosion, death fall), then show the
  // results and free the mouse so the buttons can be clicked.
  useEffect(() => {
    if (status !== 'complete' && status !== 'failed') {
      setOverlay(null);
      return;
    }
    const id = setTimeout(
      () => {
        setOverlay(status);
        input.releaseLock();
        if (status === 'complete') setPaused(true); // freeze the world behind the results
      },
      status === 'complete' ? 2200 : 1400
    );
    return () => clearTimeout(id);
  }, [status, setPaused]);

  useEffect(() => {
    if (dead) input.releaseLock();
  }, [dead]);

  const goWalk = useCallback(() => {
    setViewMode('walk');
    setPaused(false);
    input.requestLock();
  }, [setViewMode, setPaused]);

  const goMap = useCallback(() => {
    setViewMode('map'); // set first so the lock-release below doesn't trigger pause
    setPaused(false);
    input.releaseLock();
  }, [setViewMode, setPaused]);

  const resume = useCallback(() => {
    setPaused(false);
    if (useGameStore.getState().viewMode === 'walk') input.requestLock();
  }, [setPaused]);

  const takeControl = useCallback(() => {
    setPaused(false);
    setViewMode('walk');
    if (!touch) input.requestLock();
  }, [setPaused, setViewMode, touch]);

  const redeploy = useCallback(() => {
    audio.ui('uplink');
    missions.resumeFromCheckpoint();
    takeControl();
  }, [takeControl]);

  const restart = useCallback(() => {
    audio.ui('uplink');
    missions.restart();
    takeControl();
  }, [takeControl]);

  const nextMission = useCallback(() => setScreen('deploy'), [setScreen]); // currentMission already advanced
  const toMenu = useCallback(() => setScreen('menu'), [setScreen]);

  useEffect(() => {
    const onKey = (e) => {
      const s = useGameStore.getState();
      if (useMissionStore.getState().status === 'complete') return; // results screen owns the keys
      if (e.code === 'F3' || e.code === 'Backquote') {
        e.preventDefault();
        toggleDebug();
      } else if (e.code === 'KeyM' && !s.paused) {
        if (s.viewMode === 'walk') goMap();
        else goWalk();
      } else if (e.code === 'Escape') {
        // In walk mode the browser's own Esc handling releases the lock (→ pause).
        if (s.panel) return;
        if (s.paused) resume();
        else if (s.viewMode === 'map' || !input.locked) setPaused(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [goMap, goWalk, resume, setPaused, toggleDebug]);

  const needsClick = !touch && viewMode === 'walk' && !paused && !locked && !dead;

  return (
    <div className="layer game">
      <GameCanvas />
      <GameHUD touch={touch} />
      {!paused && !dead && <Tutorial touch={touch} />}
      {touch && viewMode === 'walk' && !paused && !dead && <TouchControls onPause={() => setPaused(true)} />}

      <div className={`game__modes ${touch && viewMode === 'walk' ? 'is-touch' : ''}`}>
        <button className={`icon-btn ${viewMode === 'walk' ? 'is-active' : ''}`} onClick={goWalk} aria-label="Control the operative">
          <User size={18} />
        </button>
        <button className={`icon-btn ${viewMode === 'map' ? 'is-active' : ''}`} onClick={goMap} aria-label="Tactical map">
          <MapIcon size={18} />
        </button>
      </div>

      {needsClick && (
        <button className="take-control" onClick={() => input.requestLock()}>
          <MousePointer2 size={22} />
          <span className="take-control__title">Click to take control</span>
          <span className="take-control__sub">Mouse to look · WASD to move · Click to fire · Esc to pause</span>
        </button>
      )}

      {overlay === 'failed' && <MissionFailed onCheckpoint={redeploy} onRestart={restart} onMenu={toMenu} />}
      {overlay === 'complete' && <MissionComplete onNext={nextMission} onReplay={restart} onMenu={toMenu} />}

      {paused && !overlay && <PauseMenu onResume={resume} onMap={goMap} onRestart={restart} />}
    </div>
  );
}
