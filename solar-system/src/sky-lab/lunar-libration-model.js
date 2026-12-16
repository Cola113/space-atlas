import * as THREE from 'three';
import { GeoMoon, HelioVector, MakeTime } from 'astronomy-engine';
import { bodyOrientation } from '../physics/orientation.js';
import { AU_KM } from '../physics/definitions.js';

export const MOON_RADIUS_KM = 1737.4;
// Real 28-day lunation covering full anomalistic (perigee/apogee) & draconic cycles.
export const LIBRATION_START_MS = Date.UTC(2026, 8, 1, 0, 0, 0);
export const LIBRATION_SPAN_DAYS = 28;
export const LIBRATION_END_MS = LIBRATION_START_MS + LIBRATION_SPAN_DAYS * 86400_000;

export const LUNAR_FEATURES = Object.freeze([
  { id: 'crisium', name: '危海', english: 'Mare Crisium', latDeg: 17.0, lonDeg: 59.1, role: '东边缘标尺' },
  { id: 'grimaldi', name: '格里马尔迪坑', english: 'Grimaldi', latDeg: -5.2, lonDeg: -68.6, role: '西边缘标尺' },
  { id: 'plato', name: '柏拉图坑', english: 'Plato', latDeg: 51.6, lonDeg: -9.3, role: '北边缘标尺' },
  { id: 'tycho', name: '第谷坑', english: 'Tycho', latDeg: -43.31, lonDeg: -11.36, role: '南高地标尺' },
]);

const RAD = Math.PI / 180;
const DEG = 180 / Math.PI;

/**
 * Evaluate exact geocentric Moon geometry, optical libration (longitude & latitude),
 * apparent angular size, phase illumination and camera-basis matrix for `discs(['moon'])`.
 */
export function librationAt(timeMs) {
  const date = new Date(timeMs);
  const t = MakeTime(date);
  const geo = GeoMoon(t); // J2000 equatorial AU, Earth -> Moon
  const earthHelio = HelioVector('Earth', t);
  const moonVec = new THREE.Vector3(geo.x, geo.y, geo.z).multiplyScalar(AU_KM);
  const distanceKm = moonVec.length();
  const moonToEarth = moonVec.clone().negate().normalize(); // unit vector Moon -> Earth (J2000)

  // Unit vector Moon -> Sun in J2000
  const sunFromEarth = new THREE.Vector3(-earthHelio.x, -earthHelio.y, -earthHelio.z).multiplyScalar(AU_KM);
  const moonToSun = sunFromEarth.clone().sub(moonVec).normalize();

  // IAU PCK00011 Moon body-fixed frame in J2000 equatorial coordinates:
  // prime (+X: 0° lon, nearside mean Earth direction), east (+Y: 90°E), north (+Z: north pole)
  const axis = bodyOrientation('moon', date);

  // Sub-Earth selenographic longitude & latitude (optical libration)
  const subX = moonToEarth.dot(axis.prime);
  const subY = moonToEarth.dot(axis.east);
  const subZ = THREE.MathUtils.clamp(moonToEarth.dot(axis.north), -1, 1);
  const librationLonDeg = Math.atan2(subY, subX) * DEG;
  const librationLatDeg = Math.asin(subZ) * DEG;

  // Build telescopic camera frame looking from Earth toward Moon, with Moon's north projected UP
  // disc.js convention: camera +X is right (west on sky), +Y is down (south on sky), +Z is toward viewer (Moon->Earth)
  const towardCam = moonToEarth;
  const projNorth = axis.north.clone().addScaledVector(towardCam, -axis.north.dot(towardCam)).normalize();
  const screenDown = projNorth.clone().negate();
  const screenRight = screenDown.clone().cross(towardCam).normalize(); // right-handed: right x down = towardCam

  // Basis mapping screen-space normal n = (nx, ny, nz) to Moon local (prime, east, north):
  // local = [prime·right  prime·down  prime·towardCam; ...] * n
  // Three.js Matrix3.set is row-major, GLSL uniform mat3 multiplies column-major, matching venus.js convention:
  const matrix = [axis.prime, axis.east, axis.north].flatMap(v => [
    v.dot(screenRight),
    v.dot(screenDown),
    v.dot(towardCam),
  ]);

  const light = [
    moonToSun.dot(screenRight),
    moonToSun.dot(screenDown),
    moonToSun.dot(towardCam),
  ];

  // Illuminated fraction from Sun-Moon-Earth phase angle
  const cosElong = THREE.MathUtils.clamp(moonToSun.dot(moonToEarth), -1, 1);
  const illuminatedFraction = 0.5 * (1 + cosElong);

  const angularDiameterRad = 2 * Math.asin(Math.min(1, MOON_RADIUS_KM / distanceKm));
  const angularDiameterArcmin = angularDiameterRad * DEG * 60;

  // Project iconic selenographic features onto normalized disc coordinates (qx, qy in [-1, 1])
  const features = LUNAR_FEATURES.map((f) => {
    const lat = f.latDeg * RAD;
    const lon = f.lonDeg * RAD;
    const cl = Math.cos(lat);
    const localVec = axis.prime.clone().multiplyScalar(cl * Math.cos(lon))
      .addScaledVector(axis.east, cl * Math.sin(lon))
      .addScaledVector(axis.north, Math.sin(lat))
      .normalize();
    return {
      ...f,
      x: localVec.dot(screenRight),
      y: localVec.dot(screenDown),
      z: localVec.dot(towardCam),
    };
  });

  // Geocentric ecliptic-plane angle for the top-down orbital diagram
  const orbitAngleRad = Math.atan2(moonVec.y, moonVec.x);

  return {
    timeMs,
    date,
    distanceKm,
    angularDiameterArcmin,
    librationLonDeg,
    librationLatDeg,
    illuminatedFraction,
    matrix,
    light,
    features,
    orbitAngleRad,
  };
}

/**
 * Sample the entire 28-day lunation once to find exact perigee/apogee bounds
 * and precompute the orbital & libration Lissajous curve.
 */
export function sampleLunation(steps = 112) {
  const samples = [];
  let minDist = Infinity, maxDist = -Infinity;
  let minLon = Infinity, maxLon = -Infinity;
  let minLat = Infinity, maxLat = -Infinity;
  let perigee = null, apogee = null;
  for (let i = 0; i <= steps; i++) {
    const t = LIBRATION_START_MS + (LIBRATION_END_MS - LIBRATION_START_MS) * (i / steps);
    const s = librationAt(t);
    samples.push(s);
    if (s.distanceKm < minDist) { minDist = s.distanceKm; perigee = s; }
    if (s.distanceKm > maxDist) { maxDist = s.distanceKm; apogee = s; }
    if (s.librationLonDeg < minLon) minLon = s.librationLonDeg;
    if (s.librationLonDeg > maxLon) maxLon = s.librationLonDeg;
    if (s.librationLatDeg < minLat) minLat = s.librationLatDeg;
    if (s.librationLatDeg > maxLat) maxLat = s.librationLatDeg;
  }
  return { samples, minDist, maxDist, minLon, maxLon, minLat, maxLat, perigee, apogee };
}
