import * as THREE from 'three';
import { displayRadiusKm } from './overview-scale.js';

const TWO_PI = Math.PI * 2;
const IDLE_ARC_SPAN = 0.75; // ~3/4 of an orbit visible as a graceful trailing wake
const IDLE_PICK_SPAN = 0.71; // Ignore nearly-invisible tail tip when hover-picking idle orbits

const MAJOR_PLANETS = new Set([
  'mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune',
]);

const INNER_PLANETS = new Set(['mercury', 'venus', 'earth', 'mars']);

const RING_ZONE_MOONS = new Set([
  'amalthea', 'thebe', 'adrastea', 'metis',
  'pan', 'atlas', 'prometheus', 'pandora', 'janus', 'epimetheus',
]);

const IRREGULAR_MOONS = new Set([
  'himalia', 'phoebe', 'hyperion', 'nereid',
  'styx', 'nix', 'kerberos', 'hydra',
]);

const HIGH_ECCENTRICITY_IDS = new Set([
  'mercury', 'pluto', 'makemake', 'haumea', 'eris', 'nereid', 'phoebe', 'himalia', 'bennu', 'comet-67p',
]);

const MID_SEGMENT_IDS = new Set([
  'mars', 'jupiter', 'saturn', 'ceres', 'vesta', 'iapetus', 'hyperion',
]);

const MARKER_KINDS = ['periapsis', 'apoapsis', 'ascNode', 'descNode'];

// NASA Artemis Minimal cool telemetry palette (harmonized with platform/tokens.css).
const BASE_SLATE = new THREE.Color('#8ea8c6');
const MINOR_SLATE = new THREE.Color('#778da8');
const FLIGHT_WHITE = new THREE.Color('#f5f7fa');
const BELOW_PLANE_TINT = new THREE.Color('#5a7599');
const RETROGRADE_TINT = new THREE.Color('#9e95cc');

export function orbitTier(body) {
  if (!body.parent) {
    return MAJOR_PLANETS.has(body.id) ? 'planet' : 'minor';
  }
  if (RING_ZONE_MOONS.has(body.id) || IRREGULAR_MOONS.has(body.id)) {
    return 'minor-moon';
  }
  return 'major-moon';
}

export function isRingZoneMoon(body) {
  return RING_ZONE_MOONS.has(body.id);
}

export function isDashedOrbit(body) {
  const tier = orbitTier(body);
  return tier === 'minor' || body.id === 'phoebe' || body.id === 'nereid' || body.id === 'himalia';
}

export function isRetrogradeOrbit(body) {
  return Boolean(body.category?.includes('逆行')) || body.id === 'triton' || body.id === 'phoebe';
}

export function orbitSegmentCount(body) {
  if (HIGH_ECCENTRICITY_IDS.has(body.id) || (body.orbit || 0) >= 243) return 512;
  if (MID_SEGMENT_IDS.has(body.id) || (body.orbit || 0) >= 74) return 384;
  return 256;
}

export function formatOrbitDistanceKm(km) {
  if (!Number.isFinite(km) || km <= 0) return '';
  if (km >= 1e8) return `${(km / 1e8).toFixed(2)} 亿 km`;
  if (km >= 1e7) return `${Math.round(km / 1e4).toLocaleString('en-US')} 万 km`;
  if (km >= 1e4) return `${(km / 1e4).toFixed(1)} 万 km`;
  return `${Math.round(km).toLocaleString('en-US')} km`;
}

export function formatOrbitMarkerInfo(body, kind, parentBody = null) {
  const track = body?.orbitTrack;
  if (!body || !track) return null;
  const isMoon = Boolean(body.parent);
  const centerName = isMoon ? (parentBody?.name || '主星') : '太阳';
  const retroTag = track.retrograde ? ' · 逆行' : '';
  const incText = `${track.trueInclinationDeg.toFixed(1)}°`;

  if (kind === 'periapsis') {
    const label = !isMoon ? '近日点' : body.id === 'moon' ? '近地点' : '近拱点';
    const dist = formatOrbitDistanceKm(track.periapsisKm);
    return {
      kind,
      symbol: 'periapsis',
      title: `${body.name} · ${label}`,
      detail: `距${centerName}最近 · 约 ${dist}（瞬时椭圆）`,
    };
  }
  if (kind === 'apoapsis') {
    const label = !isMoon ? '远日点' : body.id === 'moon' ? '远地点' : '远拱点';
    const dist = formatOrbitDistanceKm(track.apoapsisKm);
    return {
      kind,
      symbol: 'apoapsis',
      title: `${body.name} · ${label}`,
      detail: `距${centerName}最远 · 约 ${dist}（瞬时椭圆）`,
    };
  }
  if (kind === 'ascNode') {
    const plane = isMoon ? `${centerName}赤道面` : '黄道面';
    return {
      kind,
      symbol: 'ascNode',
      title: `${body.name} · 升交点`,
      detail: `穿向${plane}北侧 · 倾角 ${incText}${retroTag}`,
    };
  }
  if (kind === 'descNode') {
    const plane = isMoon ? `${centerName}赤道面` : '黄道面';
    return {
      kind,
      symbol: 'descNode',
      title: `${body.name} · 降交点`,
      detail: `穿向${plane}南侧 · 倾角 ${incText}${retroTag}`,
    };
  }
  return null;
}

