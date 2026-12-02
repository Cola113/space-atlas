import * as THREE from 'three';

// Earth 3D volumetric geomagnetic-pole auroral ovals (Aurora Borealis & Aurora Australis).
//
// Observational & physical grounding:
// 1. Geomagnetic dipole axis aligned to IGRF-14 (~2025 centered dipole pole):
//    North geomagnetic pole at 80.9 deg N, 72.8 deg W (287.2 deg E; Ellesmere / N. Greenland),
//    South geomagnetic pole antipodal at 80.9 deg S, 107.2 deg E (East Antarctica).
//    Expressed in Earth's body-fixed Three.js frame (+X = 0 deg E, +Y = 90 deg N, -Z = 90 deg E).
// 2. Feldstein-Starkov nightside-displaced auroral oval: solar-wind compression pushes the
//    dayside cusp poleward (~75 deg mag lat) while magnetotail stretching shifts the midnight
//    arc equatorward (~66.8 deg mag lat, expanding ~2.4 deg further equatorward during schematic
//    substorm events). Computed live from Earth's body-fixed Sun vector uSunLocal.
// 3. True Earth auroral spectroscopy with altitude along dipole L-shell field lines
//    (r / cos^2(lat) = const):
//    - Lower curtain base (~100-130 km): cohesive, luminous 557.7 nm atomic oxygen emerald green
//      with subtle N2+ rose-magenta lower-border shimmer on peak substorm knots
//    - Upper tenuous plumes (~220-400 km): 630.0 nm atomic oxygen crimson / violet-red feathering
//      radially into space with an integrated low-intensity volumetric plasma bloom
// 4. Strictly gated to Earth's dark night hemisphere and twilight terminator (zero daytime
//    overlay over sunlit continents or oceans), accompanied by a faint emerald ambient glow over
//    the nightside ocean and polar atmospheric limb for seamless globe integration.
//
// Limitations (explicitly documented in BODY_MODELS.md):
// Real auroral activity depends on solar-wind IMF Bz and Kp geomagnetic index, which cannot be
// predicted from orbital ephemerides. Substorm timing, brightness, and curtain altitude scaling
// (~1.015-1.088 R_E, clearing the 1.012 R_E cloud shell) are schematic visualization enhancements.

export const EARTH_MAG_POLE_LAT_DEG = 80.9;
export const EARTH_MAG_POLE_LON_DEG = -72.8; // 72.8 deg W = 287.2 deg E (IGRF-14 centered dipole)
export const EARTH_OVAL_BASE_LAT_DEG = 71.0;
export const EARTH_OVAL_NIGHT_SHIFT_DEG = 4.2; // ~66.8 deg at magnetic midnight, ~75.2 deg at noon

