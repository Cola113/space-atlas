import * as THREE from 'three';
import { bodyModels } from './body-models.js';
import { createBodyGeometry } from './body-geometry.js';

// Shared orbital limb-scattering and surface aerial-perspective atmosphere engine for
// Solar System worlds with substantial or tenuous atmospheres (Earth, Venus, Titan,
// Pluto, Triton, Jupiter, Saturn, Uranus, Neptune). Mars uses its dedicated seasonal
// weather & dust-storm module (mars-atmosphere.js).
//
// Shared between the solar-system overview (main.js / dynamics.js) and landing skies
// (SurfaceSky.js) so every body carries one consistent oblate silhouette, limb haze,
// and backlit eclipse-ring optics across both views.
//
// Physical & observational grounding (limitations documented in BODY_MODELS.md):
// - Every limb shell inherits the body's measured PCK00011 semi-axis oblateness from
//   bodyModels (e.g. Earth 0.99665, Jupiter 0.9351, Saturn 0.9020, Uranus 0.9771,
//   Neptune 0.9829) and raymarches in ellipsoid-normalized coordinates.
// - Optical scattering combines a lower aerosol/cloud-top scale height, an upper
//   Rayleigh/stratospheric scale height, optional Cassini-style detached upper haze
//   (Titan), optional New Horizons concentric haze strata (Pluto / Triton), and
//   grazing solar-path extinction + backlit refracted eclipse rings (notably Earth's
//   copper-crimson lunar-eclipse ring and Venus's super-refracting crescent horns).
// - Limb envelope heights and scattering brightness are display-scaled so delicate
//   atmospheres remain legible at planetary framing without brightening dark nightsides.

