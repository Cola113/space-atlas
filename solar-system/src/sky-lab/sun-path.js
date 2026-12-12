import { HelioState } from 'astronomy-engine';
import { Vector3 } from 'three';
import { AU_KM } from '../physics/definitions.js';
import { bodyOrientation } from '../physics/orientation.js';
import { physicalTime } from '../physics/time.js';
import { landingSites, horizonAngles } from '../surface/geometry.js';

const RAD = Math.PI / 180;
const DAY = 86400000;
const ANCHOR = Date.UTC(2025, 0, 1);
const EARTH = landingSites.earth, MARS = landingSites.mars;
const eastDegrees = angle => ((angle + 540) % 360) - 180;

// NASA GISS, Mars24 algorithm C-2. Each increment is a mean Martian solar
// day, not a sidereal rotation and not a terrestrial day. TT−UTC is constant
// in the interval used here (2025–26). Sites store east-positive longitudes.
export const SOL_DAYS = 1.0274912517;
const localSol = (physicalTime(new Date(ANCHOR)).astronomy.tt - 4.5) / SOL_DAYS
  + 44796 - .0009626 + eastDegrees(MARS.longitude) / 360;
const start = {
  mars: ANCHOR - (localSol - Math.floor(localSol)) * SOL_DAYS * DAY,
  earth: ANCHOR - (eastDegrees(EARTH.longitude) / 360) * DAY,
};

export function solarDate(id, day, minutes) {
  return new Date(start[id] + (day + minutes / 1440) * (id === 'mars' ? SOL_DAYS : 1) * DAY);
}

export function sunAt(site, day, minutes) {
  const date = solarDate(site.id, day, minutes);
  const time = physicalTime(date);
  const planet = HelioState(site.body, time.astronomy);
  const axis = bodyOrientation(site.id, time);
  const lon = site.longitude * RAD, lat = site.latitude * RAD;
  // Same local observer as surfaceFrame, without materializing the full
  // state of every body for every exposure. +X east, +Y up, -Z north.
  const equator = axis.prime.clone().multiplyScalar(Math.cos(lon)).addScaledVector(axis.east, Math.sin(lon));
  const up = equator.clone().multiplyScalar(Math.cos(lat)).addScaledVector(axis.north, Math.sin(lat)).normalize();
  const east = axis.north.clone().cross(equator).normalize();
  const north = up.clone().cross(east).normalize();
  const sun = new Vector3().copy(planet).multiplyScalar(-AU_KM);
  const hourAngle = Math.atan2(-sun.dot(east), sun.dot(equator));
  const difference = 720 + hourAngle * 720 / Math.PI - minutes;
  sun.addScaledVector(up, -(site.radiusKm + .00165)).normalize();
  const direction = new Vector3(sun.dot(east), sun.dot(up), -sun.dot(north));
  return { date, day, direction, ...horizonAngles(direction), above: direction.y > 0,
    minutesFast: (difference + 2160) % 1440 - 720 };
}

// A fixed, level camera per clock setting, centered on a hypothetical
// zero-declination Sun at this *mean* hour angle. No per-date recentering,
// azimuth-wrap jump, or auto-exposure that could create a false figure eight.
export function skyCamera(latitude, minutes) {
  const hour = (minutes - 720) * Math.PI / 720, lat = latitude * RAD;
  const forward = new Vector3(-Math.sin(hour), Math.cos(hour) * Math.cos(lat), Math.cos(hour) * Math.sin(lat));
  const right = forward.clone().cross(new Vector3(0, 1, 0)).normalize();
  const up = right.clone().cross(forward);
  return {
    // Horizontal horizon line in gnomonic coordinates; positive y is down.
    horizon: forward.y / up.y,
    project(direction) {
      const d = direction.dot(forward);
      return { x: direction.dot(right) / d, y: -direction.dot(up) / d };
    },
  };
}

export function sunPath(id, minutes) {
  const site = id === 'mars' ? MARS : EARTH;
  const camera = skyCamera(site.latitude, minutes);
  // Sample once per local day while elapsed time < one year: 0..364 Earth
  // days in 2025, 0..668 sols in ~668.6 sols. Never close a partial trace.
  const samples = Array.from({ length: id === 'mars' ? 669 : 365 }, (_, day) => {
    const sample = sunAt(site, day, minutes);
    return { ...sample, ...camera.project(sample.direction) };
  });
  return { id, samples, minutes, horizon: camera.horizon, visible: samples.filter(s => s.above).length };
}
