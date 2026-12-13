import { POINTS } from './level';

// Mission definitions — DATA only. The MissionSystem (systems/MissionSystem.js)
// reads `steps` and tracks completion; menus show `objectives`, `threats` and
// `reward`. Keeping content separate from logic lets you add or rebalance
// missions without touching game code.
//
// `objectives[i]` is the text shown to the player for `steps[i]`.
//
// Step types (all checked IN ORDER — step 2 can't complete before step 1):
//   explore   visit every zone in `zones` (zone ids from data/level.js ZONES)
//   interact  press E at the interactable `target` (see MissionSystem INTERACTABLES)
//   collect   pick up `count` items of type `item` (can be collected early)
//   kill      destroy `count` enemies of `kind` (optionally only from `groups`)
//   reach     stand within `radius` of `point`
//   hold      stay within `radius` of `point` for `seconds` (a defend objective)
//
// `waypoint` is where the HUD objective marker points while the step is active.

const P = POINTS;

export const MISSIONS = [
  {
    id: 1,
    code: 'M-01',
    title: 'The Arrival',
    location: 'Halcyon City · Outer Districts',
    briefing:
      'Drop into the abandoned streets of Halcyon City. Trace the first relay of the signal and recover energy cores to power your uplink before extraction.',
    objectives: [
      'Explore the abandoned city',
      'Locate the first signal source',
      'Collect three energy cores',
      'Reach the extraction area',
    ],
    steps: [
      { type: 'explore', zones: ['market', 'transit'], waypoint: { x: 0, z: 52 }, hint: 'Head north up the avenue to Transit Way' },
      { type: 'interact', target: 'relay', waypoint: P.signalRelay, hint: 'The relay mast in the Central Plaza' },
      { type: 'collect', item: 'core', count: 3, hint: 'Cores glow cyan: check the alleys' },
      { type: 'reach', point: P.extraction, radius: 5.5, waypoint: P.extraction, hint: 'The orange beacon east of the drop zone' },
    ],
    spawn: { x: 0, z: 100, yaw: 0 },
    doors: { 'restricted-door': false, 'chamber-door': false }, // true = open
    enemies: ['drones-transit', 'drones-plaza', 'guardians-plaza'], // ENEMY_GROUPS patrol ids
    threats: ['Scout Drones', 'Guardian Unit'],
    reward: '500 XP · Shield Capacitor (+25 shield)',
    xp: 500,
    parTime: 480, // seconds; finishing faster earns a time bonus
  },
  {
    id: 2,
    code: 'M-02',
    title: 'Lost Machines',
    location: 'Kairos Research Facility',
    briefing:
      'The signal routes through a sealed research facility. Its defence drones are still awake. Find a working access key and open the restricted wing.',
    objectives: [
      'Enter the research facility',
      'Defeat hostile scout drones',
      'Locate the access key',
      'Unlock the restricted door',
    ],
    steps: [
      { type: 'explore', zones: ['courtyard'], waypoint: P.facilityEntrance, hint: 'The violet gate west of the plaza' },
      { type: 'kill', kind: 'scoutDrone', groups: ['drones-yard', 'drones-corridors'], count: 4, hint: 'Drones patrol the yard and corridors' },
      { type: 'interact', target: 'accessKey', waypoint: P.accessKey, hint: 'North-west corner of the corridors' },
      { type: 'interact', target: 'restrictedDoor', waypoint: { x: -33, z: -62 }, hint: 'The red door east of the corridors' },
    ],
    spawn: { x: -18, z: -2, yaw: Math.PI / 2 }, // facing west, towards the gate
    doors: { 'restricted-door': false, 'chamber-door': false },
    enemies: ['drones-yard', 'drones-corridors', 'guardians-corridors'],
    threats: ['Scout Drones', 'Guardian Units'],
    reward: '800 XP · Reinforced Plating (+25 health)',
    xp: 800,
    parTime: 420,
  },
  {
    id: 3,
    code: 'M-03',
    title: 'The Guardian',
    location: 'Central Facility · Core Access',
    briefing:
      'Guardian units protect the central terminal. Break through, bring the terminal online and find out what is broadcasting — and why.',
    objectives: [
      'Enter the central facility',
      'Defeat guardian units',
      'Activate the main terminal',
      'Discover the source of the signal',
    ],
    steps: [
      { type: 'explore', zones: ['facility'], waypoint: { x: -24, z: -62 }, hint: 'Through the restricted door' },
      { type: 'kill', kind: 'guardian', groups: ['guardians-facility'], count: 3, hint: 'Three Guardians hold the hall' },
      { type: 'interact', target: 'mainTerminal', waypoint: P.mainTerminal, hint: 'On the dais at the north end' },
      { type: 'reach', point: { x: 0, z: -93 }, radius: 4, waypoint: { x: 0, z: -93 }, hint: 'Through the chamber door' },
    ],
    spawn: { x: -33.5, z: -62, yaw: -Math.PI / 2 }, // facing east, at the restricted door
    doors: { 'restricted-door': true, 'chamber-door': false },
    enemies: ['guardians-facility', 'drones-facility'],
    threats: ['Guardian Units', 'Scout Drones'],
    reward: '1200 XP · Overcharge Module (+15% damage)',
    xp: 1200,
    parTime: 360,
  },
  {
    id: 4,
    code: 'M-04',
    title: 'Last Signal',
    location: 'Central Energy Chamber',
    briefing:
      'The source waits at the heart of the city, guarded by a Heavy Sentinel. Defeat it, take control of the transmitter and send the final message home.',
    objectives: [
      'Enter the central energy chamber',
      'Defeat the Heavy Sentinel',
      'Activate the final transmission',
      'Complete the mission: hold the uplink',
    ],
    steps: [
      { type: 'reach', point: { x: 0, z: -100 }, radius: 5, waypoint: { x: 0, z: -100 }, hint: 'North through the chamber door' },
      { type: 'kill', kind: 'heavySentinel', count: 1, hint: 'Shoot the glowing core · jump the shockwaves' },
      { type: 'interact', target: 'transmitter', waypoint: P.finalTransmitter, hint: 'The console at the foot of the tower' },
      { type: 'hold', point: P.finalTransmitter, radius: 9, seconds: 20, waypoint: P.finalTransmitter, wave: 'uplink', hint: 'Stay near the transmitter while it uploads' },
    ],
    spawn: { x: 0, z: -76, yaw: 0 },
    doors: { 'restricted-door': true, 'chamber-door': true },
    // Groups listed in `waves` stay dormant until a step with that `wave` starts.
    enemies: ['sentinel-arena', 'drones-chamber'],
    waves: { 'drones-chamber': 'uplink' },
    threats: ['Heavy Sentinel', 'Scout Drones'],
    reward: '2000 XP · Campaign complete',
    xp: 2000,
    parTime: 300,
  },
];

