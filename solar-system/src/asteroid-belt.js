import * as THREE from 'three';
import { DISPLAY_LONGITUDE_OFFSET } from './sky-coordinates.js';

// Astronomical constants for the statistical Main Asteroid Belt display model.
// Individual background asteroids are a deterministic procedural population
// shaped by real Main Belt orbital resonances and DeMeo & Carry (2013) radial
// taxonomic gradients; only 1 Ceres and 4 Vesta use catalogue JPL ephemerides.
export const J2000_MS = Date.UTC(2000, 0, 1, 12, 0, 0);
export const MS_PER_DAY = 86400000;
export const GAUSS_K_RAD_PER_DAY = 0.01720209895;

export const MARS_APHELION_AU = 1.6660;  // Real Mars aphelion q_max = a(1 + e)
export const MAIN_BELT_INNER_AU = 2.065; // 4:1 Jupiter resonance
export const MAIN_BELT_OUTER_AU = 3.278; // 2:1 Jupiter resonance (Hecuba wall)
export const OUTER_SKIRT_MAX_AU = 3.66;  // Sparse Cybele outer transition

export const JUPITER_ORBIT_AU = 5.202887;
export const JUPITER_MEAN_MOTION_RAD_PER_DAY = GAUSS_K_RAD_PER_DAY / Math.pow(JUPITER_ORBIT_AU, 1.5);
export const TROJAN_LIBRATION_RAD_PER_DAY = (Math.PI * 2) / (150 * 365.25); // ~150 yr real tadpole libration
export const TROJAN_L4_FRACTION = 0.58;  // Observed L4 (Greek) > L5 (Trojan) asymmetry (Grav et al. 2011)
export const TROJAN_MIN_JUPITER_ANGLE_DEG = 29; // Clears Jupiter & outer irregular moon Himalia comfortably

export const KIRKWOOD_GAPS = Object.freeze([
  { label: '3:1', aAu: 2.501, sigmaAu: 0.044, depth: 0.86 },
  { label: '5:2', aAu: 2.824, sigmaAu: 0.038, depth: 0.78 },
  { label: '7:3', aAu: 2.957, sigmaAu: 0.028, depth: 0.60 },
]);

const TWO_PI = Math.PI * 2;
const DEG2RAD = Math.PI / 180;
const COS_OFFSET = Math.cos(DISPLAY_LONGITUDE_OFFSET);
const SIN_OFFSET = Math.sin(DISPLAY_LONGITUDE_OFFSET);

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

// Deterministic PRNG (Mulberry32) so the procedural population is identical across runs.
function createRng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Resolve display radial anchors from the Solar System's Mars and Jupiter orbits.
 * Anchor the inner scale at Mars's display aphelion (~1.666 AU) so the belt maintains
 * a clean visual margin outside Mars throughout its eccentric orbit (e = 0.0934)
 * while preserving proportional AU spacing out to Jupiter.
 */
export function resolveBeltLayout({ bodies, physicalData }) {
  const mars = bodies.find((b) => b.id === 'mars');
  const jupiter = bodies.find((b) => b.id === 'jupiter');
  const marsOrbit = mars?.orbit ?? 50.35;
  const jupiterOrbit = jupiter?.orbit ?? 87.80;
  const marsAu = physicalData?.mars?.orbitAU ?? 1.52371034;
  const jupiterAu = physicalData?.jupiter?.orbitAU ?? 5.202887;
  const marsAphelionDisplay = marsOrbit * (MARS_APHELION_AU / marsAu);
  const innerAnchorDisplay = marsOrbit * 1.074;
  const unitsPerAu = (jupiterOrbit - innerAnchorDisplay) / Math.max(1e-6, jupiterAu - MARS_APHELION_AU);

  const auToDisplayRadius = (aAu) => innerAnchorDisplay + (aAu - MARS_APHELION_AU) * unitsPerAu;
  const displayRadiusToAu = (rDisp) => MARS_APHELION_AU + (rDisp - innerAnchorDisplay) / unitsPerAu;

  return Object.freeze({
    marsOrbit,
    marsAphelionDisplay,
    jupiterOrbit,
    marsAu,
    jupiterAu,
    innerAnchorDisplay,
    unitsPerAu,
    innerCoreRadius: auToDisplayRadius(MAIN_BELT_INNER_AU),
    outerCoreRadius: auToDisplayRadius(MAIN_BELT_OUTER_AU),
    outerSkirtRadius: auToDisplayRadius(OUTER_SKIRT_MAX_AU),
    gapRadii: Object.freeze(
      KIRKWOOD_GAPS.map((gap) => ({
        ...gap,
        displayRadius: auToDisplayRadius(gap.aAu),
        sigmaDisplay: gap.sigmaAu * unitsPerAu,
      })),
    ),
    auToDisplayRadius,
    displayRadiusToAu,
  });
}

/**
 * Empirical Main Belt semi-major axis density profile (normalized ~[0, 1]),
 * featuring three main-belt lobes (inner / middle / outer), Kirkwood resonant
 * depletions (3:1, 5:2, 7:3), a steep 2:1 outer wall, and a faint Cybele skirt.
 */
export function mainBeltDensity(aAu) {
  if (aAu < 2.02 || aAu > OUTER_SKIRT_MAX_AU + 0.04) return 0;

  const innerRamp = smoothstep(2.03, 2.20, aAu);
  const outerWall = 1 - smoothstep(3.21, 3.34, aAu);

  // Broad three-zone population envelope reflecting major asteroid families.
  const innerLobe = 0.78 * Math.exp(-(((aAu - 2.33) / 0.21) ** 2));
  const middleLobe = 0.96 * Math.exp(-(((aAu - 2.68) / 0.24) ** 2));
  const outerLobe = 0.92 * Math.exp(-(((aAu - 3.09) / 0.23) ** 2));
  const core = innerRamp * outerWall * Math.min(1, 0.24 + innerLobe + middleLobe + outerLobe);

  // Sparse Cybele outer transition softening the 2:1 edge.
  const cybele =
    smoothstep(3.22, 3.35, aAu) *
    (1 - smoothstep(3.46, OUTER_SKIRT_MAX_AU, aAu)) *
    0.075;

  let resonance = 1;
  for (const gap of KIRKWOOD_GAPS) {
    const z = (aAu - gap.aAu) / gap.sigmaAu;
    resonance *= 1 - gap.depth * Math.exp(-z * z);
  }

  return Math.max(0, core * resonance + cybele);
}

/**
 * Kepler's Third Law heliocentric mean motion in rad/day.
 */
export function meanMotionRadPerDay(aAu) {
  return GAUSS_K_RAD_PER_DAY / Math.pow(aAu, 1.5);
}

/**
 * Solve Kepler's equation E - e*sin(E) = M with 2 Newton-Raphson iterations
 * (sub-1e-9 rad accuracy for main-belt eccentricities e <= 0.28).
 */
export function solveEccentricAnomaly(M, e) {
  const m = ((M % TWO_PI) + TWO_PI) % TWO_PI;
  let E = m + e * Math.sin(m) + 0.5 * e * e * Math.sin(2 * m);
  for (let iter = 0; iter < 2; iter++) {
    E -= (E - e * Math.sin(E) - m) / (1 - e * Math.cos(E));
  }
  return E;
}

/**
 * Transform an ecliptic perifocal unit vector into Solar Atlas scene coordinates
 * (matching sky-coordinates.js eclipticToScene: +Y is ecliptic north, prograde is CCW from +Y).
 */
function eclipticToSceneXYZ(xe, ye, ze) {
  return [
    COS_OFFSET * xe + SIN_OFFSET * ye,
    ze,
    SIN_OFFSET * xe - COS_OFFSET * ye,
  ];
}

/**
 * Compute scene-space Keplerian basis vectors P and Q for a display orbit.
 * Scene position at eccentric anomaly E is: P * (cos(E) - eDisp) + Q * sin(E).
 */
export function orbitBasisInScene({ rDisplay, eDisplay, incRad, nodeRad, argPeriRad }) {
  const cosO = Math.cos(nodeRad);
  const sinO = Math.sin(nodeRad);
  const cosW = Math.cos(argPeriRad);
  const sinW = Math.sin(argPeriRad);
  const cosI = Math.cos(incRad);
  const sinI = Math.sin(incRad);

  const pxE = cosO * cosW - sinO * sinW * cosI;
  const pyE = sinO * cosW + cosO * sinW * cosI;
  const pzE = sinW * sinI;

  const qxE = -cosO * sinW - sinO * cosW * cosI;
  const qyE = -sinO * sinW + cosO * cosW * cosI;
  const qzE = cosW * sinI;

  const [pxS, pyS, pzS] = eclipticToSceneXYZ(pxE, pyE, pzE);
  const [qxS, qyS, qzS] = eclipticToSceneXYZ(qxE, qyE, qzE);
  const minor = rDisplay * Math.sqrt(Math.max(1e-6, 1 - eDisplay * eDisplay));

  return {
    p: [pxS * rDisplay, pyS * rDisplay, pzS * rDisplay],
    q: [qxS * minor, qyS * minor, qzS * minor],
  };
}

/**
 * Evaluate a single generated asteroid's 3D scene position at a UTC timestamp.
 */
export function evaluateAsteroidPosition(record, dateMs) {
  const days = (dateMs - J2000_MS) / MS_PER_DAY;
  const M = record.m0 + record.n * days;
  const E = solveEccentricAnomaly(M, record.eDisplay);
  const c = Math.cos(E) - record.eDisplay;
  const s = Math.sin(E);
  return [
    record.p[0] * c + record.q[0] * s,
    record.p[1] * c + record.q[1] * s,
    record.p[2] * c + record.q[2] * s,
  ];
}

