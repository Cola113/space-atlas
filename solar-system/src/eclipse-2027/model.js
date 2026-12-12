import path from './path.json';

export const forecast = path;
export const boundaries = ['north', 'center', 'south'];
const degrees = raw => raw && { lat: raw[0] / 600, lon: raw[1] / 600 };
// A missing northern limit is meaningful. Keep nulls through the display and
// hit-test layers; do not extend the last visible strip to an invented point.
export const samples = path.samples.map(({ north, center, south, ...metrics }) => ({
  ...metrics, north: degrees(north), center: degrees(center), south: degrees(south),
}));
export const initialIndex = samples.findIndex(sample => sample.time === '10:00');
export const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
export const defaultView = () => ({ lat: 16, lon: 24, zoom: 1 });
export const toRad = Math.PI / 180;

export function coordinateText(point) {
  if (!point) return '表中未列';
  const dms = (value, sign) => {
    const raw = Math.round(Math.abs(value) * 600);
    return Math.floor(raw / 600) + '°' + (raw % 600 / 10).toFixed(1).padStart(4, '0') + '′' + sign;
  };
  return dms(point.lat, point.lat < 0 ? 'S' : 'N') + '  ' + dms(point.lon, point.lon < 0 ? 'W' : 'E');
}

export function durationText(seconds) {
  const tenths = Math.round(seconds * 10);
  return Math.floor(tenths / 600) + ' 分 ' + (tenths % 600 / 10).toFixed(1).padStart(4, '0') + ' 秒';
}

// Spherical orthographic display only. WGS84 coordinates and widths come
// directly from the GSFC tables; none are inferred from this projected image.
export function orthographic(view, width, height) {
  const radius = .445 * Math.min(width, height) * view.zoom;
  const cx = width / 2, cy = height / 2;
  const tilt = toRad * view.lat, c = Math.cos(tilt), s = Math.sin(tilt);
  const longitude = view.lon * toRad;
  function project(point) {
    if (!point) return null;
    const lat = point.lat * toRad, delta = point.lon * toRad - longitude;
    const q = Math.cos(lat), u = q * Math.cos(delta), v = Math.sin(lat);
    if (s * v + c * u < 0) return null;
    return { x: cx + radius * q * Math.sin(delta), y: cy - radius * (c * v - s * u) };
  }
  // Reuse the output for individual texels rather than allocating per pixel.
  function invert(x, y, out = {}) {
    const u = (x - cx) / radius, v = (cy - y) / radius;
    const r2 = u * u + v * v;
    if (r2 > 1) return null;
    const depth = Math.sqrt(1 - r2);
    out.lon = ((longitude + Math.atan2(u, depth * c - v * s)) / toRad + 540) % 360 - 180;
    out.lat = Math.asin(clamp(depth * s + v * c, -1, 1)) / toRad;
    out.depth = depth;
    return out;
  }
  return { cx, cy, radius, project, invert };
}

export function pickSample(projection, x, y, tolerance = 18) {
  let best = null, nearest = tolerance;
  for (const [index, sample] of samples.entries()) {
    for (const boundary of ['center', 'north', 'south']) {
      const p = projection.project(sample[boundary]);
      if (!p) continue;
      const distance = Math.hypot(p.x - x, p.y - y);
      if (distance < nearest) { nearest = distance; best = { index, boundary }; }
    }
  }
  return best;
}
