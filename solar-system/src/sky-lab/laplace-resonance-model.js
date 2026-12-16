import { JupiterMoons, MakeTime } from 'astronomy-engine';
import { AU_KM } from '../physics/definitions.js';

export const R_JUPITER_KM = 71492;
// 14.2 days covers ~8.03 Io orbits, ~4.00 Europa orbits, ~1.98 Ganymede orbits
export const LAPLACE_START_MS = Date.UTC(2026, 8, 1, 0, 0, 0);
export const LAPLACE_SPAN_DAYS = 14.2;

export const GALILEAN_META = Object.freeze([
  { id: 'io', name: '木卫一', english: 'Io', periodDays: 1.769138, ratio: '1×', color: '#ffd06b', aRj: 5.90, resonant: true },
  { id: 'europa', name: '木卫二', english: 'Europa', periodDays: 3.551181, ratio: '2×', color: '#8fd8ff', aRj: 9.39, resonant: true },
  { id: 'ganymede', name: '木卫三', english: 'Ganymede', periodDays: 7.154553, ratio: '4×', color: '#c8b8a6', aRj: 14.97, resonant: true },
  { id: 'callisto', name: '木卫四', english: 'Callisto', periodDays: 16.689018, ratio: '非共振', color: '#8e99ad', aRj: 26.33, resonant: false },
]);

// IAU J2000 Jupiter north pole (alpha0 = 268.057 deg, delta0 = 64.495 deg)
const POLE_RA = 268.057 * Math.PI / 180;
const POLE_DEC = 64.495 * Math.PI / 180;
const POLE = [
  Math.cos(POLE_DEC) * Math.cos(POLE_RA),
  Math.cos(POLE_DEC) * Math.sin(POLE_RA),
  Math.sin(POLE_DEC),
];

// Orthonormal Jovian equatorial basis: E1 = normalize(Z_eq x POLE), E2 = POLE x E1
function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
function norm(a) {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}
function dot(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

const E1 = norm(cross([0, 0, 1], POLE));
const E2 = norm(cross(POLE, E1));

function wrap360(deg) {
  const v = deg % 360;
  return v < 0 ? v + 360 : v;
}

export function angularSeparationDeg(aDeg, bDeg) {
  let d = Math.abs(wrap360(aDeg) - wrap360(bDeg));
  if (d > 180) d = 360 - d;
  return d;
}

/**
 * Evaluate exact Galilean moon positions in Jupiter's equatorial plane
 * and compute the Laplace resonance angle Phi_L = lambda_Io - 3*lambda_Europa + 2*lambda_Ganymede.
 */
export function laplaceStateAt(timeMs) {
  const t = MakeTime(new Date(timeMs));
  const jm = JupiterMoons(t);
  const moons = {};
  for (const meta of GALILEAN_META) {
    const sv = jm[meta.id];
    const vKm = [sv.x * AU_KM, sv.y * AU_KM, sv.z * AU_KM];
    const xKm = dot(vKm, E1);
    const yKm = dot(vKm, E2);
    const zKm = dot(vKm, POLE);
    const rKm = Math.hypot(xKm, yKm, zKm);
    const lonRad = Math.atan2(yKm, xKm);
    const lonDeg = wrap360(lonRad * 180 / Math.PI);
    moons[meta.id] = {
      ...meta,
      xRj: xKm / R_JUPITER_KM,
      yRj: yKm / R_JUPITER_KM,
      zRj: zKm / R_JUPITER_KM,
      rKm,
      rRj: rKm / R_JUPITER_KM,
      lonRad,
      lonDeg,
    };
  }

  const phiLaplaceDeg = wrap360(moons.io.lonDeg - 3 * moons.europa.lonDeg + 2 * moons.ganymede.lonDeg);
  const ioEuropaSep = angularSeparationDeg(moons.io.lonDeg, moons.europa.lonDeg);
  const europaGanymedeSep = angularSeparationDeg(moons.europa.lonDeg, moons.ganymede.lonDeg);
  const ioGanymedeSep = angularSeparationDeg(moons.io.lonDeg, moons.ganymede.lonDeg);

  // Pairwise conjunction flags (< 7 deg)
  const ioEuropaConjunction = ioEuropaSep < 7.0;
  const europaGanymedeConjunction = europaGanymedeSep < 7.0;
  const maxTripleGap = Math.max(ioEuropaSep, europaGanymedeSep, ioGanymedeSep);

  // Cumulative completed revolutions since LAPLACE_START_MS (for intuitive 4:2:1 beat counters)
  const elapsedDays = (timeMs - LAPLACE_START_MS) / 86400_000;

  return {
    timeMs,
    elapsedDays,
    moons,
    phiLaplaceDeg,
    ioEuropaSep,
    europaGanymedeSep,
    ioGanymedeSep,
    ioEuropaConjunction,
    europaGanymedeConjunction,
    maxTripleGap,
    orbits: {
      io: elapsedDays / 1.769138,
      europa: elapsedDays / 3.551181,
      ganymede: elapsedDays / 7.154553,
    },
  };
}

/**
 * Sample the 14.2-day window and locate exact Io–Europa and Europa–Ganymede conjunction epochs.
 */
export function sampleLaplaceCycle(steps = 284) {
  const samples = [];
  const ioEuropaHits = [];
  const europaGanymedeHits = [];
  let minPhi = Infinity;
  let maxPhi = -Infinity;
  let minTripleSpread = Infinity;

  for (let i = 0; i <= steps; i++) {
    const t = LAPLACE_START_MS + (LAPLACE_SPAN_DAYS * 86400_000) * (i / steps);
    const s = laplaceStateAt(t);
    samples.push(s);
    if (s.phiLaplaceDeg < minPhi) minPhi = s.phiLaplaceDeg;
    if (s.phiLaplaceDeg > maxPhi) maxPhi = s.phiLaplaceDeg;
    if (s.maxTripleGap < minTripleSpread) minTripleSpread = s.maxTripleGap;
  }

  for (let i = 1; i < samples.length - 1; i++) {
    const p = samples[i - 1], c = samples[i], n = samples[i + 1];
    if (c.ioEuropaSep < p.ioEuropaSep && c.ioEuropaSep <= n.ioEuropaSep && c.ioEuropaSep < 12) {
      ioEuropaHits.push(c);
    }
    if (c.europaGanymedeSep < p.europaGanymedeSep && c.europaGanymedeSep <= n.europaGanymedeSep && c.europaGanymedeSep < 12) {
      europaGanymedeHits.push(c);
    }
  }

  return { samples, ioEuropaHits, europaGanymedeHits, minPhi, maxPhi, minTripleSpread };
}
