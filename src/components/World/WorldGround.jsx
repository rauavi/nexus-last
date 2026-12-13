import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { ROADS, FLOORS, CHAMBER } from '../../data/level';
import {
  createGroundTextures,
  createRoadTexture,
  createGrateTexture,
  createPavingTexture,
} from '../../utils/textures';

// Street level: base ground, road strips with lane markings, paved floors,
// and the glowing ring floor of the energy chamber.

function Road({ road, texture }) {
  const w = road.x1 - road.x0;
  const d = road.z1 - road.z0;
  const ns = road.dir === 'ns';
  // The lane texture runs along the plane's V axis, so E-W roads are rotated.
  const width = ns ? w : d;
  const length = ns ? d : w;
  const tex = useMemo(() => {
    const t = texture.clone();
    t.needsUpdate = true;
    t.repeat.set(1, length / 8);
    return t;
  }, [texture, length]);
  useEffect(() => () => tex.dispose(), [tex]);

  return (
    <mesh
      position={[(road.x0 + road.x1) / 2, 0.015, (road.z0 + road.z1) / 2]}
      rotation={[-Math.PI / 2, 0, ns ? 0 : Math.PI / 2]}
      receiveShadow
    >
      <planeGeometry args={[width, length]} />
      <meshStandardMaterial
        color="#0e1322"
        roughness={0.35}
        metalness={0.6}
        emissiveMap={tex}
        emissive="#ffffff"
        emissiveIntensity={0.8}
      />
    </mesh>
  );
}

function Floor({ floor, textures }) {
  const w = floor.x1 - floor.x0;
  const d = floor.z1 - floor.z0;
  const tile = floor.style === 'grate' ? 4 : 8;
  const tex = useMemo(() => {
    const t = textures[floor.style].clone();
    t.needsUpdate = true;
    t.repeat.set(w / tile, d / tile);
    return t;
  }, [textures, floor.style, w, d, tile]);
  useEffect(() => () => tex.dispose(), [tex]);
  return (
    <mesh
      position={[(floor.x0 + floor.x1) / 2, 0.01, (floor.z0 + floor.z1) / 2]}
      rotation-x={-Math.PI / 2}
      receiveShadow
    >
      <planeGeometry args={[w, d]} />
      <meshStandardMaterial map={tex} roughness={0.6} metalness={floor.style === 'grate' ? 0.7 : 0.25} />
    </mesh>
  );
}

function ChamberFloor() {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 512;
    const c = canvas.getContext('2d');
    c.fillStyle = '#000';
    c.fillRect(0, 0, 512, 512);
    c.strokeStyle = 'rgba(61,242,255,0.8)';
    for (const [r, w] of [[250, 4], [200, 2], [130, 2], [90, 5]]) {
      c.lineWidth = w;
      c.beginPath();
      c.arc(256, 256, r, 0, Math.PI * 2);
      c.stroke();
    }
    c.lineWidth = 2;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      c.beginPath();
      c.moveTo(256 + Math.cos(a) * 90, 256 + Math.sin(a) * 90);
      c.lineTo(256 + Math.cos(a) * 250, 256 + Math.sin(a) * 250);
      c.stroke();
    }
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, []);
  useEffect(() => () => texture.dispose(), [texture]);
  return (
    <mesh position={[CHAMBER.x, 0.02, CHAMBER.z]} rotation-x={-Math.PI / 2} receiveShadow>
      <circleGeometry args={[CHAMBER.radius, 64]} />
      <meshStandardMaterial
        color="#151b2a"
        metalness={0.8}
        roughness={0.35}
        emissiveMap={texture}
        emissive="#ffffff"
        emissiveIntensity={0.9}
      />
    </mesh>
  );
}

export function WorldGround() {
  const ground = useMemo(() => createGroundTextures(), []);
  const road = useMemo(() => createRoadTexture(), []);
  const floorTextures = useMemo(() => ({ grate: createGrateTexture(), plaza: createPavingTexture() }), []);

  useEffect(
    () => () => {
      ground.map.dispose();
      ground.emissiveMap.dispose();
      road.dispose();
      floorTextures.grate.dispose();
      floorTextures.plaza.dispose();
    },
    [ground, road, floorTextures]
  );

  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position-y={-0.02} receiveShadow>
        <planeGeometry args={[700, 700]} />
        <meshStandardMaterial
          map={ground.map}
          emissiveMap={ground.emissiveMap}
          emissive="#3df2ff"
          emissiveIntensity={0.22}
          color="#7d889e"
          roughness={0.7}
          metalness={0.3}
        />
      </mesh>
      {ROADS.map((r) => (
        <Road key={r.id} road={r} texture={road} />
      ))}
      {FLOORS.map((f) => (
        <Floor key={f.id} floor={f} textures={floorTextures} />
      ))}
      <ChamberFloor />
    </group>
  );
}
