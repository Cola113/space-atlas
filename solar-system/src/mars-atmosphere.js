import * as THREE from 'three';
import { marsSolarLongitude } from './mars-seasons.js';
import { bodyModels } from './body-models.js';
import { createBodyGeometry, shapeSurfacePoint, shapeSurfaceNormal } from './body-geometry.js';
import { uvDirection } from './feature-anchors.js';

// Mars orbital atmosphere, seasonal water-ice clouds, and regional dust-storm module.
// Shared between the solar-system overview and landing skies (e.g. the 42-deg Mars seen from Phobos).
//
// Physical & observational grounding:
// 1. Seasonal timing uses Mars's true areocentric solar longitude L_s from mars-seasons.js:
//    - Aphelion Cloud Belt (ACB) & Tharsis / Olympus Mons orographic water-ice clouds peak
//      around northern late spring / summer (L_s ~ 40-150 deg).
//    - Polar Hood (winter CO2 / water-ice aerosol clouds) forms over the winter hemisphere.
//    - Regional dust-storm season peaks around perihelion / southern spring-summer (L_s ~ 180-330 deg).
// 2. Optical scattering model (analytical 8-step raymarching through an oblate spherical shell
//    matching Mars's measured PCK00011 flattening c/a = 0.99411):
//    - Lower iron-oxide dust scale height gives warm butterscotch / salmon-orange dayside limb haze.
//    - Higher CO2 Rayleigh & fine water-ice aerosol scale height adds a crisp pale cyan-blue outer
//      fringe and cool blue-grey twilight scattering along the terminator.
//    - Anisotropic Henyey-Greenstein forward scattering lights up the silhouetted Martian limb into
//      a delicate amber-to-blue backlit ring during high-phase viewing and Phobos solar eclipses.
// 3. Limitations (documented in BODY_MODELS.md):
//    - Cloud morphology, dust-storm outbreak locations/timing, and limb altitude scaling (~1.052 R_Mars
//      outer feathering envelope) are enhanced visual approximations, not real-time weather or full
//      multi-scattering radiative transfer.

export const MARS_DUST_STORM_DURATION = 22;
export const MARS_ATMO_OUTER_RADIUS = 1.052;
const MARS_POLAR_RATIO = bodyModels.mars?.shape?.[1] ?? 0.99411;

// Three observed Martian regional dust-storm genesis corridors (Hellas NW rim, Valles Marineris /
// Chryse-Acidalia corridor, and Solis Planum / Thaumasia highlands), stored in [u, v] equirectangular
// coordinates matching geographic(lat, lon) in landmarks.js: u = ((lon + 180) % 360) / 360, v = (lat + 90) / 180.
const geographicUv = (latDeg, lonDeg) => [
  THREE.MathUtils.euclideanModulo(lonDeg + 180, 360) / 360,
  (latDeg + 90) / 180,
];

export const MARS_DUST_CORRIDORS = Object.freeze([
  Object.freeze({ name: 'Hellas Rim', uv: geographicUv(-28, 62), driftU: 0.0022, driftV: 0.00055 }),
  Object.freeze({ name: 'Valles Marineris – Chryse', uv: geographicUv(-10, 312), driftU: 0.0024, driftV: 0.00035 }),
  Object.freeze({ name: 'Solis – Thaumasia', uv: geographicUv(-24, 272), driftU: 0.0020, driftV: 0.00045 }),
]);

/**
 * Evaluate Mars's seasonal atmospheric regimes from the simulation date (or explicit L_s in degrees).
 * Keeps modest baseline visibility year-round for clear orbital appreciation while accentuating
 * each phenomenon during its observed seasonal window.
 */