function tierConfig(body) {
  const tier = orbitTier(body);
  const dashed = isDashedOrbit(body);
  const ringZone = isRingZoneMoon(body);
  const retrograde = isRetrogradeOrbit(body);
  const innerPlanet = INNER_PLANETS.has(body.id);
  const bodyTint = new THREE.Color(body.color || '#aeb7c4');

  if (tier === 'planet') {
    const color = BASE_SLATE.clone().lerp(bodyTint, 0.24);
    const wakeColor = FLIGHT_WHITE.clone().lerp(bodyTint, 0.28);
    return {
      tier, dashed, ringZone, retrograde, color, wakeColor,
      baseWidth: innerPlanet ? 1.40 : 1.32,
      hoverWidth: 2.15,
      baseOpacity: innerPlanet ? 0.74 : 0.68,
      baseFloor: 0.34,
      dashUnit: 0,
    };
  }
  if (tier === 'minor') {
    const color = MINOR_SLATE.clone().lerp(bodyTint, 0.20);
    const wakeColor = FLIGHT_WHITE.clone().lerp(bodyTint, 0.24);
    return {
      tier, dashed, ringZone, retrograde, color, wakeColor,
      baseWidth: 1.08, hoverWidth: 1.95,
      baseOpacity: 0.50, baseFloor: 0.28,
      dashUnit: 6.8,
    };
  }
  if (tier === 'major-moon') {
    const base = retrograde ? BASE_SLATE.clone().lerp(RETROGRADE_TINT, 0.42) : BASE_SLATE.clone();
    const color = base.lerp(bodyTint, 0.22);
    const wakeColor = FLIGHT_WHITE.clone().lerp(retrograde ? RETROGRADE_TINT : bodyTint, 0.30);
    return {
      tier, dashed, ringZone, retrograde, color, wakeColor,
      baseWidth: 1.28, hoverWidth: 2.08,
      baseOpacity: 0.72, baseFloor: 0.36,
      dashUnit: 0,
    };
  }
  // minor-moon (ring shepherds & distant irregular moons)
  const base = retrograde ? MINOR_SLATE.clone().lerp(RETROGRADE_TINT, 0.45) : MINOR_SLATE.clone();
  const color = base.lerp(bodyTint, 0.16);
  const wakeColor = FLIGHT_WHITE.clone().lerp(retrograde ? RETROGRADE_TINT : bodyTint, 0.24);
  return {
    tier, dashed, ringZone, retrograde, color, wakeColor,
    baseWidth: 1.00, hoverWidth: 1.88,
    baseOpacity: ringZone ? 0.34 : 0.48, baseFloor: ringZone ? 0.22 : 0.30,
    dashUnit: dashed ? Math.max(2.2, (body.orbit || 10) * 0.14) : 0,
  };
}

const ORBIT_VERTEX_SHADER = /* glsl */ `
attribute vec3 aPrev;
attribute vec3 aNext;
attribute float aSide;
attribute float aPhase;
attribute float aArc;

uniform vec2 uResolution;
uniform float uPixelRatio;
uniform float uLineWidth;

varying float vEdgeDist;
varying float vHalfWidth;
varying float vPhase;
varying float vArc;
varying vec3 vLocalPos;
varying vec3 vWorldPos;

void main() {
  vec4 viewCurr = modelViewMatrix * vec4(position, 1.0);
  vec4 viewPrev = modelViewMatrix * vec4(aPrev, 1.0);
  vec4 viewNext = modelViewMatrix * vec4(aNext, 1.0);

  vec3 tangentView = viewNext.xyz - viewPrev.xyz;
  float tLen = length(tangentView);
  tangentView = tLen > 1e-6 ? tangentView / tLen : vec3(1.0, 0.0, 0.0);

  // Exact analytic clip-space derivative evaluated at a near-plane-safe depth so
  // vertices passing behind the camera never invert the screen-space normal.
  vec4 safeView = vec4(viewCurr.xy, min(viewCurr.z, -0.025), 1.0);
  vec4 safeClip = projectionMatrix * safeView;
  vec4 dClip = projectionMatrix * vec4(tangentView, 0.0);

  vec2 dNdc = safeClip.w * dClip.xy - dClip.w * safeClip.xy;
  vec2 dPx = dNdc * uResolution;
  float dPxLen = length(dPx);
  vec2 dirPx = dPxLen > 1e-5 ? dPx / dPxLen : vec2(1.0, 0.0);
  vec2 normalPx = vec2(-dirPx.y, dirPx.x);

  float widthPx = max(0.75, uLineWidth * uPixelRatio);
  float halfWidth = widthPx * 0.5;
  float aaMargin = 1.05;
  float expandPx = halfWidth + aaMargin;

  vec4 clipCurr = projectionMatrix * viewCurr;
  float safeW = max(clipCurr.w, 0.025);
  clipCurr.xy += normalPx * (aSide * expandPx) * (2.0 / max(uResolution, vec2(1.0))) * safeW;

  gl_Position = clipCurr;
  vEdgeDist = aSide * expandPx;
  vHalfWidth = halfWidth;
  vPhase = aPhase;
  vArc = aArc;
  vLocalPos = position;
  vWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;
}
`;

