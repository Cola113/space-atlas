import { Vector3 } from 'three';

// Jupiter-specific atmospheric weather, Juno circumpolar cyclone polygons, Great Red Spot
// anticyclonic swirl, and schematic night-side shallow ammonia-water lightning.
//
// Like saturn-weather.js, venus-weather.js, and neptune-weather.js, this module owns the
// globe's map_fragment outright (exiting generic gasMap) while leaving lights_fragment_begin
// completely untouched so Galilean moon shadow transits compose cleanly.
//
// Observational grounding:
// 1. Alternating zonal jets: fast prograde equatorial super-jet (~100-140 m/s within +-15 deg),
//    narrow alternating eastward/westward jets across belts and zones (Limaye 1986; Porco et al.
//    2003 Cassini; Tollefson et al. 2017 HST).
// 2. Great Red Spot (GRS): anchored at the catalogue texture position uv=(0.366, 0.383) (~22 deg S)
//    with bounded two-phase counter-clockwise anticyclonic rim circulation and turbulent
//    South Equatorial Belt wake immediately west (-u) of the spot.
// 3. Juno circumpolar cyclone polygons (Adriani et al. 2018, Nature 555, 216; JunoCam/JIRAM):
//    - North pole (> ~74 deg N): 1 central polar cyclone ringed by 8 circumpolar cyclones in a
//      slightly irregular octagon (ditetragon) near ~83 deg N, spinning counter-clockwise.
//    - South pole (< ~74 deg S): 1 central polar cyclone ringed by 5 circumpolar cyclones in a
//      pentagon near ~83.5 deg S, spinning clockwise.
//    Evaluated in Cartesian polar coordinates so the poles stay free of equirectangular pinching.
// 4. Night-side shallow ammonia-water lightning (Becker et al. 2020, Nature 584, 55; Juno SRU/MWR):
//    brief blue-white optical flashes scattered through cloud tops in mid-high latitude cyclonic
//    belts and polar margins, strictly gated to the unlit night hemisphere (zero daytime emission).
//
// All flow rates, vortex evolution, and lightning flash timing are schematic demonstration
// choices accelerated for display — not a weather forecast or dated observation.

export const JUPITER_STORM_DURATION = 18;
export const JUPITER_GRS_UV = Object.freeze([0.366, 0.383]);
export const JUPITER_NORTH_CYCLONE_COUNT = 8; // 8 circumpolar around 1 central
export const JUPITER_SOUTH_CYCLONE_COUNT = 5; // 5 circumpolar around 1 central
export const JUPITER_POLAR_MAP_URLS = Object.freeze({
  north: '/solar-system/textures/polar/jupiter-north-pole.webp',
  south: '/solar-system/textures/polar/jupiter-south-pole.webp',
});

export function createJupiterWeatherUniforms() {
  return {
    uJupiterTime: { value: 0 },
    uJupiterProgress: { value: -1 },
    uJupiterActivity: { value: 0 },
    uJupiterDetail: { value: 1 },
    uJupiterEnabled: { value: 1 },
    uJupiterLightningEnabled: { value: 1 },
    uJupiterSunLocal: { value: new Vector3(1, 0, 0) },
    uJupiterNorthPoleMap: { value: null },
    uJupiterSouthPoleMap: { value: null },
    uJupiterNorthPoleReady: { value: 0 },
    uJupiterSouthPoleReady: { value: 0 },
  };
}

