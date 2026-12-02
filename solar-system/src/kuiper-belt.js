import * as THREE from 'three';
import { DISPLAY_LONGITUDE_OFFSET } from './sky-coordinates.js';
import { J2000_MS, MS_PER_DAY, GAUSS_K_RAD_PER_DAY } from './asteroid-belt.js';

// Statistical outer Solar System Kuiper Belt & Scattered Disk display model.
// Individual background Kuiper Belt Objects (KBOs) are a deterministic procedural
// population grounded in observed dynamical classes (CFEPS / OSSOS / New Horizons):
//   - 3:2 resonant Plutinos near ~39.5 AU
//   - Cold Classical Belt (42.4–47.7 AU, low inclination < 5 deg, ultra-reddish tholin frost)
//   - Hot Classical Belt (39.5–48.0 AU, dynamically excited inclination, neutral icy blue-grey)
//   - Sparse Scattered Disk transition (47.8–72.0 AU, broad inclination, cool silver/methane ice)
// Only catalogue dwarf planets (Pluto, Makemake, Haumea, Eris) use JPL / SBDB orbits.
export const KUIPER_NEPTUNE_AU = 30.0699;
export const KUIPER_PLUTINO_AU = 39.4821; // 3:2 Neptune mean-motion resonance
export const KUIPER_COLD_INNER_AU = 42.4;
export const KUIPER_COLD_OUTER_AU = 47.7; // 2:1 Neptune resonance ("Kuiper cliff")
export const KUIPER_CLIFF_AU = 47.8;
export const KUIPER_SCATTERED_MAX_AU = 72.0;
export const KUIPER_NEPTUNE_CLEARANCE = 19.5; // Clears Neptune + Triton (8.8) + Nereid (18.8)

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

function createRng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function eclipticToSceneXYZ(xe, ye, ze) {
  return [
    COS_OFFSET * xe + SIN_OFFSET * ye,
    ze,
    SIN_OFFSET * xe - COS_OFFSET * ye,
  ];
}

