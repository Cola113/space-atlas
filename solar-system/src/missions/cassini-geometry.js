import { Vector3, MathUtils } from 'three';

// The trajectory is in IAU_ENCELADUS kilometres; the view is Y-up, 90°E = -Z.
// The only change of coordinates made here is a proper rotation, not a reflection.
export const toView = ([x, y, z]) => new Vector3(x, z, -y);
const rad = MathUtils.degToRad;

// Source positions & directions: Tenishev et al. (2014), Table 2, after
// Spitale & Porco (2007). S planetographic latitude, W longitude, zenith,
// clockwise azimuth from north in degrees. Not an E-21 vent survey.
export const JETS = [
  [81.5, 31.2, 9.7, 228.7], [79.2, 313.2, 6.8, 93.8],
  [81.2, 294.2, 30.2, 83.2], [73.2, 148.4, 3.7, 110.0],
  [78.7, 72.6, 6.0, 229.8], [87.1, 237.0, 10.2, 187.6],
  [74.7, 28.9, 20.8, 352.5], [82.1, 115.5, 6.8, 127.7],
];

export function jetBasis(radii, [south, west, zenith, azimuth]) {
  const [a,b,c] = radii, lat = rad(-south), lon = rad(-west);
  const up = new Vector3(Math.cos(lat)*Math.cos(lon), Math.sin(lat), -Math.cos(lat)*Math.sin(lon));
  const east = new Vector3(-Math.sin(lon), 0, -Math.cos(lon));
  const north = up.clone().cross(east);
  // Solve the ellipsoid point whose surface normal is up, rather than
  // treating a planetographic latitude as a planetocentric one.
  const q = up.clone().multiply(new Vector3(a*a, c*c, b*b));
  const origin = q.multiplyScalar(1/Math.sqrt(q.dot(up)));
  const tilt = Math.sin(rad(zenith));
  const axis = up.clone().multiplyScalar(Math.cos(rad(zenith)))
    .addScaledVector(north, tilt*Math.cos(rad(azimuth)))
    .addScaledVector(east, tilt*Math.sin(rad(azimuth)));
  const across = north.cross(axis).normalize();
  return { origin, axis, across, along: axis.clone().cross(across) };
}

// A marker behind the ice must disappear just like the WebGL path itself.
export function behindIce(eye, point, [a,b,c]) {
  const inverse = new Vector3(1/a, 1/c, 1/b);
  const p = eye.clone().multiply(inverse), d = point.clone().multiply(inverse).sub(p);
  const t = MathUtils.clamp(-p.dot(d)/(d.lengthSq() || 1), 0, 1);
  return p.addScaledVector(d,t).lengthSq() < 1;
}

export function nearestReading(samples, utcMs) {
  // Choose a real integration time; never interpolate over an unsampled gap.
  return samples.reduce((best,s) => Math.abs(s.utcMs-utcMs) < Math.abs(best.utcMs-utcMs) ? s : best);
}

export function windowAt(data, detail) {
  return detail ? [data.closestMs-20000, data.closestMs+20000] : [data.startMs, data.endMs];
}

export function utcLabel(utcMs, precision = 0) {
  return new Date(Math.round(utcMs)).toISOString().slice(11,precision ? 20+precision : 19);
}
