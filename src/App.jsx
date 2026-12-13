import { useEffect, useState } from 'react';
import { useGameStore } from './store/useGameStore';
import { useSettingsStore } from './store/useSettingsStore';
import { useAudioSettingsSync, useInputSettingsSync } from './hooks/useAudioSettingsSync';
import { hasWebGL } from './utils/device';
import { BackgroundCanvas } from './components/GameCanvas/BackgroundCanvas';
import { BootScreen } from './components/Menus/BootScreen';
import { MainMenu } from './components/Menus/MainMenu';
import { DeployScreen } from './components/Menus/DeployScreen';
import { Unsupported } from './components/Menus/Unsupported';
import { IntroSequence } from './components/Intro/IntroSequence';
import { FpsCounter } from './components/HUD/FpsCounter';
import { GameScreen } from './components/GameCanvas/GameScreen';
import { CrashBoundary, CrashScreen, DevCrashTrigger } from './components/Menus/CrashScreen';

/**
 * Phones (and desktops under memory pressure) can take the GPU away from a
 * page — the "WebGL context lost" event. The 3D canvas can't recover its
 * scene by itself, so we show a clear message with a Reload button instead of
 * a frozen black screen. The event fires on the <canvas>, and it doesn't
 * bubble, so we listen in the capture phase on the whole document.
 */
function useContextLost() {
  const [lost, setLost] = useState(false);
  useEffect(() => {
    const onLost = (e) => {
      // R3F deliberately drops the context of a canvas it has removed (menu →
      // game swap), so only a canvas still on the page counts as a real loss.
      if (e.target instanceof HTMLCanvasElement && e.target.isConnected) {
        e.preventDefault(); // tells the browser we'd like the context back
        setLost(true);
      }
    };
    document.addEventListener('webglcontextlost', onLost, true);
    return () => document.removeEventListener('webglcontextlost', onLost, true);
  }, []);
  return lost;
}

// Top-level layout: a 3D canvas at the back with the current screen's HTML
// interface layered on top. The menu canvas stays mounted across boot, menu,
// intro and deploy so the backdrop never reloads; entering the game swaps it
// for the gameplay canvas (only one WebGL scene renders at a time).
export default function App() {
  useAudioSettingsSync();
  useInputSettingsSync();
  const screen = useGameStore((s) => s.screen);
  const cameraMode = useGameStore((s) => s.cameraMode);
  const showFps = useSettingsStore((s) => s.showFps);
  const [webglOk] = useState(hasWebGL);
  const contextLost = useContextLost();

  if (!webglOk) return <Unsupported />;

  if (contextLost) {
    return (
      <CrashScreen
        title="Graphics were reset"
        message="Your device paused the 3D graphics (this can happen when memory runs low or the browser is in the background). Reload to continue — your progress and settings are saved."
      />
    );
  }

  return (
    <div className="app">
      <CrashBoundary>
        {screen === 'game' ? <GameScreen /> : <BackgroundCanvas mode={cameraMode} />}
        <div className="grain" aria-hidden="true" />
        {screen === 'boot' && <BootScreen />}
        {screen === 'menu' && <MainMenu />}
        {screen === 'intro' && <IntroSequence />}
        {screen === 'deploy' && <DeployScreen />}
        {showFps && <FpsCounter />}
        {import.meta.env.DEV && <DevCrashTrigger />}
      </CrashBoundary>
    </div>
  );
}