export const PLANETARY_ATMOSPHERE_PROFILES = Object.freeze({
  earth: Object.freeze({
    outerRadius: 1.056,
    hLow: 0.0098,
    hHigh: 0.0235,
    lowerColor: Object.freeze([0.56, 0.80, 1.0]),
    upperColor: Object.freeze([0.13, 0.44, 0.98]),
    lowerG: 0.52,
    upperG: 0.58,
    lowerWeight: 1.50,
    upperWeight: 1.32,
    sunsetExtinction: Object.freeze([0.15, 0.62, 1.58]),
    viewExtinction: Object.freeze([0.16, 0.34, 0.64]),
    twilightColor: Object.freeze([0.98, 0.36, 0.10]),
    twilightWeight: 0.96,
    refractionDepth: 0.018,
    backlitBoost: 0.72,
    eclipseRingStrength: 2.05,
    eclipseRingColor: Object.freeze([1.22, 0.22, 0.035]),
    eclipseRingAlt: 0.0085,
    eclipseRingWidth: 0.0115,
    detachedStrength: 0.0,
    detachedAlt: 0.045,
    detachedWidth: 0.009,
    detachedColor: Object.freeze([0.22, 0.56, 1.0]),
    strataAmp: 0.0,
    strataFreq: 0.0,
    strength: 1.15,
    diskBase: 0.22,
    rolloff: 0.46,
    surfaceAerial: Object.freeze({
      dayColor: Object.freeze([0.34, 0.66, 1.0]),
      rimColor: Object.freeze([0.56, 0.82, 1.0]),
      twilightColor: Object.freeze([0.96, 0.42, 0.16]),
      veilStrength: 0.28,
      twilightStrength: 0.22,
      airmassK: 0.22,
    }),
  }),

  titan: Object.freeze({
    // Low gravity (1.35 m/s^2) gives Titan an extraordinarily extended nitrogen-methane
    // atmosphere (~500 km): thick orange tholin main haze + Cassini's iconic detached
    // blue upper photochemical haze layer hovering cleanly above the orange deck.
    outerRadius: 1.096,
    hLow: 0.0235,
    hHigh: 0.042,
    lowerColor: Object.freeze([0.96, 0.54, 0.14]),
    upperColor: Object.freeze([0.84, 0.46, 0.16]),
    lowerG: 0.68,
    upperG: 0.72,
    lowerWeight: 1.72,
    upperWeight: 0.86,
    sunsetExtinction: Object.freeze([0.14, 0.42, 0.96]),
    viewExtinction: Object.freeze([0.18, 0.40, 0.78]),
    twilightColor: Object.freeze([0.96, 0.42, 0.10]),
    twilightWeight: 0.95,
    refractionDepth: 0.022,
    backlitBoost: 1.75,
    eclipseRingStrength: 0.95,
    eclipseRingColor: Object.freeze([1.08, 0.48, 0.10]),
    eclipseRingAlt: 0.015,
    eclipseRingWidth: 0.016,
    detachedStrength: 1.18,
    detachedAlt: 0.046,
    detachedWidth: 0.0118,
    detachedColor: Object.freeze([0.18, 0.54, 1.04]),
    strataAmp: 0.0,
    strataFreq: 0.0,
    strength: 1.16,
    diskBase: 0.28,
    rolloff: 0.46,
    surfaceAerial: Object.freeze({
      dayColor: Object.freeze([0.86, 0.52, 0.18]),
      rimColor: Object.freeze([0.98, 0.64, 0.24]),
      twilightColor: Object.freeze([0.92, 0.40, 0.12]),
      veilStrength: 0.34,
      twilightStrength: 0.24,
      airmassK: 0.28,
    }),
  }),

  pluto: Object.freeze({
    // New Horizons revealed an expansive (~200+ km) electric-blue nitrogen-methane
    // tholin haze with concentric strata glowing vividly in backlit crescent geometry.
    outerRadius: 1.082,
    hLow: 0.0145,
    hHigh: 0.0325,
    lowerColor: Object.freeze([0.36, 0.70, 1.02]),
    upperColor: Object.freeze([0.15, 0.48, 0.98]),
    lowerG: 0.74,
    upperG: 0.78,
    lowerWeight: 1.32,
    upperWeight: 1.18,
    sunsetExtinction: Object.freeze([0.22, 0.18, 0.14]),
    viewExtinction: Object.freeze([0.10, 0.14, 0.22]),
    twilightColor: Object.freeze([0.26, 0.62, 1.04]),
    twilightWeight: 0.90,
    refractionDepth: 0.018,
    backlitBoost: 2.55,
    eclipseRingStrength: 1.45,
    eclipseRingColor: Object.freeze([0.28, 0.70, 1.08]),
    eclipseRingAlt: 0.012,
    eclipseRingWidth: 0.016,
    detachedStrength: 0.0,
    detachedAlt: 0.045,
    detachedWidth: 0.009,
    detachedColor: Object.freeze([0.26, 0.66, 1.0]),
    strataAmp: 0.26,
    strataFreq: 245.0,
    strength: 0.88,
    diskBase: 0.12,
    rolloff: 0.40,
  }),

  triton: Object.freeze({
    // Voyager 2 detected a delicate ~14 microbar nitrogen atmosphere with pale icy-blue
    // low haze layers; kept noticeably subtler and tighter than Pluto's taller tholin halo.
    outerRadius: 1.052,
    hLow: 0.0105,
    hHigh: 0.022,
    lowerColor: Object.freeze([0.52, 0.80, 0.98]),
    upperColor: Object.freeze([0.24, 0.56, 0.94]),
    lowerG: 0.70,
    upperG: 0.74,
    lowerWeight: 1.05,
    upperWeight: 0.85,
    sunsetExtinction: Object.freeze([0.18, 0.16, 0.14]),
    viewExtinction: Object.freeze([0.08, 0.12, 0.18]),
    twilightColor: Object.freeze([0.38, 0.70, 0.98]),
    twilightWeight: 0.72,
    refractionDepth: 0.014,
    backlitBoost: 2.05,
    eclipseRingStrength: 0.85,
    eclipseRingColor: Object.freeze([0.44, 0.76, 1.02]),
    eclipseRingAlt: 0.009,
    eclipseRingWidth: 0.012,
    detachedStrength: 0.0,
    detachedAlt: 0.032,
    detachedWidth: 0.008,
    detachedColor: Object.freeze([0.44, 0.76, 1.0]),
    strataAmp: 0.14,
    strataFreq: 310.0,
    strength: 0.58,
    diskBase: 0.10,
    rolloff: 0.38,
  }),

  venus: Object.freeze({
    // Dense CO2 + sulfuric-acid upper haze: champagne-ivory dayside cloud limb topped by
    // a faint pale-cyan mesospheric whisper, wrapping past the geometric terminator into
    // extended crescent horns and a glowing golden-ivory aureole when backlit.
    outerRadius: 1.054,
    hLow: 0.0135,
    hHigh: 0.0255,
    lowerColor: Object.freeze([0.98, 0.84, 0.54]),
    upperColor: Object.freeze([0.76, 0.84, 0.94]),
    lowerG: 0.74,
    upperG: 0.68,
    lowerWeight: 1.55,
    upperWeight: 0.65,
    sunsetExtinction: Object.freeze([0.12, 0.34, 0.78]),
    viewExtinction: Object.freeze([0.14, 0.28, 0.56]),
    twilightColor: Object.freeze([0.98, 0.66, 0.28]),
    twilightWeight: 0.95,
    refractionDepth: 0.024,
    backlitBoost: 2.25,
    eclipseRingStrength: 1.45,
    eclipseRingColor: Object.freeze([1.06, 0.78, 0.34]),
    eclipseRingAlt: 0.0095,
    eclipseRingWidth: 0.012,
    detachedStrength: 0.0,
    detachedAlt: 0.036,
    detachedWidth: 0.008,
    detachedColor: Object.freeze([0.96, 0.84, 0.56]),
    strataAmp: 0.0,
    strataFreq: 0.0,
    strength: 0.92,
    diskBase: 0.22,
    rolloff: 0.44,
  }),

  jupiter: Object.freeze({
    // Oblate (c/a = 0.9351) hydrogen-helium limb: subtle creamy ammonia upper troposphere
    // with a delicate JunoCam pale sapphire-cyan stratospheric Rayleigh fringe.
    outerRadius: 1.036,
    hLow: 0.0082,
    hHigh: 0.0168,
    lowerColor: Object.freeze([0.94, 0.84, 0.66]),
    upperColor: Object.freeze([0.34, 0.60, 0.94]),
    lowerG: 0.52,
    upperG: 0.60,
    lowerWeight: 1.15,
    upperWeight: 0.92,
    sunsetExtinction: Object.freeze([0.16, 0.34, 0.68]),
    viewExtinction: Object.freeze([0.12, 0.22, 0.38]),
    twilightColor: Object.freeze([0.82, 0.54, 0.30]),
    twilightWeight: 0.55,
    refractionDepth: 0.012,
    backlitBoost: 1.38,
    eclipseRingStrength: 0.62,
    eclipseRingColor: Object.freeze([0.96, 0.70, 0.38]),
    eclipseRingAlt: 0.006,
    eclipseRingWidth: 0.008,
    detachedStrength: 0.0,
    detachedAlt: 0.024,
    detachedWidth: 0.006,
    detachedColor: Object.freeze([0.4, 0.64, 0.94]),
    strataAmp: 0.0,
    strataFreq: 0.0,
    strength: 0.64,
    diskBase: 0.16,
    rolloff: 0.40,
  }),

  saturn: Object.freeze({
    // Strongly oblate (c/a = 0.9020) golden limb haze staying cleanly inside the D ring
    // inner edge (1.110 R_Saturn): honey-gold lower haze + pale cyan-teal upper stratosphere,
    // glowing warm amber-gold in Cassini backlit silhouettes.
    outerRadius: 1.040,
    hLow: 0.0095,
    hHigh: 0.0185,
    lowerColor: Object.freeze([0.96, 0.84, 0.54]),
    upperColor: Object.freeze([0.36, 0.68, 0.90]),
    lowerG: 0.56,
    upperG: 0.62,
    lowerWeight: 1.25,
    upperWeight: 0.85,
    sunsetExtinction: Object.freeze([0.14, 0.32, 0.72]),
    viewExtinction: Object.freeze([0.12, 0.24, 0.44]),
    twilightColor: Object.freeze([0.94, 0.68, 0.30]),
    twilightWeight: 0.62,
    refractionDepth: 0.013,
    backlitBoost: 1.60,
    eclipseRingStrength: 0.78,
    eclipseRingColor: Object.freeze([1.02, 0.76, 0.36]),
    eclipseRingAlt: 0.007,
    eclipseRingWidth: 0.009,
    detachedStrength: 0.0,
    detachedAlt: 0.026,
    detachedWidth: 0.006,
    detachedColor: Object.freeze([0.42, 0.72, 0.90]),
    strataAmp: 0.0,
    strataFreq: 0.0,
    strength: 0.70,
    diskBase: 0.18,
    rolloff: 0.42,
  }),

  uranus: Object.freeze({
    // Oblate (c/a = 0.9771) pale aqua-cyan / glacial-mint methane-Rayleigh limb.
    outerRadius: 1.046,
    hLow: 0.011,
    hHigh: 0.022,
    lowerColor: Object.freeze([0.52, 0.88, 0.90]),
    upperColor: Object.freeze([0.26, 0.72, 0.94]),
    lowerG: 0.54,
    upperG: 0.60,
    lowerWeight: 1.22,
    upperWeight: 1.02,
    sunsetExtinction: Object.freeze([0.34, 0.16, 0.14]),
    viewExtinction: Object.freeze([0.18, 0.12, 0.14]),
    twilightColor: Object.freeze([0.38, 0.82, 0.94]),
    twilightWeight: 0.55,
    refractionDepth: 0.013,
    backlitBoost: 1.48,
    eclipseRingStrength: 0.62,
    eclipseRingColor: Object.freeze([0.42, 0.86, 0.96]),
    eclipseRingAlt: 0.008,
    eclipseRingWidth: 0.010,
    detachedStrength: 0.0,
    detachedAlt: 0.030,
    detachedWidth: 0.007,
    detachedColor: Object.freeze([0.36, 0.80, 0.94]),
    strataAmp: 0.0,
    strataFreq: 0.0,
    strength: 0.78,
    diskBase: 0.18,
    rolloff: 0.40,
  }),

  neptune: Object.freeze({
    // Oblate (c/a = 0.9829) deep azure-cobalt / electric-sapphire methane-Rayleigh limb.
    outerRadius: 1.048,
    hLow: 0.0115,
    hHigh: 0.023,
    lowerColor: Object.freeze([0.24, 0.56, 1.0]),
    upperColor: Object.freeze([0.14, 0.40, 0.98]),
    lowerG: 0.56,
    upperG: 0.64,
    lowerWeight: 1.32,
    upperWeight: 1.15,
    sunsetExtinction: Object.freeze([0.42, 0.20, 0.12]),
    viewExtinction: Object.freeze([0.22, 0.14, 0.12]),
    twilightColor: Object.freeze([0.22, 0.54, 1.0]),
    twilightWeight: 0.62,
    refractionDepth: 0.014,
    backlitBoost: 1.62,
    eclipseRingStrength: 0.76,
    eclipseRingColor: Object.freeze([0.26, 0.62, 1.06]),
    eclipseRingAlt: 0.008,
    eclipseRingWidth: 0.010,
    detachedStrength: 0.0,
    detachedAlt: 0.030,
    detachedWidth: 0.007,
    detachedColor: Object.freeze([0.22, 0.56, 1.0]),
    strataAmp: 0.0,
    strataFreq: 0.0,
    strength: 0.88,
    diskBase: 0.18,
    rolloff: 0.42,
  }),
});

