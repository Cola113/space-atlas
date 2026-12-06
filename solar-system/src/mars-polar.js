import { Vector3 } from 'three';
import { marsPolarFrostEdges, marsSolarLongitude } from './mars-seasons.js';

// Mars polar caps & seasonal CO2 frost shader module (shared by overview and landing skies).
//
// Seasonal frost boundaries (north 80N–55N, south 87S–55S) are computed from Mars's areocentric
// solar longitude L_s in mars-seasons.js. Permanent residual caps (Planum Boreum with spiral
// wind-carved troughs and Chasma Boreale; compact off-center Planum Australe near 87S, 45W)
// and ragged seasonal CO2 frost breakup are 3D spherical procedural refinements over the real
// global Mars map, keeping polar geometry free of equirectangular pinch artifacts.

export function createMarsPolarUniforms() {
  return {
    uMarsFrostNorth: { value: 80 },
    uMarsFrostSouth: { value: -87 },
    uMarsSunLocal: { value: new Vector3(1, 0, 0) },
    uMarsPolarEnabled: { value: 1 },
  };
}

export function updateMarsPolarUniforms(uniforms, date) {
  if (!uniforms || date == null) return null;
  const resolved = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(resolved.getTime())) return null;
  const ls = marsSolarLongitude(resolved);
  const edges = marsPolarFrostEdges(ls);
  uniforms.uMarsFrostNorth.value = edges.northLatitude;
  uniforms.uMarsFrostSouth.value = edges.southLatitude;
  return { solarLongitude: ls, ...edges };
}

