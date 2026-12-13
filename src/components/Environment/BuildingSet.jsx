import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { createFacadeTexture, createWindowTexture } from '../../utils/textures';
import { applyWorldUv } from '../../utils/worldUv';
import { InstancedBoxes } from './InstancedBoxes';

// Renders a list of building boxes with lit-window facades.
// Two facade variants alternate so neighbouring buildings don't look cloned.
// Windows are sized in metres via world-space UVs: one texture tile is
// 12.8 m wide × 76.8 m tall (8 × 24 windows → 1.6 m × 3.2 m per window).
const WINDOW_SCALE = [1 / 12.8, 1 / 76.8];

function useFacadeMaterials() {
  const materials = useMemo(
    () =>
      [11, 22].map((seed) =>
        applyWorldUv(
          new THREE.MeshStandardMaterial({
            map: createFacadeTexture(seed + 100),
            emissiveMap: createWindowTexture(seed),
            emissive: new THREE.Color('#ffffff'),
            emissiveIntensity: 1.5,
            color: new THREE.Color('#7a88a6'),
            roughness: 0.78,
            metalness: 0.35,
          }),
          { scale: WINDOW_SCALE }
        )
      ),
    []
  );
  useEffect(
    () => () =>
      materials.forEach((m) => {
        m.map.dispose();
        m.emissiveMap.dispose();
        m.dispose();
      }),
    [materials]
  );
  return materials;
}

export function BuildingSet({ buildings, castShadow = false, receiveShadow = false }) {
  const materials = useFacadeMaterials();

  const variants = useMemo(() => {
    const out = [[], []];
    buildings.forEach((b, i) => {
      // Every instance gets a colour so the per-instance tint buffer is complete.
      out[i % 2].push({ ...b, color: new THREE.Color().setScalar(b.tint ?? 1) });
    });
    return out;
  }, [buildings]);

  return variants.map((items, i) => (
    <InstancedBoxes
      key={i}
      items={items}
      material={materials[i]}
      castShadow={castShadow}
      receiveShadow={receiveShadow}
    />
  ));
}
