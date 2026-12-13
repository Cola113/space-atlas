import { MathUtils } from 'three';
import { physicalDefinitions } from '../physics/definitions.js';
import { horizonAngles } from '../surface/geometry.js';

export const ECLIPSE_EPOCH = Date.parse('2026-09-27T00:39:00Z');
export const ECLIPSE_INTERVAL = Object.freeze({ start: ECLIPSE_EPOCH - 45000, end: ECLIPSE_EPOCH + 45000 });
export const ECLIPSE_SITES = Object.freeze(['phobos-311e', 'phobos-60e']);
const [equatorial, , polar] = physicalDefinitions.bodies.mars.radius.semiAxesKm;

// The uniform-disc flux used on ordinary landings assumes circular limbs. At
// Phobos, a difference of a few km on Mars shifts the sliver by seconds.
// Use the *same* oblate Mars and pole as the sky mesh in this close-up.
// Coordinates (u,v) measure projected solar radii; +v points towards Mars.
export function projectedLimb(frame) {
  const { Sun: sun, Mars: mars } = frame.targets;
  const pole = frame.local(mars.orientation.north);
  const rescale = v => v.clone().addScaledVector(pole, (equatorial / polar - 1) * v.dot(pole));
  const centre = rescale(mars.direction).multiplyScalar(mars.distanceKm / equatorial);
  const z = sun.direction;
  const x = z.clone().cross(mars.direction).normalize();
  const y = x.clone().cross(z);
  const scale = Math.tan(sun.angularDiameter / 2);
  const dx = rescale(x).multiplyScalar(scale);
  const dy = rescale(y).multiplyScalar(scale);
  const d = rescale(z);
  // A ray d + u*dx + v*dy is tangent to the unit sphere in these
  // transformed coordinates when D = (ray·centre)^2 - K |ray|^2 = 0.
  const K = centre.lengthSq() - 1;
  const q = (s, t) => centre.dot(s) * centre.dot(t) - K * s.dot(t);
  const xx = q(dx, dx), xy = q(dx, dy), yy = q(dy, dy);
  const x0 = q(dx, d), y0 = q(dy, d), c0 = q(d, d);
  // In this ±45 s egress window the far limb is always outside the Sun.
  // Rationalise the near root to avoid subtracting close numbers at contact.
  function edge(u) {
    const b = y0 + xy * u;
    const c = c0 + u * (2 * x0 + xx * u);
    return -c / (b + Math.sqrt(b * b - yy * c));
  }
  return { edge, direction: () => z.clone().addScaledVector(y, scale * edge(0)).normalize() };
}

// Integrate the unocculted height of each chord in the tangent plane. This is
// projected area, not brightness or atmospheric transmission. u = sin(theta)
// removes the square-root singularity at the rim of the photosphere.
const chords = Array.from({ length: 128 }, (_, i) => {
  const theta = Math.PI * ((i + 0.5) / 128 - 0.5);
  return [Math.sin(theta), Math.cos(theta)];
});

export function exposedSun(frame) {
  const { edge } = projectedLimb(frame);
  let visible = 0;
  for (const [u, h] of chords) visible += MathUtils.clamp(h + edge(u), 0, 2 * h) * h;
  const area = visible / chords.length;
  return area > 1 - 1e-10 ? 1 : area;
}

export function eclipseBearing(frame) {
  return horizonAngles(projectedLimb(frame).direction());
}
