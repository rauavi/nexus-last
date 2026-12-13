// Graphics presets. Every 3D component reads from here instead of hard-coding
// costs, so one setting scales the whole game up or down.
export const GRAPHICS_PRESETS = {
  low: {
    label: 'Low',
    hint: 'Phones and older laptops',
    dpr: [0.75, 1],
    antialias: false,
    bloom: false,
    particles: 250,
    cityDensity: 0.55,
    shadows: false,
    shadowMapSize: 0,
    // Point lights at landmarks: 'key' = only the two that mark objectives.
    // Each light costs a little on EVERY lit pixel, so phones get fewer.
    pointLights: 'key',
    // How far you can see: fog closes in sooner, and the camera stops drawing
    // just past the fog, so distant skyline isn't rendered at all.
    fogFar: 175,
    viewDistance: 230,
  },
  medium: {
    label: 'Medium',
    hint: 'Balanced',
    dpr: [1, 1.5],
    antialias: true,
    bloom: true,
    particles: 600,
    cityDensity: 0.8,
    shadows: false,
    shadowMapSize: 0,
    pointLights: 'all',
    fogFar: 230,
    viewDistance: 420,
  },
  high: {
    label: 'High',
    hint: 'Powerful desktops',
    dpr: [1, 2],
    antialias: true,
    bloom: true,
    particles: 1200,
    cityDensity: 1,
    shadows: true,
    shadowMapSize: 2048,
    pointLights: 'all',
    fogFar: 230,
    viewDistance: 600,
  },
};

/** Resolves the active preset, applying Performance Mode on top. */
export function resolveGraphics(quality, performanceMode) {
  const base = GRAPHICS_PRESETS[quality] ?? GRAPHICS_PRESETS.medium;
  if (!performanceMode) return base;
  return {
    ...base,
    dpr: [0.75, 1],
    bloom: false,
    shadows: false,
    pointLights: 'key',
    particles: Math.round(base.particles * 0.5),
  };
}
