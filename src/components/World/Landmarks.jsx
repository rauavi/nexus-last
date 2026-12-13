import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { POINTS, DOORS } from '../../data/level';
import { doorState } from '../../systems/world';
import { createScreenTexture } from '../../utils/textures';
import { useMissionStore } from '../../store/useMissionStore';
import { useProgressStore } from '../../store/useProgressStore';

// Mission landmarks: the objects the player interacts with (energy cores, the
// access key, terminals, data logs, doors). What they DO is decided by the
// MissionSystem; this file only draws them, hiding the ones already used.

const CYAN = [0.4, 2.6, 3.2];
const ORANGE = [3, 1.2, 0.3];
const VIOLET = [1.8, 0.8, 3.2];

/** Soft additive glow disc on the floor — a fake light pool with zero lighting cost. */
export function GlowDecal({ position, radius = 3, color = '#3df2ff', opacity = 0.35 }) {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    const c = canvas.getContext('2d');
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(canvas);
  }, []);
  useEffect(() => () => texture.dispose(), [texture]);
  return (
    <mesh position={position} rotation-x={-Math.PI / 2}>
      <planeGeometry args={[radius * 2, radius * 2]} />
      <meshBasicMaterial
        map={texture}
        color={color}
        transparent
        opacity={opacity}
        blending={THREE.AdditiveBlending}
        depthWrite={false}
        toneMapped={false}
      />
    </mesh>
  );
}

export function EnergyCore({ x, z }) {
  const crystal = useRef();
  const ring = useRef();
  const seed = useMemo(() => x * 0.37 + z * 0.11, [x, z]);
  useFrame(({ clock }, dt) => {
    const t = clock.elapsedTime + seed;
    crystal.current.rotation.y += dt * 1.2;
    crystal.current.position.y = 1.5 + Math.sin(t * 2) * 0.15;
    ring.current.rotation.z += dt * 0.8;
    ring.current.scale.setScalar(1 + Math.sin(t * 3) * 0.06);
  });
  return (
    <group position={[x, 0, z]}>
      <mesh position-y={0.25}>
        <cylinderGeometry args={[0.7, 0.9, 0.5, 6]} />
        <meshStandardMaterial color="#1b2232" metalness={0.8} roughness={0.3} />
      </mesh>
      <mesh ref={crystal} position-y={1.5}>
        <octahedronGeometry args={[0.45, 0]} />
        <meshBasicMaterial color={[0.6, 3.5, 4]} toneMapped={false} />
      </mesh>
      <mesh ref={ring} position-y={1.5} rotation-x={Math.PI / 2}>
        <torusGeometry args={[0.8, 0.025, 4, 40]} />
        <meshBasicMaterial color={CYAN} toneMapped={false} />
      </mesh>
      <GlowDecal position={[0, 0.03, 0]} radius={2.6} opacity={0.45} />
    </group>
  );
}

function SignalRelay({ x, z }) {
  const dish = useRef();
  const rings = useRef([]);
  useFrame(({ clock }, dt) => {
    dish.current.rotation.y += dt * 0.6;
    rings.current.forEach((r, i) => {
      const p = (clock.elapsedTime * 0.45 + i / 2) % 1;
      r.scale.setScalar(1 + p * 10);
      r.material.opacity = (1 - p) * 0.8;
    });
  });
  return (
    <group position={[x, 0.4, z]}>
      <mesh position-y={5}>
        <cylinderGeometry args={[0.25, 0.5, 10, 8]} />
        <meshStandardMaterial color="#232b3e" metalness={0.85} roughness={0.3} />
      </mesh>
      <group ref={dish} position-y={10}>
        <mesh rotation-x={-0.6}>
          <coneGeometry args={[1.4, 0.6, 16, 1, true]} />
          <meshStandardMaterial color="#2d3750" metalness={0.8} roughness={0.3} side={THREE.DoubleSide} />
        </mesh>
        <mesh position={[0, 0.2, -0.4]}>
          <sphereGeometry args={[0.22, 12, 12]} />
          <meshBasicMaterial color={ORANGE} toneMapped={false} />
        </mesh>
      </group>
      {[0, 1].map((i) => (
        <mesh key={i} ref={(el) => (rings.current[i] = el)} position-y={10} rotation-x={Math.PI / 2}>
          <torusGeometry args={[1, 0.03, 4, 48]} />
          <meshBasicMaterial color={ORANGE} transparent depthWrite={false} toneMapped={false} />
        </mesh>
      ))}
      <GlowDecal position={[0, 0.02, 0]} radius={4.5} color="#ff8a3d" opacity={0.3} />
    </group>
  );
}

