import { createRandom } from '../utils/random';

// ════════════════════════════════════════════════════════════════════════════
//  HALCYON CITY — playable level layout
//
//  The whole level is described as DATA in this file. Rendering components
//  draw it, the CollisionSystem blocks movement with it, the HUD names zones
//  from it, and (Phase 4–5) the AI and MissionSystem read its patrol routes
//  and objective points. One source of truth means what you see is exactly
//  what you collide with.
//
//  Coordinates are metres. +X = east, −Z = north (towards the signal tower).
//  The player drops in at the south end of the avenue and works northwards:
//
//          z = −152  ┌──────────────── Energy Chamber (M4) ───────────────┐
//                    │  NW ruins        ( tower )            NE ruins     │
//          z = −88   │──────────┬──── Central Facility (M3) ──┬───────────│
//                    │ Corridors│                              │East Ruins │
//          z = −22   │ (M2)     ├──── Meridian Boulevard ──────┴───────────│
//                    │ Kairos   │       Central Plaza (M1 relay)  blocks   │
//          z =  18   │ Lab/Yard │                                          │
//          z =  46   ├──────────┴──────── Transit Way ─────────────────────│
//                    │ Market blocks   ‖ Avenue ‖   blocks   Extraction    │
//          z = 108   └──────────────────── Drop Zone ──────────────────────┘
// ════════════════════════════════════════════════════════════════════════════

export const WORLD_BOUNDS = { minX: -92, maxX: 92, minZ: -152, maxZ: 108 };
export const SPAWN = { x: 0, y: 0, z: 100, yaw: 0 }; // yaw 0 faces north (−Z)

const rand = createRandom(4096);

// ─── Collected output ───────────────────────────────────────────────────────
const colliders = []; // { minX, maxX, minY, maxY, minZ, maxZ, tag, id? }
const buildings = []; // facade boxes (centre-based) { x, y, z, w, h, d, tint }
const girders = []; // exposed steel on damaged buildings
const rubble = []; // decorative, no collision
const walls = { compound: [], corridor: [], facility: [], chamber: [], concrete: [] };
const props = {
  containers: [],
  crates: [],
  barriers: [],
  planters: [],
  pillars: [],
  platforms: [],
  lampPoles: [],
  lampHeads: [],
  benches: [],
  pipes: [],
};
const vehicles = [];

// ─── Helpers ────────────────────────────────────────────────────────────────
function collide(minX, maxX, minZ, maxZ, maxY, minY = 0, tag = 'static', id) {
  colliders.push({ minX, maxX, minY, maxY, minZ, maxZ, tag, id });
}

/** Box given by centre + size (+ optional yaw). Adds a collider for its footprint. */
function solidBox(list, b, tag = 'static') {
  const box = { y: b.h / 2, ...b };
  list.push(box);
  // Axis-aligned bounds of a box rotated around Y.
  const c = Math.abs(Math.cos(box.ry ?? 0));
  const s = Math.abs(Math.sin(box.ry ?? 0));
  const hw = (box.w * c + box.d * s) / 2;
  const hd = (box.w * s + box.d * c) / 2;
  collide(box.x - hw, box.x + hw, box.z - hd, box.z + hd, box.y + box.h / 2, box.y - box.h / 2, tag);
  return box;
}

/** Axis-aligned wall from (x0,z0) to (x1,z1), with optional gaps [from,to] along its length. */
function wall(style, x0, z0, x1, z1, h, gaps = [], thickness = 1) {
  const alongX = z0 === z1;
  const start = alongX ? Math.min(x0, x1) : Math.min(z0, z1);
  const end = alongX ? Math.max(x0, x1) : Math.max(z0, z1);
  const sorted = [...gaps].sort((a, b) => a[0] - b[0]);
  let cursor = start;
  const segments = [];
  for (const [g0, g1] of sorted) {
    if (g0 > cursor) segments.push([cursor, g0]);
    cursor = Math.max(cursor, g1);
  }
  if (cursor < end) segments.push([cursor, end]);
  for (const [a, b] of segments) {
    const len = b - a;
    const mid = (a + b) / 2;
    solidBox(
      walls[style],
      alongX
        ? { x: mid, z: z0, w: len + thickness, h, d: thickness }
        : { x: x0, z: mid, w: thickness, h, d: len + thickness }
    );
  }
}

