// Display atmosphere for Titan's Huygens landing region.
//
// Physical & observational grounding:
// - Titan's 1.45-bar N2/CH4 atmosphere carries thick organic tholin haze (~500 km deep,
//   visible optical depth tau ~ 2.5-3.5) that absorbs blue photons high aloft and bathes
//   the surface in deep burnt-sienna zenith grading to luminous honey-amber horizon mist.
// - Neither Saturn nor stars are visible through the opaque visible-light haze; the Sun
//   appears only as a wide, soft multi-scattered golden brightening patch.
// - Large scale height (~40 km) sustains a long dusky copper-amber twilight down to ~-16 deg.
// - High-altitude methane stratiform haze streaks drift slowly overhead (schematic).
// - Works in linear colour space with soft roll-off for NoToneMapping output.

export const titanAtmosphereGLSL = /* glsl */ `
float titanSkyHash(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.53);
  return fract(p.x * p.y);
}

float titanSkyNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(titanSkyHash(i), titanSkyHash(i + vec2(1.0, 0.0)), f.x),
    mix(titanSkyHash(i + vec2(0.0, 1.0)), titanSkyHash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

float titanHazeBands(vec2 p, float hours) {
  vec2 q = p * vec2(0.75, 1.45) + vec2(hours * 0.0085, hours * 0.0018);
  float n1 = titanSkyNoise(q * 1.15);
  float n2 = titanSkyNoise(q * 2.45 + vec2(n1 * 1.3, -n1 * 0.8));
  float n3 = titanSkyNoise(q * 5.2 + vec2(-3.1, 4.7));
  return n1 * 0.52 + n2 * 0.33 + n3 * 0.15;
}

vec3 titanSkyColour(vec3 direction, vec3 solarDirection, float solarAltitude, float eclipse, vec3 wind) {
  float up = max(direction.y, 0.0);
  float alignment = max(0.0, dot(direction, solarDirection));
  vec2 horizDir = normalize(vec2(direction.x, direction.z) + vec2(1e-5, 0.0));
  vec2 sunHoriz = normalize(vec2(solarDirection.x, solarDirection.z) + vec2(1e-5, 0.0));
  float sunAzimuth = max(0.0, dot(horizDir, sunHoriz));

  float day = smoothstep(-4.0, 18.0, solarAltitude);
  float highSun = smoothstep(8.0, 38.0, solarAltitude);
  float twilight = smoothstep(-16.5, -2.0, solarAltitude) * (1.0 - smoothstep(4.0, 22.0, solarAltitude));
  float deepTwilight = smoothstep(-19.0, -7.0, solarAltitude) * (1.0 - smoothstep(-2.0, 9.0, solarAltitude));
  float lightScale = mix(0.28, 1.0, clamp(eclipse, 0.0, 1.0));

  float horizon = exp(-up * 2.95);
  float lowMist = exp(-up * 8.5);

  // 1. Huygens daytime deep burnt-sienna zenith -> luminous honey-tangerine horizon haze.
  vec3 zenithDay = mix(vec3(0.11, 0.038, 0.008), vec3(0.24, 0.095, 0.022), highSun);
  vec3 horizonDay = mix(vec3(0.46, 0.21, 0.055), vec3(0.68, 0.36, 0.115), highSun);
  vec3 sky = mix(zenithDay, horizonDay, pow(horizon, 0.86)) * day;

  // 2. Soft, broad multi-scattered solar glow through optical depth tau ~ 3 haze (never a crisp disk).
  float sunPatchWide = pow(alignment, 3.2) * 0.22 + pow(alignment, 10.5) * 0.24 + pow(alignment, 26.0) * 0.12;
  vec3 sunPatchCol = mix(vec3(0.76, 0.34, 0.08), vec3(0.96, 0.58, 0.20), highSun);
  sky += sunPatchCol * sunPatchWide * (0.28 * twilight + 0.92 * day);

  // 3. Long amber-copper twilight sustained by Titan's 40 km scale height.
  vec3 twZenith = vec3(0.042, 0.015, 0.006);
  vec3 twHorizon = mix(vec3(0.22, 0.072, 0.018), vec3(0.38, 0.145, 0.038), pow(sunAzimuth, 1.4));
  sky += mix(twZenith, twHorizon, pow(horizon, 0.9)) * twilight * 0.95;
  sky += vec3(0.14, 0.042, 0.014) * lowMist * (0.4 + 0.6 * pow(sunAzimuth, 1.8)) * deepTwilight;

  // 4. Faint night floor (opaque tholin sky never opens to stars).
  vec3 nightOvercast = mix(vec3(0.007, 0.003, 0.0015), vec3(0.016, 0.007, 0.003), horizon);
  sky += nightOvercast * (1.0 - day * 0.85);

  // 5. Subtle drifting methane stratiform haze bands overhead (~25 km deck, schematic).
  if (direction.y > 0.01) {
    vec2 cloudCoord = direction.xz / (up + 0.24) * 0.95;
    float bands = mix(titanHazeBands(cloudCoord, wind.x), titanHazeBands(cloudCoord, wind.y), wind.z);
    float bandMask = smoothstep(0.02, 0.22, up) * (1.0 - smoothstep(0.74, 0.98, up));
    float lit = smoothstep(-12.0, 2.0, solarAltitude);
    float modVal = (bands - 0.5) * 0.26 * bandMask * lit;
    sky *= 1.0 + modVal;
    sky += vec3(0.16, 0.075, 0.022) * max(0.0, bands - 0.58) * bandMask * lit * (0.35 + 0.65 * pow(alignment, 2.0));
  }

  sky = max(sky * lightScale, vec3(0.002, 0.001, 0.0005));
  return sky / (1.0 + sky * 0.40);
}

vec3 titanLightTint(float solarAltitude, float brightness) {
  vec3 night = mix(vec3(0.76, 0.58, 0.44), vec3(1.0), smoothstep(0.02, 0.26, brightness));
  float dusk = smoothstep(-14.0, 2.0, solarAltitude) * (1.0 - smoothstep(3.0, 22.0, solarAltitude));
  return night * mix(vec3(1.03, 0.94, 0.82), vec3(1.14, 0.78, 0.54), dusk * 0.55);
}

float titanHorizonHazeFactor(vec3 direction, float solarAltitude) {
  float lit = smoothstep(-14.0, 5.0, solarAltitude);
  return smoothstep(-0.06, 0.04, direction.y) * lit * 0.36;
}
`;
