import { Vector3 } from 'three';

// Hyperbolic osculating elements use the magnitude A = -a, not an ellipse
// with clipped eccentricity. H and its mean anomaly are never taken modulo 2π.
export function openElements(position, velocity, mu, epoch) {
  const r = new Vector3().fromArray(position), v = new Vector3().fromArray(velocity);
  const h = r.clone().cross(v);
  const eccentricity = v.clone().cross(h).divideScalar(mu).sub(r.clone().normalize());
  const e = eccentricity.length(), A = 1 / (v.lengthSq() / mu - 2 / r.length());
  if (!(e > 1 && A > 0)) throw new RangeError('Expected an unbound state');
  const p = eccentricity.normalize(), q = h.normalize().cross(p);
  const B = A * Math.sqrt(e * e - 1);
  const H = Math.asinh(r.dot(q) / B);
  return { A, B, e, p, q, epoch, M0:e * Math.sinh(H) - H, rate:Math.sqrt(mu / A ** 3) };
}

export function atHyperbolicAnomaly({ A, B, e, p, q }, H) {
  return p.clone().multiplyScalar(A * (e - Math.cosh(H))).addScaledVector(q, B * Math.sinh(H));
}

export function openPosition(elements, seconds) {
  const { e, M0, epoch, rate } = elements;
  const M = M0 + (seconds - epoch) * rate;
  let H = Math.asinh(M / e);
  for (let i = 0; i < 24; i++) {
    const delta = (e * Math.sinh(H) - H - M) / (e * Math.cosh(H) - 1);
    H -= delta;
    if (Math.abs(delta) < 1e-14) break;
  }
  return atHyperbolicAnomaly(elements, H);
}
