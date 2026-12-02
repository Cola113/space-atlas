import { Vector2, Vector3 } from 'three';
import { bodyModels } from './body-models.js';

// Uranus-specific atmospheric weather: seasonal photochemical polar hood haze driven by
// Uranus's real live subsolar latitude, low-contrast bimodal zonal winds, and discrete bright
// convective methane cloud storms (HST 2014–2018 & JWST 2023 observations).
//
// Like saturn-weather.js, venus-weather.js, neptune-weather.js, and jupiter-weather.js, this
// module owns the globe's map_fragment outright (exiting generic gasMap) while staying strictly
// in the diffuse/albedo path so the unlit night hemisphere keeps zero self-emission.
//
// Observational grounding:
// 1. Seasonal Polar Hood: Uranus's 97.77 deg axial tilt swings its subsolar latitude from
//    -82 deg (1986 Voyager 2 southern summer) through 0 deg (2007/2049 equinox) to +82 deg
//    (2030 northern summer). As spring advances into summer, photochemical aerosols build a
//    distinctly brighter pale milky-cyan polar hood poleward of ~45-55 deg on the sunlit
//    hemisphere (HST 2012-2024; JWST NIRCam 2023), paired with a subtle darker polar vortex
//    core observed by VLA/JWST (Akins et al. 2023).
// 2. Natural-color ice-giant palette (Irwin et al. 2024, MNRAS): pale serene cyan-aqua with
//    very low-contrast zonal banding and bimodal flow (weak retrograde equatorial flow,
//    prograde eastward mid-high latitude jets peaking near +-50-60 deg; Sromovsky et al. 2015).
// 3. Discrete bright methane convective storm spots: inspired by the 2014 Keck/HST brightest
//    storm complex (~30-40 deg N; de Pater et al. 2015, Icarus 252, 121) and 2015-2023 HST/JWST
//    bright convective cloud outbreaks near the hood collar edge.
//
// Storm longitudes, onset timing, and evolution rates are schematic demonstration choices
// accelerated for display — not a weather forecast or dated observation.

export const URANUS_STORM_DURATION = 24;
const polarRatio = bodyModels.uranus.shape[1];

/**
 * Convert planetocentric latitude (deg) to equirectangular V coordinate on Uranus's oblate globe.
 */
function latDegToV(latDeg) {
  return 0.5 + Math.atan(Math.tan(latDeg * Math.PI / 180) / polarRatio) / Math.PI;
}

/**
 * Choose a representative birthplace on Uranus's currently sunlit mid-latitude storm belt
 * (~34-42 deg latitude, near the edge of the seasonal polar hood where Keck/HST/JWST observe
 * bright methane convective complexes).
 */
export function uranusStormOrigin(eventCount = 0, sunLocalY = 0.9) {
  const hemi = sunLocalY >= -0.05 ? 1 : -1;
  const latDeg = hemi * (35.5 + (eventCount % 3) * 3.2);
  const u = ((0.18 + eventCount * 0.37) % 1 + 1) % 1;
  return { u, v: latDegToV(latDeg), latDeg, hemisphere: hemi };
}

/**
 * Drift the active methane storm eastward (+u) on Uranus's prograde mid-latitude jet.
 */
export function uranusStormUv(elapsed = 0, origin = uranusStormOrigin(0, 1)) {
  const u = ((origin.u + elapsed * 0.0021) % 1 + 1) % 1;
  return [u, origin.v];
}

/**
 * Seasonal polar hood strength derived directly from live body-fixed subsolar sin(lat).
 */
