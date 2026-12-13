import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// The operative — an original armoured "signal runner", built entirely from
// simple shapes in code (no downloaded model, so no licence questions and no
// file to load).
//
// It is a RIG: a tree of groups ("bones") that the animator rotates.
//
//   root (position + facing, set by the controller)
//   └─ body (fall / squash)
//      └─ hips ── pelvis mesh
//         ├─ legs (turns towards the move direction when strafing)
//         │   ├─ thighL ─ kneeL      (thigh swings, knee bends)
//         │   └─ thighR ─ kneeR
//         └─ spine (lean, aim pitch)
//            └─ chest ── head, weapon (─ mag, muzzle), arm groups
//
// The arms are not rotated by hand: every frame a small "two-bone IK" solver
// (see operativeAnimator.js) works out where the elbows must be so that the
// hands stay on the rifle grips — wherever the rifle is.
//
// Conventions (character faces −Z):
//   limb rotation.x > 0  → a hanging limb swings FORWARD
//   torso rotation.x > 0 → the upper body tilts BACK (looks up)

export const RIG = {
  hipHeight: 0.95,
  thigh: 0.45,
  shin: 0.45,
  upperArm: 0.3,
  foreArm: 0.3,
  shoulderX: 0.2,
};

function materials() {
  return {
    // Lighter-than-real colours: the city is very dark, and the hero must read clearly.
    armor: new THREE.MeshStandardMaterial({ color: '#6b7688', metalness: 0.45, roughness: 0.38 }),
    armorDark: new THREE.MeshStandardMaterial({ color: '#363d4a', metalness: 0.45, roughness: 0.45 }),
    suit: new THREE.MeshStandardMaterial({ color: '#22262e', metalness: 0.1, roughness: 0.8 }),
    accent: new THREE.MeshStandardMaterial({ color: '#e07a26', emissive: '#4a1e00', metalness: 0.3, roughness: 0.5 }),
    glow: new THREE.MeshStandardMaterial({ color: '#0b2a33', emissive: '#3fe6ff', emissiveIntensity: 2.4, toneMapped: false }),
    visor: new THREE.MeshStandardMaterial({
      color: '#1a0e05',
      emissive: '#ff9a3c',
      emissiveIntensity: 2.2,
      metalness: 0.8,
      roughness: 0.2,
      toneMapped: false,
    }),
    gun: new THREE.MeshStandardMaterial({ color: '#2b2f36', metalness: 0.7, roughness: 0.35 }),
    gunLight: new THREE.MeshStandardMaterial({ color: '#4a5260', metalness: 0.6, roughness: 0.4 }),
    cell: new THREE.MeshStandardMaterial({ color: '#06222a', emissive: '#2ee6ff', emissiveIntensity: 3, toneMapped: false }),
  };
}

/**
 * For every group in the tree: merges its direct child meshes that use the
 * same material into a single mesh (positions baked in group space).
 * `tracked` is the list of geometries to dispose later; it's updated in place.
 */
function mergeStaticParts(root, tracked) {
  const groups = [];
  root.traverse((o) => {
    if (o.isGroup) groups.push(o);
  });
  for (const g of groups) {
    const byMaterial = new Map();
    for (const child of g.children) {
      if (!child.isMesh || child.children.length) continue;
      if (!byMaterial.has(child.material)) byMaterial.set(child.material, []);
      byMaterial.get(child.material).push(child);
    }
    byMaterial.forEach((meshes, material) => {
      if (meshes.length < 2) return;
      const parts = meshes.map((mesh) => {
        mesh.updateMatrix();
        const geo = mesh.geometry.clone();
        geo.applyMatrix4(mesh.matrix);
        return geo;
      });
      const merged = mergeGeometries(parts, false);
      parts.forEach((p) => p.dispose());
      if (!merged) return; // incompatible attributes: keep the separate meshes
      const mesh = new THREE.Mesh(merged, material);
      mesh.castShadow = true;
      meshes.forEach((m) => g.remove(m));
      g.add(mesh);
      tracked.push(merged);
    });
  }
}

