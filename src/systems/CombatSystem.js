import * as THREE from 'three';
import { collisionWorld, NOT_BOUNDARY } from './world';
import { playerState } from './playerState';
import { usePlayerStore } from '../store/usePlayerStore';
import { useMissionStore } from '../store/useMissionStore';

// CombatSystem — hit detection for hitscan weapons.
//
// A shot is a RAY: a start point plus a direction. We find the closest thing
// along it out of three kinds of surface:
//   • level geometry (walls, buildings, crates) — via the CollisionSystem's raycast
//   • the ground plane (y = 0)
//   • registered TARGETS (practice targets now, enemies in Phase 4), tested as spheres
// The closest hit wins. Targets get `onHit(damage, point)` called.

const targets = new Set();
const UP = { x: 0, y: 1, z: 0 };
const tmp = new THREE.Vector3();

/** Distance along a ray to a sphere, or null. Solves |o + t·d − c|² = r². */
function raySphere(origin, dir, center, radius) {
  tmp.set(origin.x - center.x, origin.y - center.y, origin.z - center.z);
  const b = tmp.x * dir.x + tmp.y * dir.y + tmp.z * dir.z;
  const c = tmp.lengthSq() - radius * radius;
  const disc = b * b - c;
  if (disc < 0) return null;
  const t = -b - Math.sqrt(disc);
  return t >= 0 ? t : null;
}

export const combat = {
  /**
   * target: { center: Vector3 (kept up to date by its owner), radius,
   *           parts?: [{ center: Vector3, radius, mult, crit }],
   *           alive(): boolean, onHit(damage, point, info): { destroyed?: boolean } }
   * Returns an unregister function.
   */
  register(target) {
    targets.add(target);
    return () => targets.delete(target);
  },

  /** Closest hit along a ray. Always returns an object with `point`. */
  fireRay(origin, dir, range = 250) {
    let best = null;

    const world = collisionWorld.raycast(origin, dir, range, NOT_BOUNDARY);
    if (world) best = { distance: world.distance, normal: world.normal, kind: 'world' };

    if (dir.y < -1e-4) {
      const t = -origin.y / dir.y;
      if (t >= 0 && t < (best?.distance ?? range)) best = { distance: t, normal: UP, kind: 'ground' };
    }

    for (const target of targets) {
      if (!target.alive()) continue;
      // Simple targets are one sphere; enemies are several ("parts"), some of
      // them weak points that take extra damage.
      const parts = target.parts ?? [target];
      for (const part of parts) {
        const t = raySphere(origin, dir, part.center, part.radius);
        if (t !== null && t < (best?.distance ?? range)) {
          best = { distance: t, target, part, kind: 'target' };
        }
      }
    }

    const distance = best?.distance ?? range;
    const point = new THREE.Vector3(origin.x, origin.y, origin.z).addScaledVector(dir, distance);
    if (best?.kind === 'target') {
      best.normal = point.clone().sub(best.part.center).normalize();
      best.crit = Boolean(best.part.crit);
    }
    return { kind: 'none', normal: UP, ...best, distance, point };
  },

  /** Deals damage to whatever `hit` found. `dir` (shot direction) is used for knock-back. */
  applyHit(hit, damage, dir) {
    if (hit.kind !== 'target') return null;
    const mult = hit.part?.mult ?? 1;
    const result = hit.target.onHit(damage * mult, hit.point, { crit: hit.crit, dir }) ?? {};
    return { ...result, crit: hit.crit };
  },

  /** Every registered target (used by the HUD and AI for awareness). */
  get targets() {
    return targets;
  },

  // ─── The player as something enemies can hit ───
  // The PlayerController keeps `player.pos` (feet position) up to date.
  player: { pos: new THREE.Vector3(), radius: 0.45, height: 1.8, alive: () => false },

  /** Distance from a point to the player's body (a vertical capsule), 0 if inside. */
  distanceToPlayer(point) {
    const p = this.player.pos;
    const y = Math.min(Math.max(point.y, p.y + 0.35), p.y + this.player.height - 0.35);
    const d = Math.hypot(point.x - p.x, point.y - y, point.z - p.z) - 0.35 - this.player.radius * 0.3;
    return Math.max(0, d);
  },

  /** Enemies call this to hurt the player. `from` is where the attack came from (for the HUD arrow). */
  damagePlayer(amount, from, { shake = 0 } = {}) {
    if (!this.player.alive()) return;
    // No damage once the mission is won (the results screen is coming up).
    if (useMissionStore.getState().status === 'complete') return;
    if (!this.godMode) usePlayerStore.getState().takeDamage(amount);
    if (from) {
      playerState.damageFrom.push({ x: from.x, z: from.z, t: performance.now() });
      if (playerState.damageFrom.length > 6) playerState.damageFrom.shift();
    }
    playerState.shake = Math.max(playerState.shake, shake || Math.min(amount / 40, 0.6));
  },
};
