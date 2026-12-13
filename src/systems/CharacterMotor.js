import * as THREE from 'three';

// CharacterMotor — moves a body through the level with gravity and collisions.
//
// Used by the player now, and by ground enemies in Phase 4. Each update:
//   1. ease the horizontal velocity towards the requested ("wish") velocity
//   2. move horizontally, then let the CollisionSystem push the body out of walls
//   3. apply gravity, move vertically, snap onto the floor / crate tops
// Returns events ({ jumped, landed }) so animation and audio can react.

const damp = THREE.MathUtils.damp;

export class CharacterMotor {
  constructor(world, { radius = 0.4, height = 1.8, gravity = 24, stepHeight = 0.45 } = {}) {
    this.world = world;
    this.radius = radius;
    this.height = height;
    this.gravity = gravity;
    this.stepHeight = stepHeight;
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.grounded = true;
    this.airTime = 0;
    this.events = { jumped: false, landed: 0 };
  }

  teleport(x, z) {
    this.pos.set(x, this.world.groundHeight(x, z, this.radius, 50), z);
    this.vel.set(0, 0, 0);
    this.grounded = true;
  }

  get horizontalSpeed() {
    return Math.hypot(this.vel.x, this.vel.z);
  }

  /**
   * One physics step. Returns the same `events` object every call (filled in
   * fresh each time) so ~20 characters × 60 frames don't create garbage.
   */
  update(dt, wishX, wishZ, jump = false, jumpSpeed = 8) {
    const events = this.events;
    events.jumped = false;
    events.landed = 0;
    const p = this.pos;
    const v = this.vel;

    // Strong grip on the ground, little control in the air.
    const accel = this.grounded ? 14 : 2.5;
    v.x = damp(v.x, wishX, accel, dt);
    v.z = damp(v.z, wishZ, accel, dt);
    p.x += v.x * dt;
    p.z += v.z * dt;
    this.world.resolveCircle(p, this.radius, this.height, this.stepHeight);

    if (jump && this.grounded) {
      v.y = jumpSpeed;
      this.grounded = false;
      events.jumped = true;
    }
    v.y -= this.gravity * dt;
    p.y += v.y * dt;

    const ground = this.world.groundHeight(p.x, p.z, this.radius * 0.75, p.y, this.stepHeight);
    if (p.y <= ground) {
      if (!this.grounded) events.landed = -v.y; // impact speed
      p.y = ground;
      v.y = 0;
      this.grounded = true;
    } else if (p.y - ground > 0.05) {
      this.grounded = false;
    }
    this.airTime = this.grounded ? 0 : this.airTime + dt;
    return events;
  }
}
