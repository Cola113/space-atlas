// Pure Kepler's Second Law (Equal Areas in Equal Times) & Vis-Viva conservation model.
// Exact angular momentum conservation: dA/dt = (1/2) * h = pi * a^2 * sqrt(1 - e^2) / P = const.
// Supports curated real Solar System presets (Earth, Mars, 1P/Halley) and arbitrary custom eccentricity e in [0, 0.96].
// Model boundary: ideal two-body Keplerian motion around the Sun; ignores planetary perturbations and nongravitational comet outgassing.

import { AU_KM } from '../physics/definitions.js';

export const MU_SUN_KM3_S2 = 1.3271244e11;
export const JULIAN_YEAR_S = 365.25 * 86400;

export const KEPLER_PRESETS = Object.freeze([
  {
    id: 'earth',
    name: '地球',
    english: 'Earth',
    aAu: 1.00000011,
    e: 0.01671022,
    color: '#6bb8ff',
    note: '近圆形轨道（e = 0.0167），近日点 30.3 km/s 与远日点 29.3 km/s 速率仅相差约 3.4%。',
  },
  {
    id: 'mars',
    name: '火星',
    english: 'Mars',
    aAu: 1.523679,
    e: 0.093405,
    color: '#f08a5d',
    note: '大行星中偏心率显著（e = 0.0934），近日点 26.5 km/s 比远日点 22.0 km/s 快约 21%，扇形胖瘦已清晰可见。',
  },
  {
    id: 'halley',
    name: '哈雷彗星',
    english: '1P/Halley',
    aAu: 17.834144,
    e: 0.967143,
    color: '#7ef0ff',
    note: '极端扁长椭圆（e = 0.9671）：近日点 0.586 AU 处以 54.6 km/s 飞驰，远日点 35.1 AU 处仅 0.91 km/s 漫步数十年！',
  },
]);

/**
 * Robust Kepler equation solver M = E - e * sin(E) accurate to < 1e-13 rad even for e = 0.967+ near M -> 0.
 */
export function solveKeplerHighE(meanAnomalyRad, e) {
  const twoPi = Math.PI * 2;
  const M = ((meanAnomalyRad % twoPi) + twoPi) % twoPi;
  if (e < 1e-12) return M;
  if (M === 0) return 0;

  // Danby / cubic-aware starter ensures monotone convergence even at e = 0.97 and tiny M
  let E;
  if (e > 0.8) {
    const sign = M <= Math.PI ? 1 : -1;
    const mSym = M <= Math.PI ? M : twoPi - M;
    E = mSym < 0.25 ? Math.cbrt(6 * mSym) : mSym + 0.85 * e;
    if (sign < 0) E = twoPi - E;
  } else {
    E = M + e * Math.sin(M) + 0.5 * e * e * Math.sin(2 * M);
  }

  for (let i = 0; i < 30; i++) {
    const s = Math.sin(E);
    const c = Math.cos(E);
    const f = E - e * s - M;
    if (Math.abs(f) < 1e-13) break;
    const fp = 1 - e * c;
    const fpp = e * s;
    // Halley's third-order step for ultra-fast high-eccentricity convergence
    const dE = (2 * f * fp) / (2 * fp * fp - f * fpp);
    E -= dE;
    if (Math.abs(dE) < 1e-14) break;
  }
  return E;
}

/**
 * Derive fundamental Keplerian constants for an orbit (aAu, e).
 */
export function orbitSummary(aAu, eInput) {
  const e = Math.max(0, Math.min(0.98, eInput));
  const aKm = aAu * AU_KM;
  const bAu = aAu * Math.sqrt(1 - e * e);
  const periodSec = 2 * Math.PI * Math.sqrt((aKm ** 3) / MU_SUN_KM3_S2);
  const periodDays = periodSec / 86400;
  const periodYears = periodSec / JULIAN_YEAR_S;
  const qAu = aAu * (1 - e);
  const QAu = aAu * (1 + e);
  const vPeriKmS = Math.sqrt(MU_SUN_KM3_S2 * (2 / (qAu * AU_KM) - 1 / aKm));
  const vAphKmS = Math.sqrt(MU_SUN_KM3_S2 * (2 / (QAu * AU_KM) - 1 / aKm));
  const totalAreaAu2 = Math.PI * aAu * bAu;
  const arealRateAu2Yr = totalAreaAu2 / periodYears;
  const specificH_km2_s = Math.sqrt(MU_SUN_KM3_S2 * aKm * (1 - e * e));

  return {
    aAu,
    bAu,
    e,
    qAu,
    QAu,
    periodSec,
    periodDays,
    periodYears,
    vPeriKmS,
    vAphKmS,
    speedRatio: vPeriKmS / vAphKmS,
    totalAreaAu2,
    arealRateAu2Yr,
    specificH_km2_s,
  };
}

/**
 * Evaluate exact position, heliocentric distance, vis-viva velocity, and true anomaly
 * at normalized orbital phase `phase` in [0, 1) (0 = perihelion, 0.5 = aphelion).
 */
