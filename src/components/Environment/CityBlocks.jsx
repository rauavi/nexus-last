import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { createRandom } from '../../utils/random';
import { InstancedBoxes } from './InstancedBoxes';
import { BuildingSet } from './BuildingSet';

// The menu backdrop skyline: rows of buildings either side of a central avenue.
// (The playable city has its own hand-designed layout in data/level.js.)

export const AVENUE_HALF_WIDTH = 9.5;

function generateCity(density) {
  const rand = createRandom(2189);
  const buildings = [];
  const crowns = []; // neon trim around rooftops
  const beacons = []; // red aircraft lights

  const add = (b) => {
    buildings.push({ ...b, tint: rand.range(0.8, 1.05) });
    if (b.h > 42 && rand.chance(0.55)) {
      const neon = rand.pick([
        new THREE.Color(0.3, 2.2, 2.8),
        new THREE.Color(1.6, 0.7, 3),
        new THREE.Color(0.5, 1.2, 3),
      ]);
      crowns.push({ x: b.x, y: b.h - 0.6, z: b.z, w: b.w + 0.25, h: 0.25, d: b.d + 0.25, color: neon });
      crowns.push({ x: b.x, y: b.h * 0.62, z: b.z, w: b.w + 0.2, h: 0.12, d: b.d + 0.2, color: neon });
    }
    if (b.h > 55) beacons.push({ x: b.x, y: b.h + 2.6, z: b.z, w: 0.5, h: 0.5, d: 0.5 });
  };

  const rows = [
    { offset: 0, minH: 12, maxH: 48, tallChance: 0.18, keep: 1 },
    { offset: 17, minH: 20, maxH: 70, tallChance: 0.3, keep: density },
    { offset: 36, minH: 28, maxH: 95, tallChance: 0.35, keep: density },
    { offset: 58, minH: 35, maxH: 120, tallChance: 0.4, keep: density * 0.9 },
  ];

  for (const side of [-1, 1]) {
    for (const row of rows) {
      let z = 40;
      while (z > -150) {
        const w = rand.range(8, 14);
        const d = rand.range(8, 15);
        const tall = rand.chance(row.tallChance);
        const h = tall ? rand.range(row.maxH * 0.75, row.maxH * 1.15) : rand.range(row.minH, row.maxH * 0.7);
        if (rand.chance(row.keep)) {
          const x = side * (AVENUE_HALF_WIDTH + row.offset + w / 2 + rand.range(0, 1.5));
          add({ x, y: h / 2, z: z - d / 2, w, h, d });
          if (h > 50 && rand.chance(0.5)) {
            buildings.push({ x: x + rand.range(-2, 2), y: h + 3, z: z - d / 2, w: 0.35, h: 6, d: 0.35, tint: 0.4 });
          }
        }
        z -= d + rand.range(1.5, 4);
      }
    }
  }

  for (let i = 0; i < 26; i++) {
    const x = rand.range(-110, 110);
    if (Math.abs(x) < 14) continue;
    if (!rand.chance(density)) continue;
    const w = rand.range(10, 18);
    const h = rand.range(50, 140);
    add({ x, y: h / 2, z: rand.range(-175, -140), w, h, d: rand.range(10, 18) });
  }

  return { buildings, crowns, beacons };
}

/** Neon rooftop trims + blinking aircraft beacons, shared with the game world. */
export function RoofLights({ crowns, beacons }) {
  const beaconMat = useRef();
  useFrame(({ clock }) => {
    if (!beaconMat.current) return;
    const on = Math.sin(clock.elapsedTime * 2.2) > 0.4;
    beaconMat.current.color.setRGB(on ? 4 : 0.25, on ? 0.35 : 0.02, on ? 0.3 : 0.02);
  });
  return (
    <>
      <InstancedBoxes items={crowns}>
        <meshBasicMaterial toneMapped={false} />
      </InstancedBoxes>
      <InstancedBoxes items={beacons}>
        <meshBasicMaterial ref={beaconMat} toneMapped={false} />
      </InstancedBoxes>
    </>
  );
}

export function CityBlocks({ density = 1 }) {
  const { buildings, crowns, beacons } = useMemo(() => generateCity(density), [density]);
  return (
    <group>
      <BuildingSet buildings={buildings} />
      <RoofLights crowns={crowns} beacons={beacons} />
    </group>
  );
}
