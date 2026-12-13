import { useMemo } from 'react';
import * as THREE from 'three';
import { createRandom } from '../../utils/random';
import { InstancedBoxes } from './InstancedBoxes';
import { AVENUE_HALF_WIDTH } from './CityBlocks';

// Street furniture: lamps, wrecked hover-cars, barriers, crates and debris.
// Everything repeated is instanced; each prop type is a single draw call.

function generateProps() {
  const rand = createRandom(404);
  const poles = [];
  const lampHeads = [];
  const deadHeads = [];
  for (let z = 32; z > -96; z -= 15) {
    for (const side of [-1, 1]) {
      const x = side * (AVENUE_HALF_WIDTH - 0.8);
      poles.push({ x, y: 3.6, z, w: 0.18, h: 7.2, d: 0.18 });
      poles.push({ x: x - side * 1.1, y: 7.15, z, w: 2.2, h: 0.14, d: 0.22 });
      const head = { x: x - side * 2, y: 7.0, z, w: 0.9, h: 0.12, d: 0.4 };
      (rand.chance(0.25) ? deadHeads : lampHeads).push(head);
    }
  }

  // Concrete barriers forming a broken checkpoint across the avenue.
  const barriers = [];
  const stripes = [];
  for (let i = 0; i < 7; i++) {
    if (i === 3) continue; // gap the player can pass through
    const x = -7.5 + i * 2.5 + rand.range(-0.3, 0.3);
    const ry = rand.range(-0.25, 0.25);
    const z = -8 + rand.range(-0.6, 0.6);
    barriers.push({ x, y: 0.5, z, w: 2.2, h: 1, d: 0.6, ry });
    stripes.push({ x, y: 0.78, z: z + 0.31, w: 2.0, h: 0.1, d: 0.02, ry });
  }

  // Cargo crates and debris near the kerbs.
  const crates = [];
  const debris = [];
  for (let i = 0; i < 26; i++) {
    const side = rand.chance(0.5) ? -1 : 1;
    const s = rand.range(0.8, 1.6);
    crates.push({
      x: side * rand.range(AVENUE_HALF_WIDTH - 3.5, AVENUE_HALF_WIDTH - 1.2),
      y: s / 2,
      z: rand.range(-90, 30),
      w: s,
      h: s,
      d: s * rand.range(0.8, 1.3),
      ry: rand.range(0, Math.PI),
    });
  }
  for (let i = 0; i < 70; i++) {
    const s = rand.range(0.15, 0.7);
    debris.push({
      x: rand.range(-AVENUE_HALF_WIDTH + 0.5, AVENUE_HALF_WIDTH - 0.5),
      y: s / 3,
      z: rand.range(-95, 30),
      w: s,
      h: s * 0.5,
      d: s * rand.range(0.6, 2),
      ry: rand.range(0, Math.PI),
      rx: rand.range(-0.3, 0.3),
    });
  }

  return { poles, lampHeads, deadHeads, barriers, stripes, crates, debris };
}

// Abandoned hover-cars: positions/angles are hand-placed for composition.
const CARS = [
  { pos: [-4.2, 0.45, 12], ry: 0.35, rz: 0 },
  { pos: [3.6, 0.6, -2], ry: -2.6, rz: 0.12 },
  { pos: [-2.5, 0.45, -26], ry: 1.2, rz: 0 },
  { pos: [5.2, 1.1, -44], ry: 0.4, rz: -0.35 },
  { pos: [-5.8, 0.45, -63], ry: -0.2, rz: 0 },
];

export function HoverCar({ pos, ry, rz }) {
  return (
    <group position={pos} rotation={[0, ry, rz]}>
      <mesh>
        <boxGeometry args={[1.9, 0.55, 4.4]} />
        <meshStandardMaterial color="#1b2232" metalness={0.85} roughness={0.32} />
      </mesh>
      <mesh position={[0, 0.5, -0.3]}>
        <boxGeometry args={[1.6, 0.5, 2.2]} />
        <meshStandardMaterial color="#0b1019" metalness={0.9} roughness={0.15} />
      </mesh>
      {/* Thrusters under the chassis, glowing faintly */}
      <mesh position={[0, -0.3, 0]}>
        <boxGeometry args={[1.5, 0.06, 3.6]} />
        <meshBasicMaterial color={[0.2, 0.9, 1.4]} toneMapped={false} />
      </mesh>
      {/* Tail lights */}
      <mesh position={[0, 0.08, 2.21]}>
        <boxGeometry args={[1.6, 0.08, 0.02]} />
        <meshBasicMaterial color={[3, 0.35, 0.2]} toneMapped={false} />
      </mesh>
    </group>
  );
}

export function StreetProps() {
  const p = useMemo(() => generateProps(), []);
  const lampColor = useMemo(() => new THREE.Color(1.6, 2.4, 3), []);

  return (
    <group>
      <InstancedBoxes items={p.poles}>
        <meshStandardMaterial color="#1d2434" metalness={0.8} roughness={0.4} />
      </InstancedBoxes>
      <InstancedBoxes items={p.lampHeads}>
        <meshBasicMaterial color={lampColor} toneMapped={false} />
      </InstancedBoxes>
      <InstancedBoxes items={p.deadHeads}>
        <meshStandardMaterial color="#20283a" />
      </InstancedBoxes>
      <InstancedBoxes items={p.barriers}>
        <meshStandardMaterial color="#3a4152" roughness={0.9} />
      </InstancedBoxes>
      <InstancedBoxes items={p.stripes}>
        <meshBasicMaterial color={[3, 1.2, 0.3]} toneMapped={false} />
      </InstancedBoxes>
      <InstancedBoxes items={p.crates}>
        <meshStandardMaterial color="#242c3d" metalness={0.5} roughness={0.6} />
      </InstancedBoxes>
      <InstancedBoxes items={p.debris}>
        <meshStandardMaterial color="#2a303d" roughness={0.95} />
      </InstancedBoxes>
      {CARS.map((c, i) => (
        <HoverCar key={i} {...c} />
      ))}
    </group>
  );
}
