export const SURFACE_FOV_DEGREES = 62;
export const MIN_MAGNIFICATION = 1;
export const MAX_MAGNIFICATION = 8;
export function telescopeFieldOfView(magnification) {
  if (!Number.isFinite(magnification) || magnification < MIN_MAGNIFICATION || magnification > MAX_MAGNIFICATION)
    throw new RangeError('Unsupported telescope magnification');
  return 2*Math.atan(Math.tan(SURFACE_FOV_DEGREES*Math.PI/360)/magnification)*180/Math.PI;
}
