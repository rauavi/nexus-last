import { Suspense, useEffect, useMemo, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { PerformanceMonitor } from '@react-three/drei';
import { EffectComposer, Bloom, Vignette } from '@react-three/postprocessing';
import * as THREE from 'three';
import { useSettingsStore } from '../../store/useSettingsStore';
import { useGameStore } from '../../store/useGameStore';
import { resolveGraphics } from '../../config/graphics';
import { input } from '../../systems/InputSystem';
import { playerState } from '../../systems/playerState';
import { collisionWorld } from '../../systems/world';
import { effects } from '../../systems/effectsBus';
import { WorldScene } from '../World/WorldScene';
import { PlayerController } from '../Player/PlayerController';
import { WeaponEffects } from '../Effects/WeaponEffects';
import { PracticeTargets } from '../World/PracticeTargets';
import { Pickups } from '../World/Pickups';
import { EnemyManager } from '../Enemies/EnemyManager';
import { EnemyProjectiles } from '../Enemies/EnemyProjectiles';
import { MapView } from './MapView';
import { MissionDirector } from './MissionDirector';

// The gameplay canvas. Only mounted on the 'game' screen; the menu canvas is
// unmounted at the same time so the GPU never renders two scenes.

const PERF_DEBUG = typeof location !== 'undefined' && new URLSearchParams(location.search).has('perf');
if (PERF_DEBUG) {
  // Lets ?perf builds switch screens from the console for performance tests.
  window.nexusGame = useGameStore;
}

/** Connects the InputSystem to the WebGL canvas element. */
function InputBinder() {
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    input.attach(gl.domElement);
    // A re-created canvas (graphics preset change) mounts BEFORE the old one
    // finishes unmounting, so only detach if input still belongs to this canvas.
    return () => {
      if (input.element === gl.domElement) input.detach();
    };
  }, [gl]);
  return null;
}

/** Applies the preset's view distance live (the tactical map sets its own). */
function ViewDistance({ far }) {
  const camera = useThree((s) => s.camera);
  const viewMode = useGameStore((s) => s.viewMode);
  useEffect(() => {
    if (viewMode === 'map') return;
    camera.far = far;
    camera.updateProjectionMatrix();
  }, [camera, far, viewMode]);
  return null;
}

/** Copies renderer statistics into playerState for the debug HUD. */
function RendererStats() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  useEffect(() => {
    gl.info.autoReset = false; // count every pass (bloom renders several)
    playerState.stats.colliders = collisionWorld.boxes.length;
    // Memory checks from the console: always in dev, and in a production build
    // when the URL contains ?perf (e.g. https://…/?perf).
    const expose = import.meta.env.DEV || PERF_DEBUG;
    if (expose) {
      window.nexusGL = gl;
      window.nexusScene = scene;
    }
    return () => {
      gl.info.autoReset = true;
      if (expose && window.nexusGL === gl) {
        delete window.nexusGL;
        delete window.nexusScene;
      }
    };
  }, [gl, scene]);
  useFrame(() => {
    playerState.stats.calls = gl.info.render.calls;
    playerState.stats.triangles = gl.info.render.triangles;
    gl.info.reset();
  });
  return null;
}

export function GameCanvas() {
  const quality = useSettingsStore((s) => s.quality);
  const performanceMode = useSettingsStore((s) => s.performanceMode);
  const viewMode = useGameStore((s) => s.viewMode);
  const debug = useGameStore((s) => s.debug);
  const paused = useGameStore((s) => s.paused);
  // While paused the picture doesn't change, so stop the render loop entirely
  // ("demand" = draw only when something asks, e.g. a window resize). The last
  // frame stays on screen behind the menu. Saves the GPU and the battery.
  const frameloop = paused && viewMode === 'walk' ? 'demand' : 'always';
  // Adaptive quality, step 2: if lowering the resolution wasn't enough (the
  // PerformanceMonitor gives up = "fallback"), switch to Performance mode for
  // this session — no bloom, fewer lights and particles. Not saved, so a
  // passing hiccup doesn't downgrade the game forever.
  const [autoPerf, setAutoPerf] = useState(false);
  // Anti-aliasing and shadows can only be set when the WebGL context is
  // created, so they're read once, when the mission starts. Changing them in
  // the pause menu applies from the next mission; everything else (resolution,
  // bloom, lights, particles, fog) changes immediately without a restart.
  const [contextGraphics] = useState(() => resolveGraphics(quality, performanceMode));
  const graphics = useMemo(
    () => ({
      ...resolveGraphics(quality, performanceMode || autoPerf),
      antialias: contextGraphics.antialias,
      shadows: contextGraphics.shadows,
    }),
    [quality, performanceMode, autoPerf, contextGraphics]
  );

  const [factor, setFactor] = useState(1);
  const [minDpr, maxDpr] = graphics.dpr;
  const dpr = Math.min(window.devicePixelRatio || 1, minDpr + (maxDpr - minDpr) * factor);

  return (
    <div className="bg-canvas game-canvas">
      <Canvas
        dpr={dpr}
        frameloop={frameloop}
        shadows={graphics.shadows ? 'soft' : false}
        gl={{
          antialias: graphics.antialias,
          powerPreference: 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.1,
        }}
        camera={{ fov: 70, near: 0.1, far: graphics.viewDistance ?? 600, position: [0, 1.65, 100] }}
      >
        <PerformanceMonitor
          onChange={({ factor: f }) => setFactor(Math.round(f * 10) / 10)}
          flipflops={3}
onFallback={() => {
            setFactor(0);
            if (!performanceMode && !autoPerf) {
              setAutoPerf(true);
              effects.emit('toast', { text: 'Low frame rate — Performance mode enabled for this session', tone: 'info' });
            }
          }}
        />
        <InputBinder />
        <ViewDistance far={graphics.viewDistance ?? 600} />
        <RendererStats />
        <Suspense fallback={null}>
          <WorldScene graphics={graphics} debug={debug} />
        </Suspense>
        <PlayerController />
        <MissionDirector />
        <PracticeTargets />
        <EnemyManager />
        <EnemyProjectiles />
        <Pickups />
        <WeaponEffects />
        {viewMode === 'map' && <MapView />}
        {graphics.bloom && (
          <EffectComposer multisampling={0}>
            <Bloom mipmapBlur intensity={1.05} luminanceThreshold={0.62} luminanceSmoothing={0.25} radius={0.7} />
            <Vignette offset={0.25} darkness={0.75} />
          </EffectComposer>
        )}
      </Canvas>
    </div>
  );
}
