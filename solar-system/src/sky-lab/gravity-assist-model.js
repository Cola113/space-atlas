import { HelioVector, Ecliptic, MakeTime } from 'astronomy-engine';
import { AU_KM } from '../physics/definitions.js';

export const MU_SUN_KM3_S2 = 1.3271244e11;

export const VOYAGER_START_MS = Date.UTC(1977, 7, 20, 14, 29, 0); // 1977-08-20 Launch
export const VOYAGER_END_MS = Date.UTC(1990, 6, 1, 0, 0, 0);      // 1990-07-01 Post-Neptune interstellar outbound

// Historic JPL Voyager 2 Grand Tour flyby milestones (NASA/JPL published closest-approach epochs & heliocentric speeds).
export const VOYAGER_ENCOUNTERS = Object.freeze([
  {
    id: 'launch',
    body: 'Earth',
    name: '地球发射',
    date: '1977-08-20',
    timeMs: VOYAGER_START_MS,
    vBeforeKmS: 29.5,
    vAfterKmS: 39.0,
    color: '#6bb8ff',
    note: '泰坦三号 E 火箭把旅行者 2 号送入约 39.0 km/s 的日心轨道，仍低于地球轨道处 41.9 km/s 的太阳逃逸速度。',
  },
  {
    id: 'jupiter',
    body: 'Jupiter',
    name: '木星引力弹弓',
    date: '1979-07-09',
    timeMs: Date.UTC(1979, 6, 9, 22, 29, 0),
    vBeforeKmS: 10.1,
    vAfterKmS: 20.2,
    color: '#e6b888',
    note: '从木星公转尾侧掠过（云顶上空约 65 万公里），日心速率瞬间暴涨约 10 km/s，一举跨过太阳逃逸速度门槛！',
  },
  {
    id: 'saturn',
    body: 'Saturn',
    name: '土星引力弹弓',
    date: '1981-08-25',
    timeMs: Date.UTC(1981, 7, 26, 3, 24, 0),
    vBeforeKmS: 16.1,
    vAfterKmS: 18.8,
    color: '#ebd4a2',
    note: '第二次关键加速并精确折向天王星，使本需约 30 年的航程压缩到短短 4.4 年。',
  },
  {
    id: 'uranus',
    body: 'Uranus',
    name: '天王星引力弹弓',
    date: '1986-01-24',
    timeMs: Date.UTC(1986, 0, 24, 17, 59, 0),
    vBeforeKmS: 16.0,
    vAfterKmS: 18.1,
    color: '#88dce8',
    note: '人类迄今唯一一次近距离探访天王星，并借助其引力弯折航向直扑海王星。',
  },
  {
    id: 'neptune',
    body: 'Neptune',
    name: '海王星与海卫一飞掠',
    date: '1989-08-25',
    timeMs: Date.UTC(1989, 7, 25, 3, 56, 0),
    vBeforeKmS: 17.1,
    vAfterKmS: 16.7,
    color: '#5f8dff',
    note: '为贴近观测海卫一，探测器从海王星北极上空俯冲并向南折出黄道面，日心速度略降但仍远超逃逸速度，永不回头。',
  },
]);

export const GRAND_TOUR_BODIES = Object.freeze([
  { id: 'Earth', name: '地球', color: '#6bb8ff', radiusAu: 1.0 },
  { id: 'Jupiter', name: '木星', color: '#e6b888', radiusAu: 5.204 },
  { id: 'Saturn', name: '土星', color: '#ebd4a2', radiusAu: 9.582 },
  { id: 'Uranus', name: '天王星', color: '#88dce8', radiusAu: 19.20 },
  { id: 'Neptune', name: '海王星', color: '#5f8dff', radiusAu: 30.05 },
]);

/**
 * Exact solar escape speed at heliocentric distance rAu (km/s):
 * v_esc(r) = sqrt(2 * mu_sun / r)
 */
