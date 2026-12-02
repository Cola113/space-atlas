import * as THREE from 'three';

// Ganymede 3D self-luminous auroral ovals.
//
// Hubble Space Telescope (1998–2015) & Juno observations show paired auroral belts encircling
// Ganymede near ~40–52° latitude, shaped by its ~10°-tilted intrinsic magnetic dipole embedded
// in Jupiter's magnetosphere. As Jupiter rotates on its System III period (9.925 h), the tilted
// Jovian magnetic field sweeps across Ganymede and rocks the ovals anti-symmetrically by a few
// degrees (Saur et al. 2015, JGR). Brightness and visible electric-blue/cyan + upper-altitude
// crimson-violet oxygen hues are visualization enhancements; real emission is strongest in the
// far-ultraviolet (135.6 nm O I) alongside faint visible oxygen lines (557.7 / 630.0 nm).

export const GANYMEDE_SYSTEM_III_SECONDS = 9.925 * 3600;
const DIPOLE_BASE_TILT_RAD = THREE.MathUtils.degToRad(10.0);
const ROCK_AMPLITUDE_RAD = THREE.MathUtils.degToRad(4.2);
const OVAL_LATITUDE_DEG = 41.0;

export function ganymedeAuroraState(date) {
  const ms = date instanceof Date ? date.getTime() : Number(date);
  const valid = Number.isFinite(ms) ? ms : 0;
  const phase = (((valid / 1000) % GANYMEDE_SYSTEM_III_SECONDS) + GANYMEDE_SYSTEM_III_SECONDS)
    % GANYMEDE_SYSTEM_III_SECONDS / GANYMEDE_SYSTEM_III_SECONDS * Math.PI * 2;
  const rockRad = ROCK_AMPLITUDE_RAD * Math.sin(phase);
  // Dipole tilts primarily in the Jovian-radial / orbital plane and rocks across System III phase.
  const tiltX = DIPOLE_BASE_TILT_RAD * Math.cos(0.45) + rockRad;
  const tiltZ = DIPOLE_BASE_TILT_RAD * Math.sin(0.45) + 0.45 * ROCK_AMPLITUDE_RAD * Math.cos(phase);
  const strength = 0.72 + 0.28 * (0.5 + 0.5 * Math.sin(phase - 0.6));
  return { phase, rockRad, rockDeg: THREE.MathUtils.radToDeg(rockRad), tiltX, tiltZ, strength };
}

export function ganymedeDipoleBasis(state) {
  const axis = new THREE.Vector3(Math.sin(state.tiltX), Math.cos(state.tiltX) * Math.cos(state.tiltZ), Math.sin(state.tiltZ)).normalize();
  const ref = Math.abs(axis.x) < 0.85 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
  const tangentA = new THREE.Vector3().crossVectors(axis, ref).normalize();
  const tangentB = new THREE.Vector3().crossVectors(axis, tangentA).normalize();
  return { axis, tangentA, tangentB };
}

// Compute a 3D anchor on the northern auroral oval's brightest arc (biased gently toward the
// terminator/night limb when sunLocal is provided) and an oblique elevated camera view direction.
export function ganymedeAuroraAnchor(date, sunLocal = null) {
  const state = ganymedeAuroraState(date);
  const { axis, tangentA, tangentB } = ganymedeDipoleBasis(state);
  const latRad = THREE.MathUtils.degToRad(OVAL_LATITUDE_DEG);
  const cosLat = Math.cos(latRad);
  const sinLat = Math.sin(latRad);

  // Choose an azimuth along the northern oval near the dramatic twilight/night arc if Sun is known.
  let azimuth = 0.85;
  if (sunLocal && sunLocal.lengthSq() > 0.1) {
    // Aim ~105 deg from the subsolar meridian so both sunlit icy terrain and glowing nightside oval show together.
    const sx = sunLocal.dot(tangentA);
    const sz = sunLocal.dot(tangentB);
    azimuth = Math.atan2(sz, sx) + 1.85;
  }

  const radial = tangentA.clone().multiplyScalar(Math.cos(azimuth))
    .addScaledVector(tangentB, Math.sin(azimuth));
  const surfaceDir = axis.clone().multiplyScalar(sinLat).addScaledVector(radial, cosLat).normalize();
  const point = surfaceDir.clone().multiplyScalar(1.052);

  // Oblique elevated view (~36° latitude slant) so tall feathery curtains rise clearly off the limb.
  const viewDirection = surfaceDir.clone().multiplyScalar(0.72)
    .addScaledVector(axis, 0.26)
    .addScaledVector(radial, 0.34)
    .normalize();

  return { point, viewDirection, extent: 1.12 };
}