function ExtractionPad({ x, z }) {
  const beam = useRef();
  useFrame(({ clock }) => {
    beam.current.material.opacity = 0.1 + 0.06 * Math.sin(clock.elapsedTime * 2);
  });
  const lights = useMemo(
    () => Array.from({ length: 12 }, (_, i) => (i / 12) * Math.PI * 2),
    []
  );
  return (
    <group position={[x, 0.31, z]}>
      <mesh rotation-x={-Math.PI / 2} position-y={0.005}>
        <ringGeometry args={[4.3, 4.6, 48]} />
        <meshBasicMaterial color={ORANGE} toneMapped={false} />
      </mesh>
      {/* "X" marking */}
      {[Math.PI / 4, -Math.PI / 4].map((r) => (
        <mesh key={r} rotation={[-Math.PI / 2, 0, r]} position-y={0.006}>
          <planeGeometry args={[0.4, 5]} />
          <meshBasicMaterial color={[2, 0.9, 0.3]} toneMapped={false} />
        </mesh>
      ))}
      {lights.map((a) => (
        <mesh key={a} position={[Math.cos(a) * 5.4, 0.08, Math.sin(a) * 5.4]}>
          <boxGeometry args={[0.25, 0.12, 0.25]} />
          <meshBasicMaterial color={ORANGE} toneMapped={false} />
        </mesh>
      ))}
      <mesh ref={beam} position-y={30}>
        <cylinderGeometry args={[4.5, 4.5, 60, 32, 1, true]} />
        <meshBasicMaterial
          color={[1.5, 0.6, 0.15]}
          transparent
          opacity={0.12}
          side={THREE.DoubleSide}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
          fog={false}
        />
      </mesh>
    </group>
  );
}

function Terminal({ x, z, ry = 0, lines, color = '#3df2ff', scale = 1 }) {
  const texture = useMemo(() => createScreenTexture(lines, color), [lines, color]);
  useEffect(() => () => texture.dispose(), [texture]);
  return (
    <group position={[x, 0, z]} rotation-y={ry} scale={scale}>
      <mesh position-y={0.55}>
        <boxGeometry args={[2.6, 1.1, 0.9]} />
        <meshStandardMaterial color="#1c2333" metalness={0.75} roughness={0.35} />
      </mesh>
      <mesh position={[0, 1.55, -0.2]} rotation-x={-0.25}>
        <boxGeometry args={[2.4, 1.3, 0.12]} />
        <meshStandardMaterial color="#121826" metalness={0.8} roughness={0.3} />
      </mesh>
      <mesh position={[0, 1.56, -0.13]} rotation-x={-0.25}>
        <planeGeometry args={[2.2, 1.15]} />
        <meshBasicMaterial map={texture} color={[1.6, 1.6, 1.6]} toneMapped={false} />
      </mesh>
    </group>
  );
}

function AccessKey({ x, z }) {
  const card = useRef();
  useFrame(({ clock }, dt) => {
    card.current.rotation.y += dt * 1.5;
    card.current.position.y = 1.3 + Math.sin(clock.elapsedTime * 2.5) * 0.1;
  });
  return (
    <group position={[x, 0, z]}>
      <mesh position-y={0.45}>
        <boxGeometry args={[0.8, 0.9, 0.8]} />
        <meshStandardMaterial color="#1c2333" metalness={0.8} roughness={0.3} />
      </mesh>
      <mesh ref={card} position-y={1.3}>
        <boxGeometry args={[0.55, 0.35, 0.03]} />
        <meshBasicMaterial color={VIOLET} toneMapped={false} />
      </mesh>
      <GlowDecal position={[0, 0.03, 0]} radius={2} color="#9b5cff" opacity={0.45} />
    </group>
  );
}

