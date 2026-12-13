// Fast-changing values (position, heading, renderer stats) live in a plain
// mutable object instead of React state. Updating React state 60×/second
// would re-render the HUD every frame; instead the HUD reads this object on
// its own timer. This is often called a "transient update".
export const playerState = {
  x: 0,
  y: 0,
  z: 0,
  yaw: 0, // camera heading (compass)
  speed: 0,
  grounded: true,
  sprinting: false,
  spread: 0, // current weapon spread in radians (crosshair size)
  hitMarker: 0, // performance.now() of the last confirmed hit
  hitKill: false, // was that hit a kill?
  hitCrit: false, // did it hit a weak point?
  // Recent damage sources for the HUD's direction indicators: [{ x, z, t }]
  damageFrom: [],
  // Enemies currently hunting the player (updated by the EnemyManager)
  threats: 0,
  shake: 0, // camera shake strength (decays in the PlayerController)
  reload: -1, // reload progress 0…1, or −1
  // The interactable in reach, if any: { id, prompt, locked, reason } (InteractionSystem)
  interact: null,
  // Objective marker projected to the screen (MissionDirector): { x, y, dist, onScreen, visible }
  // wx / wz are the target's world position (minimap).
  waypoint: { x: 0, y: 0, wx: 0, wz: 0, dist: 0, onScreen: false, visible: false, edgeAngle: 0 },
  // Counters the tutorial watches
  tutorial: { look: 0, moved: 0, sprint: 0, jumps: 0, aim: 0, shots: 0, reloads: 0 },
  stats: { calls: 0, triangles: 0, colliders: 0 },
};
