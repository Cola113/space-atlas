import * as THREE from 'three';
import { ringSystemFor } from '../ring-systems.js';
import { createRingScatteringTexture, SCATTERING_ROW_BASE, shippedScatteringTable } from '../ring-multiple-scattering.js';
import { RING_PHOTOMETRY_GLSL, RING_DISPLAY_LEVEL } from '../ring-photometry.js';
import { RING_PHASE_G, RING_SURGE_SCALE_RAD } from '../ring-optics.js';

// Analytical ray-plane Saturn ring renderer for close/embedded ring moons (e.g. Pan inside
// the 325 km Encke Gap of Saturn's A Ring, 162.5 km from both A-ring walls).
// Eliminates near-plane camera clipping completely while sharing the exact measured
// 401-region PDS COUVIS optical-depth table, Chandrasekhar multiple-scattering slab
// photometry, oblate Saturn shadow, and physical sky-depth ordering.

const PROFILE_BINS = 4096;
const R_MIN_KM = 66900.0;
const R_MAX_KM = 140400.0;
const ENCKE_INNER_KM = 133421.0;
const ENCKE_OUTER_KM = 133746.0;
const KEELER_INNER_KM = 136505.0;
const KEELER_OUTER_KM = 136530.0;
const F_RING_CENTER_KM = 140220.0;
const F_RING_HALF_W_KM = 55.0;

function sampleRegion(regions, rKm) {
  for (let k = 0; k < regions.length; k++) {
    const reg = regions[k];
    if (rKm >= reg[1] && rKm <= reg[2]) {
      return { tau: reg[3], albedo: reg[4], surge: reg[5], colour: reg[6] ?? 1.0, regionIdx: k };
    }
  }
  return null;
}

function buildRingProfileTextures(system) {
  const dataA = new Uint8Array(PROFILE_BINS * 4); // [tau/3.5, albedo, surge, (colourRatio-0.5)/2.0]
  const dataB = new Uint8Array(PROFILE_BINS * 4); // [regionIdxLo, regionIdxHi, fRingFlag, 255]
  const regions = system.regions;
  // Neighboring A-ring properties used inside the Encke/Keeler bins so LinearFilter never
  // bleeds zero optical depth across the analytically anti-aliased gap walls.
  const enckeWallSample = sampleRegion(regions, ENCKE_INNER_KM - 10) || { tau: 0.65, albedo: 0.55, surge: 0.4, colour: 1.0, regionIdx: 0 };
  const keelerWallSample = sampleRegion(regions, KEELER_INNER_KM - 10) || enckeWallSample;

  for (let i = 0; i < PROFILE_BINS; i++) {
    const rKm = R_MIN_KM + ((i + 0.5) / PROFILE_BINS) * (R_MAX_KM - R_MIN_KM);
    let tau = 0, albedo = 0.5, surge = 0.35, colour = 1.0, regionIdx = 0, fFlag = 0;

    if (rKm >= ENCKE_INNER_KM && rKm <= ENCKE_OUTER_KM) {
      ({ tau, albedo, surge, colour, regionIdx } = enckeWallSample);
    } else if (rKm >= KEELER_INNER_KM && rKm <= KEELER_OUTER_KM) {
      ({ tau, albedo, surge, colour, regionIdx } = keelerWallSample);
    } else if (Math.abs(rKm - F_RING_CENTER_KM) <= F_RING_HALF_W_KM) {
      const fNorm = 1.0 - Math.abs(rKm - F_RING_CENTER_KM) / F_RING_HALF_W_KM;
      tau = 0.14 * fNorm * fNorm;
      albedo = 0.62;
      surge = 0.45;
      colour = 1.06;
      regionIdx = regions.length - 1;
      fFlag = 255;
    } else {
      const hit = sampleRegion(regions, rKm);
      if (hit) ({ tau, albedo, surge, colour, regionIdx } = hit);
    }

    const idx = i * 4;
    dataA[idx + 0] = Math.min(255, Math.round(Math.min(tau / 3.5, 1.0) * 255));
    dataA[idx + 1] = Math.min(255, Math.round(Math.min(albedo, 1.0) * 255));
    dataA[idx + 2] = Math.min(255, Math.round(Math.min(surge, 1.0) * 255));
    dataA[idx + 3] = Math.min(255, Math.max(0, Math.round(((colour - 0.5) / 2.0) * 255)));

    dataB[idx + 0] = regionIdx & 255;
    dataB[idx + 1] = (regionIdx >> 8) & 255;
    dataB[idx + 2] = fFlag;
    dataB[idx + 3] = 255;
  }

  const makeTex = (data, filter) => {
    const tex = new THREE.DataTexture(data, PROFILE_BINS, 1, THREE.RGBAFormat);
    tex.minFilter = filter;
    tex.magFilter = filter;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    return tex;
  };
  return {
    profileA: makeTex(dataA, THREE.LinearFilter),
    profileB: makeTex(dataB, THREE.NearestFilter),
  };
}

