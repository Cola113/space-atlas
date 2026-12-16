import { physicalDefinitions, AU_KM, sourceFor } from './physics/definitions.js';
import { overviewRingSystems } from './ring-overview.js';

export const SPEED_OF_LIGHT_KM_S = 299792.458;
export const EARTH_MOON_MEAN_KM = 384400;

export const SCALE_PRESETS = Object.freeze([
  { id: 'sun-earth', label: '太阳 · 地球', a: 'sun', b: 'earth', note: '太阳赤道直径约地球 109 倍，可容纳约 130 万个地球体积。' },
  { id: 'jupiter-earth', label: '木星 · 地球', a: 'jupiter', b: 'earth', note: '木星赤道直径约地球 11.2 倍，显著的扁率来自 9.9 小时高速自转。' },
  { id: 'saturn-earth', label: '土星环 · 地球', a: 'saturn', b: 'earth', note: '土星主环外缘直径约 27.36 万公里，开启环系可见其跨越地月距约 71%。' },
  { id: 'earth-moon', label: '地球 · 月球', a: 'earth', b: 'moon', note: '地月直径比约 3.67:1，无线电信号单程只需约 1.28 秒。' },
  { id: 'earth-mars', label: '地球 · 火星', a: 'earth', b: 'mars', note: '火星赤道直径约地球 53%；两星间距随公转在约 5,500 万至 4 亿公里间剧烈变化。' },
  { id: 'mars-phobos', label: '火星 · 火卫一', a: 'mars', b: 'phobos', note: '直径相差约 300 倍，可点击「聚焦较小天体」直观感受火卫一的真实尺度。' },
  { id: 'titan-mercury', label: '土卫六 · 水星', a: 'titan', b: 'mercury', note: '土卫六（卫星）直径超过水星（行星），是太阳系第二大卫星。' },
  { id: 'pluto-charon', label: '冥王星 · 冥卫一', a: 'pluto', b: 'charon', note: '直径比不到 2:1，共同质心位于冥王星本体之外。' },
  { id: 'uranus-neptune', label: '天王星 · 海王星', a: 'uranus', b: 'neptune', note: '两颗冰巨星大小接近，天王星略宽而海王星质量更大。' },
  { id: 'ceres-vesta', label: '谷神星 · 灶神星', a: 'ceres', b: 'vesta', note: '小行星带最大的两颗天体，均由黎明号探测器完成全球测绘。' },
]);

/**
 * Derive authoritative physical radii, polar flattening and ring bounds
 * strictly from body-definitions.json and ring-overview.js.
 */
export function bodyDimensionsKm(id) {
  const def = physicalDefinitions.bodies[id];
  if (!def) return null;
  const r = def.radius;
  const semi = r.semiAxesKm;
  const equatorialKm = semi ? Math.max(semi[0], semi[1]) : r.value;
  const intermediateKm = semi ? Math.min(semi[0], semi[1]) : r.value;
  const polarKm = semi ? semi[2] : r.value;
  const meanKm = r.value;
  const oblateness = equatorialKm > 0 ? Math.max(0, (equatorialKm - polarKm) / equatorialKm) : 0;
  const volumeKm3 = (4 / 3) * Math.PI * (semi ? semi[0] * semi[1] * semi[2] : meanKm ** 3);

  let ringInnerKm = 0;
  let ringOuterKm = 0;
  let ringRegions = [];
  const ringSys = overviewRingSystems[id];
  if (ringSys?.regions?.length) {
    // Use optically prominent regions (tau >= 0.001) so faint gossamer dust rings don't blow up scale
    const prominent = ringSys.regions.filter(row => row[3] >= 0.001);
    const active = prominent.length ? prominent : ringSys.regions;
    ringInnerKm = Math.min(...active.map(row => row[1]));
    ringOuterKm = Math.max(...active.map(row => row[2]));
    ringRegions = active.map(([name, inner, outer, tau]) => ({ name, inner, outer, tau }));
  } else if (id === 'haumea') {
    ringInnerKm = equatorialKm * 1.94;
    ringOuterKm = equatorialKm * 2.08;
    ringRegions = [{ name: '掩星冰环', inner: ringInnerKm, outer: ringOuterKm, tau: 0.5 }];
  }

  return {
    id,
    equatorialKm,
    intermediateKm,
    polarKm,
    meanKm,
    oblateness,
    volumeKm3,
    ringInnerKm,
    ringOuterKm,
    ringRegions,
    radiusLabel: r.label,
    radiusType: r.type,
    estimated: Boolean(r.estimated),
    sourceLabel: sourceFor(r.source)?.label || r.source,
    sourceUrl: sourceFor(r.source)?.url || '',
    validity: r.validity || '',
  };
}

