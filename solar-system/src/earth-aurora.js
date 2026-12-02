import * as THREE from 'three';

// Earth 3D geomagnetic-pole auroral ovals (Aurora Borealis & Aurora Australis).
//
// Observational & physical grounding:
// 1. Geomagnetic dipole axis aligned to IGRF-14 (~2025 centered dipole pole):
//    North geomagnetic pole at 80.9 deg N, 72.8 deg W (287.2 deg E; Ellesmere / N. Greenland),
//    South geomagnetic pole antipodal at 80.9 deg S, 107.2 deg E (East Antarctica).
//    Expressed in Earth's body-fixed Three.js frame (+X = 0 deg E, +Y = 90 deg N, -Z = 90 deg E).
// 2. Feldstein-Starkov nightside-displaced auroral oval: solar-wind compression pushes the
//    dayside cusp poleward (~75 deg mag lat) while magnetotail stretching shifts the midnight
//    arc equatorward (~66.8 deg mag lat, expanding ~2.6 deg further equatorward during schematic
//    substorm events). Computed live from Earth's body-fixed Sun vector uSunLocal.
// 3. True Earth auroral spectroscopy with altitude:
//    - Lower curtain border (~95-115 km): brief rose-magenta N2+ fringe on bright substorm arcs
//    - Main luminous curtains (~105-220 km): atomic oxygen 557.7 nm emerald-jade green
//    - Upper tenuous plumes (~220-400 km): atomic oxygen 630.0 nm crimson / deep violet-red
// 4. Strictly gated to Earth's dark night hemisphere and twilight terminator (zero daytime
//    overlay over sunlit continents or oceans).
//
// Limitations (explicitly documented in BODY_MODELS.md):
// Real auroral activity depends on solar-wind IMF Bz and Kp geomagnetic index, which cannot be
// predicted from orbital ephemerides. Substorm timing, brightness, and curtain altitude scaling
// (~1.017-1.076 R_E, clearing the 1.012 R_E cloud shell) are schematic visualization enhancements.

export const EARTH_MAG_POLE_LAT_DEG = 80.9;
export const EARTH_MAG_POLE_LON_DEG = -72.8; // 72.8 deg W = 287.2 deg E (IGRF-14 centered dipole)
export const EARTH_OVAL_BASE_LAT_DEG = 71.0;
export const EARTH_OVAL_NIGHT_SHIFT_DEG = 4.2; // ~66.8 deg at magnetic midnight, ~75.2 deg at noon

/**
 * Orthonormal geomagnetic dipole basis in Earth's body-fixed frame
 * (+X = 0 deg E prime meridian, +Y = geographic north, -Z = 90 deg E).
 */
export function earthGeomagneticBasis() {
  const lat = THREE.MathUtils.degToRad(EARTH_MAG_POLE_LAT_DEG);
  const lon = THREE.MathUtils.degToRad(EARTH_MAG_POLE_LON_DEG);
  const axis = new THREE.Vector3(
    Math.cos(lat) * Math.cos(lon),
    Math.sin(lat),
    -Math.cos(lat) * Math.sin(lon),
  ).normalize();
  const ref = Math.abs(axis.x) < 0.85 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
  const tangentA = new THREE.Vector3().crossVectors(axis, ref).normalize();
  const tangentB = new THREE.Vector3().crossVectors(axis, tangentA).normalize();
  return { axis, tangentA, tangentB };
}

const MAGNETIC_BASIS = earthGeomagneticBasis();

/**
 * Compute magnetic midnight azimuth (radians in the dipole tangentA/tangentB plane)
 * from Earth's body-fixed Sun unit direction.
 */
export function earthMagneticMidnightAzimuth(sunLocal) {
  if (!sunLocal || sunLocal.lengthSq() < 1e-6) return 0;
  const antiSun = sunLocal.clone().normalize().negate();
  return Math.atan2(antiSun.dot(MAGNETIC_BASIS.tangentB), antiSun.dot(MAGNETIC_BASIS.tangentA));
}

/**
 * Compute a 3D landmark anchor on the brightest nightside arc of Earth's auroral oval.
 * Prefers Aurora Borealis unless peak northern polar summer illuminates the northern midnight arc
 * significantly more than the southern oval, in which case it frames Aurora Australis.
 */
