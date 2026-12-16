uniform sampler2D uScene;
uniform sampler2D uEddies;
uniform vec2 uPsfSigma;
uniform float uExposure;
uniform float uEhtPol;
uniform float uAspect;
uniform int uPass;
in vec2 vUv;
out vec4 outColor;

// Exact 6-stop EHT afmhot amber-gold-orange false-color brightness temperature scale (sRGB).
// Matches `ehtAmberColormap` in `src/simulation/advanced-views.ts`.
vec3 ehtAmberColormap(float t) {
  float x = clamp(t, 0., 1.);
  vec3 c0 = vec3(0.000, 0.000, 0.000);
  vec3 c1 = vec3(0.240, 0.025, 0.004);
  vec3 c2 = vec3(0.660, 0.175, 0.012);
  vec3 c3 = vec3(0.955, 0.505, 0.065);
  vec3 c4 = vec3(1.000, 0.820, 0.360);
  vec3 c5 = vec3(1.000, 0.975, 0.890);
  if (x < 0.18) return mix(c0, c1, x / 0.18);
  if (x < 0.42) return mix(c1, c2, (x - 0.18) / 0.24);
  if (x < 0.68) return mix(c2, c3, (x - 0.42) / 0.26);
  if (x < 0.88) return mix(c3, c4, (x - 0.68) / 0.20);
  return mix(c4, c5, (x - 0.88) / 0.12);
}

vec4 unpackStokes(vec4 tex) {
  float I = max(0., tex.r);
  float Q = (tex.g * 2. - 1.) * I;
  float U = (tex.b * 2. - 1.) * I;
  return vec4(I, Q, U, max(0., tex.a));
}

vec4 packStokes(vec4 stokes) {
  float I = max(0., stokes.x);
  float invI = I > 1e-5 ? 1. / I : 0.;
  return vec4(
    I,
    0.5 + 0.5 * clamp(stokes.y * invI, -1., 1.),
    0.5 + 0.5 * clamp(stokes.z * invI, -1., 1.),
    clamp(stokes.w, 0., 4.)
  );
}

vec4 blur1D(vec2 dir, float sigma) {
  if (sigma <= 0.0001) return unpackStokes(texture(uScene, vUv));
  vec4 acc = vec4(0.);
  float wSum = 0.;
  // 15-tap symmetric Gaussian spanning [-2.8 sigma, +2.8 sigma].
  for (int i = -7; i <= 7; i++) {
    float u = float(i) * 0.4; // in units of sigma
    float w = exp(-0.5 * u * u);
    vec2 uv = clamp(vUv + dir * (u * sigma), vec2(0.0005), vec2(0.9995));
    acc += unpackStokes(texture(uScene, uv)) * w;
    wSum += w;
  }
  return acc / max(wSum, 1e-5);
}

void main() {
  if (uPass == 0) {
    vec4 hBlur = blur1D(vec2(1., 0.), uPsfSigma.x);
    outColor = packStokes(hBlur);
    return;
  }

  vec4 stokes = blur1D(vec2(0., 1.), uPsfSigma.y);
  float I = stokes.x * uExposure;
  float Q = stokes.y * uExposure;
  float U = stokes.z * uExposure;
  float probeLum = stokes.w;

  // Synchrotron brightness-temperature power-law compression (matches advanced-views.ts).
  float compressed = I / (1. + 0.32 * I);
  float tb = clamp(pow(max(0., compressed * 0.85), 0.65), 0., 1.);
  vec3 color = ehtAmberColormap(tb);

  if (uEhtPol > 0.5) {
    float P = length(vec2(Q, U));
    float polFrac = I > 1e-4 ? clamp(P / I, 0., 1.) : 0.;
    float polVis = smoothstep(0.08, 0.34, tb) * smoothstep(0.015, 0.14, P);
    if (polVis > 0.002) {
      float chi = 0.5 * atan(U, Q);
      vec2 evpaDir = vec2(cos(chi), sin(chi));

      // 1) Short-step Line Integral Convolution (LIC) swirled streamlines (EHT 2021 style).
      vec2 aspectUv = vec2(vUv.x * uAspect, vUv.y);
      vec2 stepVec = evpaDir * 0.0042;
      float lic = 0.;
      for (int k = -4; k <= 4; k++) {
        vec2 sampleP = (aspectUv + stepVec * float(k)) * 7.8;
        lic += texture(uEddies, sampleP).r;
      }
      lic /= 9.;
      float streak = smoothstep(0.45, 0.64, lic);
      vec3 swirlTint = mix(vec3(1.0, 0.88, 0.64), vec3(1.0, 0.98, 0.92), tb);
      color = mix(color, mix(color * 1.18, swirlTint, 0.52), streak * polVis * 0.58);

      // 2) Crisp EVPA orientation ticks on an isotropic screen grid.
      vec2 grid = aspectUv * 32.0;
      vec2 cell = fract(grid) - 0.5;
      float along = dot(cell, evpaDir);
      float perp = abs(dot(cell, vec2(-evpaDir.y, evpaDir.x)));
      float halfLen = mix(0.18, 0.37, polFrac);
      float tickMask = smoothstep(0.068, 0.022, perp) * smoothstep(halfLen + 0.04, halfLen - 0.02, abs(along));
      color = mix(color, vec3(1.0, 0.97, 0.90), tickMask * polVis * 0.72);
    }
  }

  if (probeLum > 0.001) {
    float p = clamp(probeLum / (1. + 0.5 * probeLum), 0., 1.);
    color = mix(color, vec3(0.45, 0.92, 1.0), p * 0.85);
  }

  outColor = vec4(clamp(color, 0., 1.), 1.);
}
