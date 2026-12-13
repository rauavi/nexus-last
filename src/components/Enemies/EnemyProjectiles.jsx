import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { projectiles } from '../../systems/projectiles';

// Draws every enemy bolt with ONE InstancedMesh (one draw call for all of
// them). Each bolt is a bright core plus a stretched glow along its velocity,
// so fast bolts read as streaks. Bloom makes them glow.

const dummy = new THREE.Object3D();
const Z = new THREE.Vector3(0, 0, 1);
const dir = new THREE.Vector3();

export function EnemyProjectiles() {
  const mesh = useMemo(() => {
    const geo = new THREE.SphereGeometry(1, 10, 8);
    const mat = new THREE.MeshBasicMaterial({ toneMapped: false, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
    const m = new THREE.InstancedMesh(geo, mat, projectiles.items.length);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(projectiles.items.length * 3), 3);
    m.frustumCulled = false;
    m.count = 0;
    return m;
  }, []);

  useEffect(
    () => () => {
      mesh.geometry.dispose();
      mesh.material.dispose();
    },
    [mesh]
  );

  useFrame(() => {
    let n = 0;
    for (const p of projectiles.items) {
      if (!p.active) continue;
      dummy.position.copy(p.pos);
      const speed = p.vel.length();
      dir.copy(p.vel).divideScalar(speed || 1);
      dummy.quaternion.setFromUnitVectors(Z, dir);
      const stretch = 1 + Math.min(speed / 10, 3);
      dummy.scale.set(p.radius, p.radius, p.radius * stretch);
      dummy.updateMatrix();
      mesh.setMatrixAt(n, dummy.matrix);
      mesh.setColorAt(n, p.color);
      n++;
    }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  });

  return <primitive object={mesh} />;
}
