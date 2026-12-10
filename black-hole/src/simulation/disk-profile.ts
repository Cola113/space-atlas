import { circularEquatorial, kerrRadii } from './kerr';

export const DISK_SAMPLES = 384;

/** Page & Thorne (1974), zero-torque flux in the equatorial plane.
 * M = 1, integral of (E - ΩL) dL/dr. Normalize the peak for display exposure.
 */
export function diskProfile(spin: number) {
  const inner = kerrRadii(spin).isco * 2;
  const flux = new Float32Array(DISK_SAMPLES);
  let integral = 0, previous = 0, previousRadius = inner, peak = 0;
  for (let i = 1; i < flux.length; i++) {
    const r = inner + (32 - inner) * (i / (DISK_SAMPLES - 1)) ** 2;
    const root = Math.sqrt(r);
    const omega = 1 / (r * root + spin);
    const orbit = circularEquatorial(r, spin);
    const effectiveEnergy = orbit.energy - omega * orbit.momentum;
    const epsilon = 0.00005;
    const slope = (circularEquatorial(r + epsilon, spin).momentum -
      circularEquatorial(r - epsilon, spin).momentum) / (2 * epsilon);
    const integrand = effectiveEnergy * slope;
    integral += (previous + integrand) * (r - previousRadius) / 2;
    previous = integrand;
    previousRadius = r;
    flux[i] = Math.max(0, 1.5 * root * omega ** 2 * integral / (r * effectiveEnergy ** 2));
    peak = Math.max(peak, flux[i]);
  }
  for (let i = 1; i < flux.length; i++) flux[i] /= peak;
  return flux;
}
