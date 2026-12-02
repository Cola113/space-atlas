import * as THREE from 'three';

// Ganymede 3D volumetric self-luminous auroral ovals.
//
// Hubble Space Telescope (1998–2015) & Juno UVS (2021–2022) observations show paired auroral belts
// encircling Ganymede near ~40–52° latitude, shaped by its ~10°-tilted intrinsic magnetic dipole
// embedded in Jupiter's magnetosphere. As Jupiter rotates on its System III period (9.925 h), the
// tilted Jovian magnetic field sweeps across Ganymede and rocks the ovals anti-symmetrically by a
// few degrees (Saur et al. 2015, JGR).
//
// Material contrast vs. Earth:
// Unlike Earth's dense thermosphere (which forms defined vertical curtains), Ganymede's tenuous
// molecular-oxygen exosphere produces broad, misty, diffuse plasma-glow belts punctuated by soft
// localized "beaded" bright spots observed by Juno UVS (Greathouse et al. 2022). Visible
// sapphire-cyan and upper crimson-violet oxygen hues and brightness are visualization enhancements;
// real emission peaks in the far-ultraviolet (135.6 nm O I) alongside faint visible oxygen lines.

export const GANYMEDE_SYSTEM_III_SECONDS = 9.925 * 3600;
const DIPOLE_BASE_TILT_RAD = THREE.MathUtils.degToRad(10.0);
const ROCK_AMPLITUDE_RAD = THREE.MathUtils.degToRad(4.2);
const OVAL_LATITUDE_DEG = 41.0;

