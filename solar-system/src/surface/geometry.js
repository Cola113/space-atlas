import { Vector3, Matrix3, MathUtils } from 'three';
import { physicalData } from '../physical-scale.js';
import { bodyOrientation } from '../physics/orientation.js';
import { physicalState, AU_KM } from '../physics/state.js';
export { AU_KM } from '../physics/state.js';
import { additionalLandingSites } from './sites.js';
import { easterEggLandingSites } from '../easter-eggs/songbird-2077.js';

const rad = MathUtils.degToRad;

const moon = { id: 'moon', name: '月球', title: '哈德利 · 亚平宁', english: 'HADLEY–APENNINE',
  latitude: 26.1322, longitude: 3.6339, radiusKm: physicalData.moon.radiusKm,
  date: '1971-08-01T17:00:00Z', parent: 'Earth', parentName: '地球', parentRadiusKm: physicalData.earth.radiusKm,
  texture: '/surface/moon.webp', mobileTexture: '/surface/moon-4k.webp', textureWidth: 8192,
  parentClouds: '/solar-system/textures/2k_earth_clouds.jpg',
  provenance: '阿波罗 15 号 · 实拍全景 / 近地 AI 补绘', source: 'https://www.lpi.usra.edu/resources/apollopanoramas/pans/?pan=JSC2007e045379&zoom=True',
  credit: 'NASA / James Irwin · 全景拼接 Warren Harold, NASA Johnson / LPI · 缺测近地月壤 gemini-nano-banana-2.1',
  description: '脚下是阿波罗 15 号留下的视野。环顾哈德利山与登月舱，抬头寻找地球。',
  notes: '上方山脉、登月舱与前景月壤（约 0%–60% 高度）逐像素保留 1971 年阿波罗 15 号实拍拼接原片。原图未覆盖脚下低头区域，按实拍月壤的色调、光照方向与颗粒感经 gemini-nano-banana-2.1 4K 局部补绘并多频段羽化拼接；水平接缝经过融合。全景投影和朝向为近似校准。天空从选定历史时刻起随模拟时间推进，地球云层使用展示纹理，非当时的天气影像。',
  panoramaCenter: 105, initialHeading: 215, initialPitch: 3, solarDay:29.53,
};
const europa = { id: 'europa', name: '木卫二', title: '朝木星侧 · 冰原', english: 'SUB-JOVIAN ICEFIELD',
  latitude: 0, longitude: 62, radiusKm: physicalData.europa.radiusKm,
  date: '2026-09-14T09:18:00Z', parent: 'Jupiter', parentName: '木星', parentRadiusKm: physicalData.jupiter.radiusKm,
  texture: '/surface/europa.webp', provenance: '冰原地貌 · AI 艺术重建', source: 'https://www.jpl.nasa.gov/missions/europa-lander/',
  credit: '地表艺术重建 · gpt-image-2.5-sunburst · 天体纹理 Solar System Scope / NASA',
  description: '站在冰壳的裂隙之间，仰望木星。固定的观景点，属于尚未抵达的世界。',
  notes: '木卫二没有真实着陆全景。冰原由 AI 生成，不能作为实测地形；拟定落点使用 IAU 东经坐标；轨道与自转独立计算，未额外建模非刚体物理天平动。天空按表面模拟时间的星历与真实半径更新，木星云带使用展示纹理。地表整体亮度随日照变化，贴图内的局部阴影保持原样。落点在距次木星点约 62° 处，木星高度角约 27°。',
  panoramaCenter: 20, initialHeading: 270, initialPitch: 10, solarDay:3.55,
};

// Keyed by SITE id, because one body may carry several landing sites. A site's
// `id` stays the body id, which is what the physical state and the IAU attitude
// are looked up with; `siteId` is the unique key used by the UI and the tests.
// The two sites defined here lead, so a body lists its original site first.
export const landingSites = Object.freeze(Object.fromEntries(
  Object.entries({ moon, europa, ...additionalLandingSites }).map(([siteId, site]) => [siteId, Object.freeze({ ...site, siteId })])));

export const landingSitesByBody = Object.freeze(Object.values(landingSites).reduce((map, site) => {
  (map[site.id] ||= []).push(site);
  return map;
}, {}));

export function sitesForBody(bodyId) { return landingSitesByBody[bodyId] || []; }

// A body's own-keyed site is its default, so landing on "europa" keeps meaning
// the site that existed before the body gained a second one.
export function defaultSiteId(bodyId) {
  return landingSites[bodyId]?.siteId || sitesForBody(bodyId)[0]?.siteId || null;
}

// Resolve either a canonical scientific site or an unlocked easter-egg site.
// Keeping easter-egg sites out of `landingSites` preserves the 32-site scientific
// baseline and independent DE440/Horizons/CSPICE audit coverage.
export function resolveLandingSite(siteId) {
  return landingSites[siteId] || easterEggLandingSites[siteId] || null;
}

export function angularDiameter(radiusKm, distanceKm) {
  if (!(radiusKm > 0 && distanceKm > radiusKm)) throw new RangeError('Observer must be outside the body');
  // The limb ray is tangent to the sphere: sin(angular radius) = radius /
  // center distance. atan would describe a flat disk and underestimate the limb.
  return 2 * Math.asin(radiusKm / distanceKm);
}