const MARS_POLAR_GLSL = /* glsl */ `
  uniform float uMarsFrostNorth;
  uniform float uMarsFrostSouth;
  uniform vec3 uMarsSunLocal;
  uniform float uMarsPolarEnabled;
  varying vec3 vMarsLocalPos;

  float marsHash3(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }

  float marsNoise3(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(
        mix(marsHash3(i), marsHash3(i + vec3(1.0, 0.0, 0.0)), f.x),
        mix(marsHash3(i + vec3(0.0, 1.0, 0.0)), marsHash3(i + vec3(1.0, 1.0, 0.0)), f.x),
        f.y
      ),
      mix(
        mix(marsHash3(i + vec3(0.0, 0.0, 1.0)), marsHash3(i + vec3(1.0, 0.0, 1.0)), f.x),
        mix(marsHash3(i + vec3(0.0, 1.0, 1.0)), marsHash3(i + vec3(1.0, 1.0, 1.0)), f.x),
        f.y
      ),
      f.z
    ) * 2.0 - 1.0;
  }

  // Footprint-filtered 4-octave spherical fBM to prevent high-frequency shimmer at distance.
  float marsFbmWithFp(vec3 p, float fp) {
    float n = 0.52 * marsNoise3(p);
    float w2 = 1.0 - smoothstep(0.28, 0.95, fp * 2.07);
    n += 0.27 * marsNoise3(p * 2.07 + vec3(11.3, 4.7, -8.2)) * w2;
    float w3 = 1.0 - smoothstep(0.28, 0.95, fp * 4.21);
    n += 0.14 * marsNoise3(p * 4.21 + vec3(-6.1, 15.4, 9.8)) * w3;
    float w4 = 1.0 - smoothstep(0.28, 0.95, fp * 8.53);
    n += 0.07 * marsNoise3(p * 8.53 + vec3(3.9, -12.1, 5.3)) * w4;
    return n;
  }

  float marsFbm(vec3 p) {
    return marsFbmWithFp(p, max(length(dFdx(p)), length(dFdy(p))));
  }

  // Returns vec4(permIce, seasonalFrost, troughCut, iceRoughnessMask)
  vec4 evaluateMarsPolar(vec3 dir, vec3 baseRgb) {
    float latDeg = degrees(asin(clamp(dir.y, -1.0, 1.0)));
    float baseLuma = dot(baseRgb, vec3(0.299, 0.587, 0.114));
    // Dark basaltic plains & polar erg (e.g. Olympia Undae) vs brighter dusty highlands.
    float brightTerrain = smoothstep(0.045, 0.24, baseLuma);

    // Multi-scale 3D noise on unit sphere (seam-free and pole-pinch-free).
    // Compute screen-space derivative once outside conditional latitude branches.
    float dirFp = max(length(dFdx(dir)), length(dFdy(dir)));
    float macroN = marsFbmWithFp(dir * 5.2 + vec3(1.7, -2.3, 0.9), dirFp * 5.2);
    float mesoN  = marsFbmWithFp(dir * 16.5 + vec3(-4.1, 3.2, 6.4), dirFp * 16.5);
    float fineN  = marsFbmWithFp(dir * 42.0 + vec3(8.5, -7.2, -3.1), dirFp * 42.0);

    // ------------------------------------------------------------------
    // 1. Permanent North Polar Residual Cap — Planum Boreum (~80N–90N)
    // ------------------------------------------------------------------
    float northPerm = 0.0;
    float northTrough = 0.0;
    if (latDeg > 72.0) {
      float coLatN = 90.0 - latDeg; // degrees from north pole
      // East longitude increases counterclockwise when viewed from above north pole.
      float lonN = atan(-dir.z, dir.x);
      float rN = coLatN / 9.4; // ~1.0 at ~80.6N

      // Asymmetric lobed plateau outline (Gemina Lingula extends near ~340E–30E).
      float lobe = 0.95
        + 0.13 * cos(lonN - 0.15)
        + 0.09 * cos(2.0 * lonN + 1.1)
        + 0.08 * macroN
        + 0.055 * mesoN
        + 0.025 * fineN;

      // Chasma Boreale: dramatic canyon cutting inward from ~81N at 58W toward ~85N at 32W.
      float chasmaLonTarget = mix(-0.56, -1.02, clamp((rN - 0.36) / 0.68, 0.0, 1.0));
      float dLonChasma = atan(sin(lonN - chasmaLonTarget), cos(lonN - chasmaLonTarget));
      float chasmaArcDist = abs(dLonChasma) * max(rN, 0.15);
      float chasmaWidth = max(0.024, mix(0.055, 0.145, smoothstep(0.35, 1.05, rN)) + 0.025 * mesoN);
      float chasmaMask = (1.0 - smoothstep(chasmaWidth * 0.55, chasmaWidth * 1.25, chasmaArcDist))
        * smoothstep(0.32, 0.50, rN)
        * (1.0 - smoothstep(1.06, 1.22, rN));

      // Counterclockwise katabatic spiral troughs across Planum Boreum (wide, fragmented
      // MRO-inspired chasms rather than thin concentric rings).
      float domainWarp = 0.56 * macroN + 0.30 * mesoN + 0.14 * fineN;
      float rCurve = pow(clamp(rN, 0.0, 1.2), 1.18);
      float spiralCoordA = rCurve * 13.5 - lonN * 2.0 + domainWarp * 4.3;
      float spiralCoordB = rCurve * 21.5 - lonN * 3.0 + domainWarp * 5.2 + 2.1;
      // Broad wind-carved canyon walls with organic branching and fragmented gaps.
      float rawA = sin(spiralCoordA);
      float rawB = sin(spiralCoordB);
      float grooveA = smoothstep(0.46, 0.90, rawA);
      float grooveB = smoothstep(0.56, 0.94, rawB) * 0.62;
      float canyonBreakA = smoothstep(-0.18, 0.44, marsFbmWithFp(dir * 9.5 + vec3(2.4, -1.7, -5.1), dirFp * 9.5));
      float canyonBreakB = smoothstep(-0.08, 0.52, marsFbmWithFp(dir * 18.0 + vec3(-4.2, 3.8, 1.9), dirFp * 18.0));
      float radialBand = smoothstep(0.18, 0.36, rN) * (1.0 - smoothstep(0.86, 1.06, rN));
      float spiralGrooves = clamp(grooveA * (0.25 + 0.75 * canyonBreakA) + grooveB * canyonBreakB, 0.0, 1.0) * radialBand;

      // Also retain any real permanent ice brightness already baked in the 4K/8K map.
      float mapIce = smoothstep(0.24, 0.56, baseLuma) * smoothstep(76.5, 81.5, latDeg);
      float capBody = 1.0 - smoothstep(lobe - 0.075, lobe + 0.035, rN);
      float capClean = max(capBody, mapIce * 0.85) * (1.0 - chasmaMask * 0.92);

      northTrough = clamp(max(spiralGrooves * capBody * 0.84, chasmaMask * 0.96), 0.0, 1.0);
      northPerm = clamp(capClean * (1.0 - spiralGrooves * 0.78), 0.0, 1.0);
    }

    // ------------------------------------------------------------------
    // 2. Permanent South Polar Residual Cap — Planum Australe (off-center ~86.8S, 45W)
    // ------------------------------------------------------------------
    float southPerm = 0.0;
    float southTrough = 0.0;
    if (latDeg < -77.0) {
      // Real residual south cap is compact (~3.2 deg radius) and displaced ~3.2 deg toward ~45W.
      vec3 southCoreAxis = normalize(vec3(0.0394, -0.9984, 0.0394));
      float distCoreDeg = degrees(acos(clamp(dot(dir, southCoreAxis), -1.0, 1.0)));
      vec3 southDelta = dir - southCoreAxis * dot(dir, southCoreAxis);
      float lonS = atan(-southDelta.z, southDelta.x);
      float rS = distCoreDeg / 3.45;

      // Irregular scalloped & pitted ("Swiss-cheese") boundary.
      float southLobe = 0.92
        + 0.16 * cos(lonS + 0.65)
        + 0.11 * cos(2.0 * lonS - 0.9)
        + 0.12 * macroN
        + 0.085 * mesoN
        + 0.045 * fineN;

      // Clockwise-curved south polar troughs & Chasma Australe cut.
      float spiralS = pow(max(0.0, sin(rS * 14.5 + lonS * 2.0 + mesoN * 2.6)), 4.5)
        * smoothstep(0.18, 0.42, rS)
        * (1.0 - smoothstep(0.85, 1.05, rS));
      float chasmaS = (1.0 - smoothstep(0.08, 0.24, abs(atan(sin(lonS - 1.45), cos(lonS - 1.45))) * max(rS, 0.2)))
        * smoothstep(0.28, 0.55, rS) * (1.0 - smoothstep(0.95, 1.2, rS));

      float mapSouthIce = smoothstep(0.28, 0.58, baseLuma) * (1.0 - smoothstep(-87.2, -84.0, latDeg));
      float southBody = 1.0 - smoothstep(southLobe - 0.11, southLobe + 0.045, rS);
      float southClean = max(southBody, mapSouthIce * 0.72) * (1.0 - chasmaS * 0.85);

      southTrough = clamp(max(spiralS * southBody * 0.76, chasmaS * 0.88), 0.0, 1.0);
      southPerm = clamp(southClean * (1.0 - spiralS * 0.62), 0.0, 1.0);
    }

    // ------------------------------------------------------------------
    // 3. Seasonal CO2 Frost Apron (measured L_s extent, terrain-hugging ragged breakup)
    // ------------------------------------------------------------------
    float northGrowth = clamp((80.0 - uMarsFrostNorth) / 25.0, 0.0, 1.0);
    float southGrowth = clamp((uMarsFrostSouth + 87.0) / 32.0, 0.0, 1.0);

    // Terrain & thermal-inertia perturbation of the frost margin (in degrees of latitude).
    float terrainPerturb = macroN * 4.2 + mesoN * 2.8 + fineN * 1.35 + (brightTerrain - 0.5) * 3.4;

    float northSeasonal = 0.0;
    if (northGrowth > 0.008 && latDeg > 42.0) {
      float effectiveEdgeN = uMarsFrostNorth - terrainPerturb * (0.42 + 0.58 * northGrowth);
      // Crisp 2.4-degree ragged margin instead of a broad 8-degree cotton-ball blur.
      float rawFrostN = smoothstep(effectiveEdgeN - 1.6, effectiveEdgeN + 1.2, latDeg);
      // Sublimation patches & dusty crater-rim frost fringe near the retreating edge.
      float depthN = clamp((latDeg - effectiveEdgeN) / 14.0, 0.0, 1.0);
      float patchMaskN = smoothstep(-0.34, 0.26, mesoN * 0.65 + fineN * 0.35 + depthN * 0.75);
      // Dark basalt dunes & Olympia Undae resist frost cover longer.
      float darkResistN = mix(0.62, 1.0, brightTerrain);
      northSeasonal = rawFrostN * patchMaskN * mix(darkResistN, 1.0, depthN * 0.65)
        * smoothstep(0.008, 0.14, northGrowth)
        * mix(0.36, 0.82, depthN * 0.7 + northGrowth * 0.3);
    }

    float southSeasonal = 0.0;
    if (southGrowth > 0.008 && latDeg < -42.0) {
      float effectiveEdgeS = uMarsFrostSouth + terrainPerturb * (0.42 + 0.58 * southGrowth);
      float rawFrostS = 1.0 - smoothstep(effectiveEdgeS - 1.2, effectiveEdgeS + 1.6, latDeg);
      float depthS = clamp((effectiveEdgeS - latDeg) / 15.0, 0.0, 1.0);
      float patchMaskS = smoothstep(-0.32, 0.28, mesoN * 0.62 + fineN * 0.38 + depthS * 0.75);
      float darkResistS = mix(0.58, 1.0, brightTerrain);
      southSeasonal = rawFrostS * patchMaskS * mix(darkResistS, 1.0, depthS * 0.65)
        * smoothstep(0.008, 0.14, southGrowth)
        * mix(0.34, 0.78, depthS * 0.7 + southGrowth * 0.3);
    }

    float permIce = max(northPerm, southPerm);
    float seasonalFrost = max(northSeasonal, southSeasonal);
    float troughCut = max(northTrough, southTrough);
    float iceMask = clamp(max(permIce, seasonalFrost * 0.8), 0.0, 1.0);
    return vec4(permIce, seasonalFrost, troughCut, iceMask);
  }
`;

