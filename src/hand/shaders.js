/**
 * PHALANX Hand Studio shaders.
 *  - Toon surface: skinned two-tone cel / flat color, no painted nail overlays.
 *  - Hull line: skinned inverted-hull outline extruded in screen space,
 *    so line weight stays constant in the rendered image (viewport + PNG export).
 */

export const TOON_VERTEX = /* glsl */ `
#include <common>
#include <skinning_pars_vertex>

varying vec3 vViewNormal;

void main() {
  #include <beginnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <defaultnormal_vertex>

  #include <begin_vertex>
  #include <skinning_vertex>
  #include <project_vertex>

  vViewNormal = normalize(transformedNormal);
}
`;

export const TOON_FRAGMENT = /* glsl */ `
uniform vec3 uBaseColor;
uniform vec3 uShadeColor;
uniform vec3 uLightDir;
uniform float uThreshold;
uniform float uFlat;

varying vec3 vViewNormal;

void main() {
  vec3 skin = uBaseColor;
  if (uFlat < 0.5) {
    vec3 n = normalize(vViewNormal);
    float ndl = dot(n, normalize(uLightDir));
    float lit = smoothstep(uThreshold - 0.010, uThreshold + 0.010, ndl);
    skin = mix(uShadeColor, uBaseColor, lit);
  }

  gl_FragColor = vec4(skin, 1.0);
  #include <colorspace_fragment>
}
`;

export const HULL_VERTEX = /* glsl */ `
#include <common>
#include <skinning_pars_vertex>
uniform vec2 uLineScale;

void main() {
  #include <beginnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <defaultnormal_vertex>

  #include <begin_vertex>
  #include <skinning_vertex>
  #include <project_vertex>

  // BackSide materials receive FLIP_SIDED, so transformedNormal points inward here;
  // subtract it to push the hull outward from the silhouette.
  vec2 nxy = transformedNormal.xy;
  float l = length(nxy);
  nxy = l > 1e-4 ? -nxy / l : vec2(0.0);
  gl_Position.xy += nxy * uLineScale * gl_Position.w;
}
`;

export const HULL_FRAGMENT = /* glsl */ `
uniform vec3 uLineColor;

void main() {
  gl_FragColor = vec4(uLineColor, 1.0);
  #include <colorspace_fragment>
}
`;
