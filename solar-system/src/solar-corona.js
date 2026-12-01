import * as THREE from 'three';
import simplexSource from 'glsl-noise/simplex/3d.glsl?raw';

const simplex = simplexSource.replace('#pragma glslify: export(snoise)', '');

/**
 * Multi-layered solar corona:
 * 1) Tight inner chromospheric / transition-region rim hugging the solar limb.
 * 2) Camera-facing radial K/F-corona billboard with polar-aligned helmet streamers,
 *    solar-cycle anisotropy, and overview distance radiance boost.
 */
export function createSolarCorona({ radius = 4.5, activityTime, activityEvent, solarFilter, solarCycle }) {
  const group = new THREE.Group();
  group.name = 'solar-corona-group';

  const uActivityTime = activityTime || { value: 0 };
  const uActivityEvent = activityEvent || { value: 0 };
  const uSolarFilter = solarFilter || { value: 0 };
  const uSolarCycle = solarCycle || { value: 0.5 };
  const uActivityEnabled = { value: 1 };
  const uLimbRadius = { value: 1.02 };
  const uPlaneScale = { value: 1.0 };
  const uOverviewBoost = { value: 0 };
  const uPole2D = { value: new THREE.Vector2(0, 1) };

  // Layer 1: Inner chromospheric / inner-corona limb rim (hugging 1.00 .. 1.062 R_sun,
  // strictly inside the minimum camera distance so max zoom never penetrates the BackSide shell).
  const rimRadius = 1.062;
  const sinLimb = 1.0 / rimRadius;
  const cosLimb = Math.sqrt(Math.max(0.01, 1.0 - sinLimb * sinLimb));
  const uRimProximity = { value: 1.0 };
  const rimMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uSolarFilter,
      uActivityEvent,
      uRimProximity,
    },
    vertexShader: /* glsl */ `
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uSolarFilter;
      uniform float uActivityEvent;
      uniform float uRimProximity;
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        float f = abs(dot(normalize(vN), normalize(vV)));
        float t = clamp(f / ${cosLimb.toFixed(5)}, 0.0, 1.0);
        float glow = pow(t, 2.8);
        vec3 contColor = mix(vec3(1.0, 0.28, 0.03), vec3(1.0, 0.74, 0.30), pow(t, 2.0));
        vec3 haColor = mix(vec3(0.95, 0.06, 0.05), vec3(1.0, 0.34, 0.24), pow(t, 1.8));
        vec3 color = mix(contColor, haColor, uSolarFilter);
        float alpha = glow * (0.34 + uSolarFilter * 0.22 + uActivityEvent * 0.08) * uRimProximity;
        if (alpha <= 0.001) discard;
        gl_FragColor = vec4(color, alpha);
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.BackSide,
    toneMapped: false,
  });
  const rimMesh = new THREE.Mesh(new THREE.SphereGeometry(rimRadius, 72, 48), rimMaterial);
  rimMesh.scale.setScalar(radius);
  rimMesh.raycast = () => {};
  group.add(rimMesh);

  // Layer 2: Camera-facing radial corona + polar-aligned streamers + overview starlight glow.
  const quadSpan = 9.6; // half-width = 4.8 R_sun
  const coronaMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uActivityTime,
      uActivityEvent,
      uActivityEnabled,
      uSolarFilter,
      uSolarCycle,
      uLimbRadius,
      uPlaneScale,
      uOverviewBoost,
      uPole2D,
    },
    vertexShader: /* glsl */ `
      varying vec2 vPlanePos;
      void main() {
        vPlanePos = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uActivityTime;
      uniform float uActivityEvent;
      uniform float uActivityEnabled;
      uniform float uSolarFilter;
      uniform float uSolarCycle;
      uniform float uLimbRadius;
      uniform float uPlaneScale;
      uniform float uOverviewBoost;
      uniform vec2 uPole2D;
      varying vec2 vPlanePos;
      ${simplex}

      void main() {
        float planeR = length(vPlanePos);
        float maxPlaneR = ${(quadSpan * 0.5).toFixed(2)};
        if (planeR >= maxPlaneR) discard;

        // Convert plane coordinates to true solar radii (R_sun), then normalize against
        // the true perspective silhouette limb so inner K-corona kisses the edge at every zoom.
        float r = planeR * uPlaneScale;
        float rNorm = r / max(uLimbRadius, 1.0);
        if (rNorm < 0.94) discard;
        float dist = max(rNorm - 1.0, 0.0);
        float limbMask = smoothstep(0.955, 1.008, rNorm);
        float outerCut = pow(max(1.0 - planeR / maxPlaneR, 0.0), 2.2);

        vec2 dir = vPlanePos / max(planeR, 1e-4);
        vec2 pole = normalize(uPole2D + vec2(0.0, 1e-5));
        vec2 eqAxis = vec2(pole.y, -pole.x);
        float sinLat = dot(dir, pole);
        float cosLat = dot(dir, eqAxis);
        float polarFactor = abs(sinLat);
        float eqFactor = 1.0 - polarFactor;

        // Schematic solar-cycle coronal morphology:
        // Near solar minimum -> pronounced equatorial helmet streamers + fine polar plumes.
        // Near solar maximum -> broader multi-latitude streamers all around the limb.
        float t = uActivityTime * uActivityEnabled;
        vec3 raySample = vec3(cosLat * 3.2, sinLat * 3.2, t * 0.045);
        float streamerLow = 0.5 + 0.5 * snoise(raySample - vec3(dir * dist * 0.42, 0.0));
        float streamerFine = 0.5 + 0.5 * snoise(vec3(cosLat * 9.5, sinLat * 9.5, t * 0.075) - vec3(dir * dist * 0.85, 0.0));
        float polarPlumes = pow(polarFactor, 3.2) * (0.5 + 0.5 * sin(atan(cosLat, sinLat) * 28.0 + streamerLow * 2.4));

        float cycleIso = mix(0.28, 0.92, clamp(uSolarCycle, 0.0, 1.0));
        float beltEnvelope = mix(pow(eqFactor, 1.65), 1.0, cycleIso);
        float streamerPattern = (0.48 + 0.52 * streamerLow) * (0.68 + 0.32 * streamerFine) * beltEnvelope
          + polarPlumes * (1.0 - cycleIso * 0.65) * 0.38;

        // Multi-scale physical-inspired falloff: soft inner K-corona + delicate streamers + wide F-corona veil.
        float innerGlow = exp(-dist * 9.5) * 0.34;
        float midStreamers = exp(-dist * (2.15 - uOverviewBoost * 0.70)) * (0.065 + 0.17 * streamerPattern);
        float outerVeil = exp(-dist * (0.82 - uOverviewBoost * 0.36)) * (0.022 + 0.068 * uOverviewBoost);
        float overviewCore = exp(-dist * (2.2 - uOverviewBoost * 0.7)) * 0.48 * uOverviewBoost;

        float intensity = (innerGlow + midStreamers + outerVeil + overviewCore) * limbMask * outerCut;
        intensity *= (1.0 + uActivityEvent * 0.14 * exp(-dist * 3.0));

        // Color progression: warm golden-amber inner transition -> pearly warm-white outer corona.
        vec3 innerCont = vec3(1.0, 0.64, 0.22);
        vec3 midCont = vec3(1.0, 0.82, 0.56);
        vec3 outerCont = vec3(0.95, 0.88, 0.78);
        vec3 contColor = mix(innerCont, midCont, smoothstep(0.0, 0.38, dist));
        contColor = mix(contColor, outerCont, smoothstep(0.35, 1.65, dist));

        vec3 innerHa = vec3(1.0, 0.14, 0.10);
        vec3 outerHa = vec3(0.95, 0.32, 0.26);
        vec3 haColor = mix(innerHa, outerHa, smoothstep(0.0, 0.85, dist));

        vec3 color = mix(contColor, haColor, uSolarFilter * exp(-dist * 1.1));
        float alpha = clamp(intensity, 0.0, 0.90);
        if (alpha <= 0.001) discard;
        gl_FragColor = vec4(color, alpha);
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    toneMapped: false,
  });

  const coronaPlane = new THREE.Mesh(new THREE.PlaneGeometry(quadSpan, quadSpan), coronaMaterial);
  coronaPlane.scale.setScalar(radius);
  coronaPlane.renderOrder = 2;
  coronaPlane.raycast = () => {};
  group.add(coronaPlane);

  const camRight = new THREE.Vector3();
  const camUp = new THREE.Vector3();
  const worldPole = new THREE.Vector3();
  const sunWorld = new THREE.Vector3();

  function update({ camera, sunBody, isOverview = false, solarCycleValue = 0.5, activityEnabled = true }) {
    if (!camera || !sunBody) return;
    coronaPlane.quaternion.copy(camera.quaternion);
    sunBody.root.getWorldPosition(sunWorld);
    const dist = camera.position.distanceTo(sunWorld);
    const r = sunBody.radius || radius;
    const ratio = r / Math.max(dist, r * 1.02);
    // Apparent silhouette radius projected onto the billboard plane through Sun center.
    uLimbRadius.value = 1.0 / Math.sqrt(Math.max(0.04, 1.0 - ratio * ratio));
    // Fade the BackSide rim shell smoothly if the camera ever approaches extreme close-up.
    uRimProximity.value = THREE.MathUtils.smoothstep(dist / r, 1.10, 1.38);

    // Gently boost starlight radiance in Solar System overview without washing out close-up detail.
    const distBoost = THREE.MathUtils.smoothstep(dist, r * 7.5, r * 28.0);
    uOverviewBoost.value = isOverview ? Math.max(0.55, distBoost) : distBoost * 0.45;
    // Scale billboard modestly in wide Solar System overview so the central star shines clearly.
    const overviewScale = 1.0 + uOverviewBoost.value * 1.15;
    uPlaneScale.value = overviewScale;
    coronaPlane.scale.setScalar(r * overviewScale);

    // Project Sun's physical north pole onto the camera billboard plane so coronal streamers
    // align with the Sun's true ~7.25 deg obliquity.
    worldPole.set(0, 1, 0).applyQuaternion(sunBody.tilted.getWorldQuaternion(new THREE.Quaternion())).normalize();
    camRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
    camUp.set(0, 1, 0).applyQuaternion(camera.quaternion);
    const px = worldPole.dot(camRight);
    const py = worldPole.dot(camUp);
    const plen = Math.hypot(px, py);
    if (plen > 1e-4) uPole2D.value.set(px / plen, py / plen);
    else uPole2D.value.set(0, 1);

    uSolarCycle.value = solarCycleValue;
    uActivityEnabled.value = activityEnabled ? 1 : 0;
  }

  function dispose() {
    rimMesh.geometry.dispose();
    rimMaterial.dispose();
    coronaPlane.geometry.dispose();
    coronaMaterial.dispose();
  }

  return { group, update, dispose };
}