const ORBIT_FRAGMENT_SHADER = /* glsl */ `
precision highp float;

const float TWO_PI = 6.283185307179586;
const float OPEN_ARC_SPAN = ${IDLE_ARC_SPAN.toFixed(4)};

uniform vec3 uColor;
uniform vec3 uWakeColor;
uniform vec3 uBelowTint;
uniform float uOpacity;
uniform float uBaseFloor;
uniform float uBodyPhase;
uniform float uHighlight;
uniform float uDim;
uniform vec3 uBodyWorldPos;
uniform float uClearanceRadius;
uniform vec3 uPlaneNormal;
uniform float uOrbitScale;
uniform float uInclined;
uniform float uTotalArc;
uniform float uDashCount;

varying float vEdgeDist;
varying float vHalfWidth;
varying float vPhase;
varying float vArc;
varying vec3 vLocalPos;
varying vec3 vWorldPos;

void main() {
  // Smooth analytical screen-space anti-aliasing across the ribbon cross-section.
  float dist = abs(vEdgeDist);
  float edgeAlpha = 1.0 - smoothstep(max(0.0, vHalfWidth - 0.5), vHalfWidth + 0.8, dist);
  if (edgeAlpha <= 0.002) discard;

  // Phase lag behind the body's current eccentric anomaly along its physical velocity.
  // Because p and q form a right-handed basis with angular momentum h = r x v, dE/dt > 0
  // for BOTH prograde and retrograde orbits, so lag = 0 is immediately behind the body.
  float lag = mod(uBodyPhase - vPhase, TWO_PI);
  float t = lag / TWO_PI;

  // Idle state: graceful ~3/4 open trailing wake fading smoothly to zero ahead of the body.
  float openU = clamp(t / OPEN_ARC_SPAN, 0.0, 1.0);
  float openTrail = pow(1.0 - openU, 1.42) * step(t, OPEN_ARC_SPAN);

  // Hovered / selected state: smoothly completes the full 360-degree ellipse so apsides
  // and nodes always rest on a continuous visible path while keeping the wake brightest.
  float wake = exp(-t * 2.8);
  float leadSoften = 1.0 - 0.18 * smoothstep(0.84, 0.996, t);
  float fullLoop = mix(max(uBaseFloor, 0.44), 1.0, wake) * leadSoften;
  float completeBlend = smoothstep(0.0, 0.85, uHighlight);
  float phaseIntensity = mix(openTrail, fullLoop, completeBlend);
  if (phaseIntensity <= 0.002) discard;

  // Near-body clearance fade so the orbit arc never stabs through the planet or ring disk.
  float bodyDist = length(vWorldPos - uBodyWorldPos);
  float bodyFade = uClearanceRadius > 0.0
    ? smoothstep(uClearanceRadius * 0.88, uClearanceRadius * 1.95, bodyDist)
    : 1.0;

  // Reference-plane depth cue for inclined orbits (above vs below ecliptic / parent equator).
  float signedHeight = dot(vLocalPos, uPlaneNormal) / max(uOrbitScale, 1e-4);
  float belowAmount = uInclined * smoothstep(0.02, -0.09, signedHeight);
  float planeFactor = mix(1.0, 0.64, belowAmount);

  // Optional crisp seam-free dashes for minor bodies / irregular orbits (soften on highlight).
  float dashAlpha = 1.0;
  if (uDashCount >= 1.0) {
    float cycle = fract((vArc / max(uTotalArc, 1e-4)) * uDashCount);
    float duty = mix(0.64, 0.86, uHighlight);
    float dashSoft = smoothstep(0.0, 0.06, cycle) * (1.0 - smoothstep(duty - 0.06, duty, cycle));
    dashAlpha = mix(dashSoft, 1.0, uHighlight * 0.45);
  } else if (belowAmount > 0.05 && uHighlight > 0.25) {
    // Subtle telemetry cadence on the below-plane segment of highlighted inclined orbits.
    float cadence = max(18.0, floor(uTotalArc / max(uOrbitScale * 0.09, 1.0) + 0.5));
    float cycle = fract((vArc / max(uTotalArc, 1e-4)) * cadence);
    float subDash = mix(0.68, 1.0, smoothstep(0.0, 0.08, cycle) * (1.0 - smoothstep(0.70, 0.78, cycle)));
    dashAlpha = mix(1.0, subDash, belowAmount * uHighlight);
  }

  vec3 baseCol = mix(uColor, uBelowTint, belowAmount * 0.45);
  float wakeMix = clamp(wake * 0.82 + uHighlight * 0.48, 0.0, 1.0);
  vec3 color = mix(baseCol, uWakeColor, wakeMix);
  color = mix(color, vec3(0.961, 0.969, 0.980), uHighlight * (0.28 + 0.35 * wake));

  float alpha = edgeAlpha * uOpacity * phaseIntensity * bodyFade * planeFactor * dashAlpha * uDim;
  alpha = clamp(alpha, 0.0, 0.96);
  if (alpha <= 0.002) discard;

  gl_FragColor = vec4(color, alpha);
}
`;

