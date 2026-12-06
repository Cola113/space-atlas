// Display atmospheres for ultra-tenuous cryogenic nitrogen worlds: Pluto (~10 ubar)
// and Triton (~14 ubar).
//
// Physical & observational grounding:
// - Both worlds carry tenuous N2 atmospheres with delicate low-elevation icy-blue
//   aerosol hazes (Pluto: New Horizons layered blue tholin haze extending >150 km;
//   Triton: Voyager 2 thin low nitrogen haze and discrete condensation streaks).
// - Rendered with AdditiveBlending so the pinpoint distant Sun (30-40 AU), overhead
//   giant companions (3.8 deg Charon on Pluto, 8.0 deg azure Neptune on Triton), and
//   bright deep-space stars remain razor-sharp through the transparent zenith.
// - Stratified bands hug the horizon and brighten cleanly under forward Mie scattering.

export const cryoAtmosphereGLSL = /* glsl */ `
// mode: 0.0 = Pluto (layered New Horizons icy-blue tholin haze), 1.0 = Triton (sparser silvery-cyan N2 haze)
vec3 cryoSkyColour(vec3 direction, vec3 solarDirection, float solarAltitude, float eclipse, float mode) {
  float up = max(direction.y, 0.0);
  float alignment = max(0.0, dot(direction, solarDirection));
  vec2 horizDir = normalize(vec2(direction.x, direction.z) + vec2(1e-5, 0.0));
  vec2 sunHoriz = normalize(vec2(solarDirection.x, solarDirection.z) + vec2(1e-5, 0.0));
  float sunAzimuth = max(0.0, dot(horizDir, sunHoriz));

  float day = smoothstep(-2.5, 14.0, solarAltitude);
  float twilight = smoothstep(-8.5, -0.5, solarAltitude) * (1.0 - smoothstep(3.0, 16.0, solarAltitude));
  float lightScale = mix(0.18, 1.0, clamp(eclipse, 0.0, 1.0));

  // Pluto's haze reaches noticeably higher in elevation than Triton's lower nitrogen mist.
  float falloff = mix(6.8, 10.2, mode);
  float hazeBand = exp(-up * falloff);
  float tightRim = exp(-up * (falloff * 2.4));

  // Delicate horizontal concentric haze strata along the horizon (stronger on Pluto).
  float az = atan(direction.x, -direction.z);
  float strataWave = 0.5 + 0.5 * sin(up * mix(62.0, 82.0, mode) + sin(az * 3.0) * 0.45);
  float strataFine = 0.5 + 0.5 * sin(up * mix(128.0, 164.0, mode) + 1.1);
  float strataEnv = smoothstep(0.003, 0.025, up) * exp(-up * mix(10.0, 15.0, mode));
  float strata = 1.0 + mix(0.32, 0.16, mode) * ((strataWave * 0.7 + strataFine * 0.3) - 0.35) * strataEnv;

  // Color palette: Pluto vivid cobalt-ice blue; Triton cooler pale silver-cyan.
  vec3 horizonCol = mix(vec3(0.12, 0.30, 0.56), vec3(0.14, 0.28, 0.42), mode);
  vec3 upperCol = mix(vec3(0.04, 0.14, 0.34), vec3(0.04, 0.11, 0.22), mode);
  vec3 sky = mix(upperCol, horizonCol, tightRim) * hazeBand * strata * (0.28 * twilight + 0.72 * day);

  // Subtle solar-azimuth brightening along the layered horizon rim.
  vec3 azGlowCol = mix(vec3(0.16, 0.40, 0.72), vec3(0.18, 0.38, 0.56), mode);
  sky += azGlowCol * tightRim * pow(sunAzimuth, 2.2) * (0.35 * day + 0.55 * twilight);

  // Forward Mie icy-blue aureole tightly focused around the distant pinpoint Sun so the
  // high zenith stays dark and starry even at noon.
  float fwdWide = pow(alignment, 24.0) * 0.14;
  float fwdCore = pow(alignment, 92.0) * 0.28;
  vec3 fwdCol = mix(vec3(0.24, 0.56, 0.94), vec3(0.26, 0.50, 0.76), mode);
  sky += fwdCol * (fwdWide + fwdCore) * (0.28 * twilight + 0.85 * day);

  float strength = mix(0.58, 0.44, mode);
  float belowFade = smoothstep(-0.08, 0.0, direction.y);
  sky = max(sky * strength * lightScale * belowFade, vec3(0.0));
  return sky / (1.0 + sky * 0.45);
}

float cryoHorizonHazeFactor(vec3 direction, float solarAltitude, float mode) {
  float lit = smoothstep(-6.0, 5.0, solarAltitude);
  return smoothstep(-0.05, 0.04, direction.y) * lit * mix(0.20, 0.14, mode);
}
`;