/** Subdivides a city block into buildings separated by alleys and gaps. */
function fillBlock(x0, x1, z0, z1, { minH = 14, maxH = 42, damage = 0.35, alleyChance = 0.45, maxSize = 22 } = {}) {
  const split = (ax0, ax1, az0, az1, depth) => {
    const w = ax1 - ax0;
    const d = az1 - az0;
    if ((w <= maxSize && d <= maxSize) || depth > 5) {
      const inset = rand.range(0, 0.8);
      addBuilding(ax0 + inset, ax1 - inset, az0 + inset, az1 - inset, rand.range(minH, maxH), rand.chance(damage));
      return;
    }
    const gap = rand.chance(alleyChance) ? 3.6 : 0.4;
    if (w >= d) {
      const s = ax0 + w * rand.range(0.38, 0.62);
      split(ax0, s - gap / 2, az0, az1, depth + 1);
      split(s + gap / 2, ax1, az0, az1, depth + 1);
    } else {
      const s = az0 + d * rand.range(0.38, 0.62);
      split(ax0, ax1, az0, s - gap / 2, depth + 1);
      split(ax0, ax1, s + gap / 2, az1, depth + 1);
    }
  };
  split(x0, x1, z0, z1, 0);
}

function addBuilding(x0, x1, z0, z1, h, damaged) {
  const w = x1 - x0;
  const d = z1 - z0;
  const x = (x0 + x1) / 2;
  const z = (z0 + z1) / 2;
  const tint = damaged ? rand.range(0.55, 0.75) : rand.range(0.85, 1.05);
  const mainH = damaged ? h * rand.range(0.6, 0.8) : h;
  buildings.push({ x, y: mainH / 2, z, w, h: mainH, d, tint });
  collide(x0, x1, z0, z1, mainH);

  if (!damaged) return;
  // Broken upper floors: uneven chunks, exposed girders and rubble at the base.
  for (let i = 0; i < rand.int(1, 3); i++) {
    const cw = w * rand.range(0.3, 0.6);
    const cd = d * rand.range(0.3, 0.6);
    const ch = rand.range(2, h - mainH + 3);
    buildings.push({
      x: x + rand.range(-(w - cw) / 2, (w - cw) / 2),
      y: mainH + ch / 2,
      z: z + rand.range(-(d - cd) / 2, (d - cd) / 2),
      w: cw,
      h: ch,
      d: cd,
      tint: tint * 0.8,
    });
  }
  for (let i = 0; i < rand.int(3, 6); i++) {
    const gh = rand.range(2, 6);
    girders.push({
      x: x + rand.range(-w / 2 + 0.4, w / 2 - 0.4),
      y: mainH + gh / 2,
      z: z + rand.range(-d / 2 + 0.4, d / 2 - 0.4),
      w: 0.3,
      h: gh,
      d: 0.3,
      rx: rand.range(-0.25, 0.25),
      rz: rand.range(-0.25, 0.25),
    });
  }
  const side = rand.int(0, 3);
  for (let i = 0; i < rand.int(5, 10); i++) {
    const s = rand.range(0.4, 1.3);
    const along = rand.range(-0.45, 0.45);
    const out = rand.range(0.3, 2.2);
    const px = side === 0 ? x0 - out : side === 1 ? x1 + out : x + along * w;
    const pz = side === 2 ? z0 - out : side === 3 ? z1 + out : z + along * d;
    rubble.push({ x: px, y: s * 0.3, z: pz, w: s, h: s * 0.6, d: s * rand.range(0.7, 1.6), ry: rand.range(0, 3), rx: rand.range(-0.3, 0.3) });
  }
}

function crateCluster(cx, cz, count, spread = 2.5) {
  for (let i = 0; i < count; i++) {
    const s = rand.range(0.9, 1.4);
    solidBox(props.crates, {
      x: cx + rand.range(-spread, spread),
      z: cz + rand.range(-spread, spread),
      w: s,
      h: s,
      d: s,
      ry: rand.range(0, Math.PI),
    });
  }
}

function container(x, z, ry = 0, h = 2.6) {
  solidBox(props.containers, { x, z, w: 6, h, d: 2.4, ry });
}