// Taxonomic palette (sRGB hex converted to linear RGB for shader rendering).
// Inner belt: warm stony S/V silicates; middle: S/M/C mix; outer: dark cool C and muted P/D.
// Jupiter Trojans (NASA Lucy / Emery et al. 2011): predominantly reddish-brown D-type + dark P/C-type.
const TAXONOMY_COLORS = Object.freeze({
  V: [new THREE.Color('#ddd0bc'), new THREE.Color('#cfc0a9')],
  S: [new THREE.Color('#c8b397'), new THREE.Color('#b79f84'), new THREE.Color('#bfa98f')],
  M: [new THREE.Color('#b6bcc4'), new THREE.Color('#a8adb4')],
  C: [new THREE.Color('#7f8896'), new THREE.Color('#6f7785'), new THREE.Color('#8d949e')],
  D: [new THREE.Color('#968379'), new THREE.Color('#88766e')],
  TD: [new THREE.Color('#c69479'), new THREE.Color('#b48269'), new THREE.Color('#cfa084')],
  TP: [new THREE.Color('#95929a'), new THREE.Color('#848792')],
});

function pickTaxonomy(aAu, rng) {
  const t = clamp((aAu - MAIN_BELT_INNER_AU) / (MAIN_BELT_OUTER_AU - MAIN_BELT_INNER_AU), 0, 1);
  // Radial probabilities inspired by DeMeo & Carry (2013, 2014).
  const pV = aAu >= 2.24 && aAu <= 2.48 ? 0.14 : 0.02;
  const pS = Math.max(0.08, 0.74 * (1 - t) * (1 - 0.35 * t));
  const pM = 0.08 + 0.08 * Math.exp(-(((aAu - 2.70) / 0.26) ** 2));
  const pD = 0.03 + 0.18 * smoothstep(2.95, 3.55, aAu);
  const total = pV + pS + pM + pD;
  const scale = total > 0.92 ? 0.92 / total : 1;
  const u = rng();

  let type = 'C';
  if (u < pV * scale) type = 'V';
  else if (u < (pV + pS) * scale) type = 'S';
  else if (u < (pV + pS + pM) * scale) type = 'M';
  else if (u < (pV + pS + pM + pD) * scale) type = 'D';

  const palette = TAXONOMY_COLORS[type];
  const base = palette[Math.floor(rng() * palette.length)];
  const shade = 0.88 + rng() * 0.24;
  const albedo =
    type === 'V' ? 1.18 :
    type === 'S' ? 1.04 :
    type === 'M' ? 1.00 :
    type === 'D' ? 0.72 : 0.68;

  return {
    type,
    color: [base.r * shade, base.g * shade, base.b * shade],
    albedo: albedo * (0.86 + rng() * 0.28),
  };
}

/**
 * Deterministically generate the Main Belt synthetic orbital population.
 * The first `rockCount` entries are larger "notable" asteroids that seamlessly
 * upgrade to 3D sculpted rocky meshes on zoom-in.
 */
export function generateAsteroidPopulation({
  layout,
  particleCount = 6800,
  rockCount = 420,
  seed = 20261202,
} = {}) {
  const rng = createRng(seed);
  const records = new Array(particleCount);
  const effectiveRockCount = Math.min(rockCount, particleCount);

  for (let i = 0; i < particleCount; i++) {
    // Rejection-sample semi-major axis aAu from the empirical Main Belt profile.
    let aAu = 2.6;
    for (let attempt = 0; attempt < 48; attempt++) {
      const candidate = 2.04 + rng() * (OUTER_SKIRT_MAX_AU - 2.04);
      if (rng() <= mainBeltDensity(candidate)) {
        aAu = candidate;
        break;
      }
    }

    const rDisplay = layout.auToDisplayRadius(aAu);

    // Physical eccentricity (Rayleigh-like, median ~0.075), gently damped near
    // Kirkwood gaps and strictly prevented from crossing Mars's display orbit.
    let gapProximity = 0;
    for (const gap of KIRKWOOD_GAPS) {
      const z = (aAu - gap.aAu) / (gap.sigmaAu * 1.9);
      gapProximity = Math.max(gapProximity, Math.exp(-z * z));
    }
    const rayleighE = Math.sqrt(-2 * Math.log(Math.max(1e-4, 1 - rng() * 0.985)));
    let ePhys = clamp(rayleighE * 0.062 * (1 - 0.35 * gapProximity), 0.008, 0.20);
    // Physical perihelion floor q >= 1.82 AU keeps asteroids clear of Mars.
    const maxSafeEPhys = Math.max(0.01, (aAu - 1.82) / aAu);
    ePhys = Math.min(ePhys, maxSafeEPhys);

    // Convert physical radial excursion aAu * ePhys into display-space eccentricity,
    // strictly clearing Mars's display aphelion so Mars never grazes the inner belt.
    let eDisplay = (ePhys * aAu * layout.unitsPerAu) / Math.max(1, rDisplay);
    const minSafeDisplayR = layout.marsAphelionDisplay + 1.45;
    const maxSafeEDisp = Math.max(0.004, (rDisplay - minSafeDisplayR) / rDisplay);
    eDisplay = clamp(eDisplay, 0.004, Math.min(0.092, maxSafeEDisp));

    // Inclination distribution: median ~5.0 deg, 90th percentile ~10.5 deg, cap 15.5 deg
    // (naturally spans Vesta's 7.1 deg and Ceres's 10.6 deg inclinations in 3D).
    const rayleighI = Math.sqrt(-2 * Math.log(Math.max(1e-4, 1 - rng() * 0.99)));
    const incDeg = clamp(rayleighI * 4.2, 0.2, 15.5);
    const incRad = incDeg * DEG2RAD;

    const nodeRad = rng() * TWO_PI;
    const argPeriRad = rng() * TWO_PI;
    const m0 = rng() * TWO_PI;
    const n = meanMotionRadPerDay(aAu);
    const { p, q } = orbitBasisInScene({ rDisplay, eDisplay, incRad, nodeRad, argPeriRad });
    const taxonomy = pickTaxonomy(aAu, rng);

    const isRock = i < effectiveRockCount;
    // Steep power-law size spectrum: hero 3D rocks are largest, remaining belt spans mid -> micro.
    const uSize = rng();
    const sizeScale = isRock
      ? 1.55 + Math.pow(uSize, 2.2) * 1.45
      : 0.42 + Math.pow(uSize, 3.4) * 1.15;

    // 3D asteroid physical display radius (kept clearly below Vesta 0.36 & Ceres 0.46).
    const rockRadius = isRock ? 0.085 + Math.pow(uSize, 2.1) * 0.145 : 0;
    const aspectY = 0.62 + rng() * 0.32;
    const aspectZ = 0.50 + rng() * 0.36;
    const shapeSeed = rng();

    // Random unit spin axis & slow deterministic sculptural tumble rate (rad/day).
    const spinTheta = rng() * TWO_PI;
    const spinZ = rng() * 2 - 1;
    const spinXY = Math.sqrt(Math.max(0, 1 - spinZ * spinZ));
    const spinAxis = [Math.cos(spinTheta) * spinXY, spinZ, Math.sin(spinTheta) * spinXY];
    const spinRate = (rng() < 0.22 ? -1 : 1) * (0.28 + rng() * 0.62);

    records[i] = {
      aAu,
      rDisplay,
      ePhys,
      eDisplay,
      incDeg,
      nodeRad,
      argPeriRad,
      m0,
      n,
      p,
      q,
      type: taxonomy.type,
      color: taxonomy.color,
      albedo: taxonomy.albedo,
      sizeScale,
      isRock,
      rockRadius,
      aspectY,
      aspectZ,
      shapeSeed,
      spinAxis,
      spinRate,
    };
  }

  return records;
}

const KEPLER_GLSL = /* glsl */ `
float solveKepler(float M, float e) {
  float m = mod(M, 6.28318530718);
  if (m < 0.0) m += 6.28318530718;
  float E = m + e * sin(m) + 0.5 * e * e * sin(2.0 * m);
  E -= (E - e * sin(E) - m) / (1.0 - e * cos(E));
  E -= (E - e * sin(E) - m) / (1.0 - e * cos(E));
  return E;
}
`;

