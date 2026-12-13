// CollisionSystem — keeps things from walking through walls.
//
// Every solid object in the level is stored as an axis-aligned bounding box
// (AABB): { minX, maxX, minY, maxY, minZ, maxZ }. Boxes are cheap to test
// and fit a city made of buildings, walls and crates very well.
//
// Testing the player against ~600 boxes every frame would be wasteful, so the
// boxes are sorted into a uniform GRID (a "spatial hash"). To check a spot we
// only look at the few boxes in the grid cells around it.
//
// Three queries are provided:
//   resolveCircle — push a moving character (a vertical cylinder) out of walls
//   groundHeight  — find the floor under a character (lets you stand on crates)
//   raycast       — first box hit along a ray (camera collision, bullets, line of sight)

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/** Raycast filter that ignores the invisible map-edge walls. Shared, so no new function per ray. */
export const NOT_BOUNDARY = (b) => b.tag !== 'boundary';

export class CollisionWorld {
  constructor(cellSize = 10) {
    this.cellSize = cellSize;
    this.boxes = [];
    this.cells = new Map();
    this.byId = new Map();
    this.stamp = 0;
    this.scratch = [];
  }

  // A number key instead of a "x,z" string: no new string per lookup, which
  // matters because characters and rays look up hundreds of cells per frame.
  cellKey(ix, iz) {
    return (ix + 4096) * 8192 + (iz + 4096);
  }

  add(box) {
    const b = { enabled: true, ...box, _stamp: 0 };
    this.boxes.push(b);
    if (b.id) {
      if (!this.byId.has(b.id)) this.byId.set(b.id, []);
      this.byId.get(b.id).push(b);
    }
    const s = this.cellSize;
    for (let ix = Math.floor(b.minX / s); ix <= Math.floor(b.maxX / s); ix++) {
      for (let iz = Math.floor(b.minZ / s); iz <= Math.floor(b.maxZ / s); iz++) {
        const key = this.cellKey(ix, iz);
        if (!this.cells.has(key)) this.cells.set(key, []);
        this.cells.get(key).push(b);
      }
    }
    return b;
  }

  /** Turn a group of boxes (e.g. a door) on or off. */
  setEnabled(id, enabled) {
    this.byId.get(id)?.forEach((b) => (b.enabled = enabled));
  }

  /** All enabled boxes whose XZ footprint overlaps the rectangle. */
  query(minX, maxX, minZ, maxZ, out = this.scratch) {
    out.length = 0;
    const stamp = ++this.stamp; // marks boxes already added (a box can span many cells)
    const s = this.cellSize;
    for (let ix = Math.floor(minX / s); ix <= Math.floor(maxX / s); ix++) {
      for (let iz = Math.floor(minZ / s); iz <= Math.floor(maxZ / s); iz++) {
        const cell = this.cells.get(this.cellKey(ix, iz));
        if (!cell) continue;
        for (const b of cell) {
          if (b._stamp === stamp || !b.enabled) continue;
          b._stamp = stamp;
          if (b.maxX < minX || b.minX > maxX || b.maxZ < minZ || b.minZ > maxZ) continue;
          out.push(b);
        }
      }
    }
    return out;
  }

  /**
   * Pushes a character out of any box it overlaps.
   * The character is a cylinder: centre (pos.x, pos.z), `radius`, from feet
   * (pos.y) up to pos.y + height. Boxes no taller than `stepHeight` above the
   * feet are ignored here — groundHeight() lets the character step onto them.
   * Mutates `pos`. Returns true if anything was hit.
   */
  resolveCircle(pos, radius, height, stepHeight = 0.45) {
    const feet = pos.y;
    const head = pos.y + height;
    let hit = false;
    for (let pass = 0; pass < 3; pass++) {
      let moved = false;
      const boxes = this.query(pos.x - radius, pos.x + radius, pos.z - radius, pos.z + radius);
      for (const b of boxes) {
        if (b.maxY <= feet + stepHeight || b.minY >= head) continue;
        // Closest point on the box footprint to the circle centre.
        const cx = clamp(pos.x, b.minX, b.maxX);
        const cz = clamp(pos.z, b.minZ, b.maxZ);
        const dx = pos.x - cx;
        const dz = pos.z - cz;
        const d2 = dx * dx + dz * dz;
        if (d2 >= radius * radius) continue;
        if (d2 > 1e-9) {
          // Outside the box but overlapping: push straight away from the closest point.
          const d = Math.sqrt(d2);
          pos.x += (dx / d) * (radius - d);
          pos.z += (dz / d) * (radius - d);
        } else {
          // Centre is inside the box: leave through the nearest face.
          const left = pos.x - b.minX;
          const right = b.maxX - pos.x;
          const back = pos.z - b.minZ;
          const front = b.maxZ - pos.z;
          const m = Math.min(left, right, back, front);
          if (m === left) pos.x = b.minX - radius;
          else if (m === right) pos.x = b.maxX + radius;
          else if (m === back) pos.z = b.minZ - radius;
          else pos.z = b.maxZ + radius;
        }
        moved = hit = true;
      }
      if (!moved) break;
    }
    return hit;
  }

