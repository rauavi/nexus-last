import * as THREE from 'three';
import { collisionWorld, NOT_BOUNDARY } from './world';
import { combat } from './CombatSystem';
import { CharacterMotor } from './CharacterMotor';

// EnemyAI — the brain of every enemy, as a FINITE STATE MACHINE.
//
// An enemy is always in exactly one state. Each state has its own small
// update function and decides when to switch to another state:
//
//   idle ──► patrol ──(sees you)──► alert ──► chase ──(in range)──► attack
//     ▲         ▲                                │  ▲                 │
//     │         └──────(gave up)── search ◄──────┘  └──(out of range)─┘
//     │                                    (lost sight)
//   any state ──(shot)──► hurt (short stagger) ──► chase
//   any state ──(health 0)──► dead
//
// PERCEPTION ("can it see me?") is checked a few times a second, not every
// frame, because it costs a raycast:
//   1. Am I within detectRange?
//   2. Am I inside its field of view (or close enough to be heard)?
//   3. Line of sight: does a ray from its eye to my chest reach me without
//      hitting a wall?
// When it loses sight it remembers your LAST KNOWN POSITION, goes there and
// searches for a while before giving up and returning to its patrol.
//
// This file has no graphics. Models and animation live in components/Enemies.

const { clamp, damp } = THREE.MathUtils;
const GRAVITY = 9;
let nextId = 1;

function dampAngle(current, target, lambda, dt) {
  let diff = (target - current) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * (1 - Math.exp(-lambda * dt));
}

function angleDiff(a, b) {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return Math.abs(d);
}

/** Heading (yaw) that looks from (x1,z1) towards (x2,z2). yaw 0 looks along −Z. */
const yawTo = (x1, z1, x2, z2) => Math.atan2(-(x2 - x1), -(z2 - z1));

// Scratch vectors
const eye = new THREE.Vector3();
const toPlayer = new THREE.Vector3();
const chest = new THREE.Vector3();
const droneProbe = new THREE.Vector3();

export class Enemy {
  /**
   * @param {string} kind     key of ENEMY_TYPES
   * @param {object} cfg      the ENEMY_TYPES entry
   * @param {object} patrol   PATROLS entry ({ points: [[x,z],…], altitude })
   * @param {number} startIndex which waypoint to start at
   * @param {object} hooks    callbacks into the game: fire, strike, slam, alert, died, sound
   */
  constructor(kind, cfg, patrol, startIndex, hooks) {
    this.id = nextId++;
    this.kind = kind;
    this.cfg = cfg;
    this.hooks = hooks;
    this.waypoints = patrol.points.map(([x, z]) => new THREE.Vector3(x, 0, z));
    this.altitude = patrol.altitude ?? 4;
    this.wp = startIndex % this.waypoints.length;
    this.home = this.waypoints[this.wp].clone();

    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.yaw = 0;
    this.motor = cfg.flying ? null : new CharacterMotor(collisionWorld, { radius: cfg.radius, height: cfg.height });

    // Combat target interface (see CombatSystem)
    this.metal = true;
    this.center = new THREE.Vector3();
    this.radius = cfg.parts[0].radius;
    this.parts = cfg.parts.map((p) => ({ ...p, offset: new THREE.Vector3(...p.offset), center: new THREE.Vector3() }));
    this.alive = () => this.state !== 'dead';
    this.onHit = (damage, point, info) => this.takeDamage(damage, point, info);

    this.reset();
  }

  /** (Re)spawn at the patrol start. */
  reset() {
    const start = this.home;
    this.health = this.cfg.health;
    this.state = 'patrol';
    this.stateTime = 0;
    this.aware = false; // is it hunting the player?
    this.canSee = false;
    this.lastSeen = -100;
    this.lastKnown = new THREE.Vector3();
    this.perceiveTimer = Math.random() * 0.2;
    this.nextAttackAt = 0;
    this.burstLeft = 0;
    this.burstTimer = 0;
    this.windup = 0; // 0…1 while charging an attack (drives the glow "tell")
    this.attackKind = null;
    this.nextSlamAt = 0;
    this.strafeDir = Math.random() < 0.5 ? -1 : 1;
    this.strafeTimer = 2;
    this.avoidTimer = 0;
    this.avoidDir = 1;
    this.stuckTimer = 0;
    this.staggerAcc = 0;
    this.hitFlash = 0;
    this.deathTime = 0;
    this.removed = false; // hidden after the death animation
    this.crashed = false;
    this.distToPlayer = 999;
    this.lastDamagedAt = -100;
    this.vel.set(0, 0, 0);
    this.yaw = Math.random() * Math.PI * 2;
    if (this.motor) {
      this.motor.teleport(start.x, start.z);
      this.pos.copy(this.motor.pos);
    } else {
      this.pos.set(start.x, collisionWorld.groundHeight(start.x, start.z, 0.4, 50) + this.altitude, start.z);
    }
    this.updateParts();
  }

