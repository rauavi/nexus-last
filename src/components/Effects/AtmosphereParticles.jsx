import { useEffect, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { createRandom } from '../../utils/random';
import { createDotTexture } from '../../utils/textures';

// Floating dust/ash particles animated entirely on the GPU.
// The CPU uploads the starting positions once; the vertex shader moves each
// particle upward every frame using the time uniform, then wraps it back to the
// ground. That's why thousands of particles cost almost nothing.

const vertexShader = /* glsl */ `
  uniform float uTime;
  uniform float uSize;
  uniform float uHeight;
  uniform float uPixelRatio;
  attribute float aSpeed;
  attribute float aPhase;
  attribute vec3 aColor;
  varying float vAlpha;
  varying vec3 vColor;
  void main() {
    vec3 p = position;
    p.y = mod(p.y + uTime * aSpeed, uHeight);
    p.x += sin(uTime * 0.3 + aPhase) * 0.7;
    p.z += cos(uTime * 0.23 + aPhase) * 0.7;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = uSize * uPixelRatio * (0.6 + 0.4 * sin(aPhase * 3.0)) * (40.0 / -mv.z);
    float fadeY = smoothstep(0.0, 2.0, p.y) * smoothstep(uHeight, uHeight - 6.0, p.y);
    float fadeZ = smoothstep(140.0, 30.0, -mv.z);
    vAlpha = fadeY * fadeZ;
    vColor = aColor;
  }
`;

const fragmentShader = /* glsl */ `
  uniform sampler2D uMap;
  varying float vAlpha;
  varying vec3 vColor;
  void main() {
    float a = texture2D(uMap, gl_PointCoord).a;
    gl_FragColor = vec4(vColor, a * vAlpha * 0.85);
  }
`;

// Defaults live outside the component so they keep the same identity between
// renders (otherwise useMemo below would rebuild the geometry every render).
const DEFAULT_AREA = [80, 32, 150];
const DEFAULT_CENTER = [0, 0, -35];
const DEFAULT_PALETTE = [
  [0.55, 0.85, 1.0],
  [0.55, 0.85, 1.0],
  [0.55, 0.85, 1.0],
  [0.75, 0.55, 1.0],
  [1.0, 0.6, 0.3],
];
const DEFAULT_SPEED = [0.15, 0.7];

export function AtmosphereParticles({
  count = 600,
  area = DEFAULT_AREA,
  center = DEFAULT_CENTER,
  palette = DEFAULT_PALETTE,
  speed = DEFAULT_SPEED,
  size = 5,
  seed = 99,
}) {
  const pixelRatio = useThree((s) => s.viewport.dpr);

  const geometry = useMemo(() => {
    const rand = createRandom(seed);
    const positions = new Float32Array(count * 3);
    const speeds = new Float32Array(count);
    const phases = new Float32Array(count);
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = center[0] + rand.range(-area[0] / 2, area[0] / 2);
      positions[i * 3 + 1] = rand.range(0, area[1]);
      positions[i * 3 + 2] = center[2] + rand.range(-area[2] / 2, area[2] / 2);
      speeds[i] = rand.range(speed[0], speed[1]);
      phases[i] = rand.range(0, Math.PI * 2);
      const c = rand.pick(palette);
      colors.set(c, i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    g.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
    g.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    g.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    // Particles move in the shader, so give them a generous fixed bounding sphere.
    g.boundingSphere = new THREE.Sphere(
      new THREE.Vector3(center[0], area[1] / 2, center[2]),
      Math.hypot(area[0], area[1], area[2]) / 2 + 2
    );
    return g;
  }, [count, area, center, palette, speed, seed]);

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uSize: { value: size },
      uHeight: { value: area[1] },
      uPixelRatio: { value: 1 },
      uMap: { value: createDotTexture() },
    }),
    [area, size]
  );

  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => uniforms.uMap.value.dispose(), [uniforms]);

  useFrame(({ clock }) => {
    uniforms.uTime.value = clock.elapsedTime;
    uniforms.uPixelRatio.value = pixelRatio;
  });

  return (
    <points geometry={geometry}>
      <shaderMaterial
        vertexShader={vertexShader}
        fragmentShader={fragmentShader}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </points>
  );
}
