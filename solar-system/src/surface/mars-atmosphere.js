// Display atmosphere for Martian landing skies (Gediz Vallis & Phoenix Vastitas Borealis).
//
// Physical & observational grounding:
// - Daytime Martian sky is dominated by micron-scale iron-oxide dust (~1.5 um) which absorbs
//   blue light at wide scattering angles and produces a warm butterscotch / salmon dome.
// - Near sunrise and sunset (solar altitude roughly -5 to +14 deg), long dust airmass reddens
//   the wide sky while stronger narrow-angle blue Mie forward scattering creates Mars's signature
//   cool cyan-blue glow around the Sun ("Martian blue sunset / sunrise").
// - High-altitude suspended dust and 35-55 km water/CO2-ice cirrus clouds sustain a long, luminous
//   twilight well after geometric sunset (down to ~-13 deg solar altitude).
// - All computations run in linear colour space so the renderer applies sRGB conversion once.
// - This is a physically inspired display model rather than full multi-scattering radiative transfer.

export const marsAtmosphereGLSL = /* glsl */ `
float marsSkyHash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float marsSkyNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(marsSkyHash(i), marsSkyHash(i + vec2(1.0, 0.0)), f.x),
    mix(marsSkyHash(i + vec2(0.0, 1.0)), marsSkyHash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

float marsSkyFbm(vec2 p) {
  float v = 0.54 * marsSkyNoise(p);
  v += 0.28 * marsSkyNoise(p * 2.07 + vec2(11.3, 4.7));
  v += 0.13 * marsSkyNoise(p * 4.19 + vec2(-6.1, 9.8));
  v += 0.05 * marsSkyNoise(p * 8.31 + vec2(3.4, -7.2));
  return v;
}

float marsCirrusSample(vec2 p, float hours) {
  vec2 drift = vec2(hours * 0.011, hours * 0.0028);
  vec2 q = p * vec2(0.85, 1.85) + drift;
  float warp = marsSkyFbm(q * 0.65 + vec2(2.4, -1.7));
  float streaks = marsSkyFbm(q * vec2(1.4, 2.8) + vec2(warp * 1.45, -warp * 0.75));
  float fine = marsSkyFbm(q * vec2(3.6, 5.2) + vec2(-warp * 0.9, warp * 1.1));
  return smoothstep(0.55, 0.87, streaks * 0.72 + fine * 0.28);
}

vec3 marsSkyColour(vec3 direction, vec3 solarDirection, float solarAltitude, float eclipse, vec3 wind) {
  float up = max(direction.y, 0.0);
  float alignment = max(0.0, dot(direction, solarDirection));
  vec2 horizDir = normalize(vec2(direction.x, direction.z) + vec2(1e-5, 0.0));
  vec2 sunHoriz = normalize(vec2(solarDirection.x, solarDirection.z) + vec2(1e-5, 0.0));
  float sunAzimuthAlign = max(0.0, dot(horizDir, sunHoriz));

  // Separate solar-altitude regimes so sunrise, sunset, and long dusty twilight do not collapse
  // when direct ground irradiance nears zero at the horizon.
  float day = smoothstep(-3.0, 16.0, solarAltitude);
  float highSun = smoothstep(8.0, 34.0, solarAltitude);
  float twilight = smoothstep(-13.5, -1.5, solarAltitude) * (1.0 - smoothstep(4.0, 21.0, solarAltitude));
  float deepTwilight = smoothstep(-15.0, -5.5, solarAltitude) * (1.0 - smoothstep(-1.5, 8.0, solarAltitude));
  // Signature blue forward-scattering window peaks right near the horizon (-4 to +12 deg).
  float blueWindow = smoothstep(-6.5, 1.0, solarAltitude) * (1.0 - smoothstep(5.5, 22.0, solarAltitude));
  float lightScale = mix(0.42, 1.0, clamp(eclipse, 0.0, 1.0));

  // Kasten-like optical path gradient toward the dusty horizon.
  float horizon = exp(-up * 3.8);
  float lowBand = exp(-up * 10.5);

  // 1. Daytime butterscotch / salmon iron-oxide dust dome (clear, luminous, never muddy grey).
  vec3 zenithDay = mix(vec3(0.11, 0.062, 0.044), vec3(0.24, 0.138, 0.084), highSun);
  vec3 horizonDay = mix(vec3(0.48, 0.24, 0.13), vec3(0.70, 0.42, 0.255), highSun);
  vec3 sky = mix(zenithDay, horizonDay, pow(horizon, 0.85)) * day;

  // Wide daytime forward dust scatter softens the solar hemisphere.
  float wideDustGlow = pow(alignment, 4.5) * 0.20 + pow(alignment, 18.0) * 0.13;
  sky += vec3(0.78, 0.50, 0.31) * wideDustGlow * day * (0.45 + 0.55 * highSun);

  // 2. Reddened wide-angle twilight sky & anti-solar dusky rose-ochre belt.
  vec3 twilightZenith = vec3(0.032, 0.022, 0.036);
  vec3 twilightHorizon = mix(vec3(0.36, 0.125, 0.068), vec3(0.48, 0.19, 0.105), pow(sunAzimuthAlign, 1.6));
  vec3 twilightDome = mix(twilightZenith, twilightHorizon, pow(horizon, 0.92)) * twilight * 0.92;
  // Subtle deep-twilight dust arch lingering near the sunset horizon after geometric sunset.
  vec3 afterglow = vec3(0.26, 0.095, 0.062) * lowBand * (0.35 + 0.65 * pow(sunAzimuthAlign, 2.2)) * deepTwilight;
  sky += twilightDome + afterglow;

  // 3. Signature Martian blue sunrise/sunset (narrow-angle blue Mie forward scattering).
  // Carve warm ochre inside the forward-scatter cone and apply a controlled radiance budget so the
  // blue glow stays saturated, luminous, and glacial rather than clipping into flat white.
  float blueConeWide = pow(alignment, 7.5) * (0.45 + 0.55 * exp(-up * 2.4));
  float blueConeMid = pow(alignment, 28.0);
  float blueConeCore = pow(alignment, 130.0);
  float blueHorizonLift = pow(sunAzimuthAlign, 3.4) * exp(-up * 5.2) * (0.45 + 0.55 * blueWindow);
  float blueCarve = clamp((blueConeWide * 0.78 + blueConeMid * 0.65 + blueHorizonLift * 0.34) * blueWindow, 0.0, 0.84);
  sky *= mix(vec3(1.0), vec3(0.32, 0.64, 1.08), blueCarve);

  vec3 blueMieWide = vec3(0.10, 0.24, 0.44) * blueConeWide * (0.14 * day + 0.66 * blueWindow);
  vec3 blueMieMid  = vec3(0.18, 0.38, 0.62) * blueConeMid * (0.10 * day + 0.52 * blueWindow);
  vec3 blueMieCore = vec3(0.36, 0.54, 0.74) * blueConeCore * (0.14 * day + 0.42 * blueWindow);
  vec3 blueTwilightRim = vec3(0.09, 0.21, 0.38) * blueHorizonLift * (0.42 * blueWindow + 0.36 * deepTwilight);
  sky += blueMieWide + blueMieMid + blueMieCore + blueTwilightRim;

  // 4. High-altitude Martian water/CO2-ice cirrus & luminous twilight clouds (schematic).
  if (direction.y > 0.015) {
    float cloudMask = smoothstep(0.02, 0.14, up) * (1.0 - smoothstep(0.68, 0.96, up));
    // Perspective plane projection at ~45 km altitude so clouds compress realistically near horizon.
    vec2 cloudCoord = direction.xz / (up + 0.17) * 1.15;
    float c = mix(marsCirrusSample(cloudCoord, wind.x), marsCirrusSample(cloudCoord, wind.y), wind.z);
    float cloudLit = smoothstep(-10.5, -2.5, solarAltitude);
    // Clouds catch icy blue-pearl light near the solar azimuth and delicate rose-apricot overhead.
    vec3 cloudDayCol = mix(vec3(0.76, 0.62, 0.50), vec3(0.76, 0.84, 0.94), 0.32 + 0.45 * pow(alignment, 3.0));
    vec3 cloudTwilightCol = mix(
      vec3(0.46, 0.24, 0.22),
      vec3(0.48, 0.68, 0.90),
      clamp(pow(sunAzimuthAlign, 2.0) * 0.75 + pow(alignment, 4.0) * 0.45, 0.0, 1.0)
    );
    vec3 cloudCol = mix(cloudDayCol, cloudTwilightCol, clamp(twilight * 0.95 + deepTwilight * 0.85, 0.0, 1.0));
    float cloudVis = c * cloudMask * cloudLit * mix(0.22, 0.44, clamp(twilight + deepTwilight * 0.8, 0.0, 1.0));
    sky += cloudCol * cloudVis;
  }

  // Subtle floor fade below geometric horizon + gentle highlight shoulder so blue sunrise never clips white.
  float belowFade = smoothstep(-0.14, 0.0, direction.y);
  sky = max(sky * lightScale * belowFade, vec3(0.0));
  return sky / (1.0 + sky * 0.46);
}

// Surface illumination tint for Martian panoramas: preserves natural Curiosity / Phoenix rock tones
// by day while infusing subtle cool-blue / warm-ochre grazing twilight near sunrise and sunset.
vec3 marsLightTint(float solarAltitude, float brightness) {
  vec3 night = mix(vec3(0.62, 0.72, 0.92), vec3(1.0), smoothstep(0.02, 0.24, brightness));
  float dusk = smoothstep(-10.5, 0.5, solarAltitude) * (1.0 - smoothstep(1.5, 16.0, solarAltitude));
  // Subtle salmon-amber warming with a gentle cool lift at deep twilight.
  float deepCool = smoothstep(-12.0, -4.0, solarAltitude) * (1.0 - smoothstep(-3.0, 3.0, solarAltitude));
  vec3 tint = mix(vec3(1.0), vec3(1.08, 0.86, 0.78), dusk * 0.42);
  tint = mix(tint, vec3(0.82, 0.88, 1.04), deepCool * 0.48);
  return night * tint;
}

// Delicate near-horizon atmospheric dust perspective blended only along distant Martian ridges
// (never washes out foreground rocks or rover tracks).
float marsHorizonHazeFactor(vec3 direction, float solarAltitude) {
  float ridgeBand = exp(-pow(max(direction.y - 0.03, 0.0) * 11.5, 2.0)) * smoothstep(-0.075, 0.015, direction.y);
  float lit = smoothstep(-10.0, 4.0, solarAltitude);
  return ridgeBand * lit * 0.20;
}
`;
