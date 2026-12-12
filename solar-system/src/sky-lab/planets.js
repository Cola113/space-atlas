import { HelioState, RotateState, Rotation_EQJ_ECL } from 'astronomy-engine';
import { Vector3 } from 'three';
import { physicalTime } from '../physics/time.js';
import { AU_KM, physicalDefinitions } from '../physics/definitions.js';
import { angularDiameter } from '../surface/geometry.js';
import { equatorialDirection } from '../sky-coordinates.js';

// Same heliocentric J2000 vectors and TT as PhysicalState.frame, without touching
// its live cache or solving the other planets and moons for hundreds of dates.
export const DAY = 86400000;
export const START = Date.UTC(2024, 8, 19);
export const MARS_END = (Date.UTC(2025, 4, 18) - START) / DAY;
export const VENUS_END = (Date.UTC(2025, 4, 31) - START) / DAY;
export const dayUTC = day => new Date(START + day * DAY);
export const dayNumber = date => (Date.parse(date) - START) / DAY;
const toDeg = 180 / Math.PI;
const ecliptic = Rotation_EQJ_ECL();

export function starPosition([id, ra, dec, magnitude, colourIndex]) {
  const v = equatorialDirection(ra, dec);
  // EQJ -> ECL is a rotation about the J2000 equinox. Use the same fixed
  // columns as the planets; rotating to each day's true equinox shifts the grid.
  const { rot } = ecliptic;
  const y = v.y * rot[1][1] + v.z * rot[2][1];
  const z = v.y * rot[1][2] + v.z * rot[2][2];
  return { id, magnitude, colourIndex, lon: Math.atan2(y, v.x) * toDeg, lat: Math.asin(z) * toDeg };
}

export function marsAt(day) {
  const time = physicalTime(dayUTC(day)).astronomy;
  const earth = RotateState(ecliptic, HelioState('Earth', time));
  const mars = RotateState(ecliptic, HelioState('Mars', time));
  const x = mars.x - earth.x, y = mars.y - earth.y, z = mars.z - earth.z;
  const vx = mars.vx - earth.vx, vy = mars.vy - earth.vy;
  return {
    day, earth, mars,
    distanceKm: Math.hypot(x, y, z) * AU_KM,
    lon: Math.atan2(y, x) * toDeg, lat: Math.atan2(z, Math.hypot(x, y)) * toDeg,
    // Derivative of atan2, in degrees/day. A station in longitude need not be
    // stationary in latitude. The loop is in the sky, not in either orbit.
    rate: (x * vy - y * vx) / (x * x + y * y) * toDeg,
    alignment: earth.x * mars.y - earth.y * mars.x,
  };
}

function roots(series, key) {
  const events = [];
  for (let i = 1; i < series.length; i++) {
    if (Math.sign(series[i - 1][key]) === Math.sign(series[i][key])) continue;
    let a = series[i - 1], b = series[i];
    for (let n = 0; n < 14; n++) {
      const mid = marsAt((a.day + b.day) / 2);
      if (Math.sign(mid[key]) === Math.sign(a[key])) a = mid;
      else b = mid;
    }
    events.push(marsAt((a.day + b.day) / 2));
  }
  return events;
}

export function marsLoop() {
  const days = Array.from({ length: MARS_END + 1 }, (_, day) => marsAt(day));
  const [first, last] = roots(days, 'rate');
  const [opposition] = roots(days, 'alignment').filter(({ earth, mars }) => earth.x * mars.x + earth.y * mars.y > 0);
  const orbit = id => {
    const period = physicalDefinitions.bodies[id.toLowerCase()].orbit.periodDays;
    // Just the reference track: actual dated positions above are not interpolated.
    return Array.from({ length: 181 }, (_, i) => {
      const time = physicalTime(dayUTC(opposition.day + period * (i / 180 - .5))).astronomy;
      return RotateState(ecliptic, HelioState(id, time));
    });
  };
  return { days, first, opposition, last, earthOrbit: orbit('Earth'), marsOrbit: orbit('Mars') };
}

export function venusAt(day) {
  const time = physicalTime(dayUTC(day)).astronomy;
  const earth = new Vector3().copy(HelioState('Earth', time));
  const venus = new Vector3().copy(HelioState('Venus', time));
  const line = venus.clone().sub(earth);
  const distanceKm = line.length() * AU_KM;
  line.normalize();
  // The apparent disc is north-up, east-left, always at the same arcsec/px.
  // Screen x and y are west and south; z is toward the terrestrial observer.
  const east = new Vector3(0, 0, 1).cross(line).normalize();
  const north = line.clone().cross(east);
  const sun = venus.negate().normalize();
  const light = new Vector3(-sun.dot(east), -sun.dot(north), -sun.dot(line));
  const diameter = angularDiameter(physicalDefinitions.bodies.venus.radius.value, distanceKm) * toDeg * 3600;
  return { day, distanceKm, diameter, light, east, north, line, fraction: (1 + light.z) / 2,
    elongation: line.angleTo(earth.negate()) * toDeg };
}
