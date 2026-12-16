// Pure Keplerian 3:2 spin-orbit resonance model for Mercury ("double sunrise / double sunset").
// Exact orbital parameters (NASA JPL / IAU):
//   a = 0.38709893 AU, e = 0.20563069, P_orb = 87.9691 d, P_rot = 58.6461 d (exact 2/3 * P_orb).
//   Solar day P_solar = 2 * P_orb = 175.9382 d.
// Model boundary: coplanar zero-obliquity (true obliquity is 0.034 deg) Keplerian two-body orbit,
// no relativistic perihelion precession (~43"/century, negligible over 1 solar day) or planetary perturbations.

import { AU_KM } from '../physics/definitions.js';

export const MERCURY_A_AU = 0.38709893;
export const MERCURY_E = 0.20563069;
export const MERCURY_ORBIT_DAYS = 87.9691;
export const MERCURY_ROTATION_DAYS = (2 / 3) * MERCURY_ORBIT_DAYS; // 58.646066... d
export const MERCURY_SOLAR_DAY = 2 * MERCURY_ORBIT_DAYS;           // 175.9382 d
export const SUN_RADIUS_KM = 695700;

export const MERCURY_MEAN_MOTION_DEG_DAY = 360 / MERCURY_ORBIT_DAYS;       // ~4.092346 deg/d
export const MERCURY_ROTATION_RATE_DEG_DAY = 360 / MERCURY_ROTATION_DAYS;  // ~6.138519 deg/d

export const MERCURY_LONGITUDES = Object.freeze([
  {
    id: 'caloris',
    lonDeg: 0,
    name: '0° 卡洛里热门经度',
    short: '0° 热门经度',
    tag: '近日点正午悬停巨日',
    description: '每逢奇数近日点太阳直射天顶（视直径 1.73°），在头顶短暂逆行徘徊后西落；两倍日照造就「热门极」。',
  },
  {
    id: 'double-sunrise',
    lonDeg: 90,
    name: '90°E 二次日出经度',
    short: '90°E 二次日出',
    tag: '东地平线两次日出',
    description: '在第二个近日点（约第 88 天），太阳刚升出东地平线便被公转角速度反超，倒退沉回地平线以下，数日后再次升起！',
  },
  {
    id: 'anti-caloris',
    lonDeg: 180,
    name: '180° 另一热门经度',
    short: '180° 热门经度',
    tag: '第二个近日点正午',
    description: '与 0° 经度交替在近日点正午承受最炽烈的 1.73° 巨日烘烤。',
  },
]);

/**
 * Solve Kepler's equation M = E - e * sin(E) to < 1e-13 rad via Newton-Raphson.
 */
export function solveKepler(meanAnomalyRad, e = MERCURY_E) {
  const twoPi = Math.PI * 2;
  const M = ((meanAnomalyRad % twoPi) + twoPi) % twoPi;
  let E = M + e * Math.sin(M) + 0.5 * e * e * Math.sin(2 * M);
  for (let i = 0; i < 12; i++) {
    const f = E - e * Math.sin(E) - M;
    const fp = 1 - e * Math.cos(E);
    const dE = f / fp;
    E -= dE;
    if (Math.abs(dE) < 1e-14) break;
  }
  return E;
}

function wrap180(deg) {
  let d = ((deg + 180) % 360 + 360) % 360 - 180;
  if (d === -180) d = 180;
  return d;
}

/**
 * Evaluate exact Mercury orbital & equatorial-sky solar state at `day` in [0, 175.9382]
 * for an equatorial observer at East longitude `lonDeg` (0 = Caloris hot pole, 90 = double-sunrise meridian).
 * Epoch day = 0 is Perihelion #1 with subsolar longitude = 0 deg.
 */
