import { useEffect, useState } from 'react';

export function isFullscreenSupported() {
  return Boolean(document.documentElement.requestFullscreen);
}

export async function toggleFullscreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
  } catch {
    /* Some browsers (e.g. iOS Safari) refuse — the game still works windowed. */
  }
}

/** React hook: true while the page is fullscreen. */
export function useFullscreen() {
  const [on, setOn] = useState(() => Boolean(document.fullscreenElement));
  useEffect(() => {
    const onChange = () => setOn(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);
  return on;
}
