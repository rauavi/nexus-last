import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { effects } from '../../systems/effectsBus';

// Visual effects for gunfire. Everything is POOLED: objects are created once
// and recycled, so firing 8 shots a second never allocates new meshes (which
// would cause garbage-collection stutters).
//
//   • tracer beams    – thin glowing boxes stretched from muzzle to hit point
//   • muzzle flash    – a sprite + ONE point light that is always in the scene
//                       (adding/removing lights forces shader recompiles)
//   • sparks          – a GPU particle system: each particle's motion is
//                       computed in the vertex shader from its start point,
//                       velocity and birth time, so the CPU only writes new
//                       particles, never updates old ones
//   • scorch marks    – one InstancedMesh of decals, oldest recycled first

const TRACERS = 16;
const SPARKS = 512;
const DECALS = 48;
const FLASHES = 10;
const RINGS = 4;
const TRACER_LIFE = 0.07;
const FLASH_LIFE = 0.05;

function radialTexture(stops, size = 64) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  stops.forEach(([o, c]) => g.addColorStop(o, c));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function scorchTexture(size = 128) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const c = size / 2;
  const g = ctx.createRadialGradient(c, c, 0, c, c, c);
  g.addColorStop(0, 'rgba(8,6,5,0.95)');
  g.addColorStop(0.35, 'rgba(14,10,8,0.75)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  // Burn streaks radiating out
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  for (let i = 0; i < 14; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = c * (0.5 + Math.random() * 0.45);
    ctx.lineWidth = 1 + Math.random() * 2;
    ctx.beginPath();
    ctx.moveTo(c, c);
    ctx.lineTo(c + Math.cos(a) * r, c + Math.sin(a) * r);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const sparkVertex = /* glsl */ `
  attribute vec3 aVel;
  attribute float aBirth;
  attribute float aLife;
  attribute vec3 aColor;
  uniform float uTime;
  uniform float uScale;
  varying vec3 vColor;
  varying float vFade;
  void main() {
    float age = uTime - aBirth;
    float t = clamp(age / aLife, 0.0, 1.0);
    vec3 p = position + aVel * age + vec3(0.0, -9.0, 0.0) * age * age * 0.5;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    bool alive = age >= 0.0 && age < aLife;
    gl_PointSize = alive ? uScale * (1.0 - t * 0.7) / max(-mv.z, 0.1) : 0.0;
    vColor = aColor;
    vFade = alive ? 1.0 - t * t : 0.0;
  }
`;

const sparkFragment = /* glsl */ `
  varying vec3 vColor;
  varying float vFade;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = smoothstep(0.5, 0.0, d) * vFade;
    if (a < 0.01) discard;
    gl_FragColor = vec4(vColor * a * 2.2, a);
  }
`;

const COLORS = {
  world: new THREE.Color('#ffb45a'),
  ground: new THREE.Color('#ffa040'),
  target: new THREE.Color('#5ff0ff'),
  burst: new THREE.Color('#7ff6ff'),
  burstHot: new THREE.Color('#ffd27a'),
};

const Z = new THREE.Vector3(0, 0, 1);
const dummy = new THREE.Object3D();
const tmpColor = new THREE.Color();
const tmpColor2 = new THREE.Color();

export function WeaponEffects() {
  const time = useRef(0);

  const res = useMemo(() => {
    const flashTex = radialTexture([
      [0, 'rgba(255,255,255,1)'],
      [0.2, 'rgba(150,245,255,0.9)'],
      [0.5, 'rgba(40,170,255,0.35)'],
      [1, 'rgba(0,0,0,0)'],
    ]);
    const decalTex = scorchTexture();

    // Tracers
    const tracerGeo = new THREE.BoxGeometry(1, 1, 1);
    tracerGeo.translate(0, 0, 0.5); // spans z = 0…1 so we can scale its length
    const tracers = Array.from({ length: TRACERS }, () => {
      const mesh = new THREE.Mesh(
        tracerGeo,
        new THREE.MeshBasicMaterial({
          color: '#8ff4ff',
          transparent: true,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          toneMapped: false,
        })
      );
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.userData.born = -1;
      return mesh;
    });

    // Muzzle flash
    const flash = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: flashTex, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })
    );
    flash.visible = false;
    const light = new THREE.PointLight('#7fe8ff', 0, 9, 2);

    // Sparks
    const sparkGeo = new THREE.BufferGeometry();
    const attr = (n, size) => new THREE.BufferAttribute(new Float32Array(n * size), size);
    sparkGeo.setAttribute('position', attr(SPARKS, 3));
    sparkGeo.setAttribute('aVel', attr(SPARKS, 3));
    sparkGeo.setAttribute('aColor', attr(SPARKS, 3));
    const birth = attr(SPARKS, 1);
    birth.array.fill(-100);
    sparkGeo.setAttribute('aBirth', birth);
    sparkGeo.setAttribute('aLife', attr(SPARKS, 1));
    const sparkMat = new THREE.ShaderMaterial({
      vertexShader: sparkVertex,
      fragmentShader: sparkFragment,
      uniforms: { uTime: { value: 0 }, uScale: { value: 60 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const sparks = new THREE.Points(sparkGeo, sparkMat);
    sparks.frustumCulled = false;

    // Decals
    const decalMat = new THREE.MeshBasicMaterial({
      map: decalTex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const decals = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), decalMat, DECALS);
    decals.count = 0;
    decals.frustumCulled = false;

    // Generic coloured flashes (enemy muzzles, explosions)
    const whiteTex = radialTexture([
      [0, 'rgba(255,255,255,1)'],
      [0.25, 'rgba(255,255,255,0.75)'],
      [0.6, 'rgba(255,255,255,0.2)'],
      [1, 'rgba(0,0,0,0)'],
    ]);
    const flashes = Array.from({ length: FLASHES }, () => {
      const s = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: whiteTex, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })
      );
      s.visible = false;
      s.userData = { born: -1, life: 0.08, size: 1 };
      return s;
    });
    const boomLight = new THREE.PointLight('#ff8a3d', 0, 22, 2);

    // Shockwave rings (guardian arc blast, sentinel slam)
    const ringGeo = new THREE.RingGeometry(0.86, 1, 48);
    ringGeo.rotateX(-Math.PI / 2);
    const rings = Array.from({ length: RINGS }, () => {
      const m = new THREE.Mesh(
        ringGeo,
        new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false })
      );
      m.visible = false;
      m.userData = { born: -1, duration: 0.5, radius: 5 };
      return m;
    });

    return {
      flashes,
      whiteTex,
      boomLight,
      boomBorn: -10,
      rings,
      ringGeo,
      tracers,
      tracerGeo,
      flash,
      flashBorn: -1,
      light,
      sparks,
      sparkCursor: 0,
      decals,
      decalCursor: 0,
      dispose() {
        tracerGeo.dispose();
        tracers.forEach((t) => t.material.dispose());
        flash.material.dispose();
        flashTex.dispose();
        sparkGeo.dispose();
        sparkMat.dispose();
        decals.geometry.dispose();
        decalMat.dispose();
        decalTex.dispose();
        flashes.forEach((f) => f.material.dispose());
        whiteTex.dispose();
        rings.forEach((r) => r.material.dispose());
        ringGeo.dispose();
      },
    };
  }, []);

  useEffect(() => () => res.dispose(), [res]);

  useEffect(() => {
    const geo = res.sparks.geometry;
    const pos = geo.attributes.position;
    const vel = geo.attributes.aVel;
    const col = geo.attributes.aColor;
    const birth = geo.attributes.aBirth;
    const life = geo.attributes.aLife;

    const spawnSparks = (point, normal, count, speed, color, altColor) => {
      for (let i = 0; i < count; i++) {
        const k = res.sparkCursor;
        res.sparkCursor = (k + 1) % SPARKS;
        pos.setXYZ(k, point.x, point.y, point.z);
        // Random direction in the hemisphere around the surface normal.
        let x = Math.random() * 2 - 1;
        let y = Math.random() * 2 - 1;
        let z = Math.random() * 2 - 1;
        const dot = x * normal.x + y * normal.y + z * normal.z;
        if (dot < 0) {
          x -= 2 * dot * normal.x;
          y -= 2 * dot * normal.y;
          z -= 2 * dot * normal.z;
        }
        const s = speed * (0.3 + Math.random());
        vel.setXYZ(k, (x + normal.x) * s, (y + normal.y) * s + 1, (z + normal.z) * s);
        tmpColor.copy(altColor && Math.random() < 0.4 ? altColor : color);
        col.setXYZ(k, tmpColor.r, tmpColor.g, tmpColor.b);
        birth.setX(k, time.current);
        life.setX(k, 0.25 + Math.random() * 0.35);
      }
      for (const a of [pos, vel, col, birth, life]) a.needsUpdate = true;
    };

    const addDecal = (point, normal, size = 1) => {
      const k = res.decalCursor;
      res.decalCursor = (k + 1) % DECALS;
      dummy.position.copy(point).addScaledVector(normal, 0.015);
      dummy.quaternion.setFromUnitVectors(Z, normal);
      dummy.rotateZ(Math.random() * Math.PI * 2);
      const s = (0.22 + Math.random() * 0.14) * size;
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      res.decals.setMatrixAt(k, dummy.matrix);
      res.decals.count = Math.min(res.decals.count + 1, DECALS);
      res.decals.instanceMatrix.needsUpdate = true;
    };

    const flashAt = (point, color, size, lifeTime = 0.08) => {
      const f = res.flashes.find((s) => !s.visible) ?? res.flashes[0];
      f.position.copy(point);
      f.material.color.set(color);
      f.material.rotation = Math.random() * Math.PI;
      f.userData.born = time.current;
      f.userData.life = lifeTime;
      f.userData.size = size;
      f.scale.setScalar(size);
      f.visible = true;
    };

    const offShot = effects.on('shot', ({ from, to, normal, kind, metal }) => {
      // Tracer
      const tracer = res.tracers.find((t) => !t.visible) ?? res.tracers[0];
      const len = from.distanceTo(to);
      tracer.position.copy(from);
      tracer.lookAt(to);
      tracer.scale.set(0.025, 0.025, len);
      tracer.userData.born = time.current;
      tracer.visible = true;

      // Flash
      res.flash.position.copy(from);
      res.flash.scale.setScalar(0.35 + Math.random() * 0.2);
      res.flash.material.rotation = Math.random() * Math.PI;
      res.flash.visible = true;
      res.flashBorn = time.current;
      res.light.position.copy(from);
      res.light.intensity = 6;

      if (kind === 'none') return;
      if (metal) {
        // Hitting a robot: hot metal sparks + a small flash so hits really register.
        spawnSparks(to, normal, 16, 4, COLORS.burstHot, COLORS.world);
        flashAt(to, '#ffc27a', 0.5, 0.06);
        return;
      }
      spawnSparks(to, normal, kind === 'target' ? 14 : 10, 3.2, COLORS[kind], kind === 'target' ? null : COLORS.burstHot);
      if (kind === 'world' || kind === 'ground') addDecal(to, normal);
    });

    const offBurst = effects.on('burst', ({ point }) => {
      spawnSparks(point, { x: 0, y: 1, z: 0 }, 60, 5.5, COLORS.burst, COLORS.burstHot);
      spawnSparks(point, { x: 0, y: -1, z: 0 }, 30, 4, COLORS.burst, null);
    });

    const offImpact = effects.on('impact', ({ point, normal, color = '#ffb45a', count = 10, speed = 3 }) => {
      spawnSparks(point, normal, count, speed, tmpColor2.set(color), null);
      flashAt(point, color, 0.4, 0.06);
    });

    const offFlash = effects.on('flash', ({ point, color, size = 0.5 }) => flashAt(point, color, size, 0.07));

    const offExplosion = effects.on('explosion', ({ point, size = 1, color = '#ff8a3d' }) => {
      flashAt(point, '#ffd9a0', 2.4 * size, 0.12);
      flashAt(point, color, 4.5 * size, 0.3);
      spawnSparks(point, { x: 0, y: 1, z: 0 }, Math.round(50 * size), 6 * Math.sqrt(size), COLORS.burstHot, COLORS.world);
      spawnSparks(point, { x: 0, y: -1, z: 0 }, Math.round(20 * size), 4, COLORS.world, null);
      res.boomLight.position.copy(point);
      res.boomLight.userData.peak = 40 * size;
      res.boomBorn = time.current;
      if (point.y < 1.6) addDecal(new THREE.Vector3(point.x, 0.02, point.z), { x: 0, y: 1, z: 0 }, 1.2 * size);
    });

    const offShockwave = effects.on('shockwave', ({ point, radius, duration = 0.5, color = '#ff8a3d' }) => {
      const ring = res.rings.find((r) => !r.visible) ?? res.rings[0];
      ring.position.set(point.x, Math.max(point.y, 0) + 0.08, point.z);
      ring.material.color.set(color);
      ring.userData = { born: time.current, duration, radius };
      ring.scale.setScalar(0.01);
      ring.visible = true;
    });

    return () => {
      offShot();
      offBurst();
      offImpact();
      offFlash();
      offExplosion();
      offShockwave();
    };
  }, [res]);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    time.current = t;
    res.sparks.material.uniforms.uTime.value = t;
    // Point size scales with screen height so sparks look the same at any resolution.
    res.sparks.material.uniforms.uScale.value = state.size.height * state.viewport.dpr * 0.06;

    for (const tracer of res.tracers) {
      if (!tracer.visible) continue;
      const age = (t - tracer.userData.born) / TRACER_LIFE;
      if (age >= 1) tracer.visible = false;
      else {
        tracer.material.opacity = 1 - age;
        const w = 0.025 * (1 - age * 0.6);
        tracer.scale.x = tracer.scale.y = w;
      }
    }
    if (res.flash.visible) {
      const age = (t - res.flashBorn) / FLASH_LIFE;
      if (age >= 1) {
        res.flash.visible = false;
        res.light.intensity = 0;
      } else {
        res.flash.material.opacity = 1 - age;
        res.light.intensity = 6 * (1 - age);
      }
    }
    for (const f of res.flashes) {
      if (!f.visible) continue;
      const age = (t - f.userData.born) / f.userData.life;
      if (age >= 1) f.visible = false;
      else {
        f.material.opacity = 1 - age * age;
        f.scale.setScalar(f.userData.size * (1 + age * 0.4));
      }
    }
    const boomAge = (t - res.boomBorn) / 0.35;
    res.boomLight.intensity = boomAge < 1 ? (res.boomLight.userData.peak ?? 0) * (1 - boomAge) : 0;
    for (const ring of res.rings) {
      if (!ring.visible) continue;
      const age = (t - ring.userData.born) / ring.userData.duration;
      if (age >= 1) ring.visible = false;
      else {
        ring.scale.setScalar(Math.max(0.01, ring.userData.radius * age));
        ring.material.opacity = 1 - age;
      }
    }
  });

  return (
    <group>
      {res.tracers.map((t, i) => (
        <primitive key={i} object={t} />
      ))}
      <primitive object={res.flash} />
      <primitive object={res.light} />
      <primitive object={res.boomLight} />
      {res.flashes.map((f, i) => (
        <primitive key={`f${i}`} object={f} />
      ))}
      {res.rings.map((r, i) => (
        <primitive key={`r${i}`} object={r} />
      ))}
      <primitive object={res.sparks} />
      <primitive object={res.decals} />
    </group>
  );
}
