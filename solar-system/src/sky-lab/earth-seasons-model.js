import { Body, Ecliptic, EquatorFromVector, GeoVector, HelioVector, MakeTime, Seasons } from 'astronomy-engine';
import { AU_KM } from '../physics/definitions.js';

export const SEASONS_YEAR = 2026;
export const SEASONS_START_MS = Date.UTC(SEASONS_YEAR, 0, 1, 12, 0, 0);
export const SEASONS_DAYS = 365;
export const SOLAR_CONSTANT_W_M2 = 1361; // TSI nominal (IAU 2015 / Kopp & Lean)
export const OBLIQUITY_DEG = 23.4366;

export const SEASON_LOCATIONS = Object.freeze([
  { id: 'beijing', name: '北京', latDeg: 39.9, tag: '39.9°N' },
  { id: 'equator', name: '赤道', latDeg: 0.0, tag: '0.0°' },
  { id: 'arctic', name: '北极圈', latDeg: 66.6, tag: '66.6°N' },
  { id: 'sydney', name: '悉尼', latDeg: -33.9, tag: '33.9°S' },
]);

/**
 * Exact daily top-of-atmosphere solar insolation Q (MJ/m^2/day) via Berger / Milankovitch integral,
 * exact noon solar altitude, and exact astronomical daylight duration (hours).
 */
export function insolationAt(latDeg, decDeg, rAu) {
  const phi = latDeg * Math.PI / 180;
  const dec = decDeg * Math.PI / 180;
  const noonAltDeg = Math.max(0, 90 - Math.abs(latDeg - decDeg));
  const cosH0 = -Math.tan(phi) * Math.tan(dec);
  let H0;
  if (cosH0 <= -1) H0 = Math.PI;        // 24h midnight sun
  else if (cosH0 >= 1) H0 = 0;          // 0h polar night
  else H0 = Math.acos(cosH0);

  const daylightHours = (24 / Math.PI) * H0;
  const invR2 = 1 / (rAu * rAu);
  const dailyMJ = (86400 / Math.PI) * (SOLAR_CONSTANT_W_M2 * 1e-6) * invR2
    * (H0 * Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.sin(H0));
  const peakFluxWm2 = SOLAR_CONSTANT_W_M2 * invR2 * Math.sin(noonAltDeg * Math.PI / 180);

  return {
    noonAltDeg,
    daylightHours,
    dailyMJ: Math.max(0, dailyMJ),
    peakFluxWm2: Math.max(0, peakFluxWm2),
    beamAreaFactor: noonAltDeg > 1 ? 1 / Math.sin(noonAltDeg * Math.PI / 180) : Infinity,
  };
}

/**
 * Evaluate exact Earth heliocentric state, solar declination, Earth-Sun distance,
 * and seasonal insolation for all curated observer latitudes at `dayOfYear` (0..365).
 */
export function seasonStateAt(dayOfYear, locationId = 'beijing') {
  const day = Math.max(0, Math.min(SEASONS_DAYS, dayOfYear));
  const timeMs = SEASONS_START_MS + day * 86400_000;
  const t = MakeTime(new Date(timeMs));
  const earthHelio = HelioVector(Body.Earth, t);
  const ecl = Ecliptic(earthHelio);
  const rAu = Math.hypot(earthHelio.x, earthHelio.y, earthHelio.z);
  const distKm = rAu * AU_KM;

  const sunGeo = GeoVector(Body.Sun, t, false);
  const eq = EquatorFromVector(sunGeo);
  const decDeg = eq.dec;

  const loc = SEASON_LOCATIONS.find((l) => l.id === locationId) || SEASON_LOCATIONS[0];
  const metrics = insolationAt(loc.latDeg, decDeg, rAu);

  return {
    day,
    timeMs,
    dateStr: new Date(timeMs).toISOString().slice(0, 10),
    rAu,
    distKm,
    earthLonRad: ecl.elon * Math.PI / 180,
    decDeg,
    location: loc,
    ...metrics,
  };
}

/**
 * Sample the entire 2026 tropical year, locating exact perihelion, aphelion,
 * and solstice/equinox day indices.
 */
export function sampleSeasonYear(locationId = 'beijing', steps = 182) {
  const samples = [];
  let perihelion = null;
  let aphelion = null;
  let maxQ = null;
  let minQ = null;
  for (let i = 0; i <= steps; i++) {
    const day = (i / steps) * SEASONS_DAYS;
    const s = seasonStateAt(day, locationId);
    samples.push(s);
    if (!perihelion || s.rAu < perihelion.rAu) perihelion = s;
    if (!aphelion || s.rAu > aphelion.rAu) aphelion = s;
    if (!maxQ || s.dailyMJ > maxQ.dailyMJ) maxQ = s;
    if (!minQ || s.dailyMJ < minQ.dailyMJ) minQ = s;
  }

  const astroSeasons = Seasons(SEASONS_YEAR);
  const dayOf = (d) => (d.getTime() - SEASONS_START_MS) / 86400_000;
  const milestones = {
    perihelionDay: perihelion.day,
    aphelionDay: aphelion.day,
    marEquinoxDay: dayOf(astroSeasons.mar_equinox.date),
    junSolsticeDay: dayOf(astroSeasons.jun_solstice.date),
    sepEquinoxDay: dayOf(astroSeasons.sep_equinox.date),
    decSolsticeDay: dayOf(astroSeasons.dec_solstice.date),
  };

  return { samples, perihelion, aphelion, maxQ, minQ, milestones };
}