export function hasPlanetaryAtmosphere(bodyId) {
  return Object.prototype.hasOwnProperty.call(PLANETARY_ATMOSPHERE_PROFILES, bodyId);
}

export function planetaryAtmosphereProfile(bodyId) {
  return PLANETARY_ATMOSPHERE_PROFILES[bodyId] || null;
}

export function createPlanetaryAtmosphereUniforms(bodyId) {
  const profile = planetaryAtmosphereProfile(bodyId);
  if (!profile) throw new Error(`Unknown planetary atmosphere profile: ${bodyId}`);
  const polarRatio = bodyModels[bodyId]?.shape?.[1] ?? 1.0;
  return {
    uAtmoSunLocal: { value: new THREE.Vector3(1, 0, 0) },
    uAtmoCamLocal: { value: new THREE.Vector3(0, 0, 4) },
    uAtmoPolarRatio: { value: polarRatio },
    uAtmoOuterRadius: { value: profile.outerRadius },
    uAtmoHLow: { value: profile.hLow },
    uAtmoHHigh: { value: profile.hHigh },
    uAtmoLowerColor: { value: new THREE.Vector3(...profile.lowerColor) },
    uAtmoUpperColor: { value: new THREE.Vector3(...profile.upperColor) },
    uAtmoLowerG: { value: profile.lowerG },
    uAtmoUpperG: { value: profile.upperG },
    uAtmoLowerWeight: { value: profile.lowerWeight },
    uAtmoUpperWeight: { value: profile.upperWeight },
    uAtmoSunsetExt: { value: new THREE.Vector3(...profile.sunsetExtinction) },
    uAtmoViewExt: { value: new THREE.Vector3(...profile.viewExtinction) },
    uAtmoTwilightColor: { value: new THREE.Vector3(...profile.twilightColor) },
    uAtmoTwilightWeight: { value: profile.twilightWeight },
    uAtmoRefractionDepth: { value: profile.refractionDepth },
    uAtmoBacklitBoost: { value: profile.backlitBoost },
    uAtmoEclipseRingStrength: { value: profile.eclipseRingStrength },
    uAtmoEclipseRingColor: { value: new THREE.Vector3(...profile.eclipseRingColor) },
    uAtmoEclipseRingAlt: { value: profile.eclipseRingAlt },
    uAtmoEclipseRingWidth: { value: profile.eclipseRingWidth },
    uAtmoDetachedStrength: { value: profile.detachedStrength },
    uAtmoDetachedAlt: { value: profile.detachedAlt },
    uAtmoDetachedWidth: { value: profile.detachedWidth },
    uAtmoDetachedColor: { value: new THREE.Vector3(...profile.detachedColor) },
    uAtmoStrataAmp: { value: profile.strataAmp },
    uAtmoStrataFreq: { value: profile.strataFreq },
    uAtmoStrength: { value: profile.strength },
    uAtmoDiskBase: { value: profile.diskBase },
    uAtmoRolloff: { value: profile.rolloff },
  };
}

