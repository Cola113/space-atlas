import { clampSpin, kerrRadii, massUnits, type MassScale } from './kerr';

/**
 * Exact Schwarzschild coordinate-time integrand dt/dphi (in R_s / c units)
 * along a null geodesic with inverse radius u = R_s / r and impact parameter b = L/E (in R_s).
 */
export function schwarzschildDtDphi(u: number, impactRs: number): number {
  const safeU = Math.max(1e-4, Math.min(0.995, u));
  const safeB = Math.max(1e-4, Math.abs(impactRs));
  return 1 / (safeB * safeU * safeU * (1 - safeU));
}

/**
 * Exact Kerr coordinate-time integrand dt/d(Mino) in R_s / c units (where R_s = 2M).
 * Uses x = M/r, mu = cos(theta), lambda = L_z / E (in M units), spin a* in [0, 0.998].
 */
export function kerrDtDmino(x: number, mu: number, lambdaM: number, spin: number): number {
  const a = clampSpin(spin);
  const a2 = a * a;
  const safeX = Math.max(1e-4, x);
  const delta = Math.max(1e-4, 1 - 2 * safeX + a2 * safeX * safeX);
  const num = (1 + a2 * safeX * safeX) ** 2 - 2 * a * lambdaM * safeX ** 3;
  const dtM = num / (safeX * safeX * delta) - a2 * (1 - mu * mu);
  return 0.5 * dtM; // convert M/c -> R_s/c
}

/**
 * Characteristic half-orbit light-echo delay (in R_s / c) between consecutive lensed images
 * (n = 0 direct vs n = 1 secondary bent around the photon sphere).
 * At a* = 0 this equals the exact analytical Schwarzschild value pi * b_crit = 3*sqrt(3)/2 * pi ≈ 8.1621 R_s/c.
 * For Kerr spin a* > 0, averages the prograde and retrograde critical equatorial impact parameters
 * (Gralla & Lupsasca 2020) as a representative half-orbit echo baseline.
 */
export function photonRingHalfOrbitDelay(spin: number): number {
  const a = clampSpin(spin);
  if (a === 0) return (Math.PI * 3 * Math.sqrt(3)) / 2;
  const { prograde, retrograde } = kerrRadii(a);
  // Equatorial critical impact parameters in M units: b = -(r^3 - 3r^2 + a^2 r + a^2) / (a(r - 1))
  const impactM = (rRs: number) => {
    const r = rRs * 2;
    return Math.abs(-(r ** 3 - 3 * r * r + a * a * r + a * a) / (a * (r - 1)));
  };
  const avgImpactRs = 0.25 * (impactM(prograde) + impactM(retrograde));
  return Math.PI * avgImpactRs;
}

/**
 * Estimate typical light-travel delay delta-t (in R_s / c) between the direct (n=0) and
 * first gravitationally lensed backside/secondary image (n=1) for a disk point at radius rRs.
 */
export function secondaryImageDelayRs(radiusRs: number, spin: number): number {
  const base = photonRingHalfOrbitDelay(spin);
  const extraPath = Math.max(0, radiusRs - 1.5) * 0.42;
  return base + extraPath;
}

export function formatRelativisticDelay(delayRs: number, mass: MassScale): string {
  if (!Number.isFinite(delayRs) || delayRs <= 0) return '—';
  const units = massUnits(mass);
  if (!units.seconds) return `${delayRs.toFixed(1)} Rₛ/c`;
  const sec = delayRs * units.seconds;
  if (sec < 1e-3) return `${(sec * 1e6).toFixed(0)} μs`;
  if (sec < 1) return `${(sec * 1000).toFixed(2)} ms`;
  if (sec < 60) return `${sec.toFixed(1)} 秒`;
  if (sec < 3600) return `${(sec / 60).toFixed(1)} 分钟`;
  if (sec < 86400) return `${(sec / 3600).toFixed(1)} 小时`;
  return `${(sec / 86400).toFixed(2)} 天`;
}

/**
 * Exact outgoing radial principal-null coordinate light-travel delay delta_t (in R_s / c)
 * from a probe at Boyer-Lindquist radius `radiusRs` to a distant observer at `observerRs`
 * using the exact Schwarzschild / Kerr tortoise coordinate r*(r).
 * Diverges logarithmically as radiusRs -> r_+^+.
 */
export function probeRetardedLightDelayRs(radiusRs: number, spin: number, observerRs = 26): number {
  const a = clampSpin(spin);
  const { horizon } = kerrRadii(a);
  if (!Number.isFinite(radiusRs) || radiusRs <= horizon + 1e-9) return Infinity;
  const rObs = Math.max(observerRs, radiusRs + 1e-6);
  if (a === 0) {
    return (rObs - radiusRs) + Math.log((rObs - 1) / (radiusRs - 1));
  }
  const root = Math.sqrt(1 - a * a);
  const rPlusM = 1 + root;
  const rMinusM = 1 - root;
  const tortoiseM = (rM: number) => rM + ((1 + root) * Math.log(rM - rPlusM) - (1 - root) * Math.log(rM - rMinusM)) / root;
  return 0.5 * (tortoiseM(2 * rObs) - tortoiseM(2 * radiusRs));
}
