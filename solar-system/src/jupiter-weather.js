import { Vector3 } from 'three';
import { JUPITER_POLES, jupiterPoleShader } from './jupiter-poles.js';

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
export const JUPITER_NORTH_CYCLONE_COUNT = JUPITER_POLES.north.cells.length - 1;
export const JUPITER_SOUTH_CYCLONE_COUNT = JUPITER_POLES.south.cells.length - 1;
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

  ${jupiterPoleShader}

  const vec2 grsCenter = vec2(${JUPITER_GRS_UV[0].toFixed(3)}, ${JUPITER_GRS_UV[1].toFixed(3)});
  const vec2 grsSize = vec2(0.044, 0.036);

  vec3 jupiterAtmosphere(sampler2D image, vec2 uv) {
    float time = uJupiterTime * uJupiterEnabled;
    float detail = uJupiterDetail;
    float activity = uJupiterActivity * uJupiterEnabled;

    vec3 physical = normalize(vJupiterLocalPos);
    float lat = asin(clamp(physical.y, -1.0, 1.0));
    float absLat = abs(lat);
    // As jets break up, resolve the same high-latitude displacement in
    // longitude/latitude (global deck) and in the two polar projections.
    float midLatFade = 1.0 - smoothstep(radians(55.), radians(72.), absLat);
    float spin = physical.y >= 0.0 ? 1.0 : -1.0;
    vec2 plane = vec2(90.,0.), margin = vec2(0.), drift = vec2(0.);
    if (absLat > radians(53.)) {
      plane = jupPlane(physical, spin);
      float r = max(length(plane), .01);
      vec2 radial = plane / r;
      margin = jupMargin(plane, time, spin) * uJupiterEnabled;
      // The globe's spherical UV latitude is parametric on the oblate mesh.
      // Recover its local derivative from the two latitudes, without copying
      // the body's axis ratio into the weather shader.
      float uvLat = (uv.y - .5) * 3.14159265;
      float scaleY = sin(2.*uvLat) / (spin * max(.001, sin(2.*absLat)));
      drift.x = spin * dot(margin, vec2(-radial.y,radial.x)) / (r * 6.2831853);
      drift.y = -spin * dot(margin, radial) * scaleY / 180.;
      drift *= smoothstep(6., 10., r);
    }
    vec2 planeDx = dFdx(plane), planeDy = dFdy(plane);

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
    vec2 warp = drift + vec2(0.0, eddy * 0.0014 * midLatFade * detail * uJupiterEnabled);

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
    if (absLat > radians(54.)) {
      colour = jupPolarRegion(colour, physical, plane, margin, planeDx, planeDy, time, detail, activity);
      // Display compensation for grazing incidence. Keep all of it in the
      // diffuse path, so transits, the terminator and night still attenuate it.
      float incidence = abs(dot(physical, normalize(uJupiterSunLocal)));
      float grazing = 1.0 - smoothstep(.03, .48, incidence);
      colour *= 1.0 + 1.45 * grazing * smoothstep(radians(59.), radians(82.), absLat);
    }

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
  material.customProgramCacheKey = () => key + '-jupiter-weather-v2';
  material.needsUpdate = true;
}