const PLANET_LIMB_VERT = /* glsl */ `
  varying vec3 vLocalPos;
  void main() {
    vLocalPos = position;
    vec3 transformed = position;
    #include <project_vertex>
  }
`;

const PLANET_LIMB_FRAG = /* glsl */ `
  uniform vec3 uAtmoSunLocal;
  uniform vec3 uAtmoCamLocal;
  uniform float uAtmoPolarRatio;
  uniform float uAtmoOuterRadius;
  uniform float uAtmoHLow;
  uniform float uAtmoHHigh;
  uniform vec3 uAtmoLowerColor;
  uniform vec3 uAtmoUpperColor;
  uniform float uAtmoLowerG;
  uniform float uAtmoUpperG;
  uniform float uAtmoLowerWeight;
  uniform float uAtmoUpperWeight;
  uniform vec3 uAtmoSunsetExt;
  uniform vec3 uAtmoViewExt;
  uniform vec3 uAtmoTwilightColor;
  uniform float uAtmoTwilightWeight;
  uniform float uAtmoRefractionDepth;
  uniform float uAtmoBacklitBoost;
  uniform float uAtmoEclipseRingStrength;
  uniform vec3 uAtmoEclipseRingColor;
  uniform float uAtmoEclipseRingAlt;
  uniform float uAtmoEclipseRingWidth;
  uniform float uAtmoDetachedStrength;
  uniform float uAtmoDetachedAlt;
  uniform float uAtmoDetachedWidth;
  uniform vec3 uAtmoDetachedColor;
  uniform float uAtmoStrataAmp;
  uniform float uAtmoStrataFreq;
  uniform float uAtmoStrength;
  uniform float uAtmoDiskBase;
  uniform float uAtmoRolloff;
  varying vec3 vLocalPos;

  float atmoHgPhase(float cosTheta, float g) {
    float g2 = g * g;
    return (1.0 - g2) / max(0.03, pow(1.0 + g2 - 2.0 * g * cosTheta, 1.5));
  }

  vec2 atmoRaySphere(vec3 ro, vec3 rd, float R) {
    float b = dot(ro, rd);
    float c = dot(ro, ro) - R * R;
    float disc = b * b - c;
    if (disc < 0.0) return vec2(1e9, -1e9);
    float s = sqrt(disc);
    return vec2(-b - s, -b + s);
  }

  void main() {
    #include <logdepthbuf_fragment>
    if (uAtmoStrength <= 0.005) discard;

    // Normalize oblate body into exact unit-sphere space (R = 1.0) so limb height and
    // shadow-cylinder grazing tests honour measured polar flattening exactly.
    vec3 invShape = vec3(1.0, 1.0 / uAtmoPolarRatio, 1.0);
    vec3 ro = uAtmoCamLocal * invShape;
    vec3 pBack = vLocalPos * invShape;
    vec3 rd = normalize(pBack - ro);
    vec3 sunDir = normalize(uAtmoSunLocal * invShape);

    float R_ATMO = uAtmoOuterRadius;
    vec2 atmoHit = atmoRaySphere(ro, rd, R_ATMO);
    if (atmoHit.y <= 0.0) discard;

    float tStart = max(0.0, atmoHit.x);
    float tEnd = atmoHit.y;

    // Slight analytical surface inset (0.996) eliminates 1px polygon-facet seams;
    // hardware depthTest masks interior pixels behind the opaque planet globe.
    vec2 planetHit = atmoRaySphere(ro, rd, 0.996);
    float tClosest = -dot(ro, rd);
    float b = length(ro + rd * tClosest);
    bool hitsSurface = planetHit.x > 0.0 && planetHit.x < tEnd;
    if (hitsSurface) {
      tEnd = planetHit.x;
    }
    float segLen = tEnd - tStart;
    if (segLen <= 1e-5) discard;

    float cosTheta = dot(rd, sunDir);
    float phaseRayleigh = 0.75 * (1.0 + cosTheta * cosTheta);
    float phaseLow = 0.52 + 0.48 * clamp(atmoHgPhase(cosTheta, uAtmoLowerG), 0.0, 5.2);
    float phaseHigh = phaseRayleigh * 0.72 + clamp(atmoHgPhase(cosTheta, uAtmoUpperG), 0.0, 6.5) * 0.34;
    float backlit = smoothstep(0.35, 0.985, cosTheta);

    float outerSpan = max(R_ATMO - 1.0, 0.015);
    float fadeStart = outerSpan * 0.56;

    const int STEPS = 10;
    float dt = segLen / float(STEPS);
    vec3 accum = vec3(0.0);
    float optLow = 0.0;
    float optHigh = 0.0;

    for (int i = 0; i < STEPS; i++) {
      float t = tStart + (float(i) + 0.5) * dt;
      vec3 pos = ro + rd * t;
      float r = length(pos);
      float alt = max(0.0, r - 1.0);
      float outerFade = 1.0 - smoothstep(fadeStart, outerSpan, alt);

      float rhoLow = exp(-alt / uAtmoHLow) * outerFade;
      float rhoHigh = exp(-alt / uAtmoHHigh) * outerFade;

      vec3 up = pos / max(r, 1e-5);
      float sunDot = dot(up, sunDir);
      float sinAngle = sqrt(max(0.0, 1.0 - sunDot * sunDot));
      float rayMinR = sunDot >= 0.0 ? r : r * sinAngle;
      float shadowTrans = smoothstep(1.0 - uAtmoRefractionDepth, 1.008, rayMinR);

      float sunAir = clamp(1.0 / (max(sunDot, 0.0) + 0.13), 0.8, 8.5);
      // Chapman-like tangent airmass boost along grazing twilight / eclipse rays:
      // sunlight passing horizontally through the lower limb loses short wavelengths strongly,
      // reddening Earth's refracted lunar-eclipse ring without washing out normal dayside blue.
      float minAlt = max(0.0, rayMinR - 1.0);
      float grazingWeight = 1.0 - smoothstep(-0.02, 0.24, sunDot);
      float tangentAir = grazingWeight * 19.0 * exp(-minAlt / (uAtmoHHigh * 0.95));
      float totalSunAir = sunAir * exp(-alt / (uAtmoHHigh * 1.15)) + tangentAir;
      vec3 sunTrans = exp(-uAtmoSunsetExt * (totalSunAir * 0.135));

      optLow += rhoLow * dt;
      optHigh += rhoHigh * dt;
      vec3 viewTrans = exp(-uAtmoViewExt * (optLow * 0.95 + optHigh * 0.55));

      vec3 scatterLow = uAtmoLowerColor * rhoLow * phaseLow * uAtmoLowerWeight;
      vec3 scatterHigh = uAtmoUpperColor * rhoHigh * phaseHigh * uAtmoUpperWeight;

      float twilightBand = exp(-pow((sunDot + 0.015) / 0.18, 2.0)) * shadowTrans;
      vec3 scatterTwilight = uAtmoTwilightColor * (rhoLow * 0.72 + rhoHigh * 0.28) * twilightBand * uAtmoTwilightWeight;

      accum += (scatterLow + scatterHigh + scatterTwilight) * sunTrans * viewTrans * shadowTrans * dt;
    }

    // Concentric haze strata modulation (Pluto / Triton New Horizons backlit bands),
    // evaluated smoothly at tangent impact parameter b for zero step-aliasing.
    if (uAtmoStrataAmp > 0.001 && b > 0.998) {
      float limbAlt = max(0.0, b - 1.0);
      float strataEnv = exp(-limbAlt / max(uAtmoHHigh * 1.25, 0.015));
      float wave = 0.5 + 0.5 * sin(limbAlt * uAtmoStrataFreq);
      float fineWave = 0.5 + 0.5 * sin(limbAlt * uAtmoStrataFreq * 2.15 + 1.3);
      float strataMod = 1.0 + uAtmoStrataAmp * ((wave * 0.72 + fineWave * 0.28) - 0.35) * strataEnv;
      accum *= strataMod;
    }

    // Closest-approach midpoint geometry for crisp, alias-free detached haze & backlit eclipse rings.
    float tMid = clamp(tClosest, tStart, tEnd);
    vec3 posMid = ro + rd * tMid;
    float rMid = length(posMid);
    vec3 upMid = posMid / max(rMid, 1e-5);
    float sunDotMid = dot(upMid, sunDir);
    float sinMid = sqrt(max(0.0, 1.0 - sunDotMid * sunDotMid));
    float rayMinMid = sunDotMid >= 0.0 ? rMid : rMid * sinMid;
    float limbGate = smoothstep(0.995, 1.003, b);

    // 1. Detached photochemical upper haze layer (Cassini Titan blue ring hovering above orange haze).
    if (uAtmoDetachedStrength > 0.001) {
      float rDet = 1.0 + uAtmoDetachedAlt;
      float delta = (b - rDet) / max(uAtmoDetachedWidth, 0.002);
      // Softly peaked tangential shell preserves the characteristic trough above the orange haze
      // while reading as organic atmospheric mist rather than a hard geometric line.
      float shellPeak = exp(-delta * delta * (b < rDet ? 1.28 : 0.92));
      float detOuter = 1.0 - smoothstep(uAtmoDetachedAlt + uAtmoDetachedWidth * 2.5, outerSpan, max(0.0, b - 1.0));
      float detPhase = 0.65 + 0.35 * phaseRayleigh + backlit * 1.05;
      float detSun = smoothstep(1.0 - uAtmoRefractionDepth * 1.15, 1.014, rayMinMid);
      accum += uAtmoDetachedColor * shellPeak * detOuter * detSun * detPhase * uAtmoDetachedStrength * 0.32 * limbGate;
    }

    // 2. Backlit refracted atmospheric eclipse ring (Earth total lunar eclipse blood-red ring,
    //    Venus transit/crescent golden aureole, Pluto icy-blue backlit ring).
    vec3 eclipseContrib = vec3(0.0);
    if (uAtmoEclipseRingStrength > 0.001 && backlit > 0.001) {
      float ringAlt = max(0.0, b - 1.0);
      float ringProfile = exp(-pow((ringAlt - uAtmoEclipseRingAlt) / max(uAtmoEclipseRingWidth, 0.003), 2.0));
      float ringFade = 1.0 - smoothstep(uAtmoEclipseRingAlt + uAtmoEclipseRingWidth * 2.4, outerSpan, ringAlt);
      // Peak smoothly at deep backlit / eclipse geometry (cosTheta > 0.72 -> totality near 1.0).
      float deepBacklit = smoothstep(0.68, 0.992, cosTheta);
      float ringShadow = smoothstep(1.0 - uAtmoRefractionDepth * 1.25, 1.006, rayMinMid);
      // Suppress residual blue-white direct scatter at deep eclipse totality so refracted crimson/amber stays vivid.
      float eclipseDamp = clamp(deepBacklit * smoothstep(1.1, 1.8, uAtmoEclipseRingStrength) * 0.72, 0.0, 0.72);
      accum *= (1.0 - eclipseDamp * exp(-ringAlt / max(uAtmoHHigh * 1.2, 0.015)));
      eclipseContrib = uAtmoEclipseRingColor * ringProfile * ringFade * pow(backlit, 1.55) * ringShadow * uAtmoEclipseRingStrength * 0.64 * limbGate;
    }

    float diskAtten = mix(uAtmoDiskBase, 1.0, smoothstep(0.994, 1.001, b));
    float ringBoost = mix(1.0, 1.0 + backlit * uAtmoBacklitBoost, smoothstep(0.995, 1.002, b));

    vec3 color = (accum * ringBoost + eclipseContrib) * diskAtten * 1.28 * uAtmoStrength;
    // Hue-preserving luminance soft roll-off prevents saturated crimson/amber/sapphire rings
    // from desaturating toward flat white under NoToneMapping / ACES exposure.
    float lum = max(color.r, max(color.g, color.b));
    color *= 1.0 / (1.0 + lum * uAtmoRolloff);
    float alpha = clamp(max(color.r, max(color.g, color.b)) * 1.45, 0.0, 0.96);
    if (alpha <= 0.002) discard;

    gl_FragColor = vec4(color, alpha);
    #include <colorspace_fragment>
  }
`;

