import * as THREE from 'three';

// Physically inspired surface cryogenic plumes for Enceladus (water-ice Mach-cone jets)
// and Triton (Voyager 2 vertical nitrogen geysers shearing downwind into laminar streaks).
// Placed behind the horizon dome (renderOrder 12 < dome 20) so foreground terrain ridges
// naturally occlude vent bases with zero hard billboard edges.

export const PLUME_NOISE_GLSL = /* glsl */ `
  float pHash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }
  float pNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(pHash(i), pHash(i + vec2(1.0, 0.0)), f.x),
      mix(pHash(i + vec2(0.0, 1.0)), pHash(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }
  float pFbm(vec2 p) {
    float v = 0.0, a = 0.52;
    mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
    for (int i = 0; i < 4; i++) {
      v += a * pNoise(p);
      p = rot * p * 2.06 + vec2(13.7, -9.2);
      a *= 0.50;
    }
    return v;
  }
  float hgPhase(float cosTheta, float g) {
    float g2 = g * g;
    return (1.0 - g2) / (4.0 * 3.14159265 * pow(max(1.0 + g2 - 2.0 * g * cosTheta, 0.08), 1.5));
  }
`;

// Build a curved cylindrical sky ribbon spanning azimuth [azMin, azMax] (degrees, 0=N, 90=E, 180=S)
// and elevation [altMin, altMax] (degrees) at given sky radius.
function createArcSheetGeometry(radius, azMinDeg, azMaxDeg, altMinDeg, altMaxDeg, segX = 64, segY = 48) {
  const geom = new THREE.BufferGeometry();
  const positions = [];
  const uvs = [];
  const indices = [];
  for (let iy = 0; iy <= segY; iy++) {
    const v = iy / segY;
    const alt = THREE.MathUtils.degToRad(THREE.MathUtils.lerp(altMinDeg, altMaxDeg, v));
    const cosAlt = Math.cos(alt);
    const sinAlt = Math.sin(alt);
    for (let ix = 0; ix <= segX; ix++) {
      const u = ix / segX;
      const az = THREE.MathUtils.degToRad(THREE.MathUtils.lerp(azMinDeg, azMaxDeg, u));
      // Surface ENU axes: +X east, +Y zenith, -Z north
      const x = radius * Math.sin(az) * cosAlt;
      const y = radius * sinAlt;
      const z = -radius * Math.cos(az) * cosAlt;
      positions.push(x, y, z);
      uvs.push(u, v);
    }
  }
  const row = segX + 1;
  for (let iy = 0; iy < segY; iy++) {
    for (let ix = 0; ix < segX; ix++) {
      const a = iy * row + ix;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  return geom;
}

function createEnceladusPlumeSystem({ reducedMotion }) {
  const group = new THREE.Group();
  group.name = 'sky-enceladus-plumes';
  const uniforms = {
    uTime: { value: 0 },
    uLight: { value: 1 },
    uSunDir: { value: new THREE.Vector3(0.4, 0.25, -0.88).normalize() },
    uEclipse: { value: 1 },
    uReducedMotion: { value: reducedMotion ? 1 : 0 },
  };

  // Multi-jet volumetric sheet anchored behind the southern tiger-stripe horizon (az ~148°..218°, alt -6°..44°).
  const sheetGeom = createArcSheetGeometry(940, 148, 218, -6, 44, 72, 56);
  const sheetMat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vDir;
      void main() {
        vUv = uv;
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uLight;
      uniform vec3 uSunDir;
      uniform float uEclipse;
      uniform float uReducedMotion;
      varying vec2 vUv;
      varying vec3 vDir;
      ${PLUME_NOISE_GLSL}

      void main() {
        float u = vUv.x;
        float v = vUv.y;
        // Edge window fades smoothly to zero so no sheet boundary is ever visible.
        float edgeX = smoothstep(0.0, 0.14, u) * (1.0 - smoothstep(0.86, 1.0, u));
        float baseFade = smoothstep(0.0, 0.09, v);
        float topFade = 1.0 - smoothstep(0.55, 1.0, v);
        if (edgeX * baseFade * topFade < 0.001) discard;

        float t = mix(uTime * 1.15, 3.2, uReducedMotion);
        // Five collimated Cassini-style supersonic tiger-stripe vents (center, tilt, width, power, height).
        float jetDensity = 0.0;
        float fineCore = 0.0;
        for (int i = 0; i < 5; i++) {
          float fi = float(i);
          float cx = 0.26 + fi * 0.118 + sin(fi * 2.13) * 0.022;
          float tilt = (fi - 2.0) * 0.055 + cos(fi * 1.7) * 0.025;
          float hScale = 0.72 + 0.28 * fract(sin(fi * 19.7 + 1.3) * 43.1);
          float y = v / hScale;
          if (y > 1.15) continue;
          float dx = u - (cx + tilt * y);
          // Supersonic Mach-cone expansion: tight collimated vent expanding linearly into vacuum fan.
          float wCore = 0.0055 + y * 0.030;
          float wHalo = 0.018 + y * 0.095;
          float core = exp(-pow(dx / wCore, 2.0));
          float halo = exp(-pow(dx / wHalo, 2.0));
          // Upward-streaming filamentous micro-jets (dual-phase Advection avoids wrap jump).
          float phaseA = fract(t * 0.22 + fi * 0.19);
          float phaseB = fract(phaseA + 0.5);
          float blend = abs(phaseA * 2.0 - 1.0);
          vec2 flowA = vec2(dx / max(wHalo, 0.02) * 2.8 + fi * 3.1, y * 5.2 - phaseA * 3.8);
          vec2 flowB = vec2(dx / max(wHalo, 0.02) * 2.8 + fi * 3.1, y * 5.2 - phaseB * 3.8);
          float wisps = mix(pFbm(flowA), pFbm(flowB), smoothstep(0.0, 1.0, blend));
          float streaks = 0.58 + 0.72 * pNoise(vec2(dx / max(wCore, 0.008) * 1.6 + fi * 5.3, y * 9.0 - t * 1.35));
          float falloff = (1.0 - smoothstep(0.18, 1.05, y)) * pow(max(1.0 - y * 0.72, 0.0), 1.35);
          float strength = (i == 2 || i == 1) ? 1.0 : 0.72;
          fineCore += core * streaks * (0.65 + 0.55 * wisps) * falloff * strength;
          jetDensity += (core * 0.62 + halo * 0.44) * (0.55 + 0.85 * wisps) * falloff * strength;
        }

        // Broad gossamer high-altitude ice-crystal veil connecting the jets.
        float veilDx = (u - 0.50) / (0.24 + v * 0.28);
        float veilNoise = pFbm(vec2(u * 4.5, v * 3.6 - t * 0.16));
        float veil = exp(-veilDx * veilDx) * (0.45 + 0.75 * veilNoise) * smoothstep(0.05, 0.25, v) * (1.0 - smoothstep(0.45, 1.0, v)) * 0.30;

        float total = (jetDensity * 0.58 + fineCore * 0.34 + veil) * edgeX * baseFade * topFade;
        if (total < 0.003) discard;

        // Mie scattering for micron-sized water-ice grains: pearly forward glint + crisp icy silver-blue side scatter.
        float cosTheta = dot(normalize(vDir), normalize(uSunDir));
        float forwardMie = clamp(hgPhase(cosTheta, 0.62) * 1.15, 0.0, 1.85);
        float sideScatter = 0.55 + 0.45 * clamp(cosTheta * 0.5 + 0.5, 0.0, 1.0);
        float scatterGain = mix(0.28, 1.0, uEclipse) * (sideScatter + forwardMie * 0.82);

        vec3 iceBase = vec3(0.76, 0.88, 0.99);
        vec3 iceCore = vec3(0.95, 0.98, 1.00);
        vec3 col = mix(iceBase, iceCore, clamp(fineCore * 0.7 + forwardMie * 0.35, 0.0, 1.0));
        // Subtle Saturnshine floor when in night/eclipse so the faint crystalline silhouette persists.
        float illum = max(0.06, uLight * scatterGain);
        float alpha = clamp(total * 0.52 * min(illum, 1.45), 0.0, 0.68);
        if (alpha < 0.002) discard;

        gl_FragColor = vec4(col * clamp(0.72 + 0.45 * illum, 0.35, 1.35), alpha);
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const sheet = new THREE.Mesh(sheetGeom, sheetMat);
  sheet.frustumCulled = false;
  sheet.renderOrder = 12;
  group.add(sheet);

  // Delicate glinting supersonic ice-crystal particle field drifting along the five Mach cones.
  const count = 380;
  const seeds = new Float32Array(count * 4); // ventIndex, spread, phaseOffset, size
  const dummyPos = new Float32Array(count * 3);
  let rng = 1337;
  const rand = () => { rng = (rng * 16807) % 2147483647; return (rng - 1) / 2147483646; };
  for (let i = 0; i < count; i++) {
    seeds[i * 4 + 0] = Math.floor(rand() * 5);
    seeds[i * 4 + 1] = (rand() - 0.5) * 2.0; // signed angular spread
    seeds[i * 4 + 2] = rand();               // initial cycle phase
    seeds[i * 4 + 3] = 0.6 + rand() * 1.4;   // crystal glint size
    dummyPos[i * 3 + 2] = 930;
  }
  const pGeom = new THREE.BufferGeometry();
  pGeom.setAttribute('position', new THREE.BufferAttribute(dummyPos, 3));
  pGeom.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
  const pMat = new THREE.ShaderMaterial({
    uniforms: { ...uniforms, uPixelRatio: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute vec4 aSeed;
      uniform float uTime;
      uniform float uReducedMotion;
      uniform float uPixelRatio;
      varying float vAlpha;
      varying vec3 vDir;
      void main() {
        float fi = aSeed.x;
        float spread = aSeed.y;
        float speed = 0.085 + 0.045 * fract(sin(fi * 17.3 + spread * 11.7) * 91.3);
        float t = mix(uTime * speed, 0.35, uReducedMotion);
        float life = fract(aSeed.z + t);
        float hScale = 0.72 + 0.28 * fract(sin(fi * 19.7 + 1.3) * 43.1);
        float yNorm = life * hScale;
        float cx = 0.26 + fi * 0.118 + sin(fi * 2.13) * 0.022;
        float tilt = (fi - 2.0) * 0.055 + cos(fi * 1.7) * 0.025;
        float coneW = 0.008 + yNorm * 0.068;
        float u = cx + tilt * yNorm + spread * coneW;
        float azDeg = mix(148.0, 218.0, u);
        float altDeg = mix(-4.0, 40.0, yNorm);
        float az = radians(azDeg);
        float alt = radians(altDeg);
        vec3 dir = vec3(sin(az) * cos(alt), sin(alt), -cos(az) * cos(alt));
        vDir = dir;
        float twinkle = 0.62 + 0.38 * sin(uTime * 3.4 + aSeed.z * 62.83 + fi * 5.0);
        vAlpha = smoothstep(0.0, 0.14, life) * (1.0 - smoothstep(0.55, 1.0, life)) * twinkle;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(dir * 930.0, 1.0);
        gl_PointSize = (1.6 + aSeed.w * 2.2) * (1.0 - 0.35 * life) * uPixelRatio;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uLight;
      uniform vec3 uSunDir;
      uniform float uEclipse;
      varying float vAlpha;
      varying vec3 vDir;
      void main() {
        float r = length(gl_PointCoord * 2.0 - 1.0);
        if (r >= 1.0) discard;
        float soft = exp(-r * r * 3.6) * (1.0 - r);
        float cosTheta = dot(normalize(vDir), normalize(uSunDir));
        float glint = 0.55 + 0.95 * pow(max(cosTheta, 0.0), 3.0);
        float a = vAlpha * soft * 0.42 * max(0.08, uLight * mix(0.3, 1.0, uEclipse) * glint);
        if (a < 0.002) discard;
        gl_FragColor = vec4(0.88, 0.95, 1.0, a);
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
  });
  const particles = new THREE.Points(pGeom, pMat);
  particles.frustumCulled = false;
  particles.renderOrder = 13;
  group.add(particles);

  return {
    group,
    update({ hours, light, sunDir, eclipse, pixelRatio }) {
      uniforms.uTime.value = hours;
      uniforms.uLight.value = light;
      uniforms.uSunDir.value.copy(sunDir);
      uniforms.uEclipse.value = eclipse;
      pMat.uniforms.uPixelRatio.value = pixelRatio;
    },
  };
}

function createTritonGeyserSystem({ reducedMotion }) {
  const group = new THREE.Group();
  group.name = 'sky-triton-geysers';
  const uniforms = {
    uTime: { value: 0 },
    uLight: { value: 1 },
    uSunDir: { value: new THREE.Vector3(0.4, 0.25, -0.88).normalize() },
    uEclipse: { value: 1 },
    uReducedMotion: { value: reducedMotion ? 1 : 0 },
  };

  // Voyager 2 style nitrogen geysers: vertical pressurized dark-dust/frost columns rising ~8 km
  // behind the southern horizon (az 155°..225°), bending sharply downwind at the tropopause
  // into long laminar dark-streaked & silver-rimmed horizontal plumes.
  const sheetGeom = createArcSheetGeometry(940, 152, 232, -4, 30, 80, 56);
  const sheetMat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vDir;
      void main() {
        vUv = uv;
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uLight;
      uniform vec3 uSunDir;
      uniform float uEclipse;
      uniform float uReducedMotion;
      varying vec2 vUv;
      varying vec3 vDir;
      ${PLUME_NOISE_GLSL}

      // Evaluate one organic Voyager-2 style nitrogen geyser along a SINGLE smooth C2 wind-sheared
      // streamline (no hard 90-degree L-joint): vertical column curves smoothly through the tropopause
      // shear bend with billowing convective crown, then trails into layered laminar downwind streaks.
      // Returns vec3(darkCoreDensity, silverRimDensity, diffuseMistDensity).
      vec3 evalGeyser(vec2 uv, float ventX, float kneeY, float tailLen, float scale, float t, float seed) {
        float bendR = 0.085 * scale;
        // 1. Curved ascending stalk: rises nearly vertically from ventX, leaning smoothly downwind (+u) into kneeY.
        float riseFrac = clamp(uv.y / max(kneeY, 0.05), 0.0, 1.35);
        float lean = bendR * 0.85 * pow(clamp(riseFrac, 0.0, 1.15), 2.8);
        float sway = 0.006 * sin(uv.y * 11.0 - t * 1.1 + seed) * clamp(riseFrac, 0.0, 1.0);
        float stalkX = ventX + lean + sway;
        float colDx = uv.x - stalkX;
        float colW = (0.007 + 0.020 * pow(clamp(riseFrac, 0.0, 1.1), 1.15)) * scale;
        float inStalkY = smoothstep(0.0, 0.06, uv.y) * (1.0 - smoothstep(kneeY - bendR * 0.72, kneeY + bendR * 0.28, uv.y));
        float stalkNoise = 0.58 + 0.64 * pFbm(vec2(colDx / max(colW, 0.005) * 1.3 + seed, uv.y * 10.5 - t * 1.05));
        float stalkCore = exp(-pow(colDx / (colW * 0.78), 2.0)) * inStalkY * stalkNoise;
        float stalkRim = exp(-pow((colDx - colW * 0.48) / (colW * 0.72), 2.0)) * inStalkY * stalkNoise;

        // 2. Smooth rounded tropopause shear arc + long laminar downwind plume:
        float sRaw = uv.x - (ventX + bendR * 0.46);
        float a = sRaw / max(tailLen, 0.08);
        float tailCore = 0.0;
        float tailRim = 0.0;
        float tailMist = 0.0;
        if (a > -0.05 && a < 1.18) {
          float ac = clamp(a, 0.0, 1.0);
          // Exact smooth C-infinity wind-shear bend rising gently into kneeY with zero left overhang!
          float bendTurn = 1.0 - exp(-max(sRaw + bendR * 0.16, 0.0) / (bendR * 1.35));
          float kneeCenterY = (kneeY - bendR * 0.85) + bendR * 0.85 * bendTurn;
          float waveY = 0.022 * sin(ac * 4.2 - t * 0.28 + seed) * (0.25 + ac) + 0.036 * pow(ac, 1.35);
          float centerY = kneeCenterY + waveY;

          // Subtle convective anvil puff right at the rounded elbow, then gently broadening & fraying downwind.
          float elbowPuff = exp(-pow((sRaw - bendR * 0.42) / (bendR * 0.95), 2.0)) * 0.014 * scale;
          float tailH = (0.018 + 0.056 * pow(ac, 0.85)) * scale + elbowPuff;
          float dy = uv.y - centerY;
          float wideMist = exp(-pow(dy / (tailH * 2.1), 2.0));

          float enterMask = smoothstep(-0.025, 0.09, a) * smoothstep(kneeY - bendR * 1.10, kneeY - bendR * 0.20, uv.y);
          float exitMask = 1.0 - smoothstep(0.42, 1.14, a);
          float alongMask = enterMask * exitMask;

          float driftA = fract(t * 0.12 + seed * 0.31);
          float driftB = fract(driftA + 0.5);
          float blend = smoothstep(0.0, 1.0, abs(driftA * 2.0 - 1.0));
          float wispA = pFbm(vec2(ac * 5.2 - driftA * 2.8 + seed, dy / max(tailH, 0.01) * 2.2));
          float wispB = pFbm(vec2(ac * 5.2 - driftB * 2.8 + seed, dy / max(tailH, 0.01) * 2.2));
          float wisp = mix(wispA, wispB, blend);
          float streaks = 0.55 + 0.45 * sin(dy / max(tailH, 0.01) * 5.5 + wisp * 3.8);

          // Darker organic-tholin dust spine inside lower plume; sunlit silver nitrogen-frost crest along top!
          float coreBand = exp(-pow((dy + tailH * 0.14) / (tailH * 0.62), 2.0));
          float upperRim = exp(-pow((dy - tailH * 0.42) / (tailH * 0.68), 2.0));
          tailCore = coreBand * alongMask * (0.45 + 0.78 * wisp) * streaks;
          tailRim = upperRim * alongMask * (0.42 + 0.82 * wisp);
          tailMist = wideMist * alongMask * (0.35 + 0.65 * wisp) * 0.32;
        }

        float stalkMist = exp(-pow(colDx / (colW * 2.1), 2.0)) * inStalkY * 0.28;
        // Soft probabilistic union eliminates any bright overlap knot at the rounded bend.
        float darkCore = clamp(1.0 - (1.0 - stalkCore * 0.85) * (1.0 - tailCore * 0.88), 0.0, 1.0);
        float silverRim = clamp(1.0 - (1.0 - stalkRim * 0.78) * (1.0 - tailRim * 0.82), 0.0, 1.0);
        float mist = clamp(stalkMist + tailMist, 0.0, 1.0);
        return vec3(darkCore, silverRim, mist);
      }

      void main() {
        float edgeX = smoothstep(0.0, 0.10, vUv.x) * (1.0 - smoothstep(0.90, 1.0, vUv.x));
        float edgeY = smoothstep(0.0, 0.06, vUv.y) * (1.0 - smoothstep(0.86, 1.0, vUv.y));
        float mask = edgeX * edgeY;
        if (mask < 0.001) discard;

        float t = mix(uTime * 1.0, 2.4, uReducedMotion);
        // Three staggered Voyager-2 nitrogen geysers at foreground, mid-distance, and far horizon.
        vec3 g1 = evalGeyser(vUv, 0.29, 0.48, 0.48, 1.02, t, 1.1);
        vec3 g2 = evalGeyser(vUv, 0.56, 0.34, 0.34, 0.74, t * 0.85, 4.7);
        vec3 g3 = evalGeyser(vUv, 0.16, 0.24, 0.24, 0.52, t * 0.75, 8.3);

        float darkDens = clamp((g1.x + g2.x * 0.78 + g3.x * 0.50) * mask, 0.0, 1.0);
        float rimDens = clamp((g1.y + g2.y * 0.78 + g3.y * 0.50) * mask, 0.0, 1.0);
        float mistDens = clamp((g1.z + g2.z * 0.72 + g3.z * 0.48) * mask, 0.0, 1.0);

        float cosTheta = dot(normalize(vDir), normalize(uSunDir));
        float forward = clamp(hgPhase(cosTheta, 0.52) * 0.9, 0.0, 1.35);
        float illum = max(0.05, uLight * mix(0.3, 1.0, uEclipse));

        // Dark organic-tholin dust core contrasted against pale frost-silver sunlit canopy rim.
        vec3 coreCol = vec3(0.24, 0.26, 0.30) * (0.40 + 0.55 * illum);
        vec3 rimCol = vec3(0.86, 0.91, 0.97) * clamp(0.58 + 0.62 * illum + 0.35 * forward, 0.28, 1.32);
        vec3 mistCol = vec3(0.68, 0.78, 0.88) * (0.42 + 0.48 * illum);

        float totalDens = clamp(darkDens * 0.68 + rimDens * 0.54 + mistDens * 0.42, 0.0, 0.74);
        if (totalDens < 0.003) discard;

        vec3 col = (coreCol * darkDens * 0.82 + rimCol * rimDens * 1.12 + mistCol * mistDens * 0.52)
          / max(darkDens * 0.82 + rimDens * 1.12 + mistDens * 0.52, 0.001);
        float alpha = clamp(totalDens * clamp(0.45 + 0.72 * illum, 0.22, 1.12), 0.0, 0.70);
        if (alpha < 0.003) discard;

        gl_FragColor = vec4(col, alpha);
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    side: THREE.DoubleSide,
  });
  const sheet = new THREE.Mesh(sheetGeom, sheetMat);
  sheet.frustumCulled = false;
  sheet.renderOrder = 12;
  group.add(sheet);

  // Subtle frost & dust motes rising vertically and shearing horizontally downwind along the primary geyser.
  const count = 220;
  const seeds = new Float32Array(count * 4);
  const dummyPos = new Float32Array(count * 3);
  let rng = 4242;
  const rand = () => { rng = (rng * 16807) % 2147483647; return (rng - 1) / 2147483646; };
  for (let i = 0; i < count; i++) {
    seeds[i * 4 + 0] = rand() < 0.68 ? 0 : 1; // primary vs secondary geyser
    seeds[i * 4 + 1] = (rand() - 0.5) * 2.0;
    seeds[i * 4 + 2] = rand();
    seeds[i * 4 + 3] = 0.6 + rand() * 1.3;
    dummyPos[i * 3 + 2] = 930;
  }
  const pGeom = new THREE.BufferGeometry();
  pGeom.setAttribute('position', new THREE.BufferAttribute(dummyPos, 3));
  pGeom.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
  const pMat = new THREE.ShaderMaterial({
    uniforms: { ...uniforms, uPixelRatio: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute vec4 aSeed;
      uniform float uTime;
      uniform float uReducedMotion;
      uniform float uPixelRatio;
      varying float vAlpha;
      void main() {
        float isSec = aSeed.x;
        float spread = aSeed.y;
        float t = mix(uTime * 0.07, 0.4, uReducedMotion);
        float life = fract(aSeed.z + t);
        float ventX = mix(0.29, 0.56, isSec);
        float kneeY = mix(0.48, 0.34, isSec);
        float tailLen = mix(0.48, 0.34, isSec);
        // Smooth C2 curved trajectory matching evalGeyser (no sharp 90° L-corner!)
        float bendP = smoothstep(0.20, 0.52, life);
        float climb = smoothstep(0.0, 0.46, life);
        float drift = smoothstep(0.26, 1.0, life);
        float u = ventX + 0.065 * pow(climb, 2.4) + pow(drift, 1.12) * tailLen + spread * mix(0.009, 0.022, bendP);
        float v = climb * kneeY + drift * 0.036 + spread * mix(0.008, 0.044, bendP);
        float az = radians(mix(152.0, 232.0, u));
        float alt = radians(mix(-4.0, 30.0, v));
        vec3 dir = vec3(sin(az) * cos(alt), sin(alt), -cos(az) * cos(alt));
        vAlpha = smoothstep(0.0, 0.12, life) * (1.0 - smoothstep(0.58, 1.0, life)) * mix(1.0, 0.65, isSec);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(dir * 930.0, 1.0);
        gl_PointSize = (1.5 + aSeed.w * 2.0) * uPixelRatio;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uLight;
      uniform float uEclipse;
      varying float vAlpha;
      void main() {
        float r = length(gl_PointCoord * 2.0 - 1.0);
        if (r >= 1.0) discard;
        float soft = exp(-r * r * 3.4) * (1.0 - r);
        float a = vAlpha * soft * 0.34 * max(0.08, uLight * mix(0.3, 1.0, uEclipse));
        if (a < 0.002) discard;
        gl_FragColor = vec4(0.84, 0.90, 0.96, a);
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
  });
  const particles = new THREE.Points(pGeom, pMat);
  particles.frustumCulled = false;
  particles.renderOrder = 13;
  group.add(particles);

  return {
    group,
    update({ hours, light, sunDir, eclipse, pixelRatio }) {
      uniforms.uTime.value = hours;
      uniforms.uLight.value = light;
      uniforms.uSunDir.value.copy(sunDir);
      uniforms.uEclipse.value = eclipse;
      pMat.uniforms.uPixelRatio.value = pixelRatio;
    },
  };
}

export function createSurfaceCryoPlumes({ site, scene, reducedMotion = false }) {
  const kind = site.plumeKind || (site.id === 'triton' ? 'triton' : 'enceladus');
  const system = kind === 'triton'
    ? createTritonGeyserSystem({ reducedMotion })
    : createEnceladusPlumeSystem({ reducedMotion });
  scene.add(system.group);
  return system;
}
