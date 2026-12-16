import {
  AngleBetween,
  Body,
  Elongation,
  GeoMoon,
  GeoVector,
  HelioVector,
  Illumination,
  MakeTime,
  SearchGlobalSolarEclipse,
  SearchLunarEclipse,
  SearchMaxElongation,
  SearchMoonPhase,
  SearchRelativeLongitude,
  SearchSunLongitude,
  Seasons,
} from 'astronomy-engine';
import { AU_KM } from './physics/definitions.js';
import { findNextJupiterShadowTransit } from './celestial-moments.js';

const C_KM_S = 299792.458;

const SOLAR_ECLIPSE_KIND = {
  total: '日全食',
  annular: '日环食',
  partial: '日偏食',
};

const LUNAR_ECLIPSE_KIND = {
  total: '月全食',
  partial: '月偏食',
  penumbral: '半影月食',
};

function fmtUtc(date) {
  return date.toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
}

export function formatDaysAway(days) {
  if (!Number.isFinite(days) || days < 0) return '即将发生';
  if (days < 1) {
    const hours = Math.max(1, Math.round(days * 24));
    return `约 ${hours} 小时后`;
  }
  if (days < 60) return `约 ${Math.round(days)} 天后`;
  if (days < 540) return `约 ${(days / 30.4375).toFixed(1)} 个月后`;
  return `约 ${(days / 365.25).toFixed(1)} 年后`;
}

function earthPlanetDistanceAu(bodyEnum, time) {
  const e = HelioVector(Body.Earth, time);
  const p = HelioVector(bodyEnum, time);
  return Math.hypot(p.x - e.x, p.y - e.y, p.z - e.z);
}

const METEOR_SHOWERS = Object.freeze([
  { id: 'quadrantids', name: '象限仪座流星雨', lonDeg: 283.15, zhr: '80–120', parent: '小行星 2003 EH1', note: '极大期仅约 6 小时，冬季北半球后半夜观测最佳' },
  { id: 'perseids', name: '英仙座流星雨', lonDeg: 140.0, zhr: '约 100', parent: '109P/斯威夫特-塔特尔彗星', note: '北半球夏季最稳定活跃的三大流星雨之一，亮流星多' },
  { id: 'orionids', name: '猎户座流星雨', lonDeg: 208.0, zhr: '约 20', parent: '1P/哈雷彗星', note: '哈雷彗星留下的高速尘埃流，流星速度约 66 km/s' },
  { id: 'leonids', name: '狮子座流星雨', lonDeg: 235.27, zhr: '约 15', parent: '55P/坦普尔-塔特尔彗星', note: '以高速流星（71 km/s）及历史流星暴闻名的周期性流星群' },
  { id: 'geminids', name: '双子座流星雨', lonDeg: 262.2, zhr: '120–150', parent: '小行星 3200 法厄同', note: '全年最可靠且流量最高的流星雨，母体为近地岩质小行星' },
]);

// IAU 2015 / Archinal et al. (2018) Saturn J2000 north pole direction (RA 40.589°, Dec 83.537°)
const SATURN_POLE_RA = 40.589 * Math.PI / 180;
const SATURN_POLE_DEC = 83.537 * Math.PI / 180;
const SATURN_POLE_J2000 = [
  Math.cos(SATURN_POLE_DEC) * Math.cos(SATURN_POLE_RA),
  Math.cos(SATURN_POLE_DEC) * Math.sin(SATURN_POLE_RA),
  Math.sin(SATURN_POLE_DEC),
];

function saturnRingTiltDeg(time) {
  const g = GeoVector(Body.Saturn, time, true);
  const len = Math.hypot(g.x, g.y, g.z);
  if (!(len > 0)) return 0;
  // Saturn -> Earth unit vector dot Saturn North Pole
  const dot = (-g.x * SATURN_POLE_J2000[0] - g.y * SATURN_POLE_J2000[1] - g.z * SATURN_POLE_J2000[2]) / len;
  return Math.asin(Math.max(-1, Math.min(1, dot))) * 180 / Math.PI;
}

function geocentricSeparationDeg(bodyA, bodyB, time) {
  const va = bodyA === Body.Moon ? GeoMoon(time) : GeoVector(bodyA, time, true);
  const vb = bodyB === Body.Moon ? GeoMoon(time) : GeoVector(bodyB, time, true);
  return AngleBetween(va, vb);
}