export function createPanEnckeRings({ scene, depthRange }) {
  const system = ringSystemFor('saturn');
  const scatteringRows = Object.values(shippedScatteringTable().systems)
    .reduce((total, entry) => total + 2 * entry.regions.length, 0);
  const { profileA, profileB } = buildRingProfileTextures(system);
  const scatteringTex = createRingScatteringTexture().texture;

  const uniforms = {
    uObsSatKm: { value: new THREE.Vector3(133600, 0, -12) },
    uLocalToSat: { value: new THREE.Matrix3() },
    uSunSat: { value: new THREE.Vector3(1, 0, 0) },
    uSkyDepthRange: depthRange,
    uProfileA: { value: profileA },
    uProfileB: { value: profileB },
    uRingScattering: { value: scatteringTex },
    uRingScatteringRow: { value: SCATTERING_ROW_BASE.saturn ?? 0 },
    uRingScatteringRows: { value: scatteringRows },
    uRingPhaseG: { value: system.phaseG ?? RING_PHASE_G },
    uRingSurgeScale: { value: RING_SURGE_SCALE_RAD },
    uRingLight: { value: 2.2 },
    uRingDisplayLevel: { value: RING_DISPLAY_LEVEL },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      varying vec3 vLocalDir;
      varying vec3 vViewDir;
      void main() {
        vLocalDir = position;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewDir = mvPos.xyz;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uObsSatKm;
      uniform mat3 uLocalToSat;
      uniform vec3 uSunSat;
      uniform vec2 uSkyDepthRange;
      uniform sampler2D uProfileA;
      uniform sampler2D uProfileB;
      uniform sampler2D uRingScattering;
      uniform float uRingScatteringRow;
      uniform float uRingScatteringRows;
      uniform float uRingPhaseG;
      uniform float uRingSurgeScale;
      uniform float uRingLight;
      uniform float uRingDisplayLevel;
      varying vec3 vLocalDir;
      varying vec3 vViewDir;
      ${RING_PHOTOMETRY_GLSL}

      const float R_MIN = ${R_MIN_KM.toFixed(1)};
      const float R_MAX = ${R_MAX_KM.toFixed(1)};
      const float ENCKE_IN = ${ENCKE_INNER_KM.toFixed(1)};
      const float ENCKE_OUT = ${ENCKE_OUTER_KM.toFixed(1)};
      const float KEELER_IN = ${KEELER_INNER_KM.toFixed(1)};
      const float KEELER_OUT = ${KEELER_OUTER_KM.toFixed(1)};
      const vec3 SATURN_AXES = vec3(60268.0, 60268.0, 54364.0);

      float eHash(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 31.7);
        return fract(p.x * p.y);
      }
      float eNoise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(eHash(i), eHash(i + vec2(1.0, 0.0)), f.x),
          mix(eHash(i + vec2(0.0, 1.0)), eHash(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }

      // Evaluate ring colour (premultiplied by alpha) & hit distance along one ray in Saturn frame.
      vec4 evalRingRay(vec3 rdSat, vec3 sunDir, float obsAz, float pxStepZ, out float hitT) {
        hitT = 1e9;
        if (abs(rdSat.z) < 1e-6) return vec4(0.0);
        float t = -uObsSatKm.z / rdSat.z;
        if (t <= 1.0) return vec4(0.0);

        vec3 hit = uObsSatKm + t * rdSat;
        float rKm = length(hit.xy);
        float drPx = max(t * pxStepZ / max(abs(rdSat.z), 1e-4), 1.0);
        float outerFeather = max(2.0, min(drPx * 0.6, 220.0));
        float spanMask = smoothstep(R_MIN - outerFeather, R_MIN + outerFeather, rKm)
          * (1.0 - smoothstep(R_MAX - outerFeather, R_MAX + outerFeather, rKm));
        if (spanMask < 0.002) return vec4(0.0);

        // Physical azimuthal arc length in km around Saturn (avoids raw-angle stretching near Pan).
        float az = atan(hit.y, hit.x);
        float dAz = atan(sin(az - obsAz), cos(az - obsAz));
        float arcKm = dAz * rKm;

        // Subtle Cassini-observed Pan gravitational wake scallops along the immediate Encke walls
        // (physical wake wavelength lambda = 3*pi*deltaR ~ 1527 km at 162 km wall offset).
        float nearWall = smoothstep(4200.0, 180.0, t);
        float distToEncke = min(abs(rKm - ENCKE_IN), abs(rKm - ENCKE_OUT));
        float wakeOffset = nearWall * 3.6 * sin(arcKm * 0.00411) * smoothstep(260.0, 0.0, distToEncke);
        float sampleR = rKm + wakeOffset;

        // Smooth sub-pixel anti-aliasing at Encke & Keeler gap walls.
        float gapFeather = max(1.2, min(drPx * 0.65, 60.0));
        float enckeMask = smoothstep(0.0, gapFeather, max(ENCKE_IN - sampleR, sampleR - ENCKE_OUT));
        float keelerMask = smoothstep(0.0, gapFeather, max(KEELER_IN - sampleR, sampleR - KEELER_OUT));
        float gapEdge = enckeMask * keelerMask * spanMask;
        if (gapEdge < 0.004) return vec4(0.0);

        float u = clamp((sampleR - R_MIN) / (R_MAX - R_MIN), 0.0, 1.0);
        vec4 pA = texture2D(uProfileA, vec2(u, 0.5));
        vec4 pB = texture2D(uProfileB, vec2(u, 0.5));
        float tau = pA.r * 3.5;
        if (tau < 0.0005) return vec4(0.0);

        float albedo = pA.g;
        float surge = pA.b;
        float colourRatio = 0.5 + pA.a * 2.0;
        float region = floor(pB.r * 255.0 + pB.g * 255.0 * 256.0 + 0.5);

        // Nyquist footprint-filtered near-field density waves & isotropic km-scale ice grain:
        // each frequency attenuates smoothly to 0 before aliasing (zero moire, zero radial wedges).
        float midField = smoothstep(14000.0, 220.0, t);
        float w1 = smoothstep(2.2, 0.6, drPx * 0.042);
        float w2 = smoothstep(2.2, 0.6, drPx * 0.118);
        float w3 = smoothstep(2.2, 0.6, drPx * 0.295);
        float densityWaves = 1.0
          + midField * (0.24 * w1 * sin(sampleR * 0.042)
                      + 0.18 * w2 * cos(sampleR * 0.118 + 0.9)
                      + 0.12 * w3 * sin(sampleR * 0.295 - 0.5));
        float grainFade = nearWall * smoothstep(3.5, 1.0, drPx);
        float microGrain = 1.0 + grainFade * 0.16 * (eNoise(vec2(sampleR * 0.18, arcKm * 0.18)) - 0.5);
        float ringletMod = clamp(densityWaves * microGrain, 0.52, 1.42);
        tau *= ringletMod;

        // Exact oblate Saturn shadow test on the ring plane.
        vec3 pS = hit / SATURN_AXES;
        vec3 dS = sunDir / SATURN_AXES;
        float aQ = dot(dS, dS);
        float bQ = dot(pS, dS);
        float cQ = dot(pS, pS) - 1.0;
        float litFactor = 1.0;
        if (bQ < 0.0) {
          float disc = bQ * bQ - aQ * cQ;
          if (disc > 0.0) litFactor = 1.0 - smoothstep(0.0, 0.008, disc / max(aQ, 1e-5));
        }

        // Shared Chandrasekhar slab photometry (reflected vs transmitted depending on sun & viewer side).
        vec3 viewDir = normalize(-rdSat);
        float mu = max(abs(viewDir.z), 0.02);
        float mu0 = max(abs(sunDir.z), 0.02);
        float cosAlpha = dot(viewDir, sunDir);
        bool sameSide = (viewDir.z * sunDir.z) >= 0.0;
        float iOverF = sameSide
          ? ringSlabReflectance(tau, albedo, mu, mu0, cosAlpha, region, uRingPhaseG)
          : ringSlabTransmittance(tau, albedo, mu, mu0, cosAlpha, region, uRingPhaseG);
        iOverF = max(iOverF, 0.0) * ringOppositionSurge(cosAlpha, surge);

        vec3 tint = ringParticleColour(colourRatio);
        float crestBoost = mix(1.0, 0.78 + 0.38 * clamp(ringletMod, 0.52, 1.42), midField * 0.75);
        vec3 litCol = tint * ((iOverF * uRingLight * uRingDisplayLevel * crestBoost) * litFactor + 0.014 * albedo * (1.0 - litFactor));

        // Delicate sunlit rim sheen where sunlight skims the immediate 162 km Encke wall ice edge.
        float wallEdge = exp(-pow(distToEncke / 20.0, 2.0)) * nearWall * litFactor;
        litCol += vec3(1.0, 0.97, 0.90) * wallEdge * 0.14;

        float slabAlpha = 1.0 - exp(-tau / max(mu * 1.35, 0.04));
        float alpha = clamp(slabAlpha * mix(1.0, 0.76 + 0.20 * clamp(ringletMod, 0.52, 1.38), midField) * gapEdge, 0.0, 0.96);
        hitT = t;
        return vec4(litCol * alpha, alpha);
      }

      void main() {
        vec3 rdCenter = normalize(uLocalToSat * normalize(vLocalDir));
        vec3 dRdDx = dFdx(rdCenter);
        vec3 dRdDy = dFdy(rdCenter);
        vec2 gradZ = vec2(dRdDx.z, dRdDy.z);
        float pxStepZ = max(length(gradZ), 1e-5);

        // Early out: the entire pixel lies on the non-intersecting hemisphere of the ring plane.
        float zSign = uObsSatKm.z >= 0.0 ? -1.0 : 1.0;
        if (rdCenter.z * zSign + 0.65 * pxStepZ <= 1e-6) discard;

        vec2 gradDir = gradZ / pxStepZ;
        vec3 stepVec = dRdDx * gradDir.x + dRdDy * gradDir.y;
        vec3 sunDir = normalize(uSunSat);
        float obsAz = atan(uObsSatKm.y, uObsSatKm.x);

        // 4-tap vertical supersampling across the pixel's ring-plane footprint eliminates both
        // far-horizon speckling and pixel dropout along the narrow Encke Gap tangent vanishing point.
        vec4 accum = vec4(0.0);
        float minT = 1e9;
        for (int i = 0; i < 4; i++) {
          float offset = (float(i) - 1.5) * 0.25;
          vec3 rdSample = normalize(rdCenter + stepVec * offset);
          float hitT;
          vec4 s = evalRingRay(rdSample, sunDir, obsAz, pxStepZ * 0.5, hitT);
          accum += s;
          if (s.a > 0.001) minT = min(minT, hitT);
        }

        float alpha = accum.a * 0.25;
        if (alpha < 0.002) discard;
        vec3 colour = accum.rgb / max(accum.a, 1e-4);

        gl_FragColor = vec4(colour, alpha);
        float viewZKm = minT * max(-normalize(vViewDir).z, 1e-4);
        gl_FragDepth = 0.91 + 0.08 * clamp(log(max(uSkyDepthRange.x, viewZKm) / uSkyDepthRange.x) / uSkyDepthRange.y, 0.0, 1.0);
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.BackSide,
  });

  const mesh = new THREE.Mesh(new THREE.SphereGeometry(520, 64, 36), material);
  mesh.name = 'sky-pan-encke-rings';
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  scene.add(mesh);

  return {
    mesh,
    dispose() {
      profileA.dispose();
      profileB.dispose();
      scatteringTex.dispose();
    },
    update(frame) {
      const sat = frame.targets.Saturn;
      if (!sat?.orientation) { mesh.visible = false; return; }
      mesh.visible = true;
      const b = sat.orientation;
      // Saturn equatorial axes expressed in observer's local ENU frame:
      const sx = frame.local(b.prime).normalize();
      const sy = frame.local(b.east).normalize();
      const sz = frame.local(b.north).normalize();
      // Matrix converting a local ENU vector v to Saturn-equatorial components [dot(v,sx), dot(v,sy), dot(v,sz)]:
      uniforms.uLocalToSat.value.set(
        sx.x, sx.y, sx.z,
        sy.x, sy.y, sy.z,
        sz.x, sz.y, sz.z,
      );
      // Observer position relative to Saturn center in Saturn equatorial frame (exact km!):
      const obsRelJ2000 = frame.observerKm.clone().sub(sat.positionKm);
      uniforms.uObsSatKm.value.set(
        obsRelJ2000.dot(b.prime),
        obsRelJ2000.dot(b.east),
        obsRelJ2000.dot(b.north),
      );
      // Sun direction at Saturn expressed in Saturn equatorial frame:
      const sunJ2000 = sat.positionKm.clone().negate().normalize();
      uniforms.uSunSat.value.set(
        sunJ2000.dot(b.prime),
        sunJ2000.dot(b.east),
        sunJ2000.dot(b.north),
      ).normalize();
    },
  };
}