export const getMission = (id) => MISSIONS.find((m) => m.id === id) ?? MISSIONS[0];

/**
 * Permanent upgrades earned by completing missions. Applied every time the
 * operative (re)spawns, so replaying an earlier mission keeps them.
 */
export function perksFor(completedMissions) {
  const has = (id) => completedMissions.includes(id);
  return {
    maxShield: 100 + (has(1) ? 25 : 0),
    maxHealth: 100 + (has(2) ? 25 : 0),
    damageMult: has(3) ? 1.15 : 1,
  };
}

/** Optional lore collectibles. Each one is found once per campaign (saved). */
export const DATA_LOGS = {
  'log-1': {
    title: 'Kairos lab notebook · day 3',
    text: 'The array answered. Not an echo: a reply, timed to our own pulse. Director Vale wants it kept off the network.',
  },
  'log-2': {
    title: 'Maintenance ticket #4471',
    text: 'Guardian units ignoring stand-down codes. They patrol the chamber in shifts now, like they are guarding something. Or waiting.',
  },
  'log-3': {
    title: 'Evacuation order (unsent)',
    text: 'All personnel to the transit platforms. Do not power down the transmitter. Repeat: whatever happens, keep the signal alive.',
  },
};

/** Score values for gameplay events (kills use each enemy's own score). */
export const SCORE = {
  objective: 250,
  core: 150,
  dataLog: 100,
  missionBase: 1000,
  timeBonusPerSecond: 5, // for each second under the par time
};
