import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { combat } from '../../systems/CombatSystem';
import { effects } from '../../systems/effectsBus';
import { usePlayerStore } from '../../store/usePlayerStore';

// Training drones hovering just north of the drop zone — something safe to
// shoot while learning the controls (the real enemies live in Enemies/).
//
// Each drone registers itself with the CombatSystem as a sphere. When hit it
// flashes; after 3 hits it bursts into sparks, adds score, and re-appears
// 4 seconds later.

const SPOTS = [
  [-1.5, 1.8, 84],
  [2.2, 2.4, 79],
  [-2.6, 1.4, 72],
  [1.2, 3.0, 66],
  [5.6, 2.0, 89],
];
const MAX_HP = 60;
const RESPAWN = 4;

export function PracticeTargets() {
  const drones = useMemo(() => {
    const coreGeo = new THREE.IcosahedronGeometry(0.28, 0);
    const ringGeo = new THREE.TorusGeometry(0.42, 0.035, 6, 24);
    const finGeo = new THREE.BoxGeometry(0.06, 0.05, 0.3);
    const padGeo = new THREE.RingGeometry(0.5, 0.62, 32);
    const shared = [coreGeo, ringGeo, finGeo, padGeo];

    const list = SPOTS.map(([x, y, z], i) => {
      const coreMat = new THREE.MeshStandardMaterial({
        color: '#2a1606',
        emissive: '#ff8a2a',
        emissiveIntensity: 1.6,
        metalness: 0.4,
        roughness: 0.35,
        toneMapped: false,
      });
      const ringMat = new THREE.MeshStandardMaterial({ color: '#3a414d', metalness: 0.7, roughness: 0.35 });
      const padMat = new THREE.MeshBasicMaterial({
        color: '#ff8a2a',
        transparent: true,
        opacity: 0.35,
        side: THREE.DoubleSide,
        depthWrite: false,
        toneMapped: false,
      });

      const group = new THREE.Group();
      const core = new THREE.Mesh(coreGeo, coreMat);
      core.castShadow = true;
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.castShadow = true;
      group.add(core, ring);
      for (let f = 0; f < 3; f++) {
        const fin = new THREE.Mesh(finGeo, ringMat);
        const a = (f / 3) * Math.PI * 2;
        fin.position.set(Math.cos(a) * 0.42, 0, Math.sin(a) * 0.42);
        fin.rotation.y = -a;
        ring.add(fin);
      }
      // Holo marker on the ground under each drone.
      const pad = new THREE.Mesh(padGeo, padMat);
      pad.rotation.x = -Math.PI / 2;
      pad.position.set(x, 0.03, z);

      const drone = {
        base: new THREE.Vector3(x, y, z),
        group,
        core,
        ring,
        pad,
        coreMat,
        padMat,
        hp: MAX_HP,
        dead: false,
        respawnAt: 0,
        flash: 0,
        appear: 1,
        seed: i * 1.7,
        // CombatSystem interface
        center: new THREE.Vector3(x, y, z),
        radius: 0.45,
        alive: () => !drone.dead,
        onHit: (damage) => {
          drone.hp -= damage;
          drone.flash = 1;
          if (drone.hp > 0) return { destroyed: false };
          drone.dead = true;
          drone.respawnAt = performance.now() / 1000 + RESPAWN;
          group.visible = false;
          effects.emit('burst', { point: drone.center.clone() });
          const ps = usePlayerStore.getState();
          ps.set({ score: ps.score + 100, targetsDestroyed: ps.targetsDestroyed + 1 });
          return { destroyed: true };
        },
      };
      group.position.copy(drone.base);
      return drone;
    });

    return {
      list,
      dispose() {
        shared.forEach((g) => g.dispose());
        list.forEach((d) => {
          d.coreMat.dispose();
          d.padMat.dispose();
          d.ring.material.dispose();
        });
      },
    };
  }, []);

  useEffect(() => {
    const offs = drones.list.map((d) => combat.register(d));
    return () => {
      offs.forEach((off) => off());
      drones.dispose();
    };
  }, [drones]);

  useFrame((state, dt) => {
    const t = state.clock.elapsedTime;
    const now = performance.now() / 1000;
    for (const d of drones.list) {
      if (d.dead) {
        d.padMat.opacity = 0.08;
        if (now >= d.respawnAt) {
          d.dead = false;
          d.hp = MAX_HP;
          d.appear = 0;
          d.group.visible = true;
        }
        continue;
      }
      d.appear = Math.min(d.appear + dt * 2.5, 1);
      d.flash = Math.max(d.flash - dt * 6, 0);
      d.center.set(d.base.x + Math.sin(t * 0.7 + d.seed) * 0.35, d.base.y + Math.sin(t * 1.6 + d.seed) * 0.12, d.base.z);
      d.group.position.copy(d.center);
      d.group.scale.setScalar(THREE.MathUtils.smoothstep(d.appear, 0, 1));
      d.ring.rotation.set(Math.PI / 2 + Math.sin(t + d.seed) * 0.2, 0, t * 2.2);
      d.core.rotation.set(t * 0.8, t * 1.1, 0);
      // Damage shows as a hotter colour; hits flash white.
      const damage = 1 - d.hp / MAX_HP;
      d.coreMat.emissive.setRGB(1, 0.54 - damage * 0.35 + d.flash * 0.46, 0.16 + d.flash * 0.84);
      d.coreMat.emissiveIntensity = 1.6 + d.flash * 3 + Math.sin(t * 6 + d.seed) * 0.2;
      d.padMat.opacity = 0.3 + Math.sin(t * 3 + d.seed) * 0.08;
    }
  });

  return (
    <group>
      {drones.list.map((d, i) => (
        <group key={i}>
          <primitive object={d.group} />
          <primitive object={d.pad} />
        </group>
      ))}
    </group>
  );
}