export function marsAtmosphereSeason(dateOrLs) {
  const ls = typeof dateOrLs === 'number'
    ? THREE.MathUtils.euclideanModulo(dateOrLs, 360)
    : marsSolarLongitude(dateOrLs instanceof Date ? dateOrLs : new Date(dateOrLs));

  const rad = THREE.MathUtils.degToRad;
  // Aphelion cloud belt & Tharsis orographic clouds peak near L_s ~ 95 deg (aphelion is L_s = 71 deg).
  const aphelionCos = Math.cos(rad(ls - 95));
  const aphelionCloud = 0.34 + 0.66 * Math.pow(Math.max(0, (aphelionCos + 0.35) / 1.35), 1.35);

  // Perihelion / southern-summer dust season peaks near L_s ~ 255 deg.
  const dustCos = Math.cos(rad(ls - 255));
  const dustSeason = 0.28 + 0.72 * Math.pow(Math.max(0, (dustCos + 0.25) / 1.25), 1.45);

  // Winter polar hoods form over each pole during its autumn/winter (north ~ L_s 200-340, south ~ L_s 20-160).
  const northWinter = Math.max(0, Math.cos(rad(ls - 270)));
  const southWinter = Math.max(0, Math.cos(rad(ls - 90)));
  const northPolarHood = 0.16 + 0.84 * Math.pow(northWinter, 1.25);
  const southPolarHood = 0.14 + 0.86 * Math.pow(southWinter, 1.25);

  return {
    solarLongitude: ls,
    aphelionCloud,
    dustSeason,
    northPolarHood,
    southPolarHood,
  };
}

export function marsDustStormOrigin(eventIndex = 0, solarLongitude = 255, sunLocal = null) {
  if (sunLocal && typeof sunLocal.dot === 'function' && sunLocal.lengthSq() > 1e-6) {
    const sun = sunLocal.clone().normalize();
    const ranked = MARS_DUST_CORRIDORS.map((corridor, idx) => ({
      corridor,
      idx,
      sunDot: uvDirection(corridor.uv).dot(sun),
    })).sort((a, b) => b.sunDot - a.sunDot);
    // Prefer sunlit corridors (sunDot > 0.15) so triggered storms always erupt in view of sunlight.
    const sunlit = ranked.filter((entry) => entry.sunDot > 0.15);
    const pool = sunlit.length ? sunlit : [ranked[0]];
    return pool[THREE.MathUtils.euclideanModulo(Math.floor(eventIndex), pool.length)].corridor;
  }
  const seasonOffset = solarLongitude >= 160 && solarLongitude <= 340 ? 0 : 1;
  const idx = THREE.MathUtils.euclideanModulo(Math.floor(eventIndex) + seasonOffset, MARS_DUST_CORRIDORS.length);
  return MARS_DUST_CORRIDORS[idx];
}

export function marsDustStormUv(elapsedSec = 0, origin = MARS_DUST_CORRIDORS[0]) {
  const t = Math.max(0, elapsedSec);
  const u = THREE.MathUtils.euclideanModulo(origin.uv[0] + t * origin.driftU, 1);
  const v = THREE.MathUtils.clamp(origin.uv[1] + t * origin.driftV, 0.14, 0.82);
  return [u, v];
}

export function marsDustStormAnchor(uv, body) {
  const local = shapeSurfacePoint(body, uvDirection(uv));
  return {
    point: local.clone().multiplyScalar(1.022),
    viewDirection: shapeSurfaceNormal(body, local.clone()),
    extent: 1.03,
  };
}

export function createMarsAtmosphereUniforms() {
  return {
    uMarsAtmoSunLocal: { value: new THREE.Vector3(1, 0, 0) },
    uMarsCamLocal: { value: new THREE.Vector3(0, 0, 4) },
    uMarsAtmoTime: { value: 0 },
    uMarsAtmoEnabled: { value: 1 },
    uMarsAtmoDetail: { value: 1 },
    uMarsDustEvent: { value: 0 },
    uMarsDustProgress: { value: -1 },
    uMarsDustCenter: { value: new THREE.Vector2(...MARS_DUST_CORRIDORS[0].uv) },
    uMarsAphelionCloud: { value: 0.65 },
    uMarsDustSeason: { value: 0.55 },
    uMarsNorthHood: { value: 0.45 },
    uMarsSouthHood: { value: 0.35 },
    uMarsAtmoStrength: { value: 1.0 },
    uMarsPolarRatio: { value: MARS_POLAR_RATIO },
  };
}

export function updateMarsAtmosphereSeasonUniforms(uniforms, date) {
  if (!uniforms || date == null) return null;
  const resolved = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(resolved.getTime())) return null;
  const season = marsAtmosphereSeason(resolved);
  uniforms.uMarsAphelionCloud.value = season.aphelionCloud;
  uniforms.uMarsDustSeason.value = season.dustSeason;
  uniforms.uMarsNorthHood.value = season.northPolarHood;
  uniforms.uMarsSouthHood.value = season.southPolarHood;
  return season;
}