/**
 * Create an oblate analytical raymarched planetary limb-atmosphere shell.
 * Tracks camera (and optional world-space Sun direction) automatically in mesh-local
 * coordinates via onBeforeRender so both the solar-system overview and landing skies
 * stay synchronized without extra per-frame plumbing.
 */
export function createPlanetaryAtmosphereShell({
  bodyId,
  uniforms = createPlanetaryAtmosphereUniforms(bodyId),
  sunWorld = null,
  detailed = true,
  configureMaterial = null,
} = {}) {
  const profile = planetaryAtmosphereProfile(bodyId);
  if (!profile) throw new Error(`Unknown planetary atmosphere profile: ${bodyId}`);

  const baseSphere = new THREE.SphereGeometry(1, detailed ? 72 : 36, detailed ? 48 : 24);
  const geometry = createBodyGeometry(bodyModels[bodyId] || {}, baseSphere);
  geometry.scale(profile.outerRadius, profile.outerRadius, profile.outerRadius);
  baseSphere.dispose();

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: PLANET_LIMB_VERT,
    fragmentShader: PLANET_LIMB_FRAG,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    side: THREE.BackSide,
  });
  configureMaterial?.(material);

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = `${bodyId}-atmosphere-limb`;
  mesh.raycast = () => {};
  mesh.renderOrder = 2;

  const invMat = new THREE.Matrix4();
  mesh.onBeforeRender = (_renderer, _scene, camera) => {
    mesh.updateMatrixWorld(false);
    invMat.copy(mesh.matrixWorld).invert();
    uniforms.uAtmoCamLocal.value.copy(camera.position).applyMatrix4(invMat);
    if (sunWorld) {
      uniforms.uAtmoSunLocal.value.copy(sunWorld).transformDirection(invMat).normalize();
    }
  };

  return { mesh, material, uniforms, profile };
}

