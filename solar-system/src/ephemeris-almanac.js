import {
  Body,
  GeoMoon,
  HelioVector,
  MakeTime,
  SearchGlobalSolarEclipse,
  SearchLunarEclipse,
  SearchMaxElongation,
  SearchMoonPhase,
  SearchRelativeLongitude,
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

  events.sort((a, b) => a.daysAway - b.daysAway);
  return events;
}