const MARKER_VERTEX_SHADER = /* glsl */ `
attribute float aKind;
attribute float aAlpha;
attribute float aScale;

uniform float uPixelRatio;

varying float vKind;
varying float vAlpha;
varying float vHot;

void main() {
  vKind = aKind;
  vAlpha = aAlpha;
  vHot = smoothstep(1.05, 1.45, aScale);
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  gl_PointSize = aAlpha > 0.01 ? (10.0 * uPixelRatio * aScale) : 0.0;
}
`;

const MARKER_FRAGMENT_SHADER = /* glsl */ `
precision highp float;

uniform float uOpacity;

varying float vKind;
varying float vAlpha;
varying float vHot;

void main() {
  if (vAlpha <= 0.01 || uOpacity <= 0.004) discard;
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r = length(p);
  float d = abs(p.x) + abs(p.y);

  vec3 color;
  float alpha = 0.0;
  if (vKind < 0.5) {
    // 0: Periapsis — crisp NASA Signal Vermilion core + outer ring
    float core = 1.0 - smoothstep(0.28, 0.44, r);
    float ring = (1.0 - smoothstep(0.72, 0.90, r)) * smoothstep(0.50, 0.66, r);
    color = mix(vec3(0.988, 0.239, 0.129), vec3(0.961, 0.969, 0.980), ring * (0.45 + 0.35 * vHot));
    alpha = max(core, ring * (0.76 + 0.22 * vHot));
  } else if (vKind < 1.5) {
    // 1: Apoapsis — crisp Telemetry Silver hollow ring
    float ring = (1.0 - smoothstep(0.66, 0.88, r)) * smoothstep(0.38, 0.54, r);
    float centerDot = (1.0 - smoothstep(0.18, 0.30, r)) * vHot * 0.7;
    color = mix(vec3(0.682, 0.718, 0.769), vec3(0.961, 0.969, 0.980), vHot * 0.75);
    alpha = max(ring * 0.88, centerDot);
  } else if (vKind < 2.5) {
    // 2: Ascending Node — Flight White hollow diamond
    float outer = 1.0 - smoothstep(0.70, 0.92, d);
    float inner = smoothstep(0.34, 0.52, d);
    float centerDot = (1.0 - smoothstep(0.18, 0.32, d)) * vHot * 0.7;
    color = vec3(0.961, 0.969, 0.980);
    alpha = max(outer * inner * 0.92, centerDot);
  } else {
    // 3: Descending Node — cool slate diamond
    float outer = 1.0 - smoothstep(0.68, 0.90, d);
    float inner = smoothstep(0.34, 0.52, d);
    float centerDot = (1.0 - smoothstep(0.18, 0.32, d)) * vHot * 0.7;
    color = mix(vec3(0.557, 0.659, 0.776), vec3(0.961, 0.969, 0.980), vHot * 0.65);
    alpha = max(outer * inner * 0.80, centerDot);
  }

  alpha *= uOpacity * vAlpha;
  if (alpha <= 0.004) discard;
  gl_FragColor = vec4(color, alpha);
}
`;

export function createOrbitSharedUniforms(width, height, pixelRatio = 1) {
  const dpr = Math.max(1, pixelRatio || 1);
  return {
    uResolution: { value: new THREE.Vector2(Math.max(1, width * dpr), Math.max(1, height * dpr)) },
    uPixelRatio: { value: dpr },
  };
}

export function setOrbitResolution(sharedUniforms, width, height, pixelRatio = 1) {
  const dpr = Math.max(1, pixelRatio || 1);
  sharedUniforms.uResolution.value.set(Math.max(1, width * dpr), Math.max(1, height * dpr));
  sharedUniforms.uPixelRatio.value = dpr;
}