function createDustBand(layout, sharedUniforms) {
  const innerR = layout.auToDisplayRadius(1.98);
  const outerR = layout.auToDisplayRadius(OUTER_SKIRT_MAX_AU + 0.16);
  const geometry = new THREE.RingGeometry(innerR, outerR, 192, 24);
  geometry.rotateX(-Math.PI / 2);

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uDays: sharedUniforms.uDays,
      uOpacity: sharedUniforms.uOpacity,
      uDustVisibility: sharedUniforms.uDustVisibility,
      uFocusPos: sharedUniforms.uFocusPos,
      uFocusClearance: sharedUniforms.uFocusClearance,
      uAnchorDisplay: { value: layout.innerAnchorDisplay },
      uAnchorAu: { value: MARS_APHELION_AU },
      uUnitsPerAu: { value: layout.unitsPerAu },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uDays;
      uniform float uOpacity;
      uniform float uDustVisibility;
      uniform vec3 uFocusPos;
      uniform float uFocusClearance;
      uniform float uAnchorDisplay;
      uniform float uAnchorAu;
      uniform float uUnitsPerAu;
      varying vec3 vWorldPos;

      float beltEnvelope(float aAu) {
        float innerRamp = smoothstep(2.04, 2.26, aAu);
        float outerWall = 1.0 - smoothstep(3.16, 3.38, aAu);
        float innerLobe = 0.72 * exp(-pow((aAu - 2.34) / 0.25, 2.0));
        float midLobe = 0.90 * exp(-pow((aAu - 2.68) / 0.28, 2.0));
        float outerLobe = 0.84 * exp(-pow((aAu - 3.07) / 0.27, 2.0));
        float core = innerRamp * outerWall * min(1.0, 0.28 + innerLobe + midLobe + outerLobe);
        float cybele = smoothstep(3.18, 3.36, aAu) * (1.0 - smoothstep(3.45, 3.70, aAu)) * 0.14;

        // Broad, eccentricity-smeared Kirkwood density modulation so the dust band
        // reads as an organic interplanetary veil rather than sharp planetary ringlets.
        float g31 = 1.0 - 0.30 * exp(-pow((aAu - 2.501) / 0.088, 2.0));
        float g52 = 1.0 - 0.24 * exp(-pow((aAu - 2.824) / 0.082, 2.0));
        float g73 = 1.0 - 0.12 * exp(-pow((aAu - 2.957) / 0.068, 2.0));
        return max(0.0, core * g31 * g52 * g73 + cybele);
      }

      void main() {
        float r = length(vWorldPos.xz);
        float aAu = uAnchorAu + (r - uAnchorDisplay) / uUnitsPerAu;
        float density = beltEnvelope(aAu);
        if (density <= 0.002) discard;

        // Subtle differential Keplerian azimuthal wispiness so the faint dust veil feels organic.
        float theta = atan(-vWorldPos.z, vWorldPos.x);
        float meanMotion = 0.01720209895 / pow(max(aAu, 1.8), 1.5);
        float phase = theta - meanMotion * uDays;
        float grain =
          0.86
          + 0.08 * sin(phase * 2.0 + aAu * 7.5)
          + 0.05 * sin(phase * 5.0 - aAu * 16.0 + 1.4)
          + 0.04 * cos(phase * 9.0 + aAu * 25.0 - 0.7);

        // Warm stony inner dust -> cooler carbonaceous mineral dust outward.
        float radialT = clamp((aAu - 2.08) / (3.30 - 2.08), 0.0, 1.0);
        vec3 innerDust = vec3(0.40, 0.33, 0.25);
        vec3 outerDust = vec3(0.19, 0.23, 0.30);
        vec3 dustColor = mix(innerDust, outerDust, smoothstep(0.05, 0.92, radialT));

        // Gentle solar phase curve and grazing-angle edge fade (prevents flat-sheet artifact edge-on).
        vec3 toSun = normalize(-vWorldPos);
        vec3 toCam = normalize(cameraPosition - vWorldPos);
        float cosPhase = dot(toSun, toCam);
        float phaseLight = 0.70 + 0.30 * smoothstep(-0.85, 0.95, cosPhase);
        float edgeFade = smoothstep(0.09, 0.44, abs(toCam.y));

        // Clear soft zone around a focused body if inside the belt.
        float focusDist = distance(vWorldPos, uFocusPos);
        float focusFade = uFocusClearance > 0.0
          ? smoothstep(uFocusClearance, uFocusClearance * 2.4, focusDist)
          : 1.0;

        float alpha = density * grain * edgeFade * focusFade * uOpacity * uDustVisibility * 0.088;
        if (alpha <= 0.001) discard;
        gl_FragColor = vec4(dustColor * phaseLight, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'main-asteroid-belt-dust';
  mesh.renderOrder = -2;
  mesh.raycast = () => {};
  return mesh;
}

function createAsteroidPoints(records, sharedUniforms, boundingRadius) {
  const count = records.length;
  const positions = new Float32Array(count * 3);
  const basisP = new Float32Array(count * 3);
  const basisQ = new Float32Array(count * 3);
  const orbitData = new Float32Array(count * 4);
  const colors = new Float32Array(count * 3);
  const props = new Float32Array(count * 3);

  for (let i = 0; i < count; i++) {
    const r = records[i];
    const i3 = i * 3;
    const i4 = i * 4;
    // Store initial J2000 position in `position` for bounding metadata and debugging.
    const pos0 = evaluateAsteroidPosition(r, J2000_MS);
    positions[i3] = pos0[0];
    positions[i3 + 1] = pos0[1];
    positions[i3 + 2] = pos0[2];

    basisP[i3] = r.p[0];
    basisP[i3 + 1] = r.p[1];
    basisP[i3 + 2] = r.p[2];

    basisQ[i3] = r.q[0];
    basisQ[i3 + 1] = r.q[1];
    basisQ[i3 + 2] = r.q[2];

    orbitData[i4] = r.eDisplay;
    orbitData[i4 + 1] = r.m0;
    orbitData[i4 + 2] = r.n;
    orbitData[i4 + 3] = r.shapeSeed;

    colors[i3] = r.color[0];
    colors[i3 + 1] = r.color[1];
    colors[i3 + 2] = r.color[2];

    props[i3] = r.sizeScale;
    props[i3 + 1] = r.albedo;
    props[i3 + 2] = r.isRock ? 1.0 : 0.0;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aBasisP', new THREE.BufferAttribute(basisP, 3));
  geometry.setAttribute('aBasisQ', new THREE.BufferAttribute(basisQ, 3));
  geometry.setAttribute('aOrbit', new THREE.BufferAttribute(orbitData, 4));
  geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('aProps', new THREE.BufferAttribute(props, 3));
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), boundingRadius);

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uDays: sharedUniforms.uDays,
      uOpacity: sharedUniforms.uOpacity,
      uPixelRatio: sharedUniforms.uPixelRatio,
      uViewportHeight: sharedUniforms.uViewportHeight,
      uRockBlend: sharedUniforms.uRockBlend,
      uFocusPos: sharedUniforms.uFocusPos,
      uFocusClearance: sharedUniforms.uFocusClearance,
    },
    vertexShader: /* glsl */ `
      uniform float uDays;
      uniform float uOpacity;
      uniform float uPixelRatio;
      uniform float uViewportHeight;
      uniform float uRockBlend;
      uniform vec3 uFocusPos;
      uniform float uFocusClearance;

      attribute vec3 aBasisP;
      attribute vec3 aBasisQ;
      attribute vec4 aOrbit;
      attribute vec3 aColor;
      attribute vec3 aProps;

      varying vec3 vColor;
      varying float vAlpha;
      varying float vSharpness;

      ${KEPLER_GLSL}

      void main() {
        float e = aOrbit.x;
        float M = aOrbit.y + aOrbit.z * uDays;
        float E = solveKepler(M, e);
        vec3 worldPos = aBasisP * (cos(E) - e) + aBasisQ * sin(E);

        vec4 mvPosition = viewMatrix * vec4(worldPos, 1.0);
        gl_Position = projectionMatrix * mvPosition;

        float camDist = max(length(cameraPosition - worldPos), 0.1);

        // Solar phase illumination (Sun at origin): brighter near opposition, softly dimmed backlit.
        vec3 toSun = normalize(-worldPos);
        vec3 toCam = normalize(cameraPosition - worldPos);
        float cosPhase = dot(toSun, toCam);
        float phaseLight =
          0.34
          + 0.56 * smoothstep(-0.78, 0.96, cosPhase)
          + 0.24 * pow(max(0.0, cosPhase), 4.5);

        // Sub-pixel anti-aliased energy conservation: prevents chalky 1px stacking in wide overview
        // while letting individual sunlit bodies crystallize smoothly as you zoom closer.
        float sizeScale = aProps.x;
        float albedo = aProps.y;
        float isHeroRock = aProps.z;

        float idealCssPx = sizeScale * (uViewportHeight * 0.00142) * (620.0 / max(camDist, 24.0));
        float minCssPx = 1.25;
        float maxCssPx = isHeroRock > 0.5 ? 4.4 : 3.2;
        float cssPx = clamp(idealCssPx, minCssPx, maxCssPx);
        float subpixelRatio = clamp(idealCssPx / minCssPx, 0.22, 1.0);
        float areaAttenuation = pow(subpixelRatio, 1.25);

        // Fade near camera lens and clear around a focused body.
        float nearFade = smoothstep(1.8, 7.5, camDist);
        float focusFade = uFocusClearance > 0.0
          ? smoothstep(uFocusClearance, uFocusClearance * 2.15, distance(worldPos, uFocusPos))
          : 1.0;

        // Smooth LOD handoff: hero particles dissolve as their exact 3D sculpted rocks scale in.
        float lodFade = isHeroRock > 0.5 ? (1.0 - smoothstep(0.15, 0.85, uRockBlend)) : 1.0;

        float baseAlpha = (0.23 + 0.37 * smoothstep(0.45, 2.3, sizeScale)) * clamp(albedo, 0.54, 1.32);
        vAlpha = baseAlpha * areaAttenuation * nearFade * focusFade * lodFade * uOpacity;
        vColor = aColor * (phaseLight * (0.82 + 0.42 * albedo));
        vSharpness = smoothstep(1.3, 3.0, cssPx);

        gl_PointSize = vAlpha > 0.004 ? (cssPx * uPixelRatio) : 0.0;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vAlpha;
      varying float vSharpness;

      void main() {
        if (vAlpha <= 0.004) discard;
        vec2 p = gl_PointCoord * 2.0 - 1.0;
        float r2 = dot(p, p);
        if (r2 >= 1.0) discard;
        float r = sqrt(r2);

        // Crisp mineral core for larger rocks, silky circular Gaussian pinpoint for fine specks.
        float core = 1.0 - smoothstep(mix(0.10, 0.34, vSharpness), 0.96, r);
        float halo = exp(-r2 * 3.8) * 0.30;
        float alpha = clamp((core * 0.88 + halo) * vAlpha, 0.0, 0.95);
        if (alpha <= 0.004) discard;

        // Subtle brighter specular-like center glint on larger sunlit grains.
        vec3 col = vColor * (1.0 + 0.24 * vSharpness * (1.0 - smoothstep(0.0, 0.52, r)));
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: true,
  });

  const points = new THREE.Points(geometry, material);
  points.name = 'main-asteroid-belt-points';
  points.renderOrder = -1;
  points.raycast = () => {};
  return points;
}

function createAsteroidRocks(records, rockCount, sharedUniforms, boundingRadius) {
  const count = Math.min(rockCount, records.length);
  const baseGeo = new THREE.IcosahedronGeometry(1, 2);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.index = baseGeo.index;
  geometry.setAttribute('position', baseGeo.getAttribute('position'));
  geometry.setAttribute('normal', baseGeo.getAttribute('normal'));
  geometry.instanceCount = count;

  const basisP = new Float32Array(count * 3);
  const basisQ = new Float32Array(count * 3);
  const orbitData = new Float32Array(count * 4);
  const colors = new Float32Array(count * 3);
  const shapes = new Float32Array(count * 4);
  const spins = new Float32Array(count * 4);

  for (let i = 0; i < count; i++) {
    const r = records[i];
    const i3 = i * 3;
    const i4 = i * 4;

    basisP[i3] = r.p[0];
    basisP[i3 + 1] = r.p[1];
    basisP[i3 + 2] = r.p[2];

    basisQ[i3] = r.q[0];
    basisQ[i3 + 1] = r.q[1];
    basisQ[i3 + 2] = r.q[2];

    orbitData[i4] = r.eDisplay;
    orbitData[i4 + 1] = r.m0;
    orbitData[i4 + 2] = r.n;
    orbitData[i4 + 3] = r.albedo;

    colors[i3] = r.color[0];
    colors[i3 + 1] = r.color[1];
    colors[i3 + 2] = r.color[2];

    shapes[i4] = r.rockRadius;
    shapes[i4 + 1] = r.aspectY;
    shapes[i4 + 2] = r.aspectZ;
    shapes[i4 + 3] = r.shapeSeed;

    spins[i4] = r.spinAxis[0];
    spins[i4 + 1] = r.spinAxis[1];
    spins[i4 + 2] = r.spinAxis[2];
    spins[i4 + 3] = r.spinRate;
  }

  geometry.setAttribute('aBasisP', new THREE.InstancedBufferAttribute(basisP, 3));
  geometry.setAttribute('aBasisQ', new THREE.InstancedBufferAttribute(basisQ, 3));
  geometry.setAttribute('aOrbit', new THREE.InstancedBufferAttribute(orbitData, 4));
  geometry.setAttribute('aColor', new THREE.InstancedBufferAttribute(colors, 3));
  geometry.setAttribute('aShape', new THREE.InstancedBufferAttribute(shapes, 4));
  geometry.setAttribute('aSpin', new THREE.InstancedBufferAttribute(spins, 4));
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), boundingRadius);

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uDays: sharedUniforms.uDays,
      uOpacity: sharedUniforms.uOpacity,
      uRockBlend: sharedUniforms.uRockBlend,
      uFocusPos: sharedUniforms.uFocusPos,
      uFocusClearance: sharedUniforms.uFocusClearance,
    },
    vertexShader: /* glsl */ `
      uniform float uDays;
      uniform float uOpacity;
      uniform float uRockBlend;
      uniform vec3 uFocusPos;
      uniform float uFocusClearance;

      attribute vec3 aBasisP;
      attribute vec3 aBasisQ;
      attribute vec4 aOrbit;
      attribute vec3 aColor;
      attribute vec4 aShape;
      attribute vec4 aSpin;

      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec3 vLocalDir;
      varying vec3 vColor;
      varying float vSeed;
      varying float vSculptR;

      ${KEPLER_GLSL}

      vec3 rotateAxis(vec3 v, vec3 axis, float angle) {
        float s = sin(angle);
        float c = cos(angle);
        return v * c + cross(axis, v) * s + axis * dot(axis, v) * (1.0 - c);
      }

      // Deterministic irregular potato/chipped-boulder radial sculpting.
      float sculptRadius(vec3 dir, float seed) {
        float ph1 = seed * 6.2831853;
        float ph2 = seed * 19.3712 + 1.1;
        float ph3 = seed * 43.9183 + 2.7;
        float lobe1 = 0.16 * sin(dir.x * 2.6 + ph1) * cos(dir.y * 2.3 - ph2);
        float lobe2 = 0.11 * sin(dir.z * 3.7 + ph2) * sin(dir.x * 3.1 + dir.y * 2.5 + ph1);
        float ridge = 0.065 * cos((dir.x - dir.z) * 5.2 + ph3) * cos((dir.y + dir.z) * 4.7 - ph1);

        // Two shallow impact basin depressions per asteroid.
        vec3 c1 = normalize(vec3(sin(ph1), cos(ph2), sin(ph3)));
        vec3 c2 = normalize(vec3(cos(ph3), -sin(ph1), cos(ph2)));
        float d1 = max(0.0, dot(dir, c1) - 0.58) / 0.42;
        float d2 = max(0.0, dot(dir, c2) - 0.64) / 0.36;
        float craters = -0.15 * d1 * d1 - 0.11 * d2 * d2;

        return clamp(1.0 + lobe1 + lobe2 + ridge + craters, 0.56, 1.32);
      }

      vec3 sculptedPoint(vec3 dir, vec3 axes, float seed) {
        return dir * sculptRadius(dir, seed) * axes;
      }

      void main() {
        float e = aOrbit.x;
        float M = aOrbit.y + aOrbit.z * uDays;
        float E = solveKepler(M, e);
        vec3 center = aBasisP * (cos(E) - e) + aBasisQ * sin(E);

        float camDist = length(cameraPosition - center);
        float nearFade = smoothstep(1.2, 4.2, camDist);
        float focusFade = uFocusClearance > 0.0
          ? smoothstep(uFocusClearance, uFocusClearance * 2.25, distance(center, uFocusPos))
          : 1.0;

        float scaleFactor = uRockBlend * smoothstep(0.0, 0.35, uOpacity) * nearFade * focusFade;
        if (scaleFactor <= 0.002) {
          vWorldPos = center;
          vWorldNormal = vec3(0.0, 1.0, 0.0);
          vLocalDir = vec3(0.0, 1.0, 0.0);
          vColor = aColor;
          vSeed = aShape.w;
          vSculptR = 1.0;
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          return;
        }
        vec3 dir = normalize(position);
        float seed = aShape.w;
        vec3 unitAxes = vec3(1.0, aShape.y, aShape.z);
        float r0 = sculptRadius(dir, seed);

        // Finite-difference sculpted surface normal at unit scale (never degenerates on fade).
        vec3 up = abs(dir.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
        vec3 t1 = normalize(cross(up, dir));
        vec3 t2 = cross(dir, t1);
        float eps = 0.04;
        vec3 p0 = dir * r0 * unitAxes;
        vec3 p1 = sculptedPoint(normalize(dir + t1 * eps), unitAxes, seed);
        vec3 p2 = sculptedPoint(normalize(dir + t2 * eps), unitAxes, seed);
        vec3 localNormal = normalize(cross(p1 - p0, p2 - p0));
        if (dot(localNormal, dir) < 0.0) localNormal = -localNormal;

        vec3 spinAxis = normalize(aSpin.xyz);
        float spinAngle = seed * 6.2831853 + aSpin.w * uDays;
        vec3 rotatedPos = rotateAxis(p0 * (aShape.x * scaleFactor), spinAxis, spinAngle);
        vec3 rotatedNormal = normalize(rotateAxis(localNormal, spinAxis, spinAngle));

        vec3 worldPos = center + rotatedPos;
        vWorldPos = worldPos;
        vWorldNormal = rotatedNormal;
        vLocalDir = dir;
        vColor = aColor * (0.72 + 0.30 * aOrbit.w);
        vSeed = seed;
        vSculptR = r0;

        gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec3 vLocalDir;
      varying vec3 vColor;
      varying float vSeed;
      varying float vSculptR;

      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 L = normalize(-vWorldPos);
        vec3 V = normalize(cameraPosition - vWorldPos);

        // Procedural dusty mineral & micro-crater albedo modulation + cavity ambient occlusion.
        float s = vSeed * 17.31;
        float grain =
          sin(vLocalDir.x * 14.0 + s) * cos(vLocalDir.y * 12.0 - s * 0.7) * 0.5 +
          cos(vLocalDir.z * 19.0 + vLocalDir.x * 10.0 + s * 1.3) * 0.5;
        float cavityAo = 0.68 + 0.36 * smoothstep(0.66, 1.14, vSculptR);
        vec3 albedo = vColor * (0.80 + 0.24 * grain) * cavityAo;

        // Airless rocky regolith shading: Lommel-Seeliger + Lambert blend (matte sunlit limb, stark terminator).
        float ndotl = max(dot(N, L), 0.0);
        float ndotv = max(dot(N, V), 0.06);
        float lommelSeeliger = ndotl / (ndotl + ndotv * 0.65 + 0.09);
        float diffuse = mix(ndotl, lommelSeeliger * 1.12, 0.48);

        // Gentle opposition surge when viewing close to sunward direction.
        float cosPhase = max(0.0, dot(L, V));
        float opposition = 1.0 + 0.16 * pow(cosPhase, 5.0);

        vec3 lit = albedo * (0.036 + diffuse * 1.42 * opposition);
        gl_FragColor = vec4(lit, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: false,
    depthWrite: true,
    depthTest: true,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'main-asteroid-belt-rocks';
  mesh.visible = false;
  mesh.raycast = () => {};
  return mesh;
}

const TROJAN_VERTEX_MATH_GLSL = /* glsl */ `
vec3 evaluateTrojanWorldPos(
  vec4 aLib,
  vec4 aEpi,
  float days,
  vec3 jupU,
  vec3 jupW,
  vec3 jupH,
  float jupR
) {
  float libPhase = aLib.y + aLib.z * days;
  float dLambda = aLib.x + aLib.w * sin(libPhase);
  float jupPhase = aEpi.y + ${JUPITER_MEAN_MOTION_RAD_PER_DAY.toFixed(10)} * days;
  // Coupled quadrature radial libration (inside Jupiter moving forward, outside drifting back) + epicycle.
  float rFrac = 1.0 - aLib.w * 0.088 * cos(libPhase) + aEpi.x * cos(jupPhase);
  float r = jupR * rFrac;
  float z = jupR * aEpi.z * sin(jupPhase + aEpi.w);
  return (cos(dLambda) * jupU + sin(dLambda) * jupW) * r + jupH * z;
}
`;

const _eclipticNorth = new THREE.Vector3(0, 1, 0);

/**
 * Compute Jupiter's instantaneous co-orbital orthonormal frame (u, w, h, r, l4, l5)
 * in scene coordinates:
 * - u: unit vector Sun -> Jupiter
 * - h: unit orbital angular momentum north (u x v)
 * - w: unit prograde tangential direction (h x u)
 * - l4 / l5: exact equilateral Lagrange points (+60 deg leading, -60 deg trailing)
 */
export function computeJupiterFrame({
  jupiterPosition = null,
  jupiterVelocity = null,
  dateMs = J2000_MS,
  fallbackRadius = 87.80,
} = {}) {
  const u = new THREE.Vector3();
  const h = new THREE.Vector3();
  const w = new THREE.Vector3();
  let r = fallbackRadius;

  if (jupiterPosition && jupiterPosition.lengthSq() > 1e-4) {
    r = jupiterPosition.length();
    u.copy(jupiterPosition).divideScalar(r);
    if (jupiterVelocity && jupiterVelocity.lengthSq() > 1e-10) {
      h.crossVectors(u, jupiterVelocity);
      if (h.lengthSq() > 1e-8) h.normalize();
      else h.copy(_eclipticNorth);
    } else {
      h.copy(_eclipticNorth);
    }
    // Guarantee right-handed prograde normal (ecliptic northward).
    if (h.y < 0) h.negate();
    w.crossVectors(h, u);
    if (w.lengthSq() > 1e-8) w.normalize();
    else w.set(0, 0, -1);
    // Re-orthogonalize h in case fallback ecliptic north was used with inclined Jupiter.
    h.crossVectors(u, w).normalize();
  } else {
    // Fallback mean Jupiter longitude (J2000 ~34.35 deg) in eclipticToScene coordinates.
    const days = (dateMs - J2000_MS) / MS_PER_DAY;
    const lambda = 34.3515 * DEG2RAD + JUPITER_MEAN_MOTION_RAD_PER_DAY * days;
    const [ux, uy, uz] = eclipticToSceneXYZ(Math.cos(lambda), Math.sin(lambda), 0);
    u.set(ux, uy, uz).normalize();
    h.copy(_eclipticNorth);
    w.crossVectors(h, u).normalize();
  }

  const cos60 = 0.5;
  const sin60 = Math.sqrt(3) * 0.5;
  const l4 = u.clone().multiplyScalar(cos60 * r).addScaledVector(w, sin60 * r);
  const l5 = u.clone().multiplyScalar(cos60 * r).addScaledVector(w, -sin60 * r);

  return { u, w, h, r, l4, l5 };
}

/**
 * Deterministically generate Jupiter's L4 (Greek camp, leading +60 deg) and
 * L5 (Trojan camp, trailing -60 deg) co-orbital tadpole populations.
 */
export function generateTrojanPopulation({
  trojanCount = 1600,
  rockCount = 140,
  seed = 20261252,
} = {}) {
  const rng = createRng(seed);
  const records = new Array(trojanCount);
  const effectiveRockCount = Math.min(rockCount, trojanCount);
  const heroL4Count = Math.round(effectiveRockCount * TROJAN_L4_FRACTION);

  for (let i = 0; i < trojanCount; i++) {
    const isRock = i < effectiveRockCount;
    const isL4 = isRock ? i < heroL4Count : rng() < TROJAN_L4_FRACTION;
    const sign = isL4 ? 1 : -1;

    // Asymmetric curved tadpole libration around +/-60 deg:
    // steeper inner potential wall toward Jupiter, softer elongated outer tail toward L3.
    const rayleighAmp = Math.sqrt(-2 * Math.log(Math.max(1e-4, 1 - rng() * 0.988)));
    let ampDeg = clamp(rayleighAmp * 9.4, 1.2, 26.5);
    let centerAbsDeg = 60.0 + 0.010 * ampDeg * ampDeg;
    if (centerAbsDeg - ampDeg < TROJAN_MIN_JUPITER_ANGLE_DEG) {
      ampDeg = Math.max(1.2, centerAbsDeg - TROJAN_MIN_JUPITER_ANGLE_DEG);
    }

    const centerRad = sign * centerAbsDeg * DEG2RAD;
    const ampRad = ampDeg * DEG2RAD;
    const libPhase0 = rng() * TWO_PI;
    // Slightly longer libration periods for larger-amplitude tadpole orbits (~145–175 yr).
    const libRate = TROJAN_LIBRATION_RAD_PER_DAY * (1.03 - 0.16 * (ampDeg / 26.5) + (rng() - 0.5) * 0.06);

    // Epicyclic eccentricity (radial spread narrows softly toward tadpole tips).
    const tipTaper = 1.0 - 0.30 * (ampDeg / 26.5);
    const rayleighEpi = Math.sqrt(-2 * Math.log(Math.max(1e-4, 1 - rng() * 0.98)));
    const eEpi = clamp(rayleighEpi * 0.022 * tipTaper, 0.003, 0.052);
    const epiPhase0 = rng() * TWO_PI;

    // Display-balanced vertical inclination envelope (taller than Main Belt in 3D edge-on
    // view, while preserving unmistakable curved L4/L5 tadpole arcs in oblique overview).
    const rayleighInc = Math.sqrt(-2 * Math.log(Math.max(1e-4, 1 - rng() * 0.985)));
    const incDeg = clamp(rayleighInc * 3.4, 0.3, 11.5);
    const sinInc = Math.sin(incDeg * DEG2RAD);
    const nodePhase = rng() * TWO_PI;

    // Predominantly reddish D-type (~78%) + neutral/cool P/C-type (~22%).
    const isD = rng() < 0.78;
    const type = isD ? 'D' : 'P';
    const palette = isD ? TAXONOMY_COLORS.TD : TAXONOMY_COLORS.TP;
    const base = palette[Math.floor(rng() * palette.length)];
    const shade = 0.86 + rng() * 0.26;
    const albedo = (isD ? 0.86 : 0.76) * (0.86 + rng() * 0.28);

    const uSize = rng();
    const sizeScale = isRock
      ? 1.65 + Math.pow(uSize, 2.1) * 1.45
      : 0.48 + Math.pow(uSize, 3.1) * 1.25;

    // Slightly more elongated / bilobate 3D shapes typical of outer primitive bodies.
    const rockRadius = isRock ? 0.105 + Math.pow(uSize, 2.0) * 0.165 : 0;
    const aspectY = 0.56 + rng() * 0.30;
    const aspectZ = 0.44 + rng() * 0.32;
    const shapeSeed = rng();

    const spinTheta = rng() * TWO_PI;
    const spinZ = rng() * 2 - 1;
    const spinXY = Math.sqrt(Math.max(0, 1 - spinZ * spinZ));
    const spinAxis = [Math.cos(spinTheta) * spinXY, spinZ, Math.sin(spinTheta) * spinXY];
    const spinRate = (rng() < 0.25 ? -1 : 1) * (0.22 + rng() * 0.52);

    records[i] = {
      camp: isL4 ? 'L4' : 'L5',
      centerRad,
      ampRad,
      libPhase0,
      libRate,
      eEpi,
      epiPhase0,
      incDeg,
      sinInc,
      nodePhase,
      type,
      color: [base.r * shade, base.g * shade, base.b * shade],
      albedo,
      sizeScale,
      isRock,
      rockRadius,
      aspectY,
      aspectZ,
      shapeSeed,
      spinAxis,
      spinRate,
    };
  }

  return records;
}

/**
 * Evaluate a single Jupiter Trojan's 3D scene position at a UTC timestamp
 * in Jupiter's live co-orbital frame (exact CPU mirror of the GPU shader).
 */
export function evaluateTrojanPosition(record, jupiterFrame, dateMs) {
  const days = (dateMs - J2000_MS) / MS_PER_DAY;
  const libPhase = record.libPhase0 + record.libRate * days;
  const dLambda = record.centerRad + record.ampRad * Math.sin(libPhase);
  const jupPhase = record.epiPhase0 + JUPITER_MEAN_MOTION_RAD_PER_DAY * days;
  const rFrac = 1 - record.ampRad * 0.088 * Math.cos(libPhase) + record.eEpi * Math.cos(jupPhase);
  const r = jupiterFrame.r * rFrac;
  const z = jupiterFrame.r * record.sinInc * Math.sin(jupPhase + record.nodePhase);
  const cosL = Math.cos(dLambda);
  const sinL = Math.sin(dLambda);
  const { u, w, h } = jupiterFrame;
  return [
    (cosL * u.x + sinL * w.x) * r + h.x * z,
    (cosL * u.y + sinL * w.y) * r + h.y * z,
    (cosL * u.z + sinL * w.z) * r + h.z * z,
  ];
}

function createTrojanDust(sharedUniforms, boundingRadius) {
  // Unit-normalized annulus in local XY; vertex shader maps directly into Jupiter's 3D orbital plane.
  const geometry = new THREE.RingGeometry(0.84, 1.16, 192, 12);
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), boundingRadius);

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uDays: sharedUniforms.uDays,
      uOpacity: sharedUniforms.uOpacity,
      uTrojanDustVisibility: sharedUniforms.uTrojanDustVisibility,
      uJupU: sharedUniforms.uJupU,
      uJupW: sharedUniforms.uJupW,
      uJupH: sharedUniforms.uJupH,
      uJupR: sharedUniforms.uJupR,
      uFocusPos: sharedUniforms.uFocusPos,
      uFocusClearance: sharedUniforms.uFocusClearance,
    },
    vertexShader: /* glsl */ `
      uniform vec3 uJupU;
      uniform vec3 uJupW;
      uniform float uJupR;
      varying vec2 vLocalXY;
      varying vec3 vWorldPos;
      void main() {
        vLocalXY = position.xy;
        vec3 wp = (position.x * uJupU + position.y * uJupW) * uJupR;
        vWorldPos = wp;
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uDays;
      uniform float uOpacity;
      uniform float uTrojanDustVisibility;
      uniform vec3 uJupH;
      uniform vec3 uFocusPos;
      uniform float uFocusClearance;
      varying vec2 vLocalXY;
      varying vec3 vWorldPos;

      float tadpoleEnvelope(float dLambda, float rOffset, float signCamp) {
        float absAng = abs(dLambda);
        if (sign(dLambda) != signCamp || absAng < 0.48 || absAng > 1.82) return 0.0;
        // Center shifted slightly past 60 deg (1.0472 rad) with tighter Jupiter-facing wall & softer outer tail.
        float center = 1.085;
        float delta = absAng - center;
        float sigmaAz = delta < 0.0 ? 0.225 : 0.365;
        float azWeight = exp(-pow(delta / sigmaAz, 2.0));
        float innerCut = smoothstep(0.49, 0.68, absAng);
        float radSigma = 0.038 * (0.40 + 0.60 * azWeight);
        float radWeight = exp(-pow(rOffset / radSigma, 2.0));
        return azWeight * innerCut * radWeight;
      }

      void main() {
        float rNorm = length(vLocalXY);
        float rOffset = rNorm - 1.0;
        float dLambda = atan(vLocalXY.y, vLocalXY.x);

        float l4 = tadpoleEnvelope(dLambda, rOffset, 1.0);
        float l5 = tadpoleEnvelope(dLambda, rOffset, -1.0) * 0.78;
        float density = l4 + l5;
        if (density <= 0.002) discard;

        // Subtle wispy modulation keyed slowly to libration phase.
        float slowT = uDays * 0.00011;
        float wisp =
          0.88
          + 0.07 * sin(dLambda * 7.0 + rOffset * 38.0 - slowT)
          + 0.05 * cos(dLambda * 13.0 - rOffset * 52.0 + slowT * 1.4);

        // Warm muted D-type copper-umber dust veil.
        vec3 dustColor = mix(vec3(0.40, 0.27, 0.21), vec3(0.28, 0.23, 0.24), smoothstep(0.0, 0.09, abs(rOffset)));

        vec3 toSun = normalize(-vWorldPos);
        vec3 toCam = normalize(cameraPosition - vWorldPos);
        float phaseLight = 0.70 + 0.30 * smoothstep(-0.85, 0.95, dot(toSun, toCam));
        float edgeFade = smoothstep(0.09, 0.44, abs(dot(uJupH, toCam)));

        float focusDist = distance(vWorldPos, uFocusPos);
        float focusFade = uFocusClearance > 0.0
          ? smoothstep(uFocusClearance, uFocusClearance * 2.4, focusDist)
          : 1.0;

        float alpha = density * wisp * edgeFade * focusFade * uOpacity * uTrojanDustVisibility * 0.072;
        if (alpha <= 0.001) discard;
        gl_FragColor = vec4(dustColor * phaseLight, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'jupiter-trojans-dust';
  mesh.renderOrder = -2;
  mesh.raycast = () => {};
  return mesh;
}

function createTrojanPoints(records, sharedUniforms, boundingRadius) {
  const count = records.length;
  const positions = new Float32Array(count * 3);
  const libData = new Float32Array(count * 4);
  const epiData = new Float32Array(count * 4);
  const colors = new Float32Array(count * 3);
  const props = new Float32Array(count * 3);

  for (let i = 0; i < count; i++) {
    const r = records[i];
    const i3 = i * 3;
    const i4 = i * 4;

    positions[i3] = 0;
    positions[i3 + 1] = 0;
    positions[i3 + 2] = 0;

    libData[i4] = r.centerRad;
    libData[i4 + 1] = r.libPhase0;
    libData[i4 + 2] = r.libRate;
    libData[i4 + 3] = r.ampRad;

    epiData[i4] = r.eEpi;
    epiData[i4 + 1] = r.epiPhase0;
    epiData[i4 + 2] = r.sinInc;
    epiData[i4 + 3] = r.nodePhase;

    colors[i3] = r.color[0];
    colors[i3 + 1] = r.color[1];
    colors[i3 + 2] = r.color[2];

    props[i3] = r.sizeScale;
    props[i3 + 1] = r.albedo;
    props[i3 + 2] = r.isRock ? 1.0 : 0.0;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aLib', new THREE.BufferAttribute(libData, 4));
  geometry.setAttribute('aEpi', new THREE.BufferAttribute(epiData, 4));
  geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('aProps', new THREE.BufferAttribute(props, 3));
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), boundingRadius);

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uDays: sharedUniforms.uDays,
      uOpacity: sharedUniforms.uOpacity,
      uPixelRatio: sharedUniforms.uPixelRatio,
      uViewportHeight: sharedUniforms.uViewportHeight,
      uTrojanRockBlend: sharedUniforms.uTrojanRockBlend,
      uJupU: sharedUniforms.uJupU,
      uJupW: sharedUniforms.uJupW,
      uJupH: sharedUniforms.uJupH,
      uJupR: sharedUniforms.uJupR,
      uFocusPos: sharedUniforms.uFocusPos,
      uFocusClearance: sharedUniforms.uFocusClearance,
    },
    vertexShader: /* glsl */ `
      uniform float uDays;
      uniform float uOpacity;
      uniform float uPixelRatio;
      uniform float uViewportHeight;
      uniform float uTrojanRockBlend;
      uniform vec3 uJupU;
      uniform vec3 uJupW;
      uniform vec3 uJupH;
      uniform float uJupR;
      uniform vec3 uFocusPos;
      uniform float uFocusClearance;

      attribute vec4 aLib;
      attribute vec4 aEpi;
      attribute vec3 aColor;
      attribute vec3 aProps;

      varying vec3 vColor;
      varying float vAlpha;
      varying float vSharpness;

      ${TROJAN_VERTEX_MATH_GLSL}

      void main() {
        vec3 worldPos = evaluateTrojanWorldPos(aLib, aEpi, uDays, uJupU, uJupW, uJupH, uJupR);
        vec4 mvPosition = viewMatrix * vec4(worldPos, 1.0);
        gl_Position = projectionMatrix * mvPosition;

        float camDist = max(length(cameraPosition - worldPos), 0.1);
        vec3 toSun = normalize(-worldPos);
        vec3 toCam = normalize(cameraPosition - worldPos);
        float cosPhase = dot(toSun, toCam);
        float phaseLight =
          0.36
          + 0.54 * smoothstep(-0.78, 0.96, cosPhase)
          + 0.22 * pow(max(0.0, cosPhase), 4.5);

        float sizeScale = aProps.x;
        float albedo = aProps.y;
        float isHeroRock = aProps.z;

        float idealCssPx = sizeScale * (uViewportHeight * 0.00148) * (640.0 / max(camDist, 24.0));
        float minCssPx = 1.25;
        float maxCssPx = isHeroRock > 0.5 ? 4.5 : 3.2;
        float cssPx = clamp(idealCssPx, minCssPx, maxCssPx);
        float subpixelRatio = clamp(idealCssPx / minCssPx, 0.24, 1.0);
        float areaAttenuation = pow(subpixelRatio, 1.22);

        float nearFade = smoothstep(1.8, 7.5, camDist);
        float focusFade = uFocusClearance > 0.0
          ? smoothstep(uFocusClearance, uFocusClearance * 2.15, distance(worldPos, uFocusPos))
          : 1.0;
        float lodFade = isHeroRock > 0.5 ? (1.0 - smoothstep(0.15, 0.85, uTrojanRockBlend)) : 1.0;

        float baseAlpha = (0.24 + 0.36 * smoothstep(0.45, 2.3, sizeScale)) * clamp(albedo, 0.58, 1.25);
        vAlpha = baseAlpha * areaAttenuation * nearFade * focusFade * lodFade * uOpacity;
        vColor = aColor * (phaseLight * (0.86 + 0.36 * albedo));
        vSharpness = smoothstep(1.3, 3.0, cssPx);

        gl_PointSize = vAlpha > 0.004 ? (cssPx * uPixelRatio) : 0.0;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vAlpha;
      varying float vSharpness;

      void main() {
        if (vAlpha <= 0.004) discard;
        vec2 p = gl_PointCoord * 2.0 - 1.0;
        float r2 = dot(p, p);
        if (r2 >= 1.0) discard;
        float r = sqrt(r2);

        float core = 1.0 - smoothstep(mix(0.10, 0.34, vSharpness), 0.96, r);
        float halo = exp(-r2 * 3.8) * 0.30;
        float alpha = clamp((core * 0.88 + halo) * vAlpha, 0.0, 0.95);
        if (alpha <= 0.004) discard;

        vec3 col = vColor * (1.0 + 0.22 * vSharpness * (1.0 - smoothstep(0.0, 0.52, r)));
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: true,
  });

  const points = new THREE.Points(geometry, material);
  points.name = 'jupiter-trojans-points';
  points.renderOrder = -1;
  points.raycast = () => {};
  return points;
}

