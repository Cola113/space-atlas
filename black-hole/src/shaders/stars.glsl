uniform sampler2D uStars;
uniform float uStarIntensity;
uniform float uStarLod;

vec3 starBackground(vec3 direction, float beamLod) {
  vec2 uv = vec2(atan(direction.z, direction.x) / 6.28318530718 + 0.721,
                 asin(clamp(direction.y, -1.0, 1.0)) / 3.14159265359 + 0.5);
  // An explicit angular footprint gives reproducible filtering across framebuffer changes.
  // GPU-selected implicit/coarse derivatives can differ by a few quantization levels.
  // This is finite-area sky sampling, not point-source beam filtering at the critical curve.
  float polarFootprint = -0.5 * log2(max(0.04, 1.0-direction.y*direction.y));
  float lod = clamp(max(uStarLod, beamLod) + polarFootprint, 0.0, 7.0);
  vec3 sky = textureLod(uStars, uv, lod).rgb;
  // Resolve the faint, synthetic dust lane in sky coordinates. Its clouds
  // bend with the stars and stay stationary when simulation time advances.
  vec2 q = uv * vec2(3.,1.5);
  vec4 clouds = textureLod(uEddies, q, max(0., lod - 2.)) - .5;
  vec4 dust = textureLod(uEddies, (q + .045 * clouds.rg) * 3., max(0., lod - .4)) - .5;
  float structure = clamp(.90 + 1.28 * clouds.r + .75 * clouds.a + .56 * dust.r + .55 * dust.a,.15,1.95);
  float fog = mix(1.55,structure,smoothstep(.0005,.006,sky.g));
  vec3 faint = min(sky,vec3(.021));
  return ((sky-faint) * 1.82 + faint * vec3(1.11,1.47,2.18) * fog) * uStarIntensity;
}