  setState(state) {
    if (this.state === state) return;
    this.state = state;
    this.stateTime = 0;
    this.windup = 0;
    this.attackKind = null;
  }

  // ─── Perception ─────────────────────────────────────────────────────────
  eyePosition(out) {
    const h = this.cfg.flying ? 0 : this.cfg.height * 0.85;
    return out.set(this.pos.x, this.pos.y + h, this.pos.z);
  }

  perceive() {
    const player = combat.player;
    this.canSee = false;
    if (!player.alive()) return;
    const p = player.pos;
    chest.set(p.x, p.y + 1.3, p.z);
    this.eyePosition(eye);
    toPlayer.subVectors(chest, eye);
    const dist = toPlayer.length();
    if (dist > this.cfg.detectRange && !(this.aware && dist < this.cfg.detectRange * 1.5)) return;

    // Field of view (aware enemies track you all around).
    const facing = angleDiff(yawTo(this.pos.x, this.pos.z, p.x, p.z), this.yaw);
    const inCone = facing < ((this.cfg.fov / 2) * Math.PI) / 180;
    if (!inCone && !this.aware && dist > this.cfg.hearRange) return;

    // Line of sight
    toPlayer.divideScalar(dist);
    const blocked = collisionWorld.raycast(eye, toPlayer, dist - 0.3, NOT_BOUNDARY);
    if (blocked) return;

    this.canSee = true;
    this.lastSeen = performance.now() / 1000;
    this.lastKnown.copy(p);
  }

  /** Become aware of the player (seen, shot, or alerted by a squad-mate). */
  notice(fromAlly = false) {
    if (this.state === 'dead') return;
    if (combat.player.alive()) this.lastKnown.copy(combat.player.pos);
    if (!this.aware) {
      this.aware = true;
      this.lastSeen = performance.now() / 1000;
      this.setState('alert');
      this.hooks.sound?.(this, 'alert');
      if (!fromAlly) this.hooks.alert?.(this);
    }
  }

  // ─── Damage ─────────────────────────────────────────────────────────────
  takeDamage(damage, point, { dir } = {}) {
    if (this.state === 'dead') return { destroyed: false };
    this.health -= damage;
    this.hitFlash = 1;
    const now = performance.now() / 1000;
    if (now - this.lastDamagedAt > 1.2) this.staggerAcc = 0;
    this.lastDamagedAt = now;
    this.staggerAcc += damage;
    this.hooks.sound?.(this, 'hit');

    if (this.health <= 0) {
      this.health = 0;
      this.die(dir);
      return { destroyed: true };
    }
    // Getting shot always reveals where you are — no standing around.
    this.notice();
    if (this.state === 'alert') this.setState('chase');
    if (dir && this.cfg.flying) this.vel.addScaledVector(dir, 2.5); // drones get knocked back
    if (this.cfg.staggerThreshold && this.staggerAcc >= this.cfg.staggerThreshold) {
      this.staggerAcc = 0;
      this.setState('hurt');
    }
    return { destroyed: false };
  }

  die(dir) {
    this.setState('dead');
    this.aware = false;
    this.deathTime = 0;
    if (dir) this.vel.addScaledVector(dir, this.cfg.flying ? 4 : 0);
    this.hooks.died?.(this);
  }

