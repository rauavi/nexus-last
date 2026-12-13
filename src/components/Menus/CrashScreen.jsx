import { Component, useEffect, useState } from 'react';

/**
 * Dev-only: `nexusCrash()` in the console makes this component throw while
 * rendering, to test the crash screen. Never rendered in production builds.
 */
export function DevCrashTrigger() {
  const [crash, setCrash] = useState(false);
  useEffect(() => {
    window.nexusCrash = () => setCrash(true);
    return () => delete window.nexusCrash;
  }, []);
  if (crash) throw new Error('Test crash from nexusCrash()');
  return null;
}
import { useGameStore } from '../../store/useGameStore';

/**
 * Error boundary: if anything inside it throws while rendering (for example a
 * bug in the 3D scene), React shows this screen instead of a blank page.
 * Error boundaries must be class components — React has no hook for this yet.
 *
 * Progress and settings are saved separately in localStorage, so going back
 * to the menu or reloading never loses them.
 */
export class CrashBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    // Visible in the browser console for debugging; nothing is sent anywhere.
    console.error('[NEXUS] Crash caught by boundary:', error, info?.componentStack);
  }

  backToMenu = () => {
    useGameStore.setState({ paused: false });
    useGameStore.getState().setScreen('menu');
    this.setState({ error: null });
  };

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <CrashScreen
        title="The signal dropped"
        message="Something went wrong while running the game. Your progress and settings are saved."
        onMenu={this.backToMenu}
      />
    );
  }
}

/** Full-screen message with "Main menu" and "Reload" buttons. */
export function CrashScreen({ title, message, onMenu }) {
  return (
    <div className="unsupported" role="alert">
      <div className="eyebrow">Signal lost</div>
      <h1>{title}</h1>
      <p>{message}</p>
      <div className="unsupported__actions">
        {onMenu && (
          <button type="button" className="btn btn--ghost" onClick={onMenu}>
            Main menu
          </button>
        )}
        <button type="button" className="btn btn--primary" onClick={() => window.location.reload()}>
          Reload
        </button>
      </div>
    </div>
  );
}
