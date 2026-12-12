// A classroom-scale demonstration, not a fit to M51. A constant circular
// speed gives angular speed v/r, *not* the pattern speed of a spiral arm.
// PAWS (https://arxiv.org/abs/1401.3759) shows why M51's gas cannot simply
// be assigned these orbits: its measured velocity field includes streaming.
// The two radii, sweep, handedness and playback duration are illustrative.
export const DIFFERENTIAL_DURATION_SECONDS = 8;
const OUTER_SWEEP = .35; // radians at unit radius

function phase(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
}

// Signed playback seconds. Stop at the endpoints rather than teleporting.
export function stepDifferential(progress: number, elapsedSeconds: number): number {
  const delta = Number.isFinite(elapsedSeconds) ? elapsedSeconds / DIFFERENTIAL_DURATION_SECONDS : 0;
  return phase(phase(progress) + delta);
}

function tracer(radius: number, arcLength: number) {
  const theta = arcLength / radius;
  return { x: radius * Math.sin(theta), z: radius * Math.cos(theta) };
}

// Unitless XZ disk, from +Z towards +X. Sampling absolute phase makes
// scrubbing reversible and leaves the camera and luminous structure alone.
export function tracerPair(progress: number) {
  const arcLength = OUTER_SWEEP * phase(progress);
  return { inner: tracer(.5, arcLength), outer: tracer(1, arcLength) };
}
