import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Procedural enemy models — original designs built from primitives in code.
//
// PERFORMANCE: every separate mesh costs a "draw call". A robot made of 30
// boxes would cost 30 draw calls per robot. Instead, all the boxes in one
// rigid part (e.g. a leg) that share a material are BAKED into one geometry
// with mergeGeometries(), so a whole limb is a single draw call. The baked
// geometries are built once per enemy type and shared by every copy.
//
// Each builder returns a "view": { root, sync(enemy, dt, time), dispose() }.
// sync() reads the AI state (position, yaw, speed, windup, health…) and poses
// the model — the AI never touches meshes.

const EYE = {
  calm: new THREE.Color('#3df2ff'),
  searching: new THREE.Color('#ffb02e'),
  hostile: new THREE.Color('#ff2a3d'),
};
const WHITE = new THREE.Color('#ffffff');
const { damp, clamp, lerp } = THREE.MathUtils;

// ─── Shared materials (one set for all enemies) ─────────────────────────────
let shared = null;
function sharedMaterials() {
  if (shared) return shared;
  shared = {
    glow: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
    barBg: new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.55, depthWrite: false }),
    barFill: new THREE.MeshBasicMaterial({ color: '#ff3d5a', toneMapped: false, depthWrite: false }),
    barGeo: new THREE.PlaneGeometry(1, 1),
  };
  return shared;
}

/**
 * Bakes a list of primitive pieces into as few geometries as possible.
 * Painted surfaces (armor, dark, joint, hazard) all become ONE "lit" mesh:
 * each piece's colour is written into the vertices (vertex colours), so a
 * single material can show many colours. Glowing vents become one "glow"
 * mesh. The eye and core stay separate because their colour changes live.
 */
const SURFACE = { armor: 'lit', dark: 'lit', joint: 'lit', hazard: 'lit', vent: 'glow' };
function bakeWith(pieces, palette) {
  const byMat = new Map();
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const c = new THREE.Color();
  for (const { geo, mat, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1] } of pieces) {
    const g = geo.clone();
    m.compose(new THREE.Vector3(...p), q.setFromEuler(e.set(...r)), new THREE.Vector3(...s));
    g.applyMatrix4(m);
    const target = SURFACE[mat] ?? mat;
    if (target === 'lit' || target === 'glow') {
      c.set(palette[mat]).multiplyScalar(target === 'glow' ? 2.2 : 1); // >1 = brighter bloom
      const colors = new Float32Array(g.attributes.position.count * 3);
      for (let i = 0; i < colors.length; i += 3) colors.set([c.r, c.g, c.b], i);
      g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    }
    if (!byMat.has(target)) byMat.set(target, []);
    byMat.get(target).push(g);
  }
  const out = {};
  for (const [mat, geos] of byMat) {
    out[mat] = mergeGeometries(geos, false);
    geos.forEach((g) => g.dispose());
  }
  return out;
}

// Primitive helpers (unit-ish shapes, transformed in bake())
const BOX = new THREE.BoxGeometry(1, 1, 1);
const SPHERE = new THREE.SphereGeometry(1, 16, 12);
const CYL = new THREE.CylinderGeometry(1, 1, 1, 14);
const box = (mat, p, s, r) => ({ geo: BOX, mat, p, s, r });
const ball = (mat, p, radius, s = [1, 1, 1], r) => ({ geo: SPHERE, mat, p, s: s.map((v) => v * radius), r });
const cyl = (mat, p, radius, h, r) => ({ geo: CYL, mat, p, s: [radius, h, radius], r });

/** Adds meshes for a baked part to `parent`, using the given materials. */
function attach(parent, baked, materials) {
  for (const [key, geometry] of Object.entries(baked)) {
    const mesh = new THREE.Mesh(geometry, materials[key]);
    mesh.castShadow = key === 'lit'; // small glowing bits don't need shadows
    parent.add(mesh);
  }
}