/**
 * Expanding eruptive plasma loop / CME flux-rope arch anchored to the active eruption axis.
 * Replaces the bare dot-cloud eruption with a twisted expanding plasma front that cools
 * from white-gold to fiery orange and crimson as it expands from 1.01 to ~2.25 R_sun.
 */
export function createSolarEruptionLoop({ activityTime, activityProgress, solarFilter }) {
  const group = new THREE.Group();
  const uEruptionBasis = { value: new THREE.Matrix3() };
  const uActivityTime = activityTime;
  const uActivityProgress = activityProgress;
  const uSolarFilter = solarFilter || { value: 0 };

  const vertexShader = /* glsl */ `
    uniform mat3 uEruptionBasis;
    uniform float uActivityTime;
    uniform float uActivityProgress;
    uniform float uSolarFilter;
    uniform float uStrandIndex;
    varying vec2 vUv;
    varying float vProgress;
    varying float vLimbFade;
    ${simplex}

    vec3 archPoint(float s, float progress, float strand) {
      float theta = s * 3.14159265;
      float arch = pow(max(sin(theta), 0.0), 0.72);
      // Rapid initial liftoff followed by smooth ballistic coronal expansion.
      float expand = smoothstep(0.0, 0.92, progress);
      float height = 0.04 + expand * (1.28 + strand * 0.14);
      float spread = (0.065 + expand * 0.24) * (1.0 + strand * 0.16);
      float twistPhase = s * 9.5 + strand * 2.1 - progress * 4.5;
      float helixAmp = arch * (0.018 + expand * 0.085);
      float foot = cos(theta) * spread;
      float binorm = sin(twistPhase) * helixAmp + strand * 0.025 * arch;
      float radial = 0.996 + height * arch + cos(twistPhase) * helixAmp * 0.45;
      vec3 localDir = normalize(vec3(0.0, 0.0, 1.0) + vec3(foot, binorm, 0.0));
      vec3 p = uEruptionBasis * (localDir * radial);
      float turb = snoise(p * 6.5 + vec3(uActivityTime * 0.35, strand * 3.1, progress * 2.2));
      p += normalize(p) * arch * turb * (0.02 + expand * 0.065);
      return p;
    }

    void main() {
      vUv = uv;
      float pVal = clamp(uActivityProgress, 0.0, 1.0);
      vProgress = pVal;
      vec3 pos = archPoint(uv.x, pVal, uStrandIndex);
      vec3 ahead = archPoint(min(1.0, uv.x + 0.015), pVal, uStrandIndex);
      vec3 behind = archPoint(max(0.0, uv.x - 0.015), pVal, uStrandIndex);
      vec3 tanDir = normalize(ahead - behind + vec3(1e-5, 0.0, 0.0));

      vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
      vec3 sunCenterView = (modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
      float sunR = length(modelMatrix[0].xyz);
      vec3 rayDir = normalize(mvPos.xyz);
      float proj = dot(sunCenterView, rayDir);
      float perp = length(sunCenterView - rayDir * proj) / max(sunR, 1e-5);
      float inFront = step(length(mvPos.xyz), length(sunCenterView));
      // Keep full intensity at the limb and in H-alpha, attenuate slightly over bright continuum center.
      vLimbFade = mix(1.0, mix(0.45, 1.0, smoothstep(0.82, 1.02, perp)), inFront * (1.0 - uSolarFilter * 0.65));

      vec2 viewTan = (modelViewMatrix * vec4(tanDir, 0.0)).xy;
      vec2 side = vec2(-viewTan.y, viewTan.x) / max(length(viewTan), 1e-4);
      float arch = pow(max(sin(uv.x * 3.14159265), 0.0), 0.6);
      float width = (0.045 + pVal * 0.175) * (0.35 + 0.65 * arch) * (1.0 - abs(uStrandIndex) * 0.18);
      vec2 offset = side * (uv.y - 0.5) * width * sunR;
      gl_Position = projectionMatrix * mvPos;
      gl_Position.xy += (projectionMatrix * vec4(offset, 0.0, 0.0)).xy;
    }
  `;

  const fragmentShader = /* glsl */ `
    uniform float uActivityTime;
    uniform float uActivityProgress;
    uniform float uSolarFilter;
    uniform float uStrandIndex;
    varying vec2 vUv;
    varying float vProgress;
    varying float vLimbFade;
    ${simplex}

    void main() {
      if (uActivityProgress < 0.0 || uActivityProgress > 1.0) discard;
      float across = (vUv.y - 0.5) * 2.0;
      float arch = sin(vUv.x * 3.14159265);
      vec3 np = vec3(vUv.x * 10.0 - uActivityTime * 0.55, across * 3.2, uStrandIndex * 4.3 + vProgress * 2.4);
      float billow = snoise(np) + 0.42 * snoise(np * 2.4 + 3.1);
      float strands = 0.5 + 0.5 * snoise(vec3(vUv.x * 24.0 - uActivityTime * 1.1, across * 11.0 + billow * 1.8, uStrandIndex));

      float core = exp(-pow((across - billow * 0.18) * 2.3, 2.0));
      float halo = exp(-pow(across * 1.25, 2.0)) * (0.35 + 0.65 * smoothstep(-0.3, 0.7, billow));
      float feet = smoothstep(0.0, 0.07, vUv.x) * (1.0 - smoothstep(0.93, 1.0, vUv.x));
      float edge = 1.0 - smoothstep(0.62, 1.0, abs(across));
      // Apex thins and shreds open into coronal plasma late in the CME expansion.
      float breakOpen = 1.0 - smoothstep(0.55, 0.98, vProgress) * pow(max(arch, 0.0), 1.8) * (0.45 + 0.55 * (1.0 - strands));
      float life = smoothstep(0.0, 0.09, vProgress) * (1.0 - smoothstep(0.72, 1.0, vProgress));

      // Plasma cools as it expands from incandescent white-gold -> fiery amber -> crimson.
      vec3 hotCore = mix(vec3(1.0, 0.92, 0.66), vec3(1.0, 0.55, 0.38), uSolarFilter);
      vec3 midPlasma = mix(vec3(1.0, 0.36, 0.05), vec3(1.0, 0.15, 0.14), uSolarFilter);
      vec3 coolOuter = mix(vec3(0.85, 0.09, 0.015), vec3(0.75, 0.04, 0.08), uSolarFilter);
      float heat = (1.0 - vProgress * 0.75) * (0.45 + 0.55 * core * strands);
      vec3 color = mix(coolOuter, midPlasma, smoothstep(0.08, 0.52, heat));
      color = mix(color, hotCore, smoothstep(0.52, 0.95, heat));

      float alpha = clamp((core * 0.85 + halo * 0.45) * (0.42 + 0.58 * strands) * feet * edge * breakOpen * life * vLimbFade, 0.0, 1.0);
      if (alpha <= 0.002) discard;
      gl_FragColor = vec4(color, alpha);
      #include <colorspace_fragment>
    }
  `;

  const segments = 72;
  const positions = [];
  const uvs = [];
  const indices = [];
  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    for (const side of [0, 1]) {
      positions.push(0, 0, 0);
      uvs.push(u, side);
    }
    if (i < segments) {
      const v = i * 2;
      indices.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
    }
  }
  const baseGeo = new THREE.BufferGeometry();
  baseGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  baseGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  baseGeo.setIndex(indices);

  const strandIndices = [0, -0.75, 0.8];
  const meshes = strandIndices.map((strandIndex) => {
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uEruptionBasis,
        uActivityTime,
        uActivityProgress,
        uSolarFilter,
        uStrandIndex: { value: strandIndex },
      },
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      forceSinglePass: true,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    const mesh = new THREE.Mesh(baseGeo, mat);
    mesh.frustumCulled = false;
    group.add(mesh);
    return mesh;
  });

  const axisVec = new THREE.Vector3(0.88, 0.32, 0.26).normalize();
  const northVec = new THREE.Vector3();
  const eastVec = new THREE.Vector3();
  const basisMat4 = new THREE.Matrix4();

  function setAxis(axis) {
    axisVec.copy(axis).normalize();
    northVec.set(0, 1, 0).addScaledVector(axisVec, -axisVec.y);
    if (northVec.lengthSq() < 1e-4) northVec.set(1, 0, 0).addScaledVector(axisVec, -axisVec.x);
    northVec.normalize();
    eastVec.crossVectors(northVec, axisVec).normalize();
    basisMat4.makeBasis(eastVec, northVec, axisVec);
    uEruptionBasis.value.setFromMatrix4(basisMat4);
  }

  setAxis(axisVec);

  return { group, setAxis, meshes };
}
