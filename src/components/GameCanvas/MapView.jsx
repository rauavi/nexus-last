import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, Html } from '@react-three/drei';
import { ZONES, POINTS } from '../../data/level';
import { playerState } from '../../systems/playerState';

// Tactical map: an orbiting overhead camera with zone labels. Works with mouse
// (drag/scroll) and touch (drag/pinch). The player marker follows the operative.

// Small or overlapping zones are left unlabelled to keep the map readable.
const LABEL_ZONES = ZONES.filter((z) => !['streets', 'vestibule', 'boulevard', 'drop'].includes(z.id));

function PlayerMarker() {
  const ref = useRef();
  useFrame(({ clock }) => {
    ref.current.position.set(playerState.x, 6, playerState.z);
    ref.current.rotation.y = playerState.yaw;
    ref.current.scale.setScalar(1 + Math.sin(clock.elapsedTime * 4) * 0.15);
  });
  return (
    <group ref={ref}>
      {/* Arrow pointing in the facing direction (−Z in local space) */}
      <mesh rotation-x={-Math.PI / 2}>
        <coneGeometry args={[2.2, 5, 3]} />
        <meshBasicMaterial color={[3, 3, 3]} toneMapped={false} />
      </mesh>
    </group>
  );
}

export function MapView() {
  const camera = useThree((s) => s.camera);
  const scene = useThree((s) => s.scene);
  const controls = useRef();

  // Street-level fog would hide everything from 240 m up: push it back while the
  // map is open, and restore it when returning to walking.
  useEffect(() => {
    // The camera's view distance is shortened on lower graphics presets; the
    // map looks down from 240 m, so it needs the full range while open.
    const cameraFar = camera.far;
    camera.far = Math.max(cameraFar, 800);
    camera.updateProjectionMatrix();
    const fog = scene.fog;
    const near = fog?.near;
    const far = fog?.far;
    if (fog) {
      fog.near = 260;
      fog.far = 700;
    }
    return () => {
      camera.far = cameraFar;
      camera.updateProjectionMatrix();
      if (fog) {
        fog.near = near;
        fog.far = far;
      }
    };
  }, [scene, camera]);

  // Jump the camera above the player when the map opens.
  useEffect(() => {
    // A high, steep view over the whole map, nudged towards the player.
    camera.position.set(playerState.x * 0.3, 240, -22 + 110);
    controls.current?.target.set(playerState.x * 0.3, 0, -22);
    controls.current?.update();
  }, [camera]);

  return (
    <>
      <OrbitControls
        ref={controls}
        makeDefault
        enableDamping
        maxPolarAngle={1.25}
        minDistance={30}
        maxDistance={320}
        screenSpacePanning={false}
      />
      <PlayerMarker />
      {LABEL_ZONES.map((z) => {
        const [x0, x1, z0, z1] = z.rect;
        return (
          <Html key={z.id} position={[(x0 + x1) / 2, 12, (z0 + z1) / 2]} center zIndexRange={[5, 0]}>
            <div className="map-label">{z.name}</div>
          </Html>
        );
      })}
      <Html position={[POINTS.extraction.x, 16, POINTS.extraction.z]} center zIndexRange={[5, 0]}>
        <div className="map-label map-label--accent">▼ Extraction</div>
      </Html>
    </>
  );
}