export function patchMarsPolar(material, uniforms) {
  if (!material || material.userData.marsPolarPatched) return;
  const previous = material.onBeforeCompile;
  const previousKey = material.customProgramCacheKey?.() || '';
  material.onBeforeCompile = function (shader, renderer) {
    previous?.call(this, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vMarsLocalPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMarsLocalPos = position;');

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${MARS_POLAR_GLSL}`)
      .replace(
        '#include <map_fragment>',
        /* glsl */ `
        #include <map_fragment>
        vec4 marsPolarData = vec4(0.0);
        if (uMarsPolarEnabled > 0.5) {
          vec3 marsDir = normalize(vMarsLocalPos);
          marsPolarData = evaluateMarsPolar(marsDir, diffuseColor.rgb);
          float marsPerm = marsPolarData.x;
          float marsSeason = marsPolarData.y;
          float marsTrough = marsPolarData.z;

          // Realistic linear-space Martian albedos (polar ice bond albedo ~0.52–0.70,
          // never blinding 0.95 linear chalk).
          float microGrain = marsNoise3(marsDir * 68.0);
          vec3 permIceAlbedo = vec3(0.71, 0.68, 0.64) * (0.94 + 0.08 * microGrain);
          vec3 seasonalAlbedo = vec3(0.52, 0.47, 0.42) * (0.93 + 0.10 * microGrain);
          // Exposed layered reddish-brown dust walls along spiral troughs & Chasma Boreale.
          vec3 canyonBed = mix(diffuseColor.rgb * 0.48, vec3(0.16, 0.056, 0.025), 0.66);

          // Apply seasonal thin frost first so permanent layered canyons still read crisply.
          diffuseColor.rgb = mix(diffuseColor.rgb, seasonalAlbedo, marsSeason * 0.72);
          diffuseColor.rgb = mix(diffuseColor.rgb, permIceAlbedo, marsPerm * 0.78);
          diffuseColor.rgb = mix(diffuseColor.rgb, canyonBed, marsTrough * (0.86 - marsSeason * 0.34));
        }
        `,
      );

    if (shader.fragmentShader.includes('#include <roughnessmap_fragment>')) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <roughnessmap_fragment>',
        /* glsl */ `
        #include <roughnessmap_fragment>
        if (uMarsPolarEnabled > 0.5) {
          float marsIceGloss = clamp(marsPolarData.x * 0.78 + marsPolarData.y * 0.42, 0.0, 1.0);
          roughnessFactor = mix(roughnessFactor, 0.74, marsIceGloss);
        }
        `,
      );
    }

    if (shader.fragmentShader.includes('#include <lights_fragment_end>')) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <lights_fragment_end>',
        /* glsl */ `
        #include <lights_fragment_end>
        if (uMarsPolarEnabled > 0.5) {
          // Attenuate excess ambient lift on unlit polar winter frost so polar night stays dark
          // rather than glowing as a flat grey disc under scene ambient light.
          float marsSunCos = dot(normalize(vMarsLocalPos), normalize(uMarsSunLocal));
          float marsPolarNight = 1.0 - smoothstep(-0.14, 0.04, marsSunCos);
          float marsFrostLift = clamp(marsPolarData.y * 0.85 + marsPolarData.x * 0.62, 0.0, 1.0);
          reflectedLight.indirectDiffuse *= mix(1.0, 0.24, marsPolarNight * marsFrostLift);
        }
        `,
      );
    }
  };
  material.customProgramCacheKey = () => `${previousKey}-mars-polar-v1`;
  material.userData.marsPolarPatched = true;
  material.needsUpdate = true;
}