const GANYMEDE_AURORA_CORE_R = 1.000;
const GANYMEDE_AURORA_BASE_R = 1.005;
const GANYMEDE_AURORA_TOP_R = 1.096;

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

  // Oblique elevated view (~36° latitude slant) so the misty plasma belt & beaded clusters read clearly.
  const viewDirection = surfaceDir.clone().multiplyScalar(0.72)
    .addScaledVector(axis, 0.26)
    .addScaledVector(radial, 0.34)
    .normalize();

  return { point, viewDirection, extent: 1.12 };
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
    return 0.56 * gNoise(p)
      + 0.30 * gNoise(p * 2.09 + vec3(5.2, -3.1, 7.4))
      + 0.14 * gNoise(p * 4.21 + vec3(-8.3, 6.1, -2.9));
  }
  vec2 gIntersectSphere(vec3 ro, vec3 rd, float r) {
    float b = dot(ro, rd);
    float c = dot(ro, ro) - r * r;
    float h = b * b - c;
    if (h < 0.0) return vec2(1e9, -1e9);
    h = sqrt(h);
    return vec2(-b - h, -b + h);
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
    uCameraLocal: { value: new THREE.Vector3(0, 0, 5) },
  };

  // 1. Localized Exospheric Surface-Glow Footprint over Ganymede's Dark Icy Crust
  //    Strictly confined to the mid-high latitude oval belts (no full-globe artificial halo).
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
        float t = uActivityTime;

        float ovalCenter = ${OVAL_LATITUDE_DEG.toFixed(1)}
          + 2.6 * cos(az - 0.55)
          + 1.8 * sin(2.0 * az + uAuroraPhase * 0.5 + hemi * 0.9);
        float distDeg = abs(absLat - ovalCenter);
        float band = exp(-pow(distDeg / 7.8, 2.0));
        if (band < 0.01) discard;

        vec3 ringCoord = vec3(cos(az), sin(az), hemi * 0.72);
        float patchA = gFbm(ringCoord * 2.8 + vec3(t * 0.032, -t * 0.025, 0.9));
        float patchB = gFbm(ringCoord * 6.2 + vec3(-t * 0.065, t * 0.050, 2.1));
        float beads = 0.24 + 0.76 * smoothstep(0.26, 0.80, patchA * 0.58 + patchB * 0.42);
        float sectorArc = 0.46
          + 0.38 * pow(0.5 + 0.5 * cos(az - 0.7 - 0.35 * sin(uAuroraPhase)), 1.4)
          + 0.24 * pow(0.5 + 0.5 * cos(az + 2.2 + 0.25 * cos(uAuroraPhase)), 1.8);

        // Keep halo grounded on the icy surface; fade gently near the extreme silhouette so the
        // planet rim never develops an artificial uniform glow ring.
        float ndotv = abs(dot(normalize(vViewNormal), normalize(vViewDir)));
        float surfaceMask = smoothstep(0.08, 0.42, ndotv);
        float sunCos = dot(d, normalize(uSunLocal));
        float nightBoost = mix(1.42, 0.24, smoothstep(-0.14, 0.36, sunCos));

        vec3 glowCol = mix(vec3(0.22, 0.66, 1.00), vec3(0.54, 0.28, 0.92), smoothstep(2.5, 10.5, distDeg));
        float energy = band * beads * sectorArc * surfaceMask * nightBoost
          * (0.94 + 0.46 * uActivityEvent) * uAuroraStrength * 0.24;
        vec3 radiance = 1.0 - exp(-glowCol * energy);
        float alpha = clamp(max(radiance.r, max(radiance.g, radiance.b)), 0.0, 0.34);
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

  const halo = new THREE.Mesh(new THREE.SphereGeometry(1.010, 80, 56), haloMaterial);
  halo.name = 'ganymede-aurora-halo';
  halo.frustumCulled = false;
  halo.renderOrder = 4;
  halo.raycast = () => {};

  // 2. 3D Volumetric Raymarched Diffuse Exospheric Plasma Glow + Juno UVS Beaded Bright Spots
  //    Intentionally misty, broad, and ribbon-free to reflect Ganymede's tenuous O2 exosphere,
  //    with localized pulsing sapphire-cyan plasma beads lifting dark-side legibility and
  //    contrasting sharply against Earth's structured vertical curtains.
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
      uniform float uAuroraPhase;
      uniform float uAuroraStrength;
      uniform float uAuroraEnabled;
      uniform vec3 uCameraLocal;
      varying vec3 vLocalPos;
      ${AURORA_NOISE_GLSL}

      const float R_CORE = ${GANYMEDE_AURORA_CORE_R.toFixed(4)};
      const float R_BASE = ${GANYMEDE_AURORA_BASE_R.toFixed(4)};
      const float R_TOP  = ${GANYMEDE_AURORA_TOP_R.toFixed(4)};
      const int STEPS = 18;

      void main() {
        if (uAuroraEnabled < 0.5) discard;

        vec3 ro = uCameraLocal;
        vec3 rd = normalize(vLocalPos - ro);

        vec2 hitTop = gIntersectSphere(ro, rd, R_TOP);
        float tStart = max(0.0, hitTop.x);
        float tEnd = hitTop.y;
        if (tEnd <= tStart) discard;

        // Occlude cleanly behind Ganymede's icy sphere.
        vec2 hitCore = gIntersectSphere(ro, rd, R_CORE);
        bool hitsCore = (hitCore.y > 0.0 && hitCore.x < tEnd);
        if (hitsCore) {
          tEnd = min(tEnd, max(0.0, hitCore.x));
        }
        if (tEnd <= tStart) discard;

        // Keep 100% of raymarch steps inside the [R_BASE, R_TOP] exospheric shell.
        vec2 hitBase = gIntersectSphere(ro, rd, R_BASE);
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

        float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
        float ds = totalLen / float(STEPS);
        // Compress tangent limb path length strongly so Ganymede's tenuous exosphere does not
        // form a bright full-planet ring around its horizon; keeps glow localized to the ovals.
        float rawPath = totalLen / (R_TOP - R_BASE);
        float dsWeight = (rawPath / (1.0 + 0.72 * rawPath)) / float(STEPS);
        // Gentle extra restraint for rays passing completely off the icy limb.
        float offLimbAtten = hitsCore ? 1.0 : 0.42;

        float t = uActivityTime;
        float boost = (1.08 + 0.50 * clamp(uActivityEvent, 0.0, 1.0)) * uAuroraStrength;

        // Misty sapphire-cyan -> cobalt-indigo -> tenuous upper violet oxygen palette + beaded pearls.
        vec3 mistyCyan   = vec3(0.26, 0.80, 1.00);
        vec3 electricBlu = vec3(0.20, 0.52, 1.00);
        vec3 upperIndigo = vec3(0.36, 0.28, 0.94);
        vec3 violetHaze  = vec3(0.66, 0.24, 0.88);
        vec3 beadCore    = vec3(0.74, 0.95, 1.00);

        vec3 accum = vec3(0.0);

        for (int i = 0; i < STEPS; i++) {
          float s = (float(i) + jitter) * ds;
          float rayT = s < lenA ? (segA0 + s) : (segB0 + (s - lenA));
          vec3 p = ro + rd * rayT;
          float r = length(p);
          float h = clamp((r - R_BASE) / (R_TOP - R_BASE), 0.0, 1.0);
          if (h <= 0.001 || h >= 0.999) continue;

          vec3 d = p / r;
          float sinLat = clamp(dot(d, axis), -1.0, 1.0);
          float cosLat = sqrt(max(1.0 - sinLat * sinLat, 1e-5));
          // Gentle dipole L-shell flaring for Ganymede's intrinsic dipole field.
          float cosFoot = clamp(cosLat * sqrt(R_BASE / r), 0.0, 1.0);
          float footLatDeg = degrees(acos(cosFoot));
          float hemi = sinLat >= 0.0 ? 1.0 : -1.0;

          float az = atan(dot(d, uDipoleB), dot(d, uDipoleA));

          // Smooth oval undulation (no overlapping sharp multi-layer waves).
          float ovalCenter = ${OVAL_LATITUDE_DEG.toFixed(1)}
            + 2.6 * cos(az - 0.55)
            + 1.8 * sin(2.0 * az + uAuroraPhase * 0.5 + hemi * 0.9)
            + 0.9 * sin(3.0 * az - t * 0.14 * hemi);
          float relLat = footLatDeg - ovalCenter;
          if (abs(relLat) > 15.5) continue;

          // Broad, cloud-like diffuse plasma belt (distinctly mistier & softer than Earth's curtains,
          // yet cleanly bounded to the real ~35-52 deg ovals).
          float beltSigma = 3.4 + 3.4 * pow(h, 0.85);
          float beltMask = exp(-pow(relLat / beltSigma, 2.0));
          float outerHaze = exp(-pow(relLat / (6.4 + 3.2 * h), 2.0));
          if (beltMask + outerHaze * 0.25 < 0.01) continue;

          // Slow billowing exospheric plasma mist (no sharp vertical curtain needles).
          vec3 ringCoord = vec3(cos(az), sin(az), hemi * 0.70);
          float cloudA = gFbm(ringCoord * 2.6 + vec3(t * 0.030, -t * 0.024, h * 0.55));
          float cloudB = gFbm(ringCoord * 5.8 + vec3(-t * 0.058, t * 0.045, h * 0.85 + 1.9));
          float mistMod = 0.26 + 0.74 * smoothstep(0.22, 0.82, cloudA * 0.58 + cloudB * 0.42);

          // Juno UVS-inspired irregular "beaded bright spots" softly pulsing inside the diffuse belt.
          // Noise-driven clusters prevent mechanical periodic dot spacing while preserving local highlights.
          float beadWarp = (gFbm(ringCoord * 2.8 + vec3(0.0, t * 0.04, 3.1)) - 0.5) * 1.35;
          vec3 beadCoord = vec3(cos(az + beadWarp * 0.45), sin(az + beadWarp * 0.45), hemi * 0.72);
          float beadClusterA = smoothstep(0.50, 0.84, gFbm(beadCoord * 4.6 + vec3(t * 0.045, -t * 0.036, h * 0.25 + 1.7)));
          float beadClusterB = smoothstep(0.54, 0.86, gFbm(beadCoord * 8.2 + vec3(-t * 0.055, t * 0.042, h * 0.35 + 5.1)));
          float beadPulse = 0.68 + 0.32 * sin(t * 0.32 + az * 2.0 + beadWarp * 2.4 + hemi * 1.3);
          float beadLat = exp(-pow((relLat - beadWarp * 1.6) / (2.5 + 2.4 * h), 2.0));
          float beadSpot = clamp((pow(beadClusterA, 1.35) * 0.95 + pow(beadClusterB, 1.65) * 0.85) * beadPulse, 0.0, 1.35)
            * beadLat;

          // Soft misty vertical profile: gradual bottom rise dissolving smoothly into space.
          float lowerRise = smoothstep(0.0, 0.26, h);
          float diffuseVert = lowerRise * exp(-h * 1.95) * (1.0 - smoothstep(0.54, 1.0, h));
          float beadVert = smoothstep(0.0, 0.20, h) * exp(-pow((h - 0.22) / 0.22, 2.0)) * (1.0 - smoothstep(0.62, 1.0, h));

          // Asymmetric Jovian plasma-sheet brightness sectors.
          float sectorArc = 0.44
            + 0.40 * pow(0.5 + 0.5 * cos(az - 0.7 - 0.35 * sin(uAuroraPhase)), 1.4)
            + 0.26 * pow(0.5 + 0.5 * cos(az + 2.2 + 0.25 * cos(uAuroraPhase)), 1.8);

          // High readability on dark icy nightside; gently restrained over sunlit craters.
          float sunCos = dot(d, sunDir);
          float nightBoost = mix(1.75, 0.24, smoothstep(-0.14, 0.38, sunCos));

          // Color grading: electric sapphire-cyan belt transitioning smoothly into indigo-violet haze,
          // with beaded bright spots lifting toward luminous ice-cyan pearls.
          vec3 col = mix(mistyCyan, electricBlu, smoothstep(0.08, 0.34, h));
          col = mix(col, upperIndigo, smoothstep(0.28, 0.62, h));
          col = mix(col, violetHaze, smoothstep(0.48, 0.90, h) * 0.90);

          vec3 hazeCol = mix(electricBlu, violetHaze, smoothstep(0.22, 0.85, h) * 0.80);

          float diffuseDensity = beltMask * diffuseVert * mistMod * 0.92;
          float hazeDensity = outerHaze * diffuseVert * (0.35 + 0.65 * mistMod) * 0.16;
          float beadDensity = beadSpot * beadVert * 2.45;

          vec3 sampleCol = col * diffuseDensity + hazeCol * hazeDensity + mix(mistyCyan, beadCore, 0.72) * beadDensity;
          accum += sampleCol * sectorArc * nightBoost * boost * offLimbAtten * dsWeight;
        }

        // Smooth HDR plasma roll-off keeps bright beaded knots luminous without harsh edge clipping.
        vec3 radiance = 1.0 - exp(-accum * 1.10);
        float alpha = clamp(max(radiance.r, max(radiance.g, radiance.b)), 0.0, 0.92);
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
    new THREE.SphereGeometry(GANYMEDE_AURORA_TOP_R, 64, 48),
    curtainMaterial,
  );
  curtains.name = 'ganymede-aurora-curtains';
  curtains.frustumCulled = false;
  curtains.renderOrder = 5;
  curtains.raycast = () => {};

  const invModel = new THREE.Matrix4();
  const insideLimitSq = (GANYMEDE_AURORA_TOP_R * 1.03) ** 2;
  curtains.onBeforeRender = (_renderer, _scene, camera) => {
    invModel.copy(curtains.matrixWorld).invert();
    uniforms.uCameraLocal.value.copy(camera.position).applyMatrix4(invModel);
    const inside = uniforms.uCameraLocal.value.lengthSq() < insideLimitSq;
    curtainMaterial.side = inside ? THREE.BackSide : THREE.FrontSide;
    curtainMaterial.depthTest = !inside;
  };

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