function vehicle(x, z, ry, tilt = 0, kind = 'car') {
  vehicles.push({ x, z, ry, tilt, kind });
  const [w, d, h] = kind === 'bus' ? [3, 11, 3.2] : [1.9, 4.4, 1.4];
  const c = Math.abs(Math.cos(ry));
  const s = Math.abs(Math.sin(ry));
  const hw = (w * c + d * s) / 2;
  const hd = (w * s + d * c) / 2;
  collide(x - hw, x + hw, z - hd, z + hd, h);
}

function lampRow(points, side) {
  for (const [x, z] of points) {
    props.lampPoles.push({ x, y: 3.6, z, w: 0.2, h: 7.2, d: 0.2 });
    const armX = side === 'x' ? 0 : 0;
    props.lampHeads.push({ x: x + armX, y: 7.1, z, w: 0.9, h: 0.14, d: 0.9, broken: rand.chance(0.2) });
    collide(x - 0.15, x + 0.15, z - 0.15, z + 0.15, 7.2);
  }
}

// ─── Roads ──────────────────────────────────────────────────────────────────
export const ROADS = [
  { id: 'avenue', x0: -9, x1: 9, z0: 18, z1: 108, dir: 'ns' },
  { id: 'transit', x0: -92, x1: 92, z0: 46, z1: 58, dir: 'ew' },
  { id: 'boulevard', x0: -36, x1: 92, z0: -34, z1: -22, dir: 'ew' },
  { id: 'service', x0: 30, x1: 36, z0: -90, z1: -34, dir: 'ns' },
  { id: 'east', x0: 58, x1: 68, z0: -90, z1: -34, dir: 'ns' },
];

// Paved hard-standing areas (plaza, compound, facility, chamber floors).
export const FLOORS = [
  { id: 'plaza', x0: -30, x1: 30, z0: -22, z1: 18, style: 'plaza' },
  { id: 'compound', x0: -90, x1: -36, z0: -74, z1: 18, style: 'grate' },
  { id: 'facility', x0: -30, x1: 30, z0: -88, z1: -38, style: 'grate' },
  { id: 'extraction', x0: 38, x1: 90, z0: 62, z1: 104, style: 'plaza' },
];

// ─── City blocks ────────────────────────────────────────────────────────────
// South: market district around the drop zone.
fillBlock(-60, -13, 62, 104, { minH: 12, maxH: 34, damage: 0.4 });
fillBlock(-90, -64, 62, 104, { minH: 16, maxH: 40 }); // alley x −64…−60 hides energy core 1
fillBlock(13, 34, 62, 104, { minH: 12, maxH: 36, damage: 0.4 });
// Middle: between Transit Way and the plaza.
fillBlock(-90, -13, 22, 42, { minH: 14, maxH: 44 });
fillBlock(13, 90, 22, 42, { minH: 14, maxH: 44 });
// East of the plaza, split by a guaranteed alley (z −1…3) that hides energy core 3.
fillBlock(34, 90, 3, 18, { minH: 18, maxH: 50 });
fillBlock(34, 90, -18, -1, { minH: 18, maxH: 50 });
// East ruins, either side of East Street.
fillBlock(38, 56, -90, -38, { minH: 10, maxH: 30, damage: 0.7 });
fillBlock(70, 90, -90, -38, { minH: 10, maxH: 30, damage: 0.7 });
// North: ruins framing the energy chamber (mostly backdrop).
fillBlock(-90, -32, -150, -94, { minH: 30, maxH: 70, damage: 0.5 });
fillBlock(32, 90, -150, -94, { minH: 30, maxH: 70, damage: 0.5 });

// ─── Kairos Research Facility compound (Mission 2) ─────────────────────────
const CW = 7; // compound wall height
wall('compound', -90, 18, -36, 18, CW);
wall('compound', -90, -74, -36, -74, CW);
wall('compound', -90, -74, -90, 18, CW);
wall('compound', -36, -74, -36, 18, CW, [
  [-6, 4], // facility entrance gate
  [-66, -58], // to the restricted vestibule
]);
wall('compound', -90, -22, -36, -22, CW, [[-46, -40]]); // yard ↔ corridors
wall('compound', -62, -22, -62, 18, CW, [[-2, 4]]); // lab doorway

