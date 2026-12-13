import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

// The source of the signal: a tall spire at the end of the avenue that pulses
// rings of light. It's the visual "north star" that pulls the player forward.
const RING_COUNT = 3;
const TOP = 92;

export function SignalTower({ position = [0, 0, -100] }) {
  const rings = useRef([]);
  const orb = useRef();
  const light = useRef();
  const beam = useRef();

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    rings.current.forEach((ring, i) => {
      if (!ring) return;
      const p = (t * 0.28 + i / RING_COUNT) % 1; // 0 → 1 lifecycle
      ring.scale.setScalar(1 + p * 26);
      ring.material.opacity = (1 - p) * (1 - p) * 0.9;
    });
    const pulse = 0.5 + 0.5 * Math.sin(t * 2.4);
    if (orb.current) orb.current.scale.setScalar(1 + pulse * 0.25);
    if (light.current) light.current.intensity = 900 + pulse * 700;
    if (beam.current) beam.current.material.opacity = 0.12 + pulse * 0.1;
  });

  // Glowing bands around the spire, getting narrower towards the top.
  const bands = Array.from({ length: 9 }, (_, i) => {
    const y = 18 + i * 8;
    const radius = THREE.MathUtils.lerp(2.5, 0.75, (y - 10) / (TOP - 10)) + 0.15;
    return { y, radius };
  });

  return (
    <group position={position}>
      {/* Stepped base */}
      <mesh position-y={1}>
        <cylinderGeometry args={[9, 10, 2, 8]} />
        <meshStandardMaterial color="#141a28" metalness={0.7} roughness={0.4} />
      </mesh>
      <mesh position-y={5}>
        <cylinderGeometry args={[4.5, 6, 6, 8]} />
        <meshStandardMaterial color="#1a2234" metalness={0.75} roughness={0.35} />
      </mesh>
      <mesh position-y={2.05}>
        <torusGeometry args={[9.2, 0.08, 6, 48]} />
        <meshBasicMaterial color={[0.3, 2.4, 3]} toneMapped={false} />
      </mesh>

      {/* Spire */}
      <mesh position-y={(TOP + 8) / 2}>
        <cylinderGeometry args={[0.7, 2.6, TOP - 8, 8]} />
        <meshStandardMaterial color="#202a40" metalness={0.85} roughness={0.3} />
      </mesh>
      {bands.map((b) => (
        <mesh key={b.y} position-y={b.y} rotation-x={Math.PI / 2}>
          <torusGeometry args={[b.radius, 0.07, 6, 32]} />
          <meshBasicMaterial color={[0.4, 2.6, 3.2]} toneMapped={false} />
        </mesh>
      ))}

      {/* Signal orb, beam and expanding rings */}
      <mesh ref={orb} position-y={TOP}>
        <icosahedronGeometry args={[1.7, 2]} />
        <meshBasicMaterial color={[1.2, 4, 5]} toneMapped={false} />
      </mesh>
      <mesh ref={beam} position-y={TOP + 150}>
        <cylinderGeometry args={[0.35, 0.9, 300, 12, 1, true]} />
        <meshBasicMaterial
          color={[0.4, 2, 3]}
          transparent
          opacity={0.18}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
          fog={false}
        />
      </mesh>
      {Array.from({ length: RING_COUNT }, (_, i) => (
        <mesh key={i} ref={(el) => (rings.current[i] = el)} position-y={TOP} rotation-x={Math.PI / 2}>
          <torusGeometry args={[1, 0.035, 6, 64]} />
          <meshBasicMaterial
            color={[0.5, 2.5, 3.2]}
            transparent
            depthWrite={false}
            blending={THREE.AdditiveBlending}
            toneMapped={false}
            fog={false}
          />
        </mesh>
      ))}

      <pointLight ref={light} position-y={TOP - 30} color="#3df2ff" distance={160} decay={2} />
    </group>
  );
}