  /** Highest walkable surface under the character (0 = street level). */
  groundHeight(x, z, radius, feetY, stepHeight = 0.45) {
    let ground = 0;
    const boxes = this.query(x - radius, x + radius, z - radius, z + radius);
    for (const b of boxes) {
      if (b.maxY > feetY + stepHeight || b.maxY <= ground) continue;
      const cx = clamp(x, b.minX, b.maxX);
      const cz = clamp(z, b.minZ, b.maxZ);
      if ((x - cx) ** 2 + (z - cz) ** 2 < radius * radius) ground = b.maxY;
    }
    return ground;
  }

  /**
   * First box hit by a ray (the "slab" method).
   * A box is the overlap of three "slabs" (between its min and max on each
   * axis). The ray is inside the box between the LATEST slab entry and the
   * EARLIEST slab exit — if entry comes after exit, it missed.
   * origin/dir: {x,y,z}; dir should be normalised.
   * Returns { distance, box, normal: {x,y,z} } or null.
   */
  raycast(origin, dir, maxDistance, filter) {
    // Walk the ray in cell-sized chunks, nearest first. Each chunk only checks
    // the grid cells around that piece of the ray, and we stop as soon as a hit
    // is closer than the next chunk — so a long line-of-sight ray that hits a
    // wall after 3 m never looks at boxes 40 m away.
    const s = this.cellSize;
    const stamp = ++this.stamp; // each box is tested at most once per ray
    let bestT = Infinity;
    let bestBox = null;
    let bestAxis = -1;
    let bestSign = 0;
    for (let c0 = 0; c0 < maxDistance && c0 <= bestT; c0 += s) {
      const c1 = Math.min(c0 + s, maxDistance);
      const ax = origin.x + dir.x * c0;
      const az = origin.z + dir.z * c0;
      const bx = origin.x + dir.x * c1;
      const bz = origin.z + dir.z * c1;
      const ix1 = Math.floor(Math.max(ax, bx) / s);
      const iz1 = Math.floor(Math.max(az, bz) / s);
      for (let ix = Math.floor(Math.min(ax, bx) / s); ix <= ix1; ix++) {
        for (let iz = Math.floor(Math.min(az, bz) / s); iz <= iz1; iz++) {
          const cell = this.cells.get(this.cellKey(ix, iz));
          if (!cell) continue;
          for (let i = 0; i < cell.length; i++) {
            const b = cell[i];
            if (b._stamp === stamp || !b.enabled) continue;
            b._stamp = stamp;
            if (filter && !filter(b)) continue;
            // Slab test, one axis at a time (written out to avoid temporary arrays).
            let tMin = 0;
            let tMax = maxDistance;
            let axis = -1;
            let sign = 0;
            let missed = false;
            for (let a = 0; a < 3; a++) {
              const o = a === 0 ? origin.x : a === 1 ? origin.y : origin.z;
              const d = a === 0 ? dir.x : a === 1 ? dir.y : dir.z;
              const lo = a === 0 ? b.minX : a === 1 ? b.minY : b.minZ;
              const hi = a === 0 ? b.maxX : a === 1 ? b.maxY : b.maxZ;
              if (Math.abs(d) < 1e-9) {
                if (o < lo || o > hi) {
                  missed = true;
                  break;
                }
                continue;
              }
              let t1 = (lo - o) / d;
              let t2 = (hi - o) / d;
              let sg = -1; // entering through the min face → normal points −axis
              if (t1 > t2) {
                const tmp = t1;
                t1 = t2;
                t2 = tmp;
                sg = 1;
              }
              if (t1 > tMin) {
                tMin = t1;
                axis = a;
                sign = sg;
              }
              if (t2 < tMax) tMax = t2;
              if (tMin > tMax) {
                missed = true;
                break;
              }
            }
            if (!missed && tMin < bestT) {
              bestT = tMin;
              bestBox = b;
              bestAxis = axis;
              bestSign = sign;
            }
          }
        }
      }
    }
    if (!bestBox) return null;
    const normal = { x: 0, y: 0, z: 0 };
    if (bestAxis === 0) normal.x = bestSign;
    else if (bestAxis === 1) normal.y = bestSign;
    else if (bestAxis === 2) normal.z = bestSign;
    else normal.y = 1; // ray started inside the box
    return { distance: bestT, box: bestBox, normal };
  }
}

/** Builds the collision world for a level's collider list. */
export function createCollisionWorld(colliders) {
  const world = new CollisionWorld(10);
  colliders.forEach((c) => world.add(c));
  return world;
}
