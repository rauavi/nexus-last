import { useMemo } from 'react';
import { LEVEL, CHAMBER, POINTS } from '../../data/level';
import { BuildingSet } from '../Environment/BuildingSet';
import { SignalTower } from '../Environment/SignalTower';
import { WallSign, BladeSign } from '../Environment/NeonSigns';
import { HoloBillboard, HoloBeacon } from '../Environment/Hologram';
import { WorldGround } from './WorldGround';
import { Structures } from './Structures';
import { Landmarks } from './Landmarks';
import { WorldAtmosphere } from './Atmosphere';
import { DebugOverlay } from './DebugOverlay';
import { NightEnvironment } from '../Effects/NightEnvironment';

// Halcyon City — the playable level.
//
// Lighting budget: 1 hemisphere + 1 directional (the only shadow caster)
// + 5 point lights at landmarks (2 on Low / Performance mode). Everything else
// glows with emissive materials and bloom, which costs nothing per light.
const LANDMARK_LIGHTS = [
  { id: 'relay', key: true, position: [POINTS.signalRelay.x, 6, POINTS.signalRelay.z], color: '#ff8a3d', intensity: 140, distance: 40 },
  { id: 'extraction', key: false, position: [POINTS.extraction.x, 5, POINTS.extraction.z], color: '#ff8a3d', intensity: 110, distance: 30 },
  { id: 'kairos', key: false, position: [-40, 6, -1], color: '#9b5cff', intensity: 120, distance: 36 },
  { id: 'facility', key: true, position: [0, 7, -70], color: '#3df2ff', intensity: 160, distance: 45 },
  { id: 'corridors', key: false, position: [-62, 6, -48], color: '#ff8a3d', intensity: 90, distance: 34 },
];
export function WorldScene({ graphics, debug }) {
  const skyline = useMemo(() => LEVEL.generateSkyline(graphics.cityDensity), [graphics.cityDensity]);
  const shadows = graphics.shadows;

  return (
    <>
      <color attach="background" args={['#04060d']} />
      <fog attach="fog" args={['#070c1c', 35, graphics.fogFar ?? 230]} />
      <NightEnvironment intensity={0.75} />

      <hemisphereLight args={['#2c3f80', '#06080f', 0.8]} />
      <directionalLight
        position={[-70, 120, -60]}
        intensity={1.3}
        color="#8191ff"
        castShadow={shadows}
        shadow-mapSize={[graphics.shadowMapSize || 1024, graphics.shadowMapSize || 1024]}
        shadow-camera-left={-120}
        shadow-camera-right={120}
        shadow-camera-top={140}
        shadow-camera-bottom={-140}
        shadow-camera-near={10}
        shadow-camera-far={400}
        shadow-bias={-0.0006}
        shadow-normalBias={0.6}
      />
      {LANDMARK_LIGHTS.filter((l) => graphics.pointLights !== 'key' || l.key).map((l) => (
        <pointLight key={l.id} position={l.position} color={l.color} intensity={l.intensity} distance={l.distance} decay={2} />
      ))}

      <WorldGround />
      <BuildingSet buildings={LEVEL.buildings} castShadow={shadows} receiveShadow={shadows} />
      <BuildingSet buildings={skyline} />
      <Structures shadows={shadows} />
      <Landmarks />
      <SignalTower position={[CHAMBER.x, 0, CHAMBER.z]} />

      {/* Neon dressing along the main routes */}
      <WallSign text="NEXUS TRANSIT" sub="LINE 4 · SUSPENDED" color="#3da2ff" width={10} position={[-13.1, 9, 80]} rotationY={Math.PI / 2} />
      <WallSign text="HELIX MED" sub="24 / 7" color="#4dffb8" width={7} position={[13.1, 8, 90]} rotationY={-Math.PI / 2} flicker />
      <WallSign text="NO SIGNAL" color="#ff3d6e" width={8} position={[13.1, 11, 70]} rotationY={-Math.PI / 2} flicker />
      <WallSign text="KAIROS" sub="RESEARCH DIVISION" color="#b07bff" width={10} position={[-35.4, 11, -1]} rotationY={Math.PI / 2} />
      <WallSign text="SECTOR 7" color="#ff8a3d" width={7} position={[0, 12, -37.4]} rotationY={0} />
      <WallSign text="RESTRICTED" sub="AUTHORISED PERSONNEL ONLY" color="#ff3d5a" width={7} position={[-30.9, 8.2, -62]} rotationY={-Math.PI / 2} />
      <BladeSign position={[-12.4, 12, 60]} letters="OPEN" color="#ff8a3d" />
      <BladeSign position={[12.4, 14, 30]} letters="7SIG" color="#b07bff" />
      <HoloBillboard position={[0, 16, 42]} rotationY={0} width={14} />
      <HoloBeacon position={[0, 18, -2]} />

      <WorldAtmosphere particles={graphics.particles} />
      {debug && <DebugOverlay />}
    </>
  );
}
