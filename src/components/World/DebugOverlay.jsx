import { useMemo } from 'react';
import * as THREE from 'three';
import { LEVEL, PATROLS, POINTS } from '../../data/level';
import { collisionWorld } from '../../systems/world';
import { InstancedBoxes } from '../Environment/InstancedBoxes';

// Developer view (F3): every collider as a wireframe box, enemy patrol routes
// as coloured lines, and mission points as markers. Proves that what you see
// and what you collide with come from the same data.

const PATROL_COLORS = { scoutDrone: '#3df2ff', guardian: '#ffb03d', heavySentinel: '#ff3d5a' };

function PatrolLine({ patrol }) {
  const geometry = useMemo(() => {
    const y = patrol.altitude ?? 0.3;
    const pts = [...patrol.points, patrol.points[0]].map(([x, z]) => new THREE.Vector3(x, y, z));
    return new THREE.BufferGeometry().setFromPoints(pts);
  }, [patrol]);
  return (
    <line geometry={geometry}>
      <lineBasicMaterial color={PATROL_COLORS[patrol.enemy]} toneMapped={false} />
    </line>
  );
}

function Marker({ x, z, color, height = 4 }) {
  return (
    <mesh position={[x, height / 2, z]}>
      <cylinderGeometry args={[0.12, 0.12, height, 6]} />
      <meshBasicMaterial color={color} toneMapped={false} />
    </mesh>
  );
}

export function DebugOverlay() {
  const boxes = useMemo(
    () =>
      collisionWorld.boxes
        .filter((b) => b.tag !== 'boundary')
        .map((b) => ({
          x: (b.minX + b.maxX) / 2,
          y: (b.minY + b.maxY) / 2,
          z: (b.minZ + b.maxZ) / 2,
          w: b.maxX - b.minX + 0.02,
          h: b.maxY - b.minY + 0.02,
          d: b.maxZ - b.minZ + 0.02,
          color: new THREE.Color(b.tag === 'door' ? '#ff3d5a' : '#4dffb8'),
        })),
    []
  );

  return (
    <group>
      <InstancedBoxes items={boxes} frustumCulled={false}>
        <meshBasicMaterial wireframe transparent opacity={0.35} toneMapped={false} />
      </InstancedBoxes>
      {PATROLS.map((p) => (
        <PatrolLine key={p.id} patrol={p} />
      ))}
      {POINTS.energyCores.map((c) => (
        <Marker key={c.id} {...c} color="#3df2ff" height={6} />
      ))}
      {POINTS.pickups.map((p, i) => (
        <Marker key={i} {...p} color={p.type === 'health' ? '#4dffb8' : '#ffb03d'} height={2} />
      ))}
      <Marker {...POINTS.accessKey} color="#9b5cff" height={6} />
      <Marker x={LEVEL.spawn.x} z={LEVEL.spawn.z} color="#ffffff" height={6} />
    </group>
  );
}
