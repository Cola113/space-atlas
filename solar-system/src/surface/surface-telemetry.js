import { physicalData } from '../physical-scale.js';

export const STANDARD_GRAVITY_M_S2 = 9.80665;

// Authoritative NASA/JPL SSD & mission-published GM values (km^3/s^2) for all 31 landable bodies.
// Small irregular bodies note approximate mean-sphere gravity (local gravity varies with shape and spin).
export const LANDABLE_GM_KM3_S2 = Object.freeze({
  mercury: { gm: 22031.86855, source: 'JPL SSD / MESSENGER' },
  venus: { gm: 324858.592, source: 'JPL SSD / Magellan' },
  earth: { gm: 398600.4355, source: 'JPL DE440 / IAU' },
  moon: { gm: 4902.8001, source: 'JPL DE440 / GRAIL' },
  mars: { gm: 42828.3758, source: 'JPL SSD / MRO' },
  phobos: { gm: 7.0875e-4, source: 'Mars Express (Pätzold 2014)', irregular: true },
  deimos: { gm: 9.6156e-5, source: 'JPL MAR099', irregular: true },
  ceres: { gm: 62.6284, source: 'Dawn (Park 2019)' },
  vesta: { gm: 17.2882, source: 'Dawn (Russell 2012)', irregular: true },
  bennu: { gm: 4.892e-9, source: 'OSIRIS-REx (Scheeres 2020)', irregular: true },
  'comet-67p': { gm: 6.662e-7, source: 'Rosetta (Pätzold 2016)', irregular: true },
  metis: { gm: 2.4e-3, source: '均值密度估算', irregular: true, approx: true },
  amalthea: { gm: 0.138, source: 'Galileo (Anderson 2005)', irregular: true },
  io: { gm: 5959.915, source: 'JPL JUP365' },
  europa: { gm: 3202.712, source: 'JPL JUP365' },
  ganymede: { gm: 9887.833, source: 'JPL JUP365' },
  callisto: { gm: 7179.283, source: 'JPL JUP365' },
  pan: { gm: 3.3e-4, source: 'Cassini (Porco 2007)', irregular: true },
  mimas: { gm: 2.5035, source: 'JPL SAT441 / Cassini' },
  enceladus: { gm: 7.2104, source: 'JPL SAT441 / Cassini' },
  tethys: { gm: 41.2105, source: 'JPL SAT441 / Cassini' },
  dione: { gm: 73.1146, source: 'JPL SAT441 / Cassini' },
  rhea: { gm: 153.9426, source: 'JPL SAT441 / Cassini' },
  titan: { gm: 8978.138, source: 'JPL SAT441 / Cassini' },
  hyperion: { gm: 0.3727, source: 'Cassini (Thomas 2007)', irregular: true },
  iapetus: { gm: 120.515, source: 'JPL SAT441 / Cassini' },
  ariel: { gm: 83.4634, source: 'JPL URA184 / Voyager 2' },
  miranda: { gm: 4.3, source: 'JPL URA184 / Voyager 2' },
  umbriel: { gm: 85.1, source: 'JPL URA184 / Voyager 2' },
  titania: { gm: 226.9437, source: 'JPL URA184 / Voyager 2' },
  oberon: { gm: 205.3234, source: 'JPL URA184 / Voyager 2' },
  proteus: { gm: 2.6, source: '均值密度估算', irregular: true, approx: true },
  triton: { gm: 1428.495, source: 'JPL NEP098 / Voyager 2' },
  pluto: { gm: 869.61, source: 'New Horizons (Stern 2015)' },
  charon: { gm: 105.88, source: 'New Horizons (Stern 2015)' },
  haumea: { gm: 267.4, source: 'Ragozzine & Brown (2009)', irregular: true },
});

function formatDropTime(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return '—';
  if (seconds < 60) return `${seconds.toFixed(seconds < 10 ? 2 : 1)} 秒`;
  return `${(seconds / 60).toFixed(1)} 分钟`;
}

function formatEscapeSpeed(kmS) {
  if (!Number.isFinite(kmS) || kmS <= 0) return '—';
  if (kmS < 0.5) return `${(kmS * 1000).toFixed(kmS * 1000 < 10 ? 2 : 1)} m/s`;
  return `${kmS.toFixed(2)} km/s`;
}

export function computeSurfaceGravity(bodyId) {
  const entry = LANDABLE_GM_KM3_S2[bodyId];
  const radiusKm = physicalData[bodyId]?.radiusKm;
  if (!entry || !Number.isFinite(radiusKm) || radiusKm <= 0) return null;

  // g [m/s^2] = (GM [km^3/s^2] / R^2 [km^2]) * 1000
  const gMs2 = (entry.gm / (radiusKm * radiusKm)) * 1000;
  const gEarth = gMs2 / STANDARD_GRAVITY_M_S2;
  const escapeKmS = Math.sqrt((2 * entry.gm) / radiusKm);
  const drop1mSec = Math.sqrt(2 / gMs2);

  const gStr = gMs2 >= 0.1
    ? `${gMs2.toFixed(2)} m/s²`
    : gMs2 >= 0.001
      ? `${gMs2.toFixed(4)} m/s²`
      : `${gMs2.toExponential(2)} m/s²`;
  const ratioStr = gEarth >= 0.01 ? `${gEarth.toFixed(gEarth >= 0.1 ? 2 : 3)} g₀` : `${(gEarth * 1000).toFixed(2)}×10⁻³ g₀`;
  const approxPrefix = entry.approx ? '约 ' : '';
  const summary = `${approxPrefix}${gStr}（${ratioStr}）· 1 m 跌落 ${formatDropTime(drop1mSec)} · 逃逸 ${formatEscapeSpeed(escapeKmS)}`;

  return {
    gMs2,
    gEarth,
    escapeKmS,
    drop1mSec,
    irregular: Boolean(entry.irregular),
    approx: Boolean(entry.approx),
    source: entry.source,
    summary,
  };
}

export function formatSurfaceSkyState({
  sunAltitudeDeg,
  sunDiameterDeg,
  sunVisibleFraction = 1,
  parentName = '',
  parentPhaseFraction = null,
  isOpaqueAtmosphere = false,
}) {
  let daylightLabel;
  if (sunAltitudeDeg > 0 && sunVisibleFraction < 0.98) {
    daylightLabel = sunVisibleFraction <= 0.01
      ? '主星全食中'
      : `主星偏食（太阳被遮 ${Math.round((1 - sunVisibleFraction) * 100)}%）`;
  } else if (sunAltitudeDeg > 0) {
    daylightLabel = isOpaqueAtmosphere ? '浓厚云雾白昼' : '白昼';
  } else if (sunAltitudeDeg > -6) {
    daylightLabel = '民用晨昏';
  } else if (sunAltitudeDeg > -18) {
    daylightLabel = '天文晨昏';
  } else {
    daylightLabel = '黑夜';
  }

  const sunDiamText = Number.isFinite(sunDiameterDeg)
    ? sunDiameterDeg >= 0.1
      ? `日面视径 ${sunDiameterDeg.toFixed(2)}°`
      : `日面视径 ${(sunDiameterDeg * 60).toFixed(1)}′`
    : '';
  const phaseText = Number.isFinite(parentPhaseFraction) && parentName && parentName !== '太阳'
    ? `${parentName}相位受光 ${Math.round(Math.max(0, Math.min(1, parentPhaseFraction)) * 100)}%`
    : '';

  return [daylightLabel, sunDiamText, phaseText].filter(Boolean).join(' · ');
}
