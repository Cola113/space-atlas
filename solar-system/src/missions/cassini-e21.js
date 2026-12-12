// This entire module, including its versioned data, belongs to the on-demand E-21 scene.
import raw from './cassini-data.json' with { type: 'json' };

const startMs = Date.parse(raw.start);
const sources = [
  { label: '飞越轨迹', credit: 'NASA / JPL · NAIF SPICE', url: 'https://naif.jpl.nasa.gov/pub/naif/pds/data/co-s_j_e_v-spice-6-v1.0/cosp_1000/data/spk/200128RU_SCPSE_15279_15310.lbl' },
  { label: '仪器计数', credit: 'Waite 等 · INMS / NASA PDS', url: 'https://doi.org/10.17189/1519605' },
  { label: '南极冬夜', credit: 'NASA / JPL-Caltech / SSI', url: 'https://science.nasa.gov/resource/approaching-enceladus-2/' },
];

export async function loadCassiniE21(signal) {
  signal?.throwIfAborted();
  return {
    startMs, endMs: startMs + raw.duration * 1000, closestMs: startMs + raw.closestOffsetMs,
    radii: raw.radii.slice(), samples: raw.counts.map(([ms, c2]) => ({ utcMs: startMs + ms, c2 })),
    sun: raw.sun.rows[3].slice(0, 3), saturn: raw.saturn.rows[3].slice(0, 3), sources,
  };
}

// Cubic Hermite on position and its time derivative in the *rotating* frame.
// Inertial speed is a separate observable, not the norm of that derivative.
function interpolate({ step, rows }, seconds, craft = false) {
  const i = Math.min(Math.floor(seconds / step), rows.length - 2);
  const a = rows[i], b = rows[i + 1];
  const u = (seconds - i * step) / step;
  const position = [], velocity = [];
  for (let k = 0; k < 3; k++) {
    const d = b[k] - a[k], v = a[k + 3] * step, w = b[k + 3] * step;
    const c = 3 * d - 2 * v - w, q = v + w - 2 * d;
    position.push(a[k] + u * (v + u * (c + u * q)));
    if (craft) velocity.push((v + u * (2 * c + 3 * u * q)) / step);
  }
  return craft ? { position, velocity, speedKmS: a[6] + u * (b[6] - a[6]) } : position;
}

// Closest point on a triaxial ellipsoid: q_i = p_i a_i² / (a_i² + λ).
// All samples are exterior. Newton from a lower bound on λ is monotone.
function ellipsoidHeight([x, y, z], [a, b, c], range) {
  let lambda = Math.min(a, b, c) * (range - Math.max(a, b, c));
  for (let i = 0; i < 6; i++) {
    const A = a * a + lambda, B = b * b + lambda, C = c * c + lambda;
    const u = (a * x / A) ** 2, v = (b * y / B) ** 2, w = (c * z / C) ** 2;
    lambda += (u + v + w - 1) / (2 * (u / A + v / B + w / C));
  }
  return lambda * Math.hypot(x / (a * a + lambda), y / (b * b + lambda), z / (c * c + lambda));
}

export function cassiniStateAt(data, utcMs) {
  if (!Number.isFinite(utcMs)) throw new RangeError('Expected UTC milliseconds');
  utcMs = Math.max(data.startMs, Math.min(utcMs, data.endMs));
  const t = (utcMs - data.startMs) / 1000;
  const craft = interpolate(raw.craft, t, true);
  const rangeKm = Math.hypot(...craft.position);
  return {
    utcMs, ...craft, rangeKm, altitudeKm: ellipsoidHeight(craft.position, data.radii, rangeKm),
    sun: interpolate(raw.sun, t), saturn: interpolate(raw.saturn, t),
  };
}