  // ─── Main update ────────────────────────────────────────────────────────
  update(dt, now) {
    this.stateTime += dt;
    this.hitFlash = Math.max(0, this.hitFlash - dt * 6);
    const p = combat.player.pos;
    this.distToPlayer = Math.hypot(p.x - this.pos.x, p.z - this.pos.z);

    if (this.state === 'dead') {
      this.updateDead(dt);
      return;
    }

    // If the player has died, stand down.
    if (!combat.player.alive() && this.aware) {
      this.aware = false;
      this.setState('patrol');
    }

    this.perceiveTimer -= dt;
    if (this.perceiveTimer <= 0) {
      this.perceiveTimer = this.aware ? 0.12 : 0.25;
      this.perceive();
      if (this.canSee && !this.aware) this.notice();
    }

    // steer() / strafe() / updateAttack() write the wanted velocity into
    // this.wishX / this.wishZ (no temporary arrays every frame).
    this.wishX = 0;
    this.wishZ = 0;
    let faceYaw = null;
    const cfg = this.cfg;
    const seenAgo = now - this.lastSeen;

    switch (this.state) {
      case 'idle': {
        if (this.stateTime > 1.5) this.setState('patrol');
        break;
      }
      case 'patrol': {
        const target = this.waypoints[this.wp];
        const d = Math.hypot(target.x - this.pos.x, target.z - this.pos.z);
        if (d < 1.2) {
          this.wp = (this.wp + 1) % this.waypoints.length;
          if (!cfg.flying && Math.random() < 0.5) this.setState('idle'); // pause and look around
        } else {
          this.steer(target.x, target.z, cfg.patrolSpeed, dt);
        }
        break;
      }
      case 'alert': {
        // "Detection": stop, turn to face you, flash the eye — gives you a moment to react.
        faceYaw = yawTo(this.pos.x, this.pos.z, this.lastKnown.x, this.lastKnown.z);
        if (this.stateTime > (cfg.flying ? 0.45 : 0.7)) this.setState('chase');
        break;
      }
      case 'chase': {
        if (this.canSee && this.distToPlayer <= cfg.attackRange) {
          this.setState('attack');
          break;
        }
        if (seenAgo > cfg.loseTime) {
          this.setState('search');
          break;
        }
        const target = this.canSee ? p : this.lastKnown;
        const d = Math.hypot(target.x - this.pos.x, target.z - this.pos.z);
        if (!this.canSee && d < 1.5) {
          this.setState('search');
          break;
        }
        this.steer(target.x, target.z, cfg.chaseSpeed, dt);
        break;
      }
      case 'search': {
        // Look around the last known position, then give up.
        faceYaw = this.yaw + dt * 1.6;
        if (this.canSee) this.setState('chase');
        else if (this.stateTime > 4) {
          this.aware = false;
          this.setState('patrol');
        }
        break;
      }
      case 'hurt': {
        // Short stagger: can't move or attack.
        if (this.stateTime > 0.45) this.setState('chase');
        break;
      }
      case 'attack': {
        faceYaw = this.updateAttack(dt, now);
        break;
      }
      default:
        break;
    }

    // Move + face
    this.move(dt, this.wishX, this.wishZ);
    const speed = Math.hypot(this.vel.x, this.vel.z);
    if (faceYaw === null) {
      if (this.aware && this.canSee) faceYaw = yawTo(this.pos.x, this.pos.z, p.x, p.z);
      else if (speed > 0.3) faceYaw = Math.atan2(-this.vel.x, -this.vel.z);
    }
    if (faceYaw !== null) this.yaw = dampAngle(this.yaw, faceYaw, cfg.flying ? 6 : this.kind === 'heavySentinel' ? 2 : 7, dt);
    this.updateParts();
  }

