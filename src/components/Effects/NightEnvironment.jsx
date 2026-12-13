import { useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';

// Procedural environment map.
//
// Metallic materials get their colour from REFLECTIONS. With nothing to
// reflect they render almost black. Normally you'd load an HDRI photo; here we
// build a tiny "night sky" scene in code (dark gradient dome + a few neon
// light panels), and PMREMGenerator pre-blurs it into an environment map that
// every PBR material reflects. It's done once at startup, so it costs nothing per frame.

function buildEnvScene() {
  const scene = new THREE.Scene();

  // Gradient dome: deep navy overhead, slightly lighter haze at the horizon.
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(50, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `varying vec3 vDir; void main(){
        float h = vDir.y;
        vec3 horizon = vec3(0.10, 0.13, 0.26);
        vec3 zenith = vec3(0.015, 0.02, 0.05);
        vec3 ground = vec3(0.02, 0.025, 0.04);
        vec3 c = h > 0.0 ? mix(horizon, zenith, pow(h, 0.6)) : mix(horizon, ground, pow(-h, 0.4));
        gl_FragColor = vec4(c, 1.0);
      }`,
    })
  );
  scene.add(dome);

  // Neon panels around the horizon — these become coloured highlights on metal.
  const panels = [
    { color: [0.3, 2.2, 2.8], pos: [30, 6, -20], size: [18, 3] },
    { color: [1.6, 0.6, 3], pos: [-32, 8, 10], size: [14, 4] },
    { color: [3, 1.1, 0.3], pos: [10, 4, 34], size: [12, 2] },
    { color: [0.6, 0.8, 1.6], pos: [0, 40, 0], size: [30, 30] }, // soft sky light
  ];
  for (const p of panels) {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(...p.size),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(...p.color), side: THREE.DoubleSide })
    );
    mesh.position.set(...p.pos);
    mesh.lookAt(0, 0, 0);
    scene.add(mesh);
  }
  return scene;
}

export function NightEnvironment({ intensity = 0.7 }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);

  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const envScene = buildEnvScene();
    const target = pmrem.fromScene(envScene, 0.04);
    scene.environment = target.texture;
    scene.environmentIntensity = intensity;

    // Free the temporary scene immediately; keep only the baked texture.
    envScene.traverse((o) => {
      o.geometry?.dispose();
      o.material?.dispose();
    });
    pmrem.dispose();

    return () => {
      scene.environment = null;
      target.dispose();
    };
  }, [gl, scene, intensity]);

  return null;
}
