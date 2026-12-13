import * as THREE from 'three';
import { RIG } from './buildOperative';

// Procedural animation for the operative rig.
//
// Instead of playing pre-made animation clips, each frame we compute a POSE
// from the character's state (speed, airborne, aiming, reloading…) and ease
// every joint towards it with `damp`. Benefits for a code-only game:
//   • no animation files to author or license
//   • transitions blend automatically (walk → run → sprint is one formula)
//   • reacts to real physics (legs cycle with distance actually travelled,
//     landings squash by real impact speed)
//
// Leg cycle: `phase` advances with distance walked. Each thigh swings with
// sin(phase) (the left leg is half a cycle behind) and the knee bends while
// the leg swings forward. Amplitude grows with speed.

const { damp, clamp, smoothstep, lerp } = THREE.MathUtils;
const DOWN = new THREE.Vector3(0, -1, 0);
const TAU = Math.PI * 2;

// Rifle positions in CHEST space.
const POSE = {
  hip: { pos: new THREE.Vector3(0.06, -0.1, -0.2), rot: new THREE.Euler(0, 0, 0) },
  aim: { pos: new THREE.Vector3(0.05, 0.02, -0.22), rot: new THREE.Euler(0, 0, 0) },
  sprint: { pos: new THREE.Vector3(0.02, -0.1, -0.2), rot: new THREE.Euler(-0.55, 0.65, 0.35) },
};
const POUCH = new THREE.Vector3(-0.14, -0.42, -0.04); // left-hip magazine pouch, chest space

// Scratch objects (reused every frame — no garbage).
const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const v3 = new THREE.Vector3();
const pole = new THREE.Vector3();
const elbow = new THREE.Vector3();
const hand = new THREE.Vector3();
const targetR = new THREE.Vector3();
const targetL = new THREE.Vector3();
const magPoint = new THREE.Vector3();

/**
 * Two-bone IK: given shoulder S, hand target T, bone lengths a and b, and a
 * "pole" direction that says which way the elbow should point, find the elbow.
 * Law of cosines gives the angle at the shoulder.
 */
function solveArm(arm, target, poleDir) {
  const a = RIG.upperArm;
  const b = RIG.foreArm;
  const S = arm.shoulder;
  v1.subVectors(target, S);
  const d = clamp(v1.length(), Math.abs(a - b) + 0.01, a + b - 0.005);
  v1.normalize(); // shoulder → target direction
  hand.copy(S).addScaledVector(v1, d);

  const cosA = clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1);
  const sinA = Math.sqrt(1 - cosA * cosA);
  // Component of the pole perpendicular to the arm line.
  pole.copy(poleDir).addScaledVector(v1, -poleDir.dot(v1)).normalize();
  elbow.copy(S).addScaledVector(v1, a * cosA).addScaledVector(pole, a * sinA);

  arm.upper.position.copy(S);
  arm.upper.quaternion.setFromUnitVectors(DOWN, v2.subVectors(elbow, S).normalize());
  arm.fore.position.copy(elbow);
  arm.fore.quaternion.setFromUnitVectors(DOWN, v3.subVectors(hand, elbow).normalize());
}

const POLE_R = new THREE.Vector3(0.9, -1, 0.35);
const POLE_L = new THREE.Vector3(-0.9, -1, 0.1);

export class OperativeAnimator {
  constructor(rig) {
    this.rig = rig;
    this.time = 0;
    this.phase = 0;
    this.stepIndex = 0;
    this.stepped = false;
    // Smoothed blend weights
    this.amp = 0;
    this.air = 0;
    this.aim = 0;
    this.sprint = 0;
    this.legYaw = 0;
    this.squash = 0;
    this.recoil = 0;
    this.hit = 0;
    this.hitSide = 1;
    this.death = 0;
    this.lean = 0;
    this.weaponPos = POSE.hip.pos.clone();
    this.weaponRot = new THREE.Vector3();
  }

  /** Fire kick (called by the controller on each shot). */
  kick(amount = 1) {
    this.recoil = Math.min(this.recoil + amount, 1.6);
  }

  land(impactSpeed) {
    this.squash = Math.max(this.squash, clamp((impactSpeed - 2) / 14, 0, 1) * 0.16);
  }

  flinch() {
    this.hit = 1;
    this.hitSide = Math.random() < 0.5 ? -1 : 1;
  }