  /** Runs the current attack pattern: sets this.wishX/Z, returns the yaw to face. */
  updateAttack(dt, now) {
    const cfg = this.cfg;
    const p = combat.player.pos;
    const faceYaw = yawTo(this.pos.x, this.pos.z, p.x, p.z);
    const seenAgo = now - this.lastSeen;

    // ── Guardian: close the gap, wind up, arc-blast ──
    if (this.kind === 'guardian') {
      if (this.attackKind === 'strike') {
        this.windup = Math.min(this.windup + dt / cfg.windup, 1);
        if (this.windup >= 1) {
          // Lunge forward as it strikes.
          this.vel.x += -Math.sin(this.yaw) * cfg.lungeSpeed * 0.6;
          this.vel.z += -Math.cos(this.yaw) * cfg.lungeSpeed * 0.6;
          this.hooks.strike?.(this);
          this.attackKind = null;
          this.windup = 0;
          this.nextAttackAt = now + cfg.cooldown;
        }
        return faceYaw;
      }
      if (this.distToPlayer > cfg.attackRange + 1 || seenAgo > 0.6) {
        this.setState('chase');
        return faceYaw;
      }
      if (now >= this.nextAttackAt) {
        this.attackKind = 'strike';
        this.hooks.sound?.(this, 'charge');
      } else {
        // Between strikes: circle the player instead of standing still.
        this.strafe(p, 2.4, cfg.attackRange - 0.6, dt);
      }
      return faceYaw;
    }

    // ── Ranged units (drone, sentinel) ──
    if (this.attackKind === 'slam') {
      this.windup = Math.min(this.windup + dt / 0.8, 1);
      if (this.windup >= 1) {
        this.hooks.slam?.(this);
        this.attackKind = null;
        this.windup = 0;
        this.nextSlamAt = now + cfg.slamCooldown;
        this.nextAttackAt = Math.max(this.nextAttackAt, now + 1);
      }
      return faceYaw;
    }
    if (this.attackKind === 'shoot') {
      if (this.windup < 1) {
        this.windup = Math.min(this.windup + dt / cfg.windup, 1);
      } else {
        this.burstTimer -= dt;
        if (this.burstTimer <= 0 && this.burstLeft > 0) {
          this.hooks.fire?.(this);
          this.burstLeft--;
          this.burstTimer = cfg.burstGap;
        }
        if (this.burstLeft <= 0) {
          this.attackKind = null;
          this.windup = 0;
          this.nextAttackAt = now + cfg.fireInterval * (0.8 + Math.random() * 0.4);
        }
      }
    }

    // Too far or lost sight → chase again (but finish a burst first).
    if (!this.attackKind && (this.distToPlayer > cfg.attackRange * 1.15 || seenAgo > 1)) {
      this.setState('chase');
      return faceYaw;
    }

    // Sentinel: if you get close, slam the ground.
    if (cfg.slamRange && !this.attackKind && this.distToPlayer < cfg.slamRange && now >= this.nextSlamAt) {
      this.attackKind = 'slam';
      this.hooks.sound?.(this, 'slamCharge');
      return faceYaw;
    }

    if (!this.attackKind && now >= this.nextAttackAt && this.canSee) {
      this.attackKind = 'shoot';
      this.burstLeft = cfg.burst;
      this.burstTimer = 0;
      this.hooks.sound?.(this, 'charge');
    }

    // Keep moving while fighting: hold the preferred range and strafe.
    const strafeSpeed = this.kind === 'heavySentinel' ? 0.8 : 3.2;
    this.strafe(p, strafeSpeed, cfg.preferredRange, dt);
    return faceYaw;
  }

  /** Circle around a point at roughly `range` metres. */
  strafe(p, speed, range, dt) {
    this.strafeTimer -= dt;
    if (this.strafeTimer <= 0) {
      this.strafeDir *= -1;
      this.strafeTimer = 1.5 + Math.random() * 2;
    }
    const dx = p.x - this.pos.x;
    const dz = p.z - this.pos.z;
    const d = Math.hypot(dx, dz) || 1;
    const nx = dx / d;
    const nz = dz / d;
    const radial = clamp((d - range) * 0.6, -1, 1); // + = move closer
    const sx = -nz * this.strafeDir;
    const sz = nx * this.strafeDir;
    let wx = nx * radial + sx * 0.8;
    let wz = nz * radial + sz * 0.8;
    const len = Math.hypot(wx, wz) || 1;
    wx = (wx / len) * speed;
    wz = (wz / len) * speed;
    this.avoid(wx, wz, dt);
  }