const EARTH_AURORA_CORE_R = 0.9966; // Matches Earth's measured polar radius so horizon occlusion stays seamless.
const EARTH_AURORA_BASE_R = 1.015;  // Clears the 1.012 R_E cloud shell (~100 km scaled visual base).
const EARTH_AURORA_TOP_R = 1.088;   // Upper 630.0 nm oxygen plume ceiling & volumetric bloom envelope.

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
    return 0.56 * eaNoise(p)
      + 0.30 * eaNoise(p * 2.07 + vec3(4.9, -3.7, 6.8))
      + 0.14 * eaNoise(p * 4.18 + vec3(-7.4, 5.3, -2.6));
  }
  vec2 eaIntersectSphere(vec3 ro, vec3 rd, float r) {
    float b = dot(ro, rd);
    float c = dot(ro, ro) - r * r;
    float h = b * b - c;
    if (h < 0.0) return vec2(1e9, -1e9);
    h = sqrt(h);
    return vec2(-b - h, -b + h);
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
    uCameraLocal: { value: new THREE.Vector3(0, 0, 5) },
  };

  // 1. Subtle Nightside Ocean, Lower-Cloud & Polar Atmospheric-Edge Ambient Green Glow
  //    Kisses the dark polar sea and nightside horizon in faint emerald airglow without washing
  //    out the finer volumetric plasma curtains floating above.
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
        float nightMask = 1.0 - smoothstep(-0.14, 0.08, sunCos);
        if (nightMask <= 0.002) discard;

        float magLatDeg = degrees(asin(clamp(dot(d, normalize(uDipoleAxis)), -1.0, 1.0)));
        float absLat = abs(magLatDeg);
        if (absLat < 40.0) discard;

        float hemi = magLatDeg >= 0.0 ? 1.0 : -1.0;
        float az = atan(dot(d, uDipoleB), dot(d, uDipoleA));
        float midnightCos = cos(az - uMidnightAz);
        float t = uActivityTime;

        float ovalCenter = ${EARTH_OVAL_BASE_LAT_DEG.toFixed(1)}
          - ${EARTH_OVAL_NIGHT_SHIFT_DEG.toFixed(1)} * midnightCos
          - 2.4 * clamp(uActivityEvent, 0.0, 1.0) * (0.45 + 0.55 * max(midnightCos, 0.0));
        float macroWave = 1.45 * sin(2.0 * az - t * 0.12 * hemi + hemi * 0.9)
          + 0.80 * cos(4.0 * az + t * 0.19 - hemi * 0.6);
        float distDeg = abs(absLat - (ovalCenter + macroWave));

        // Delicate emerald ocean/cloud reflection directly beneath the oval + soft surrounding apron.
        float coreFootprint = exp(-pow(distDeg / 5.4, 2.0));
        float seaApron = exp(-pow(distDeg / 12.0, 2.0));
        float polarLimbRegion = smoothstep(46.0, 68.0, absLat);

        vec3 ringCoord = vec3(cos(az), sin(az), hemi * 0.78);
        float patchA = eaFbm(ringCoord * 3.2 + vec3(t * 0.036, -t * 0.028, 1.1));
        float patchB = eaFbm(ringCoord * 6.8 + vec3(-t * 0.065, t * 0.052, 2.9));
        float modulation = 0.30 + 0.70 * smoothstep(0.26, 0.80, patchA * 0.58 + patchB * 0.42);
        float midnightSector = 0.34 + 0.66 * pow(0.5 + 0.5 * midnightCos, 1.2);

        float ndotv = abs(dot(normalize(vViewNormal), normalize(vViewDir)));
        float surfaceBounce = (coreFootprint * 0.13 + seaApron * 0.055) * mix(0.88, 1.12, 1.0 - ndotv);
        float limbAirglow = pow(1.0 - ndotv, 3.0) * polarLimbRegion * (0.08 + 0.16 * seaApron);

        vec3 seaGreen = vec3(0.06, 0.68, 0.40);
        vec3 ovalEmerald = vec3(0.12, 0.90, 0.48);
        vec3 col = mix(seaGreen, ovalEmerald, clamp(coreFootprint, 0.0, 1.0));

        float energy = (surfaceBounce * modulation + limbAirglow * (0.55 + 0.45 * modulation))
          * midnightSector * nightMask * (0.95 + 0.45 * uActivityEvent);
        vec3 radiance = 1.0 - exp(-col * energy * 1.10);
        float alpha = clamp(max(radiance.r, max(radiance.g, radiance.b)), 0.0, 0.36);
        if (alpha < 0.002) discard;

        gl_FragColor = vec4(radiance / max(alpha, 1e-4), alpha);
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
  });

  const halo = new THREE.Mesh(new THREE.SphereGeometry(1.0155, 80, 56), haloMaterial);
  halo.name = 'earth-aurora-halo';
  halo.frustumCulled = false;
  halo.renderOrder = 4;
  halo.raycast = () => {};

  // 2. 3D Volumetric Raymarched Auroral Shell (dipole L-shell field-aligned curtains + soft bloom)
  //    Eliminates discrete thin-ribbon grazing lines and tangled mesh crossings from every camera angle:
  //    - Overhead polar views read as flowing, broken luminous plasma arcs inside a subtle glow.
  //    - Oblique / limb views reveal cohesive ~100 km emerald curtain bases rising along dipole field
  //      lines and feathering radially into 630.0 nm crimson-violet upper plumes.
  const curtainMaterial = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      varying vec3 vLocalPos;
      void main() {
        vLocalPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uActivityTime;
      uniform float uActivityEvent;
      uniform vec3 uDipoleAxis;
      uniform vec3 uDipoleA;
      uniform vec3 uDipoleB;
      uniform vec3 uSunLocal;
      uniform float uMidnightAz;
      uniform float uAuroraEnabled;
      uniform vec3 uCameraLocal;
      varying vec3 vLocalPos;
      ${EARTH_AURORA_NOISE_GLSL}

      const float R_CORE = ${EARTH_AURORA_CORE_R.toFixed(4)};
      const float R_BASE = ${EARTH_AURORA_BASE_R.toFixed(4)};
      const float R_TOP  = ${EARTH_AURORA_TOP_R.toFixed(4)};
      const int STEPS = 20;

      void main() {
        if (uAuroraEnabled < 0.5) discard;

        vec3 ro = uCameraLocal;
        vec3 rd = normalize(vLocalPos - ro);

        vec2 hitTop = eaIntersectSphere(ro, rd, R_TOP);
        float tStart = max(0.0, hitTop.x);
        float tEnd = hitTop.y;
        if (tEnd <= tStart) discard;

        // Occlude rays cleanly behind Earth's solid globe.
        vec2 hitCore = eaIntersectSphere(ro, rd, R_CORE);
        if (hitCore.y > 0.0 && hitCore.x < tEnd) {
          tEnd = min(tEnd, max(0.0, hitCore.x));
        }
        if (tEnd <= tStart) discard;

        // Split around hollow interior below R_BASE so 100% of march steps stay inside [R_BASE, R_TOP].
        vec2 hitBase = eaIntersectSphere(ro, rd, R_BASE);
        float segA0 = tStart;
        float segA1 = tEnd;
        float segB0 = 0.0;
        float segB1 = 0.0;
        if (hitBase.y > tStart && hitBase.x < tEnd) {
          segA1 = clamp(hitBase.x, tStart, tEnd);
          segB0 = clamp(hitBase.y, tStart, tEnd);
          segB1 = tEnd;
        }
        float lenA = max(0.0, segA1 - segA0);
        float lenB = max(0.0, segB1 - segB0);
        float totalLen = lenA + lenB;
        if (totalLen <= 1e-4) discard;

        vec3 axis = normalize(uDipoleAxis);
        vec3 sunDir = normalize(uSunLocal);

        // Conservative early-out when entire active ray lies well outside polar latitudes or in full daylight.
        vec3 pStart = ro + rd * (lenA > 0.0 ? segA0 : segB0);
        vec3 pEnd   = ro + rd * (lenB > 0.0 ? segB1 : segA1);
        vec3 pMid   = ro + rd * (lenA >= lenB ? 0.5 * (segA0 + segA1) : 0.5 * (segB0 + segB1));
        vec3 d0 = normalize(pStart);
        vec3 d1 = normalize(pMid);
        vec3 d2 = normalize(pEnd);
        float maxAbsSin = max(abs(dot(d0, axis)), max(abs(dot(d1, axis)), abs(dot(d2, axis))));
        if (maxAbsSin < 0.64) discard;
        float minSunCos = min(dot(d0, sunDir), min(dot(d1, sunDir), dot(d2, sunDir)));
        if (minSunCos > 0.22) discard;

        // Deterministic Interleaved Gradient Noise jitter eliminates stepping slices without pause flicker.
        float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
        float ds = totalLen / float(STEPS);
        // Smooth path-length compression preserves 3D limb depth while preventing blown-out tangent rims.
        float rawPath = totalLen / (R_TOP - R_BASE);
        float dsWeight = (rawPath / (1.0 + 0.34 * rawPath)) / float(STEPS);

        float t = uActivityTime;
        float substorm = clamp(uActivityEvent, 0.0, 1.0);
        float substormGain = 1.04 + 0.58 * substorm;

        // Authentic Earth emission palette.
        vec3 lowerPink    = vec3(0.94, 0.28, 0.62);
        vec3 coreGreen    = vec3(0.10, 0.98, 0.48);
        vec3 midTeal      = vec3(0.16, 0.92, 0.56);
        vec3 upperCrimson = vec3(0.92, 0.16, 0.28);
        vec3 topVioletRed = vec3(0.58, 0.14, 0.44);
        vec3 bloomTint    = vec3(0.14, 0.86, 0.48);

        vec3 accum = vec3(0.0);

        for (int i = 0; i < STEPS; i++) {
          float s = (float(i) + jitter) * ds;
          float rayT = s < lenA ? (segA0 + s) : (segB0 + (s - lenA));
          vec3 p = ro + rd * rayT;
          float r = length(p);
          float h = clamp((r - R_BASE) / (R_TOP - R_BASE), 0.0, 1.0);
          if (h <= 0.001 || h >= 0.999) continue;

          vec3 d = p / r;
          float sunCos = dot(d, sunDir);
          float nightMask = 1.0 - smoothstep(-0.14, 0.08, sunCos);
          if (nightMask <= 0.002) continue;

          float sinLat = clamp(dot(d, axis), -1.0, 1.0);
          float absSin = abs(sinLat);
          if (absSin < 0.72) continue;

          // Trace down exact dipole field line (r / cos^2(lat) = const) to ~100 km footprint latitude.
          float cosLat = sqrt(max(1.0 - sinLat * sinLat, 1e-5));
          float cosFoot = clamp(cosLat * sqrt(R_BASE / r), 0.0, 1.0);
          float footLatDeg = degrees(acos(cosFoot));
          float hemi = sinLat >= 0.0 ? 1.0 : -1.0;

          float az = atan(dot(d, uDipoleB), dot(d, uDipoleA));
          float midnightCos = cos(az - uMidnightAz);

          float ovalCenter = ${EARTH_OVAL_BASE_LAT_DEG.toFixed(1)}
            - ${EARTH_OVAL_NIGHT_SHIFT_DEG.toFixed(1)} * midnightCos
            - 2.4 * substorm * (0.45 + 0.55 * max(midnightCos, 0.0));

          // Flowing sinuous auroral folds with coherent main + companion arcs (never wireframe tangles).
          float macroWave = 1.45 * sin(2.0 * az - t * 0.12 * hemi + hemi * 0.9)
            + 0.80 * cos(4.0 * az + t * 0.19 - hemi * 0.6)
            + 0.42 * sin(7.0 * az - t * 0.25 + h * 0.7);
          float relLat = footLatDeg - (ovalCenter + macroWave);
          if (abs(relLat) > 14.0) continue;

          // Tighter, brighter ~100 km curtain base broadening smoothly into outer space:
          // - Gives Earth its distinctive dense-atmosphere vertical curtain character
          // - Still completely volumetric and feather-soft at every viewing angle
          float driftB = 0.65 * sin(3.0 * az + t * 0.16 * hemi + 1.4);
          float driftC = 0.55 * cos(5.0 * az - t * 0.20 + 2.7);
          float wMain = 0.92 + 2.20 * pow(h, 0.90);
          float wSub  = 1.25 + 2.45 * pow(h, 0.90);

          float arcMain  = exp(-pow(relLat / wMain, 2.0));
          float arcInner = exp(-pow((relLat - (2.25 + driftB)) / wSub, 2.0)) * 0.58;
          float arcOuter = exp(-pow((relLat + (2.45 + driftC)) / (wSub * 1.12), 2.0)) * 0.42;
          float volBloom = exp(-pow(relLat / (5.2 + 3.0 * h), 2.0));

          // Smooth max-blend avoids additive doubling stripes where companion arcs approach.
          float curtainMask = max(arcMain, max(arcInner, arcOuter)) + 0.18 * (arcMain * arcInner + arcMain * arcOuter);
          if (curtainMask + volBloom * 0.20 < 0.008) continue;

          // Organic broken arcs & dancing substorm surges along the oval (avoids uniform closed donut look).
          float sway = 0.055 * sin(az * 5.0 - t * 0.26 * hemi) * h;
          float azW = az + sway;
          vec3 ringCoord = vec3(cos(azW), sin(azW), hemi * 0.78);

          float arcMacro = eaFbm(ringCoord * 3.4 + vec3(t * 0.04, -t * 0.03, 0.6));
          float arcMed   = eaFbm(ringCoord * 7.2 + vec3(-t * 0.075, t * 0.06, 1.9));
          float knots = smoothstep(0.22, 0.80, arcMacro * 0.55 + arcMed * 0.45);
          float brokenArc = 0.12 + 0.88 * pow(knots, 1.22);

          // Field-aligned vertical curtain rays rising smoothly along dipole lines.
          float wispWarp = eaFbm(ringCoord * 4.8 + vec3(0.0, t * 0.11, h * 0.45)) - 0.5;
          vec3 rayCoord = vec3(cos(azW + wispWarp * 0.20), sin(azW + wispWarp * 0.20), hemi * 0.72);
          float rayBroad = eaFbm(rayCoord * 12.0 + vec3(t * 0.09, -t * 0.07, h * 0.22));
          float rayFine  = eaFbm(rayCoord * 21.0 + vec3(-t * 0.14, t * 0.11, h * 0.30 + 2.3));
          float rays = pow(smoothstep(0.22, 0.82, rayBroad * 0.60 + rayFine * 0.40), 1.15);

          // Vertical emission profile:
          // - Brighter, more cohesive ~100 km emerald curtain base
          // - Graceful radial fade outward through visible 630.0 nm crimson-red upper plumes
          float localCeiling = clamp(0.66 + 0.34 * (arcMed * 0.55 + rayBroad * 0.45), 0.56, 1.0);
          float hNorm = h / localCeiling;
          float lowerRise = smoothstep(0.0, 0.13, h);
          float baseCore = exp(-pow((h - 0.13) / 0.14, 2.0));
          float upperFade = exp(-hNorm * 1.35) * (1.0 - smoothstep(0.58, 1.0, hNorm));
          float curtainVert = lowerRise * (0.72 * baseCore + 0.78 * upperFade);
          float bloomVert = smoothstep(0.0, 0.20, h) * exp(-h * 1.55) * (1.0 - smoothstep(0.64, 1.0, h));

          float midnightSector = 0.36 + 0.64 * pow(0.5 + 0.5 * midnightCos, 1.25);

          // Altitude-dependent authentic emission spectrum (557.7 nm emerald base -> 630.0 nm crimson crown).
          vec3 col = mix(coreGreen, midTeal, smoothstep(0.08, 0.24, hNorm));
          col = mix(col, upperCrimson, smoothstep(0.24, 0.54, hNorm) * 0.96);
          col = mix(col, topVioletRed, smoothstep(0.56, 0.92, hNorm) * 0.80);
          float pinkEdge = exp(-pow((h - 0.085) / 0.065, 2.0)) * smoothstep(0.42, 0.82, rays * knots)
            * (0.34 + 0.58 * substorm);
          col = mix(col, lowerPink, clamp(pinkEdge * 0.58, 0.0, 0.60));

          float curtainDensity = curtainMask * curtainVert * brokenArc * (0.34 + 1.28 * rays);
          float bloomDensity = volBloom * bloomVert * (0.28 + 0.72 * knots) * 0.24;

          vec3 bloomCol = mix(bloomTint, upperCrimson, smoothstep(0.26, 0.76, h) * 0.82);
          float commonGate = midnightSector * nightMask * substormGain;

          accum += (col * curtainDensity * 2.55 + bloomCol * bloomDensity * 1.05) * commonGate * dsWeight;
        }

        // Soft exponential HDR radiance roll-off prevents harsh white clipping at overlapping folds.
        vec3 radiance = 1.0 - exp(-accum * 1.08);
        float alpha = clamp(max(radiance.r, max(radiance.g, radiance.b)), 0.0, 0.95);
        if (alpha < 0.002) discard;

        gl_FragColor = vec4(radiance / max(alpha, 1e-4), alpha);
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
  });

  const curtains = new THREE.Mesh(
    new THREE.SphereGeometry(EARTH_AURORA_TOP_R, 64, 48),
    curtainMaterial,
  );
  curtains.name = 'earth-aurora-curtains';
  curtains.frustumCulled = false;
  curtains.renderOrder = 5;
  curtains.raycast = () => {};

  const invModel = new THREE.Matrix4();
  const insideLimitSq = (EARTH_AURORA_TOP_R * 1.03) ** 2;
  curtains.onBeforeRender = (_renderer, _scene, camera) => {
    invModel.copy(curtains.matrixWorld).invert();
    uniforms.uCameraLocal.value.copy(camera.position).applyMatrix4(invModel);
    const inside = uniforms.uCameraLocal.value.lengthSq() < insideLimitSq;
    curtainMaterial.side = inside ? THREE.BackSide : THREE.FrontSide;
    curtainMaterial.depthTest = !inside;
  };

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