  /** Returns true once per footfall (for footstep sounds). */
  consumeStep() {
    const s = this.stepped;
    this.stepped = false;
    return s;
  }

  /**
   * s: { dt, speed, forward, right (local velocity m/s), grounded, vy,
   *      aiming, sprinting, reload (−1 or 0…1), pitch, dead }
   */
  update(s) {
    const r = this.rig;
    const dt = s.dt;
    this.time += dt;

    // ── Blend weights ──
    const moving = s.grounded ? clamp(s.speed / 5.2, 0, 1.4) : 0;
    this.amp = damp(this.amp, moving, 10, dt);
    this.air = damp(this.air, s.grounded ? 0 : 1, s.grounded ? 18 : 8, dt);
    this.aim = damp(this.aim, s.aiming && !s.dead ? 1 : 0, 14, dt);
    this.sprint = damp(this.sprint, s.sprinting ? 1 : 0, 8, dt);
    this.squash = damp(this.squash, 0, 7, dt);
    this.recoil = damp(this.recoil, 0, 16, dt);
    this.hit = damp(this.hit, 0, 7, dt);
    this.death = s.dead ? Math.min(this.death + dt * 1.4, 1) : damp(this.death, 0, 6, dt);

    // ── Legs ──
    // Direction of travel relative to the body. Moving backwards keeps the hips
    // facing forward and runs the cycle in reverse (backpedal).
    const backwards = s.forward < -0.3;
    let targetYaw = 0;
    if (s.speed > 0.5) {
      targetYaw = backwards ? Math.atan2(s.right, -s.forward) : -Math.atan2(s.right, s.forward);
      targetYaw = clamp(targetYaw, -1.0, 1.0);
    }
    this.legYaw = damp(this.legYaw, targetYaw, 10, dt);
    r.legs.rotation.y = this.legYaw;

    const stride = lerp(1.5, 2.6, clamp((s.speed - 2.6) / 6, 0, 1)); // metres per full cycle
    if (s.grounded) this.phase += ((backwards ? -1 : 1) * s.speed * dt * TAU) / stride;
    else this.phase = damp(this.phase, Math.round(this.phase / Math.PI) * Math.PI, 4, dt);
    const step = Math.floor(this.phase / Math.PI + 0.5);
    if (step !== this.stepIndex) {
      if (s.grounded && s.speed > 1) this.stepped = true;
      this.stepIndex = step;
    }

    const swing = 0.5 * this.amp + 0.12 * this.sprint;
    const legPose = (offset) => {
      const p = this.phase + offset;
      const thigh = Math.sin(p) * swing;
      const knee = -(0.08 + Math.max(0, Math.cos(p)) * (0.5 * this.amp + 0.5 * this.sprint));
      return [thigh, knee];
    };
    let [tL, kL] = legPose(Math.PI);
    let [tR, kR] = legPose(0);

    // Airborne: tuck while rising, reach for the ground while falling.
    const rising = clamp(s.vy / 6, 0, 1);
    tL = lerp(tL, 0.7 * rising + 0.25, this.air);
    kL = lerp(kL, -1.1 * rising - 0.35, this.air);
    tR = lerp(tR, 0.15 + 0.2 * rising, this.air);
    kR = lerp(kR, -0.5 * rising - 0.2, this.air);

    // Landing squash bends both knees.
    tL += this.squash * 2.2;
    tR += this.squash * 2.2;
    kL -= this.squash * 4.2;
    kR -= this.squash * 4.2;

    // Death: knees buckle.
    tL = lerp(tL, 0.6, this.death);
    tR = lerp(tR, 0.3, this.death);
    kL = lerp(kL, -1.2, this.death);
    kR = lerp(kR, -0.9, this.death);

    r.thighL.rotation.x = tL;
    r.kneeL.rotation.x = kL;
    r.thighR.rotation.x = tR;
    r.kneeR.rotation.x = kR;

    // Hip height: drop as legs spread / knees bend, so feet stay on the floor.
    const legDrop = RIG.thigh * (1 - Math.cos(Math.abs(Math.sin(this.phase)) * swing)) * (1 - this.air);
    const breathe = Math.sin(this.time * 1.8) * 0.006 * (1 - this.amp);
    r.hips.position.y = RIG.hipHeight - legDrop - this.squash * 0.9 + breathe + this.air * 0.05;
    // A slight bounce at each footfall when running.
    r.hips.position.y -= Math.abs(Math.cos(this.phase)) * 0.025 * this.amp;

    // ── Torso ──
    const pitch = s.dead ? 0 : s.pitch;
    this.lean = damp(this.lean, clamp(-s.right / 8, -0.12, 0.12), 6, dt);
    r.body.rotation.z = this.lean * (1 - this.death);
    r.spine.rotation.x = pitch * 0.45 - 0.22 * this.sprint - 0.06 * this.amp + this.recoil * 0.04 + this.hit * 0.25;
    r.spine.rotation.z = this.hit * 0.15 * this.hitSide;
    r.spine.rotation.y = -this.legYaw * 0.35 + Math.sin(this.phase) * 0.08 * this.amp;
    r.chest.rotation.x = pitch * 0.35 + Math.sin(this.time * 1.8) * 0.01;
    r.chest.position.y = 0.34 + Math.sin(this.time * 1.8) * 0.004;
    r.head.rotation.x = pitch * 0.25 - this.sprint * 0.1;
    r.head.rotation.y = -r.spine.rotation.y * 0.5;

    // Death: fall forward from the feet.
    const fall = smoothstep(this.death, 0.15, 1);
    r.body.rotation.x = -fall * 1.42;
    r.body.position.y = fall * 0.18;
    r.body.position.z = -fall * 0.15;

    // ── Rifle ──
    const base = this.sprint > 0.5 && this.aim < 0.5 ? POSE.sprint : this.aim > 0.5 ? POSE.aim : POSE.hip;
    this.weaponPos.x = damp(this.weaponPos.x, base.pos.x, 12, dt);
    this.weaponPos.y = damp(this.weaponPos.y, base.pos.y, 12, dt);
    this.weaponPos.z = damp(this.weaponPos.z, base.pos.z, 12, dt);
    this.weaponRot.x = damp(this.weaponRot.x, base.rot.x, 10, dt);
    this.weaponRot.y = damp(this.weaponRot.y, base.rot.y, 10, dt);
    this.weaponRot.z = damp(this.weaponRot.z, base.rot.z, 10, dt);

    // Reload choreography (p = 0…1)
    const p = s.reload;
    const reloading = p >= 0;
    const tilt = reloading ? smoothstep(p, 0, 0.12) * (1 - smoothstep(p, 0.85, 1)) : 0;
    let magDrop = 0;
    let magVisible = true;
    let leftToMag = 0;
    let leftToPouch = 0;
    if (reloading) {
      if (p < 0.4) {
        magDrop = smoothstep(p, 0.15, 0.38) * 0.22;
        leftToMag = smoothstep(p, 0.08, 0.18);
      } else if (p < 0.6) {
        magVisible = false;
        leftToPouch = 1;
      } else if (p < 0.85) {
        magDrop = (1 - smoothstep(p, 0.66, 0.82)) * 0.22;
        leftToMag = 1;
        leftToPouch = 1 - smoothstep(p, 0.6, 0.66);
      } else {
        leftToMag = 1 - smoothstep(p, 0.85, 0.95);
      }
    }

    const w = r.weapon;
    const sway = (1 - this.aim * 0.7) * this.amp;
    w.position.set(
      this.weaponPos.x + Math.sin(this.phase) * 0.012 * sway,
      this.weaponPos.y + Math.abs(Math.cos(this.phase)) * 0.012 * sway - tilt * 0.04,
      this.weaponPos.z + this.recoil * 0.05
    );
    w.rotation.set(
      this.weaponRot.x + pitch * 0.2 + this.recoil * 0.06 + tilt * 0.25,
      this.weaponRot.y,
      this.weaponRot.z + tilt * 0.7
    );
    r.mag.visible = magVisible;
    r.mag.position.copy(r.magHome);
    r.mag.position.y -= magDrop;
    w.updateMatrix();

    // ── Arms (IK onto the grips) ──
    solveArm(r.armR, targetR.copy(r.gripR).applyMatrix4(w.matrix), POLE_R);

    const leftTarget = targetL.copy(r.gripL).applyMatrix4(w.matrix);
    if (leftToMag > 0) {
      magPoint.copy(r.mag.position);
      magPoint.y -= 0.06;
      leftTarget.lerp(magPoint.applyMatrix4(w.matrix), leftToMag);
    }
    if (leftToPouch > 0) leftTarget.lerp(POUCH, leftToPouch);
    solveArm(r.armL, leftTarget, POLE_L);
  }
}