function refineMinimum(fn, loMs, hiMs, iterations = 14) {
  let a = loMs;
  let b = hiMs;
  const invPhi = (Math.sqrt(5) - 1) / 2;
  let c = b - (b - a) * invPhi;
  let d = a + (b - a) * invPhi;
  let fc = fn(c);
  let fd = fn(d);
  for (let i = 0; i < iterations; i++) {
    if (fc < fd) {
      b = d;
      d = c;
      fd = fc;
      c = b - (b - a) * invPhi;
      fc = fn(c);
    } else {
      a = c;
      c = d;
      fc = fd;
      d = a + (b - a) * invPhi;
      fd = fn(d);
    }
  }
  const mid = (a + b) / 2;
  return { ms: mid, val: fn(mid) };
}

function findNextMoonPlanetConjunction(startMs) {
  const planets = [
    { body: Body.Venus, id: 'venus', name: '金星' },
    { body: Body.Mars, id: 'mars', name: '火星' },
    { body: Body.Jupiter, id: 'jupiter', name: '木星' },
    { body: Body.Saturn, id: 'saturn', name: '土星' },
  ];
  const stepMs = 4 * 3600_000;
  const totalSteps = 200; // ~33 days (covers a full sidereal month)
  let best = null;
  for (const p of planets) {
    let prev = geocentricSeparationDeg(Body.Moon, p.body, MakeTime(new Date(startMs)));
    let curr = geocentricSeparationDeg(Body.Moon, p.body, MakeTime(new Date(startMs + stepMs)));
    for (let i = 2; i <= totalSteps; i++) {
      const tMs = startMs + i * stepMs;
      const next = geocentricSeparationDeg(Body.Moon, p.body, MakeTime(new Date(tMs)));
      if (curr <= prev && curr <= next && curr < 6.0) {
        const min = refineMinimum(
          (ms) => geocentricSeparationDeg(Body.Moon, p.body, MakeTime(new Date(ms))),
          tMs - 2 * stepMs,
          tMs,
          12,
        );
        if (min.ms > startMs + 600_000 && min.val < 5.5) {
          const elong = Elongation(p.body, MakeTime(new Date(min.ms))).elongation;
          if (elong >= 10 && (!best || min.ms < best.ms)) {
            best = { ...p, ms: min.ms, sepDeg: min.val, elong };
          }
          break;
        }
      }
      prev = curr;
      curr = next;
    }
  }
  return best;
}

function findNextPlanetConjunction(startMs) {
  const pairs = [
    { a: Body.Venus, aId: 'venus', aName: '金星', b: Body.Jupiter, bId: 'jupiter', bName: '木星' },
    { a: Body.Venus, aId: 'venus', aName: '金星', b: Body.Saturn, bId: 'saturn', bName: '土星' },
    { a: Body.Venus, aId: 'venus', aName: '金星', b: Body.Mars, bId: 'mars', bName: '火星' },
    { a: Body.Mars, aId: 'mars', aName: '火星', b: Body.Jupiter, bId: 'jupiter', bName: '木星' },
    { a: Body.Mars, aId: 'mars', aName: '火星', b: Body.Saturn, bId: 'saturn', bName: '土星' },
    { a: Body.Jupiter, aId: 'jupiter', aName: '木星', b: Body.Saturn, bId: 'saturn', bName: '土星' },
  ];
  const stepMs = 24 * 3600_000;
  const totalDays = 400;
  let best = null;
  for (const pair of pairs) {
    let prev = geocentricSeparationDeg(pair.a, pair.b, MakeTime(new Date(startMs)));
    let curr = geocentricSeparationDeg(pair.a, pair.b, MakeTime(new Date(startMs + stepMs)));
    for (let i = 2; i <= totalDays; i++) {
      const tMs = startMs + i * stepMs;
      const next = geocentricSeparationDeg(pair.a, pair.b, MakeTime(new Date(tMs)));
      if (curr <= prev && curr <= next && curr < 4.5) {
        const min = refineMinimum(
          (ms) => geocentricSeparationDeg(pair.a, pair.b, MakeTime(new Date(ms))),
          tMs - 2 * stepMs,
          tMs,
          12,
        );
        if (min.ms > startMs + 3600_000 && min.val < 3.8) {
          const elong = Elongation(pair.b, MakeTime(new Date(min.ms))).elongation;
          if (elong >= 10 && (!best || min.ms < best.ms)) {
            best = { ...pair, ms: min.ms, sepDeg: min.val, elong };
          }
          break;
        }
      }
      prev = curr;
      curr = next;
    }
  }
  return best;
}

