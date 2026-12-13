import { useEffect } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { missions } from '../../systems/MissionSystem';
import { combat } from '../../systems/CombatSystem';
import { playerState } from '../../systems/playerState';
import { input } from '../../systems/InputSystem';
import { useGameStore } from '../../store/useGameStore';
import { usePlayerStore } from '../../store/usePlayerStore';
import { useProgressStore } from '../../store/useProgressStore';
import { useMissionStore } from '../../store/useMissionStore';

// MissionDirector — the bridge between the 3D frame loop and the MissionSystem.
//   • starts the selected mission when the game screen opens
//   • calls missions.tick() every frame (zones, areas, timers)
//   • fails the mission when the operative goes down
//   • projects the objective waypoint onto the screen for the HUD marker
// It renders nothing.

const v = new THREE.Vector3();

export function MissionDirector() {
  const camera = useThree((s) => s.camera);

  useEffect(() => {
    missions.start(useProgressStore.getState().currentMission);
    const unsub = usePlayerStore.subscribe((s, prev) => {
      if (s.dead && !prev.dead) missions.fail();
    });
    if (import.meta.env.DEV) {
      // Dev helpers for testing missions from the browser console.
      window.nexusMission = {
        state: () => useMissionStore.getState(),
        /** Mark the current objective as met (testing only). */
        skip: () => {
          const s = useMissionStore.getState();
          const progress = s.progress.map((p, i) => (i === s.step ? { ...p, value: p.target } : p));
          useMissionStore.setState({ progress });
          missions.evaluate();
        },
        restart: () => missions.restart(),
        checkpoint: () => missions.checkpoint,
      };
    }
    const token = {};
    missions.owner = token;
    return () => {
      unsub();
      // Only if no newer MissionDirector has taken over in the meantime.
      if (missions.owner === token) {
        useMissionStore.setState({ status: 'idle' });
        if (import.meta.env.DEV) delete window.nexusMission;
      }
    };
  }, []);

  useFrame((_, rawDt) => {
    const { paused, viewMode } = useGameStore.getState();
    const wp = playerState.waypoint;
    if (paused || viewMode !== 'walk') {
      wp.visible = false;
      return;
    }
    const pos = combat.player.pos;
    if (!pos) return;
    // The mission clock only runs while you're in control (not on the
    // "click to take control" screen).
    missions.tick(input.active ? Math.min(rawDt, 0.05) : 0, pos);

    // Objective marker: world point → screen. Off-screen targets stick to the
    // screen edge so the player always knows which way to turn.
    const target = usePlayerStore.getState().dead ? null : missions.waypoint(pos);
    wp.visible = Boolean(target);
    if (!target) return;
    wp.wx = target.x; // world position, for the minimap
    wp.wz = target.z;
    wp.dist =Math.hypot(target.x - pos.x, target.z - pos.z);
    v.set(target.x, target.y, target.z).applyMatrix4(camera.matrixWorldInverse); // camera space
    const behind = v.z > 0;
    v.applyMatrix4(camera.projectionMatrix); // → normalised device coords (−1…1)
    let x = behind ? -v.x : v.x;
    let y = behind ? -v.y : v.y;
    const inside = !behind && Math.abs(x) < 0.9 && Math.abs(y) < 0.85;
    if (!inside) {
      // Push the point out along its direction until it touches the edge box.
      if (behind && Math.abs(x) < 1e-3 && Math.abs(y) < 1e-3) x = 1e-3;
      const k = Math.min(0.9 / Math.abs(x || 1e-6), 0.85 / Math.abs(y || 1e-6));
      x *= k;
      y *= k;
    }
    wp.x = x;
    wp.y = y;
    wp.onScreen = inside;
    wp.edgeAngle = Math.atan2(-y, x); // screen-space angle for the edge arrow
  });

  return null;
}
