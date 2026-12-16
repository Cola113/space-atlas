const PC_TO_LY = 3.261563777;
const PC_TO_AU = 206264.806247;
const ARCMIN_TO_RAD = Math.PI / (180 * 60);

export interface DeepSkyPlateSpec {
  id: 'orion-nebula' | 'whirlpool-galaxy' | 'pillars-of-creation';
  fovWidthArcmin: number;
  fovHeightArcmin: number;
  distancePc: number;
  distanceLabel: string;
  citation: string;
}

export const ORION_RULER_SPEC: DeepSkyPlateSpec = Object.freeze({
  id: 'orion-nebula',
  fovWidthArcmin: 30.03,
  fovHeightArcmin: 30.03,
  distancePc: 414,
  distanceLabel: '414 ± 7 pc（约 1,350 光年）',
  citation: 'Menten 等 (2007) VLBA 视差 · 哈勃 30.03′ × 30.03′ 画幅',
});

export const WHIRLPOOL_RULER_SPEC: DeepSkyPlateSpec = Object.freeze({
  id: 'whirlpool-galaxy',
  fovWidthArcmin: 9.6,
  fovHeightArcmin: 9.6 / (4000 / 2776),
  distancePc: 8_580_000,
  distanceLabel: '约 8.58 Mpc（约 2,800 万光年；文献范围 2,300–3,100 万光年）',
  citation: 'McQuinn 等 (2016) TRGB 测距 · ESA/Hubble heic0506a 视场',
});

export const PILLARS_RULER_SPEC: DeepSkyPlateSpec = Object.freeze({
  id: 'pillars-of-creation',
  fovWidthArcmin: 2.28,
  fovHeightArcmin: 2.28,
  distancePc: 1993,
  distanceLabel: '约 2.0 kpc（约 6,500 光年）',
  citation: 'Kuhn 等 (2019) Gaia 测距 ~2.0 kpc · 哈勃 WFC3 / 韦布 NIRCam 2.28′ 配准视场',
});

export interface DeepSkyMeasurement {
  arcmin: number;
  arcsec: number;
  parsecs: number;
  lightYears: number;
  au: number;
  formattedAngle: string;
  formattedPhysical: string;
  formattedContext: string;
  disclaimer: string;
}

export function formatAngularSpan(arcmin: number): string {
  if (!Number.isFinite(arcmin) || arcmin < 0) return '—';
  if (arcmin < 1) return `${(arcmin * 60).toFixed(1)}″`;
  return `${arcmin.toFixed(2)}′`;
}

export function formatTransverseSpan(lightYears: number, parsecs: number, au: number): string {
  if (!Number.isFinite(lightYears) || lightYears < 0) return '—';
  if (lightYears >= 1000) {
    return `${(lightYears / 1000).toFixed(1)} 千光年（${(parsecs / 1000).toFixed(2)} kpc）`;
  }
  if (lightYears >= 0.1) {
    return `${lightYears.toFixed(2)} 光年（${parsecs.toFixed(2)} pc）`;
  }
  return `${Math.round(au).toLocaleString('en-US')} AU（${lightYears.toFixed(3)} 光年）`;
}

/**
 * Compute exact angular separation and projected transverse physical distance
 * between two normalized plate coordinates a=[u1, v1], b=[u2, v2] in [0, 1]^2.
 */
export function measureDeepSkySpan(
  spec: DeepSkyPlateSpec,
  a: readonly [number, number],
  b: readonly [number, number],
): DeepSkyMeasurement {
  const dxArcmin = (b[0] - a[0]) * spec.fovWidthArcmin;
  const dyArcmin = (b[1] - a[1]) * spec.fovHeightArcmin;
  const arcmin = Math.hypot(dxArcmin, dyArcmin);
  const arcsec = arcmin * 60;
  const rad = arcmin * ARCMIN_TO_RAD;
  // Exact small-angle / tangent projection on the sky plane
  const parsecs = spec.distancePc * 2 * Math.tan(rad / 2);
  const lightYears = parsecs * PC_TO_LY;
  const au = parsecs * PC_TO_AU;

  let formattedContext: string;
  if (lightYears >= 1000) {
    formattedContext = `横向光行时约 ${(lightYears / 1000).toFixed(1)} 万年 · 约合银河系盘径的 ${(lightYears / 100000 * 100).toFixed(0)}%`;
  } else if (lightYears >= 0.1) {
    formattedContext = `约 ${Math.round(au).toLocaleString('en-US')} AU · 横向光行时约 ${lightYears.toFixed(2)} 年`;
  } else {
    const neptuneOrbits = au / 60.1;
    formattedContext = `约合海王星轨道直径的 ${neptuneOrbits.toFixed(0)} 倍`;
  }

  return {
    arcmin,
    arcsec,
    parsecs,
    lightYears,
    au,
    formattedAngle: formatAngularSpan(arcmin),
    formattedPhysical: formatTransverseSpan(lightYears, parsecs, au),
    formattedContext,
    disclaimer: `天球投影横向间距（不含视线纵深差）· ${spec.citation}`,
  };
}
