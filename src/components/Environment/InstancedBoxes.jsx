import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';

// Draws many boxes in ONE draw call using THREE.InstancedMesh.
//
// A normal mesh costs one "draw call" (a message from the CPU to the GPU).
// A city of 300 buildings as 300 meshes = 300 draw calls, which is slow.
// An InstancedMesh shares one geometry + one material and stores a transform
// matrix per copy, so 300 buildings = 1 draw call.
//
// items: [{ x, y, z, w, h, d, ry?, rx?, rz?, color? }]
//   y is the box CENTRE. color (THREE.Color) is optional per-instance tint.
const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);

export function InstancedBoxes({ items, children, geometry = UNIT_BOX, ...props }) {
  const ref = useRef();

  const tmp = useMemo(
    () => ({
      matrix: new THREE.Matrix4(),
      pos: new THREE.Vector3(),
      quat: new THREE.Quaternion(),
      euler: new THREE.Euler(),
      scale: new THREE.Vector3(),
    }),
    []
  );

  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    items.forEach((b, i) => {
      tmp.pos.set(b.x, b.y, b.z);
      tmp.euler.set(b.rx ?? 0, b.ry ?? 0, b.rz ?? 0);
      tmp.quat.setFromEuler(tmp.euler);
      tmp.scale.set(b.w, b.h, b.d);
      tmp.matrix.compose(tmp.pos, tmp.quat, tmp.scale);
      mesh.setMatrixAt(i, tmp.matrix);
      if (b.color) mesh.setColorAt(i, b.color);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [items, tmp]);

  if (!items.length) return null;
  return (
    <instancedMesh ref={ref} args={[geometry, undefined, items.length]} {...props}>
      {children}
    </instancedMesh>
  );
}