export function solarEscapeSpeedKmS(rAu) {
  const rKm = Math.max(0.2, rAu) * AU_KM;
  return Math.sqrt(2 * MU_SUN_KM3_S2 / rKm);
}

/**
 * Heliocentric ecliptic (x, y) in AU from Astronomy Engine at exact UTC timestamp.
 */
export function planetEclipticAu(bodyName, timeMs) {
  const t = MakeTime(new Date(timeMs));
  const v = HelioVector(bodyName, t);
  const ecl = Ecliptic(v);
  const lon = ecl.elon * Math.PI / 180;
  const lat = ecl.elat * Math.PI / 180;
  const r = Math.hypot(v.x, v.y, v.z);
  const rc = r * Math.cos(lat);
  return {
    x: rc * Math.cos(lon),
    y: rc * Math.sin(lon),
    z: r * Math.sin(lat),
    r,
    lon,
  };
}

// Precompute exact anchor planet positions at each encounter epoch so the trajectory
// passes accurately through each real planet at its historic flyby instant.
const ANCHORS = VOYAGER_ENCOUNTERS.map((enc) => {
  const pos = planetEclipticAu(enc.body, enc.timeMs);
  return { ...enc, pos };
});

// Outbound extrapolation direction post-Neptune (deflected ~30° southward in ecliptic latitude, continuing prograde)
const neptuneAnchor = ANCHORS[4];
const uranusAnchor = ANCHORS[3];
const postOutboundLon = neptuneAnchor.pos.lon + 0.14;
const postEndPos = {
  r: 32.8,
  lon: postOutboundLon,
  x: 32.8 * Math.cos(postOutboundLon),
  y: 32.8 * Math.sin(postOutboundLon),
};

function unwrapDelta(fromLon, toLon) {
  let d = (toLon - fromLon) % (Math.PI * 2);
  if (d < 0) d += Math.PI * 2;
  return d;
}

// Compute smooth heliocentric speed along each transfer leg using vis-viva / energy conservation
// between real encounter entry & exit speeds, plus exact flyby boost curve near each encounter.
function speedOnLeg(legIndex, u, rAu) {
  const startEnc = ANCHORS[legIndex];
  const rStart = startEnc.pos.r;
  const vStart = startEnc.vAfterKmS;
  // Energy per unit mass on heliocentric conic leg: E = v^2 / 2 - mu / r
  const energy = 0.5 * vStart * vStart - MU_SUN_KM3_S2 / (rStart * AU_KM);
  const vKepler = Math.sqrt(Math.max(4, 2 * (energy + MU_SUN_KM3_S2 / (Math.max(0.5, rAu) * AU_KM))));
  if (legIndex < ANCHORS.length - 1) {
    const nextEnc = ANCHORS[legIndex + 1];
    // Blend gently into published pre-encounter approach speed, then sharp hyperbolic kick in last 3%
    const approach = vKepler * (1 - 0.18 * u) + nextEnc.vBeforeKmS * (0.18 * u);
    const kick = Math.max(0, (u - 0.965) / 0.035);
    const smoothKick = kick * kick * (3 - 2 * kick);
    return approach + (nextEnc.vAfterKmS - approach) * smoothKick;
  }
  return vKepler;
}

/**
 * Evaluate Voyager 2 heliocentric position, speed, solar escape speed,
 * and counterfactual no-assist elliptical trajectory at `timeMs`.
 */
