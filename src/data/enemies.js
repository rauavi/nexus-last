// Enemy stats live here as data, so balancing never means hunting through AI code.
//
// Ranges are in metres, times in seconds, speeds in metres per second.
//   detectRange / fov   — how far and how wide the enemy can SEE (needs line of sight too)
//   hearRange           — anything this close is noticed even behind the enemy
//   loseTime            — how long it keeps hunting after losing sight of you
//   attackRange         — distance at which it starts attacking
//   preferredRange      — ranged units try to hold this distance (and strafe)

export const ENEMY_TYPES = {
  scoutDrone: {
    name: 'Scout Drone',
    health: 60,
    flying: true,
    radius: 0.55, // body size for collisions
    patrolSpeed: 3,
    chaseSpeed: 6.5,
    detectRange: 32,
    hearRange: 7,
    fov: 140, // degrees
    loseTime: 6,
    attackRange: 24,
    preferredRange: 13,
    windup: 0.4, // eye charges before each shot (the "tell")
    fireInterval: 1.7,
    burst: 2,
    burstGap: 0.18,
    damage: 6,
    projectileSpeed: 24,
    projectileSize: 0.16,
    accuracy: 0.06, // random aim error in radians
    score: 150,
    // Weak point: the eye lens takes double damage.
    parts: [
      { offset: [0, 0, 0], radius: 0.55, mult: 1 },
      { offset: [0, 0, -0.42], radius: 0.2, mult: 2, crit: true },
    ],
    drops: { ammo: 0.55, health: 0.2 },
  },

  guardian: {
    name: 'Guardian Unit',
    health: 220,
    flying: false,
    radius: 0.6,
    height: 2.45,
    patrolSpeed: 2.2,
    chaseSpeed: 5.6,
    detectRange: 26,
    hearRange: 9,
    fov: 120,
    loseTime: 8,
    attackRange: 3.2,
    windup: 0.55,
    strikeRadius: 3.6,
    strikeArc: 100, // degrees in front that the arc blast covers
    damage: 20,
    cooldown: 1.7,
    lungeSpeed: 11,
    score: 300,
    parts: [
      { offset: [0, 1.75, 0], radius: 0.62, mult: 1 }, // chest
      { offset: [0, 0.8, 0], radius: 0.5, mult: 1 }, // hips + legs
      { offset: [0, 2.3, -0.02], radius: 0.24, mult: 2, crit: true }, // sensor head
    ],
    staggerThreshold: 60, // damage within a short window that makes it flinch
    drops: { ammo: 0.7, health: 0.4 },
  },

  heavySentinel: {
    name: 'Heavy Sentinel',
    health: 1800,
    flying: false,
    radius: 1.5,
    height: 3.6,
    patrolSpeed: 1.4,
    chaseSpeed: 2.2,
    detectRange: 40,
    hearRange: 14,
    fov: 160,
    loseTime: 12,
    attackRange: 30,
    preferredRange: 14,
    windup: 0.9,
    fireInterval: 2.6,
    burst: 3, // plasma mortar volley
    burstGap: 0.22,
    damage: 18,
    splashRadius: 3,
    projectileSpeed: 17,
    projectileSize: 0.38,
    accuracy: 0.05,
    slamRange: 7, // close-range ground slam — jump to avoid it!
    slamDamage: 35,
    slamCooldown: 4,
    score: 2000,
    parts: [
      { offset: [0, 2.2, 0], radius: 1.6, mult: 1 },
      { offset: [0, 1.0, 0], radius: 1.2, mult: 1 },
      { offset: [0, 2.25, -1.35], radius: 0.42, mult: 2, crit: true }, // exposed core
    ],
    drops: { ammo: 1, health: 1 },
  },
};

// Which enemies are placed in the world for the Phase 4 combat sandbox.
// Each group follows one of the PATROLS in level.js. The mission system
// (Phase 5) will switch groups on and off per mission.
export const ENEMY_GROUPS = [
  { patrol: 'drones-transit', count: 2 },
  { patrol: 'drones-plaza', count: 3 },
  { patrol: 'guardians-plaza', count: 1 },
  { patrol: 'drones-yard', count: 2 },
  { patrol: 'drones-corridors', count: 2 },
  { patrol: 'guardians-corridors', count: 1 },
  { patrol: 'guardians-facility', count: 3 },
  { patrol: 'drones-facility', count: 2 },
  { patrol: 'sentinel-arena', count: 1 },
  { patrol: 'drones-chamber', count: 3 },
];