// Industrial corridors: four lanes with staggered cross-passages.
wall('corridor', -48, -22, -48, -74, CW, [[-40, -36], [-64, -60]]);
wall('corridor', -62, -22, -62, -74, CW, [[-30, -26], [-54, -50]]);
wall('corridor', -76, -22, -76, -74, CW, [[-46, -42], [-70, -66]]);
wall('corridor', -90, -56, -76, -56, CW); // splits lane 1 — the access key room is north of it

// Overhead pipes along the corridor walls (no collision: above head height).
for (const x of [-47.3, -61.3, -75.3]) {
  props.pipes.push({ x, y: 6.1, z: -48, w: 0.35, h: 0.35, d: 52 });
  props.pipes.push({ x: x - 0.5, y: 5.5, z: -48, w: 0.25, h: 0.25, d: 52 });
}

// Courtyard clutter.
container(-56, 12);
container(-56, 8.6);
container(-44, -15, Math.PI / 2);
solidBox(props.containers, { x: -51, z: -8, w: 3, h: 3.2, d: 7.5 }); // parked transport
solidBox(walls.concrete, { x: -40, z: 13, w: 3, h: 3, d: 3 }); // guard booth
crateCluster(-48, 2, 6);
// Lab interior: benches.
for (const [x, z] of [[-80, -10], [-80, 0], [-80, 10], [-70, -10], [-70, 10]]) {
  solidBox(props.benches, { x, z, w: 5, h: 1, d: 1.6 });
}
// Corridor obstacles.
container(-69, -38, Math.PI / 2);
container(-55, -46, Math.PI / 2);
container(-83, -32, Math.PI / 2);
container(-40, -52, Math.PI / 2);
container(-69, -63, 0.1);
crateCluster(-83, -46, 4, 2);
crateCluster(-55, -68, 4, 2);

// Restricted vestibule between the compound and the central facility.
solidBox(walls.concrete, { x: -33, z: -46, w: 6, h: 8, d: 24 }); // z −58 … −34
solidBox(walls.concrete, { x: -33, z: -77, w: 6, h: 8, d: 22 }); // z −88 … −66

// ─── Central Facility (Mission 3) ──────────────────────────────────────────
const FW = 10;
wall('facility', -30, -38, 30, -38, FW);
wall('facility', -30, -88, 30, -88, FW, [[-5, 5]]); // chamber door
wall('facility', -30, -88, -30, -38, FW, [[-66, -58]]); // restricted door
wall('facility', 30, -88, 30, -38, FW);
for (const x of [-16, 16]) {
  for (const z of [-50, -64, -76]) solidBox(props.pillars, { x, z, w: 2, h: FW, d: 2 });
}
solidBox(props.platforms, { x: 0, z: -80, w: 12, h: 0.4, d: 8 }); // terminal dais (step-up)
crateCluster(-8, -57, 3, 1.5);
crateCluster(9, -54, 3, 1.5);
crateCluster(-21, -70, 3, 1.5);
crateCluster(21, -66, 3, 1.5);
container(6, -70, 0.2, 2.4);

// ─── Central Energy Chamber (Mission 4) ────────────────────────────────────
export const CHAMBER = { x: 0, z: -122, radius: 26 };
wall('chamber', -5, -88, -5, -97.5, 9);
wall('chamber', 5, -88, 5, -97.5, 9);
{
  const segments = 30;
  const step = (Math.PI * 2) / segments;
  for (let i = 0; i < segments; i++) {
    const a = i * step;
    if (Math.abs(a - Math.PI / 2) < 0.2) continue; // south opening (+Z)
    const len = 2 * CHAMBER.radius * Math.tan(step / 2) + 0.6;
    solidBox(walls.chamber, {
      x: CHAMBER.x + Math.cos(a) * CHAMBER.radius,
      z: CHAMBER.z + Math.sin(a) * CHAMBER.radius,
      w: 1.2,
      h: 9,
      d: len,
      ry: -a,
    });
  }
}
// Tower base (the SignalTower model is drawn by the scene at CHAMBER).
collide(-10, 10, CHAMBER.z - 4, CHAMBER.z + 4, 7);
collide(-4, 4, CHAMBER.z - 10, CHAMBER.z + 4, 7);
collide(-7.5, 7.5, CHAMBER.z - 7.5, CHAMBER.z + 7.5, 7);
// Cover blocks inside the arena.
for (const a of [0.4, 1.3, 2.2, 3.6, 4.5, 5.6]) {
  solidBox(walls.concrete, { x: Math.cos(a) * 17, z: CHAMBER.z + Math.sin(a) * 17, w: 3.5, h: 1.6, d: 1.2, ry: -a });
}