const weather = /* glsl */ `
  uniform float uJupiterTime;
  uniform float uJupiterProgress;
  uniform float uJupiterActivity;
  uniform float uJupiterDetail;
  uniform float uJupiterEnabled;
  uniform float uJupiterLightningEnabled;
  uniform vec3 uJupiterSunLocal;
  uniform sampler2D uJupiterNorthPoleMap;
  uniform sampler2D uJupiterSouthPoleMap;
  uniform float uJupiterNorthPoleReady;
  uniform float uJupiterSouthPoleReady;
  varying vec3 vJupiterView;
  varying vec3 vJupiterNormal;
  varying vec3 vJupiterLocalPos;

  float jupHash(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }

  float jupNoise(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(jupHash(i), jupHash(i + vec3(1, 0, 0)), f.x),
          mix(jupHash(i + vec3(0, 1, 0)), jupHash(i + vec3(1, 1, 0)), f.x), f.y),
      mix(mix(jupHash(i + vec3(0, 0, 1)), jupHash(i + vec3(1, 0, 1)), f.x),
          mix(jupHash(i + vec3(0, 1, 1)), jupHash(i + vec3(1, 1, 1)), f.x), f.y),
      f.z
    ) * 2.0 - 1.0;
  }

  float jupCloud(vec3 p) {
    // Footprint-filtered fBM so distant views never sparkle.
    float fp = max(length(dFdx(p)), length(dFdy(p)));
    return 0.62 * jupNoise(p)
      + 0.27 * jupNoise(p * 2.09 + vec3(7.3, -4.1, 5.9)) * (1.0 - smoothstep(0.24, 0.96, fp * 2.09))
      + 0.11 * jupNoise(p * 4.21 + vec3(-5.2, 8.7, -3.4)) * (1.0 - smoothstep(0.24, 0.96, fp * 4.21));
  }

  // Derivative-free fBM for conditional/looped branches so ANGLE/FXC never has to
  // force-unroll screen-space derivatives across dynamic control flow.
  float jupFbm(vec3 p) {
    return 0.68 * jupNoise(p)
      + 0.32 * jupNoise(p * 2.09 + vec3(7.3, -4.1, 5.9));
  }

  float jupFbm3(vec3 p) {
    return 0.62 * jupNoise(p)
      + 0.27 * jupNoise(p * 2.09 + vec3(7.3, -4.1, 5.9))
      + 0.11 * jupNoise(p * 4.21 + vec3(-5.2, 8.7, -3.4));
  }

  vec3 jupSphere(vec2 uv) {
    float lon = uv.x * 6.2831853, lat = (uv.y - 0.5) * 3.14159265;
    return vec3(-cos(lon) * cos(lat), sin(lat), sin(lon) * cos(lat));
  }

  vec4 jupMap(sampler2D image, vec2 uv) {
    uv.y = clamp(uv.y, 0.002, 0.998);
    vec2 dx = dFdx(uv), dy = dFdy(uv);
    dx.x -= floor(dx.x + 0.5);
    dy.x -= floor(dy.x + 0.5);
    return textureGrad(image, uv, dx, dy);
  }

  vec2 jupRotate(vec2 p, float a) {
    float c = cos(a), s = sin(a);
    return mat2(c, -s, s, c) * p;
  }

  vec2 jupDelta(vec2 p, vec2 center) {
    vec2 d = p - center;
    d.x -= floor(d.x + 0.5);
    return d;
  }

  // Evaluate a single cyclonic vortex in Cartesian polar plane (zero UV pinch).
  // Returns vec3(coverage, spiralBright, darkEye).
  vec3 jupCycloneContribution(vec2 p, vec2 center, float radius, float spinSign, float time, float seed) {
    vec2 q = (p - center) / radius;
    float d2 = dot(q, q);
    if (d2 > 2.35) return vec3(0.0);
    float dist = sqrt(d2);
    float twist = spinSign * (3.15 * exp(-dist * 0.85) - time * 0.15);
    vec2 sVec = jupRotate(q, twist);
    float nBroad = jupFbm(vec3(sVec * vec2(2.6, 5.2) + vec2(seed, -seed * 0.7), dist * 2.2));
    float nFine  = jupFbm(vec3(sVec * 8.4 + vec2(seed * 1.7, seed * 0.6), 1.4));
    float armBand = pow(0.5 + 0.5 * sin((sVec.x * 3.8 + sVec.y * 2.8) + nBroad * 2.5), 1.25);
    float wall = smoothstep(0.10, 0.38, dist) * (1.0 - smoothstep(0.76, 1.38, dist + nBroad * 0.14));
    float eye = exp(-d2 * 11.0) * (0.84 + 0.16 * nFine);
    float bright = wall * (0.38 + 0.46 * armBand + 0.24 * (nFine * 0.5 + 0.5));
    float cover = (1.0 - smoothstep(0.84, 1.46, dist + nBroad * 0.12));
    return vec3(cover, bright, eye);
  }

  // Subtle un-ghosted cyclonic upper-cloud wisps over real JunoCam polar pixels.
  // Evaluated in the same right-handed polar-cap plane cRel as the polar texture so
  // wisps glide smoothly in the exact same cyclonic direction (CCW North, CW South).
  vec3 jupPolarFilamentDynamics(vec3 col, vec2 cRel, float rFrac, float isNorth, float spinSign, float time, float detail, float activity) {
    float activeAmt = detail * uJupiterEnabled;
    if (activeAmt < 0.01) return col;

    // Constant angular velocities (never multiplied by varying activity) so flow stays
    // strictly monotonic with zero reversal when storm enhancement fades.
    float baseSpin = 0.028;
    float omegaA = baseSpin + 0.028 * (1.0 - 0.45 * smoothstep(0.15, 0.92, rFrac));
    float omegaB = baseSpin + 0.044 * (1.0 - 0.50 * smoothstep(0.15, 0.92, rFrac));
    vec2 flowA = jupRotate(cRel, spinSign * time * omegaA);
    vec2 flowB = jupRotate(cRel, spinSign * time * omegaB);

    float swirl = jupFbm(vec3(flowA * 10.5 + vec2(isNorth * 4.3, -isNorth * 2.9), rFrac * 3.8 + time * 0.012));
    vec2 curled = jupRotate(flowB, -spinSign * swirl * 0.22);
    float fineGate = smoothstep(0.25, 0.85, detail);
    float wisp = jupFbm(vec3(curled * 24.0 + vec2(-isNorth * 6.1, isNorth * 3.7), 1.7 + rFrac * 6.0)) * fineGate;
    float crest = smoothstep(0.10, 0.74, wisp * 0.55 + swirl * 0.45);

    float env = (1.0 - smoothstep(0.62, 0.95, rFrac)) * activeAmt;
    float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
    float cloudMask = smoothstep(0.03, 0.24, luma);
    float sheenStrength = (0.040 + 0.048 * activity) * env * cloudMask;
    vec3 wispTint = isNorth > 0.5 ? vec3(0.86, 0.91, 0.96) : vec3(0.78, 0.90, 0.99);

    col *= 1.0 + (swirl * 0.026 + wisp * 0.022) * (0.65 + 0.70 * activity) * env;
    col = mix(col, max(col, wispTint * (luma * 1.26 + 0.025)), crest * sheenStrength);
    return col;
  }

  // Juno polar cyclone crystals:
  // Primary path: real NASA/JPL JunoCam azimuthal polar projection maps
  //   - North pole (PIA24237, 93% preserved observed pixels + masked label/center-gap restoration, 74N..90N)
  //   - South pole (PIA21641, pure geometric reprojection of real JunoCam mosaic, 65S..90S)
  // Evaluated strictly in 3D Cartesian polar coordinates (zero equirectangular pole pinch) with
  // single-sample rigid polar-cap rotation (zero two-phase cross-fade ghosting, zero radial
  // twisting) plus delicate un-ghosted cyclonic high-cloud filament circulation.
  // Fallback path: procedural 1+8 / 1+5 morphology while polar WebP maps finish loading.
  vec3 jupPolarRegion(vec3 baseCol, vec3 physical, float time, float detail, float activity) {
    float absY = abs(physical.y);
    // Engage only poleward of ~64 deg latitude so mid-latitude bands stay zero-cost.
    if (absY < 0.898) return baseCol;

    float isNorth = physical.y >= 0.0 ? 1.0 : 0.0;
    float spinSign = isNorth > 0.5 ? 1.0 : -1.0; // CCW in north, CW in south
    float colatDeg = degrees(acos(clamp(absY, 0.0, 1.0)));

    vec2 p = vec2(physical.x, physical.z);
    float r = length(p);
    vec2 dirXZ = p / max(r, 1e-6);
    // Slow continuous single-sample rigid rotation (~1.6 deg/s, 0 when dynamics disabled).
    float polarSpin = time * 0.028;

    // 1. Real NASA/JPL JunoCam North Pole map (PIA24237, colat 0..19.2 deg -> 70.8N..90N)
    if (isNorth > 0.5 && uJupiterNorthPoleReady > 0.5) {
      if (colatDeg >= 19.2) return baseCol;
      float rFrac = colatDeg / 19.2;
      // Right-handed top-down orientation (+X right, -Z top -> preserves real CCW swirl).
      vec2 cRel = vec2(dirXZ.x, -dirXZ.y) * (rFrac * 0.5);
      // Single crisp sample rotated continuously CCW (+polarSpin); zero double-image ghosting.
      vec2 rotUv = vec2(0.5) + jupRotate(cRel, polarSpin);
      vec3 rawNorth = texture2D(uJupiterNorthPoleMap, clamp(rotUv, 0.004, 0.996)).rgb;

      // Calibrate JunoCam linear albedo to preserve crisp cyclone contrast and rich blue-slate /
      // cream-ochre tones while remaining legible near Jupiter's grazing polar terminator.
      vec3 realNorth = pow(max(rawNorth, vec3(0.0001)), vec3(0.78)) * vec3(1.24, 1.22, 1.19);
      // Gentle exposure equalization for PIA24237's slightly shadowed central polar cyclone.
      realNorth *= 1.0 + 0.18 * (1.0 - smoothstep(0.06, 0.24, rFrac));
      // Recover subtle chromaticity compressed by the linear gamma lift.
      float northRawLuma = dot(realNorth, vec3(0.2126, 0.7152, 0.0722));
      realNorth = max(mix(vec3(northRawLuma), realNorth, 1.14), vec3(0.0));
      realNorth = jupPolarFilamentDynamics(realNorth, cRel, rFrac, 1.0, spinSign, time, detail, activity);

      float baseLuma = max(dot(baseCol, vec3(0.2126, 0.7152, 0.0722)), 0.05);
      float poleLuma = max(dot(realNorth, vec3(0.2126, 0.7152, 0.0722)), 0.05);
      // Match outer rim brightness smoothly to global 8K map while keeping rich internal cyclone contrast.
      float rimMatch = smoothstep(0.54, 0.94, rFrac);
      realNorth *= mix(1.0, clamp(baseLuma / poleLuma, 0.80, 1.50), rimMatch * 0.82);
      // Soft feather into 8K global Jupiter map across 71.2N..77.5N (colat 12.5..18.8 deg).
      float feather = 1.0 - smoothstep(12.5, 18.8, colatDeg);
      return mix(baseCol, realNorth, feather);
    }

    // 2. Real NASA/JPL JunoCam South Pole map (PIA21641, colat 0..26.0 deg -> 64.0S..90S)
    if (isNorth <= 0.5 && uJupiterSouthPoleReady > 0.5) {
      if (colatDeg >= 26.0) return baseCol;
      float rFrac = colatDeg / 26.0;
      // Right-handed bottom-up orientation (+X right, +Z top -> preserves real CW swirl).
      vec2 cRel = vec2(dirXZ.x, dirXZ.y) * (rFrac * 0.5);
      // Single crisp sample rotated continuously CW (-polarSpin); zero double-image ghosting.
      vec2 rotUv = vec2(0.5) + jupRotate(cRel, -polarSpin);
      vec3 rawSouth = texture2D(uJupiterSouthPoleMap, clamp(rotUv, 0.004, 0.996)).rgb;

      // Lift deep-contrast PIA21641 sapphire core without milky grey veiling, keeping crisp ovals.
      vec3 realSouth = pow(max(rawSouth, vec3(0.0001)), vec3(0.73)) * vec3(1.22, 1.23, 1.22);
      float southRawLuma = dot(realSouth, vec3(0.2126, 0.7152, 0.0722));
      realSouth = max(mix(vec3(southRawLuma), realSouth, 1.16), vec3(0.0));
      realSouth = jupPolarFilamentDynamics(realSouth, cRel, rFrac, 0.0, spinSign, time, detail, activity);

      float baseLuma = max(dot(baseCol, vec3(0.2126, 0.7152, 0.0722)), 0.05);
      float poleLuma = max(dot(realSouth, vec3(0.2126, 0.7152, 0.0722)), 0.05);
      float rimMatch = smoothstep(0.54, 0.94, rFrac);
      realSouth *= mix(1.0, clamp(baseLuma / poleLuma, 0.80, 1.50), rimMatch * 0.82);
      // Soft feather into 8K global Jupiter map across 64.8S..73.5S (colat 16.5..25.2 deg).
      float feather = 1.0 - smoothstep(16.5, 25.2, colatDeg);
      return mix(baseCol, realSouth, feather);
    }

    // 3. Procedural fallback (engaged only before polar WebPs finish loading or offline).
    if (absY < 0.920) return baseCol;
    float lat = asin(clamp(absY, 0.0, 1.0));
    float polarBlend = smoothstep(1.178, 1.325, lat); // ~67.5 deg -> ~75.9 deg

    // Subtle polar atmospheric turbulence in Cartesian coordinates (blue-slate JunoCam haze).
    vec2 slowRot = jupRotate(p, -spinSign * time * 0.018);
    float polarSwirl = jupFbm(vec3(slowRot * 26.0, isNorth * 4.5 + r * 14.0));
    float polarFilaments = jupFbm(vec3(slowRot * 62.0 + polarSwirl * 1.1, isNorth * 9.2 + 2.1));

    // Base polar palette: JunoCam moody slate-indigo haze blended with muted beige-ochre cloud tops.
    vec3 slateBase = mix(vec3(0.24, 0.34, 0.47), vec3(0.42, 0.50, 0.58), polarSwirl * 0.5 + 0.5);
    vec3 polarBg = mix(baseCol * vec3(0.84, 0.92, 1.04), slateBase, 0.66 * polarBlend);
    polarBg *= 1.0 + polarFilaments * 0.10 * detail;

    // Accumulate central polar cyclone + polygonal circumpolar ring.
    vec3 accum = vec3(0.0);
    // Central cyclone slightly offset from exact 90 deg as observed by Juno.
    vec2 centerOffset = isNorth > 0.5 ? vec2(0.005, -0.004) : vec2(-0.007, 0.006);
    float centerRad = isNorth > 0.5 ? 0.052 : 0.056;
    accum += jupCycloneContribution(p, centerOffset, centerRad, spinSign, time, isNorth * 3.1 + 1.2);

    if (isNorth > 0.5) {
      // North Pole: 8 circumpolar cyclones arranged in a slightly irregular ditetragon/octagon (~82.4 N).
      for (int i = 0; i < 8; i++) {
        float fi = float(i);
        float alt = mod(fi, 2.0) < 0.5 ? 1.0 : -1.0;
        float ang = fi * 0.78539816 + 0.24 + 0.045 * sin(fi * 2.3 + 0.6);
        float ringR = 0.132 + 0.008 * alt;
        vec2 c = vec2(cos(ang), sin(ang)) * ringR;
        float cRad = 0.049 + 0.003 * alt;
        vec3 contrib = jupCycloneContribution(p, c, cRad, spinSign, time, 5.7 + fi * 2.13);
        accum.x = max(accum.x, contrib.x);
        accum.y = max(accum.y, contrib.y);
        accum.z = max(accum.z, contrib.z);
      }
      // Faint secondary peripheral eddy arcs around ~77-79 N.
      float ringBand = exp(-pow((r - 0.205) / 0.046, 2.0));
      polarBg = mix(polarBg, vec3(0.56, 0.58, 0.62), ringBand * (0.22 + 0.18 * (polarSwirl * 0.5 + 0.5)));
    } else {
      // South Pole: 5 circumpolar cyclones arranged in a pentagon (~82.6 S).
      for (int i = 0; i < 5; i++) {
        float fi = float(i);
        float ang = fi * 1.25663706 + 0.42 + 0.05 * cos(fi * 1.9);
        float ringR = 0.128 + 0.006 * sin(fi * 2.7);
        vec2 c = vec2(cos(ang), sin(ang)) * ringR;
        float cRad = 0.058 + 0.003 * cos(fi * 2.1);
        vec3 contrib = jupCycloneContribution(p, c, cRad, spinSign, time, 19.4 + fi * 2.47);
        accum.x = max(accum.x, contrib.x);
        accum.y = max(accum.y, contrib.y);
        accum.z = max(accum.z, contrib.z);
      }
      float ringBand = exp(-pow((r - 0.202) / 0.048, 2.0));
      polarBg = mix(polarBg, vec3(0.54, 0.57, 0.62), ringBand * (0.20 + 0.16 * (polarSwirl * 0.5 + 0.5)));
    }

    // Blend luminous JunoCam cream-ivory & warm ochre spiral cloud walls with deep slate eyes.
    vec3 cycloneRimCol = mix(vec3(0.72, 0.77, 0.82), vec3(0.88, 0.80, 0.70), 0.50 + 0.30 * polarSwirl);
    vec3 cycloneEyeCol = vec3(0.14, 0.20, 0.30);
    vec3 polarResult = polarBg;
    polarResult = mix(polarResult, cycloneRimCol, clamp(accum.y * (0.88 + 0.16 * activity), 0.0, 0.94));
    polarResult = mix(polarResult, cycloneEyeCol, clamp(accum.z * 0.80, 0.0, 0.82));
    // Subtle dark collar ring around each cyclone rim for crisp Juno separation.
    float collar = smoothstep(0.14, 0.54, accum.x) * (1.0 - smoothstep(0.24, 0.78, accum.y + accum.z));
    polarResult *= 1.0 - collar * 0.18;

    return mix(baseCol, polarResult, polarBlend * (0.48 + 0.52 * detail));
  }

  const vec2 grsCenter = vec2(${JUPITER_GRS_UV[0].toFixed(3)}, ${JUPITER_GRS_UV[1].toFixed(3)});
  const vec2 grsSize = vec2(0.044, 0.036);

  vec3 jupiterAtmosphere(sampler2D image, vec2 uv) {
    float time = uJupiterTime * uJupiterEnabled;
    float detail = uJupiterDetail;
    float activity = uJupiterActivity * uJupiterEnabled;

    vec3 sphere = jupSphere(uv);
    vec3 physical = normalize(vJupiterLocalPos);
    float lat = asin(clamp(physical.y, -1.0, 1.0));
    float absLat = abs(lat);
    // Taper zonal jet advection cleanly before Jupiter's chaotic polar-margin domain (~48..63 deg)
    // so the collar surrounding both JunoCam polar caps stays crisp with zero circular double-smear.
    float midLatFade = (1.0 - smoothstep(0.84, 1.10, absLat));

    // Realistic alternating Jovian zonal jets:
    // Strong prograde equatorial super-jet (+u) flanked by alternating belt/zone jets.
    float eqJet = 0.00175 * exp(-pow(lat / 0.21, 2.0));
    float midJets = 0.00072 * sin(lat * 25.0) + 0.00030 * sin(lat * 49.0 + 0.6);
    float jet = (eqJet + midJets) * midLatFade;

    // Bounded two-phase advection (28 s): zero unbounded texture stretching, zero reset jump.
    float phase = fract(time / 28.0);
    vec2 ages = (vec2(phase, fract(phase + 0.5)) - 0.5) * 28.0;
    float blend = 0.5 - 0.5 * cos(phase * 6.2831853);

    vec2 advUv = uv - vec2(jet * time, 0.0);
    vec3 air = jupSphere(advUv);
    float eddy = jupCloud(air * vec3(16.0, 74.0, 16.0));
    vec2 warp = vec2(0.0, eddy * 0.0014 * midLatFade * detail * uJupiterEnabled);

    // Great Red Spot: keep anchored at grsCenter, apply bounded local anticyclonic (CCW) swirl
    // inside the spot & collar, while excluding global zonal drift inside the core.
    vec2 gDelta = jupDelta(uv, grsCenter);
    vec2 gQ = gDelta / grsSize;
    float gR = length(gQ);
    float outsideGrs = smoothstep(1.05, 1.95, gR);
    float insideGrs = 1.0 - smoothstep(0.65, 1.65, gR);

    // Bounded two-phase anticyclonic circulation around the GRS perimeter.
    float grsSwirlRate = (0.048 + 0.032 * activity) * (1.0 - smoothstep(0.28, 1.55, gR)) * detail * uJupiterEnabled;
    vec2 swirlA = (jupRotate(gQ, ages.x * grsSwirlRate) - gQ) * grsSize * insideGrs;
    vec2 swirlB = (jupRotate(gQ, ages.y * grsSwirlRate) - gQ) * grsSize * insideGrs;

    vec2 uvA = uv + warp * outsideGrs - vec2(jet * ages.x * outsideGrs, 0.0) + swirlA;
    vec2 uvB = uv + warp * outsideGrs - vec2(jet * ages.y * outsideGrs, 0.0) + swirlB;
    vec3 colour = mix(jupMap(image, uvB).rgb, jupMap(image, uvA).rgb, blend);

    // Fine ammonia-cloud shear filaments riding the alternating belt/zone jets.
    float shear = jupCloud(air * vec3(52.0, 210.0, 52.0) + eddy * 1.15);
    colour *= 1.0 + midLatFade * (eddy * 0.026 + shear * 0.022) * (0.4 + 0.6 * activity) * detail * uJupiterEnabled;

    // Turbulent South Equatorial Belt (SEB) wake immediately west (-u) of the Great Red Spot.
    float wakeX = -gDelta.x;
    float wakeY = gDelta.y - 0.014 * smoothstep(0.02, 0.14, wakeX);
    float wakeEnv = smoothstep(0.018, 0.048, wakeX) * (1.0 - smoothstep(0.085, 0.185, wakeX))
      * exp(-pow(wakeY / 0.034, 2.0));
    if (wakeEnv > 0.005) {
      float wakeCurl = jupFbm3(vec3(wakeX * 85.0 - time * 0.14, wakeY * 140.0, time * 0.04 + 2.7));
      float wakeWisp = smoothstep(-0.10, 0.68, wakeCurl);
      colour = mix(colour, vec3(0.88, 0.83, 0.74), wakeEnv * wakeWisp * (0.14 + 0.18 * activity) * detail);
    }

    // Subtle warm swirling rim billows hugging the GRS collar during enhanced storm activity.
    float grsRim = exp(-pow((gR - 0.96) / 0.24, 2.0));
    if (grsRim > 0.01) {
      vec2 rimSpin = jupRotate(gQ, -time * 0.14);
      float rimCloud = jupFbm3(vec3(rimSpin * 5.2, 4.1 + time * 0.03));
      colour *= 1.0 + grsRim * rimCloud * (0.045 + 0.055 * activity) * detail * uJupiterEnabled;
    }

    // Juno circumpolar cyclone octagon (North) & pentagon (South).
    colour = jupPolarRegion(colour, physical, time, detail, activity);

    // Slant-path upper-troposphere haze in albedo path (darkens naturally on night side and in moon shadows).
    float mu = abs(dot(normalize(vJupiterNormal), normalize(vJupiterView)));
    float haze = 1.0 - exp(-0.028 / max(mu, 0.095));
    float luma = dot(colour, vec3(0.2126, 0.7152, 0.0722));
    return mix(colour, vec3(1.01, 0.99, 0.94) * luma, haze * 0.34);
  }

  // Schematic night-side shallow ammonia-water lightning (Juno SRU / MWR, Becker et al. 2020).
  // Strictly zero on the lit day hemisphere and zero when dynamics / lightning is disabled.
  vec3 jupiterNightLightning(vec3 localPos) {
    if (uJupiterLightningEnabled < 0.5 || uJupiterEnabled < 0.5 || uJupiterDetail < 0.15) return vec3(0.0);
    vec3 dir = normalize(localPos);
    float sunCos = dot(dir, normalize(uJupiterSunLocal));
    // Strictly gated to the dark night side so daytime cloud tops have zero emission.
    float nightGate = 1.0 - smoothstep(-0.08, 0.025, sunCos);
    if (nightGate <= 0.002) return vec3(0.0);

    float t = uJupiterTime;
    float boost = 0.78 + 0.72 * uJupiterActivity;
    vec3 accum = vec3(0.0);

    // 14 deterministic storm pockets in mid-high latitude cyclonic belts & polar margins.
    for (int i = 0; i < 14; i++) {
      float fi = float(i);
      float hemi = mod(fi, 2.0) < 0.5 ? 1.0 : -1.0;
      // Concentrate between ~32 deg and ~80 deg latitude (Juno observed mid-high & polar dominance).
      float latDeg = hemi * (32.0 + fract(sin(fi * 17.31 + 1.1) * 43758.5453) * 48.0);
      float lonRad = fract(sin(fi * 31.73 + 4.7) * 28461.713) * 6.2831853;
      float latR = radians(latDeg);
      vec3 cellDir = vec3(-cos(lonRad) * cos(latR), sin(latR), sin(lonRad) * cos(latR));

      float cosAng = dot(dir, cellDir);
      if (cosAng < 0.992) continue;
      float ang = acos(clamp(cosAng, -1.0, 1.0));

      // Crisp intermittent electrical pulse + secondary return stroke.
      float freq = 1.05 + fract(fi * 0.371) * 1.25;
      float ph = t * freq + fi * 2.618;
      float pulse1 = pow(max(sin(ph), 0.0), 22.0);
      float pulse2 = pow(max(sin(ph * 1.97 + 0.42), 0.0), 34.0) * 0.68;
      // Modulate storm activity slowly so pockets turn on and off organically.
      float stormActive = smoothstep(0.10, 0.70, 0.5 + 0.5 * sin(t * (0.18 + 0.03 * fi) + fi * 1.9));
      float flash = (pulse1 + pulse2) * stormActive;
      if (flash <= 0.004) continue;

      // Compact hot electric core + soft cloud-top diffused scattering halo.
      float core = exp(-pow(ang / 0.012, 2.0));
      float halo = exp(-pow(ang / 0.042, 2.0)) * 0.44;
      vec3 flashCol = vec3(0.70, 0.88, 1.00) * core + vec3(0.28, 0.50, 0.98) * halo;
      accum += flashCol * flash;
    }

    return accum * nightGate * boost * uJupiterDetail * 1.65;
  }
`;

// Compose with the shared activity patch, moon-transit lighting, and SurfaceSky Lambert material.
export function patchJupiterWeather(material, uniforms) {
  const previous = material.onBeforeCompile;
  const key = material.customProgramCacheKey ? material.customProgramCacheKey() : 'standard';
  material.onBeforeCompile = function(shader, renderer) {
    if (previous) previous.call(this, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = 'varying vec3 vJupiterView; varying vec3 vJupiterNormal; varying vec3 vJupiterLocalPos;\n' + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vJupiterView = -(modelViewMatrix * vec4(position, 1.0)).xyz;
      vJupiterNormal = normalMatrix * normal;
      vJupiterLocalPos = position;`);
    shader.fragmentShader = weather + '\n' + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
      #ifdef USE_MAP
        diffuseColor.rgb *= jupiterAtmosphere(map, vMapUv);
      #endif`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `
      #include <emissivemap_fragment>
      totalEmissiveRadiance += jupiterNightLightning(vJupiterLocalPos);`);
  };
  material.customProgramCacheKey = () => key + '-jupiter-weather-v1';
  material.needsUpdate = true;
}