/** A small health bar that always faces the camera. */
function healthBar(width, y) {
  const s = sharedMaterials();
  const group = new THREE.Group();
  group.position.y = y;
  const bg = new THREE.Mesh(s.barGeo, s.barBg);
  bg.scale.set(width + 0.06, 0.13, 1);
  const fill = new THREE.Mesh(s.barGeo, s.barFill);
  fill.scale.set(width, 0.08, 1);
  fill.position.z = 0.001;
  group.add(bg, fill);
  group.renderOrder = 10;
  group.visible = false;
  return {
    group,
    width,
    alpha: 0,
    update(enemy, camera, dt) {
      const show = enemy.state !== 'dead' && (enemy.health < enemy.cfg.health || enemy.aware) && enemy.distToPlayer < 45;
      this.alpha = damp(this.alpha, show ? 1 : 0, 8, dt);
      group.visible = this.alpha > 0.02;
      if (!group.visible) return;
      group.quaternion.copy(camera.quaternion);
      // The parent root is rotated by yaw; undo that so the bar stays flat to the camera.
      group.quaternion.premultiply(_inv.copy(group.parent.getWorldQuaternion(_q)).invert());
      const pct = Math.max(enemy.health / enemy.cfg.health, 0);
      fill.scale.x = width * pct;
      fill.position.x = (-width * (1 - pct)) / 2;
      group.scale.setScalar(0.6 + 0.4 * this.alpha);
    },
  };
}
const _q = new THREE.Quaternion();
const _inv = new THREE.Quaternion();

/** Per-instance materials: the painted body (flashes white when hit) and the eye (state colour). */
function instanceMaterials() {
  return {
    lit: new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.55, roughness: 0.42, emissive: '#000000' }),
    eye: new THREE.MeshStandardMaterial({ color: '#05080c', emissive: EYE.calm, emissiveIntensity: 3, toneMapped: false }),
  };
}

const PALETTE = {
  scoutDrone: { armor: '#5b6577', dark: '#1c2028', joint: '#2c313b', hazard: '#c9a227', vent: '#ff4a2a' },
  guardian: { armor: '#6a5f52', dark: '#1e2128', joint: '#2c313b', hazard: '#c9a227', vent: '#ff4a2a' },
  heavySentinel: { armor: '#535b67', dark: '#1a1d24', joint: '#2c313b', hazard: '#c9a227', vent: '#ff4a2a' },
};

/** Hide enemies that are far away: they'd be lost in fog anyway, and it saves draw calls. */
const CULL = { scoutDrone: 80, guardian: 80, heavySentinel: 120 };
const visibleAt = (enemy) => !enemy.removed && enemy.distToPlayer < CULL[enemy.kind];

function updateCommonMaterials(mats, enemy, dt) {
  // Eye colour = AI state, so the player can read intent at a glance.
  const target = enemy.state === 'dead' ? null : enemy.aware ? (enemy.canSee ? EYE.hostile : EYE.searching) : EYE.calm;
  if (target) mats.eye.emissive.lerp(target, 1 - Math.exp(-8 * dt));
  const dying = enemy.state === 'dead' ? Math.max(0, 1 - enemy.deathTime * 1.5) : 1;
  mats.eye.emissiveIntensity = (2.6 + enemy.windup * 6) * dying + (enemy.windup > 0 ? Math.sin(enemy.stateTime * 40) * enemy.windup : 0);
  // Hit flash
  mats.lit.emissive.copy(WHITE).multiplyScalar(enemy.hitFlash * 0.6);
}

// ═══════════════════════════════════════════════════════════════════════════
// SCOUT DRONE — a floating sensor orb with twin rotor pods and a single eye.
// ═══════════════════════════════════════════════════════════════════════════
let droneParts = null;
function droneGeometry() {
  if (droneParts) return droneParts;
  const bake = (pieces) => bakeWith(pieces, PALETTE.scoutDrone);
  droneParts = {
    body: bake([
      ball('armor', [0, 0, 0], 0.4, [1, 0.78, 1.1]),
      box('dark', [0, -0.22, 0.02], [0.5, 0.12, 0.62]),
      box('dark', [0, 0.28, 0.1], [0.08, 0.14, 0.3]), // dorsal fin
      cyl('joint', [0, 0.42, 0.18], 0.012, 0.3), // antenna
      cyl('dark', [0, -0.3, -0.18], 0.06, 0.18, [Math.PI / 2, 0, 0]), // blaster
      cyl('joint', [0.52, 0, 0], 0.11, 0.22), // rotor pods
      cyl('joint', [-0.52, 0, 0], 0.11, 0.22),
      box('dark', [0.33, 0, 0], [0.24, 0.08, 0.1]), // pod arms
      box('dark', [-0.33, 0, 0], [0.24, 0.08, 0.1]),
      { geo: new THREE.TorusGeometry(0.22, 0.04, 8, 20), mat: 'dark', p: [0, 0, -0.4] }, // eye socket
      box('hazard', [0, -0.16, -0.36], [0.3, 0.04, 0.04]),
    ]),
    eye: bake([ball('eye', [0, 0, -0.42], 0.13, [1, 1, 0.6])]),
    rotor: bake([
      box('joint', [0, 0, 0], [0.5, 0.015, 0.05]),
      box('joint', [0, 0, 0], [0.05, 0.015, 0.5]),
      { geo: new THREE.TorusGeometry(0.26, 0.015, 6, 24), mat: 'vent', r: [Math.PI / 2, 0, 0] },
    ]),
  };
  return droneParts;
}