export function mercuryStateAt(dayInput, lonDeg = 90) {
  const day = Math.max(0, Math.min(MERCURY_SOLAR_DAY, dayInput));
  const orbitFraction = day / MERCURY_ORBIT_DAYS;
  const completedOrbits = Math.floor(orbitFraction);
  const M = 2 * Math.PI * orbitFraction;
  const E = solveKepler(M, MERCURY_E);

  // True anomaly in [0, 2*pi) plus unwrapped continuous true anomaly
  let nuMod = 2 * Math.atan2(
    Math.sqrt(1 + MERCURY_E) * Math.sin(E / 2),
    Math.sqrt(1 - MERCURY_E) * Math.cos(E / 2),
  );
  if (nuMod < 0) nuMod += Math.PI * 2;
  const nuUnwrappedRad = completedOrbits * Math.PI * 2 + nuMod;
  const nuDeg = nuMod * (180 / Math.PI);

  // Heliocentric distance & Cartesian coordinates (Sun at origin, perihelion at +x)
  const rAu = MERCURY_A_AU * (1 - MERCURY_E * Math.cos(E));
  const rKm = rAu * AU_KM;
  const xAu = MERCURY_A_AU * (Math.cos(E) - MERCURY_E);
  const yAu = MERCURY_A_AU * Math.sqrt(1 - MERCURY_E * MERCURY_E) * Math.sin(E);

  // Exact instantaneous orbital angular velocity: omega_orb = n * (1 + e*cos(nu))^2 / (1 - e^2)^(3/2)
  const oneMinusE2 = 1 - MERCURY_E * MERCURY_E;
  const omegaOrbDegDay = MERCURY_MEAN_MOTION_DEG_DAY
    * ((1 + MERCURY_E * Math.cos(nuMod)) ** 2)
    / (oneMinusE2 ** 1.5);
  const omegaRotDegDay = MERCURY_ROTATION_RATE_DEG_DAY;

  // Apparent solar motion rate across Mercury's sky (deg/day):
  // Positive = normal East -> West progression; Negative = RETROGRADE (West -> East)!
  const apparentSunRateDegDay = omegaRotDegDay - omegaOrbDegDay;
  const isRetrograde = omegaOrbDegDay > omegaRotDegDay;

  // Sidereal spin angle since perihelion #1 (prograde CCW)
  const spinDeg = omegaRotDegDay * day;
  const spinRad = spinDeg * (Math.PI / 180);

  // Local solar hour angle H = lon + spin - nu_unwrapped (deg)
  // H = -90 deg -> East horizon (sunrise); H = 0 deg -> Zenith (noon); H = +90 deg -> West horizon (sunset)
  const hourAngleDeg = wrap180(lonDeg + spinDeg - nuUnwrappedRad * (180 / Math.PI));

  // Equatorial observer (lat = 0, obliquity = 0): exact altitude above horizon
  // sin(alt) = cos(H)  =>  alt = 90 - |H| in [-90, +90]
  const solarAltDeg = 90 - Math.abs(hourAngleDeg);

  // Continuous sky-arc coordinate along East-Zenith-West great circle:
  // 0 deg = East horizon, +90 deg = Zenith, +180 deg = West horizon
  // Near sunrise (H ~ -90), eastElevationDeg = H + 90 (positive above East horizon, negative below East horizon!)
  const eastHorizonAltDeg = hourAngleDeg <= 0 ? (hourAngleDeg + 90) : (90 - hourAngleDeg);

  // Apparent solar angular diameter (deg): 1.14 deg at aphelion to 1.73 deg at perihelion
  const sunDiameterDeg = 2 * Math.asin(SUN_RADIUS_KM / rKm) * (180 / Math.PI);

  // Direction of observer's zenith in inertial orbital plane (for top-down arrow tracking)
  const observerArrowRad = spinRad + lonDeg * (Math.PI / 180) + Math.PI; // points toward Sun at day=0, lon=0?
  // Wait: at day = 0, Mercury is at (+q, 0), so the direction FROM Mercury TO the Sun is angle PI (-x)!
  // Check: at day = 0, lon = 0, subsolar point faces the Sun -> arrow points at angle PI!
  // As Mercury orbits by nu and spins by spinRad, the vector from Mercury to Sun is at inertial angle nu + PI,
  // and the observer's zenith at East longitude lonDeg is at inertial angle PI + spinRad + lonDeg!
  // Let's verify: angle between observer zenith and Mercury->Sun ray is (PI + spin + lon) - (PI + nu) = spin + lon - nu = H! EXACT!

  return {
    day,
    orbitFraction,
    nuRad: nuMod,
    nuDeg,
    rAu,
    rKm,
    xAu,
    yAu,
    omegaOrbDegDay,
    omegaRotDegDay,
    apparentSunRateDegDay,
    isRetrograde,
    spinDeg,
    spinRad,
    observerArrowRad,
    sunFromMercuryRad: nuMod + Math.PI,
    lonDeg,
    hourAngleDeg,
    solarAltDeg,
    eastHorizonAltDeg,
    sunDiameterDeg,
    sunVisible: solarAltDeg + sunDiameterDeg / 2 > 0,
    isEastSide: hourAngleDeg <= 0,
  };
}