export function uranusPolarHoodSeason(sunLocalY = 0) {
  const s = Math.max(-1, Math.min(1, Number(sunLocalY) || 0));
  const smooth = (a, b, x) => {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  return {
    subsolarLatDeg: Math.asin(s) * 180 / Math.PI,
    northStrength: smooth(0.08, 0.86, s),
    southStrength: smooth(0.08, 0.86, -s),
    dominantHemisphere: s >= 0 ? 1 : -1,
  };
}

export function createUranusWeatherUniforms() {
  return {
    uUranusTime: { value: 0 },
    uUranusProgress: { value: -1 },
    uUranusStorm: { value: new Vector2(...uranusStormUv()) },
    uUranusActivity: { value: 0 },
    uUranusDetail: { value: 1 },
    uUranusEnabled: { value: 1 },
    uUranusSeed: { value: 0 },
    uUranusSunLocal: { value: new Vector3(0, 0.96, 0.28).normalize() },
  };
}

const weather = /* glsl */ `
  uniform float uUranusTime;
  uniform float uUranusProgress;
  uniform vec2 uUranusStorm;
  uniform float uUranusActivity;
  uniform float uUranusDetail;
  uniform float uUranusEnabled;
  uniform float uUranusSeed;
  uniform vec3 uUranusSunLocal;
  varying vec3 vUranusView;
  varying vec3 vUranusNormal;

  float uraSq(float x) { return x * x; }

  float uraHash(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }

  float uraNoise(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(uraHash(i), uraHash(i + vec3(1, 0, 0)), f.x),
          mix(uraHash(i + vec3(0, 1, 0)), uraHash(i + vec3(1, 1, 0)), f.x), f.y),
      mix(mix(uraHash(i + vec3(0, 0, 1)), uraHash(i + vec3(1, 0, 1)), f.x),
          mix(uraHash(i + vec3(0, 1, 1)), uraHash(i + vec3(1, 1, 1)), f.x), f.y),
      f.z
    ) * 2.0 - 1.0;
  }

  float uraCloud(vec3 p) {
    float fp = max(length(dFdx(p)), length(dFdy(p)));
    return 0.64 * uraNoise(p)
      + 0.26 * uraNoise(p * 2.07 + vec3(5.4, -3.2, 7.1)) * (1.0 - smoothstep(0.24, 0.96, fp * 2.07))
      + 0.10 * uraNoise(p * 4.18 + vec3(-4.7, 6.9, -2.5)) * (1.0 - smoothstep(0.24, 0.96, fp * 4.18));
  }

  vec3 uraSphere(vec2 uv) {
    float lon = uv.x * 6.2831853, lat = (uv.y - 0.5) * 3.14159265;
    return vec3(-cos(lon) * cos(lat), sin(lat), sin(lon) * cos(lat));
  }

  vec4 uraMap(sampler2D image, vec2 uv) {
    uv.y = clamp(uv.y, 0.002, 0.998);
    vec2 dx = dFdx(uv), dy = dFdy(uv);
    dx.x -= floor(dx.x + 0.5);
    dy.x -= floor(dy.x + 0.5);
    return textureGrad(image, uv, dx, dy);
  }

  vec2 uraDelta(vec2 p, vec2 center) {
    vec2 d = p - center;
    d.x -= floor(d.x + 0.5);
    return d;
  }

  vec2 uraRotate(vec2 p, float a) {
    float c = cos(a), s = sin(a);
    return mat2(c, -s, s, c) * p;
  }

  vec3 uranusAtmosphere(sampler2D image, vec2 uv) {
    float time = uUranusTime * uUranusEnabled;
    float detail = uUranusDetail;
    float activity = uUranusActivity * uUranusEnabled;

    vec3 sphere = uraSphere(uv);
    vec3 physical = normalize(sphere * vec3(1.0, ${polarRatio.toFixed(9)}, 1.0));
    float lat = asin(clamp(physical.y, -1.0, 1.0));
    float absLat = abs(lat);
    float poleFade = pow(max(sin(uv.y * 3.14159265), 0.0), 1.8);

    // Real bimodal Uranus zonal wind profile:
    // Weak retrograde equatorial flow (-u), stronger prograde mid-high latitude jets (+u near +-55 deg).
    float jet = -0.00075 * exp(-uraSq(lat / 0.36))
      + 0.00145 * exp(-uraSq((absLat - 0.96) / 0.34))
      + 0.00018 * sin(lat * 18.0);

    // Bounded two-phase advection (30 s).
    float phase = fract(time / 30.0);
    vec2 ages = (vec2(phase, fract(phase + 0.5)) - 0.5) * 30.0;
    float blend = 0.5 - 0.5 * cos(phase * 6.2831853);

    vec2 advUv = uv - vec2(jet * time, 0.0);
    vec3 air = uraSphere(advUv);
    float eddy = uraCloud(air * vec3(12.0, 54.0, 12.0));
    vec2 warp = vec2(0.0, eddy * 0.0011 * poleFade * detail * uUranusEnabled);

    vec2 uvA = uv + warp - vec2(jet * ages.x, 0.0);
    vec2 uvB = uv + warp - vec2(jet * ages.y, 0.0);
    vec3 colour = mix(uraMap(image, uvB).rgb, uraMap(image, uvA).rgb, blend);

    // Restrained natural-color zonal banding & delicate mid-latitude methane haze streaks.
    float gentleBands = 0.026 * cos(lat * 11.5) + 0.015 * sin(lat * 21.0 + 0.4) - 0.018 * exp(-uraSq(lat / 0.28));
    colour *= 1.0 + gentleBands * (1.0 - smoothstep(0.95, 1.32, absLat));

    float midCirrusBand = smoothstep(0.32, 0.62, absLat) * (1.0 - smoothstep(0.98, 1.24, absLat));
    float cirrus = uraCloud(air * vec3(34.0, 140.0, 34.0) + eddy * 0.85);
    colour *= 1.0 + midCirrusBand * cirrus * (0.024 + 0.026 * activity) * detail;

    // -----------------------------------------------------------------------
    // 1. Seasonal Photochemical Polar Hood (driven by real live subsolar sin(lat))
    // -----------------------------------------------------------------------
    float sunY = clamp(uUranusSunLocal.y, -1.0, 1.0);
    float northSeason = smoothstep(0.08, 0.86, sunY);
    float southSeason = smoothstep(0.08, 0.86, -sunY);

    // Cartesian polar coordinates eliminate equirectangular pinch at +-90 deg.
    vec2 polarXZ = vec2(physical.x, physical.z);
    float polarR = length(polarXZ);
    float polarSpin = time * 0.022;
    vec2 rotXZ = uraRotate(polarXZ, physical.y >= 0.0 ? -polarSpin : polarSpin);
    float hoodMottle = uraCloud(vec3(rotXZ * 16.0, physical.y * 12.0));
    float hoodFine   = uraCloud(vec3(rotXZ * 38.0 + hoodMottle * 0.7, physical.y * 22.0 + 3.1));

    // North & South seasonal hoods (poleward of ~44 deg, bright collar near ~48-58 deg,
    // soft milky-pale photochemical aerosol cap + subtle VLA/JWST dark polar core eye).
    float activeSeason = physical.y >= 0.0 ? northSeason : southSeason;
    float hemiLat = abs(physical.y); // sin(|lat|): 0.70 at 44.4 deg, 0.82 at 55 deg, 0.996 at 85 deg
    float hoodEdgeNoise = hoodMottle * 0.022;
    float hoodBody = smoothstep(0.69 + hoodEdgeNoise, 0.86 + hoodEdgeNoise, hemiLat);
    float collarRing = exp(-uraSq((hemiLat - 0.79 - hoodEdgeNoise * 0.5) / 0.065));
    // Residual faint equinox polar haze (~18% baseline) + strong summer seasonal hood.
    float hoodStrength = 0.16 + 0.84 * activeSeason;

    vec3 milkyHood = vec3(0.84, 0.92, 0.92) * (0.96 + 0.04 * hoodFine);
    vec3 collarBright = vec3(0.88, 0.96, 0.96);
    colour = mix(colour, milkyHood, hoodBody * hoodStrength * 0.44);
    colour = mix(colour, collarBright, collarRing * activeSeason * (0.18 + 0.08 * (hoodMottle * 0.5 + 0.5)));

    // Subtle dark polar cyclone core at extreme pole (~85-90 deg, VLA/JWST 2023).
    float polarEye = exp(-uraSq(polarR / 0.066)) * activeSeason;
    float eyeWall = exp(-uraSq((polarR - 0.092) / 0.028)) * activeSeason;
    colour *= 1.0 - polarEye * (0.145 + 0.045 * (hoodFine * 0.5 + 0.5)) * (0.55 + 0.45 * detail);
    colour = mix(colour, vec3(0.88, 0.96, 0.97), eyeWall * 0.12 * detail);

    // -----------------------------------------------------------------------
    // 2. Persistent Faint Discrete Mid-Latitude Methane Bright Flecks
    //    (drift eastward along the sunlit hemisphere's collar edge)
    // -----------------------------------------------------------------------
    float domHemi = sunY >= -0.05 ? 1.0 : -1.0;
    float fleckV1 = 0.5 + domHemi * 0.215; // ~38 deg
    float fleckV2 = 0.5 + domHemi * 0.268; // ~48 deg
    float f1du = uv.x - fract(0.31 + 0.0024 * time);
    f1du -= floor(f1du + 0.5);
    float f1dv = uv.y - fleckV1;
    float f1 = exp(-uraSq(f1du / 0.015) - uraSq(f1dv / 0.0085));
    float f1Tex = 0.65 + 0.35 * uraCloud(vec3(f1du * 95.0, f1dv * 180.0, 2.3 + time * 0.04));

    float f2du = uv.x - fract(0.74 + 0.0029 * time);
    f2du -= floor(f2du + 0.5);
    float f2dv = uv.y - fleckV2;
    float f2 = exp(-uraSq(f2du / 0.012) - uraSq(f2dv / 0.0070));
    float f2Tex = 0.65 + 0.35 * uraCloud(vec3(f2du * 110.0, f2dv * 200.0, 7.8 + time * 0.05));

    float fleckMask = (f1 * f1Tex * 0.62 + f2 * f2Tex * 0.46) * (0.45 + 0.55 * detail);
    colour = mix(colour, vec3(0.89, 0.96, 0.97), clamp(fleckMask * 0.42, 0.0, 0.55));

    // -----------------------------------------------------------------------
    // 3. Discrete Bright Methane Convective Storm Outbreak (2014 Keck/HST & JWST)
    //    Grows a bright icy-white convective head + eastward sheared cirrus plume.
    // -----------------------------------------------------------------------
    if (uUranusProgress >= 0.0 && uUranusProgress < 1.0 && uUranusEnabled > 0.5) {
      float progress = uUranusProgress;
      float age = progress * ${URANUS_STORM_DURATION.toFixed(1)};
      float seed = uUranusSeed * 4.13 + 2.1;
      float grow = smoothstep(0.02, 0.44, progress);
      float life = smoothstep(0.0, 0.12, progress) * (1.0 - smoothstep(0.72, 1.0, progress));

      vec2 delta = uraDelta(uv, uUranusStorm);
      vec2 headSize = mix(vec2(0.007, 0.005), vec2(0.026, 0.016), grow);
      vec2 q = delta / headSize;
      float r = length(q);
      vec2 swirlQ = uraRotate(q, 1.15 * exp(-r * 0.9) - age * 0.08);
      float billow = uraCloud(vec3(swirlQ * 3.8 + vec2(seed, -seed), age * 0.07));
      float core = (1.0 - smoothstep(0.45, 1.25, r + billow * 0.24));
      float innerPeak = exp(-r * r * 2.4) * (0.78 + 0.22 * billow);

      // Secondary satellite convective knot slightly west-poleward (resembling 2014 complex).
      vec2 satDelta = delta - vec2(-0.022 * grow, (uUranusStorm.y > 0.5 ? 0.010 : -0.010) * grow);
      vec2 satQ = satDelta / (headSize * 0.62);
      float sat = exp(-dot(satQ, satQ) * 1.45) * smoothstep(0.18, 0.52, progress) * 0.68;

      // Eastward sheared bright methane cirrus tail swept by the prograde mid-latitude jet.
      float tailX = delta.x; // positive eastward
      float tailLen = mix(0.015, 0.145, grow);
      float tailY = delta.y - 0.006 * sin(tailX * 48.0 - age * 0.16 + seed) * smoothstep(0.0, 0.025, tailX);
      float tailW = mix(0.004, 0.013, grow) * (1.0 - 0.55 * clamp(tailX / tailLen, 0.0, 1.0));
      float tailNoise = uraCloud(vec3(tailX * 72.0 - age * 0.12, tailY * 185.0, seed + 5.2));
      float tail = smoothstep(-0.004, 0.014, tailX)
        * (1.0 - smoothstep(tailLen * 0.55, tailLen, tailX))
        * exp(-uraSq(tailY / max(tailW, 0.0025) + tailNoise * 0.35));

      float stormCloud = max(max(core * (0.68 + 0.32 * billow), innerPeak * 1.08), max(sat, tail * (0.48 + 0.28 * tailNoise)));
      vec3 stormTint = mix(vec3(0.88, 0.97, 0.99), vec3(0.98, 1.00, 1.00), innerPeak);
      colour = mix(colour, stormTint, clamp(stormCloud * life * 0.88, 0.0, 0.92));
    }

    // Slant-path upper-troposphere methane haze in albedo path (zero night-side self-emission).
    float mu = abs(dot(normalize(vUranusNormal), normalize(vUranusView)));
    float haze = 1.0 - exp(-0.032 / max(mu, 0.09));
    float luma = dot(colour, vec3(0.2126, 0.7152, 0.0722));
    return mix(colour, vec3(0.95, 1.02, 1.03) * luma, haze * 0.42);
  }
`;

// Compose with the shared activity patch and SurfaceSky Lambert material.
export function patchUranusWeather(material, uniforms) {
  const previous = material.onBeforeCompile;
  const key = material.customProgramCacheKey ? material.customProgramCacheKey() : 'standard';
  material.onBeforeCompile = function(shader, renderer) {
    if (previous) previous.call(this, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = 'varying vec3 vUranusView; varying vec3 vUranusNormal;\n' + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vUranusView = -(modelViewMatrix * vec4(position, 1.0)).xyz;
      vUranusNormal = normalMatrix * normal;`);
    shader.fragmentShader = weather + '\n' + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
      #ifdef USE_MAP
        diffuseColor.rgb *= uranusAtmosphere(map, vMapUv);
      #endif`);
  };
  material.customProgramCacheKey = () => key + '-uranus-weather-v1';
  material.needsUpdate = true;
}