// Build staggered, feathered 3D vertical auroral curtains for both northern and southern ovals.
// Broad latitude spread + per-layer seed prevent any mechanical concentric-rail look and match
// Hubble STIS (opo1509b) / NASA visual (opo1509a) / Juno UVS beaded wispy structure.
// Attributes:
//   aOvalData: vec4(azimuthRad, height01, hemisphereSign (+1/-1), latOffsetDeg)
//   aLayerMeta: vec2(layerWeight, layerSeed)
function createCurtainGeometry() {
  const segments = 180;
  const heightSteps = 12;
  const layers = [
    { latOffset: -5.2, baseR: 1.008, topR: 1.105, weight: 0.44, seed: 1.13 },
    { latOffset: -2.2, baseR: 1.006, topR: 1.132, weight: 0.78, seed: 2.71 },
    { latOffset:  0.0, baseR: 1.005, topR: 1.148, weight: 1.00, seed: 4.37 },
    { latOffset:  2.4, baseR: 1.007, topR: 1.126, weight: 0.74, seed: 6.19 },
    { latOffset:  5.4, baseR: 1.010, topR: 1.098, weight: 0.40, seed: 8.43 },
  ];

  const positions = [];
  const ovalData = [];
  const layerMeta = [];
  const indices = [];
  let baseVertex = 0;

  for (const hemi of [1, -1]) {
    for (const layer of layers) {
      const cols = segments + 1;
      const rows = heightSteps + 1;
      for (let j = 0; j < rows; j++) {
        const h = j / heightSteps;
        const hCurve = Math.pow(h, 1.18);
        const radius = THREE.MathUtils.lerp(layer.baseR, layer.topR, hCurve);
        for (let i = 0; i < cols; i++) {
          const az = (i / segments) * Math.PI * 2;
          positions.push(Math.cos(az) * radius, hemi * 0.65 * radius, Math.sin(az) * radius);
          ovalData.push(az, hCurve, hemi, layer.latOffset);
          layerMeta.push(layer.weight, layer.seed);
        }
      }
      for (let j = 0; j < heightSteps; j++) {
        for (let i = 0; i < segments; i++) {
          const a = baseVertex + j * cols + i;
          const b = a + 1;
          const c = a + cols;
          const d = c + 1;
          indices.push(a, c, b, b, c, d);
        }
      }
      baseVertex += cols * rows;
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('aOvalData', new THREE.Float32BufferAttribute(ovalData, 4));
  geometry.setAttribute('aLayerMeta', new THREE.Float32BufferAttribute(layerMeta, 2));
  geometry.setIndex(indices);
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1.24);
  return geometry;
}

const AURORA_NOISE_GLSL = /* glsl */ `
  float gHash(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }
  float gNoise(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(gHash(i), gHash(i + vec3(1, 0, 0)), f.x),
          mix(gHash(i + vec3(0, 1, 0)), gHash(i + vec3(1, 1, 0)), f.x), f.y),
      mix(mix(gHash(i + vec3(0, 0, 1)), gHash(i + vec3(1, 0, 1)), f.x),
          mix(gHash(i + vec3(0, 1, 1)), gHash(i + vec3(1, 1, 1)), f.x), f.y),
      f.z
    );
  }
  float gFbm(vec3 p) {
    return 0.54 * gNoise(p) + 0.30 * gNoise(p * 2.09 + vec3(5.2, -3.1, 7.4))
      + 0.16 * gNoise(p * 4.27 + vec3(-8.3, 6.1, -2.9));
  }
`;

export function createGanymedeAurora({ activityTime, activityEvent }) {
  const uniforms = {
    uActivityTime: activityTime,
    uActivityEvent: activityEvent,
    uDipoleAxis: { value: new THREE.Vector3(0, 1, 0) },
    uDipoleA: { value: new THREE.Vector3(1, 0, 0) },
    uDipoleB: { value: new THREE.Vector3(0, 0, 1) },
    uSunLocal: { value: new THREE.Vector3(1, 0, 0) },
    uAuroraPhase: { value: 0 },
    uAuroraStrength: { value: 0.85 },
    uAuroraEnabled: { value: 1 },
  };

  // 1. 3D Feathered, Flame-Like Beaded Auroral Curtains (inspired by Hubble STIS, Juno UVS & ESA opo1509a)
  const curtainMaterial = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      attribute vec4 aOvalData;
      attribute vec2 aLayerMeta;
      uniform vec3 uDipoleAxis;
      uniform vec3 uDipoleA;
      uniform vec3 uDipoleB;
      uniform float uActivityTime;
      uniform float uAuroraPhase;
      varying float vAzimuth;
      varying float vHeight;
      varying float vHemi;
      varying float vLayerWeight;
      varying float vLayerSeed;
      varying vec3 vLocalDir;
      varying vec3 vViewNormal;
      varying vec3 vViewDir;

      void main() {
        float az = aOvalData.x;
        float h = aOvalData.y;
        float hemi = aOvalData.z;
        float latOffset = aOvalData.w;
        float seed = aLayerMeta.y;

        // Organic billowing folds that sway outward as the feathery curtains rise.
        float fold = 3.2 * cos(az - 0.55 + seed * 0.25)
          + 2.4 * sin(2.0 * az + uAuroraPhase * 0.5 + hemi * 0.9 + seed)
          + 2.1 * sin(4.0 * az - uActivityTime * 0.22 * hemi + seed * 1.7 + h * 1.8)
          + 1.25 * cos(7.0 * az + uActivityTime * 0.34 + h * 2.4 - seed);
        float latDeg = ${OVAL_LATITUDE_DEG.toFixed(1)} + latOffset + fold * (0.55 + 0.65 * h);
        float latRad = radians(latDeg) * hemi;

        // Tall ethereal plumes flaring smoothly along curved dipole field lines.
        float baseR = 1.005 + abs(latOffset) * 0.0009;
        float topR = 1.148 - abs(latOffset) * 0.0082;
        // Vary plume peak height organically around the oval so flames rise unevenly off the limb.
        float plumeReach = 0.78 + 0.34 * sin(3.0 * az + seed) * cos(5.0 * az - uActivityTime * 0.16);
        float radius = mix(baseR, baseR + (topR - baseR) * plumeReach, h);

        vec3 radial = uDipoleA * cos(az) + uDipoleB * sin(az);
        vec3 surfaceDir = normalize(uDipoleAxis * sin(latRad) + radial * cos(latRad));
        // Dipole field lines curve gently poleward and slightly spiral with altitude.
        vec3 tangentAz = -uDipoleA * sin(az) + uDipoleB * cos(az);
        vec3 fieldUp = normalize(surfaceDir + uDipoleAxis * (0.18 * hemi)
          + tangentAz * (0.06 * sin(6.0 * az + uActivityTime * 0.35 + seed)));
        vec3 localPos = surfaceDir * baseR + fieldUp * (radius - baseR);

        vec3 curtainNormal = normalize(radial * sin(latRad) - uDipoleAxis * cos(latRad));

        vAzimuth = az;
        vHeight = h;
        vHemi = hemi;
        vLayerWeight = aLayerMeta.x;
        vLayerSeed = seed;
        vLocalDir = normalize(localPos);

        vec4 mvPos = modelViewMatrix * vec4(localPos, 1.0);
        vViewNormal = normalize(normalMatrix * curtainNormal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uActivityTime;
      uniform float uActivityEvent;
      uniform vec3 uSunLocal;
      uniform float uAuroraPhase;
      uniform float uAuroraStrength;
      uniform float uAuroraEnabled;
      varying float vAzimuth;
      varying float vHeight;
      varying float vHemi;
      varying float vLayerWeight;
      varying float vLayerSeed;
      varying vec3 vLocalDir;
      varying vec3 vViewNormal;
      varying vec3 vViewDir;
      ${AURORA_NOISE_GLSL}

      void main() {
        if (uAuroraEnabled < 0.5) discard;
        float h = clamp(vHeight, 0.0, 1.0);
        float t = uActivityTime;

        // Periodic 3D coordinates around the oval, gently swirled with height for flame-like sway.
        float sway = 0.08 * sin(vAzimuth * 5.0 - t * 0.45 + vLayerSeed) * h;
        float azW = vAzimuth + sway;
        vec3 ringCoord = vec3(cos(azW), sin(azW), vHemi * 0.72);

        // 1. Juno UVS / Hubble STIS discrete beaded clusters & broken arc pockets along the oval
        //    (breaks up any mechanical continuous ring outline).
        float beadMacro = gFbm(ringCoord * 3.4 + vec3(t * 0.04, -t * 0.03, vLayerSeed * 0.25));
        float beadCluster = gFbm(ringCoord * 7.8 + vec3(-t * 0.09, t * 0.07, vLayerSeed * 0.6));
        float beads = smoothstep(0.24, 0.78, beadMacro * 0.55 + beadCluster * 0.45);
        // Keep a whisper of diffuse background aurora between bright bead clusters.
        float brokenArc = 0.07 + 0.93 * pow(beads, 1.35);

        // 2. Feathered flame-like vertical wisps rising along magnetic field lines.
        float wispWarp = gFbm(ringCoord * 5.5 + vec3(0.0, t * 0.14, h * 1.9 + vLayerSeed)) - 0.5;
        vec3 wispCoord = vec3(cos(azW + wispWarp * 0.28), sin(azW + wispWarp * 0.28), vHemi * 0.65);
        float rayBroad = gFbm(wispCoord * 11.5 + vec3(t * 0.12, -t * 0.09, h * 0.95 + vLayerSeed));
        float rayFine  = gFbm(wispCoord * 28.0 + vec3(-t * 0.20, t * 0.16, h * 1.45 + vLayerSeed * 1.7));
        float wisps = smoothstep(0.26, 0.86, rayBroad * 0.62 + rayFine * 0.38);
        wisps = pow(wisps, 1.25);

        // Soft feathered bottom bloom + irregular height reach per flame wisp (no hard lower wire).
        float localCeiling = clamp(0.45 + 0.55 * (beadCluster * 0.6 + rayBroad * 0.4), 0.35, 1.0);
        float hNorm = h / localCeiling;
        float lowerSoft = smoothstep(0.0, 0.24, h);
        float upperFeather = exp(-hNorm * 2.15) * (1.0 - smoothstep(0.68, 1.05, hNorm));
        float verticalProfile = lowerSoft * upperFeather;

        // Asymmetric Jovian plasma-sheet brightness sectors.
        float sectorArc = 0.42
          + 0.44 * pow(0.5 + 0.5 * cos(vAzimuth - 0.7 - 0.35 * sin(uAuroraPhase)), 1.5)
          + 0.28 * pow(0.5 + 0.5 * cos(vAzimuth + 2.2 + 0.25 * cos(uAuroraPhase)), 2.0);

        // Limb & grazing enhancement, softened so front-facing curtains feel misty rather than papery.
        float ndotv = abs(dot(normalize(vViewNormal), normalize(vViewDir)));
        float limbBoost = mix(0.72, 1.65, pow(1.0 - ndotv, 1.3));

        // Luminous on dark night hemisphere and limb; gently restrained on bright sunlit terrain.
        float sunCos = dot(normalize(vLocalDir), normalize(uSunLocal));
        float nightBoost = mix(1.48, 0.46, smoothstep(-0.14, 0.44, sunCos));

        // NASA/ESA opo1509a inspired palette: electric sapphire-cyan luminous wisps fading upward
        // into dreamy indigo and ethereal violet-magenta atomic oxygen (630 nm) plumes.
        vec3 brightCyan = vec3(0.28, 0.82, 1.00);
        vec3 coreElectricBlue = vec3(0.20, 0.54, 1.00);
        vec3 upperIndigo = vec3(0.36, 0.30, 0.96);
        vec3 topVioletPlume = vec3(0.68, 0.22, 0.88);
        vec3 hotFilament = vec3(0.76, 0.95, 1.00);

        vec3 col = mix(brightCyan, coreElectricBlue, smoothstep(0.08, 0.36, hNorm));
        col = mix(col, upperIndigo, smoothstep(0.28, 0.62, hNorm));
        col = mix(col, topVioletPlume, smoothstep(0.46, 0.92, hNorm) * 0.92);
        col = mix(col, hotFilament, smoothstep(0.55, 0.94, wisps * beads) * (1.0 - hNorm * 0.65) * 0.62);

        float boost = (0.98 + 0.56 * uActivityEvent) * uAuroraStrength;
        float alpha = verticalProfile * brokenArc * (0.20 + 1.28 * wisps) * sectorArc
          * vLayerWeight * limbBoost * nightBoost * boost * 0.68;
        alpha = clamp(alpha, 0.0, 0.92);
        if (alpha < 0.002) discard;

        gl_FragColor = vec4(col, alpha);
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

  const curtains = new THREE.Mesh(createCurtainGeometry(), curtainMaterial);
  curtains.name = 'ganymede-aurora-curtains';
  curtains.frustumCulled = false;
  curtains.renderOrder = 5;

  // 2. Patchy Exospheric Glow Veil (soft beaded atmospheric scattering over dark crust)
  const haloMaterial = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      varying vec3 vLocalDir;
      varying vec3 vViewNormal;
      varying vec3 vViewDir;
      void main() {
        vLocalDir = normalize(position);
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewNormal = normalize(normalMatrix * normalize(position));
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uDipoleAxis;
      uniform vec3 uDipoleA;
      uniform vec3 uDipoleB;
      uniform vec3 uSunLocal;
      uniform float uActivityTime;
      uniform float uActivityEvent;
      uniform float uAuroraPhase;
      uniform float uAuroraStrength;
      uniform float uAuroraEnabled;
      varying vec3 vLocalDir;
      varying vec3 vViewNormal;
      varying vec3 vViewDir;
      ${AURORA_NOISE_GLSL}

      void main() {
        if (uAuroraEnabled < 0.5) discard;
        vec3 d = normalize(vLocalDir);
        float magLatDeg = degrees(asin(clamp(dot(d, normalize(uDipoleAxis)), -1.0, 1.0)));
        float absLat = abs(magLatDeg);
        float hemi = magLatDeg >= 0.0 ? 1.0 : -1.0;
        float az = atan(dot(d, uDipoleB), dot(d, uDipoleA));

        float ovalCenter = ${OVAL_LATITUDE_DEG.toFixed(1)}
          + 3.2 * cos(az - 0.55)
          + 2.2 * sin(2.0 * az + uAuroraPhase * 0.5 + hemi * 0.9);
        float distDeg = abs(absLat - ovalCenter);
        float band = exp(-pow(distDeg / 9.2, 2.0));
        if (band < 0.008) discard;

        vec3 ringCoord = vec3(cos(az), sin(az), hemi * 0.72);
        float patchA = gFbm(ringCoord * 3.4 + vec3(uActivityTime * 0.04, -uActivityTime * 0.03, 0.9));
        float patchB = gFbm(ringCoord * 8.2 + vec3(-uActivityTime * 0.09, uActivityTime * 0.07, 2.1));
        float beads = 0.14 + 0.86 * smoothstep(0.28, 0.78, patchA * 0.55 + patchB * 0.45);
        float sectorArc = 0.42
          + 0.42 * pow(0.5 + 0.5 * cos(az - 0.7 - 0.35 * sin(uAuroraPhase)), 1.5)
          + 0.24 * pow(0.5 + 0.5 * cos(az + 2.2 + 0.25 * cos(uAuroraPhase)), 2.0);

        float ndotv = abs(dot(normalize(vViewNormal), normalize(vViewDir)));
        float limb = mix(0.45, 1.55, pow(1.0 - ndotv, 1.75));
        float sunCos = dot(d, normalize(uSunLocal));
        float nightBoost = mix(1.32, 0.32, smoothstep(-0.14, 0.40, sunCos));

        vec3 glowCol = mix(vec3(0.20, 0.62, 1.0), vec3(0.58, 0.26, 0.92), smoothstep(2.5, 12.0, distDeg));
        float alpha = band * beads * sectorArc * limb * nightBoost
          * (0.92 + 0.50 * uActivityEvent) * uAuroraStrength * 0.34;
        alpha = clamp(alpha, 0.0, 0.58);
        if (alpha < 0.002) discard;

        gl_FragColor = vec4(glowCol, alpha);
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
  });

  const halo = new THREE.Mesh(new THREE.SphereGeometry(1.014, 80, 56), haloMaterial);
  halo.name = 'ganymede-aurora-halo';
  halo.frustumCulled = false;
  halo.renderOrder = 4;

  const group = new THREE.Group();
  group.name = 'ganymede-aurora';
  group.add(halo, curtains);

  let lastState = ganymedeAuroraState(0);

  function update(date, enabled = true) {
    uniforms.uAuroraEnabled.value = enabled ? 1 : 0;
    if (date == null) return lastState;
    lastState = ganymedeAuroraState(date);
    const { axis, tangentA, tangentB } = ganymedeDipoleBasis(lastState);
    uniforms.uDipoleAxis.value.copy(axis);
    uniforms.uDipoleA.value.copy(tangentA);
    uniforms.uDipoleB.value.copy(tangentB);
    uniforms.uAuroraPhase.value = lastState.phase;
    uniforms.uAuroraStrength.value = lastState.strength;
    return lastState;
  }

  return {
    group,
    uniforms,
    update,
    state: () => lastState,
  };
}