function findSaturnRingMilestone(startMs) {
  const stepDays = 10;
  const stepMs = stepDays * 86400_000;
  const maxSteps = 55; // ~1.5 years
  const b0 = saturnRingTiltDeg(MakeTime(new Date(startMs)));
  let prev = b0;
  let prevMs = startMs;
  let maxAbs = { ms: startMs, tilt: b0 };
  for (let i = 1; i <= maxSteps; i++) {
    const tMs = startMs + i * stepMs;
    const tilt = saturnRingTiltDeg(MakeTime(new Date(tMs)));
    if (Math.abs(tilt) > Math.abs(maxAbs.tilt)) {
      maxAbs = { ms: tMs, tilt };
    }
    if ((prev <= 0 && tilt >= 0) || (prev >= 0 && tilt <= 0)) {
      const cross = refineMinimum(
        (ms) => Math.abs(saturnRingTiltDeg(MakeTime(new Date(ms)))),
        prevMs,
        tMs,
        14,
      );
      if (cross.ms > startMs + 3600_000) {
        return { kind: 'crossing', ms: cross.ms, tilt: saturnRingTiltDeg(MakeTime(new Date(cross.ms))), currentTilt: b0 };
      }
    }
    prev = tilt;
    prevMs = tMs;
  }
  // Find first local peak of |tilt| within 1.5 years (seasonal maximum ring opening)
  let p = Math.abs(saturnRingTiltDeg(MakeTime(new Date(startMs))));
  let c = Math.abs(saturnRingTiltDeg(MakeTime(new Date(startMs + stepMs))));
  for (let i = 2; i <= maxSteps; i++) {
    const tMs = startMs + i * stepMs;
    const n = Math.abs(saturnRingTiltDeg(MakeTime(new Date(tMs))));
    if (c >= p && c >= n) {
      const peak = refineMinimum(
        (ms) => -Math.abs(saturnRingTiltDeg(MakeTime(new Date(ms)))),
        tMs - 2 * stepMs,
        tMs,
        12,
      );
      if (peak.ms > startMs + 86400_000) {
        return { kind: 'opening', ms: peak.ms, tilt: saturnRingTiltDeg(MakeTime(new Date(peak.ms))), currentTilt: b0 };
      }
    }
    p = c;
    c = n;
  }
  return { kind: 'opening', ms: maxAbs.ms, tilt: maxAbs.tilt, currentTilt: b0 };
}

