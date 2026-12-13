import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

// Holographic displays. These use a small custom shader to add scanlines,
// flicker and soft edges — a technique worth explaining in interviews:
// a *fragment shader* runs once per pixel on the GPU and decides its colour.

const holoVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const holoFragment = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec3 uColor;
  uniform float uTime;
  varying vec2 vUv;
  void main() {
    vec4 tex = texture2D(uMap, vUv);
    float scan = 0.6 + 0.4 * sin(vUv.y * 260.0 - uTime * 5.0);
    float band = smoothstep(0.0, 0.08, abs(fract(vUv.y - uTime * 0.12) - 0.5));
    float flicker = 0.88 + 0.12 * sin(uTime * 41.0) * sin(uTime * 7.0);
    float edge = smoothstep(0.0, 0.03, vUv.x) * smoothstep(1.0, 0.97, vUv.x)
               * smoothstep(0.0, 0.05, vUv.y) * smoothstep(1.0, 0.95, vUv.y);
    float alpha = (tex.a * 0.95 + 0.06) * scan * flicker * edge * (0.75 + 0.25 * band);
    gl_FragColor = vec4(uColor * (tex.rgb * 1.6 + 0.12), alpha);
  }
`;

function createAdTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 288;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 512, 288);
  ctx.strokeStyle = 'rgba(255,255,255,0.8)';
  ctx.lineWidth = 2;
  ctx.strokeRect(12, 12, 488, 264);
  // Logo mark
  ctx.beginPath();
  ctx.arc(110, 144, 58, 0, Math.PI * 2);
  ctx.lineWidth = 6;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(110, 144, 30, 0.4, Math.PI * 1.7);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 54px "Chakra Petch", "Segoe UI", sans-serif';
  ctx.fillText('KAIROS', 196, 130);
  ctx.font = '500 22px "Chakra Petch", "Segoe UI", sans-serif';
  ctx.fillText('WE BUILD TOMORROW', 198, 168);
  ctx.font = '500 16px "Chakra Petch", "Segoe UI", sans-serif';
  ctx.globalAlpha = 0.7;
  ctx.fillText('MERIDIAN-4 · EST. 2161', 198, 206);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function HoloBillboard({ position, rotationY = 0, width = 11, color = '#3df2ff' }) {
  const texture = useMemo(() => createAdTexture(), []);
  const uniforms = useMemo(
    () => ({
      uMap: { value: texture },
      uColor: { value: new THREE.Color(color) },
      uTime: { value: 0 },
    }),
    [texture, color]
  );
  useEffect(() => () => texture.dispose(), [texture]);
  useFrame(({ clock }) => {
    uniforms.uTime.value = clock.elapsedTime;
  });

  return (
    <mesh position={position} rotation-y={rotationY}>
      <planeGeometry args={[width, width * (288 / 512)]} />
      <shaderMaterial
        vertexShader={holoVertex}
        fragmentShader={holoFragment}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
        side={THREE.DoubleSide}
        toneMapped={false}
      />
    </mesh>
  );
}

/** Rotating wireframe beacon hovering over the avenue. */
export function HoloBeacon({ position }) {
  const outer = useRef();
  const inner = useRef();
  const ring = useRef();
  useFrame(({ clock }, delta) => {
    const t = clock.elapsedTime;
    outer.current.rotation.y += delta * 0.25;
    outer.current.rotation.x += delta * 0.1;
    inner.current.rotation.y -= delta * 0.6;
    ring.current.rotation.z += delta * 0.4;
    ring.current.position.y = Math.sin(t * 0.8) * 0.6;
  });
  return (
    <group position={position}>
      <mesh ref={outer}>
        <icosahedronGeometry args={[2.6, 1]} />
        <meshBasicMaterial wireframe color={[0.3, 1.8, 2.4]} toneMapped={false} transparent opacity={0.55} />
      </mesh>
      <mesh ref={inner}>
        <octahedronGeometry args={[1.1, 0]} />
        <meshBasicMaterial wireframe color={[1.6, 0.6, 2.8]} toneMapped={false} />
      </mesh>
      <mesh ref={ring} rotation-x={Math.PI / 2.3}>
        <torusGeometry args={[3.6, 0.03, 4, 64]} />
        <meshBasicMaterial color={[0.4, 2.2, 3]} toneMapped={false} />
      </mesh>
    </group>
  );
}