export function formatDistanceKm(km) {
  if (!Number.isFinite(km)) return '星历未载入';
  if (km < 1e4) return `${km.toLocaleString('en-US', { maximumFractionDigits: 1 })} km`;
  if (km < 1e6) return `${(km / 1e4).toFixed(2)} 万 km`;
  if (km < 1e8) return `${(km / 1e4).toFixed(0)} 万 km (${(km / AU_KM).toFixed(3)} AU)`;
  return `${(km / 1e8).toFixed(2)} 亿 km (${(km / AU_KM).toFixed(3)} AU)`;
}

export function formatLightTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '—';
  if (seconds < 0.01) return `${(seconds * 1000).toFixed(2)} 毫秒`;
  if (seconds < 60) return `${seconds.toFixed(2)} 秒`;
  if (seconds < 3600) {
    const mins = Math.floor(seconds / 60);
    const secs = Math.round(seconds % 60);
    return `${mins} 分 ${secs} 秒`;
  }
  const hours = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  return `${hours} 小时 ${mins} 分`;
}

export function formatAngularSize(radians) {
  if (!Number.isFinite(radians) || radians <= 0) return '—';
  const deg = radians * 180 / Math.PI;
  if (deg >= 1) return `${deg.toFixed(2)}°`;
  const arcmin = deg * 60;
  if (arcmin >= 1) return `${arcmin.toFixed(2)}′`;
  const arcsec = arcmin * 60;
  if (arcsec >= 0.01) return `${arcsec.toFixed(2)}″`;
  return `${(arcsec * 1000).toFixed(2)} 毫角秒`;
}

export function compareBodies(idA, idB, frame = null) {
  const a = bodyDimensionsKm(idA);
  const b = bodyDimensionsKm(idB);
  if (!a || !b) return null;

  const diameterRatio = a.equatorialKm / b.equatorialKm;
  const volumeRatio = a.volumeKm3 / b.volumeKm3;

  let distanceKm = null;
  let distanceAu = null;
  let distanceLunar = null;
  let oneWayLightSec = null;
  let roundTripLightSec = null;
  let angularBFromA = null;
  let angularAFromB = null;
  let modelNote = '';

  const stateA = frame?.bodies?.get(idA);
  const stateB = frame?.bodies?.get(idB);
  if (idA === idB) {
    distanceKm = 0;
    distanceAu = 0;
    distanceLunar = 0;
    oneWayLightSec = 0;
    roundTripLightSec = 0;
  } else if (stateA?.positionKm && stateB?.positionKm && stateA.available !== false && stateB.available !== false) {
    distanceKm = stateA.positionKm.distanceTo(stateB.positionKm);
    distanceAu = distanceKm / AU_KM;
    distanceLunar = distanceKm / EARTH_MOON_MEAN_KM;
    oneWayLightSec = distanceKm / SPEED_OF_LIGHT_KM_S;
    roundTripLightSec = oneWayLightSec * 2;
    if (distanceKm > b.equatorialKm) {
      angularBFromA = 2 * Math.asin(Math.min(1, b.equatorialKm / distanceKm));
    }
    if (distanceKm > a.equatorialKm) {
      angularAFromB = 2 * Math.asin(Math.min(1, a.equatorialKm / distanceKm));
    }
    const notes = [];
    if (stateA.model?.includes('平均') || stateB.model?.includes('平均')) {
      notes.push('含平均椭圆轨道近似，间距仅供量级参考，不用于交会预报。');
    } else {
      notes.push('距离由当前模拟时刻的几何星历求得，未计光行时差。');
    }
    modelNote = notes.join(' ');
  } else {
    modelNote = '当前时刻部分天体缺少星历包，仅展示物理尺度对比。';
  }

  return {
    a,
    b,
    diameterRatio,
    volumeRatio,
    distanceKm,
    distanceAu,
    distanceLunar,
    oneWayLightSec,
    roundTripLightSec,
    angularBFromA,
    angularAFromB,
    modelNote,
  };
}
