import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { pickups, PICKUP_COLORS } from '../../systems/pickups';

// Visuals for health / ammo / energy pickups: a floating, spinning canister with a
// glowing ground ring. The logic (collecting, respawning) is in systems/pickups.js.
// A fixed pool of 24 slots is created once and matched to pickups by index.

const SLOTS = 24;
const COLORS = PICKUP_COLORS;

export function Pickups() {
  const pool = useMemo(() => {
    const geo = {
      cell: new THREE.CylinderGeometry(0.16, 0.16, 0.42, 12),
      cap: new THREE.CylinderGeometry(0.19, 0.19, 0.06, 12),
      crossA: new THREE.BoxGeometry(0.42, 0.13, 0.13),
      crossB: new THREE.BoxGeometry(0.13, 0.42, 0.13),
      ring: new THREE.RingGeometry(0.45, 0.55, 28),
    };
    const mat = {
      metal: new THREE.MeshStandardMaterial({ color: '#3a414d', metalness: 0.7, roughness: 0.35 }),
      ammo: new THREE.MeshStandardMaterial({ color: '#062a33', emissive: COLORS.ammo, emissiveIntensity: 2.2, toneMapped: false }),
      health: new THREE.MeshStandardMaterial({ color: '#06331f', emissive: COLORS.health, emissiveIntensity: 2.2, toneMapped: false }),
      ringAmmo: new THREE.MeshBasicMaterial({ color: COLORS.ammo, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }),
      ringHealth: new THREE.MeshBasicMaterial({ color: COLORS.health, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }),
      energy: new THREE.MeshStandardMaterial({ color: '#1d0a33', emissive: COLORS.energy, emissiveIntensity: 2.2, toneMapped: false }),
      ringEnergy: new THREE.MeshBasicMaterial({ color: COLORS.energy, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }),
    };
    const slots = Array.from({ length: SLOTS }, () => {
      const group = new THREE.Group();
      const ammo = new THREE.Group();
      ammo.add(new THREE.Mesh(geo.cell, mat.ammo));
      const capTop = new THREE.Mesh(geo.cap, mat.metal);
      capTop.position.y = 0.22;
      const capBottom = new THREE.Mesh(geo.cap, mat.metal);
      capBottom.position.y = -0.22;
      ammo.add(capTop, capBottom);
      const health = new THREE.Group();
      health.add(new THREE.Mesh(geo.crossA, mat.health), new THREE.Mesh(geo.crossB, mat.health));
      const ring = new THREE.Mesh(geo.ring, mat.ringAmmo);
      ring.rotation.x = -Math.PI / 2;
      group.add(ammo, health, ring);
      group.visible = false;
      return { group, ammo, health, ring };
    });
    return { slots, geo, mat };
  }, []);

  useEffect(
    () => () => {
      Object.values(pool.geo).forEach((g) => g.dispose());
      Object.values(pool.mat).forEach((m) => m.dispose());
    },
    [pool]
  );

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    pool.slots.forEach((slot, i) => {
      const item = pickups.items[i];
      slot.group.visible = Boolean(item?.active);
      if (!slot.group.visible) return;
      // Ammo and energy share the canister shape; health is a cross.
      const isHealth = item.type === 'health';
      const isEnergy = item.type === 'energy';
      slot.ammo.visible = !isHealth;
      slot.health.visible = isHealth;
      slot.ammo.children[0].material = isEnergy ? pool.mat.energy : pool.mat.ammo;
      slot.ring.material = isHealth ? pool.mat.ringHealth : isEnergy ? pool.mat.ringEnergy : pool.mat.ringAmmo;
      slot.group.position.set(item.pos.x, item.pos.y + Math.sin(t * 2 + i) * 0.1, item.pos.z);
      slot.ammo.rotation.set(0.3, t * 1.5, 0);
      slot.health.rotation.y = t * 1.5;
      slot.ring.position.y = -item.pos.y + 0.04;
      // Drops about to expire blink.
      const left = item.expiresAt - performance.now() / 1000;
      if (left < 5) slot.group.visible = Math.sin(t * 16) > -0.3;
    });
  });

  return (
    <group>
      {pool.slots.map((s, i) => (
        <primitive key={i} object={s.group} />
      ))}
    </group>
  );
}