export function buildOperative() {
  const m = materials();
  const geometries = [];
  const track = (g) => (geometries.push(g), g);

  const box = (w, h, d) => track(new THREE.BoxGeometry(w, h, d));
  const capsule = (r, len) => track(new THREE.CapsuleGeometry(r, len, 4, 10));
  const cyl = (rt, rb, h, seg = 12) => track(new THREE.CylinderGeometry(rt, rb, h, seg));

  /** Adds a mesh to a parent at a position, returns it. */
  const part = (parent, geometry, material, [x = 0, y = 0, z = 0] = [], rot) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    if (rot) mesh.rotation.set(...rot);
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const group = (parent, [x = 0, y = 0, z = 0] = []) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    parent.add(g);
    return g;
  };

  const root = new THREE.Group();
  root.name = 'operative';
  const body = group(root);
  const hips = group(body, [0, RIG.hipHeight, 0]);

  // ── Pelvis + belt ──
  part(hips, box(0.34, 0.16, 0.22), m.suit, [0, -0.02, 0]);
  part(hips, box(0.37, 0.06, 0.25), m.armorDark, [0, 0.05, 0]);
  part(hips, box(0.12, 0.1, 0.06), m.accent, [-0.12, 0.0, 0.13]); // pouch
  part(hips, box(0.09, 0.12, 0.08), m.armorDark, [0.2, -0.04, 0.02]); // holster plate

  // ── Legs ──
  const legs = group(hips);
  const leg = (side) => {
    const thigh = group(legs, [side * 0.1, -0.04, 0]);
    part(thigh, capsule(0.075, RIG.thigh - 0.12), m.suit, [0, -RIG.thigh / 2, 0]);
    part(thigh, box(0.15, 0.22, 0.13), m.armor, [side * 0.01, -0.16, -0.02]); // thigh plate
    const knee = group(thigh, [0, -RIG.thigh, 0]);
    part(knee, box(0.12, 0.1, 0.08), m.armorDark, [0, 0, -0.07]); // knee pad
    part(knee, capsule(0.065, RIG.shin - 0.12), m.suit, [0, -RIG.shin / 2, 0]);
    part(knee, box(0.12, 0.26, 0.11), m.armor, [0, -0.22, -0.035]); // shin guard
    part(knee, box(0.13, 0.1, 0.25), m.armorDark, [0, -RIG.shin, -0.04]); // boot
    part(knee, box(0.135, 0.02, 0.25), m.accent, [0, -RIG.shin + 0.05, -0.04]);
    return { thigh, knee };
  };
  const L = leg(-1);
  const R = leg(1);

  // ── Torso ──
  const spine = group(hips, [0, 0.1, 0]);
  part(spine, capsule(0.13, 0.12), m.suit, [0, 0.12, 0]); // abdomen
  const chest = group(spine, [0, 0.34, 0]);
  part(chest, box(0.42, 0.3, 0.26), m.armor, [0, 0, 0]); // chest plate
  part(chest, box(0.3, 0.12, 0.05), m.armorDark, [0, -0.06, -0.14]);
  part(chest, box(0.2, 0.025, 0.02), m.glow, [0, 0.06, -0.135]); // chest light strip
  // Backpack: the signal relay pack, with antenna and status lights.
  part(chest, box(0.32, 0.36, 0.14), m.armorDark, [0, -0.02, 0.19]);
  part(chest, box(0.04, 0.26, 0.02), m.glow, [-0.1, -0.02, 0.265]);
  part(chest, box(0.04, 0.26, 0.02), m.glow, [0.1, -0.02, 0.265]);
  part(chest, cyl(0.008, 0.012, 0.42, 6), m.gunLight, [0.12, 0.3, 0.22]); // antenna
  part(chest, box(0.03, 0.03, 0.03), m.visor, [0.12, 0.52, 0.22]);
  // Shoulder pads
  part(chest, box(0.15, 0.08, 0.2), m.armor, [-0.27, 0.12, 0], [0, 0, 0.35]);
  part(chest, box(0.15, 0.08, 0.2), m.armor, [0.27, 0.12, 0], [0, 0, -0.35]);
  part(chest, box(0.02, 0.04, 0.12), m.accent, [-0.33, 0.1, 0], [0, 0, 0.35]);

  // ── Head ──
  const head = group(chest, [0, 0.2, 0]);
  part(head, cyl(0.06, 0.07, 0.1), m.suit, [0, 0.0, 0]); // neck
  const helmet = part(head, track(new THREE.SphereGeometry(0.135, 18, 14)), m.armor, [0, 0.14, 0.01]);
  helmet.scale.set(1, 1.08, 1.12);
  part(head, box(0.22, 0.07, 0.1), m.visor, [0, 0.14, -0.1]); // visor
  part(head, box(0.05, 0.06, 0.18), m.armorDark, [-0.14, 0.12, 0.0]); // ear comms
  part(head, box(0.05, 0.06, 0.18), m.armorDark, [0.14, 0.12, 0.0]);
  part(head, box(0.03, 0.02, 0.2), m.glow, [0, 0.27, 0.02]); // crest light

  // ── Arms (positioned each frame by the IK solver) ──
  const arm = (side) => {
    const shoulder = new THREE.Vector3(side * RIG.shoulderX, 0.1, 0);
    const upper = group(chest);
    part(upper, capsule(0.06, RIG.upperArm - 0.12), m.suit, [0, -RIG.upperArm / 2, 0]);
    part(upper, box(0.13, 0.16, 0.13), m.armor, [0, -0.1, 0]);
    const fore = group(chest);
    part(fore, capsule(0.055, RIG.foreArm - 0.12), m.suit, [0, -RIG.foreArm / 2, 0]);
    part(fore, box(0.11, 0.17, 0.11), m.armorDark, [0, -0.15, 0]); // gauntlet
    part(fore, box(0.115, 0.02, 0.06), m.glow, [0, -0.08, 0]);
    part(fore, box(0.09, 0.1, 0.1), m.suit, [0, -RIG.foreArm - 0.02, 0]); // hand
    return { shoulder, upper, fore };
  };
  const armL = arm(-1);
  const armR = arm(1);

  // ── ARC-9 energy rifle (forward = −Z) ──
  const weapon = group(chest);
  part(weapon, box(0.07, 0.1, 0.42), m.gun, [0, 0, -0.1]); // receiver
  part(weapon, box(0.075, 0.04, 0.3), m.gunLight, [0, 0.06, -0.12]); // top rail
  part(weapon, box(0.05, 0.05, 0.08), m.gun, [0, 0.11, -0.08]); // sight
  part(weapon, box(0.04, 0.03, 0.01), m.visor, [0, 0.115, -0.04]); // sight lens
  part(weapon, cyl(0.028, 0.028, 0.3), m.gunLight, [0, 0.01, -0.44], [Math.PI / 2, 0, 0]); // barrel shroud
  part(weapon, cyl(0.035, 0.035, 0.05), m.gun, [0, 0.01, -0.6], [Math.PI / 2, 0, 0]); // muzzle brake
  part(weapon, box(0.012, 0.05, 0.22), m.cell, [0.04, 0.0, -0.14]); // side energy cell
  part(weapon, box(0.06, 0.08, 0.18), m.gun, [0, -0.03, 0.18]); // stock
  part(weapon, box(0.05, 0.1, 0.05), m.armorDark, [0, -0.08, 0.04], [0.25, 0, 0]); // pistol grip
  part(weapon, box(0.045, 0.08, 0.05), m.armorDark, [0, -0.07, -0.26]); // fore grip
  const mag = group(weapon, [0, -0.1, -0.08]);
  part(mag, box(0.05, 0.14, 0.07), m.gunLight, [0, 0, 0], [0.12, 0, 0]);
  part(mag, box(0.052, 0.03, 0.072), m.cell, [0, -0.05, 0.005], [0.12, 0, 0]);
  const muzzle = group(weapon, [0, 0.01, -0.64]);

  // Fewer draw calls: inside each joint the parts never move relative to each
  // other, so parts that share a material are merged into one mesh. The
  // skeleton (the groups the animator turns) is untouched.
  mergeStaticParts(root, geometries);

  const rig = {
    root,
    body,
    hips,
    legs,
    thighL: L.thigh,
    kneeL: L.knee,
    thighR: R.thigh,
    kneeR: R.knee,
    spine,
    chest,
    head,
    weapon,
    mag,
    magHome: mag.position.clone(),
    muzzle,
    armL,
    armR,
    // Where the hands hold the rifle, in WEAPON space.
    gripR: new THREE.Vector3(0, -0.08, 0.05),
    gripL: new THREE.Vector3(0, -0.09, -0.26),
    materials: m,
    dispose() {
      geometries.forEach((g) => g.dispose());
      Object.values(m).forEach((mat) => mat.dispose());
    },
  };
  return rig;
}
