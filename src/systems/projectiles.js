import * as THREE from 'three';
import { collisionWorld, NOT_BOUNDARY } from './world';
import { combat } from './CombatSystem';
import { effects } from './effectsBus';

// Enemy projectiles. Unlike the player's hitscan rifle, enemy shots are slow,
// glowing bolts you can SEE and DODGE — fairer, and more fun.
//
// Every frame each bolt moves a small step. For that step we check:
//   1. did it pass close enough to the player's body?  → damage
//   2. did it hit a wall or the ground?                → impact (+ splash)
// Bolts are pooled: a fixed array of objects reused forever.

const MAX = 96;
const step = new THREE.Vector3();
const dir = new THREE.Vector3();
const probe = new THREE.Vector3();

class ProjectilePool {
  items = Array.from({ length: MAX }, () => ({
    active: false,
    pos: new THREE.Vector3(),
    vel: new THREE.Vector3(),
    from: new THREE.Vector3(),
    gravity: 0,
    damage: 0,
    radius: 0.15,
    splash: 0,
    life: 0,
    color: new THREE.Color(),
  }));

  spawn({ pos, vel, gravity = 0, damage, radius = 0.15, splash = 0, color = '#ff3d5a', life = 4 }) {
    const p = this.items.find((i) => !i.active);
    if (!p) return;
    p.active = true;
    p.pos.copy(pos);
    p.from.copy(pos);
    p.vel.copy(vel);
    p.gravity = gravity;
    p.damage = damage;
    p.radius = radius;
    p.splash = splash;
    p.life = life;
    p.color.set(color);
  }

  clear() {
    this.items.forEach((i) => (i.active = false));
  }

  update(dt) {
    for (const p of this.items) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      p.vel.y -= p.gravity * dt;
      step.copy(p.vel).multiplyScalar(dt);
      const len = step.length();
      dir.copy(step).divideScalar(len || 1);

      // 1. Player — test a few points along this step so fast bolts can't skip through.
      let hitPlayer = false;
      for (let s = 1; s <= 3; s++) {
        probe.copy(p.pos).addScaledVector(step, s / 3);
        if (combat.player.alive() && combat.distanceToPlayer(probe) < p.radius + 0.15) {
          hitPlayer = true;
          break;
        }
      }
      if (hitPlayer) {
        combat.damagePlayer(p.damage, p.from);
        this.explode(p, probe, dir.clone().negate(), true);
        continue;
      }

      // 2. World
      const wall = collisionWorld.raycast(p.pos, dir, len, NOT_BOUNDARY);
      if (wall) {
        probe.copy(p.pos).addScaledVector(dir, wall.distance);
        this.explode(p, probe, wall.normal, false);
        continue;
      }
      p.pos.add(step);
      if (p.pos.y <= 0) {
        p.pos.y = 0.02;
        this.explode(p, p.pos, { x: 0, y: 1, z: 0 }, false);
      }
    }
  }

  explode(p, point, normal, hitPlayer) {
    p.active = false;
    if (p.splash > 0) {
      effects.emit('explosion', { point: point.clone(), size: p.splash / 3, color: '#ff6a3d' });
      if (!hitPlayer) {
        const d = combat.distanceToPlayer(point);
        if (d < p.splash) combat.damagePlayer(p.damage * (1 - d / p.splash) * 0.8, p.from, { shake: 0.5 });
      }
    } else {
      effects.emit('impact', { point: point.clone(), normal, color: '#ff4a5f', count: 8 });
    }
  }
}

export const projectiles = new ProjectilePool();
