// Display atmosphere for Venus's Venera 13 landing site (East of Phoebe Regio).
//
// Physical & observational grounding:
// - 92-bar CO2 atmosphere beneath an unbroken 20-km-thick sulfuric acid cloud deck
//   (48-68 km, visible optical depth tau ~ 30). Stars, planets, and the solar disk are
//   completely obscured at ALL times of day and night (always opaque, opacity = 1.0).
// - Blue light is almost entirely extinguished before reaching the ground, leaving a
//   luminous saffron-ochre / incandescent amber overcast dome with broad, soft solar
//   brightening and heavy cloud-base optical-depth undulations overhead.
// - Near-surface 92-bar CO2 has ~65x Earth surface density, producing thick molecular
//   Rayleigh fog that melts distant volcanic ridges into glowing amber mist.
// - Super-refraction & deep multiple scattering sustain a slow volcanic-amber twilight.

export const venusAtmosphereGLSL = /* glsl */ `
float venusSkyHash(vec2 p) {
  p = fract(p * vec2(141.3, 289.7));
  p += dot(p, p + 51.19);
  return fract(p.x * p.y);
}

float venusSkyNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(venusSkyHash(i), venusSkyHash(i + vec2(1.0, 0.0)), f.x),
    mix(venusSkyHash(i + vec2(0.0, 1.0)), venusSkyHash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

float venusOvercastDeck(vec2 p, float hours) {
  // Retrograde superrotation drifts the heavy sulfuric-acid cloud base overhead.
  vec2 q = p * vec2(0.62, 0.88) + vec2(-hours * 0.013, hours * 0.0022);
  float n1 = venusSkyNoise(q * 1.05);
  float n2 = venusSkyNoise(q * 2.35 + vec2(n1 * 1.45, -n1 * 0.95));
  float n3 = venusSkyNoise(q * 4.9 + vec2(5.2, -3.8));
  return n1 * 0.56 + n2 * 0.30 + n3 * 0.14;
}

vec3 venusSkyColour(vec3 direction, vec3 solarDirection, float solarAltitude, float eclipse, vec3 wind) {
  float up = max(direction.y, 0.0);
  float alignment = max(0.0, dot(direction, solarDirection));
  vec2 horizDir = normalize(vec2(direction.x, direction.z) + vec2(1e-5, 0.0));
  vec2 sunHoriz = normalize(vec2(solarDirection.x, solarDirection.z) + vec2(1e-5, 0.0));
  float sunAzimuth = max(0.0, dot(horizDir, sunHoriz));

  float day = smoothstep(-3.0, 22.0, solarAltitude);
  float highSun = smoothstep(10.0, 52.0, solarAltitude);
  float twilight = smoothstep(-12.5, -1.0, solarAltitude) * (1.0 - smoothstep(4.0, 24.0, solarAltitude));
  float deepTwilight = smoothstep(-15.5, -5.5, solarAltitude) * (1.0 - smoothstep(-1.5, 9.0, solarAltitude));
  float lightScale = mix(0.35, 1.0, clamp(eclipse, 0.0, 1.0));

  float horizon = exp(-up * 1.95);
  float denseFloor = exp(-up * 6.5);

  // 1. Venera 13 daytime saffron-ochre overcast dome (brighter, yellower & heavier than Titan).
  vec3 zenithDay = mix(vec3(0.24, 0.135, 0.028), vec3(0.46, 0.285, 0.072), highSun);
  vec3 horizonDay = mix(vec3(0.56, 0.33, 0.092), vec3(0.78, 0.52, 0.175), highSun);
  vec3 sky = mix(zenithDay, horizonDay, pow(horizon, 0.85)) * day;

  // 2. Ultra-broad diffused solar luminance patch through 20 km of sulfuric acid clouds.
  float diffuseSun = pow(alignment, 2.0) * 0.26 + pow(alignment, 5.5) * 0.14;
  vec3 sunGlowCol = mix(vec3(0.84, 0.48, 0.12), vec3(1.0, 0.72, 0.26), highSun);
  sky += sunGlowCol * diffuseSun * (0.24 * twilight + 0.94 * day);

  // 3. Super-refracted volcanic-amber to dark-crimson twilight.
  vec3 twZenith = vec3(0.055, 0.024, 0.008);
  vec3 twHorizon = mix(vec3(0.28, 0.105, 0.026), vec3(0.44, 0.185, 0.048), pow(sunAzimuth, 1.25));
  sky += mix(twZenith, twHorizon, pow(horizon, 0.9)) * twilight * 0.94;
  sky += vec3(0.16, 0.050, 0.015) * denseFloor * (0.45 + 0.55 * pow(sunAzimuth, 1.5)) * deepTwilight;

  // 4. Opaque 92-bar night sky: dark volcanic charcoal-sepia (never opens to stars).
  vec3 nightDeck = mix(vec3(0.008, 0.0045, 0.002), vec3(0.018, 0.009, 0.004), horizon);
  sky += nightDeck * (1.0 - day * 0.88);

  // 5. Heavy sulfuric-acid overcast cloud-base undulations overhead (never breaks clear).
  if (direction.y > 0.005) {
    vec2 deckCoord = direction.xz / (up + 0.30) * 0.88;
    float deck = mix(venusOvercastDeck(deckCoord, wind.x), venusOvercastDeck(deckCoord, wind.y), wind.z);
    float deckMask = smoothstep(0.01, 0.24, up);
    float lit = smoothstep(-10.0, 4.0, solarAltitude);
    sky *= 1.0 + (deck - 0.5) * 0.24 * deckMask * lit;
  }

  sky = max(sky * lightScale, vec3(0.002, 0.001, 0.0005));
  return sky / (1.0 + sky * 0.42);
}

vec3 venusLightTint(float solarAltitude, float brightness) {
  vec3 night = mix(vec3(0.84, 0.66, 0.46), vec3(1.0), smoothstep(0.02, 0.26, brightness));
  float dusk = smoothstep(-11.0, 3.0, solarAltitude) * (1.0 - smoothstep(4.0, 26.0, solarAltitude));
  return night * mix(vec3(1.04, 0.96, 0.80), vec3(1.16, 0.84, 0.52), dusk * 0.52);
}

// Strong 92-bar molecular Rayleigh & aerosol fog gated by actual skyline proximity
// in SurfaceView so distant basalt ridges melt smoothly into amber mist without
// streaking foreground rock slabs.
float venusHorizonHazeFactor(vec3 direction, float solarAltitude) {
  float lit = smoothstep(-11.0, 6.0, solarAltitude);
  return smoothstep(-0.06, 0.04, direction.y) * lit * 0.44;
}
`;