export function buildScoutDrone() {
  const s = sharedMaterials();
  const g = droneGeometry();
  const own = instanceMaterials();
  const mats = { ...s, ...own };

  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  attach(body, g.body, mats);
  attach(body, g.eye, mats);
  const rotors = [0.52, -0.52].map((x) => {
    const r = new THREE.Group();
    r.position.set(x, 0.13, 0);
    attach(r, g.rotor, mats);
    body.add(r);
    return r;
  });
  const bar = healthBar(0.9, 0.85);
  root.add(bar.group);

  return {
    root,
    sync(enemy, dt, t, camera) {
      root.visible = visibleAt(enemy);
      if (!root.visible) return;
      root.position.copy(enemy.pos);
      root.rotation.y = enemy.yaw;
      // Lean into the direction of travel, like a real quadcopter.
      const sin = Math.sin(enemy.yaw);
      const cos = Math.cos(enemy.yaw);
      const fwd = -sin * enemy.vel.x - cos * enemy.vel.z;
      const right = cos * enemy.vel.x - sin * enemy.vel.z;
      body.rotation.x = damp(body.rotation.x, clamp(-fwd * 0.06, -0.4, 0.4) + enemy.windup * 0.15, 6, dt);
      body.rotation.z = damp(body.rotation.z, clamp(-right * 0.08, -0.5, 0.5), 6, dt);
      const spin = enemy.state === 'dead' ? (enemy.crashed ? 0 : 20) : 38;
      rotors[0].rotation.y += dt * spin;
      rotors[1].rotation.y -= dt * spin;
      if (enemy.crashed) body.rotation.set(0.5, 0, 0.9);
      updateCommonMaterials(mats, enemy, dt);
      bar.update(enemy, camera, dt);
    },
    dispose() {
      own.lit.dispose();
      own.eye.dispose();
    },
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// GUARDIAN UNIT — a heavy bipedal security robot with arc-blade arms.
// ═══════════════════════════════════════════════════════════════════════════
let guardianParts = null;
function guardianGeometry() {
  if (guardianParts) return guardianParts;
  const bake = (pieces) => bakeWith(pieces, PALETTE.guardian);
  guardianParts = {
    pelvis: bake([
      box('dark', [0, 0, 0], [0.6, 0.22, 0.38]),
      box('armor', [0, 0.02, -0.2], [0.42, 0.18, 0.06]),
      cyl('joint', [0, 0, 0], 0.09, 0.7, [0, 0, Math.PI / 2]),
    ]),
    torso: bake([
      box('armor', [0, 0.45, 0], [0.86, 0.6, 0.55]), // chest
      box('armor', [0, 0.12, 0.02], [0.6, 0.26, 0.42]), // abdomen
      box('dark', [0, 0.45, 0.32], [0.6, 0.5, 0.14]), // power pack
      box('vent', [0, 0.5, 0.4], [0.4, 0.06, 0.02]),
      box('vent', [0, 0.38, 0.4], [0.4, 0.06, 0.02]),
      box('hazard', [0.3, 0.62, -0.28], [0.16, 0.05, 0.02]),
      box('hazard', [-0.3, 0.62, -0.28], [0.16, 0.05, 0.02]),
      box('armor', [0.52, 0.72, 0], [0.32, 0.18, 0.5], [0, 0, -0.25]), // shoulder plates
      box('armor', [-0.52, 0.72, 0], [0.32, 0.18, 0.5], [0, 0, 0.25]),
      box('dark', [0, 0.82, 0.02], [0.22, 0.12, 0.22]), // neck
      box('armor', [0, 0.98, -0.02], [0.36, 0.26, 0.38]), // head
      box('dark', [0, 0.98, -0.21], [0.3, 0.1, 0.02]), // visor slot
    ]),
    eye: bake([box('eye', [0, 0.98, -0.225], [0.26, 0.04, 0.02])]),
    core: bake([ball('eye', [0, 0.45, -0.28], 0.09, [1, 1, 0.5])]),
    arm: bake([
      ball('joint', [0, 0, 0], 0.13),
      box('dark', [0, -0.28, 0], [0.18, 0.5, 0.2]), // upper arm
      box('armor', [0, -0.62, -0.06], [0.24, 0.42, 0.26]), // forearm
      box('dark', [0, -0.9, -0.12], [0.06, 0.32, 0.22]), // arc blade
      box('vent', [0, -0.95, -0.24], [0.03, 0.26, 0.03]),
    ]),
    thigh: bake([ball('joint', [0, 0, 0], 0.12), box('dark', [0, -0.26, 0], [0.2, 0.5, 0.24]), box('armor', [0, -0.22, -0.13], [0.22, 0.34, 0.05])]),
    shin: bake([
      box('armor', [0, -0.28, 0], [0.22, 0.56, 0.26]),
      box('dark', [0, -0.58, -0.08], [0.28, 0.1, 0.46]), // foot
      box('hazard', [0, -0.12, -0.14], [0.2, 0.05, 0.02]),
    ]),
  };
  return guardianParts;
}

export function buildGuardian() {
  const s = sharedMaterials();
  const g = guardianGeometry();
  const own = instanceMaterials();
  const mats = { ...s, ...own };

  const root = new THREE.Group();
  const body = new THREE.Group(); // falls over on death
  root.add(body);
  const hips = new THREE.Group();
  hips.position.y = 1.2;
  body.add(hips);
  attach(hips, g.pelvis, mats);
  const torso = new THREE.Group();
  torso.position.y = 0.12;
  hips.add(torso);
  attach(torso, g.torso, mats);
  attach(torso, g.eye, mats);
  attach(torso, g.core, mats);
  const arms = [1, -1].map((side) => {
    const a = new THREE.Group();
    a.position.set(side * 0.58, 0.62, 0);
    attach(a, g.arm, mats);
    torso.add(a);
    return a;
  });
  const legs = [1, -1].map((side) => {
    const thigh = new THREE.Group();
    thigh.position.set(side * 0.22, -0.08, 0);
    attach(thigh, g.thigh, mats);
    const knee = new THREE.Group();
    knee.position.y = -0.5;
    attach(knee, g.shin, mats);
    thigh.add(knee);
    hips.add(thigh);
    return { thigh, knee };
  });
  const bar = healthBar(1.1, 2.75);
  root.add(bar.group);
  let phase = 0;
  let strikeT = 0;

  return {
    root,
    sync(enemy, dt, t, camera) {
      root.visible = visibleAt(enemy);
      if (!root.visible) return;
      root.position.copy(enemy.pos);
      root.rotation.y = enemy.yaw;
      const speed = Math.hypot(enemy.vel.x, enemy.vel.z);
      const dead = enemy.state === 'dead';
      phase += (dead ? 0 : speed) * dt * 2.6;
      const amp = clamp(speed / 5, 0, 1) * 0.55;

      legs.forEach((leg, i) => {
        const p = phase + i * Math.PI;
        leg.thigh.rotation.x = Math.sin(p) * amp;
        leg.knee.rotation.x = -Math.max(0, Math.cos(p)) * amp * 1.4 - 0.12;
      });
      hips.position.y = 1.2 - Math.abs(Math.cos(phase)) * 0.06 * amp;

      // Arms: swing while walking; raise during wind-up; slam down on strike.
      if (enemy.attackKind === 'strike') strikeT = 0;
      else strikeT += dt;
      const raise = enemy.windup * 2.4;
      const slam = strikeT < 0.25 ? (1 - strikeT / 0.25) * 0.8 : 0;
      arms.forEach((arm, i) => {
        const swing = Math.sin(phase + i * Math.PI) * amp * 0.8;
        arm.rotation.x = damp(arm.rotation.x, raise > 0.05 ? raise : swing + slam, raise > 0.05 ? 14 : 10, dt);
        arm.rotation.z = (i === 0 ? -1 : 1) * (0.12 + enemy.windup * 0.3);
      });
      torso.rotation.x = damp(torso.rotation.x, (enemy.state === 'hurt' ? 0.35 : 0) + enemy.windup * 0.2 - slam * 0.3, 10, dt);
      torso.rotation.z = Math.sin(phase) * 0.04 * amp;

      // Defeat: topple forward, then sink into the ground.
      if (dead) {
        const fall = clamp(enemy.deathTime / 0.9, 0, 1);
        body.rotation.x = -fall * fall * 1.45;
        body.position.y = enemy.deathTime > 4 ? -(enemy.deathTime - 4) * 0.6 : 0;
      } else {
        body.rotation.x = 0;
        body.position.y = 0;
      }
      updateCommonMaterials(mats, enemy, dt);
      bar.update(enemy, camera, dt);
    },
    dispose() {
      own.lit.dispose();
      own.eye.dispose();
    },
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// HEAVY SENTINEL — a four-legged siege walker with twin mortars and an
// exposed reactor core (the weak point).
// ═══════════════════════════════════════════════════════════════════════════
let sentinelParts = null;
function sentinelGeometry() {
  if (sentinelParts) return sentinelParts;
  const bake = (pieces) => bakeWith(pieces, PALETTE.heavySentinel);
  sentinelParts = {
    hull: bake([
      box('armor', [0, 0, 0], [2.4, 1.3, 2.6]),
      box('armor', [0, 0.75, 0.1], [1.9, 0.4, 2.2]),
      box('dark', [0, -0.75, 0], [1.8, 0.3, 2.0]),
      box('dark', [0, 0.1, -1.32], [1.5, 0.9, 0.08]), // front plate (core sits in it)
      box('armor', [0.95, 0.1, -1.3], [0.4, 1.1, 0.12], [0, 0.4, 0]),
      box('armor', [-0.95, 0.1, -1.3], [0.4, 1.1, 0.12], [0, -0.4, 0]),
      box('hazard', [0, 0.98, -0.9], [1.4, 0.06, 0.08]),
      box('vent', [0.6, 0.5, 1.32], [0.5, 0.08, 0.04]),
      box('vent', [-0.6, 0.5, 1.32], [0.5, 0.08, 0.04]),
      box('vent', [0.6, 0.3, 1.32], [0.5, 0.08, 0.04]),
      box('vent', [-0.6, 0.3, 1.32], [0.5, 0.08, 0.04]),
      box('dark', [0, 1.05, -0.4], [0.7, 0.3, 0.8]), // sensor head
      { geo: new THREE.TorusGeometry(0.42, 0.08, 8, 24), mat: 'joint', p: [0, 0.05, -1.36] }, // core ring
    ]),
    eye: bake([box('eye', [0, 1.06, -0.81], [0.55, 0.07, 0.02])]),
    core: bake([ball('core', [0, 0.05, -1.36], 0.32, [1, 1, 0.6])]),
    cannon: bake([
      box('dark', [0, 0, 0], [0.5, 0.55, 1.1]),
      cyl('joint', [0, 0.06, -0.8], 0.12, 0.7, [Math.PI / 2, 0, 0]),
      cyl('dark', [0, 0.06, -1.15], 0.16, 0.12, [Math.PI / 2, 0, 0]),
      box('hazard', [0, 0.3, -0.1], [0.52, 0.05, 0.3]),
    ]),
    upperLeg: bake([ball('joint', [0, 0, 0], 0.28), box('armor', [0, 0.2, 0], [0.36, 0.36, 1.2], [0, 0, 0])]),
    lowerLeg: bake([box('dark', [0, -1.0, 0], [0.3, 1.95, 0.3]), box('armor', [0, -0.5, 0], [0.42, 0.7, 0.42]), cyl('joint', [0, -2.0, 0], 0.38, 0.18)]),
  };
  return sentinelParts;
}

export function buildHeavySentinel() {
  const s = sharedMaterials();
  const g = sentinelGeometry();
  const own = instanceMaterials();
  const core = new THREE.MeshStandardMaterial({ color: '#200505', emissive: '#ff5a1f', emissiveIntensity: 3, toneMapped: false });
  const mats = { ...s, ...own, core };

  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const hull = new THREE.Group();
  hull.position.y = 2.2;
  body.add(hull);
  attach(hull, g.hull, mats);
  attach(hull, g.eye, mats);
  attach(hull, g.core, mats);
  const cannons = [1, -1].map((side) => {
    const c = new THREE.Group();
    c.position.set(side * 1.25, 0.7, -0.2);
    attach(c, g.cannon, mats);
    hull.add(c);
    return c;
  });
  // Legs at the four corners. Each: hip joint → upper strut pointing outwards → lower piston.
  const legs = [
    [1, -1],
    [-1, -1],
    [1, 1],
    [-1, 1],
  ].map(([sx, sz], i) => {
    const hip = new THREE.Group();
    hip.position.set(sx * 1.15, -0.3, sz * 1.1);
    hip.rotation.y = Math.atan2(sx, sz); // point the strut diagonally outwards
    const upper = new THREE.Group();
    attach(upper, g.upperLeg, mats);
    const knee = new THREE.Group();
    knee.position.set(0, 0.2, 0.6);
    upper.add(knee);
    attach(knee, g.lowerLeg, mats);
    hip.add(upper);
    hull.add(hip);
    return { hip, upper, knee, offset: i === 0 || i === 3 ? 0 : Math.PI };
  });
  const bar = healthBar(2.4, 4.6);
  root.add(bar.group);
  let phase = 0;
  let slamT = 10;

  return {
    root,
    sync(enemy, dt, t, camera) {
      root.visible = visibleAt(enemy);
      if (!root.visible) return;
      root.position.copy(enemy.pos);
      root.rotation.y = enemy.yaw;
      const dead = enemy.state === 'dead';
      const speed = Math.hypot(enemy.vel.x, enemy.vel.z);
      phase += (dead ? 0 : speed) * dt * 2.2;
      const amp = clamp(speed / 2, 0, 1);

      // Diagonal leg pairs lift alternately (a heavy "stomp" gait).
      legs.forEach((leg) => {
        const p = phase + leg.offset;
        const lift = Math.max(0, Math.sin(p)) * 0.35 * amp;
        leg.upper.rotation.x = -lift;
        leg.knee.rotation.x = lift * 1.2;
      });

      // Slam: rise during wind-up, crash down when it fires.
      if (enemy.attackKind === 'slam') slamT = 0;
      else slamT += dt;
      const rise = enemy.attackKind === 'slam' ? enemy.windup * 0.6 : slamT < 0.15 ? (1 - slamT / 0.15) * 0.6 - 0.3 : 0;
      const bob = Math.abs(Math.sin(phase)) * 0.08 * amp;
      hull.position.y = damp(hull.position.y, 2.2 + rise - bob, 18, dt);
      hull.rotation.x = Math.sin(phase * 2) * 0.02 * amp - enemy.windup * (enemy.attackKind === 'shoot' ? 0.08 : 0);
      cannons.forEach((c, i) => {
        c.rotation.x = damp(c.rotation.x, enemy.attackKind === 'shoot' ? 0.35 : 0, 6, dt); // raise mortars
        c.position.z = -0.2 + (enemy.recoil?.[i] ?? 0) * 0.25;
      });
      core.emissiveIntensity = 2.6 + Math.sin(t * 4) * 0.6 + enemy.hitFlash * 4 + enemy.windup * 3;

      if (dead) {
        const fall = clamp(enemy.deathTime / 1.6, 0, 1);
        hull.position.y = lerp(2.2, 1.0, fall);
        hull.rotation.z = fall * 0.25;
        core.emissiveIntensity = Math.max(0, 3 - enemy.deathTime * 2);
        body.position.y = enemy.deathTime > 4 ? -(enemy.deathTime - 4) * 0.9 : 0;
      } else {
        hull.rotation.z = 0;
        body.position.y = 0;
      }
      updateCommonMaterials(mats, enemy, dt);
      bar.update(enemy, camera, dt);
    },
    dispose() {
      own.lit.dispose();
      own.eye.dispose();
      core.dispose();
    },
  };
}

export const BUILDERS = {
  scoutDrone: buildScoutDrone,
  guardian: buildGuardian,
  heavySentinel: buildHeavySentinel,
};

/** Frees the shared geometries/materials (when leaving the game screen). */
export function disposeEnemyAssets() {
  for (const parts of [droneParts, guardianParts, sentinelParts]) {
    if (!parts) continue;
    Object.values(parts).forEach((baked) => Object.values(baked).forEach((geo) => geo.dispose()));
  }
  droneParts = guardianParts = sentinelParts = null;
  if (shared) {
    Object.values(shared).forEach((x) => x.dispose?.());
    shared = null;
  }
}