/**
 * Create uniform bag for surface aerial-perspective scattering (Earth & Titan).
 */
export function createSurfaceAerialUniforms(bodyId) {
  const profile = planetaryAtmosphereProfile(bodyId);
  const aerial = profile?.surfaceAerial;
  if (!aerial) return null;
  return {
    uSurfAtmoSunLocal: { value: new THREE.Vector3(1, 0, 0) },
    uSurfAtmoStrength: { value: 1.0 },
    uSurfAtmoDayColor: { value: new THREE.Vector3(...aerial.dayColor) },
    uSurfAtmoRimColor: { value: new THREE.Vector3(...aerial.rimColor) },
    uSurfAtmoTwilightColor: { value: new THREE.Vector3(...aerial.twilightColor) },
    uSurfAtmoVeil: { value: aerial.veilStrength },
    uSurfAtmoTwilight: { value: aerial.twilightStrength },
    uSurfAtmoAirmassK: { value: aerial.airmassK },
  };
}

/**
 * Patch a planet globe material (Standard in overview, Lambert in landing skies) with
 * subtle sunlit aerial-perspective limb scattering and oblique terminator twilight blush.
 * Strictly sun-gated so night hemispheres (and Earth city lights) remain clean and dark.
 * Chains safely after patchEarthNightMaterial, attachEarthSurface, bindPhysicalSun,
 * and before bindTitanGlint (#include <opaque_fragment>).
 */