// ─── Streets: props, vehicles, lights ──────────────────────────────────────
// Plaza: relay platform, planters, kiosk.
solidBox(props.platforms, { x: 0, z: -2, w: 9, h: 0.4, d: 9 });
for (const [x, z] of [[-18, 10], [18, 10], [-18, -14], [18, -14]]) {
  solidBox(props.planters, { x, z, w: 6, h: 1, d: 2 });
}
solidBox(walls.concrete, { x: 23, z: -17, w: 4, h: 3, d: 3 });
for (const [x, z, ry] of [[-14, 0, 0.2], [13, 2, -0.3], [-6, -15, 1.4]]) {
  for (let i = 0; i < 1; i++) solidBox(props.benches, { x, z, w: 3, h: 0.5, d: 0.8, ry });
}

// Checkpoint barriers across the avenue (gap in the middle) and on Transit Way.
for (let i = 0; i < 7; i++) {
  if (i === 3) continue;
  solidBox(props.barriers, { x: -7.5 + i * 2.5, z: 66 + rand.range(-0.5, 0.5), w: 2.2, h: 1, d: 0.6, ry: rand.range(-0.25, 0.25) });
}
for (let i = 0; i < 4; i++) {
  solidBox(props.barriers, { x: -84 + i * 2.4, z: 52 + rand.range(-2, 2), w: 2.2, h: 1, d: 0.6, ry: rand.range(-0.6, 0.6) });
}
// Quarantine closures at the north end of the service lane and East Street.
solidBox(walls.concrete, { x: 33, z: -90.5, w: 6, h: 4, d: 1 });
solidBox(walls.concrete, { x: 63, z: -90.5, w: 10, h: 4, d: 1 });

// Extraction lot: low walls with an opening onto Transit Way.
wall('concrete', 38, 62, 38, 104, 2.2);
wall('concrete', 38, 62, 90, 62, 2.2, [[56, 72]]);
crateCluster(46, 96, 5);
container(84, 70, Math.PI / 2);

// Wrecked vehicles.
vehicle(-4.2, 86, 0.35);
vehicle(3.6, 74, -2.6, 0.12);
vehicle(-5, 32, 1.2);
vehicle(40, 52, 0.4);
vehicle(-66, 50, -0.2, -0.3);
vehicle(74, 51, Math.PI / 2 + 0.15, 0, 'bus');
vehicle(-10, 8, 0.9);
vehicle(12, -9, -0.5, 0.2);
vehicle(48, -28, 1.7);
vehicle(63, -60, 0.1, 0.25);

// Crates along the streets.
crateCluster(-11, 96, 3);
crateCluster(11, 40, 3);
crateCluster(-30, 52, 4);
crateCluster(60, -48, 3);

// Street lights.
lampRow([...Array(6)].map((_, i) => [-8.4, 100 - i * 15]), 'z');
lampRow([...Array(6)].map((_, i) => [8.4, 100 - i * 15]), 'z');
lampRow([...Array(8)].map((_, i) => [-80 + i * 22, 46.6]), 'x');
lampRow([...Array(6)].map((_, i) => [-24 + i * 22, -33.4]), 'x');
lampRow([[-28, 16], [28, 16], [-28, -20], [28, -20]], 'x');

// ─── Map edge ───────────────────────────────────────────────────────────────
{
  const { minX, maxX, minZ, maxZ } = WORLD_BOUNDS;
  collide(minX - 2, minX, minZ, maxZ, 60, 0, 'boundary');
  collide(maxX, maxX + 2, minZ, maxZ, 60, 0, 'boundary');
  collide(minX, maxX, minZ - 2, minZ, 60, 0, 'boundary');
  collide(minX, maxX, maxZ, maxZ + 2, 60, 0, 'boundary');
}

