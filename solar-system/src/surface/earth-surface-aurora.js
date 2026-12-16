import * as THREE from 'three';

// Volumetric sky-dome Arctic aurora renderer for Tromsø (69.65°N / 18.96°E).
// Driven by real solar altitude (strictly gated off during daylight, blooming across
// astronomical twilight and polar night). Substorm drapery folds and Kp intensity
// are educational visual reconstructions — real auroral substorms depend on solar
// wind IMF Bz and cannot be ephemeris-predicted.

export function createEarthSurfaceAurora({ scene, reducedMotion = false }) {
  const uniforms = {
    uTime: { value: 0 },
    uSunAlt: { value: -30 },
    uEclipse: { value: 1 },
    uStrength: { value: 0.96 },
    uReducedMotion: { value: reducedMotion ? 1 : 0 },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uSunAlt;
      uniform float uEclipse;
      uniform float uStrength;
      uniform float uReducedMotion;
      varying vec3 vDir;

      float hash21(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 34.5);
        return fract(p.x * p.y);
      }
      float vnoise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
          mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }
      float fbm(vec2 p) {
        float v = 0.0, a = 0.54;
        mat2 rot = mat2(0.8, -0.6, 0.6, 0.8);
        for (int i = 0; i < 4; i++) {
          v += a * vnoise(p);
          p = rot * p * 2.04 + vec2(5.1, -3.7);
          a *= 0.48;
        }
        return v;
      }

      vec2 evalRibbon(vec2 p, float fi, float offsetY, float freq, float width, float phase, float t) {
        float arch = offsetY
          + 0.48 * sin(p.x * freq + phase + t * 0.14)
          + 0.26 * cos(p.x * (freq * 1.75) - t * 0.19 + phase * 1.3);
        float fold = (fbm(vec2(p.x * 0.55 + t * 0.08 + phase, p.y * 0.28 + 2.1)) - 0.5) * 1.15;
        float dist = p.y - (arch + fold);
        float distScale = 1.0 + 0.14 * length(p);
        float sheetW = width * distScale * (0.52 + 1.45 * fi * fi);
        float sheet = exp(-pow(dist / sheetW, 2.0));
        float core = exp(-pow(dist / max(sheetW * 0.34, 0.06), 2.0));

        // Magnetic-field-aligned vertical rays streaming upward along Earth's high-latitude dip angle (~78°).
        float rayCoord = p.x * 4.4 + fold * 3.6 - t * 0.26 + phase * 2.5;
        float r1 = 0.42 + 0.58 * vnoise(vec2(rayCoord, p.y * 0.38 + 1.7));
        float r2 = 0.55 + 0.45 * sin(rayCoord * 2.6 + vnoise(vec2(rayCoord * 0.42, 3.3)) * 4.8);
        float shimmer = 0.72 + 0.28 * sin(t * 0.95 + p.x * 2.4 + phase * 4.0);
        return vec2(sheet * 0.72 + core * 0.65, r1 * r2 * shimmer);
      }

      void main() {
        vec3 d = normalize(vDir);
        if (d.y <= 0.015) discard;

        // Strictly gate to night & twilight (zero emission during daylight unless total solar eclipse).
        float nightGate = 1.0 - smoothstep(-10.0, -1.5, uSunAlt);
        float eclipseGate = smoothstep(0.06, 0.0, uEclipse) * 0.65;
        float visibility = max(nightGate, eclipseGate) * uStrength;
        if (visibility <= 0.004) discard;

        float t = mix(uTime, 2.4, uReducedMotion);
        float horizonFade = smoothstep(0.02, 0.13, d.y);

        // Local ENU: +X east, +Y zenith, -Z north. Sweep glowing auroral arcs from WNW across North to ENE.
        vec2 planeXZ = vec2(d.x * 0.96 + d.z * 0.28, -d.z * 0.96 + d.x * 0.28);
        float dither = (hash21(gl_FragCoord.xy) - 0.5) * (1.0 / 22.0);

        vec3 accum = vec3(0.0);
        const int STEPS = 22;
        for (int i = 0; i < STEPS; i++) {
          float fi = clamp((float(i) + 0.5) / float(STEPS) + dither, 0.0, 1.0);
          // 100 km lower green boundary -> 320 km upper oxygen-red canopy.
          float h = mix(0.85, 2.55, fi);
          vec2 p = planeXZ * (h / max(d.y, 0.14));

          // 3 sweeping curtains spanning northern horizon (+14°..+30°), mid-sky (+26°..+48°), and overhead crown.
          vec2 c1 = evalRibbon(p, fi, 3.35, 0.42, 0.34, 0.4, t);
          vec2 c2 = evalRibbon(p, fi, 2.05, 0.52, 0.28, 2.3, t * 0.85);
          vec2 c3 = evalRibbon(p, fi, 0.85, 0.64, 0.24, 4.5, t * 1.12);

          float density = c1.x * c1.y * 1.25 + c2.x * c2.y * 0.95 + c3.x * c3.y * 0.72;

          // Physical vertical emission spectrum:
          // - 95-110 km: brief violet-pink N2+ lower edge on brightest substorm cores
          // - 105-180 km: dominant 557.7 nm atomic oxygen emerald green
          // - 200-320 km: diffuse 630.0 nm atomic oxygen crimson-red & soft violet crown
          float altEnv = smoothstep(0.0, 0.14, fi) * pow(1.0 - fi, 0.88);
          float pinkRim = exp(-pow((fi - 0.08) / 0.06, 2.0)) * smoothstep(0.28, 0.80, density);
          float greenBand = exp(-pow((fi - 0.25) / 0.26, 2.0));
          float redTop = smoothstep(0.32, 0.78, fi) * (1.0 - smoothstep(0.82, 1.0, fi));

          vec3 col =
            vec3(0.14, 0.98, 0.52) * greenBand * 1.35 +
            vec3(0.82, 0.18, 0.38) * redTop * 0.72 +
            vec3(0.72, 0.24, 0.84) * pinkRim * 0.58;

          accum += col * density * altEnv * (1.0 / float(STEPS));
        }

        // Soft skyward glow and anti-clipping shoulder
        vec3 color = accum * 3.4 * horizonFade * visibility;
        color = color / (1.0 + color * 0.45);
        float alpha = clamp(max(color.r, max(color.g, color.b)) * 1.25, 0.0, 0.95);
        if (alpha <= 0.002) discard;
        gl_FragColor = vec4(color, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
    side: THREE.BackSide,
    toneMapped: false,
  });

  const mesh = new THREE.Mesh(new THREE.SphereGeometry(420, 64, 32), material);
  mesh.name = 'Earth Surface Aurora';
  mesh.renderOrder = 14;
  scene.add(mesh);

  return {
    mesh,
    update({ hours = 0, sunAlt = -30, eclipse = 1 } = {}) {
      uniforms.uTime.value = hours * 0.9;
      uniforms.uSunAlt.value = sunAlt;
      uniforms.uEclipse.value = eclipse;
      const visible = sunAlt < -1.0 || eclipse < 0.06;
      mesh.visible = visible;
    },
    dispose() {
      scene.remove(mesh);
      mesh.geometry.dispose();
      material.dispose();
    },
  };
}