function DataLog({ x, z }) {
  const ref = useRef();
  useFrame(({ clock }) => {
    ref.current.material.opacity = 0.55 + 0.35 * Math.sin(clock.elapsedTime * 4 + x);
  });
  return (
    <group position={[x, 0, z]}>
      <mesh position-y={0.35}>
        <boxGeometry args={[0.5, 0.7, 0.35]} />
        <meshStandardMaterial color="#1c2333" metalness={0.7} roughness={0.4} />
      </mesh>
      <mesh ref={ref} position={[0, 0.5, 0.18]}>
        <planeGeometry args={[0.32, 0.2]} />
        <meshBasicMaterial color={[0.4, 3, 1.6]} toneMapped={false} transparent />
      </mesh>
    </group>
  );
}

function Pickup({ type, x, z }) {
  const color = type === 'health' ? [0.4, 3, 1.4] : type === 'energy' ? [2, 1, 3.2] : [3, 1.8, 0.4];
  return (
    <group position={[x, 0, z]}>
      <mesh position-y={0.3}>
        <boxGeometry args={[0.9, 0.6, 0.6]} />
        <meshStandardMaterial color="#232b3d" metalness={0.6} roughness={0.4} />
      </mesh>
      <mesh position={[0, 0.61, 0]}>
        <boxGeometry args={[0.7, 0.02, 0.1]} />
        <meshBasicMaterial color={color} toneMapped={false} />
      </mesh>
      {type === 'health' && (
        <mesh position={[0, 0.61, 0]}>
          <boxGeometry args={[0.1, 0.02, 0.4]} />
          <meshBasicMaterial color={color} toneMapped={false} />
        </mesh>
      )}
    </group>
  );
}

function DropPod({ x, z }) {
  return (
    <group position={[x, 0, z]} rotation={[0.12, 0.6, 0.08]}>
      <mesh position-y={1.6} castShadow>
        <cylinderGeometry args={[1.1, 1.6, 3.2, 10]} />
        <meshStandardMaterial color="#2a3346" metalness={0.8} roughness={0.35} />
      </mesh>
      <mesh position-y={3.45}>
        <coneGeometry args={[1.1, 0.8, 10]} />
        <meshStandardMaterial color="#1c2333" metalness={0.8} roughness={0.35} />
      </mesh>
      {/* open hatch glow */}
      <mesh position={[0, 1.5, 1.35]} rotation-x={0.25}>
        <planeGeometry args={[1.1, 1.9]} />
        <meshBasicMaterial color={[0.4, 2.2, 2.8]} toneMapped={false} />
      </mesh>
      <mesh position={[0, 0.2, 0]} rotation-x={-Math.PI / 2}>
        <ringGeometry args={[1.7, 3.5, 32]} />
        <meshBasicMaterial color="#000000" transparent opacity={0.55} />
      </mesh>
    </group>
  );
}

/** Sliding door: rises into the frame when open. */
function Door({ door }) {
  const panel = useRef();
  const status = useRef();
  const alongX = door.axis === 'x';
  useFrame((_, dt) => {
    const open = doorState[door.id]?.open;
    const target = open ? door.height - 0.4 : door.height / 2;
    panel.current.position.y = THREE.MathUtils.damp(panel.current.position.y, target, 3, dt);
    status.current.color.setRGB(open ? 0.3 : 3, open ? 2.8 : 0.3, open ? 1 : 0.3);
  });
  const frameDepth = 1.6;
  return (
    <group position={[door.x, 0, door.z]} rotation-y={alongX ? 0 : Math.PI / 2}>
      <mesh ref={panel} position-y={door.height / 2}>
        <boxGeometry args={[door.width, door.height, 0.5]} />
        <meshStandardMaterial color="#2b3447" metalness={0.85} roughness={0.35} />
      </mesh>
      {/* frame */}
      <mesh position-y={door.height + 0.4}>
        <boxGeometry args={[door.width + 1.2, 0.8, frameDepth]} />
        <meshStandardMaterial color="#1a2030" metalness={0.8} roughness={0.4} />
      </mesh>
      <mesh position={[0, door.height + 0.05, frameDepth / 2 + 0.01]}>
        <planeGeometry args={[door.width, 0.12]} />
        <meshBasicMaterial ref={status} toneMapped={false} />
      </mesh>
    </group>
  );
}