// ─── Skyline beyond the playable area (decorative, no collision) ──────────
function generateSkyline(density) {
  const r = createRandom(777);
  const out = [];
  const margin = 8;
  for (let i = 0; i < 260; i++) {
    const x = r.range(-260, 260);
    const z = r.range(-330, 280);
    const inside =
      x > WORLD_BOUNDS.minX - margin &&
      x < WORLD_BOUNDS.maxX + margin &&
      z > WORLD_BOUNDS.minZ - margin &&
      z < WORLD_BOUNDS.maxZ + margin;
    if (inside || !r.chance(density)) continue;
    const w = r.range(12, 24);
    const d = r.range(12, 24);
    const near = Math.max(Math.abs(x) - WORLD_BOUNDS.maxX, z - WORLD_BOUNDS.maxZ, WORLD_BOUNDS.minZ - z) < 40;
    const h = near ? r.range(25, 70) : r.range(40, 150);
    out.push({ x, y: h / 2, z, w, h, d, tint: r.range(0.7, 1) });
  }
  return out;
}

// ─── Doors ──────────────────────────────────────────────────────────────────
// `axis` is the direction the door spans. Each mission says which doors start
// open (data/missions.js); the MissionSystem opens them as objectives complete.
export const DOORS = [
  { id: 'restricted-door', x: -30, z: -62, width: 8, height: 6, axis: 'z', label: 'Restricted Wing' },
  { id: 'chamber-door', x: 0, z: -88, width: 10, height: 7, axis: 'x', label: 'Energy Chamber' },
];
for (const d of DOORS) {
  const half = d.width / 2;
  if (d.axis === 'z') collide(d.x - 0.6, d.x + 0.6, d.z - half, d.z + half, d.height, 0, 'door', d.id);
  else collide(d.x - half, d.x + half, d.z - 0.6, d.z + 0.6, d.height, 0, 'door', d.id);
}

// ─── Named zones (first match wins) ────────────────────────────────────────
export const ZONES = [
  { id: 'extraction', name: 'Extraction Point', rect: [38, 90, 62, 104] },
  { id: 'drop', name: 'Drop Zone', rect: [-9, 9, 88, 108] },
  { id: 'market', name: 'Old Market Streets', rect: [-92, 92, 58, 108] },
  { id: 'transit', name: 'Transit Way', rect: [-92, 92, 44, 58] },
  { id: 'plaza', name: 'Central Plaza', rect: [-30, 30, -22, 18] },
  { id: 'lab', name: 'Kairos Laboratory', rect: [-90, -62, -22, 18] },
  { id: 'courtyard', name: 'Kairos Courtyard', rect: [-62, -36, -22, 18] },
  { id: 'corridors', name: 'Industrial Corridors', rect: [-90, -36, -74, -22] },
  { id: 'vestibule', name: 'Restricted Access', rect: [-36, -30, -66, -58] },
  { id: 'facility', name: 'Central Facility', rect: [-30, 30, -88, -38] },
  { id: 'chamber', name: 'Central Energy Chamber', rect: [-30, 30, -152, -88] },
  { id: 'boulevard', name: 'Meridian Boulevard', rect: [-36, 92, -36, -22] },
  { id: 'ruins', name: 'East Ruins', rect: [30, 92, -94, -36] },
  { id: 'streets', name: 'Halcyon Streets', rect: [-92, 92, -152, 108] },
];

export function zoneAt(x, z) {
  // Plain loop: runs every frame, so no callback or destructuring.
  for (let i = 0; i < ZONES.length; i++) {
    const r = ZONES[i].rect;
    if (x >= r[0] && x <= r[1] && z >= r[2] && z <= r[3]) return ZONES[i];
  }
  return ZONES[ZONES.length - 1];
}