/**
 * Sample the entire 175.94-day Mercury solar day and detect retrograde intervals and sunrise crossings.
 */
export function sampleMercurySolarDay(lonDeg = 90, steps = 352) {
  const samples = [];
  let maxOmegaOrb = 0;
  let minOmegaOrb = Infinity;
  let maxSunDia = 0;
  let minSunDia = Infinity;
  const sunriseCrossings = [];
  const retrogradeWindows = [];

  let inRetro = false;
  let retroStart = null;

  for (let i = 0; i <= steps; i++) {
    const day = (i / steps) * MERCURY_SOLAR_DAY;
    const s = mercuryStateAt(day, lonDeg);
    samples.push(s);

    if (s.omegaOrbDegDay > maxOmegaOrb) maxOmegaOrb = s.omegaOrbDegDay;
    if (s.omegaOrbDegDay < minOmegaOrb) minOmegaOrb = s.omegaOrbDegDay;
    if (s.sunDiameterDeg > maxSunDia) maxSunDia = s.sunDiameterDeg;
    if (s.sunDiameterDeg < minSunDia) minSunDia = s.sunDiameterDeg;

    if (s.isRetrograde && !inRetro) {
      inRetro = true;
      retroStart = day;
    } else if (!s.isRetrograde && inRetro) {
      inRetro = false;
      retrogradeWindows.push({ startDay: retroStart, endDay: day, durationDays: day - retroStart });
    }

    if (i > 0) {
      const prev = samples[i - 1];
      // Detect horizon crossings near East (hourAngle ~ -90)
      if (Math.abs(s.hourAngleDeg + 90) < 20 && Math.abs(prev.hourAngleDeg + 90) < 20) {
        if (prev.solarAltDeg <= 0 && s.solarAltDeg > 0) {
          const f = -prev.solarAltDeg / (s.solarAltDeg - prev.solarAltDeg);
          sunriseCrossings.push({ type: 'rise', day: prev.day + f * (s.day - prev.day) });
        } else if (prev.solarAltDeg >= 0 && s.solarAltDeg < 0) {
          const f = prev.solarAltDeg / (prev.solarAltDeg - s.solarAltDeg);
          sunriseCrossings.push({ type: 'reverse-set', day: prev.day + f * (s.day - prev.day) });
        }
      }
    }
  }
  if (inRetro) {
    retrogradeWindows.push({ startDay: retroStart, endDay: MERCURY_SOLAR_DAY, durationDays: MERCURY_SOLAR_DAY - retroStart });
  }

  return {
    samples,
    lonDeg,
    maxOmegaOrb,
    minOmegaOrb,
    maxSunDia,
    minSunDia,
    sunriseCrossings,
    retrogradeWindows,
    perihelion2Day: MERCURY_ORBIT_DAYS,
  };
}

/**
 * High-resolution local window around Perihelion #2 (day 77..99) for plotting the double sunrise horizon arc cleanly.
 */
export function sampleDoubleSunriseWindow(lonDeg = 90, steps = 220) {
  const startDay = MERCURY_ORBIT_DAYS - 11;
  const endDay = MERCURY_ORBIT_DAYS + 11;
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const day = startDay + (i / steps) * (endDay - startDay);
    pts.push(mercuryStateAt(day, lonDeg));
  }
  return { startDay, endDay, points: pts };
}