function FacilityGate({ x, z }) {
  return (
    <group position={[x, 0, z]} rotation-y={Math.PI / 2}>
      {[-5.6, 5.6].map((o) => (
        <mesh key={o} position={[o, 4.5, 0]} castShadow>
          <boxGeometry args={[1.2, 9, 2]} />
          <meshStandardMaterial color="#232b3e" metalness={0.8} roughness={0.35} />
        </mesh>
      ))}
      <mesh position-y={8.4}>
        <boxGeometry args={[12.4, 1.2, 2]} />
        <meshStandardMaterial color="#1a2030" metalness={0.8} roughness={0.35} />
      </mesh>
      <mesh position={[0, 7.6, 1.01]}>
        <planeGeometry args={[10, 0.12]} />
        <meshBasicMaterial color={VIOLET} toneMapped={false} />
      </mesh>
    </group>
  );
}

// Terminal screen text before / after the player activates them.
const TERMINAL_LINES = {
  idle: ['KAIROS CORE ACCESS', 'SIGNAL ROUTING: ???', 'AWAITING OPERATOR_'],
  on: ['KAIROS CORE ACCESS', 'SOURCE: ENERGY CHAMBER', 'CHAMBER DOOR: OPEN'],
};
const TRANSMITTER_LINES = {
  idle: ['DEEP-SPACE ARRAY', 'TRANSMITTER: LOCKED', 'CORE OUTPUT 340%'],
  on: ['DEEP-SPACE ARRAY', 'UPLINK: TRANSMITTING', 'HOLD POSITION_'],
};

export function Landmarks() {
  const p = POINTS;
  // Mission state decides which objects are still in the world.
  const missionId = useMissionStore((s) => s.missionId);
  const status = useMissionStore((s) => s.status);
  const collected = useMissionStore((s) => s.collected);
  const activated = useMissionStore((s) => s.activated);
  const logsFound = useProgressStore((s) => s.dataLogs);
  const playing = status !== 'idle';
  const showCores = playing && missionId === 1;
  const showKey = playing && missionId === 2 && !collected.includes('accessKey');
  const terminalOn = missionId > 3 || activated.includes('mainTerminal') || (missionId === 3 && status === 'complete');
  const transmitterOn = activated.includes('transmitter');

  return (
    <group>
      <DropPod {...p.dropPod} />
      {showCores &&
        p.energyCores.map((c) => !collected.includes(c.id) && <EnergyCore key={c.id} {...c} />)}
      <SignalRelay {...p.signalRelay} />
      <ExtractionPad {...p.extraction} />
      <FacilityGate {...p.facilityEntrance} />
      {showKey && <AccessKey {...p.accessKey} />}
      <Terminal
        x={p.mainTerminal.x}
        z={p.mainTerminal.z}
        ry={0}
        lines={terminalOn ? TERMINAL_LINES.on : TERMINAL_LINES.idle}
        color={terminalOn ? '#4dffb8' : '#3df2ff'}
        scale={1.2}
      />
      <Terminal
        x={p.finalTransmitter.x}
        z={p.finalTransmitter.z}
        ry={0}
        lines={transmitterOn ? TRANSMITTER_LINES.on : TRANSMITTER_LINES.idle}
        color={transmitterOn ? '#4dffb8' : '#ff8a3d'}
        scale={1.4}
      />
      {p.dataLogs.map((l) => !logsFound.includes(l.id) && <DataLog key={l.id} {...l} />)}
      {p.pickups.map((pk, i) => (
        <Pickup key={i} {...pk} />
      ))}
      {DOORS.map((d) => (
        <Door key={d.id} door={d} />
      ))}
    </group>
  );
}