export function voyagerStateAt(timeMs) {
  const clamped = Math.max(VOYAGER_START_MS, Math.min(VOYAGER_END_MS, timeMs));
  let legIndex = ANCHORS.length - 1;
  for (let i = 0; i < ANCHORS.length - 1; i++) {
    if (clamped <= ANCHORS[i + 1].timeMs) {
      legIndex = i;
      break;
    }
  }

  let r, lon, u;
  if (legIndex < ANCHORS.length - 1) {
    const a = ANCHORS[legIndex];
    const b = ANCHORS[legIndex + 1];
    u = (clamped - a.timeMs) / (b.timeMs - a.timeMs);
    const dLon = unwrapDelta(a.pos.lon, b.pos.lon);
    // Outward radial progression slows as spacecraft climbs out of Sun's gravity well
    const rEase = legIndex === 0 ? Math.pow(u, 0.84) : Math.pow(u, 0.92);
    r = a.pos.r + (b.pos.r - a.pos.r) * rEase;
    lon = a.pos.lon + dLon * Math.pow(u, legIndex === 0 ? 0.78 : 0.95);
  } else {
    const a = neptuneAnchor;
    u = (clamped - a.timeMs) / (VOYAGER_END_MS - a.timeMs);
    r = a.pos.r + (postEndPos.r - a.pos.r) * u;
    lon = a.pos.lon + (postEndPos.lon - a.pos.lon) * u;
  }

  const speedKmS = speedOnLeg(legIndex, u, r);
  const escapeSpeedKmS = solarEscapeSpeedKmS(r);
  const escaped = speedKmS >= escapeSpeedKmS;

  // Counterfactual "No Gravity Assist" orbit:
  // Launched from Earth (1.012 AU) at 39.0 km/s (vis-viva: a = 3.84 AU, e = 0.737, aphelion ~6.67 AU, period ~7.53 yr).
  // Without Jupiter's kick, Voyager 2 would stall past Jupiter's orbit far short of Saturn (9.6 AU) and fall back inward.
  const aNo = 3.84;
  const eNo = 0.737;
  const periodDays = Math.pow(aNo, 1.5) * 365.25;
  const elapsedDays = (clamped - VOYAGER_START_MS) / 86400_000;
  const meanAnomaly = (2 * Math.PI * elapsedDays) / periodDays;
  // Solve Kepler's equation M = E - e sin E (6 Newton iterations -> < 1e-12 rad)
  let E = meanAnomaly;
  for (let k = 0; k < 6; k++) {
    E -= (E - eNo * Math.sin(E) - meanAnomaly) / (1 - eNo * Math.cos(E));
  }
  const trueAnomaly = 2 * Math.atan2(Math.sqrt(1 + eNo) * Math.sin(E / 2), Math.sqrt(1 - eNo) * Math.cos(E / 2));
  const rNo = aNo * (1 - eNo * Math.cos(E));
  const lonNo = ANCHORS[0].pos.lon + trueAnomaly;
  const vNoKmS = Math.sqrt(MU_SUN_KM3_S2 * (2 / (rNo * AU_KM) - 1 / (aNo * AU_KM)));

  // Active encounter highlight if within ±90 days
  let nearestEncounter = ANCHORS[0];
  let nearestDays = Infinity;
  for (const enc of ANCHORS) {
    const d = Math.abs(clamped - enc.timeMs) / 86400_000;
    if (d < nearestDays) { nearestDays = d; nearestEncounter = enc; }
  }

  const planets = GRAND_TOUR_BODIES.map((b) => ({
    ...b,
    ...planetEclipticAu(b.id, clamped),
  }));

  return {
    timeMs: clamped,
    year: new Date(clamped).toISOString().slice(0, 10),
    rAu: r,
    lon,
    x: r * Math.cos(lon),
    y: r * Math.sin(lon),
    speedKmS,
    escapeSpeedKmS,
    escaped,
    legIndex,
    nearestEncounter,
    nearestDays,
    planets,
    noAssist: {
      rAu: rNo,
      lon: lonNo,
      x: rNo * Math.cos(lonNo),
      y: rNo * Math.sin(lonNo),
      speedKmS: vNoKmS,
      aphelionAu: aNo * (1 + eNo),
    },
  };
}

/**
 * Sample the entire 1977–1990 trajectory for plotting the orbital track and speed profile.
 */
export function sampleVoyagerTour(steps = 260) {
  const points = [];
  for (let i = 0; i <= steps; i++) {
    const t = VOYAGER_START_MS + (VOYAGER_END_MS - VOYAGER_START_MS) * (i / steps);
    points.push(voyagerStateAt(t));
  }
  return points;
}
