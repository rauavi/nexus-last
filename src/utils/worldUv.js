// World-space texture mapping ("box projection") for MeshStandardMaterial.
//
// Problem: a box geometry has UVs from 0→1 on each face. Scale a 1×1×1 box to
// a 30 m tall building and the window texture stretches 30×.
//
// Fix: ignore the mesh UVs and compute texture coordinates from the pixel's
// WORLD position instead — X/Y on walls facing ±Z, Z/Y on walls facing ±X,
// X/Z on floors and roofs. A texture tile then always covers the same number
// of metres, whatever the box size. We inject this into Three's built-in
// shader with `onBeforeCompile`, so lighting, fog and shadows still work.
//
// The face direction comes from screen-space derivatives: dFdx/dFdy give how
// the world position changes between neighbouring pixels, and their cross
// product is the surface normal. For flat-faced boxes that's exact.

export function applyWorldUv(material, { scale = [0.1, 0.1], darkRoofs = true } = {}) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uUvScale = { value: scale };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vWPos;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
         vec4 wPos = vec4(transformed, 1.0);
         #ifdef USE_INSTANCING
           wPos = instanceMatrix * wPos;
         #endif
         vWPos = (modelMatrix * wPos).xyz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vWPos;
         uniform vec2 uUvScale;
         vec3 faceNormal() {
           return normalize(cross(dFdx(vWPos), dFdy(vWPos)));
         }
         vec2 worldUv(vec3 n) {
           n = abs(n);
           if (n.y > 0.5) return vWPos.xz * uUvScale.x;
           if (n.x > n.z) return vec2(vWPos.z, vWPos.y) * uUvScale;
           return vec2(vWPos.x, vWPos.y) * uUvScale;
         }`
      )
      .replace(
        '#include <map_fragment>',
        `vec3 wFace = faceNormal();
         vec2 wUv = worldUv(wFace);
         #ifdef USE_MAP
           diffuseColor *= texture2D(map, wUv);
         #endif`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#ifdef USE_EMISSIVEMAP
           totalEmissiveRadiance *= texture2D(emissiveMap, wUv).rgb;
           ${darkRoofs ? 'if (abs(wFace.y) > 0.5) totalEmissiveRadiance = vec3(0.0);' : ''}
           #ifdef USE_INSTANCING_COLOR
             totalEmissiveRadiance *= vColor;
           #endif
         #endif`
      );
  };
  // Tell Three these materials compile differently from a plain standard material.
  material.customProgramCacheKey = () => `worldUv2-${darkRoofs}`;
  return material;
}
