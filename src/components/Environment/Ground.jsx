import { useEffect, useMemo } from 'react';
import { MeshReflectorMaterial } from '@react-three/drei';
import { createGroundTextures, createRoadTexture } from '../../utils/textures';
import { AVENUE_HALF_WIDTH } from './CityBlocks';

// Ground plane plus the central avenue.
// On High quality the road uses a reflective "wet street" material, which
// renders the scene a second time — beautiful, but too costly for phones.
export function Ground({ reflections = false }) {
  const ground = useMemo(() => createGroundTextures(), []);
  const road = useMemo(() => createRoadTexture(), []);

  useEffect(
    () => () => {
      ground.map.dispose();
      ground.emissiveMap.dispose();
      road.dispose();
    },
    [ground, road]
  );

  const roadWidth = AVENUE_HALF_WIDTH * 2;

  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position-y={-0.02}>
        <planeGeometry args={[600, 600]} />
        <meshStandardMaterial
          map={ground.map}
          emissiveMap={ground.emissiveMap}
          emissive="#3df2ff"
          emissiveIntensity={0.5}
          color="#8a96ad"
          roughness={0.55}
          metalness={0.4}
        />
      </mesh>

      <mesh rotation-x={-Math.PI / 2} position={[0, 0, -55]}>
        <planeGeometry args={[roadWidth, 220]} />
        {reflections ? (
          <MeshReflectorMaterial
            resolution={512}
            mirror={0.55}
            mixBlur={1.2}
            mixStrength={2.2}
            blur={[260, 80]}
            depthScale={0.6}
            minDepthThreshold={0.6}
            maxDepthThreshold={1.2}
            color="#0d1220"
            metalness={0.6}
            roughness={0.85}
            emissiveMap={road}
            emissive="#ffffff"
            emissiveIntensity={0.9}
          />
        ) : (
          <meshStandardMaterial
            color="#0d1220"
            roughness={0.3}
            metalness={0.7}
            emissiveMap={road}
            emissive="#ffffff"
            emissiveIntensity={0.9}
          />
        )}
      </mesh>

      {/* Raised kerbs either side of the road */}
      {[-1, 1].map((side) => (
        <mesh key={side} position={[side * (AVENUE_HALF_WIDTH + 0.4), 0.12, -55]}>
          <boxGeometry args={[0.8, 0.24, 220]} />
          <meshStandardMaterial color="#1a2131" roughness={0.8} metalness={0.2} />
        </mesh>
      ))}
    </group>
  );
}