const MARS_SURFACE_ATMO_GLSL = /* glsl */ `
  uniform vec3 uMarsAtmoSunLocal;
  uniform float uMarsAtmoTime;
  uniform float uMarsAtmoEnabled;
  uniform float uMarsAtmoDetail;
  uniform float uMarsDustEvent;
  uniform float uMarsDustProgress;
  uniform vec2 uMarsDustCenter;
  uniform float uMarsAphelionCloud;
  uniform float uMarsDustSeason;
  uniform float uMarsNorthHood;
  uniform float uMarsSouthHood;
  uniform float uMarsAtmoStrength;

  varying vec3 vMarsAtmoLocalPos;
  varying vec3 vMarsAtmoViewNormal;
  varying vec3 vMarsAtmoViewDir;
  varying vec3 vMarsAtmoSunView;

  float marsAtmoHash(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }

  float marsAtmoNoise(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(
        mix(marsAtmoHash(i), marsAtmoHash(i + vec3(1.0, 0.0, 0.0)), f.x),
        mix(marsAtmoHash(i + vec3(0.0, 1.0, 0.0)), marsAtmoHash(i + vec3(1.0, 1.0, 0.0)), f.x),
        f.y
      ),
      mix(
        mix(marsAtmoHash(i + vec3(0.0, 0.0, 1.0)), marsAtmoHash(i + vec3(1.0, 0.0, 1.0)), f.x),
        mix(marsAtmoHash(i + vec3(0.0, 1.0, 1.0)), marsAtmoHash(i + vec3(1.0, 1.0, 1.0)), f.x),
        f.y
      ),
      f.z
    ) * 2.0 - 1.0;
  }

  float marsAtmoFbm(vec3 p, float fp) {
    float n = 0.56 * marsAtmoNoise(p);
    float w2 = 1.0 - smoothstep(0.28, 0.95, fp * 2.13);
    n += 0.28 * marsAtmoNoise(p * 2.13 + vec3(7.3, -4.1, 9.2)) * w2;
    float w3 = 1.0 - smoothstep(0.28, 0.95, fp * 4.31);
    n += 0.16 * marsAtmoNoise(p * 4.31 + vec3(-5.8, 11.4, -3.6)) * w3;
    return n;
  }

  // Convert local unit direction to Mars equirectangular UV matching landmarks.js geographic().
  vec2 marsDirToUv(vec3 d) {
    float lonRad = atan(-d.z, d.x); // east longitude in [-pi, pi]
    float u = fract((lonRad / 6.28318530718) + 0.5);
    float v = asin(clamp(d.y, -1.0, 1.0)) / 3.14159265359 + 0.5;
    return vec2(u, v);
  }

  // Compute wrapped delta (du, dv) in equirectangular UV space with cos(lat) east-west metric.
  vec2 marsWrappedDelta(vec2 uv, vec2 center) {
    float du = uv.x - center.x;
    du -= floor(du + 0.5);
    float cosLat = max(0.22, cos((center.y - 0.5) * 3.14159265359));
    return vec2(du * cosLat * 2.0, uv.y - center.y);
  }

  // Elongated westward leeward water-ice plume anchored at a Tharsis volcano peak.
  float marsVolcanoPlume(vec2 uv, vec2 peakUv, float lengthScale, float widthScale, float noiseVal) {
    vec2 d = marsWrappedDelta(uv, peakUv);
    // Trade winds at Tharsis blow predominantly westward (-u), with gentle undulating shear.
    float along = -d.x / max(lengthScale, 0.01);
    float cross = (d.y - 0.008 * sin(along * 4.2 + noiseVal * 2.5)) / max(widthScale * (0.55 + 0.65 * clamp(along, 0.0, 1.2)), 0.005);
    float head = exp(-dot(d / vec2(widthScale * 1.4, widthScale * 1.15), d / vec2(widthScale * 1.4, widthScale * 1.15)) * 2.4);
    float tail = smoothstep(-0.14, 0.12, along) * exp(-max(along, 0.0) * 1.65) * exp(-cross * cross * 2.8);
    return clamp(max(head * 0.72, tail) * (0.68 + 0.42 * noiseVal), 0.0, 1.0);
  }

  // Returns vec3(waterIceClouds, polarHood, dustStormMask)
  vec3 evaluateMarsWeather(vec3 dir, float sunCos) {
    float fp = max(length(dFdx(dir)), length(dFdy(dir)));
    float latDeg = degrees(asin(clamp(dir.y, -1.0, 1.0)));
    vec2 uv = marsDirToUv(dir);
    float t = uMarsAtmoTime;

    // Gentle zonal advection of thin cloud filaments without stretching.
    vec3 windDir = normalize(vec3(
      dir.x * cos(t * 0.012) - dir.z * sin(t * 0.012),
      dir.y,
      dir.x * sin(t * 0.012) + dir.z * cos(t * 0.012)
    ));
    float wispMacro = marsAtmoFbm(windDir * vec3(4.8, 13.0, 4.8) + vec3(2.1, -1.4, 3.7), fp * 8.0);
    float wispFine  = marsAtmoFbm(windDir * vec3(13.5, 29.0, 13.5) + vec3(-4.2, 5.1, -2.3), fp * 20.0);
    float wisp = clamp(0.5 + 0.45 * wispMacro + 0.28 * wispFine, 0.0, 1.0);

    // 1. Aphelion Cloud Belt (ACB: ~10S to 32N) + Tharsis / Olympus Mons leeward orographic clouds.
    float acbBand = exp(-pow((latDeg - 10.0) / 18.0, 2.0));
    // Clouds condense preferentially near morning/afternoon limbs (cooler air over high volcanoes).
    float limbPrefer = 0.58 + 0.42 * (1.0 - smoothstep(0.18, 0.78, max(sunCos, 0.0)));
    float acbClouds = smoothstep(0.54, 0.88, wisp) * acbBand * uMarsAphelionCloud * limbPrefer * 0.34;

    // Orographic clouds: Arsia Mons (-8.4, 239.9E), Pavonis (1.5, 247.0E), Ascraeus (11.9, 255.9E), Olympus (18.65, 226.2E).
    float orog = 0.0;
    if (latDeg > -24.0 && latDeg < 34.0) {
      float arsia   = marsVolcanoPlume(uv, vec2(0.1664, 0.4533), 0.145, 0.022, wispFine);
      float pavonis = marsVolcanoPlume(uv, vec2(0.1861, 0.5083), 0.088, 0.017, wispMacro);
      float ascrae  = marsVolcanoPlume(uv, vec2(0.2108, 0.5661), 0.095, 0.019, wispFine);
      float olympus = marsVolcanoPlume(uv, vec2(0.1283, 0.6036), 0.110, 0.024, wispMacro);
      orog = clamp((arsia * 0.95 + pavonis * 0.62 + ascrae * 0.70 + olympus * 0.78) * uMarsAphelionCloud, 0.0, 1.0) * 0.46;
    }
    float waterIceClouds = clamp(acbClouds + orog, 0.0, 0.62);

    // 2. Winter Polar Hoods (high-altitude blue-white water/CO2 aerosol haze shrouding the winter pole).
    float polarNoise = marsAtmoFbm(windDir * vec3(7.5, 5.5, 7.5) + vec3(6.4, 2.2, -5.1), fp * 7.0);
    float northHoodMask = smoothstep(54.0 + polarNoise * 6.5, 76.0, latDeg) * uMarsNorthHood;
    float southHoodMask = smoothstep(-54.0 + polarNoise * 6.5, -76.0, latDeg) * uMarsSouthHood;
    float polarHood = clamp(max(northHoodMask, southHoodMask) * (0.48 + 0.52 * smoothstep(0.32, 0.85, wisp)), 0.0, 0.46);

    // 3. Regional dust transport & animated dust-storm front (only boosted when activity is enabled).
    float dustStorm = 0.0;
    if (uMarsAtmoEnabled > 0.5) {
      vec3 dustDrift = normalize(vec3(
        dir.x * cos(t * 0.026) + dir.z * sin(t * 0.026),
        dir.y,
        -dir.x * sin(t * 0.026) + dir.z * cos(t * 0.026)
      ));
      float dMacro = marsAtmoFbm(dustDrift * vec3(7.5, 11.0, 7.5) + vec3(-3.1, 2.4, 8.7), fp * 10.0);
      float dFine  = marsAtmoFbm(dustDrift * vec3(22.0, 26.0, 22.0) + vec3(5.2, -9.1, 1.4), fp * 24.0);
      float dustTex = smoothstep(-0.18, 0.66, dMacro * 0.72 + dFine * 0.28);

      // Background tenuous seasonal dust filaments across southern mid-latitudes & Hellas/Valles corridor.
      float bgBand = exp(-pow((latDeg + 18.0) / 30.0, 2.0));
      float bgDust = dustTex * bgBand * (0.045 + 0.085 * uMarsDustSeason) * uMarsAtmoDetail;

      // Active regional dust storm outbreak expanding into a sheared comma-like dust front.
      float stormMask = 0.0;
      if (uMarsDustEvent > 0.005) {
        vec2 sd = marsWrappedDelta(uv, uMarsDustCenter);
        float spread = 0.78 + 0.75 * clamp(uMarsDustProgress, 0.0, 1.0);
        // Shear along westerly/south-easterly outflow.
        vec2 sheared = vec2(sd.x / (0.14 * spread), (sd.y - sd.x * 0.26) / (0.075 * spread));
        float frontCore = exp(-dot(sheared, sheared) * 1.85);
        float frontTail = exp(-dot((sheared + vec2(0.85, -0.18)) * vec2(0.7, 1.25), (sheared + vec2(0.85, -0.18)) * vec2(0.7, 1.25)) * 1.4) * 0.68;
        float billow = smoothstep(-0.22, 0.55, dMacro * 0.65 + dFine * 0.45);
        stormMask = clamp(max(frontCore, frontTail) * (0.45 + 0.55 * billow) * uMarsDustEvent * 0.86, 0.0, 0.86);
      }
      dustStorm = clamp(bgDust + stormMask, 0.0, 0.88);
    }

    return vec3(waterIceClouds, polarHood, dustStorm);
  }
`;