// Direction of the incident light at the target, expressed in the observer's
// local axes. Its observer direction and its illumination are separate vectors.
export function surfaceSunDirection(frame, target) {
  return frame.local(target.positionKm.clone().negate().normalize());
}

// Shared, independently evaluated IAU attitude in J2000 equatorial axes.
export function bodyBasis(body, date) { return bodyOrientation(body.toLowerCase(), date); }
export const satelliteBasis = bodyBasis;

export function surfaceFrame(site, date = new Date(site.date), provider = physicalState) {
  const physical = provider.frame(date, {required:[site.id,site.parent.toLowerCase()]});
  const body = physical.bodies.get(site.id), basis = body.orientation;
  const lat = rad(site.latitude), lon = rad(site.longitude);
  const equator = basis.prime.clone().multiplyScalar(Math.cos(lon)).addScaledVector(basis.east, Math.sin(lon));
  const up = equator.clone().multiplyScalar(Math.cos(lat)).addScaledVector(basis.north, Math.sin(lat)).normalize();
  const east = basis.prime.clone().multiplyScalar(-Math.sin(lon)).addScaledVector(basis.east, Math.cos(lon)).normalize();
  const north = up.clone().cross(east).normalize();
  // Local world: +X east, +Y zenith, -Z north. Planetocentric latitude,
  // east-positive longitude on the common mean-radius sphere; eye height 1.65 m.
  const rotation = new Matrix3().set(east.x,east.y,east.z, up.x,up.y,up.z, -north.x,-north.y,-north.z);
  const centerKm = body.positionKm.clone();
  const observerKm = centerKm.clone().addScaledVector(up,(site.observerRadiusKm ?? body.radiusKm) + .00165);
  const local = v => v.clone().applyMatrix3(rotation);
  const targets = {};
  for (const [id,target] of physical.bodies) {
    if (id === site.id) continue;
    const relative = target.positionKm.clone().sub(observerKm), distanceKm = relative.length();
    targets[target.name] = {id, direction:local(relative).normalize(), distanceKm,
      radiusKm:target.radiusKm, angularDiameter:angularDiameter(target.radiusKm,distanceKm),
      position:target.positionKm.clone().divideScalar(AU_KM), positionKm:target.positionKm.clone(),
      orientation:target.orientation, accuracy:target.accuracy};
  }
  return {date,physical,centerKm,observerKm,center:centerKm.clone().divideScalar(AU_KM),
    observer:observerKm.clone().divideScalar(AU_KM),rotation,local,targets,basis,
    accuracy:body.accuracy+' '+physical.accuracy+' '+physical.time.timescaleNote};
}

// A moon close to its parent can hide the Sun: at a sub-parent site the Sun passes
// behind the parent once per orbit, and the sky goes dark. The daylight search must
// not treat that as lit ground, which is why altitude alone is not enough.
export function sunHiddenByParent(frame, site) {
  // The terrestrial sites are lit by their own parent; only a moon can be shadowed.
  if (site.parent === 'Sun') return false;
  const sun = frame.targets.Sun, parent = frame.targets[site.parent];
  if (!sun || !parent) return false;
  // Any disk overlap counts as eclipsed, including partial ingress/egress.
  const angularRadius = target => angularDiameter(target.radiusKm, target.distanceKm) / 2;
  return sun.direction.angleTo(parent.direction) < angularRadius(sun) + angularRadius(parent);
}

function daylightTargets(site) {
  const minAlt = site.daylightAltitude ?? 8;
  const desiredAlt = site.daylightAltitude != null
    ? site.daylightAltitude * 1.5
    : Math.min(25, Math.max(18, site.referenceSolarAltitude ?? 22));
  return { minAlt, desiredAlt };
}

function evaluateDaylightSample(site, time, frame, minAlt, isOccluded) {
  const angles = horizonAngles(frame.targets.Sun.direction);
  const valid = angles.altitude > minAlt && !sunHiddenByParent(frame, site);
  const clear = valid && !(isOccluded?.(angles.azimuth, angles.altitude));
  return { time, alt: angles.altitude, valid, clear };
}