  /** Head towards (x, z) at `speed`, sliding around obstacles. */
  steer(x, z, speed, dt) {
    const dx = x - this.pos.x;
    const dz = z - this.pos.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.01) {
      this.wishX = 0;
      this.wishZ = 0;
      return;
    }
    const s = Math.min(speed, d * 2); // slow down on arrival
    this.avoid((dx / d) * s, (dz / d) * s, dt);
  }

  /**
   * Very simple obstacle avoidance: if we're trying to move but not getting
   * anywhere (pressed against a wall), side-step for a moment.
   */
  avoid(wx, wz, dt) {
    const wish = Math.hypot(wx, wz);
    const actual = Math.hypot(this.vel.x, this.vel.z);
    if (wish > 0.8 && actual < wish * 0.25) this.stuckTimer += dt;
    else this.stuckTimer = Math.max(0, this.stuckTimer - dt);
    if (this.stuckTimer > 0.4 && this.avoidTimer <= 0) {
      this.avoidTimer = 0.9;
      this.avoidDir = Math.random() < 0.5 ? -1 : 1;
      this.stuckTimer = 0;
    }
    if (this.avoidTimer > 0) {
      this.avoidTimer -= dt;
      // Rotate the wish direction ~80° to slide along the obstacle.
      const a = this.avoidDir * 1.4;
      const c = Math.cos(a);
      const s = Math.sin(a);
      this.wishX = wx * c - wz * s;
      this.wishZ = wx * s + wz * c;
      return;
    }
    this.wishX = wx;
    this.wishZ = wz;
  }

  move(dt, wishX, wishZ) {
    if (this.motor) {
      this.motor.update(dt, wishX, wishZ);
      this.pos.copy(this.motor.pos);
      this.vel.copy(this.motor.vel);
      return;
    }
    // Drones fly: ease velocity, keep altitude, don't fly into buildings.
    this.vel.x = damp(this.vel.x, wishX, 3, dt);
    this.vel.z = damp(this.vel.z, wishZ, 3, dt);
    const ground = collisionWorld.groundHeight(this.pos.x, this.pos.z, 0.4, this.pos.y);
    let targetY = ground + this.altitude;
    if (this.aware && combat.player.alive()) targetY = Math.max(combat.player.pos.y + 3.2, ground + 2.2);
    targetY += Math.sin(performance.now() / 700 + this.id) * 0.25;
    this.vel.y = damp(this.vel.y, (targetY - this.pos.y) * 2, 4, dt);
    this.pos.addScaledVector(this.vel, dt);
    droneProbe.set(this.pos.x, this.pos.y - 0.4, this.pos.z);
    collisionWorld.resolveCircle(droneProbe, this.cfg.radius, 0.8, 0);
    this.pos.x = droneProbe.x;
    this.pos.z = droneProbe.z;
  }

  updateDead(dt) {
    this.deathTime += dt;
    if (this.cfg.flying) {
      // Spin down and fall; crash on the ground.
      if (!this.crashed) {
        this.vel.y -= GRAVITY * 1.4 * dt;
        this.pos.addScaledVector(this.vel, dt);
        this.yaw += dt * 9;
        const ground = collisionWorld.groundHeight(this.pos.x, this.pos.z, 0.3, this.pos.y + 0.5);
        if (this.pos.y <= ground + 0.3 || this.deathTime > 3) {
          this.pos.y = ground + 0.3;
          this.crashed = true;
          this.hooks.crashed?.(this);
        }
      }
    } else if (this.motor) {
      this.motor.update(dt, 0, 0);
      this.pos.copy(this.motor.pos);
    }
    if (this.deathTime > 6) this.removed = true;
    this.updateParts();
  }

  /** Move the hit spheres with the body (offsets are in the enemy's local space). */
  updateParts() {
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    for (const part of this.parts) {
      const o = part.offset;
      // Rotate the offset by yaw around Y.
      part.center.set(this.pos.x + o.x * cos + o.z * sin, this.pos.y + o.y, this.pos.z - o.x * sin + o.z * cos);
    }
    this.center.copy(this.parts[0].center);
  }

  /** Where shots come from (in front of the body). */
  muzzlePosition(out, side = 0) {
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    const m = this.cfg.flying ? { x: 0, y: -0.3, z: -0.32 } : { x: side * 1.25, y: 2.96, z: -1.45 };
    return out.set(this.pos.x + m.x * cos + m.z * sin, this.pos.y + m.y, this.pos.z - m.x * sin + m.z * cos);
  }
}

export { yawTo, angleDiff };