/**
 * Patch Mars's surface material (Standard in overview, Lambert in Phobos landing sky) with:
 * - Seasonal water-ice clouds (Aphelion Cloud Belt, Tharsis/Olympus orographic plumes, polar hoods)
 * - Regional dust storm veil
 * - Physically inspired surface aerial perspective (warm dayside limb dust glow + cool blue twilight terminator)
 * Chains cleanly after patchMarsPolar() and bindPhysicalSun().
 */
export function patchMarsSurfaceAtmosphere(material, uniforms) {
  if (!material || material.userData.marsSurfaceAtmoPatched) return;
  const previous = material.onBeforeCompile;
  const previousKey = material.customProgramCacheKey?.() || '';
  material.onBeforeCompile = function (shader, renderer) {
    previous?.call(this, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uMarsAtmoSunLocal;
        varying vec3 vMarsAtmoLocalPos;
        varying vec3 vMarsAtmoViewNormal;
        varying vec3 vMarsAtmoViewDir;
        varying vec3 vMarsAtmoSunView;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vMarsAtmoLocalPos = position;
        vMarsAtmoViewNormal = normalize(normalMatrix * normal);
        vMarsAtmoSunView = normalize(mat3(modelViewMatrix) * uMarsAtmoSunLocal);`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vMarsAtmoViewDir = normalize(-mvPosition.xyz);`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${MARS_SURFACE_ATMO_GLSL}`)
      .replace(
        '#include <map_fragment>',
        /* glsl */ `
        #include <map_fragment>
        vec3 marsWeatherData = vec3(0.0);
        if (uMarsAtmoStrength > 0.01) {
          vec3 marsAtmoDir = normalize(vMarsAtmoLocalPos);
          float marsSunDotMap = dot(marsAtmoDir, normalize(uMarsAtmoSunLocal));
          marsWeatherData = evaluateMarsWeather(marsAtmoDir, marsSunDotMap);
          float marsIceCloud = marsWeatherData.x;
          float marsPolarHood = marsWeatherData.y;
          float marsDustVeil = marsWeatherData.z;

          // Dust veil softens underlying dark basaltic albedo toward warm ochre-butterscotch dust.
          vec3 dustAlbedo = vec3(0.68, 0.37, 0.19);
          diffuseColor.rgb = mix(diffuseColor.rgb, dustAlbedo, marsDustVeil * 0.78);

          // High water-ice clouds & winter polar hood carry a crisp pale ice-blue/white tint.
          vec3 iceCloudAlbedo = vec3(0.78, 0.85, 0.94);
          vec3 polarHoodAlbedo = vec3(0.70, 0.80, 0.93);
          diffuseColor.rgb = mix(diffuseColor.rgb, polarHoodAlbedo, marsPolarHood * 0.56);
          diffuseColor.rgb = mix(diffuseColor.rgb, iceCloudAlbedo, marsIceCloud * 0.68);
        }
        `,
      );

    if (shader.fragmentShader.includes('#include <lights_fragment_end>')) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <lights_fragment_end>',
        /* glsl */ `
        #include <lights_fragment_end>
        if (uMarsAtmoStrength > 0.01) {
          vec3 atmoN = normalize(vMarsAtmoViewNormal);
          vec3 atmoV = normalize(vMarsAtmoViewDir);
          vec3 atmoSunLocal = normalize(uMarsAtmoSunLocal);
          vec3 atmoDir = normalize(vMarsAtmoLocalPos);
          float muView = clamp(dot(atmoN, atmoV), 0.04, 1.0);
          float sunCos = dot(atmoDir, atmoSunLocal);
          // Optical path across a thin spherical atmosphere increases near the limb (~1/mu).
          float airmass = clamp(1.0 / (muView + 0.11) - 0.88, 0.0, 6.2);
          float limbFactor = 1.0 - exp(-airmass * (0.20 + 0.14 * uMarsDustSeason + 0.24 * marsWeatherData.z));

          // Phase angle for subtle forward scattering boost near crescent/gibbous limbs.
          float cosPhase = dot(-atmoV, normalize(vMarsAtmoSunView));
          float forwardBoost = 1.0 + 0.85 * pow(max(0.0, cosPhase * 0.5 + 0.5), 3.0);

          // Dayside warm butterscotch / salmon atmospheric veil across grazing Martian terrain.
          float dayGate = smoothstep(-0.08, 0.36, sunCos);
          vec3 warmVeilCol = mix(vec3(0.68, 0.36, 0.21), vec3(0.84, 0.54, 0.35), limbFactor);
          float warmVeil = limbFactor * dayGate * (0.28 + 0.24 * marsWeatherData.z) * uMarsAtmoStrength;
          reflectedLight.directDiffuse = mix(reflectedLight.directDiffuse, warmVeilCol * (0.72 + 0.28 * sunCos), warmVeil * 0.42);
          reflectedLight.indirectDiffuse += warmVeilCol * warmVeil * 0.34 * forwardBoost;

          // Signature Martian cool cyan-blue twilight haze concentrated along oblique limbs
          // (where atmospheric airmass 1/mu grows long), avoiding an artificial flat vertical blue
          // stripe across nadir-viewed dark terrain.
          float twilightBand = exp(-pow((sunCos - 0.04) / 0.21, 2.0)) * smoothstep(-0.14, 0.10, sunCos);
          float limbBlue = pow(1.0 - muView, 2.75);
          vec3 coolTwilightCol = mix(vec3(0.24, 0.44, 0.68), vec3(0.46, 0.70, 0.94), limbBlue);
          float twilightStrength = twilightBand * (0.005 + 0.20 * limbBlue) * forwardBoost * uMarsAtmoStrength;
          reflectedLight.indirectDiffuse += coolTwilightCol * twilightStrength;

          // High-altitude (30-55 km) water-ice clouds & polar hood catch sunlight slightly past the surface terminator.
          float highCloudSun = smoothstep(-0.11, 0.10, sunCos) * (1.0 - smoothstep(0.10, 0.30, sunCos));
          float highIce = clamp(marsWeatherData.x * 1.15 + marsWeatherData.y * 0.85, 0.0, 1.0);
          reflectedLight.indirectDiffuse += vec3(0.36, 0.54, 0.80) * highIce * highCloudSun * 0.11 * uMarsAtmoStrength;
        }
        `,
      );
    }
  };
  material.customProgramCacheKey = () => `${previousKey}-mars-surface-atmo-v1`;
  material.userData.marsSurfaceAtmoPatched = true;
  material.needsUpdate = true;
}

const MARS_LIMB_VERT = /* glsl */ `
  varying vec3 vLocalPos;
  void main() {
    vLocalPos = position;
    vec3 transformed = position;
    #include <project_vertex>
  }
`;

const MARS_LIMB_FRAG = /* glsl */ `
  uniform vec3 uMarsAtmoSunLocal;
  uniform vec3 uMarsCamLocal;
  uniform float uMarsPolarRatio;
  uniform float uMarsDustSeason;
  uniform float uMarsDustEvent;
  uniform float uMarsAtmoStrength;
  varying vec3 vLocalPos;

  // Henyey-Greenstein phase function (normalized to 1 at isotropic g=0 for intuitive balance).
  float marsHgPhase(float cosTheta, float g) {
    float g2 = g * g;
    return (1.0 - g2) / max(0.03, pow(1.0 + g2 - 2.0 * g * cosTheta, 1.5));
  }

  // Ray-sphere intersection for sphere of radius R centered at origin.
  vec2 marsRaySphere(vec3 ro, vec3 rd, float R) {
    float b = dot(ro, rd);
    float c = dot(ro, ro) - R * R;
    float disc = b * b - c;
    if (disc < 0.0) return vec2(1e9, -1e9);
    float s = sqrt(disc);
    return vec2(-b - s, -b + s);
  }

  void main() {
    #include <logdepthbuf_fragment>
    if (uMarsAtmoStrength <= 0.005) discard;

    // Work in ellipsoid-normalized space where Mars's oblate surface is an exact unit sphere (R = 1.0)
    // and the outer scattering envelope sits at R_ATMO.
    vec3 invShape = vec3(1.0, 1.0 / uMarsPolarRatio, 1.0);
    vec3 ro = uMarsCamLocal * invShape;
    vec3 pBack = vLocalPos * invShape;
    vec3 rd = normalize(pBack - ro);
    vec3 sunDir = normalize(uMarsAtmoSunLocal * invShape);

    const float R_ATMO = ${MARS_ATMO_OUTER_RADIUS.toFixed(4)};
    vec2 atmoHit = marsRaySphere(ro, rd, R_ATMO);
    if (atmoHit.y <= 0.0) discard;

    float tStart = max(0.0, atmoHit.x);
    float tEnd = atmoHit.y;

    // Slightly inset analytical surface radius (0.996) avoids 1px polygon-facet seams between the
    // tessellated planet mesh and the BackSide limb halo; hardware depthTest already masks interior pixels.
    vec2 planetHit = marsRaySphere(ro, rd, 0.996);
    float b = length(ro - rd * dot(ro, rd));
    bool hitsSurface = planetHit.x > 0.0 && planetHit.x < tEnd;
    if (hitsSurface) {
      tEnd = planetHit.x;
    }
    float segLen = tEnd - tStart;
    if (segLen <= 1e-5) discard;

    float cosTheta = dot(rd, sunDir);
    // Warm iron-oxide dust scatters broadly with moderate forward peak (g=0.52);
    // fine dust & ice crystals exhibit a sharp cyan-blue forward Mie peak (g=0.74) plus Rayleigh wings.
    float phaseDust = 0.55 + 0.45 * clamp(marsHgPhase(cosTheta, 0.52), 0.0, 4.5);
    float phaseRayleigh = 0.75 * (1.0 + cosTheta * cosTheta);
    float phaseBlueFwd = clamp(marsHgPhase(cosTheta, 0.74), 0.0, 7.0);

    // Lower scale height for Martian dust (~11 km -> 0.0115 R visual), taller for CO2/blue haze (~0.022 R).
    float hDust = 0.0115 + 0.0022 * uMarsDustSeason + 0.0025 * uMarsDustEvent;
    float hBlue = 0.0225;
    float dustLoad = 0.88 + 0.34 * uMarsDustSeason + 0.32 * uMarsDustEvent;

    const int STEPS = 8;
    float dt = segLen / float(STEPS);
    vec3 accum = vec3(0.0);
    float opticalDust = 0.0;
    float opticalBlue = 0.0;

    for (int i = 0; i < STEPS; i++) {
      float t = tStart + (float(i) + 0.5) * dt;
      vec3 pos = ro + rd * t;
      float r = length(pos);
      float alt = max(0.0, r - 1.0);
      float outerFade = 1.0 - smoothstep(0.030, R_ATMO - 1.0, alt);

      float rhoDust = exp(-alt / hDust) * outerFade * dustLoad;
      float rhoBlue = exp(-alt / hBlue) * outerFade;

      // Check sunlight reach along the solar ray (planet shadow cylinder with smooth twilight grazing).
      vec3 up = pos / max(r, 1e-5);
      float sunDot = dot(up, sunDir);
      // Tangent ray grazing height above surface when sunDot < 0: r * sqrt(1 - sunDot^2) - 1.
      float sinAngle = sqrt(max(0.0, 1.0 - sunDot * sunDot));
      float rayMinR = sunDot >= 0.0 ? r : r * sinAngle;
      // Smooth refractive / twilight transmission across the geometric shadow boundary.
      float shadowTrans = smoothstep(0.985, 1.007, rayMinR);

      // Solar beam reddening through long grazing dust paths near the terminator.
      float sunAir = clamp(1.0 / (max(sunDot, 0.0) + 0.14), 0.8, 7.5);
      vec3 sunTrans = exp(-vec3(0.14, 0.27, 0.46) * (sunAir * 0.14 * exp(-alt / 0.018)));

      // Accumulate view optical depth for gentle self-attenuation.
      opticalDust += rhoDust * dt;
      opticalBlue += rhoBlue * dt;
      vec3 viewTrans = exp(-(vec3(0.28, 0.44, 0.68) * opticalDust * 1.1 + vec3(0.06, 0.14, 0.28) * opticalBlue * 0.9));

      // Warm salmon-butterscotch lower dust scatter + crisp cyan-blue upper Rayleigh/Mie scatter.
      vec3 dustCol = vec3(0.96, 0.54, 0.31) * rhoDust * phaseDust * 1.65;
      vec3 blueCol = vec3(0.32, 0.62, 0.98) * rhoBlue * (phaseRayleigh * 0.78 + phaseBlueFwd * 0.34) * 1.15;

      // Subtle cool-blue terminator glow where upper atmosphere catches grazing light.
      float twilightAccent = exp(-pow((sunDot + 0.02) / 0.19, 2.0)) * shadowTrans;
      vec3 twilightCol = vec3(0.30, 0.60, 0.95) * rhoBlue * twilightAccent * 0.85;

      accum += (dustCol + blueCol + twilightCol) * sunTrans * viewTrans * shadowTrans * dt;
    }

    // Smooth transition across the polygon silhouette (hardware depthTest handles interior occlusion).
    float diskAtten = mix(0.26, 1.0, smoothstep(0.994, 1.001, b));

    // Backlit forward-scattering ring boost (dramatic during Phobos solar eclipses & crescent views).
    float backlit = smoothstep(0.32, 0.985, cosTheta);
    float ringBoost = mix(1.0, 1.0 + backlit * 1.55, smoothstep(0.995, 1.002, b));

    vec3 color = accum * diskAtten * ringBoost * 1.35 * uMarsAtmoStrength;
    // Soft roll-off prevents harsh clipping when directly backlit while preserving vivid hue separation.
    color = color / (1.0 + color * 0.42);
    float alpha = clamp(max(color.r, max(color.g, color.b)) * 1.45, 0.0, 0.95);
    if (alpha <= 0.002) discard;

    gl_FragColor = vec4(color, alpha);
    #include <colorspace_fragment>
  }
`;

/**
 * Create an oblate analytical raymarched Martian limb-atmosphere mesh.
 * Automatically tracks the rendering camera in local coordinates via onBeforeRender so both
 * the solar-system overview and Phobos landing skies work identically without extra wiring.
 */
export function createMarsAtmosphereShell({
  uniforms = createMarsAtmosphereUniforms(),
  configureMaterial = null,
} = {}) {
  const baseSphere = new THREE.SphereGeometry(1, 72, 48);
  const geometry = createBodyGeometry(bodyModels.mars || { shape: [1, MARS_POLAR_RATIO, 1] }, baseSphere);
  geometry.scale(MARS_ATMO_OUTER_RADIUS, MARS_ATMO_OUTER_RADIUS, MARS_ATMO_OUTER_RADIUS);
  baseSphere.dispose();

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: MARS_LIMB_VERT,
    fragmentShader: MARS_LIMB_FRAG,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    side: THREE.BackSide,
  });
  configureMaterial?.(material);

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'mars-atmosphere-limb';
  mesh.raycast = () => {};
  mesh.renderOrder = 2;

  const invMat = new THREE.Matrix4();
  mesh.onBeforeRender = (_renderer, _scene, camera) => {
    mesh.updateMatrixWorld(false);
    invMat.copy(mesh.matrixWorld).invert();
    uniforms.uMarsCamLocal.value.copy(camera.position).applyMatrix4(invMat);
  };

  return { mesh, material, uniforms };
}