export function createOrbitTrack(body, sharedUniforms) {
  const segments = orbitSegmentCount(body);
  const config = tierConfig(body);
  const vertexCount = (segments + 1) * 2;

  const positions = new Float32Array(vertexCount * 3);
  const prevPositions = new Float32Array(vertexCount * 3);
  const nextPositions = new Float32Array(vertexCount * 3);
  const sides = new Float32Array(vertexCount);
  const phases = new Float32Array(vertexCount);
  const arcLengths = new Float32Array(vertexCount);
  const samplePoints = new Float32Array(segments * 3);

  for (let i = 0; i <= segments; i++) {
    const phase = (i / segments) * TWO_PI;
    const base = i * 2;
    sides[base] = -1;
    sides[base + 1] = 1;
    phases[base] = phase;
    phases[base + 1] = phase;
  }

  const indices = new Uint16Array(segments * 6);
  for (let i = 0; i < segments; i++) {
    const v0 = i * 2;
    const v1 = v0 + 1;
    const v2 = v0 + 2;
    const v3 = v0 + 3;
    const idx = i * 6;
    indices[idx] = v0;
    indices[idx + 1] = v2;
    indices[idx + 2] = v1;
    indices[idx + 3] = v1;
    indices[idx + 4] = v2;
    indices[idx + 5] = v3;
  }

  const geometry = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3);
  const prevAttr = new THREE.BufferAttribute(prevPositions, 3);
  const nextAttr = new THREE.BufferAttribute(nextPositions, 3);
  const arcAttr = new THREE.BufferAttribute(arcLengths, 1);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  prevAttr.setUsage(THREE.DynamicDrawUsage);
  nextAttr.setUsage(THREE.DynamicDrawUsage);
  arcAttr.setUsage(THREE.DynamicDrawUsage);

  geometry.setAttribute('position', posAttr);
  geometry.setAttribute('aPrev', prevAttr);
  geometry.setAttribute('aNext', nextAttr);
  geometry.setAttribute('aSide', new THREE.BufferAttribute(sides, 1));
  geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  geometry.setAttribute('aArc', arcAttr);
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1);

  const uniforms = {
    uResolution: sharedUniforms.uResolution,
    uPixelRatio: sharedUniforms.uPixelRatio,
    uLineWidth: { value: config.baseWidth },
    uColor: { value: config.color },
    uWakeColor: { value: config.wakeColor },
    uBelowTint: { value: BELOW_PLANE_TINT.clone() },
    uOpacity: { value: config.baseOpacity },
    uBaseFloor: { value: config.baseFloor },
    uBodyPhase: { value: 0 },
    uHighlight: { value: 0 },
    uDim: { value: 1 },
    uBodyWorldPos: { value: new THREE.Vector3() },
    uClearanceRadius: { value: 0 },
    uPlaneNormal: { value: new THREE.Vector3(0, 1, 0) },
    uOrbitScale: { value: Math.max(1, body.orbit || 1) },
    uInclined: { value: 0 },
    uTotalArc: { value: 1 },
    uDashCount: { value: 0 },
  };

  const material = new THREE.ShaderMaterial({
    vertexShader: ORBIT_VERTEX_SHADER,
    fragmentShader: ORBIT_FRAGMENT_SHADER,
    uniforms,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = 2;
  mesh.userData.bodyId = body.id;

  const pScene = new THREE.Vector3();
  const qScene = new THREE.Vector3();
  const orbitNormal = new THREE.Vector3();
  const periapsisLocal = new THREE.Vector3();
  const apoapsisLocal = new THREE.Vector3();
  const ascNodeLocal = new THREE.Vector3();
  const descNodeLocal = new THREE.Vector3();

  const track = {
    bodyId: body.id,
    mesh,
    geometry,
    material,
    uniforms,
    segments,
    ...config,
    samplePoints,
    totalArcLength: 0,
    eccentricity: 0,
    semiMajorAxisKm: 0,
    periapsisKm: 0,
    apoapsisKm: 0,
    inclinationRad: 0,
    trueInclinationDeg: 0,
    hasApsides: false,
    hasNodes: false,
    periapsisLocal,
    apoapsisLocal,
    ascNodeLocal,
    descNodeLocal,
    highlightCurrent: 0,
    dimCurrent: 1,
    hasGeometry: false,

    updateEllipse(elements, rotation, planeNormal) {
      const aDisplay = displayRadiusKm(body, elements.aKm);
      const e = elements.e;
      const bDisplay = aDisplay * Math.sqrt(Math.max(0, 1 - e * e));

      pScene.fromArray(elements.p).applyMatrix3(rotation);
      qScene.fromArray(elements.q).applyMatrix3(rotation);

      const px = pScene.x, py = pScene.y, pz = pScene.z;
      const qx = qScene.x, qy = qScene.y, qz = qScene.z;

      // Sample N points in eccentric anomaly directly into preallocated samplePoints (zero GC).
      for (let i = 0; i < segments; i++) {
        const angle = (i / segments) * TWO_PI;
        const cos = Math.cos(angle);
        const radiusFactor = 1 - e * cos;
        const gain = displayRadiusKm(body, elements.aKm * radiusFactor) / (aDisplay * radiusFactor);
        const c = aDisplay * (cos - e) * gain;
        const s = bDisplay * Math.sin(angle) * gain;
        const offset = i * 3;
        samplePoints[offset] = px * c + qx * s;
        samplePoints[offset + 1] = py * c + qy * s;
        samplePoints[offset + 2] = pz * c + qz * s;
      }

      let cumulativeArc = 0;
      for (let i = 0; i <= segments; i++) {
        const currIdx = (i % segments) * 3;
        const prevIdx = ((i + segments - 1) % segments) * 3;
        const nextIdx = ((i + 1) % segments) * 3;

        const cx = samplePoints[currIdx];
        const cy = samplePoints[currIdx + 1];
        const cz = samplePoints[currIdx + 2];

        const pvx = samplePoints[prevIdx];
        const pvy = samplePoints[prevIdx + 1];
        const pvz = samplePoints[prevIdx + 2];

        const nvx = samplePoints[nextIdx];
        const nvy = samplePoints[nextIdx + 1];
        const nvz = samplePoints[nextIdx + 2];

        if (i > 0) {
          cumulativeArc += Math.hypot(cx - pvx, cy - pvy, cz - pvz);
        }

        const vBase = i * 6;
        positions[vBase] = cx;
        positions[vBase + 1] = cy;
        positions[vBase + 2] = cz;
        positions[vBase + 3] = cx;
        positions[vBase + 4] = cy;
        positions[vBase + 5] = cz;

        prevPositions[vBase] = pvx;
        prevPositions[vBase + 1] = pvy;
        prevPositions[vBase + 2] = pvz;
        prevPositions[vBase + 3] = pvx;
        prevPositions[vBase + 4] = pvy;
        prevPositions[vBase + 5] = pvz;

        nextPositions[vBase] = nvx;
        nextPositions[vBase + 1] = nvy;
        nextPositions[vBase + 2] = nvz;
        nextPositions[vBase + 3] = nvx;
        nextPositions[vBase + 4] = nvy;
        nextPositions[vBase + 5] = nvz;

        const aBase = i * 2;
        arcLengths[aBase] = cumulativeArc;
        arcLengths[aBase + 1] = cumulativeArc;
      }

      posAttr.needsUpdate = true;
      prevAttr.needsUpdate = true;
      nextAttr.needsUpdate = true;
      arcAttr.needsUpdate = true;

      track.totalArcLength = cumulativeArc;
      track.eccentricity = e;
      track.semiMajorAxisKm = elements.aKm;
      track.periapsisKm = elements.aKm * (1 - e);
      track.apoapsisKm = elements.aKm * (1 + e);

      uniforms.uTotalArc.value = Math.max(1e-4, cumulativeArc);
      uniforms.uOrbitScale.value = Math.max(1e-4, aDisplay);
      uniforms.uDashCount.value = config.dashUnit > 0
        ? Math.max(14, Math.round(cumulativeArc / config.dashUnit))
        : 0;

      // The radial map is monotone; its apoapsis bounds the whole projected
      // path even though that path no longer has an ellipse's geometric centre.
      geometry.boundingSphere.center.set(0, 0, 0);
      geometry.boundingSphere.radius = displayRadiusKm(body, track.apoapsisKm) + 1;

      // Reference-plane inclination (true 0..180 deg + acute tilt) & exact node intersections.
      uniforms.uPlaneNormal.value.copy(planeNormal);
      orbitNormal.crossVectors(pScene, qScene).normalize();
      const dotN = THREE.MathUtils.clamp(orbitNormal.dot(planeNormal), -1, 1);
      const trueIncRad = Math.acos(dotN);
      const tiltRad = Math.min(trueIncRad, Math.PI - trueIncRad);
      track.trueInclinationDeg = THREE.MathUtils.radToDeg(trueIncRad);
      track.inclinationRad = tiltRad;
      uniforms.uInclined.value = THREE.MathUtils.smoothstep(tiltRad, 0.075, 0.20); // ~4.3° to ~11.5°

      // Exact osculating periapsis (E = 0) and apoapsis (E = pi).
      // All 8 major planets + bodies with e >= 0.005 display apsides; ultra-circular moons stay clean.
      periapsisLocal.copy(pScene).multiplyScalar(displayRadiusKm(body, track.periapsisKm));
      apoapsisLocal.copy(pScene).multiplyScalar(-displayRadiusKm(body, track.apoapsisKm));
      track.hasApsides = MAJOR_PLANETS.has(body.id) || e >= 0.005;

      // Exact intersections of ellipse with the reference plane: A*cos(E) + B*sin(E) = C.
      const A = aDisplay * pScene.dot(planeNormal);
      const B = bDisplay * qScene.dot(planeNormal);
      const C = e * A;
      const R = Math.hypot(A, B);
      if (tiltRad >= 0.08 && R > 1e-5 && Math.abs(C) <= R) {
        const phi = Math.atan2(B, A);
        const delta = Math.acos(THREE.MathUtils.clamp(C / R, -1, 1));
        const roots = [phi + delta, phi - delta];
        track.hasNodes = false;
        for (const E of roots) {
          const deriv = -A * Math.sin(E) + B * Math.cos(E);
          const c = aDisplay * (Math.cos(E) - e);
          const s = bDisplay * Math.sin(E);
          const target = deriv >= 0 ? ascNodeLocal : descNodeLocal;
          target.set(px * c + qx * s, py * c + qy * s, pz * c + qz * s);
          target.setLength(displayRadiusKm(body, elements.aKm * (1 - e * Math.cos(E))));
          track.hasNodes = true;
        }
      } else {
        track.hasNodes = false;
      }

      track.hasGeometry = true;
    },

    updateBodyState(bodyPhase, bodyWorldPos, clearanceRadius) {
      uniforms.uBodyPhase.value = bodyPhase;
      uniforms.uBodyWorldPos.value.copy(bodyWorldPos);
      uniforms.uClearanceRadius.value = clearanceRadius;
    },

    setVisualState({ opacity, highlight, dim }) {
      uniforms.uOpacity.value = opacity;
      uniforms.uHighlight.value = highlight;
      uniforms.uDim.value = dim;
      uniforms.uLineWidth.value = THREE.MathUtils.lerp(config.baseWidth, config.hoverWidth, highlight);
    },
  };

  mesh.userData.orbitTrack = track;
  return track;
}

const _markerWorld = new THREE.Vector3();
const _markerView = new THREE.Vector3();

export function createOrbitMarkers(sharedUniforms) {
  const positions = new Float32Array(4 * 3);
  const kinds = new Float32Array([0, 1, 2, 3]);
  const alphas = new Float32Array(4);
  const scales = new Float32Array([1, 1, 1, 1]);

  const geometry = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3);
  const alphaAttr = new THREE.BufferAttribute(alphas, 1);
  const scaleAttr = new THREE.BufferAttribute(scales, 1);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  alphaAttr.setUsage(THREE.DynamicDrawUsage);
  scaleAttr.setUsage(THREE.DynamicDrawUsage);

  geometry.setAttribute('position', posAttr);
  geometry.setAttribute('aKind', new THREE.BufferAttribute(kinds, 1));
  geometry.setAttribute('aAlpha', alphaAttr);
  geometry.setAttribute('aScale', scaleAttr);
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1);

  const material = new THREE.ShaderMaterial({
    vertexShader: MARKER_VERTEX_SHADER,
    fragmentShader: MARKER_FRAGMENT_SHADER,
    uniforms: {
      uPixelRatio: sharedUniforms.uPixelRatio,
      uOpacity: { value: 0 },
    },
    transparent: true,
    depthTest: true,
    depthWrite: false,
  });

  const points = new THREE.Points(geometry, material);
  points.visible = false;
  points.frustumCulled = false;
  points.renderOrder = 3;

  let activeBody = null;
  let activeOpacity = 0;

  return {
    object: points,
    get activeBody() {
      return activeBody;
    },
    update(body, opacity, hoveredKind = null) {
      const track = body?.orbitTrack;
      if (
        !track ||
        !body.orbitLine?.visible ||
        !track.hasGeometry ||
        opacity <= 0.02 ||
        (!track.hasApsides && !track.hasNodes)
      ) {
        activeBody = null;
        activeOpacity = 0;
        points.visible = false;
        material.uniforms.uOpacity.value = 0;
        return;
      }

      activeBody = body;
      activeOpacity = opacity;
      points.position.copy(body.orbitLine.position);

      const bodyPos = track.uniforms.uBodyWorldPos.value;
      const clearance = track.uniforms.uClearanceRadius.value;
      const setPoint = (index, vec, on) => {
        const o = index * 3;
        positions[o] = vec.x;
        positions[o + 1] = vec.y;
        positions[o + 2] = vec.z;
        if (!on) {
          alphas[index] = 0;
          scales[index] = 1;
          return;
        }
        // Smoothly fade a marker if the planet/ring is currently passing directly over it.
        _markerWorld.copy(vec).add(points.position);
        const bodyDist = _markerWorld.distanceTo(bodyPos);
        const bodyAvoid = clearance > 0
          ? THREE.MathUtils.smoothstep(bodyDist, clearance * 0.95, clearance * 1.75)
          : 1;
        alphas[index] = bodyAvoid;
        scales[index] = hoveredKind === MARKER_KINDS[index] ? 1.52 : 1.0;
      };

      setPoint(0, track.periapsisLocal, track.hasApsides);
      setPoint(1, track.apoapsisLocal, track.hasApsides);
      setPoint(2, track.ascNodeLocal, track.hasNodes);
      setPoint(3, track.descNodeLocal, track.hasNodes);

      posAttr.needsUpdate = true;
      alphaAttr.needsUpdate = true;
      scaleAttr.needsUpdate = true;
      material.uniforms.uOpacity.value = opacity;
      points.visible = true;
    },
    pick(clientX, clientY, width, height, camera, { maxDistancePx = 13.5 } = {}) {
      if (!points.visible || !activeBody || activeOpacity <= 0.05 || !width || !height) return null;
      const halfW = width * 0.5;
      const halfH = height * 0.5;
      const maxDistSq = maxDistancePx * maxDistancePx;
      let best = null;

      for (let i = 0; i < 4; i++) {
        if (alphas[i] < 0.25) continue;
        const o = i * 3;
        _markerWorld.set(
          positions[o] + points.position.x,
          positions[o + 1] + points.position.y,
          positions[o + 2] + points.position.z,
        );
        _markerView.copy(_markerWorld).applyMatrix4(camera.matrixWorldInverse);
        if (_markerView.z >= -camera.near) continue;
        _markerWorld.project(camera);
        if (_markerWorld.z < -1 || _markerWorld.z > 1) continue;

        const sx = (_markerWorld.x + 1) * halfW;
        const sy = (1 - _markerWorld.y) * halfH;
        const dx = clientX - sx;
        const dy = clientY - sy;
        const distSq = dx * dx + dy * dy;
        if (distSq <= maxDistSq && (!best || distSq < best.distSq)) {
          best = {
            bodyId: activeBody.id,
            kind: MARKER_KINDS[i],
            kindIndex: i,
            distSq,
            distancePx: Math.sqrt(distSq),
            screenX: sx,
            screenY: sy,
          };
        }
      }
      return best;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}

const _pickA = new THREE.Vector3();
const _pickB = new THREE.Vector3();
const _pickOrigin = new THREE.Vector3();
const _pickPrev = new THREE.Vector3();
const _pickNearest = new THREE.Vector3();

function segmentDistanceSq2D(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) {
    const ox = px - ax, oy = py - ay;
    return { distSq: ox * ox + oy * oy, t: 0 };
  }
  const t = THREE.MathUtils.clamp(((px - ax) * dx + (py - ay) * dy) / lenSq, 0, 1);
  const cx = ax + dx * t;
  const cy = ay + dy * t;
  const ox = px - cx, oy = py - cy;
  return { distSq: ox * ox + oy * oy, t };
}