function createTrojanRocks(records, rockCount, sharedUniforms, boundingRadius) {
  const count = Math.min(rockCount, records.length);
  const baseGeo = new THREE.IcosahedronGeometry(1, 2);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.index = baseGeo.index;
  geometry.setAttribute('position', baseGeo.getAttribute('position'));
  geometry.setAttribute('normal', baseGeo.getAttribute('normal'));
  geometry.instanceCount = count;

  const libData = new Float32Array(count * 4);
  const epiData = new Float32Array(count * 4);
  const colors = new Float32Array(count * 3);
  const shapes = new Float32Array(count * 4);
  const spins = new Float32Array(count * 4);
  const albedos = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    const r = records[i];
    const i3 = i * 3;
    const i4 = i * 4;

    libData[i4] = r.centerRad;
    libData[i4 + 1] = r.libPhase0;
    libData[i4 + 2] = r.libRate;
    libData[i4 + 3] = r.ampRad;

    epiData[i4] = r.eEpi;
    epiData[i4 + 1] = r.epiPhase0;
    epiData[i4 + 2] = r.sinInc;
    epiData[i4 + 3] = r.nodePhase;

    colors[i3] = r.color[0];
    colors[i3 + 1] = r.color[1];
    colors[i3 + 2] = r.color[2];

    shapes[i4] = r.rockRadius;
    shapes[i4 + 1] = r.aspectY;
    shapes[i4 + 2] = r.aspectZ;
    shapes[i4 + 3] = r.shapeSeed;

    spins[i4] = r.spinAxis[0];
    spins[i4 + 1] = r.spinAxis[1];
    spins[i4 + 2] = r.spinAxis[2];
    spins[i4 + 3] = r.spinRate;

    albedos[i] = r.albedo;
  }

  geometry.setAttribute('aLib', new THREE.InstancedBufferAttribute(libData, 4));
  geometry.setAttribute('aEpi', new THREE.InstancedBufferAttribute(epiData, 4));
  geometry.setAttribute('aColor', new THREE.InstancedBufferAttribute(colors, 3));
  geometry.setAttribute('aShape', new THREE.InstancedBufferAttribute(shapes, 4));
  geometry.setAttribute('aSpin', new THREE.InstancedBufferAttribute(spins, 4));
  geometry.setAttribute('aAlbedo', new THREE.InstancedBufferAttribute(albedos, 1));
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), boundingRadius);

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uDays: sharedUniforms.uDays,
      uOpacity: sharedUniforms.uOpacity,
      uTrojanRockBlend: sharedUniforms.uTrojanRockBlend,
      uJupU: sharedUniforms.uJupU,
      uJupW: sharedUniforms.uJupW,
      uJupH: sharedUniforms.uJupH,
      uJupR: sharedUniforms.uJupR,
      uFocusPos: sharedUniforms.uFocusPos,
      uFocusClearance: sharedUniforms.uFocusClearance,
    },
    vertexShader: /* glsl */ `
      uniform float uDays;
      uniform float uOpacity;
      uniform float uTrojanRockBlend;
      uniform vec3 uJupU;
      uniform vec3 uJupW;
      uniform vec3 uJupH;
      uniform float uJupR;
      uniform vec3 uFocusPos;
      uniform float uFocusClearance;

      attribute vec4 aLib;
      attribute vec4 aEpi;
      attribute vec3 aColor;
      attribute vec4 aShape;
      attribute vec4 aSpin;
      attribute float aAlbedo;

      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec3 vLocalDir;
      varying vec3 vColor;
      varying float vSeed;
      varying float vSculptR;

      ${TROJAN_VERTEX_MATH_GLSL}

      vec3 rotateAxis(vec3 v, vec3 axis, float angle) {
        float s = sin(angle);
        float c = cos(angle);
        return v * c + cross(axis, v) * s + axis * dot(axis, v) * (1.0 - c);
      }

      // Slightly more bilobate / irregular outer-solar-system boulder sculpting.
      float sculptRadius(vec3 dir, float seed) {
        float ph1 = seed * 6.2831853;
        float ph2 = seed * 21.137 + 0.9;
        float ph3 = seed * 47.419 + 2.3;
        float pinch = -0.14 * exp(-pow(dir.x * 2.4, 2.0)) * step(0.45, fract(seed * 7.13));
        float lobe1 = 0.17 * sin(dir.x * 2.4 + ph1) * cos(dir.y * 2.2 - ph2);
        float lobe2 = 0.11 * sin(dir.z * 3.6 + ph2) * sin(dir.x * 2.9 + dir.y * 2.7 + ph1);
        float ridge = 0.06 * cos((dir.x - dir.z) * 5.0 + ph3) * cos((dir.y + dir.z) * 4.5 - ph1);
        vec3 c1 = normalize(vec3(sin(ph1), cos(ph2), sin(ph3)));
        float d1 = max(0.0, dot(dir, c1) - 0.60) / 0.40;
        return clamp(1.0 + pinch + lobe1 + lobe2 + ridge - 0.14 * d1 * d1, 0.54, 1.32);
      }

      vec3 sculptedPoint(vec3 dir, vec3 axes, float seed) {
        return dir * sculptRadius(dir, seed) * axes;
      }

      void main() {
        vec3 center = evaluateTrojanWorldPos(aLib, aEpi, uDays, uJupU, uJupW, uJupH, uJupR);
        float camDist = length(cameraPosition - center);
        float nearFade = smoothstep(1.2, 4.2, camDist);
        float focusFade = uFocusClearance > 0.0
          ? smoothstep(uFocusClearance, uFocusClearance * 2.25, distance(center, uFocusPos))
          : 1.0;

        float scaleFactor = uTrojanRockBlend * smoothstep(0.0, 0.35, uOpacity) * nearFade * focusFade;
        if (scaleFactor <= 0.002) {
          vWorldPos = center;
          vWorldNormal = vec3(0.0, 1.0, 0.0);
          vLocalDir = vec3(0.0, 1.0, 0.0);
          vColor = aColor;
          vSeed = aShape.w;
          vSculptR = 1.0;
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          return;
        }

        vec3 dir = normalize(position);
        float seed = aShape.w;
        vec3 unitAxes = vec3(1.0, aShape.y, aShape.z);
        float r0 = sculptRadius(dir, seed);

        vec3 up = abs(dir.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
        vec3 t1 = normalize(cross(up, dir));
        vec3 t2 = cross(dir, t1);
        float eps = 0.04;
        vec3 p0 = dir * r0 * unitAxes;
        vec3 p1 = sculptedPoint(normalize(dir + t1 * eps), unitAxes, seed);
        vec3 p2 = sculptedPoint(normalize(dir + t2 * eps), unitAxes, seed);
        vec3 localNormal = normalize(cross(p1 - p0, p2 - p0));
        if (dot(localNormal, dir) < 0.0) localNormal = -localNormal;

        vec3 spinAxis = normalize(aSpin.xyz);
        float spinAngle = seed * 6.2831853 + aSpin.w * uDays;
        vec3 rotatedPos = rotateAxis(p0 * (aShape.x * scaleFactor), spinAxis, spinAngle);
        vec3 rotatedNormal = normalize(rotateAxis(localNormal, spinAxis, spinAngle));

        vec3 worldPos = center + rotatedPos;
        vWorldPos = worldPos;
        vWorldNormal = rotatedNormal;
        vLocalDir = dir;
        vColor = aColor * (0.74 + 0.28 * aAlbedo);
        vSeed = seed;
        vSculptR = r0;

        gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec3 vLocalDir;
      varying vec3 vColor;
      varying float vSeed;
      varying float vSculptR;

      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 L = normalize(-vWorldPos);
        vec3 V = normalize(cameraPosition - vWorldPos);

        float s = vSeed * 19.17;
        float grain =
          sin(vLocalDir.x * 13.0 + s) * cos(vLocalDir.y * 11.0 - s * 0.7) * 0.5 +
          cos(vLocalDir.z * 18.0 + vLocalDir.x * 9.0 + s * 1.2) * 0.5;
        float cavityAo = 0.66 + 0.38 * smoothstep(0.64, 1.14, vSculptR);
        vec3 albedo = vColor * (0.80 + 0.24 * grain) * cavityAo;

        float ndotl = max(dot(N, L), 0.0);
        float ndotv = max(dot(N, V), 0.06);
        float lommelSeeliger = ndotl / (ndotl + ndotv * 0.65 + 0.09);
        float diffuse = mix(ndotl, lommelSeeliger * 1.10, 0.50);
        float opposition = 1.0 + 0.16 * pow(max(0.0, dot(L, V)), 5.0);

        vec3 lit = albedo * (0.038 + diffuse * 1.38 * opposition);
        gl_FragColor = vec4(lit, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: false,
    depthWrite: true,
    depthTest: true,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'jupiter-trojans-rocks';
  mesh.visible = false;
  mesh.raycast = () => {};
  return mesh;
}

/**
 * Create the multi-layered, GPU-animated Main Asteroid Belt between Mars and Jupiter
 * together with Jupiter's co-orbital L4 (Greek) and L5 (Trojan) tadpole clouds:
 * 1) Main Belt: translucent dust veil (smeared Kirkwood resonances) + GPU Keplerian
 *    particle field + zoom-activated 3D sculpted rocks.
 * 2) Jupiter Trojans: live ephemeris-locked L4 (+60 deg) and L5 (-60 deg) curved tadpole
 *    arcs with real ~58/42 L4>L5 asymmetry, ~150 yr coupled libration, D/P-type reddish
 *    coloration, subtle dust arcs, and zoom-activated 3D sculpted boulders.
 */
export function createAsteroidBelt({ bodies, physicalData, mobile = false } = {}) {
  const layout = resolveBeltLayout({ bodies, physicalData });
  const particleCount = mobile ? 4200 : 6800;
  const rockCount = mobile ? 240 : 420;
  const trojanCount = mobile ? 1050 : 1750;
  const trojanRockCount = mobile ? 80 : 140;

  const records = generateAsteroidPopulation({ layout, particleCount, rockCount });
  const trojanRecords = generateTrojanPopulation({ trojanCount, rockCount: trojanRockCount });
  const trojanL4Count = trojanRecords.filter((r) => r.camp === 'L4').length;
  const trojanL5Count = trojanCount - trojanL4Count;

  // Bounding radii encompass outer excursions plus vertical inclination margin.
  const boundingRadius = layout.outerSkirtRadius + 10;
  const trojanBoundingRadius = layout.jupiterOrbit * 1.32;

  const initialJupiter = computeJupiterFrame({ dateMs: J2000_MS, fallbackRadius: layout.jupiterOrbit });

  const sharedUniforms = {
    uDays: { value: 0 },
    uOpacity: { value: 1 },
    uPixelRatio: { value: 1 },
    uViewportHeight: { value: 900 },
    uDustVisibility: { value: 1 },
    uRockBlend: { value: 0 },
    uTrojanDustVisibility: { value: 1 },
    uTrojanRockBlend: { value: 0 },
    uJupU: { value: initialJupiter.u.clone() },
    uJupW: { value: initialJupiter.w.clone() },
    uJupH: { value: initialJupiter.h.clone() },
    uJupR: { value: initialJupiter.r },
    uFocusPos: { value: new THREE.Vector3(0, 0, 0) },
    uFocusClearance: { value: 0 },
  };

  const group = new THREE.Group();
  group.name = 'main-asteroid-belt';

  const dustMesh = createDustBand(layout, sharedUniforms);
  const pointsMesh = createAsteroidPoints(records, sharedUniforms, boundingRadius);
  const rocksMesh = createAsteroidRocks(records, rockCount, sharedUniforms, boundingRadius);

  const trojanDustMesh = createTrojanDust(sharedUniforms, trojanBoundingRadius);
  const trojanPointsMesh = createTrojanPoints(trojanRecords, sharedUniforms, trojanBoundingRadius);
  const trojanRocksMesh = createTrojanRocks(trojanRecords, trojanRockCount, sharedUniforms, trojanBoundingRadius);

  group.add(dustMesh, pointsMesh, rocksMesh, trojanDustMesh, trojanPointsMesh, trojanRocksMesh);

  let currentDays = 0;
  let currentOpacity = 1;
  let currentBeltCamDist = 900;
  let currentTrojanCamDist = 900;
  let currentJupiterFrame = initialJupiter;

  function setDate(dateMs, { jupiterPosition = null, jupiterVelocity = null } = {}) {
    currentDays = (dateMs - J2000_MS) / MS_PER_DAY;
    sharedUniforms.uDays.value = currentDays;
    currentJupiterFrame = computeJupiterFrame({
      jupiterPosition,
      jupiterVelocity,
      dateMs,
      fallbackRadius: layout.jupiterOrbit,
    });
    sharedUniforms.uJupU.value.copy(currentJupiterFrame.u);
    sharedUniforms.uJupW.value.copy(currentJupiterFrame.w);
    sharedUniforms.uJupH.value.copy(currentJupiterFrame.h);
    sharedUniforms.uJupR.value = currentJupiterFrame.r;
  }

  function update({
    camera,
    context = 1,
    focused = null,
    pixelRatio = 1,
    viewportHeight = 900,
  } = {}) {
    currentOpacity = clamp(context, 0, 1);
    const visible = currentOpacity > 0.002;
    group.visible = visible;
    sharedUniforms.uOpacity.value = currentOpacity;
    sharedUniforms.uPixelRatio.value = Math.max(0.5, pixelRatio);
    sharedUniforms.uViewportHeight.value = Math.max(200, viewportHeight);

    if (!visible || !camera) {
      rocksMesh.visible = false;
      dustMesh.visible = false;
      trojanRocksMesh.visible = false;
      trojanDustMesh.visible = false;
      return;
    }

    // Distance from camera to the Main Belt midplane annulus.
    const midR = 0.5 * (layout.innerCoreRadius + layout.outerCoreRadius);
    const halfSpan = 0.5 * (layout.outerCoreRadius - layout.innerCoreRadius) + 2.5;
    const camXZ = Math.hypot(camera.position.x, camera.position.z);
    const radialGap = Math.max(0, Math.abs(camXZ - midR) - halfSpan);
    currentBeltCamDist = Math.hypot(radialGap, camera.position.y);

    // Wide overview dust veil dissolves cleanly when flying inside or close to the Main Belt.
    const dustVis = smoothstep(32, 165, currentBeltCamDist);
    sharedUniforms.uDustVisibility.value = dustVis;
    dustMesh.visible = dustVis > 0.005;

    // 3D sculpted Main Belt rocks activate only when zoomed close enough to resolve cleanly.
    const rockBlend = 1 - smoothstep(145, 340, currentBeltCamDist);
    sharedUniforms.uRockBlend.value = rockBlend;
    rocksMesh.visible = rockBlend > 0.01 && currentOpacity > 0.01;

    // Nearest distance from camera to either L4 or L5 Trojan tadpole arc.
    const distL4 = Math.max(0, camera.position.distanceTo(currentJupiterFrame.l4) - 24);
    const distL5 = Math.max(0, camera.position.distanceTo(currentJupiterFrame.l5) - 24);
    currentTrojanCamDist = Math.min(distL4, distL5);

    const trojanDustVis = smoothstep(30, 155, currentTrojanCamDist);
    sharedUniforms.uTrojanDustVisibility.value = trojanDustVis;
    trojanDustMesh.visible = trojanDustVis > 0.005;

    const trojanRockBlend = 1 - smoothstep(130, 310, currentTrojanCamDist);
    sharedUniforms.uTrojanRockBlend.value = trojanRockBlend;
    trojanRocksMesh.visible = trojanRockBlend > 0.01 && currentOpacity > 0.01;

    // Keep focused planets, dwarf planets, and moons clear of passing background rocks.
    if (focused?.root?.position) {
      sharedUniforms.uFocusPos.value.copy(focused.root.position);
      const baseR = focused.renderRadius || focused.radius || 0.5;
      sharedUniforms.uFocusClearance.value = Math.max(baseR * 2.6, 1.4);
    } else {
      sharedUniforms.uFocusClearance.value = 0;
    }
  }

  function snapshot() {
    return {
      visible: group.visible,
      opacity: currentOpacity,
      daysSinceJ2000: currentDays,
      particleCount,
      rockCount,
      rocksVisible: rocksMesh.visible,
      dustVisible: dustMesh.visible,
      rockBlend: sharedUniforms.uRockBlend.value,
      beltCameraDistance: currentBeltCamDist,
      innerCoreRadius: layout.innerCoreRadius,
      outerCoreRadius: layout.outerCoreRadius,
      outerSkirtRadius: layout.outerSkirtRadius,
      kirkwoodRadii: layout.gapRadii.map((g) => ({ label: g.label, aAu: g.aAu, displayRadius: g.displayRadius })),
      trojans: {
        count: trojanCount,
        l4Count: trojanL4Count,
        l5Count: trojanL5Count,
        rockCount: trojanRockCount,
        rocksVisible: trojanRocksMesh.visible,
        dustVisible: trojanDustMesh.visible,
        rockBlend: sharedUniforms.uTrojanRockBlend.value,
        cameraDistance: currentTrojanCamDist,
        jupiterRadius: currentJupiterFrame.r,
        l4: currentJupiterFrame.l4.toArray(),
        l5: currentJupiterFrame.l5.toArray(),
      },
    };
  }

  function dispose() {
    dustMesh.geometry.dispose();
    dustMesh.material.dispose();
    pointsMesh.geometry.dispose();
    pointsMesh.material.dispose();
    rocksMesh.geometry.dispose();
    rocksMesh.material.dispose();
    trojanDustMesh.geometry.dispose();
    trojanDustMesh.material.dispose();
    trojanPointsMesh.geometry.dispose();
    trojanPointsMesh.material.dispose();
    trojanRocksMesh.geometry.dispose();
    trojanRocksMesh.material.dispose();
  }

  return {
    group,
    layout,
    setDate,
    update,
    snapshot,
    dispose,
  };
}
