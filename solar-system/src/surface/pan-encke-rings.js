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

const PROFILE_BINS = 2048;
const R_MIN_KM = 66900.0;
const R_MAX_KM = 140400.0;
const ENCKE_INNER_KM = 133421.0;
const ENCKE_OUTER_KM = 133746.0;
const KEELER_INNER_KM = 136505.0;
const KEELER_OUTER_KM = 136530.0;
const F_RING_CENTER_KM = 140220.0;
const F_RING_HALF_W_KM = 55.0;

function buildRingProfileTextures(system) {
  const dataA = new Uint8Array(PROFILE_BINS * 4); // [tau/3.5, albedo, surge, (colourRatio-0.5)/2.0]
  const dataB = new Uint8Array(PROFILE_BINS * 4); // [regionIdxLo, regionIdxHi, fRingFlag, 255]
  const regions = system.regions;

  for (let i = 0; i < PROFILE_BINS; i++) {
    const rKm = R_MIN_KM + ((i + 0.5) / PROFILE_BINS) * (R_MAX_KM - R_MIN_KM);
    let tau = 0, albedo = 0.5, surge = 0.35, colour = 1.0, regionIdx = 0, fFlag = 0;

    if (rKm >= ENCKE_INNER_KM && rKm <= ENCKE_OUTER_KM) {
      // Clear Encke Gap surrounding Pan; keep ultra-faint dusty ringlet trace near center.
      tau = 0;
    } else if (rKm >= KEELER_INNER_KM && rKm <= KEELER_OUTER_KM) {
      tau = 0;
    } else if (Math.abs(rKm - F_RING_CENTER_KM) <= F_RING_HALF_W_KM) {
      const fNorm = 1.0 - Math.abs(rKm - F_RING_CENTER_KM) / F_RING_HALF_W_KM;
      tau = 0.14 * fNorm * fNorm;
      albedo = 0.62;
      surge = 0.45;
      colour = 1.06;
      regionIdx = regions.length - 1;
      fFlag = 255;
    } else {
      for (let k = 0; k < regions.length; k++) {
        const reg = regions[k];
        if (rKm >= reg[1] && rKm <= reg[2]) {
          tau = reg[3];
          albedo = reg[4];
          surge = reg[5];
          colour = reg[6] ?? 1.0;
          regionIdx = k;
          break;
        }
      }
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

  const makeTex = data => {
    const tex = new THREE.DataTexture(data, PROFILE_BINS, 1, THREE.RGBAFormat);
    tex.minFilter = THREE.NearestFilter;
    tex.magFilter = THREE.NearestFilter;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    return tex;
  };
  return { profileA: makeTex(dataA), profileB: makeTex(dataB) };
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
      void main() {
        vLocalDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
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
      ${RING_PHOTOMETRY_GLSL}

      const float R_MIN = ${R_MIN_KM.toFixed(1)};
      const float R_MAX = ${R_MAX_KM.toFixed(1)};
      const float ENCKE_IN = ${ENCKE_INNER_KM.toFixed(1)};
      const float ENCKE_OUT = ${ENCKE_OUTER_KM.toFixed(1)};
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

      void main() {
        vec3 rdSat = normalize(uLocalToSat * normalize(vLocalDir));
        if (abs(rdSat.z) < 1e-6) discard;
        float t = -uObsSatKm.z / rdSat.z;
        if (t <= 1.0) discard;

        vec3 hit = uObsSatKm + t * rdSat;
        float rKm = length(hit.xy);
        if (rKm < R_MIN || rKm > R_MAX) discard;

        // Subtle Cassini-observed Pan gravitational wake scallops along the immediate Encke Gap walls (~162 km away).
        float az = atan(hit.y, hit.x);
        float obsAz = atan(uObsSatKm.y, uObsSatKm.x);
        float dAz = atan(sin(az - obsAz), cos(az - obsAz));
        float nearWall = smoothstep(4200.0, 180.0, t);
        float distToEncke = min(abs(rKm - ENCKE_IN), abs(rKm - ENCKE_OUT));
        float wakeOffset = nearWall * 4.8 * sin(dAz * 180.0) * smoothstep(260.0, 0.0, distToEncke);
        float sampleR = rKm + wakeOffset;

        // Smooth sub-pixel anti-aliasing at Encke & Keeler gap walls so close-range edges stay crisp, never jagged.
        float drPerPx = max(1.2, t * 0.0016);
        float enckeMask = smoothstep(0.0, drPerPx, max(ENCKE_IN - sampleR, sampleR - ENCKE_OUT));
        float keelerMask = smoothstep(0.0, drPerPx, max(136505.0 - sampleR, sampleR - 136530.0));
        float gapEdge = enckeMask * keelerMask;
        if (gapEdge < 0.004) discard;

        float u = clamp((sampleR - R_MIN) / (R_MAX - R_MIN), 0.0, 1.0);
        vec4 pA = texture2D(uProfileA, vec2(u, 0.5));
        vec4 pB = texture2D(uProfileB, vec2(u, 0.5));
        float tau = pA.r * 3.5;
        if (tau < 0.0005) discard;

        float albedo = pA.g;
        float surge = pA.b;
        float colourRatio = 0.5 + pA.a * 2.0;
        float region = floor(pB.r * 255.0 + pB.g * 255.0 * 256.0 + 0.5);

        // Cassini-observed A-ring spiral density/bending waves & icy ringlet bands visible in the 162–12,000 km near field.
        // Without near-field ringlet contrast, extreme grazing perspective stretches ~2 km of A-ring into a flat ribbon.
        float midField = smoothstep(18000.0, 220.0, t);
        float densityWaves = 1.0
          + midField * (0.28 * sin(sampleR * 0.042)
                      + 0.22 * cos(sampleR * 0.118 + 0.9)
                      + 0.16 * sin(sampleR * 0.295 - 0.5)
                      + 0.10 * cos(sampleR * 0.640 + dAz * 24.0));
        float microGrain = 1.0 + nearWall * 0.26 * (eNoise(vec2(sampleR * 0.22, dAz * 2200.0)) - 0.5);
        float ringletMod = clamp(densityWaves * microGrain, 0.42, 1.55);
        tau *= ringletMod;

        // Exact oblate Saturn shadow test on the ring plane.
        vec3 sunDir = normalize(uSunSat);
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

        // Shared Chandrasekhar slab photometry (reflected vs transmitted depending on sun & viewer side of plane).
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
        // Subtle radial color/brightness modulation across near-field density-wave crests & translucent troughs.
        float crestBoost = mix(1.0, 0.72 + 0.48 * clamp(ringletMod, 0.45, 1.45), midField * 0.85);
        // Gentle close-range sunlit ice-particle sparkle along the 162 km Encke wall cliff.
        float sparkle = nearWall * pow(clamp(eHash(vec2(floor(sampleR * 1.4), floor(dAz * 9000.0))), 0.0, 1.0), 14.0) * 0.42;
        vec3 litCol = tint * ((iOverF * uRingLight * uRingDisplayLevel * crestBoost + sparkle) * litFactor + 0.014 * albedo * (1.0 - litFactor));
        // Keep translucent density-wave troughs slightly permeable (~0.58-0.93) so Saturn's cloud bands softly show through!
        float slabAlpha = 1.0 - exp(-tau / max(mu * 1.35, 0.04));
        float alpha = clamp(slabAlpha * mix(1.0, 0.68 + 0.27 * clamp(ringletMod, 0.45, 1.35), midField) * gapEdge, 0.0, 0.94);
        // Delicate sunlit rim glow where sunlight skims the immediate 162 km Encke wall ice edge.
        float wallEdge = exp(-pow(distToEncke / 24.0, 2.0)) * nearWall * litFactor;
        litCol += vec3(1.0, 0.97, 0.90) * wallEdge * 0.18;

        gl_FragColor = vec4(litCol, alpha);
        gl_FragDepth = 0.91 + 0.08 * clamp(log(max(uSkyDepthRange.x, t) / uSkyDepthRange.x) / uSkyDepthRange.y, 0.0, 1.0);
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
  mesh.renderOrder = 1;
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
