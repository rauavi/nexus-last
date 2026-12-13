import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';

// Cinematic camera for the menu and intro.
//
// Each mode describes WHERE the camera wants to be (a function of time).
// Every frame we move the real camera a fraction of the way towards that target
// with `damp` — exponential smoothing that behaves the same at 30 or 144 FPS.
// The same idea will drive the third-person follow camera in Phase 3.

const easeInOutCubic = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

const SHOTS = {
  // Slow orbit high above the city, behind the boot screen.
  boot: (t) => ({
    pos: [Math.sin(t * 0.04) * 45, 62, 50 + Math.cos(t * 0.04) * 12],
    look: [0, 18, -70],
    smooth: 1.2,
  }),
  // Street-level drift up the avenue, framing the tower to the right of the menu.
  menu: (t) => ({
    pos: [-1.5 + Math.sin(t * 0.06) * 2, 4.4 + Math.sin(t * 0.09) * 0.7, 16 + Math.sin(t * 0.035) * 9],
    look: [-9 + Math.sin(t * 0.05) * 2.5, 19, -100],
    smooth: 1.4,
  }),
  // Intro reveal: descend from the clouds to the street over ~12 seconds.
  intro: (t) => {
    const k = easeInOutCubic(Math.min(t / 12, 1));
    return {
      pos: [
        THREE.MathUtils.lerp(18, 0.5, k),
        THREE.MathUtils.lerp(110, 3.4, k),
        THREE.MathUtils.lerp(110, 26, k),
      ],
      look: [0, THREE.MathUtils.lerp(0, 24, k), THREE.MathUtils.lerp(-40, -100, k)],
      smooth: 2.5,
    };
  },
  // Drop-pod view: looking down the avenue from above the checkpoint.
  deploy: (t) => ({
    pos: [6 + Math.sin(t * 0.1) * 2, 22, 34],
    look: [0, 6, -30],
    smooth: 1.5,
  }),
};

export function CameraRig({ mode = 'menu' }) {
  const camera = useThree((s) => s.camera);
  const clock = useThree((s) => s.clock);
  const modeStart = useRef(0);
  const look = useRef(new THREE.Vector3(0, 20, -100));
  const target = useRef(new THREE.Vector3());
  const targetLook = useRef(new THREE.Vector3());

  // Restart the shot timer when the mode changes.
  useEffect(() => {
    modeStart.current = clock.elapsedTime;
  }, [mode, clock]);

  useFrame((state, delta) => {
    const shot = (SHOTS[mode] ?? SHOTS.menu)(state.clock.elapsedTime - modeStart.current);
    target.current.fromArray(shot.pos);
    targetLook.current.fromArray(shot.look);

    // Subtle parallax from the mouse/finger position (-1..1).
    if (mode === 'menu') {
      target.current.x += state.pointer.x * 1.2;
      target.current.y += state.pointer.y * 0.5;
    }

    const dt = Math.min(delta, 0.1); // avoid jumps after a tab switch
    camera.position.x = THREE.MathUtils.damp(camera.position.x, target.current.x, shot.smooth, dt);
    camera.position.y = THREE.MathUtils.damp(camera.position.y, target.current.y, shot.smooth, dt);
    camera.position.z = THREE.MathUtils.damp(camera.position.z, target.current.z, shot.smooth, dt);
    look.current.lerp(targetLook.current, 1 - Math.exp(-shot.smooth * dt));
    camera.lookAt(look.current);
  });

  return null;
}
