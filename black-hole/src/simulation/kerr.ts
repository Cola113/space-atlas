export const MAX_SPIN = .998;
export const SPIN_PRESETS = [
  [0, '史瓦西对照'], [.70, '中等自旋'], [.94, '高自旋克尔'], [.998, '近极端克尔'],
] as const;

export const MASS_SOLAR = { geometric: 0, stellar: 10, sgr: 4.3e6, m87: 6.5e9 } as const;
export type MassScale = keyof typeof MASS_SOLAR;
export const clampSpin = (spin: number) => Number.isFinite(spin) ? Math.min(MAX_SPIN, Math.max(0, spin)) : 0;
export const C = 299792458;
export const AU_KM = 149597870.7;

export function massUnits(scale: MassScale) {
  // IAU nominal solar GM, in SI. No rounded value of G or M_sun is needed.
  const meters = 2 * 1.3271244e20 * MASS_SOLAR[scale] / C ** 2;
  return { km: meters / 1000, seconds: meters / C, tidePerMeter: meters ? C ** 2 / meters ** 2 : 0 };
}

/** Bardeen–Press–Teukolsky (1972). Results here, including shader uniforms, use R_s. */
export function kerrRadii(spin: number) {
  const a = clampSpin(spin);
  const z1 = 1 + Math.cbrt(1 - a * a) * (Math.cbrt(1 + a) + Math.cbrt(1 - a));
  const z2 = Math.sqrt(3 * a * a + z1 * z1);
  return {
    horizon: (1 + Math.sqrt(1 - a * a)) / 2,
    isco: (3 + z2 - Math.sqrt(Math.max(0, (3 - z1) * (3 + z1 + 2 * z2)))) / 2,
    prograde: 1 + Math.cos(2 / 3 * Math.acos(-a)),
    retrograde: 1 + Math.cos(2 / 3 * Math.acos(a)),
  };
}

/** Critical curve at infinity. Input is the spherical photon orbit in R_s.
 * Screen alpha increases towards the retrograde side for an equatorial observer.
 */
export function criticalShadow(spin: number, photonRadius: number, inclination = Math.PI / 2) {
  const a = clampSpin(spin), r = photonRadius * 2;
  if (!a) {
    const angle = photonRadius;
    return [Math.sqrt(27) / 2 * Math.cos(angle), Math.sqrt(27) / 2 * Math.sin(angle)] as const;
  }
  const { xi, eta } = sphericalPhoton(a, r);
  const cos = Math.cos(inclination), sin = Math.sin(inclination);
  const betaSquared = eta + cos * cos * (a * a - (xi / sin) ** 2);
  return [-xi / (2 * sin), betaSquared < -1e-8 ? NaN : Math.sqrt(Math.max(0, betaSquared)) / 2] as const;
}

export function sphericalPhoton(a: number, r: number) {
  return {
    xi: (r * r * (r - 3) + a * a * (r + 1)) / (a * (1 - r)),
    eta: r ** 3 * (4 * a * a - r * (r - 3) ** 2) / (a * a * (r - 1) ** 2),
  };
}

export function circularEquatorial(radiusM: number, a: number) {
  const root = Math.sqrt(radiusM), r32 = radiusM * root;
  const denominator = Math.sqrt(r32 * (r32 - 3 * root + 2 * a));
  return {
    energy: (r32 - 2 * root + a) / denominator,
    momentum: (radiusM ** 2 - 2 * a * root + a * a) / denominator,
  };
}