// ─── Mission points ────────────────────────────────────────────────────────
export const POINTS = {
  dropPod: { x: 4.5, z: 104 },
  energyCores: [
    { id: 'core-1', x: -62, z: 84 }, // alley between market blocks
    { id: 'core-2', x: 86, z: 52 }, // behind the wrecked bus
    { id: 'core-3', x: 84, z: 1 }, // end of the east-plaza alley
  ],
  signalRelay: { x: 0, z: -2 },
  extraction: { x: 64, z: 84, radius: 6 },
  facilityEntrance: { x: -36, z: -1 },
  accessKey: { x: -84, z: -68 },
  restrictedDoor: { x: -30, z: -62 },
  mainTerminal: { x: 0, z: -81.5 },
  chamberDoor: { x: 0, z: -88 },
  finalTransmitter: { x: 0, z: -109 },
  sentinelArena: { x: 0, z: -122, radius: 18 },
  dataLogs: [
    { id: 'log-1', x: -76, z: 4 },
    { id: 'log-2', x: 33, z: -86 },
    { id: 'log-3', x: -80, z: 20 },
  ],
  pickups: [
    { type: 'ammo', x: -6, z: 60 },
    { type: 'health', x: 20, z: -18 },
    { type: 'ammo', x: -50, z: -4 },
    { type: 'health', x: -70, z: -60 },
    { type: 'ammo', x: -24, z: -50 },
    { type: 'health', x: 24, z: -84 },
    { type: 'ammo', x: -14, z: -112 },
    { type: 'health', x: 14, z: -112 },
    { type: 'energy', x: 6, z: 60 },
    { type: 'energy', x: -56, z: -34 },
    { type: 'energy', x: -24, z: -80 },
    { type: 'energy', x: 0, z: -102 },
  ],
  steamVents: [
    { x: -55, z: -30 },
    { x: -69, z: -50 },
    { x: -83, z: -62 },
    { x: -42, z: -66 },
    { x: -46, z: -4 },
    { x: 20, z: 60 },
  ],
};

// Landmark objects drawn by components/World/Landmarks.jsx still need to block movement.
{
  const p = POINTS;
  collide(p.dropPod.x - 1.6, p.dropPod.x + 1.6, p.dropPod.z - 1.6, p.dropPod.z + 1.6, 3.4);
  collide(p.signalRelay.x - 0.8, p.signalRelay.x + 0.8, p.signalRelay.z - 0.8, p.signalRelay.z + 0.8, 12);
  collide(p.mainTerminal.x - 1.6, p.mainTerminal.x + 1.6, p.mainTerminal.z - 0.6, p.mainTerminal.z + 0.6, 1.6);
  collide(p.finalTransmitter.x - 2, p.finalTransmitter.x + 2, p.finalTransmitter.z - 0.8, p.finalTransmitter.z + 0.8, 1.8);
  solidBox(props.platforms, { x: p.extraction.x, z: p.extraction.z, w: 12, h: 0.3, d: 12 });
}

// ─── Enemy patrol routes (used by the enemy AI, Phase 4) ───────────────────
export const PATROLS = [
  { id: 'drones-plaza', enemy: 'scoutDrone', mission: 1, altitude: 4, points: [[-20, 10], [20, 10], [20, -16], [-20, -16]] },
  { id: 'drones-transit', enemy: 'scoutDrone', mission: 1, altitude: 5, points: [[-60, 52], [60, 52]] },
  { id: 'drones-yard', enemy: 'scoutDrone', mission: 2, altitude: 4, points: [[-56, 14], [-42, 14], [-42, -17], [-56, -17]] },
  {
    id: 'drones-corridors',
    enemy: 'scoutDrone',
    mission: 2,
    altitude: 4,
    points: [[-42, -28], [-42, -62], [-55, -62], [-55, -38], [-42, -38]],
  },
  { id: 'guardians-plaza', enemy: 'guardian', mission: 1, points: [[-14, 7], [14, 7], [14, -12], [-14, -12]] },
  { id: 'guardians-corridors', enemy: 'guardian', mission: 2, points: [[-42, -30], [-42, -60]] },
  { id: 'guardians-facility', enemy: 'guardian', mission: 3, points: [[-22, -46], [22, -46], [22, -85], [-22, -85]] },
  { id: 'drones-facility', enemy: 'scoutDrone', mission: 3, altitude: 5.5, points: [[-8, -44], [8, -44], [8, -70], [-8, -70]] },
  // Uplink defence wave (Mission 4): dormant until the transmitter is activated.
  { id: 'drones-chamber', enemy: 'scoutDrone', mission: 4, altitude: 6, points: [[-14, -110], [14, -110], [14, -134], [-14, -134]] },
  {
    id: 'sentinel-arena',
    enemy: 'heavySentinel',
    mission: 4,
    points: [...Array(8)].map((_, i) => {
      const a = (i / 8) * Math.PI * 2;
      return [Math.cos(a) * 17, CHAMBER.z + Math.sin(a) * 17];
    }),
  },
];

// ─── Final export ──────────────────────────────────────────────────────────
export const LEVEL = {
  bounds: WORLD_BOUNDS,
  spawn: SPAWN,
  colliders,
  buildings,
  girders,
  rubble,
  walls,
  props,
  vehicles,
  generateSkyline,
};
