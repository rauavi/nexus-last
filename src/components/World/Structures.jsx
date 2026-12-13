import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { LEVEL } from '../../data/level';
import { createPanelTextures } from '../../utils/textures';
import { applyWorldUv } from '../../utils/worldUv';
import { InstancedBoxes } from '../Environment/InstancedBoxes';
import { HoverCar } from '../Environment/StreetProps';

// Walls, containers, crates, barriers and other solid props from the level
// data. Each list is ONE instanced draw call.

// Wall styles: texture tile height matches the wall height so the hazard band
// lands on the floor and the light strip sits under the cap.
const WALL_STYLES = {
  compound: { height: 7, base: '#343c4f', glow: 'rgba(176,123,255,0.95)', hazard: true },
  corridor: { height: 7, base: '#2c3445', glow: 'rgba(255,138,61,0.95)', hazard: true },
  facility: { height: 10, base: '#2a3346', glow: 'rgba(61,242,255,0.95)', hazard: false },
  chamber: { height: 9, base: '#232b3d', glow: 'rgba(61,242,255,1)', hazard: false },
};

function useWallMaterials() {
  const materials = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(WALL_STYLES).map(([key, s], i) => {
          const { map, emissiveMap } = createPanelTextures(10 + i, s);
          const mat = new THREE.MeshStandardMaterial({
            map,
            emissiveMap,
            emissive: new THREE.Color('#ffffff'),
            emissiveIntensity: 2.2,
            roughness: 0.55,
            metalness: 0.6,
          });
          return [key, applyWorldUv(mat, { scale: [1 / 8, 1 / s.height], darkRoofs: true })];
        })
      ),
    []
  );
  useEffect(
    () => () =>
      Object.values(materials).forEach((m) => {
        m.map.dispose();
        m.emissiveMap.dispose();
        m.dispose();
      }),
    [materials]
  );
  return materials;
}

const CONCRETE = { color: '#3b4254', roughness: 0.9, metalness: 0.1 };

export function Structures({ shadows }) {
  const wallMats = useWallMaterials();
  const { walls, props, girders, rubble, vehicles } = LEVEL;

  // Containers in a few muted industrial colours.
  const containers = useMemo(() => {
    const palette = ['#5a2f2a', '#28465a', '#4a4f2c', '#3a3f4f'].map((c) => new THREE.Color(c));
    return props.containers.map((c, i) => ({ ...c, color: palette[i % palette.length] }));
  }, [props.containers]);

  const lampHeads = useMemo(() => props.lampHeads.filter((h) => !h.broken), [props.lampHeads]);
  const deadHeads = useMemo(() => props.lampHeads.filter((h) => h.broken), [props.lampHeads]);
  const lampColor = useMemo(() => new THREE.Color(1.6, 2.4, 3), []);

  const shadow = { castShadow: shadows, receiveShadow: shadows };

  return (
    <group>
      {Object.keys(WALL_STYLES).map((style) => (
        <InstancedBoxes key={style} items={walls[style]} material={wallMats[style]} {...shadow} />
      ))}
      <InstancedBoxes items={walls.concrete} {...shadow}>
        <meshStandardMaterial {...CONCRETE} />
      </InstancedBoxes>

      <InstancedBoxes items={containers} {...shadow}>
        <meshStandardMaterial roughness={0.6} metalness={0.5} />
      </InstancedBoxes>
      <InstancedBoxes items={props.crates} {...shadow}>
        <meshStandardMaterial color="#2a3142" roughness={0.6} metalness={0.45} />
      </InstancedBoxes>
      <InstancedBoxes items={props.barriers} {...shadow}>
        <meshStandardMaterial {...CONCRETE} color="#4a5163" />
      </InstancedBoxes>
      <InstancedBoxes items={props.planters} {...shadow}>
        <meshStandardMaterial color="#2b3242" roughness={0.8} />
      </InstancedBoxes>
      <InstancedBoxes items={props.benches} {...shadow}>
        <meshStandardMaterial color="#1f2636" metalness={0.6} roughness={0.4} />
      </InstancedBoxes>
      <InstancedBoxes items={props.pillars} {...shadow}>
        <meshStandardMaterial color="#222a3b" metalness={0.75} roughness={0.35} />
      </InstancedBoxes>
      <InstancedBoxes items={props.platforms} receiveShadow={shadows}>
        <meshStandardMaterial color="#1b2232" metalness={0.7} roughness={0.4} />
      </InstancedBoxes>
      <InstancedBoxes items={props.pipes}>
        <meshStandardMaterial color="#3d4558" metalness={0.85} roughness={0.3} />
      </InstancedBoxes>

      <InstancedBoxes items={props.lampPoles}>
        <meshStandardMaterial color="#1d2434" metalness={0.8} roughness={0.4} />
      </InstancedBoxes>
      <InstancedBoxes items={lampHeads}>
        <meshBasicMaterial color={lampColor} toneMapped={false} />
      </InstancedBoxes>
      <InstancedBoxes items={deadHeads}>
        <meshStandardMaterial color="#20283a" />
      </InstancedBoxes>

      <InstancedBoxes items={girders}>
        <meshStandardMaterial color="#1a1f2b" metalness={0.8} roughness={0.5} />
      </InstancedBoxes>
      <InstancedBoxes items={rubble} receiveShadow={shadows}>
        <meshStandardMaterial color="#2c3240" roughness={0.95} />
      </InstancedBoxes>

      {vehicles.map((v, i) =>
        v.kind === 'bus' ? (
          <Bus key={i} {...v} />
        ) : (
          <HoverCar key={i} pos={[v.x, 0.45 + Math.abs(v.tilt) * 1.2, v.z]} ry={v.ry} rz={v.tilt} />
        )
      )}
    </group>
  );
}

function Bus({ x, z, ry }) {
  return (
    <group position={[x, 0, z]} rotation-y={ry}>
      <mesh position-y={1.7} castShadow>
        <boxGeometry args={[3, 2.8, 11]} />
        <meshStandardMaterial color="#26324a" metalness={0.6} roughness={0.45} />
      </mesh>
      <mesh position={[0, 2.2, 0]}>
        <boxGeometry args={[3.05, 0.8, 9.6]} />
        <meshStandardMaterial color="#0a0f1a" metalness={0.9} roughness={0.1} />
      </mesh>
      <mesh position={[0, 0.25, 0]}>
        <boxGeometry args={[2.6, 0.1, 10]} />
        <meshBasicMaterial color={[2.4, 1, 0.3]} toneMapped={false} />
      </mesh>
    </group>
  );
}
