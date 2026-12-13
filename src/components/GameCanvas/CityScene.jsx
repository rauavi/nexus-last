import { CityBlocks } from '../Environment/CityBlocks';
import { Ground } from '../Environment/Ground';
import { SignalTower } from '../Environment/SignalTower';
import { NeonSigns, BladeSign } from '../Environment/NeonSigns';
import { HoloBeacon, HoloBillboard } from '../Environment/Hologram';
import { StreetProps } from '../Environment/StreetProps';
import { AtmosphereParticles } from '../Effects/AtmosphereParticles';
import { NightEnvironment } from '../Effects/NightEnvironment';

// Halcyon City — the backdrop for the menu and intro.
// Lighting plan (kept deliberately small for performance):
//   • hemisphere light: cool sky / near-black ground fill
//   • one directional "moon" light from behind the skyline (rim light)
//   • three coloured point lights for local neon pools
//   • everything else glows through emissive materials + bloom (no light cost)
export function CityScene({ graphics }) {
  return (
    <>
      <color attach="background" args={['#04060d']} />
      <fog attach="fog" args={['#070c1c', 28, 175]} />
      <NightEnvironment intensity={0.6} />

      <hemisphereLight args={['#2a3c7a', '#05070f', 0.7]} />
      <directionalLight position={[-40, 70, -120]} intensity={1.4} color="#7f8fff" />
      <pointLight position={[-7, 5, 6]} color="#9b5cff" intensity={60} distance={30} decay={2} />
      <pointLight position={[7, 4, -20]} color="#ff8a3d" intensity={45} distance={26} decay={2} />
      <pointLight position={[0, 9, -45]} color="#3df2ff" intensity={80} distance={34} decay={2} />

      <Ground reflections={graphics.key === 'high' && !graphics.performanceMode} />
      <CityBlocks density={graphics.cityDensity} />
      <StreetProps />
      <NeonSigns />
      <BladeSign position={[-8.6, 13, 28]} letters="NEXUS" color="#3df2ff" />
      <BladeSign position={[8.6, 11, -24]} letters="7SIG" color="#b07bff" />
      <SignalTower position={[0, 0, -100]} />
      <HoloBeacon position={[0, 17, -46]} />
      <HoloBillboard position={[5.4, 14, -14]} rotationY={-0.5} />
      <AtmosphereParticles count={graphics.particles} />
    </>
  );
}