export function pickOrbit(clientX, clientY, width, height, camera, objects, { maxDistancePx = 8.5 } = {}) {
  if (!width || !height) return null;
  const maxDistSq = maxDistancePx * maxDistancePx;
  let best = null;

  for (const body of objects.values()) {
    const track = body.orbitTrack;
    const line = body.orbitLine;
    if (!track || !line || !line.visible || !track.hasGeometry) continue;
    if (track.uniforms.uOpacity.value * track.uniforms.uDim.value < 0.04) continue;

    _pickOrigin.copy(line.position);
    const pts = track.samplePoints;
    const segs = track.segments;
    const stride = segs >= 512 ? 4 : segs >= 384 ? 3 : 2;
    const halfW = width * 0.5;
    const halfH = height * 0.5;
    const bodyPhase = track.uniforms.uBodyPhase.value;
    const fullPick = track.highlightCurrent >= 0.25;
    const hiddenRadius = track.uniforms.uClearanceRadius.value * 0.88;
    const center = track.uniforms.uBodyWorldPos.value;

    let prevValid = false;
    let prevX = 0, prevY = 0, prevZ = 0;

    for (let step = 0; step <= segs; step += stride) {
      const idx = (step % segs) * 3;
      _pickA.set(pts[idx] + _pickOrigin.x, pts[idx + 1] + _pickOrigin.y, pts[idx + 2] + _pickOrigin.z);
      _pickB.copy(_pickA).applyMatrix4(camera.matrixWorldInverse);
      if (_pickB.z >= -camera.near) {
        prevValid = false;
        continue;
      }
      _pickB.applyMatrix4(camera.projectionMatrix);
      const sx = (_pickB.x + 1) * halfW;
      const sy = (1 - _pickB.y) * halfH;
      const sz = _pickB.z;
      const currValid = sz >= -1 && sz <= 1;

      if (prevValid && currValid) {
        let segmentVisible = fullPick;
        if (!segmentVisible) {
          const midPhase = (((step - stride * 0.5) / segs) * TWO_PI + TWO_PI) % TWO_PI;
          const lagT = (((bodyPhase - midPhase) % TWO_PI) + TWO_PI) % TWO_PI / TWO_PI;
          segmentVisible = lagT <= IDLE_PICK_SPAN;
        }
        if (segmentVisible) {
          const { distSq, t } = segmentDistanceSq2D(clientX, clientY, prevX, prevY, sx, sy);
          // Do not let the hidden part of a locally magnified pass steal
          // clicks from a visible orbit behind it. Match the shader's cutoff.
          if (distSq <= maxDistSq &&
              _pickNearest.lerpVectors(_pickPrev, _pickA, t).distanceToSquared(center) >= hiddenRadius ** 2) {
            const z = prevZ + (sz - prevZ) * t;
            if (!best || distSq < best.distSq - 1.5 || (Math.abs(distSq - best.distSq) <= 1.5 && z < best.clipZ)) {
              best = { id: body.id, distSq, distancePx: Math.sqrt(distSq), clipZ: z };
            }
          }
        }
      }

      prevValid = currValid;
      _pickPrev.copy(_pickA);
      prevX = sx;
      prevY = sy;
      prevZ = sz;
    }
  }

  return best;
}