export function patchPlanetarySurfaceAtmosphere(material, uniforms, tag = 'planetary') {
  if (!material || !uniforms || material.userData.planetarySurfaceAtmoPatched) return;
  const previous = material.onBeforeCompile;
  const previousKey = material.customProgramCacheKey?.() || '';
  material.onBeforeCompile = function (shader, renderer) {
    previous?.call(this, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uSurfAtmoSunLocal;
        varying vec3 vSurfAtmoLocalPos;
        varying vec3 vSurfAtmoViewNormal;
        varying vec3 vSurfAtmoViewDir;
        varying vec3 vSurfAtmoSunView;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vSurfAtmoLocalPos = position;
        vSurfAtmoViewNormal = normalize(normalMatrix * normal);
        vSurfAtmoSunView = normalize(mat3(modelViewMatrix) * uSurfAtmoSunLocal);`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vSurfAtmoViewDir = normalize(-mvPosition.xyz);`,
      );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      `#include <common>
      uniform vec3 uSurfAtmoSunLocal;
      uniform float uSurfAtmoStrength;
      uniform vec3 uSurfAtmoDayColor;
      uniform vec3 uSurfAtmoRimColor;
      uniform vec3 uSurfAtmoTwilightColor;
      uniform float uSurfAtmoVeil;
      uniform float uSurfAtmoTwilight;
      uniform float uSurfAtmoAirmassK;
      varying vec3 vSurfAtmoLocalPos;
      varying vec3 vSurfAtmoViewNormal;
      varying vec3 vSurfAtmoViewDir;
      varying vec3 vSurfAtmoSunView;`,
    );

    if (shader.fragmentShader.includes('#include <lights_fragment_end>')) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <lights_fragment_end>',
        /* glsl */ `
        #include <lights_fragment_end>
        if (uSurfAtmoStrength > 0.01) {
          vec3 saN = normalize(vSurfAtmoViewNormal);
          vec3 saV = normalize(vSurfAtmoViewDir);
          vec3 saDir = normalize(vSurfAtmoLocalPos);
          vec3 saSunLocal = normalize(uSurfAtmoSunLocal);
          float muView = clamp(dot(saN, saV), 0.04, 1.0);
          float sunCos = dot(saDir, saSunLocal);
          float airmass = clamp(1.0 / (muView + 0.12) - 0.86, 0.0, 5.8);
          float limbFactor = 1.0 - exp(-airmass * uSurfAtmoAirmassK);
          float limbPower = pow(1.0 - muView, 2.35);

          float cosPhase = dot(-saV, normalize(vSurfAtmoSunView));
          float fwdBoost = 1.0 + 0.72 * pow(max(0.0, cosPhase * 0.5 + 0.5), 3.0);

          // Sunlit aerial perspective softens limb contrast into the atmospheric hue.
          float dayGate = smoothstep(-0.06, 0.34, sunCos);
          vec3 veilCol = mix(uSurfAtmoDayColor, uSurfAtmoRimColor, limbFactor);
          float veil = limbFactor * dayGate * uSurfAtmoVeil * uSurfAtmoStrength;
          reflectedLight.directDiffuse = mix(reflectedLight.directDiffuse, veilCol * (0.74 + 0.26 * sunCos), veil * 0.38);
          reflectedLight.indirectDiffuse += veilCol * veil * (0.20 + 0.26 * limbPower) * fwdBoost;

          // Warm/tinted terminator blush concentrated toward oblique grazing limbs
          // (avoids an artificial vertical band across nadir terrain).
          float twilightBand = exp(-pow((sunCos - 0.03) / 0.18, 2.0)) * smoothstep(-0.12, 0.10, sunCos);
          float twilightAmt = twilightBand * (0.004 + 0.24 * limbPower) * fwdBoost * uSurfAtmoTwilight * uSurfAtmoStrength;
          reflectedLight.indirectDiffuse += uSurfAtmoTwilightColor * twilightAmt;
        }
        `,
      );
    }
  };
  material.customProgramCacheKey = () => `${previousKey}-surf-atmo-${tag}-v1`;
  material.userData.planetarySurfaceAtmoPatched = true;
  material.needsUpdate = true;
}