export function earthAuroraAnchor(sunLocal = null, substorm = 0) {
  const { axis, tangentA, tangentB } = MAGNETIC_BASIS;
  const sun = sunLocal && sunLocal.lengthSq() > 1e-6
    ? sunLocal.clone().normalize()
    : new THREE.Vector3(1, 0, 0);

  const midnightAz = earthMagneticMidnightAzimuth(sun);
  const ovalLatDeg = EARTH_OVAL_BASE_LAT_DEG - EARTH_OVAL_NIGHT_SHIFT_DEG - 2.4 * THREE.MathUtils.clamp(substorm, 0, 1);
  const latRad = THREE.MathUtils.degToRad(ovalLatDeg);
  const cosLat = Math.cos(latRad);
  const sinLat = Math.sin(latRad);

  // Offset slightly (~18 deg) from exact midnight so both curved oval arc and Earth's limb read dramatically.
  const az = midnightAz + 0.32;
  const radial = tangentA.clone().multiplyScalar(Math.cos(az))
    .addScaledVector(tangentB, Math.sin(az));

  const dirNorth = axis.clone().multiplyScalar(sinLat).addScaledVector(radial, cosLat).normalize();
  const dirSouth = axis.clone().multiplyScalar(-sinLat).addScaledVector(radial, cosLat).normalize();
  const hemi = dirNorth.dot(sun) <= dirSouth.dot(sun) + 0.14 ? 1 : -1;
  const surfaceDir = hemi > 0 ? dirNorth : dirSouth;

  const point = surfaceDir.clone().multiplyScalar(1.048);
  // Elevated oblique view (~28 deg above local tangent) framing curtains sweeping across night-side cities & limb.
  const viewDirection = surfaceDir.clone().multiplyScalar(0.62)
    .addScaledVector(axis, 0.24 * hemi)
    .addScaledVector(radial, 0.44)
    .normalize();

  return { point, viewDirection, extent: 1.06, hemisphere: hemi };
}