function createDaylightSelector(site, initial) {
  const { minAlt, desiredAlt } = daylightTargets(site);
  const alreadyBright = initial.clear && initial.alt >= desiredAlt;
  let skippingCurrentArc = alreadyBright;
  let passedInitialArc = !initial.valid;
  let currentArcHasImprovement = false;
  let bestClear = null;
  let bestValid = null;
  let fallbackClear = null;
  let fallbackValid = null;
  let seenTrough = false;
  let prevAlt = initial.alt;
  let continuousValidCount = initial.valid ? 1 : 0;
  let stepsSinceSkip = skippingCurrentArc ? 0 : 1;

  return {
    minAlt,
    desiredAlt,
    step(sample) {
      if (sample.valid) continuousValidCount++;
      else continuousValidCount = 0;

      if (skippingCurrentArc) {
        if (!sample.valid) {
          skippingCurrentArc = false;
          passedInitialArc = true;
        } else {
          if (sample.alt < prevAlt) seenTrough = true;
          if (seenTrough && sample.alt > prevAlt && continuousValidCount >= 48) {
            skippingCurrentArc = false;
            passedInitialArc = true;
          }
        }
        prevAlt = sample.alt;
        if (skippingCurrentArc) return null;
      }

      stepsSinceSkip++;

      if (sample.valid) {
        if (sample.clear && (!bestClear || sample.alt > bestClear.alt)) bestClear = sample;
        if (!bestValid || sample.alt > bestValid.alt) bestValid = sample;
        if (!passedInitialArc && sample.clear && (!initial.clear || sample.alt >= Math.min(desiredAlt, initial.alt + 2))) {
          currentArcHasImprovement = true;
        }
        // Ideal moment: Sun is cleanly above both the comfortable altitude and local terrain.
        if (sample.clear && sample.alt >= desiredAlt) return sample.time;
        // Under polar midnight sun without dipping below minAlt, return once peak passes after 1 cycle.
        if (continuousValidCount >= 96 && sample.alt < prevAlt && (bestClear || bestValid)) {
          return (bestClear || bestValid).time;
        }
        prevAlt = sample.alt;
        return null;
      }

      // A valid arc ended (sunset or parent eclipse). Record its best candidate as fallback
      // unless it was just the descending remainder of the initial afternoon arc.
      prevAlt = sample.alt;
      if (!passedInitialArc) {
        passedInitialArc = true;
        if (initial.clear && !currentArcHasImprovement) {
          bestClear = null;
          bestValid = null;
          return null;
        }
      }
      if (bestClear && (!fallbackClear || bestClear.alt > fallbackClear.alt)) fallbackClear = bestClear;
      if (bestValid && (!fallbackValid || bestValid.alt > fallbackValid.alt)) fallbackValid = bestValid;
      bestClear = null;
      bestValid = null;

      // Once a full solar day has elapsed after leaving any initial bright arc, return the best fallback found.
      if (stepsSinceSkip >= 96 && (fallbackClear || fallbackValid)) {
        return (fallbackClear || fallbackValid).time;
      }
      return null;
    },
    finish() {
      const clear = (bestClear && (!fallbackClear || bestClear.alt > fallbackClear.alt) && (passedInitialArc || !initial.clear || currentArcHasImprovement))
        ? bestClear : fallbackClear;
      if (clear) return clear.time;
      const valid = (bestValid && (!fallbackValid || bestValid.alt > fallbackValid.alt) && (passedInitialArc || !initial.clear || currentArcHasImprovement))
        ? bestValid : fallbackValid;
      return valid ? valid.time : null;
    },
  };
}

export function nextDaylight(site,time,provider = physicalState,{isOccluded} = {}) {
  const cycle=(site.solarDay||29.53)*86400000;
  const { minAlt } = daylightTargets(site);
  const initial=evaluateDaylightSample(site,time,surfaceFrame(site,new Date(time),provider),minAlt,isOccluded);
  const selector=createDaylightSelector(site,initial);
  // Cover up to two local solar days; samples are a quarter local solar hour apart.
  const step=cycle/96;
  for(let n=1;n<=192;n++) {
    const candidate=time+n*step;
    const frame=surfaceFrame(site,new Date(candidate),provider);
    const chosen=selector.step(evaluateDaylightSample(site,candidate,frame,minAlt,isOccluded));
    if(chosen!==null) return chosen;
  }
  return selector.finish();
}

export function horizonAngles(direction) {
  return { altitude: MathUtils.radToDeg(Math.asin(MathUtils.clamp(direction.y,-1,1))),
    azimuth: MathUtils.euclideanModulo(MathUtils.radToDeg(Math.atan2(direction.x,-direction.z)),360) };
}

export function lookDirection(heading, pitch) {
  return new Vector3(Math.sin(rad(heading))*Math.cos(rad(pitch)), Math.sin(rad(pitch)), -Math.cos(rad(heading))*Math.cos(rad(pitch)));
}

// The search can cross a year boundary or the JPL coverage boundary.
export async function nextDaylightAsync(site,time,provider = physicalState,{signal,isOccluded} = {}) {
  const step=(site.solarDay||29.53)*86400000/96;
  const { minAlt } = daylightTargets(site);
  const startDate=new Date(time);
  await provider.ensure(startDate,[site.id,site.parent.toLowerCase()]);
  const initial=evaluateDaylightSample(site,time,surfaceFrame(site,startDate,provider),minAlt,isOccluded);
  const selector=createDaylightSelector(site,initial);
  for(let n=1;n<=192;n++) {
    if(signal?.aborted)throw signal.reason;
    const candidate=time+n*step, date=new Date(candidate);
    await provider.ensure(date,[site.id,site.parent.toLowerCase()]);
    const frame=surfaceFrame(site,date,provider);
    const chosen=selector.step(evaluateDaylightSample(site,candidate,frame,minAlt,isOccluded));
    if(chosen!==null) return chosen;
  }
  return selector.finish();
}
