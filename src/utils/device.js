// Device capability helpers used to pick sensible defaults.

export function hasWebGL() {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext('webgl2') || canvas.getContext('webgl'))
    );
  } catch {
    return false;
  }
}

export function isTouchDevice() {
  if (typeof window === 'undefined') return false;
  const coarse = window.matchMedia?.('(pointer: coarse)').matches;
  return Boolean(coarse && (navigator.maxTouchPoints > 0 || 'ontouchstart' in window));
}

/**
 * First guess at a graphics preset; players can change it in Settings.
 * Desktop starts at Medium (safe on integrated GPUs); High is opt-in because
 * its reflective street renders the scene twice.
 */
export function recommendedQuality() {
  if (typeof window === 'undefined') return 'medium';
  if (isTouchDevice()) return 'low';
  const cores = navigator.hardwareConcurrency || 4;
  return cores >= 4 ? 'medium' : 'low';
}
