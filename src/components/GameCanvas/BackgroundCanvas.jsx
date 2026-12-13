import { Suspense, useMemo, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { PerformanceMonitor } from '@react-three/drei';
import { EffectComposer, Bloom, Vignette } from '@react-three/postprocessing';
import * as THREE from 'three';
import { useSettingsStore } from '../../store/useSettingsStore';
import { resolveGraphics } from '../../config/graphics';
import { CityScene } from './CityScene';
import { CameraRig } from './CameraRig';

// The always-on 3D layer behind the menus.
//
// <Canvas> (React Three Fiber) creates the WebGL renderer, a scene and a camera,
// and starts the render loop. Everything inside it is a Three.js object written
// as JSX: <mesh> becomes `new THREE.Mesh()`, <boxGeometry args={[1,1,1]}/>
// becomes `new THREE.BoxGeometry(1,1,1)`, and so on.
export function BackgroundCanvas({ mode }) {
  const quality = useSettingsStore((s) => s.quality);
  const performanceMode = useSettingsStore((s) => s.performanceMode);
  const graphics = useMemo(
    () => ({ ...resolveGraphics(quality, performanceMode), key: quality, performanceMode }),
    [quality, performanceMode]
  );

  // Adaptive resolution: PerformanceMonitor watches the frame rate and nudges
  // `factor` down when frames drop, up when there's headroom.
  const [factor, setFactor] = useState(1);
  const [minDpr, maxDpr] = graphics.dpr;
  const deviceDpr = typeof window !== 'undefined' ? window.devicePixelRatio : 1;
  const dpr = Math.min(deviceDpr, minDpr + (maxDpr - minDpr) * factor);

  return (
    <div className="bg-canvas" aria-hidden="true">
      <Canvas
        // Antialias can only be chosen when the WebGL context is created, so
        // remount the canvas when it changes.
        key={graphics.antialias ? 'aa' : 'no-aa'}
        dpr={dpr}
        gl={{
          antialias: graphics.antialias,
          powerPreference: 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.05,
        }}
        camera={{ fov: 55, near: 0.1, far: 420, position: [0, 60, 60] }}
      >
        <PerformanceMonitor
          onChange={({ factor: f }) => setFactor(Math.round(f * 10) / 10)}
          flipflops={3}
          onFallback={() => setFactor(0)}
        />
        <Suspense fallback={null}>
          <CityScene graphics={graphics} />
        </Suspense>
        <CameraRig mode={mode} />
        {graphics.bloom && (
          <EffectComposer multisampling={0}>
            <Bloom mipmapBlur intensity={1.15} luminanceThreshold={0.62} luminanceSmoothing={0.25} radius={0.75} />
            <Vignette offset={0.22} darkness={0.82} />
          </EffectComposer>
        )}
      </Canvas>
    </div>
  );
}
