import { Body, Equator, Horizon, Observer, SearchLocalSolarEclipse } from 'astronomy-engine';
import { AU_KM, physicalDefinitions } from '../physics/definitions.js';
import { clamp, forecast, samples, toRad } from './model.js';

// One fixed sea-level observer on the GSFC centre line, not a succession of
// viewpoints that chases the Moon across the Earth. Use Astronomy Engine's
// own UT/TT conversion throughout this independent local eclipse calculation.
const midnight = Date.parse(forecast.date + 'T00:00:00Z');
const firstSample = Date.parse(forecast.date + 'T' + samples[0].time + ':00Z');
const bodies = physicalDefinitions.bodies;

function horizontal(site, time, body, radiusKm) {
  const equ = Equator(body, time, site, true, true);
  const hor = Horizon(time, site, equ.ra, equ.dec);
  return {
    altitude: hor.altitude, azimuth: hor.azimuth,
    radius: Math.asin(radiusKm / (equ.dist * AU_KM)),
  };
}
const sunAt = (site, time) => horizontal(site, time, Body.Sun, bodies.sun.radius.value);

// Some extreme stations see sunrise/sunset during partial eclipse. Do not
// show a complete Sun floating above the horizon if the contact was invisible.
function visibleLimit(site, outer, inner) {
  const clear = t => sunAt(site, new Date(t)).altitude > .35;
  if (clear(outer)) return outer;
  for (let i = 0; i < 18; i++) {
    const t = (outer + inner) / 2;
    if (clear(t)) inner = t;
    else outer = t;
  }
  return inner;
}

export function eclipseAt(index) {
  const { lat, lon } = samples[index].center;
  const observer = new Observer(lat, lon, 0);
  const event = SearchLocalSolarEclipse(new Date(midnight), observer);
  const peak = +event.peak.time.date;
  if (event.kind !== 'total' || peak < midnight || peak >= midnight + 86400000)
    throw new RangeError('No 2027 total eclipse at this station');
  const begin = +event.total_begin.time.date, end = +event.total_end.time.date;
  const start = visibleLimit(observer, +event.partial_begin.time.date, begin);
  const finish = visibleLimit(observer, +event.partial_end.time.date, end);
  // A nonlinear film strip slows down near contact to reveal the last sliver
  // of sunlight. These are control positions, never fractions of real time.
  const keys = [[0, start], [370, begin - 160000], [390, begin - 7000],
    [400, begin], [500, peak], [600, end], [610, end + 7000],
    [630, end + 160000], [1000, finish]];
  return { index, observer, keys, peak, begin, end };
}

// Area of intersection in the SAME plane used for the two displayed discs,
// normalized by the solar area. This is neither magnitude nor irradiance.
export function coveredArea(distance, ratio) {
  if (distance >= 1 + ratio) return 0;
  if (distance <= Math.abs(1 - ratio)) return Math.min(1, ratio ** 2);
  const segment = cosine => {
    const theta = Math.acos(clamp(cosine, -1, 1));
    return theta - Math.sin(theta) * Math.cos(theta);
  };
  const x = (distance ** 2 + 1 - ratio ** 2) / (2 * distance);
  return clamp((segment(x) + ratio ** 2 * segment((distance - x) / ratio)) / Math.PI, 0, 1);
}

export function localSky(site, position) {
  const step = clamp(position, 0, 1000);
  const k = site.keys.findIndex(([p], i) => i > 0 && step <= p);
  const [u, a] = site.keys[k-1], [v, b] = site.keys[k];
  const time = new Date(a + (b - a) * (step - u) / (v - u));
  const sun = sunAt(site.observer, time);
  const moon = horizontal(site.observer, time, Body.Moon, bodies.moon.radius.value);
  // Project the Moon onto a sky plane looking at the Sun, zenith up,
  // increasing azimuth right. atan2 keeps the separation stable near zero.
  const da = (moon.azimuth - sun.azimuth) * toRad;
  const h = sun.altitude * toRad, m = moon.altitude * toRad;
  const right = Math.cos(m) * Math.sin(da);
  const up = Math.sin(m)*Math.cos(h) - Math.cos(m)*Math.sin(h)*Math.cos(da);
  const cosD = Math.sin(m)*Math.sin(h) + Math.cos(m)*Math.cos(h)*Math.cos(da);
  const distance = Math.atan2(Math.hypot(right, up), cosD) / sun.radius;
  const angle = Math.atan2(-up, right);
  const ratio = moon.radius / sun.radius;
  const gap = distance + 1 - ratio;
  const phase = gap <= 0 ? 'total' : time < site.peak ? 'cover' : 'reveal';
  return {
    time, altitude: sun.altitude, azimuth: sun.azimuth, ratio, distance, angle, gap, phase, covered: coveredArea(distance, ratio),
    dx: distance * Math.cos(angle), dy: distance * Math.sin(angle),
    // Only within the published interval; never invent a path past its ends.
    track: (time.getTime() - firstSample) / 120000,
  };
}