function orbitBasisInScene({ rDisplay, eDisplay, incRad, nodeRad, argPeriRad }) {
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

export function kuiperMeanMotionRadPerDay(aAu) {
  return GAUSS_K_RAD_PER_DAY / Math.pow(aAu, 1.5);
}

export function solveKuiperEccentricAnomaly(M, e) {
  const m = ((M % TWO_PI) + TWO_PI) % TWO_PI;
  let E = m + e * Math.sin(m) + 0.5 * e * e * Math.sin(2 * m);
  for (let iter = 0; iter < 2; iter++) {
    E -= (E - e * Math.sin(E) - m) / (1 - e * Math.cos(E));
  }
  return E;
}

/**
 * Resolve outer Solar System radial anchors from Neptune, Pluto, Makemake, Haumea, and Eris.
 * Maps 30–72 AU smoothly into scene coordinates without altering catalogue SYSTEM_RADIUS:
 *   - Neptune (30.07 AU) -> neptuneOrbit (~256.44), strict clearance out to neptuneOrbit + 19.5
 *   - 3:2 Plutino resonance (39.48 AU) -> plutoOrbit (~290.42)
 *   - Cold/Hot Classical Belt (42.4–47.7 AU) -> enveloping Makemake (305.9) & Haumea (314.6)
 *   - Sparse Scattered Disk (47.8–72.0 AU) -> extending past Eris (327.7) to ~370
 */
export function resolveKuiperLayout({ bodies, physicalData }) {
  const neptune = bodies.find((b) => b.id === 'neptune');
  const pluto = bodies.find((b) => b.id === 'pluto');
  const makemake = bodies.find((b) => b.id === 'makemake');
  const haumea = bodies.find((b) => b.id === 'haumea');
  const eris = bodies.find((b) => b.id === 'eris');

  const neptuneOrbit = neptune?.orbit ?? 256.44;
  const plutoOrbit = pluto?.orbit ?? 290.42;
  const makemakeOrbit = makemake?.orbit ?? 305.91;
  const haumeaOrbit = haumea?.orbit ?? 314.55;
  const erisOrbit = eris?.orbit ?? 327.70;

  const neptuneAu = physicalData?.neptune?.orbitAU ?? KUIPER_NEPTUNE_AU;
  const plutoAu = physicalData?.pluto?.orbitAU ?? KUIPER_PLUTINO_AU;
  const cliffDisplay = Math.max(haumeaOrbit + 3.5, plutoOrbit + 26.0);
  const scatteredSlope = 2.15; // smooth outer taper beyond 47.8 AU

  const innerSlope = (plutoOrbit - neptuneOrbit) / Math.max(1e-6, plutoAu - neptuneAu);
  const coreSlope = (cliffDisplay - plutoOrbit) / Math.max(1e-6, KUIPER_CLIFF_AU - plutoAu);

  const auToDisplayRadius = (aAu) => {
    if (aAu <= plutoAu) {
      return neptuneOrbit + (aAu - neptuneAu) * innerSlope;
    }
    if (aAu <= KUIPER_CLIFF_AU) {
      return plutoOrbit + (aAu - plutoAu) * coreSlope;
    }
    return cliffDisplay + (aAu - KUIPER_CLIFF_AU) * scatteredSlope;
  };

  const minSafeDisplayR = neptuneOrbit + KUIPER_NEPTUNE_CLEARANCE;

  return Object.freeze({
    neptuneOrbit,
    plutoOrbit,
    makemakeOrbit,
    haumeaOrbit,
    erisOrbit,
    neptuneAu,
    plutoAu,
    minSafeDisplayR,
    innerEdgeRadius: minSafeDisplayR,
    plutinoRadius: auToDisplayRadius(plutoAu),
    coldInnerRadius: auToDisplayRadius(KUIPER_COLD_INNER_AU),
    coldOuterRadius: auToDisplayRadius(KUIPER_COLD_OUTER_AU),
    cliffRadius: cliffDisplay,
    scatteredOuterRadius: auToDisplayRadius(KUIPER_SCATTERED_MAX_AU),
    auToDisplayRadius,
  });
}

// Bimodal TNO colour taxonomy (sRGB converted to linear RGB).
// Cold Classicals: ultra-reddish tholin-coated frost (New Horizons Arrokoth / Peixinho et al. 2015).
// Hot Classicals & Plutinos: neutral icy slate-grey to pale warm beige.
// Scattered Disk: crisp methane/nitrogen frost-blue mixed with muted dark ice.
const KUIPER_COLORS = Object.freeze({
  cold: [
    new THREE.Color('#cfa090'),
    new THREE.Color('#c39284'),
    new THREE.Color('#d9aca0'),
    new THREE.Color('#ba8b80'),
  ],
  plutino: [
    new THREE.Color('#b6b4bc'),
    new THREE.Color('#c3b1a8'),
    new THREE.Color('#a4aab8'),
  ],
  hot: [
    new THREE.Color('#9cb2ca'),
    new THREE.Color('#8ea2b8'),
    new THREE.Color('#b2c2d4'),
  ],
  scattered: [
    new THREE.Color('#c6d5e6'),
    new THREE.Color('#98abc2'),
    new THREE.Color('#8290a4'),
    new THREE.Color('#dae4f0'),
  ],
});

function pickKuiperAppearance(popClass, rng) {
  const palette = KUIPER_COLORS[popClass] || KUIPER_COLORS.hot;
  const base = palette[Math.floor(rng() * palette.length)];
  const shade = 0.86 + rng() * 0.28;
  const albedo =
    popClass === 'cold' ? 1.12 :
    popClass === 'scattered' ? 1.02 :
    popClass === 'plutino' ? 0.94 : 0.88;
  return {
    color: [base.r * shade, base.g * shade, base.b * shade],
    albedo: albedo * (0.85 + rng() * 0.30),
  };
}

/**
 * Deterministically generate the multi-population Kuiper Belt & Scattered Disk.
 * First `rockCount` entries represent the largest background KBOs that upgrade
 * seamlessly to 3D sculpted icy planetesimals on zoom-in.
 */
export function generateKuiperPopulation({
  layout,
  particleCount = 7600,
  rockCount = 360,
  seed = 0x4b554950,
} = {}) {
  const rng = createRng(seed);
  const records = [];

  for (let i = 0; i < particleCount; i++) {
    const isNotable = i < rockCount;
    const uClass = rng();
    let popClass;
    let aAu;
    let ePhysical;
    let incDeg;

    if (uClass < 0.42) {
      // Cold Classical Belt ("Kernel" peak around ~44.0 AU + main cold band 42.4–47.7 AU)
      popClass = 'cold';
      const inKernel = rng() < 0.32;
      if (inKernel) {
        aAu = clamp(44.0 + (rng() - 0.5) * 1.4, KUIPER_COLD_INNER_AU, 45.2);
      } else {
        aAu = KUIPER_COLD_INNER_AU + rng() * (KUIPER_COLD_OUTER_AU - KUIPER_COLD_INNER_AU);
      }
      ePhysical = 0.005 + Math.pow(rng(), 1.6) * 0.060;
      incDeg = 0.3 + Math.pow(rng(), 1.55) * 4.5;
    } else if (uClass < 0.60) {
      // 3:2 Resonant Plutinos near ~39.48 AU
      popClass = 'plutino';
      const g = (rng() + rng() + rng()) / 3 - 0.5; // centered bell around 39.48 AU
      aAu = clamp(KUIPER_PLUTINO_AU + g * 2.4, 38.2, 41.0);
      ePhysical = 0.05 + Math.pow(rng(), 1.2) * 0.16;
      incDeg = 2.8 + Math.pow(rng(), 1.15) * 15.2;
    } else if (uClass < 0.84) {
      // Hot Classical Belt (39.5–48.0 AU, dynamically excited)
      popClass = 'hot';
      aAu = 39.5 + rng() * (KUIPER_CLIFF_AU - 39.5);
      ePhysical = 0.025 + Math.pow(rng(), 1.3) * 0.125;
      incDeg = 5.5 + Math.pow(rng(), 1.15) * 16.0;
    } else {
      // Sparse Scattered Disk transition (47.8–72.0 AU)
      popClass = 'scattered';
      aAu = KUIPER_CLIFF_AU + Math.pow(rng(), 1.45) * (KUIPER_SCATTERED_MAX_AU - KUIPER_CLIFF_AU);
      ePhysical = 0.08 + Math.pow(rng(), 1.1) * 0.24;
      incDeg = 6.5 + Math.pow(rng(), 1.1) * 17.0;
    }

    const rDisplay = layout.auToDisplayRadius(aAu);
    const maxSafeE = Math.max(0.004, (rDisplay - layout.minSafeDisplayR) / Math.max(1, rDisplay));
    // Display eccentricity keeps smooth orbital proportion and strict clearance outside Neptune.
    const eDisplay = Math.min(ePhysical * 0.55, 0.155, maxSafeE);

    const incRad = incDeg * DEG2RAD;
    const nodeRad = rng() * TWO_PI;
    const argPeriRad = rng() * TWO_PI;
    const m0 = rng() * TWO_PI;
    const n = kuiperMeanMotionRadPerDay(aAu);
    const { p, q } = orbitBasisInScene({ rDisplay, eDisplay, incRad, nodeRad, argPeriRad });
    const { color, albedo } = pickKuiperAppearance(popClass, rng);

    const sizeRank = isNotable
      ? 1.0 - (i / Math.max(1, rockCount)) * 0.70
      : Math.pow(rng(), 2.8) * 0.58;
    const pointSize = isNotable
      ? 2.25 + sizeRank * 1.65
      : 1.05 + sizeRank * 1.45;
    const rockRadius = isNotable
      ? 0.20 + Math.pow(sizeRank, 1.35) * 0.40
      : 0;

    // ~36% of cold-classical KBOs exhibit Arrokoth-like bilobed contact-binary elongation.
    const bilobed = popClass === 'cold' && rng() < 0.36 ? 1 : 0;

    records.push({
      popClass,
      aAu,
      rDisplay,
      ePhysical,
      eDisplay,
      incDeg,
      incRad,
      nodeRad,
      argPeriRad,
      m0,
      n,
      p,
      q,
      color,
      albedo,
      pointSize,
      rockRadius,
      isNotable,
      bilobed,
      shapeSeed: rng() * 1000,
      spinRate: (0.20 + rng() * 0.85) * (rng() < 0.5 ? 1 : -1),
      spinPhase: rng() * TWO_PI,
      axisTilt: (rng() - 0.5) * 1.5,
      axisAzimuth: rng() * TWO_PI,
    });
  }

  return records;
}

export function evaluateKuiperPosition(record, dateMs) {
  const days = (dateMs - J2000_MS) / MS_PER_DAY;
  const M = record.m0 + record.n * days;
  const E = solveKuiperEccentricAnomaly(M, record.eDisplay);
  const c = Math.cos(E) - record.eDisplay;
  const s = Math.sin(E);
  return [
    record.p[0] * c + record.q[0] * s,
    record.p[1] * c + record.q[1] * s,
    record.p[2] * c + record.q[2] * s,
  ];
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

/**
 * Subtle icy outer-Solar-System dust veil.
 * Much cooler and gentler than the inner zodiacal dust haze; fades edge-on and
 * dissolves seamlessly when flying into the Kuiper Belt.
 */
function createKuiperDust(layout, uniforms) {
  const innerR = Math.max(layout.neptuneOrbit + 14.0, layout.innerEdgeRadius - 4.0);
  const outerR = layout.scatteredOuterRadius + 14.0;
  const geometry = new THREE.RingGeometry(innerR, outerR, 180, 12);
  geometry.rotateX(-Math.PI / 2);

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uOpacity: uniforms.uOpacity,
      uDustVisibility: uniforms.uDustVisibility,
      uInnerEdge: { value: layout.innerEdgeRadius },
      uColdInner: { value: layout.coldInnerRadius },
      uColdOuter: { value: layout.coldOuterRadius },
      uOuterEdge: { value: layout.scatteredOuterRadius },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      uniform float uDustVisibility;
      uniform float uInnerEdge;
      uniform float uColdInner;
      uniform float uColdOuter;
      uniform float uOuterEdge;
      varying vec3 vWorldPos;

      void main() {
        float vis = uOpacity * uDustVisibility;
        if (vis <= 0.002) discard;

        float r = length(vWorldPos.xz);
        float innerRamp = smoothstep(uInnerEdge - 3.5, uColdInner - 4.0, r);
        float coreBand = smoothstep(uColdInner - 10.0, uColdInner + 2.0, r)
          * (1.0 - smoothstep(uColdOuter - 2.0, uColdOuter + 14.0, r));
        float outerTail = (1.0 - smoothstep(uColdOuter, uOuterEdge + 12.0, r)) * 0.44;
        float radialProfile = innerRamp * clamp(0.18 + coreBand * 0.85 + outerTail, 0.0, 1.0);
        if (radialProfile <= 0.004) discard;

        float az = atan(vWorldPos.z, vWorldPos.x);
        float grain = 0.90 + 0.06 * sin(az * 3.0 + r * 0.06) + 0.04 * cos(az * 7.0 - r * 0.11);

        // Fade cleanly at grazing edge-on angles so the dust veil never looks like a flat plate.
        vec3 toCam = normalize(cameraPosition - vWorldPos);
        float tiltFade = smoothstep(0.08, 0.44, abs(toCam.y));

        // Cool frosty indigo-silver outer disk with a hint of dusty rose-lavender along the cold core.
        vec3 coreTint = vec3(0.56, 0.56, 0.66);
        vec3 outerTint = vec3(0.42, 0.52, 0.68);
        vec3 color = mix(outerTint, coreTint, coreBand * 0.65);

        float alpha = radialProfile * grain * tiltFade * vis * 0.036;
        if (alpha <= 0.0008) discard;

        gl_FragColor = vec4(color, alpha);
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'kuiper-belt-dust';
  mesh.renderOrder = -2;
  mesh.frustumCulled = false;
  mesh.raycast = () => {};
  return mesh;
}

function createKuiperPoints(records, uniforms, boundingRadius) {
  const count = records.length;
  const positions = new Float32Array(count * 3);
  const basisP = new Float32Array(count * 3);
  const basisQ = new Float32Array(count * 3);
  const orbitData = new Float32Array(count * 4); // (m0, n, eDisplay, isNotable)
  const colors = new Float32Array(count * 3);
  const visualData = new Float32Array(count * 2); // (pointSize, albedo)

  for (let i = 0; i < count; i++) {
    const rec = records[i];
    const i3 = i * 3;
    const i4 = i * 4;
    const i2 = i * 2;

    basisP[i3] = rec.p[0];
    basisP[i3 + 1] = rec.p[1];
    basisP[i3 + 2] = rec.p[2];

    basisQ[i3] = rec.q[0];
    basisQ[i3 + 1] = rec.q[1];
    basisQ[i3 + 2] = rec.q[2];

    orbitData[i4] = rec.m0;
    orbitData[i4 + 1] = rec.n;
    orbitData[i4 + 2] = rec.eDisplay;
    orbitData[i4 + 3] = rec.isNotable ? 1 : 0;

    colors[i3] = rec.color[0];
    colors[i3 + 1] = rec.color[1];
    colors[i3 + 2] = rec.color[2];

    visualData[i2] = rec.pointSize;
    visualData[i2 + 1] = rec.albedo;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aBasisP', new THREE.BufferAttribute(basisP, 3));
  geometry.setAttribute('aBasisQ', new THREE.BufferAttribute(basisQ, 3));
  geometry.setAttribute('aOrbit', new THREE.BufferAttribute(orbitData, 4));
  geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('aVisual', new THREE.BufferAttribute(visualData, 2));
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), boundingRadius);

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uDays: uniforms.uDays,
      uOpacity: uniforms.uOpacity,
      uRockBlend: uniforms.uRockBlend,
      uPixelRatio: uniforms.uPixelRatio,
      uViewportHeight: uniforms.uViewportHeight,
      uFocusPos: uniforms.uFocusPos,
      uFocusClearance: uniforms.uFocusClearance,
    },
    vertexShader: /* glsl */ `
      attribute vec3 aBasisP;
      attribute vec3 aBasisQ;
      attribute vec4 aOrbit;
      attribute vec3 aColor;
      attribute vec2 aVisual;

      uniform float uDays;
      uniform float uOpacity;
      uniform float uRockBlend;
      uniform float uPixelRatio;
      uniform float uViewportHeight;
      uniform vec3 uFocusPos;
      uniform float uFocusClearance;

      varying vec3 vColor;
      varying float vAlpha;

      ${KEPLER_GLSL}

      void main() {
        float M = aOrbit.x + aOrbit.y * uDays;
        float e = aOrbit.z;
        float E = solveKepler(M, e);
        vec3 worldPos = aBasisP * (cos(E) - e) + aBasisQ * sin(E);

        vec4 mvPos = modelViewMatrix * vec4(worldPos, 1.0);
        float camDist = -mvPos.z;

        // Solar phase shading (Sun sits at origin).
        vec3 toSun = normalize(-worldPos);
        vec3 toCam = normalize(cameraPosition - worldPos);
        float cosPhase = clamp(dot(toSun, toCam), -1.0, 1.0);
        float phaseIllum = 0.44 + 0.56 * pow(0.5 + 0.5 * cosPhase, 0.72);

        // Soft distant falloff so the outer scattered disk tapers naturally into deep space.
        float distScale = clamp(760.0 / max(camDist, 45.0), 0.74, 2.05);
        float desiredSize = aVisual.x * distScale * (uViewportHeight / 900.0) * uPixelRatio;
        float minFootprint = 1.25 * uPixelRatio;
        float renderedSize = clamp(desiredSize, minFootprint, 6.2 * uPixelRatio);
        float energyScale = clamp(desiredSize / max(renderedSize, 0.001), 0.34, 1.0);

        // Smooth LOD handoff for notable KBOs transitioning to 3D icy meshes.
        float handoff = mix(1.0, 1.0 - uRockBlend * 0.96, aOrbit.w);

        float nearFade = smoothstep(1.8, 7.0, camDist);
        float focusClear = uFocusClearance > 0.0
          ? smoothstep(uFocusClearance * 0.72, uFocusClearance * 1.45, length(worldPos - uFocusPos))
          : 1.0;

        float alpha = uOpacity * energyScale * handoff * nearFade * focusClear
          * clamp(0.42 + 0.34 * aVisual.y, 0.30, 0.78);

        vColor = aColor * (0.86 + 0.34 * aVisual.y) * phaseIllum;
        vAlpha = alpha;

        if (alpha <= 0.004 || camDist <= 0.25) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          gl_PointSize = 0.0;
          return;
        }

        gl_Position = projectionMatrix * mvPos;
        gl_PointSize = renderedSize;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vAlpha;

      void main() {
        vec2 p = gl_PointCoord - 0.5;
        float r2 = dot(p, p) * 4.0;
        if (r2 > 1.0) discard;
        float core = exp(-r2 * 2.45) * (1.0 - smoothstep(0.54, 1.0, r2));
        float alpha = core * vAlpha;
        if (alpha <= 0.003) discard;
        gl_FragColor = vec4(vColor, alpha);
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
  });

  const points = new THREE.Points(geometry, material);
  points.name = 'kuiper-belt-points';
  points.frustumCulled = false;
  points.raycast = () => {};
  return points;
}

/**
 * Zoom-activated 3D sculpted icy planetesimals (including Arrokoth-inspired bilobed shapes).
 */
function createKuiperRocks(records, rockCount, uniforms, boundingRadius) {
  const baseGeo = new THREE.IcosahedronGeometry(1, 2);
  const instGeo = new THREE.InstancedBufferGeometry();
  instGeo.index = baseGeo.index;
  instGeo.attributes.position = baseGeo.attributes.position;
  instGeo.attributes.normal = baseGeo.attributes.normal;
  instGeo.instanceCount = rockCount;

  const basisP = new Float32Array(rockCount * 3);
  const basisQ = new Float32Array(rockCount * 3);
  const orbitData = new Float32Array(rockCount * 4); // (m0, n, eDisplay, rockRadius)
  const rockColor = new Float32Array(rockCount * 3);
  const rockShape = new Float32Array(rockCount * 4); // (seed, bilobed, spinRate, spinPhase)
  const rockAxes = new Float32Array(rockCount * 4);  // (scaleX, scaleY, scaleZ, axisTilt)

  const rng = createRng(0x4b424f33);

  for (let i = 0; i < rockCount; i++) {
    const rec = records[i];
    const i3 = i * 3;
    const i4 = i * 4;

    basisP[i3] = rec.p[0];
    basisP[i3 + 1] = rec.p[1];
    basisP[i3 + 2] = rec.p[2];

    basisQ[i3] = rec.q[0];
    basisQ[i3 + 1] = rec.q[1];
    basisQ[i3 + 2] = rec.q[2];

    orbitData[i4] = rec.m0;
    orbitData[i4 + 1] = rec.n;
    orbitData[i4 + 2] = rec.eDisplay;
    orbitData[i4 + 3] = rec.rockRadius;

    rockColor[i3] = rec.color[0];
    rockColor[i3 + 1] = rec.color[1];
    rockColor[i3 + 2] = rec.color[2];

    rockShape[i4] = rec.shapeSeed;
    rockShape[i4 + 1] = rec.bilobed;
    rockShape[i4 + 2] = rec.spinRate;
    rockShape[i4 + 3] = rec.spinPhase;

    if (rec.bilobed > 0.5) {
      // Flattened contact-binary proportions inspired by 486958 Arrokoth
      rockAxes[i4] = 1.28 + rng() * 0.24;
      rockAxes[i4 + 1] = 0.54 + rng() * 0.16;
      rockAxes[i4 + 2] = 0.80 + rng() * 0.18;
    } else {
      rockAxes[i4] = 0.84 + rng() * 0.44;
      rockAxes[i4 + 1] = 0.66 + rng() * 0.36;
      rockAxes[i4 + 2] = 0.74 + rng() * 0.40;
    }
    rockAxes[i4 + 3] = rec.axisTilt;
  }

  instGeo.setAttribute('aBasisP', new THREE.InstancedBufferAttribute(basisP, 3));
  instGeo.setAttribute('aBasisQ', new THREE.InstancedBufferAttribute(basisQ, 3));
  instGeo.setAttribute('aOrbit', new THREE.InstancedBufferAttribute(orbitData, 4));
  instGeo.setAttribute('aColor', new THREE.InstancedBufferAttribute(rockColor, 3));
  instGeo.setAttribute('aShape', new THREE.InstancedBufferAttribute(rockShape, 4));
  instGeo.setAttribute('aAxes', new THREE.InstancedBufferAttribute(rockAxes, 4));
  instGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), boundingRadius);

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uDays: uniforms.uDays,
      uOpacity: uniforms.uOpacity,
      uRockBlend: uniforms.uRockBlend,
      uFocusPos: uniforms.uFocusPos,
      uFocusClearance: uniforms.uFocusClearance,
    },
    vertexShader: /* glsl */ `
      attribute vec3 aBasisP;
      attribute vec3 aBasisQ;
      attribute vec4 aOrbit;
      attribute vec3 aColor;
      attribute vec4 aShape;
      attribute vec4 aAxes;

      uniform float uDays;
      uniform float uOpacity;
      uniform float uRockBlend;
      uniform vec3 uFocusPos;
      uniform float uFocusClearance;

      varying vec3 vNormalWorld;
      varying vec3 vWorldPos;
      varying vec3 vColor;
      varying float vCavity;
      varying float vVis;

      ${KEPLER_GLSL}

      float iceRadius(vec3 d, float seed, float bilobed) {
        vec3 p1 = vec3(seed * 0.17, seed * 0.31, seed * 0.13);
        float w1 = sin(d.x * 2.5 + p1.x) * cos(d.y * 2.3 + p1.y) * sin(d.z * 2.7 + p1.z);
        float w2 = sin((d.x - d.y) * 4.2 + p1.y * 1.4) * cos((d.y + d.z) * 4.0 + p1.z);
        float w3 = sin(d.x * 7.8 + p1.z * 2.1) * sin(d.y * 8.1 - p1.x) * cos(d.z * 7.5 + p1.y);
        // Gentle equatorial neck pinch along X for contact-binary KBOs.
        float neck = bilobed * (-0.28 * exp(-d.x * d.x * 7.5) + 0.08 * d.x * d.x);
        return 1.0 + 0.16 * w1 + 0.075 * w2 + 0.032 * w3 + neck;
      }

      vec3 sculptUnit(vec3 dir, vec3 axes, float seed, float bilobed) {
        return (dir * axes) * iceRadius(dir, seed, bilobed);
      }

      mat3 rotY(float a) {
        float c = cos(a), s = sin(a);
        return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c);
      }

      mat3 rotX(float a) {
        float c = cos(a), s = sin(a);
        return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c);
      }

      void main() {
        float M = aOrbit.x + aOrbit.y * uDays;
        float e = aOrbit.z;
        float E = solveKepler(M, e);
        vec3 center = aBasisP * (cos(E) - e) + aBasisQ * sin(E);

        float focusClear = uFocusClearance > 0.0
          ? smoothstep(uFocusClearance * 0.72, uFocusClearance * 1.45, length(center - uFocusPos))
          : 1.0;
        float camDist = length(cameraPosition - center);
        float nearFade = smoothstep(2.0, 6.8, camDist);
        float vis = uOpacity * uRockBlend * focusClear * nearFade;
        float scaleFactor = aOrbit.w * clamp(vis, 0.0, 1.0);

        if (scaleFactor <= 0.002) {
          vNormalWorld = vec3(0.0, 1.0, 0.0);
          vWorldPos = center;
          vColor = aColor;
          vCavity = 1.0;
          vVis = 0.0;
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          return;
        }

        vec3 dir = normalize(position);
        float seed = aShape.x;
        float bilobed = aShape.y;
        vec3 unitAxes = aAxes.xyz;

        vec3 p0 = sculptUnit(dir, unitAxes, seed, bilobed);
        vec3 refUp = abs(dir.y) > 0.9 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
        vec3 t1 = normalize(cross(refUp, dir));
        vec3 t2 = cross(dir, t1);
        float eps = 0.04;
        vec3 p1 = sculptUnit(normalize(dir + t1 * eps), unitAxes, seed, bilobed);
        vec3 p2 = sculptUnit(normalize(dir + t2 * eps), unitAxes, seed, bilobed);
        vec3 localNormal = normalize(cross(p1 - p0, p2 - p0));
        if (dot(localNormal, dir) < 0.0) localNormal = -localNormal;

        float spinAngle = aShape.w + aShape.z * uDays * 0.009;
        mat3 spinMat = rotX(aAxes.w) * rotY(spinAngle);

        vec3 worldPos = center + spinMat * (p0 * scaleFactor);
        vNormalWorld = normalize(spinMat * localNormal);
        vWorldPos = worldPos;
        vColor = aColor;
        vCavity = clamp(0.66 + 0.56 * (iceRadius(dir, seed, bilobed) - 0.80), 0.52, 1.08);
        vVis = vis;

        gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vNormalWorld;
      varying vec3 vWorldPos;
      varying vec3 vColor;
      varying float vCavity;
      varying float vVis;

      void main() {
        if (vVis <= 0.01) discard;
        vec3 N = normalize(vNormalWorld);
        vec3 L = normalize(-vWorldPos);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 H = normalize(L + V);

        float ndotl = max(dot(N, L), 0.0);
        float ndotv = max(dot(N, V), 0.0);

        // Matte frosted-ice regolith scattering with subtle frost glint.
        float ls = ndotl / max(ndotl + ndotv, 0.24);
        float diffuse = mix(ndotl, ls, 0.52);
        float frostGlint = pow(max(dot(N, H), 0.0), 14.0) * ndotl * 0.14;
        float ambient = 0.065;

        vec3 shaded = vColor * vCavity * (ambient + diffuse * 1.48) + vec3(0.86, 0.92, 1.0) * frostGlint;
        gl_FragColor = vec4(shaded, clamp(vVis, 0.0, 1.0));
        #include <colorspace_fragment>
      }
    `,
    transparent: false,
    depthWrite: true,
    depthTest: true,
  });

  const mesh = new THREE.Mesh(instGeo, material);
  mesh.name = 'kuiper-belt-rocks';
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.raycast = () => {};
  return mesh;
}

/**
 * Create the complete GPU-driven Outer Solar System Kuiper Belt & Scattered Disk.
 */
export function createKuiperBelt({ bodies, physicalData, mobile = false } = {}) {
  const layout = resolveKuiperLayout({ bodies, physicalData });
  const particleCount = mobile ? 4400 : 7600;
  const rockCount = mobile ? 200 : 360;
  const records = generateKuiperPopulation({ layout, particleCount, rockCount });
  const boundingRadius = layout.scatteredOuterRadius + 64;

  const sharedUniforms = {
    uDays: { value: 0 },
    uOpacity: { value: 1 },
    uDustVisibility: { value: 1 },
    uRockBlend: { value: 0 },
    uPixelRatio: { value: 1 },
    uViewportHeight: { value: 900 },
    uFocusPos: { value: new THREE.Vector3(0, 0, 0) },
    uFocusClearance: { value: 0 },
  };

  const group = new THREE.Group();
  group.name = 'kuiper-belt';

  const dustMesh = createKuiperDust(layout, sharedUniforms);
  const pointsMesh = createKuiperPoints(records, sharedUniforms, boundingRadius);
  const rocksMesh = createKuiperRocks(records, rockCount, sharedUniforms, boundingRadius);
  group.add(dustMesh, pointsMesh, rocksMesh);

  let currentDays = 0;
  let currentOpacity = 1;
  let currentCamDist = 900;

  function setDate(dateMs) {
    currentDays = (dateMs - J2000_MS) / MS_PER_DAY;
    sharedUniforms.uDays.value = currentDays;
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
      dustMesh.visible = false;
      rocksMesh.visible = false;
      return;
    }

    const midR = 0.5 * (layout.innerEdgeRadius + layout.scatteredOuterRadius);
    const halfSpan = 0.5 * (layout.scatteredOuterRadius - layout.innerEdgeRadius) + 8.0;
    const camXZ = Math.hypot(camera.position.x, camera.position.z);
    const radialGap = Math.max(0, Math.abs(camXZ - midR) - halfSpan);
    currentCamDist = Math.hypot(radialGap, camera.position.y);

    const dustVis = smoothstep(65, 240, currentCamDist);
    sharedUniforms.uDustVisibility.value = dustVis;
    dustMesh.visible = dustVis > 0.005;

    const rockBlend = 1 - smoothstep(155, 360, currentCamDist);
    sharedUniforms.uRockBlend.value = rockBlend;
    rocksMesh.visible = rockBlend > 0.01 && currentOpacity > 0.01;

    if (focused?.root?.position) {
      sharedUniforms.uFocusPos.value.copy(focused.root.position);
      const baseR = focused.renderRadius || focused.radius || 0.5;
      sharedUniforms.uFocusClearance.value = Math.max(baseR * 2.8, 1.8);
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
      cameraDistance: currentCamDist,
      innerEdgeRadius: layout.innerEdgeRadius,
      plutinoRadius: layout.plutinoRadius,
      coldInnerRadius: layout.coldInnerRadius,
      coldOuterRadius: layout.coldOuterRadius,
      scatteredOuterRadius: layout.scatteredOuterRadius,
    };
  }

  function dispose() {
    dustMesh.geometry.dispose();
    dustMesh.material.dispose();
    pointsMesh.geometry.dispose();
    pointsMesh.material.dispose();
    rocksMesh.geometry.dispose();
    rocksMesh.material.dispose();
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