function fmtLatLon(lat, lon) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return '';
  const ns = lat >= 0 ? 'N' : 'S';
  const ew = lon >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(1)}°${ns}, ${Math.abs(lon).toFixed(1)}°${ew}`;
}

/**
 * Compute upcoming real astronomical events starting from `fromDate` using
 * Astronomy Engine 2.1.19 (VSOP87 / ELP2000) and the live Galilean shadow transit finder.
 */
export function computeLiveAlmanac(fromDate, provider = null) {
  const rawMs = fromDate instanceof Date ? fromDate.getTime() : Number(fromDate);
  const baseMs = Number.isFinite(rawMs) ? rawMs : Date.now();
  // Keep queries inside well-supported 1900-2100 ephemeris bounds
  const clampedMs = Math.max(Date.UTC(1900, 0, 1), Math.min(Date.UTC(2098, 11, 31), baseMs));
  const startDate = new Date(clampedMs);
  const startTime = MakeTime(startDate);
  const events = [];

  const pushEvent = (item) => {
    const tMs = Date.parse(item.date);
    if (!Number.isFinite(tMs)) return;
    const daysAway = Math.max(0, (tMs - clampedMs) / 86400_000);
    events.push({
      group: 'almanac',
      category: 'orbit',
      playing: false,
      speed: 1000,
      ...item,
      daysAway,
      countdown: formatDaysAway(daysAway),
    });
  };

  // 1. Next Global Solar Eclipse
  try {
    const se = SearchGlobalSolarEclipse(startTime);
    if (se?.peak?.date) {
      const kind = SOLAR_ECLIPSE_KIND[String(se.kind).toLowerCase()] || '日食';
      const loc = fmtLatLon(se.latitude, se.longitude);
      const obs = Number.isFinite(se.obscuration) ? ` · 食分 ${(se.obscuration * 100).toFixed(0)}%` : '';
      pushEvent({
        id: `almanac-solar-eclipse-${se.peak.date.getTime()}`,
        kind: 'eclipse',
        title: `下一次全球${kind}`,
        meta: `地球 · ${se.peak.date.toISOString().slice(0, 10)}`,
        subtitle: fmtUtc(se.peak.date),
        bodyId: 'earth',
        date: se.peak.date.toISOString(),
        cameraMode: 'day-side',
        brief: `${loc ? `食甚中心 ${loc}` : '全球可见日食'}${obs}`,
        summary: `月球本影或伪本影掠过地球日面，食甚时刻 ${fmtUtc(se.peak.date)}。`,
        provenance: 'Astronomy Engine 2.1.19 · VSOP87 / ELP2000 实时日食搜索',
      });
    }
  } catch { /* ignore out-of-range */ }

  // 2. Next Lunar Eclipse
  try {
    const le = SearchLunarEclipse(startTime);
    if (le?.peak?.date) {
      const kind = LUNAR_ECLIPSE_KIND[String(le.kind).toLowerCase()] || '月食';
      const umbra = Number.isFinite(le.obscuration) && le.obscuration > 0
        ? `本影遮蔽 ${(le.obscuration * 100).toFixed(0)}%`
        : '半影食阶段';
      const totalDur = Number.isFinite(le.sd_total) && le.sd_total > 0
        ? ` · 全食约 ${Math.round(le.sd_total * 2)} 分钟`
        : '';
      pushEvent({
        id: `almanac-lunar-eclipse-${le.peak.date.getTime()}`,
        kind: 'eclipse',
        title: `下一次${kind}`,
        meta: `月球 · ${le.peak.date.toISOString().slice(0, 10)}`,
        subtitle: fmtUtc(le.peak.date),
        bodyId: 'moon',
        date: le.peak.date.toISOString(),
        brief: `${umbra}${totalDur}`,
        summary: `月球进入地球阴影区，食甚时刻 ${fmtUtc(le.peak.date)}。`,
        provenance: 'Astronomy Engine 2.1.19 · VSOP87 / ELP2000 实时月食搜索',
      });
    }
  } catch { /* ignore */ }

  // 3. Next Full Moon (with Perigee/Apogee classification)
  try {
    const fm = SearchMoonPhase(180, startTime, 40);
    if (fm?.date) {
      const gv = GeoMoon(fm);
      const distKm = Math.hypot(gv.x, gv.y, gv.z) * AU_KM;
      const tag = distKm < 362500 ? '（近地点超级满月）' : distKm > 403500 ? '（远地点微满月）' : '';
      pushEvent({
        id: `almanac-full-moon-${fm.date.getTime()}`,
        kind: 'moon',
        title: `下一次满月${tag}`,
        meta: `月球 · ${fm.date.toISOString().slice(0, 10)}`,
        subtitle: fmtUtc(fm.date),
        bodyId: 'moon',
        date: fm.date.toISOString(),
        brief: `地月心距 ${Math.round(distKm).toLocaleString('en-US')} km · 望月相位 180°`,
        summary: `地心黄经差达 180°，此时地月距离约 ${Math.round(distKm).toLocaleString('en-US')} km。`,
        provenance: 'Astronomy Engine 2.1.19 · ELP2000 实时月相搜索',
      });
    }
  } catch { /* ignore */ }

  // 4. Outer Planet Oppositions (Mars, Jupiter, Saturn)
  const oppositions = [
    { body: Body.Mars, id: 'mars', name: '火星' },
    { body: Body.Jupiter, id: 'jupiter', name: '木星' },
    { body: Body.Saturn, id: 'saturn', name: '土星' },
  ];
  for (const op of oppositions) {
    try {
      const t = SearchRelativeLongitude(op.body, 0, startTime);
      if (t?.date) {
        const distAu = earthPlanetDistanceAu(op.body, t);
        const distMKm = (distAu * AU_KM) / 1e6;
        const lightMin = (distAu * AU_KM) / C_KM_S / 60;
        pushEvent({
          id: `almanac-opp-${op.id}-${t.date.getTime()}`,
          kind: 'opposition',
          title: `下一次${op.name}冲日`,
          meta: `${op.name} · ${t.date.toISOString().slice(0, 10)}`,
          subtitle: fmtUtc(t.date),
          bodyId: op.id,
          date: t.date.toISOString(),
          brief: `距地 ${distAu.toFixed(2)} AU（${distMKm.toFixed(0)} 百万 km · 光行时 ${lightMin.toFixed(1)} 分）`,
          summary: `地球运行至太阳与${op.name}之间，日地星三者黄经共线，为该会合周期内最佳观测窗口。`,
          provenance: 'Astronomy Engine 2.1.19 · VSOP87 实时冲日搜索',
        });
      }
    } catch { /* ignore */ }
  }

  // 5. Inner Planet Greatest Elongations (Venus, Mercury)
  for (const inner of [
    { body: Body.Venus, id: 'venus', name: '金星' },
    { body: Body.Mercury, id: 'mercury', name: '水星' },
  ]) {
    try {
      const el = SearchMaxElongation(inner.body, startTime);
      if (el?.time?.date) {
        const east = el.visibility === 'evening';
        const label = east ? '东大距' : '西大距';
        pushEvent({
          id: `almanac-elong-${inner.id}-${el.time.date.getTime()}`,
          kind: 'elongation',
          title: `下一次${inner.name}${label}`,
          meta: `${inner.name} · ${el.time.date.toISOString().slice(0, 10)}`,
          subtitle: fmtUtc(el.time.date),
          bodyId: inner.id,
          date: el.time.date.toISOString(),
          brief: `距太阳最大角距 ${el.elongation.toFixed(1)}° · ${east ? '日落后西方低空可见' : '日出前东方低空可见'}`,
          summary: `${inner.name}与太阳的视夹角达到极大值 ${el.elongation.toFixed(1)}°，脱离太阳强光便于观测相位。`,
          provenance: 'Astronomy Engine 2.1.19 · VSOP87 实时大距搜索',
        });
      }
    } catch { /* ignore */ }
  }

  // 6. Next Earth Equinox / Solstice
  try {
    const year = startDate.getUTCFullYear();
    const candidates = [];
    for (const y of [year, year + 1]) {
      const s = Seasons(y);
      candidates.push(
        { name: '春分', time: s.mar_equinox.date, note: '太阳直射赤道北移，全球昼夜平分' },
        { name: '夏至', time: s.jun_solstice.date, note: '太阳直射北回归线 23.44°N，北半球昼最长' },
        { name: '秋分', time: s.sep_equinox.date, note: '太阳直射赤道南移，全球昼夜平分' },
        { name: '冬至', time: s.dec_solstice.date, note: '太阳直射南回归线 23.44°S，北半球昼最短' },
      );
    }
    const nextSeason = candidates.find((c) => c.time.getTime() > clampedMs + 60_000);
    if (nextSeason) {
      pushEvent({
        id: `almanac-season-${nextSeason.time.getTime()}`,
        kind: 'season',
        title: `下一次地球${nextSeason.name}`,
        meta: `地球 · ${nextSeason.time.toISOString().slice(0, 10)}`,
        subtitle: fmtUtc(nextSeason.time),
        bodyId: 'earth',
        date: nextSeason.time.toISOString(),
        cameraMode: 'day-side',
        brief: `${nextSeason.note}`,
        summary: `太阳黄经到达分至点瞬间（${fmtUtc(nextSeason.time)}），地球晨昏线呈现标志性倾角。`,
        provenance: 'Astronomy Engine 2.1.19 · VSOP87 实时二分二至搜索',
      });
    }
  } catch { /* ignore */ }

  // 7. Next Galilean Moon Shadow Transit (if provider supplied)
  if (provider) {
    try {
      const transit = findNextJupiterShadowTransit(startDate, provider, { horizonHours: 96, stepMinutes: 15 });
      if (transit) {
        pushEvent({
          ...transit,
          kind: 'transit',
          title: `下一次${transit.title}`,
        });
      }
    } catch { /* ignore */ }
  }

  // 8. Next Bright Planet–Moon Conjunction (行星合月)
  try {
    const mc = findNextMoonPlanetConjunction(clampedMs);
    if (mc) {
      const d = new Date(mc.ms);
      pushEvent({
        id: `almanac-moon-conj-${mc.id}-${d.getTime()}`,
        kind: 'conjunction',
        title: `下一次${mc.name}合月`,
        meta: `${mc.name} · 月球 · ${d.toISOString().slice(0, 10)}`,
        subtitle: fmtUtc(d),
        bodyId: mc.id,
        date: d.toISOString(),
        brief: `地心最小角距 ${mc.sepDeg.toFixed(1)}° · 距太阳角距 ${mc.elong.toFixed(0)}°`,
        summary: `月球与${mc.name}在地球天球上相距仅 ${mc.sepDeg.toFixed(1)}°（${fmtUtc(d)}），双星伴月易于肉眼与双筒辨识。`,
        provenance: 'Astronomy Engine 2.1.19 · VSOP87 / ELP2000 实时行星合月搜索',
      });
    }
  } catch { /* ignore */ }

  // 9. Next Bright Planet–Planet Conjunction (行星相合)
  try {
    const pc = findNextPlanetConjunction(clampedMs);
    if (pc) {
      const d = new Date(pc.ms);
      pushEvent({
        id: `almanac-planet-conj-${pc.aId}-${pc.bId}-${d.getTime()}`,
        kind: 'conjunction',
        title: `下一次${pc.aName}合${pc.bName}`,
        meta: `${pc.aName} · ${pc.bName} · ${d.toISOString().slice(0, 10)}`,
        subtitle: fmtUtc(d),
        bodyId: pc.bId,
        date: d.toISOString(),
        brief: `最小视夹角 ${pc.sepDeg.toFixed(2)}° · 距太阳约 ${pc.elong.toFixed(0)}°`,
        summary: `${pc.aName}与${pc.bName}在地心天球上近距离交会，最小角距仅 ${pc.sepDeg.toFixed(2)}°（${fmtUtc(d)}）。`,
        provenance: 'Astronomy Engine 2.1.19 · VSOP87 实时行星相合搜索',
      });
    }
  } catch { /* ignore */ }

  // 10. Next Major Annual Meteor Shower Peak (五大流星雨极大)
  try {
    let soonestShower = null;
    for (const shower of METEOR_SHOWERS) {
      const t = SearchSunLongitude(shower.lonDeg, startTime, 370);
      if (t?.date && (!soonestShower || t.date.getTime() < soonestShower.time.date.getTime())) {
        soonestShower = { shower, time: t };
      }
    }
    if (soonestShower) {
      const { shower, time } = soonestShower;
      const moonIllum = Math.round(Illumination(Body.Moon, time).phase_fraction * 100);
      const moonNote = moonIllum <= 25 ? `月相照明 ${moonIllum}%（干扰低）`
        : moonIllum >= 75 ? `月相照明 ${moonIllum}%（强月光干扰）`
        : `月相照明 ${moonIllum}%（中等月光）`;
      pushEvent({
        id: `almanac-meteor-${shower.id}-${time.date.getTime()}`,
        kind: 'meteor',
        title: `下一次${shower.name}极大`,
        meta: `地球 · λ☉ ${shower.lonDeg}° · ${time.date.toISOString().slice(0, 10)}`,
        subtitle: fmtUtc(time.date),
        bodyId: 'earth',
        date: time.date.toISOString(),
        brief: `预计 ZHR ${shower.zhr} · ${moonNote}`,
        summary: `地球穿过${shower.parent}轨道尘埃带核心（太阳黄经 ${shower.lonDeg}°），${shower.note}。`,
        provenance: 'Astronomy Engine 2.1.19 太阳黄经求解 · IMO 流星雨历表',
      });
    }
  } catch { /* ignore */ }

  // 11. Saturn Ring Tilt / Opening Window (土星环倾角与环面穿越)
  try {
    const ring = findSaturnRingMilestone(clampedMs);
    if (ring && ring.ms > clampedMs + 3600_000) {
      const d = new Date(ring.ms);
      const side = ring.tilt >= 0 ? '北面朝向地球' : '南面朝向地球';
      const isCross = ring.kind === 'crossing';
      pushEvent({
        id: `almanac-saturn-rings-${ring.kind}-${d.getTime()}`,
        kind: 'saturn-rings',
        title: isCross ? '下一次土星环面侧向穿越（环“消失”）' : '下一次土星环年度最大张角',
        meta: `土星 · ${d.toISOString().slice(0, 10)}`,
        subtitle: fmtUtc(d),
        bodyId: 'saturn',
        date: d.toISOString(),
        brief: isCross
          ? `环面倾角趋近 0°（当前 ${ring.currentTilt.toFixed(1)}°）`
          : `最大环倾角 ${Math.abs(ring.tilt).toFixed(1)}°（${side} · 当前 ${ring.currentTilt.toFixed(1)}°）`,
        summary: isCross
          ? `地球穿过土星光环平面（${fmtUtc(d)}），厚度仅数十米的光环呈极细亮线，是观测土卫凌与环影的罕见窗口。`
          : `土星环对地球视倾角在该周期达到局部极大值 ${Math.abs(ring.tilt).toFixed(1)}°（${side}），便于望远镜分辨卡西尼缝。`,
        provenance: 'Astronomy Engine 2.1.19 + IAU 2015 土星北极指向计算',
      });
    }
  } catch { /* ignore */ }

  events.sort((a, b) => a.daysAway - b.daysAway);
  return events;
}