function createEarthCurtainGeometry() {
  const segments = 180;
  const heightSteps = 12;
  const layers = [
    { latOffset: -3.2, baseR: 1.0185, topR: 1.068, weight: 0.48, seed: 1.27 },
    { latOffset: -1.4, baseR: 1.0170, topR: 1.084, weight: 0.84, seed: 2.89 },
    { latOffset:  0.0, baseR: 1.0165, topR: 1.094, weight: 1.00, seed: 4.61 },
    { latOffset:  1.5, baseR: 1.0172, topR: 1.082, weight: 0.80, seed: 6.43 },
    { latOffset:  3.3, baseR: 1.0190, topR: 1.064, weight: 0.44, seed: 8.71 },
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
        const hCurve = Math.pow(h, 1.15);
        const radius = THREE.MathUtils.lerp(layer.baseR, layer.topR, hCurve);
        for (let i = 0; i < cols; i++) {
          const az = (i / segments) * Math.PI * 2;
          positions.push(Math.cos(az) * radius, hemi * 0.90 * radius, Math.sin(az) * radius);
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
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1.12);
  return geometry;
}

const EARTH_AURORA_NOISE_GLSL = /* glsl */ `
  float eaHash(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }
  float eaNoise(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(eaHash(i), eaHash(i + vec3(1, 0, 0)), f.x),
          mix(eaHash(i + vec3(0, 1, 0)), eaHash(i + vec3(1, 1, 0)), f.x), f.y),
      mix(mix(eaHash(i + vec3(0, 0, 1)), eaHash(i + vec3(1, 0, 1)), f.x),
          mix(eaHash(i + vec3(0, 1, 1)), eaHash(i + vec3(1, 1, 1)), f.x), f.y),
      f.z
    );
  }
  float eaFbm(vec3 p) {
    return 0.54 * eaNoise(p) + 0.30 * eaNoise(p * 2.08 + vec3(4.9, -3.7, 6.8))
      + 0.16 * eaNoise(p * 4.24 + vec3(-7.4, 5.3, -2.6));
  }
`;

export function createEarthAurora({ activityTime, activityEvent }) {
  const uniforms = {
    uActivityTime: activityTime,
    uActivityEvent: activityEvent,
    uDipoleAxis: { value: MAGNETIC_BASIS.axis.clone() },
    uDipoleA: { value: MAGNETIC_BASIS.tangentA.clone() },
    uDipoleB: { value: MAGNETIC_BASIS.tangentB.clone() },
    uSunLocal: { value: new THREE.Vector3(1, 0, 0) },
    uMidnightAz: { value: 0 },
    uAuroraEnabled: { value: 1 },
  };

  // 1. 3D Vertical Field-Aligned Auroral Curtains (557.7 nm O I green + 630.0 nm red upper plumes)
  const curtainMaterial = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      attribute vec4 aOvalData;
      attribute vec2 aLayerMeta;
      uniform vec3 uDipoleAxis;
      uniform vec3 uDipoleA;
      uniform vec3 uDipoleB;
      uniform float uActivityTime;
      uniform float uActivityEvent;
      uniform float uMidnightAz;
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

        // Real Feldstein-Starkov anti-solar displacement toward local magnetic midnight.
        float midnightCos = cos(az - uMidnightAz);
        float substormExpand = 2.4 * clamp(uActivityEvent, 0.0, 1.0);

        // Organic sinuous rippling folds along the oval curtains.
        float fold = 1.65 * sin(2.0 * az - uActivityTime * 0.16 * hemi + seed)
          + 1.35 * sin(5.0 * az + uActivityTime * 0.28 + seed * 1.6 + h * 1.4)
          + 0.75 * cos(9.0 * az - uActivityTime * 0.36 + h * 2.0 - seed);

        float latDeg = ${EARTH_OVAL_BASE_LAT_DEG.toFixed(1)}
          - ${EARTH_OVAL_NIGHT_SHIFT_DEG.toFixed(1)} * midnightCos
          - substormExpand * (0.45 + 0.55 * max(midnightCos, 0.0))
          + latOffset
          + fold * (0.45 + 0.55 * h);
        latDeg = clamp(latDeg, 54.0, 84.5);
        float latRad = radians(latDeg) * hemi;

        float baseR = 1.0165 + abs(latOffset) * 0.0007;
        float topR = 1.094 - abs(latOffset) * 0.0080;
        float plumeReach = 0.80 + 0.30 * sin(3.0 * az + seed) * cos(6.0 * az - uActivityTime * 0.18);
        float radius = mix(baseR, baseR + (topR - baseR) * plumeReach, h);

        vec3 radial = uDipoleA * cos(az) + uDipoleB * sin(az);
        vec3 surfaceDir = normalize(uDipoleAxis * sin(latRad) + radial * cos(latRad));
        // Earth dipole field lines at ~67 deg dip steeply (~77 deg inclination), curving gently poleward.
        vec3 tangentAz = -uDipoleA * sin(az) + uDipoleB * cos(az);
        vec3 fieldUp = normalize(surfaceDir + uDipoleAxis * (0.14 * hemi)
          + tangentAz * (0.045 * sin(7.0 * az + uActivityTime * 0.34 + seed)));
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
      uniform float uMidnightAz;
      uniform float uAuroraEnabled;
      varying float vAzimuth;
      varying float vHeight;
      varying float vHemi;
      varying float vLayerWeight;
      varying float vLayerSeed;
      varying vec3 vLocalDir;
      varying vec3 vViewNormal;
      varying vec3 vViewDir;
      ${EARTH_AURORA_NOISE_GLSL}

      void main() {
        if (uAuroraEnabled < 0.5) discard;

        // Strictly gate aurora to Earth's dark night hemisphere & twilight terminator.
        float sunCos = dot(normalize(vLocalDir), normalize(uSunLocal));
        float nightMask = 1.0 - smoothstep(-0.10, 0.14, sunCos);
        if (nightMask <= 0.002) discard;

        float h = clamp(vHeight, 0.0, 1.0);
        float t = uActivityTime;

        // Sinuous horizontal drift + field-aligned vertical curtain rays.
        float sway = 0.065 * sin(vAzimuth * 6.0 - t * 0.42 + vLayerSeed) * h;
        float azW = vAzimuth + sway;
        vec3 ringCoord = vec3(cos(azW), sin(azW), vHemi * 0.76);

        // Broken luminous arcs & substorm bright knots along the oval.
        float arcMacro = eaFbm(ringCoord * 3.6 + vec3(t * 0.045, -t * 0.035, vLayerSeed * 0.3));
        float arcFine  = eaFbm(ringCoord * 8.4 + vec3(-t * 0.09, t * 0.075, vLayerSeed * 0.7));
        float knots = smoothstep(0.20, 0.76, arcMacro * 0.56 + arcFine * 0.44);
        float brokenArc = 0.18 + 0.82 * pow(knots, 1.18);

        // Vertical rayed filaments rising smoothly along geomagnetic field lines.
        float wispWarp = eaFbm(ringCoord * 5.8 + vec3(0.0, t * 0.16, h * 1.6 + vLayerSeed)) - 0.5;
        vec3 rayCoord = vec3(cos(azW + wispWarp * 0.24), sin(azW + wispWarp * 0.24), vHemi * 0.70);
        float rayBroad = eaFbm(rayCoord * 14.0 + vec3(t * 0.14, -t * 0.11, h * 0.72 + vLayerSeed));
        float rayFine  = eaFbm(rayCoord * 34.0 + vec3(-t * 0.24, t * 0.19, h * 1.08 + vLayerSeed * 1.7));
        float rays = pow(smoothstep(0.20, 0.82, rayBroad * 0.58 + rayFine * 0.42), 1.15);

        // Crisp luminous bottom curtain edge (~105 km) fading softly upward through 630 nm red crown.
        float localCeiling = clamp(0.50 + 0.50 * (arcFine * 0.55 + rayBroad * 0.45), 0.40, 1.0);
        float hNorm = h / localCeiling;
        float lowerEdge = smoothstep(0.0, 0.12, h);
        float upperFeather = exp(-hNorm * 1.85) * (1.0 - smoothstep(0.72, 1.06, hNorm));
        float verticalProfile = lowerEdge * upperFeather;

        // Magnetic-midnight substorm brightness peak.
        float midnightSector = 0.44 + 0.56 * pow(0.5 + 0.5 * cos(vAzimuth - uMidnightAz), 1.15);

        // Grazing curtain enhancement without turning front-facing ribbons papery.
        float ndotv = abs(dot(normalize(vViewNormal), normalize(vViewDir)));
        float limbBoost = mix(0.84, 1.82, pow(1.0 - ndotv, 1.25));

        // Authentic Earth auroral emission spectrum:
        //   Bottom fringe: subtle N2+ rose-magenta on intense rays
        //   Core curtains: 557.7 nm atomic oxygen emerald green
        //   Upper plumes:  630.0 nm atomic oxygen crimson-red -> tenuous violet-red
        vec3 lowerPink = vec3(0.94, 0.22, 0.62);
        vec3 coreGreen = vec3(0.10, 1.00, 0.46);
        vec3 midTealGreen = vec3(0.18, 0.96, 0.56);
        vec3 upperCrimson = vec3(0.96, 0.16, 0.28);
        vec3 topVioletRed = vec3(0.66, 0.14, 0.48);

        vec3 col = mix(coreGreen, midTealGreen, smoothstep(0.08, 0.30, hNorm));
        col = mix(col, upperCrimson, smoothstep(0.32, 0.64, hNorm) * 0.95);
        col = mix(col, topVioletRed, smoothstep(0.62, 0.96, hNorm) * 0.78);
        // Subtle lower-border N2+ magenta shimmer on peak substorm ribbons.
        float pinkEdge = exp(-pow((h - 0.08) / 0.075, 2.0)) * smoothstep(0.42, 0.88, rays * knots)
          * (0.40 + 0.60 * uActivityEvent);
        col = mix(col, lowerPink, clamp(pinkEdge * 0.68, 0.0, 0.72));

        float substormGain = 1.05 + 0.65 * uActivityEvent;
        float alpha = verticalProfile * brokenArc * (0.28 + 1.55 * rays) * midnightSector
          * vLayerWeight * limbBoost * nightMask * substormGain * 1.18;
        alpha = clamp(alpha, 0.0, 0.94);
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

  const curtains = new THREE.Mesh(createEarthCurtainGeometry(), curtainMaterial);
  curtains.name = 'earth-aurora-curtains';
  curtains.frustumCulled = false;
  curtains.renderOrder = 5;
  curtains.raycast = () => {};

  // 2. Soft Thermospheric Airglow Halo Shell (subtly illuminates the oval footprint over night clouds)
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
      uniform float uMidnightAz;
      uniform float uActivityTime;
      uniform float uActivityEvent;
      uniform float uAuroraEnabled;
      varying vec3 vLocalDir;
      varying vec3 vViewNormal;
      varying vec3 vViewDir;
      ${EARTH_AURORA_NOISE_GLSL}

      void main() {
        if (uAuroraEnabled < 0.5) discard;
        vec3 d = normalize(vLocalDir);
        float sunCos = dot(d, normalize(uSunLocal));
        float nightMask = 1.0 - smoothstep(-0.10, 0.12, sunCos);
        if (nightMask <= 0.002) discard;

        float magLatDeg = degrees(asin(clamp(dot(d, normalize(uDipoleAxis)), -1.0, 1.0)));
        float absLat = abs(magLatDeg);
        float hemi = magLatDeg >= 0.0 ? 1.0 : -1.0;
        float az = atan(dot(d, uDipoleB), dot(d, uDipoleA));
        float midnightCos = cos(az - uMidnightAz);

        float ovalCenter = ${EARTH_OVAL_BASE_LAT_DEG.toFixed(1)}
          - ${EARTH_OVAL_NIGHT_SHIFT_DEG.toFixed(1)} * midnightCos
          - 2.4 * clamp(uActivityEvent, 0.0, 1.0) * (0.45 + 0.55 * max(midnightCos, 0.0));
        float distDeg = abs(absLat - ovalCenter);
        float band = exp(-pow(distDeg / 5.4, 2.0));
        if (band < 0.008) discard;

        vec3 ringCoord = vec3(cos(az), sin(az), hemi * 0.76);
        float patchA = eaFbm(ringCoord * 3.8 + vec3(uActivityTime * 0.045, -uActivityTime * 0.035, 1.1));
        float patchB = eaFbm(ringCoord * 8.6 + vec3(-uActivityTime * 0.09, uActivityTime * 0.075, 2.7));
        float knots = 0.16 + 0.84 * smoothstep(0.28, 0.78, patchA * 0.55 + patchB * 0.45);
        float midnightSector = 0.36 + 0.64 * pow(0.5 + 0.5 * midnightCos, 1.25);

        float ndotv = abs(dot(normalize(vViewNormal), normalize(vViewDir)));
        float limb = mix(0.42, 1.48, pow(1.0 - ndotv, 1.7));

        vec3 glowCol = mix(vec3(0.12, 0.96, 0.48), vec3(0.84, 0.18, 0.32), smoothstep(2.0, 7.5, distDeg) * 0.52);
        float alpha = band * knots * midnightSector * limb * nightMask
          * (0.95 + 0.58 * uActivityEvent) * 0.44;
        alpha = clamp(alpha, 0.0, 0.62);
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

  const halo = new THREE.Mesh(new THREE.SphereGeometry(1.016, 80, 56), haloMaterial);
  halo.name = 'earth-aurora-halo';
  halo.frustumCulled = false;
  halo.renderOrder = 4;
  halo.raycast = () => {};

  const group = new THREE.Group();
  group.name = 'earth-aurora';
  group.add(halo, curtains);

  let currentMidnightAz = 0;

  function update({ sunLocal = null, enabled = true } = {}) {
    uniforms.uAuroraEnabled.value = enabled ? 1 : 0;
    if (sunLocal && sunLocal.lengthSq() > 1e-6) {
      uniforms.uSunLocal.value.copy(sunLocal).normalize();
      currentMidnightAz = earthMagneticMidnightAzimuth(uniforms.uSunLocal.value);
      uniforms.uMidnightAz.value = currentMidnightAz;
    }
    return {
      enabled: Boolean(enabled),
      midnightAzRad: currentMidnightAz,
      poleLatDeg: EARTH_MAG_POLE_LAT_DEG,
      poleLonDeg: EARTH_MAG_POLE_LON_DEG,
    };
  }

  return {
    group,
    uniforms,
    update,
    state: () => ({
      midnightAzRad: currentMidnightAz,
      poleLatDeg: EARTH_MAG_POLE_LAT_DEG,
      poleLonDeg: EARTH_MAG_POLE_LON_DEG,
    }),
  };
}