export function keplerStateAt(aAu, eInput, phaseInput) {
  const e = Math.max(0, Math.min(0.98, eInput));
  const phase = ((phaseInput % 1) + 1) % 1;
  const M = phase * Math.PI * 2;
  const E = solveKeplerHighE(M, e);
  const bAu = aAu * Math.sqrt(1 - e * e);

  // Sun sits at focus (0, 0); perihelion at (+q, 0), aphelion at (-Q, 0)
  const xAu = aAu * (Math.cos(E) - e);
  const yAu = bAu * Math.sin(E);
  const rAu = aAu * (1 - e * Math.cos(E));
  let nuRad = 2 * Math.atan2(Math.sqrt(1 + e) * Math.sin(E / 2), Math.sqrt(1 - e) * Math.cos(E / 2));
  if (nuRad < 0) nuRad += Math.PI * 2;

  const speedKmS = Math.sqrt(MU_SUN_KM3_S2 * (2 / (rAu * AU_KM) - 1 / (aAu * AU_KM)));
  const summary = orbitSummary(aAu, e);

  // Velocity vector tangent to orbit (km/s):
  // dx/dE = -a sin E, dy/dE = b cos E -> unit tangent
  const tx = -aAu * Math.sin(E);
  const ty = bAu * Math.cos(E);
  const tLen = Math.hypot(tx, ty) || 1;
  const vxKmS = (tx / tLen) * speedKmS;
  const vyKmS = (ty / tLen) * speedKmS;

  // Verify specific angular momentum h = |r x v| (km^2/s)
  const hKm2S = Math.abs(xAu * AU_KM * vyKmS - yAu * AU_KM * vxKmS);

  return {
    phase,
    timeYears: phase * summary.periodYears,
    timeDays: phase * summary.periodDays,
    M,
    E,
    nuRad,
    nuDeg: nuRad * (180 / Math.PI),
    xAu,
    yAu,
    rAu,
    speedKmS,
    vxKmS,
    vyKmS,
    hKm2S,
    summary,
  };
}

/**
 * Sample an equal-time swept sector [startPhase, startPhase + deltaPhase] uniformly in eccentric anomaly E
 * so that both narrow perihelion fans and stubby aphelion fans integrate to < 1e-4 relative area error
 * even for Halley's Comet (e = 0.9671).
 */
export function sampleSweptSector(aAu, eInput, startPhase, deltaPhase = 0.08, samples = 360) {
  const e = Math.max(0, Math.min(0.98, eInput));
  const summary = orbitSummary(aAu, e);
  const dp = Math.max(0.002, Math.min(0.45, deltaPhase));
  const p1 = ((startPhase % 1) + 1) % 1;
  const p2Unwrapped = p1 + dp;

  const E1 = solveKeplerHighE(p1 * Math.PI * 2, e);
  let E2 = solveKeplerHighE((p2Unwrapped % 1) * Math.PI * 2, e);
  // Unwrap E2 to be strictly ahead of E1 by the exact swept eccentric anomaly span
  while (E2 < E1) E2 += Math.PI * 2;
  if (p2Unwrapped >= 1 && E2 - E1 < 1e-6) E2 += Math.PI * 2;

  const bAu = aAu * Math.sqrt(1 - e * e);
  const boundary = [];
  let numericalAreaAu2 = 0;
  let arcLengthAu = 0;
  let sumSpeed = 0;

  for (let i = 0; i <= samples; i++) {
    const E = E1 + (i / samples) * (E2 - E1);
    const xAu = aAu * (Math.cos(E) - e);
    const yAu = bAu * Math.sin(E);
    const rAu = aAu * (1 - e * Math.cos(E));
    const speedKmS = Math.sqrt(MU_SUN_KM3_S2 * (2 / (rAu * AU_KM) - 1 / (aAu * AU_KM)));
    boundary.push({ xAu, yAu, rAu, speedKmS, E });
    sumSpeed += speedKmS;

    if (i > 0) {
      const prev = boundary[i - 1];
      // Signed triangle area from Sun focus (0, 0): 0.5 * (x1*y2 - y1*x2)
      numericalAreaAu2 += 0.5 * (prev.xAu * yAu - prev.yAu * xAu);
      arcLengthAu += Math.hypot(xAu - prev.xAu, yAu - prev.yAu);
    }
  }

  const exactAreaAu2 = dp * summary.totalAreaAu2;
  const relativeAreaError = Math.abs(numericalAreaAu2 - exactAreaAu2) / exactAreaAu2;
  const dtYears = dp * summary.periodYears;
  const dtDays = dp * summary.periodDays;
  const meanSpeedKmS = (arcLengthAu * AU_KM) / (dtDays * 86400);

  return {
    startPhase: p1,
    deltaPhase: dp,
    dtYears,
    dtDays,
    exactAreaAu2,
    numericalAreaAu2,
    relativeAreaError,
    arcLengthAu,
    meanSpeedKmS,
    midState: keplerStateAt(aAu, e, p1 + dp / 2),
    boundary,
  };
}

/**
 * Sample the full closed Keplerian ellipse uniformly in eccentric anomaly E for smooth rendering.
 */
export function sampleOrbitEllipse(aAu, eInput, samples = 240) {
  const e = Math.max(0, Math.min(0.98, eInput));
  const bAu = aAu * Math.sqrt(1 - e * e);
  const pts = [];
  for (let i = 0; i <= samples; i++) {
    const E = (i / samples) * Math.PI * 2;
    const xAu = aAu * (Math.cos(E) - e);
    const yAu = bAu * Math.sin(E);
    const rAu = aAu * (1 - e * Math.cos(E));
    const speedKmS = Math.sqrt(MU_SUN_KM3_S2 * (2 / (rAu * AU_KM) - 1 / (aAu * AU_KM)));
    pts.push({ xAu, yAu, rAu, speedKmS, E });
  }
  return pts;
}
