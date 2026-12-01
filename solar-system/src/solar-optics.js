import * as THREE from 'three';

// Solar photosphere limb darkening and radiance tone compression shared across views.
//
// Scientific basis for visible-continuum limb darkening:
// - Quadratic limb darkening I_lambda(mu) / I_lambda(1) = 1 - u1*(1 - mu) - u2*(1 - mu)^2
//   for a G2V solar photosphere (T_eff = 5772 K, log g = 4.44) at effective RGB continuum
//   wavelengths (~650 / 550 / 450 nm), consistent with Neckel & Labs (1994, Solar Physics
//   153, 91) and Claret (2000, A&A 363, 1081).
// - Boundaries:
//   * RGB channel coefficients represent broadband continuum limb darkening, not full
//     radiative transfer across Fraunhofer absorption lines.
//   * Kept free of Vite-only `?raw` imports so both the browser bundle and Node unit tests
//     can evaluate and verify the exact same solar optics definitions.

export const SOLAR_LIMB_DARKENING = Object.freeze({
  // [Red ~650nm, Green ~550nm, Blue ~450nm]
  u1: Object.freeze([0.42, 0.50, 0.62]),
  u2: Object.freeze([0.21, 0.23, 0.20]),
});

/** Evaluate broadband RGB visible-continuum limb darkening I(mu) / I(1) for mu = cos(theta) in [0, 1]. */
export function solarLimbDarkening(mu) {
  const m = Math.max(0, Math.min(1, mu));
  const om = 1 - m;
  const om2 = om * om;
  return [
    Math.max(0.08, 1 - SOLAR_LIMB_DARKENING.u1[0] * om - SOLAR_LIMB_DARKENING.u2[0] * om2),
    Math.max(0.08, 1 - SOLAR_LIMB_DARKENING.u1[1] * om - SOLAR_LIMB_DARKENING.u2[1] * om2),
    Math.max(0.08, 1 - SOLAR_LIMB_DARKENING.u1[2] * om - SOLAR_LIMB_DARKENING.u2[2] * om2),
  ];
}

export const SOLAR_OPTICS_GLSL = /* glsl */ `
  vec3 solarLimbDarkening(float mu) {
    float om = 1.0 - clamp(mu, 0.0, 1.0);
    vec3 u1 = vec3(${SOLAR_LIMB_DARKENING.u1.join(', ')});
    vec3 u2 = vec3(${SOLAR_LIMB_DARKENING.u2.join(', ')});
    return max(vec3(1.0) - u1 * om - u2 * om * om, vec3(0.08));
  }

  // Smooth high-radiance shoulder that desaturates intense hot emission (disc core,
  // limb faculae, flare ribbons) toward warm incandescent white rather than clipping
  // red early and turning orange into chalky pink.
  vec3 solarToneRoll(vec3 radiance) {
    vec3 r = max(radiance, vec3(0.0));
    float peak = max(r.r, max(r.g, r.b));
    float excess = max(peak - 1.0, 0.0);
    vec3 hot = mix(r, vec3(peak) * vec3(1.0, 0.96, 0.86), 1.0 - exp(-excess * 0.58));
    return hot / (vec3(1.0) + max(hot - vec3(0.88), vec3(0.0)) * 0.48);
  }
`;

/**
 * Patch a Three.js MeshBasicMaterial (used in SurfaceSky) with the same visible-continuum
 * solar limb darkening and radiance shoulder as the solar-system overview.
 * Chains safely with existing onBeforeCompile hooks (such as bindSkyDepth).
 */
export function patchSurfaceSunMaterial(material) {
  if (!material || material.userData?.solarSurfaceOptics) return;
  const previous = material.onBeforeCompile;
  const previousKey = material.customProgramCacheKey();
  material.onBeforeCompile = function (shader, renderer) {
    previous.call(this, shader, renderer);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vSolarViewNormal;\nvarying vec3 vSolarViewDir;',
      )
      .replace(
        '#include <project_vertex>',
        '#include <project_vertex>\nvSolarViewNormal = normalize(normalMatrix * normalize(position));\nvSolarViewDir = normalize(-mvPosition.xyz);',
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\nvarying vec3 vSolarViewNormal;\nvarying vec3 vSolarViewDir;\n${SOLAR_OPTICS_GLSL}`,
      )
      .replace(
        '#include <map_fragment>',
        /* glsl */ `
          #include <map_fragment>
          {
            float mu = clamp(dot(normalize(vSolarViewNormal), normalize(vSolarViewDir)), 0.0, 1.0);
            vec3 limb = solarLimbDarkening(mu);
            #ifdef USE_MAP
              // Lift the flattened SDO/HMI orange-amber ramp gently toward incandescent solar gold
              // at disc center while preserving full granulation contrast and neutral white fixtures.
              float chroma = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b))
                - min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b));
              float isSolarRamp = smoothstep(0.08, 0.35, chroma);
              float gran = clamp(dot(diffuseColor.rgb, vec3(0.28, 0.62, 0.10)) / 0.38, 0.25, 2.2);
              vec3 lifted = diffuseColor.rgb * mix(vec3(1.0), vec3(1.18, 1.42, 1.65), isSolarRamp)
                + vec3(0.16, 0.14, 0.038) * pow(mu, 0.85) * gran * isSolarRamp;
              diffuseColor.rgb = solarToneRoll(lifted * limb);
            #else
              diffuseColor.rgb = solarToneRoll(diffuseColor.rgb * limb);
            #endif
          }
        `,
      );
  };
  material.customProgramCacheKey = () => `${previousKey}-solar-surface-optics-v1`;
  material.userData.solarSurfaceOptics = true;
  material.needsUpdate = true;
}
