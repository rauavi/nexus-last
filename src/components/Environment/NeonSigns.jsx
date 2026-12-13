import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { createSignTexture } from '../../utils/textures';
import { AVENUE_HALF_WIDTH } from './CityBlocks';

// Fictional brands of Halcyon City. Signs mount on the facades facing the avenue.
const SIGNS = [
  { text: 'KAIROS', sub: 'RESEARCH DIVISION', color: '#3df2ff', side: -1, z: 18, y: 11, w: 9 },
  { text: 'VANTA//NET', sub: 'ALWAYS CONNECTED', color: '#b07bff', side: 1, z: 4, y: 14, w: 10, flicker: true },
  { text: 'SECTOR 7', color: '#ff8a3d', side: -1, z: -16, y: 8, w: 7 },
  { text: 'HELIX MED', sub: '24 / 7', color: '#4dffb8', side: 1, z: -34, y: 10, w: 8 },
  { text: 'NO SIGNAL', color: '#ff3d6e', side: -1, z: -52, y: 16, w: 9, flicker: true },
  { text: 'ORBITAL TRANSIT', sub: 'GATE 04', color: '#3da2ff', side: 1, z: -70, y: 12, w: 11 },
];

function Sign({ side, z, y, w, ...rest }) {
  return (
    <WallSign
      {...rest}
      width={w}
      position={[side * (AVENUE_HALF_WIDTH + 0.05), y, z]}
      rotationY={side < 0 ? Math.PI / 2 : -Math.PI / 2}
    />
  );
}

/** A neon sign panel placed anywhere (used by the menu city and the game world). */
export function WallSign({ text, sub, color = '#3df2ff', width = 8, position, rotationY = 0, flicker = false }) {
  const w = width;
  const texture = useMemo(() => createSignTexture(text, color, { sub }), [text, color, sub]);
  const material = useRef();
  const seed = useMemo(() => Math.random() * 100, []);
  useEffect(() => () => texture.dispose(), [texture]);

  useFrame(({ clock }) => {
    if (!flicker || !material.current) return;
    const t = clock.elapsedTime + seed;
    // Mostly on, with occasional stutters — like failing neon.
    const glitch = Math.sin(t * 13) * Math.sin(t * 3.7) > 0.82 ? 0.15 : 1;
    material.current.color.setScalar(1.9 * glitch);
  });

  const h = w * (160 / 512);
  return (
    <mesh position={position} rotation-y={rotationY}>
      <planeGeometry args={[w, h]} />
      <meshBasicMaterial ref={material} map={texture} color={[1.9, 1.9, 1.9]} toneMapped={false} />
    </mesh>
  );
}

export function NeonSigns() {
  return (
    <group>
      {SIGNS.map((s) => (
        <Sign key={s.text} {...s} />
      ))}
    </group>
  );
}

// Vertical "blade" sign sticking out from a facade, facing down the avenue.
export function BladeSign({ position, color = '#3df2ff', letters = 'NEXUS' }) {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128 * letters.length;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = 'rgba(3,6,14,0.95)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = color;
    ctx.lineWidth = 6;
    ctx.strokeRect(6, 6, canvas.width - 12, canvas.height - 12);
    ctx.fillStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = 16;
    ctx.font = '700 84px "Chakra Petch", "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    [...letters].forEach((ch, i) => ctx.fillText(ch, 64, 64 + i * 128));
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }, [color, letters]);
  useEffect(() => () => texture.dispose(), [texture]);

  const h = letters.length * 1.3;
  return (
    <mesh position={position}>
      <planeGeometry args={[1.3, h]} />
      <meshBasicMaterial map={texture} color={[1.8, 1.8, 1.8]} toneMapped={false} side={THREE.DoubleSide} />
    </mesh>
  );
}
