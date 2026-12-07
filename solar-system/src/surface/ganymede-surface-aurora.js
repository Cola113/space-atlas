import * as THREE from 'three';
import { ganymedeAuroraState } from '../ganymede-aurora.js';

// Volumetric sky-dome aurora renderer for Ganymede's surface view.
// Phase and rocking amplitude share ganymedeAuroraState(date) (9.925 h System III
// magnetospheric rocking) so orbital and surface views stay synchronized.
// Real emission peaks in far-UV (135.6 nm O I) and ultra-faint visible oxygen lines;
// visible sapphire-cyan and upper crimson-violet curtains are labeled educational enhancements.

export function createGanymedeSurfaceAurora({ scene, reducedMotion = false }) {
  const uniforms = {
    uPhase: { value: 0 },
    uRockRad: { value: 0 },
    uStrength: { value: 0.92 },
    uTime: { value: 0 },
    uSunAlt: { value: 12 },
    uEclipse: { value: 1 },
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
      uniform float uPhase;
      uniform float uRockRad;
      uniform float uStrength;
      uniform float uTime;
      uniform float uSunAlt;
      uniform float uEclipse;
      uniform float uReducedMotion;
      varying vec3 vDir;

      float aHash(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 34.5);
        return fract(p.x * p.y);
      }
      float aNoise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(aHash(i), aHash(i + vec2(1.0, 0.0)), f.x),
          mix(aHash(i + vec2(0.0, 1.0)), aHash(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }
      float aFbm(vec2 p) {
        float v = 0.0, a = 0.54;
        mat2 r = mat2(0.8, -0.6, 0.6, 0.8);
        for (int i = 0; i < 4; i++) {
          v += a * aNoise(p);
          p = r * p * 2.03 + vec2(7.3, -4.1);
          a *= 0.48;
        }
        return v;
      }

      // Evaluate a single sinuous magnetic curtain ribbon projected onto altitude plane p (XZ).
      // Returns vec2(sheetIntensity, rayIntensity) so lower edges stay sharp and upper rays fan smoothly.
      vec2 evalCurtain(vec2 p, float fi, float offsetY, float freq, float width, float phaseShift, float t) {
        // Gentle S-curve arch sweeping WNW -> ENE across the eastern/northern sky above Jupiter.
        float arch = offsetY
          + 0.38 * sin(p.x * freq + phaseShift)
          + 0.22 * cos(p.x * (freq * 1.95) - t * 0.14 + phaseShift * 0.7);
        // Domain-warped curtain folds (coherent across altitude fi so vertical rays stay aligned!).
        float fold = (aFbm(vec2(p.x * 0.72 + t * 0.06 + phaseShift, p.y * 0.35 + 1.4)) - 0.5) * 0.95;
        float dist = p.y - (arch + fold);

        // Sharp curtain sheet at bottom, softly flaring outward with altitude along B-field lines.
        float sheetW = width * (0.55 + 1.25 * fi * fi);
        float sheet = exp(-pow(dist / sheetW, 2.0));
        // Secondary thinner core filament for crisp luminous lower border.
        float core = exp(-pow(dist / max(sheetW * 0.38, 0.05), 2.0));

        // High-frequency magnetic field-aligned vertical rays (independent of fi except gentle taper!).
        float rayCoord = p.x * 4.8 + fold * 3.4 - t * 0.18 + phaseShift * 2.0;
        float rayFine = 0.40 + 0.60 * aNoise(vec2(rayCoord, p.y * 0.5 + 3.1));
        float rayMicro = 0.55 + 0.45 * sin(rayCoord * 2.7 + aNoise(vec2(rayCoord * 0.5, 2.0)) * 5.0);
        // Juno UVS beaded plasma arcs drifting along the oval.
        float bead = pow(clamp(aNoise(vec2(p.x * 1.35 - t * 0.11 + phaseShift, 5.2)), 0.0, 1.0), 2.0);
        float rays = rayFine * rayMicro * (0.65 + 0.85 * bead);

        return vec2(sheet * 0.70 + core * 0.55, rays);
      }

      void main() {
        vec3 d = normalize(vDir);
        if (d.y <= 0.012) discard;

        // Local ENU: +X east (heading 90° = Jupiter), +Y zenith, -Z north.
        // Rotate horizontal plane slightly so curtains arch gracefully across the initial heading ~86° view
        // as well as sweeping overhead toward north-northeast.
        float t = mix(uTime, 1.8, uReducedMotion);
        float horizonFade = smoothstep(0.015, 0.13, d.y);
        float rockShift = uRockRad * 1.8;

        // Align local curtain coordinates: uAxis runs roughly NNE-SSW (across the eastern viewing window),
        // vAxis runs roughly E-W (depth into the eastern sky above Jupiter).
        vec2 rotXZ = vec2(
          d.z * 0.92 + d.x * 0.38,
          -d.x * 0.92 + d.z * 0.38
        );

        // Subtle pixel hash dither along slice parameter to completely eliminate any visible altitude strata.
        float dither = (aHash(gl_FragCoord.xy) - 0.5) * (1.0 / 20.0);

        vec3 accum = vec3(0.0);
        const int STEPS = 20;
        for (int i = 0; i < STEPS; i++) {
          float fi = clamp((float(i) + 0.5) / float(STEPS) + dither, 0.0, 1.0);
          float h = mix(0.76, 2.55, fi);
          vec2 p = rotXZ * (h / max(d.y, 0.11));

          float radial = length(p);
          float distFade = exp(-radial * radial * 0.016);
          if (distFade < 0.008) continue;

          // Primary bright folded curtain arching right above Galileo escarpment & Jupiter (v ~ -2.2.. -1.2).
          vec2 c1 = evalCurtain(p, fi, -1.85 + rockShift * 0.65, 0.58, 0.28, uPhase * 0.45 + 0.6, t);
          // Secondary high overhead curtain ribbon (v ~ -0.35, visible when panning up and sweeping overhead).
          vec2 c2 = evalCurtain(p, fi, -0.32 + rockShift * 0.90, 0.48, 0.34, -uPhase * 0.38 + 2.3, t * 0.85);
          // Distant faint northern arc for multi-ribbon depth.
          vec2 c3 = evalCurtain(p, fi, -3.55 + rockShift * 0.45, 0.44, 0.38, uPhase * 0.3 + 4.1, t * 0.7);

          // Authentic auroral vertical emission profile: crisp bright lower edge -> long feathery upper rays.
          float lowerEdge = smoothstep(0.0, 0.16, fi) * exp(-max(fi - 0.16, 0.0) * 1.95);
          float upperTail = smoothstep(0.06, 0.28, fi) * pow(1.0 - fi, 1.25);
          float vertWeight = lowerEdge * 0.95 + upperTail * 0.72;

          float density = (c1.x * c1.y * 1.28 + c2.x * c2.y * 0.82 + c3.x * c3.y * 0.52) * vertWeight * distFade;

          // Ganymede oxygen/UV-enhanced palette:
          // luminous electric aqua-cyan bottom fringe -> sapphire blue body -> magenta-violet upper curtain tips.
          vec3 baseCol = vec3(0.08, 0.94, 1.00);
          vec3 midCol = vec3(0.22, 0.56, 1.00);
          vec3 highCol = vec3(0.84, 0.24, 0.92);
          vec3 sliceCol = fi < 0.36
            ? mix(baseCol, midCol, smoothstep(0.04, 0.36, fi))
            : mix(midCol, highCol, smoothstep(0.36, 0.90, fi));

          accum += sliceCol * density * (2.65 / float(STEPS));
        }

        // Vacuum exosphere: zero daytime Rayleigh washout, so curtains glow vividly against pitch-black sky
        // and bloom even richer at twilight, night, or during a Jupiter solar eclipse.
        float solarGlare = smoothstep(6.0, 46.0, uSunAlt) * uEclipse;
        float visibility = mix(1.48, 1.05, solarGlare) * uStrength * horizonFade;
        vec3 radiance = 1.0 - exp(-accum * visibility * 2.55);
        // Subtle saturation lift so delicate mid-tones stay vivid sapphire/violet rather than gray.
        float luma = dot(radiance, vec3(0.299, 0.587, 0.114));
        radiance = mix(vec3(luma), radiance, 1.24);
        radiance = max(radiance, vec3(0.0));

        float alpha = clamp(max(radiance.r, max(radiance.g, radiance.b)), 0.0, 0.88);
        if (alpha < 0.002) discard;

        gl_FragColor = vec4(radiance, alpha);
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
    side: THREE.BackSide,
  });

  const dome = new THREE.Mesh(new THREE.SphereGeometry(1720, 64, 36), material);
  dome.name = 'sky-ganymede-aurora';
  dome.frustumCulled = false;
  dome.renderOrder = 11;
  scene.add(dome);

  return {
    dome,
    update({ date, hours, sunAlt, eclipse }) {
      const state = ganymedeAuroraState(date);
      uniforms.uPhase.value = state.phase;
      uniforms.uRockRad.value = state.rockRad;
      uniforms.uStrength.value = state.strength;
      uniforms.uTime.value = hours;
      uniforms.uSunAlt.value = sunAlt;
      uniforms.uEclipse.value = eclipse;
    },
  };
}
