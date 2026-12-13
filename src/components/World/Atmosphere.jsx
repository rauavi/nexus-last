import { useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { WORLD_BOUNDS, POINTS } from '../../data/level';
import { AtmosphereParticles } from '../Effects/AtmosphereParticles';

// Atmospheric effects for the playable city: the quarantine barrier at the map
// edge, steam vents in the industrial zone, and drifting ash.

const fenceVertex = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorld;
  void main() {
    vUv = uv;
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;
const fenceFragment = /* glsl */ `
  uniform float uTime;
  uniform vec3 uCameraPos;
  varying vec2 vUv;
  varying vec3 vWorld;
  void main() {
    // Moving hex-ish grid that fades with height and is strongest near the viewer.
    vec2 p = vec2(vWorld.x + vWorld.z, vWorld.y) * 0.9;
    float lines = step(0.92, fract(p.x)) + step(0.92, fract(p.y - uTime * 0.3));
    float fadeUp = 1.0 - smoothstep(0.0, 1.0, vUv.y);
    float near = 1.0 - smoothstep(6.0, 40.0, distance(vWorld.xz, uCameraPos.xz));
    float a = (0.05 + lines * 0.35) * fadeUp * (0.25 + near * 0.75);
    gl_FragColor = vec4(vec3(1.0, 0.45, 0.15) * 1.8, a);
  }
`;

function QuarantineFence({ height = 7 }) {
  const uniforms = useMemo(() => ({ uTime: { value: 0 }, uCameraPos: { value: new THREE.Vector3() } }), []);
  useFrame(({ clock, camera }) => {
    uniforms.uTime.value = clock.elapsedTime;
    uniforms.uCameraPos.value.copy(camera.position);
  });
  const { minX, maxX, minZ, maxZ } = WORLD_BOUNDS;
  const sides = [
    { pos: [(minX + maxX) / 2, height / 2, maxZ], rot: 0, len: maxX - minX },
    { pos: [(minX + maxX) / 2, height / 2, minZ], rot: 0, len: maxX - minX },
    { pos: [minX, height / 2, (minZ + maxZ) / 2], rot: Math.PI / 2, len: maxZ - minZ },
    { pos: [maxX, height / 2, (minZ + maxZ) / 2], rot: Math.PI / 2, len: maxZ - minZ },
  ];
  return sides.map((s, i) => (
    <mesh key={i} position={s.pos} rotation-y={s.rot}>
      <planeGeometry args={[s.len, height]} />
      <shaderMaterial
        vertexShader={fenceVertex}
        fragmentShader={fenceFragment}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        side={THREE.DoubleSide}
        blending={THREE.AdditiveBlending}
      />
    </mesh>
  ));
}

const STEAM_PALETTE = [
  [0.55, 0.6, 0.7],
  [0.45, 0.5, 0.6],
];
const STEAM_SPEED = [1.2, 2.4];
const STEAM_AREA = [1.2, 5, 1.2];
const ASH_AREA = [190, 30, 270];
const ASH_CENTER = [0, 0, -22];

function SteamVent({ x, z }) {
  const center = useMemo(() => [x, 0, z], [x, z]);
  return (
    <group>
      <mesh position={[x, 0.03, z]} rotation-x={-Math.PI / 2}>
        <planeGeometry args={[1.4, 1.4]} />
        <meshStandardMaterial color="#0b0e15" metalness={0.8} roughness={0.5} />
      </mesh>
      <AtmosphereParticles
        count={40}
        area={STEAM_AREA}
        center={center}
        palette={STEAM_PALETTE}
        speed={STEAM_SPEED}
        size={22}
        seed={Math.round(x * 13 + z)}
      />
    </group>
  );
}

export function WorldAtmosphere({ particles }) {
  return (
    <>
      <QuarantineFence />
      {POINTS.steamVents.map((v, i) => (
        <SteamVent key={i} {...v} />
      ))}
      <AtmosphereParticles count={particles} area={ASH_AREA} center={ASH_CENTER} />
    </>
  );
}
