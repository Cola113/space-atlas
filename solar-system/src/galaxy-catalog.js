import { Vector3 } from 'three';
import { equatorialDirection, equatorialToGalactic } from './sky-coordinates.js';
import { DEEP_SKY_PORTALS, MESSIER_OBJECTS, NAMED_STARS } from './sky-constellations-data.js';

export const LY_PER_PC = 3.261563777;
export const SUN_RADIUS_LY = 8178 * LY_PER_PC; // GRAVITY Collaboration, A&A 625 L10 (2019)
export const BUBBLE_RADIUS_LY = 150 * LY_PER_PC; // scale guide only

// Sun-centred right-handed frame in light years: +X l=0, +Y north, -Z l=90.
// No ecliptic display offset or solar overview distance compression here.
export function toGalactic(ra, dec, ly) {
  const v = equatorialDirection(ra, dec).applyMatrix3(equatorialToGalactic);
  return new Vector3(v.x, v.z, -v.y).normalize().multiplyScalar(ly);
}

const chinese = new Map(NAMED_STARS.map(s => [s.id, s.name]));
for (const [id, name] of [
  [70666, '比邻星'], [71456, '南门二 A'], [71453, '南门二 B'], [87665, '巴纳德星'],
  [118720, '沃尔夫 359'], [16496, '天苑四'], [8087, '天仓五'], [95648, '辇道增七'],
]) chinese.set(id, name);

export function buildGalaxyCatalog(rows) {
  const targets = [{ id: 'sun', name: '太阳', alias: 'Sun Sol 太阳系', pos: new Vector3(), mag: 4.85, bv: .656, label: true }];
  for (const [id, name, ly, portalId] of [
    ['center', '银心', SUN_RADIUS_LY, 'sgra-star'],
    ['M42', '猎户座大星云', 1350, 'orion-m42'],
    ['M16', '鹰状星云', 6500, 'pillars-m16'],
    ['M45', '昴星团', 445], ['M44', '蜂巢星团', 577], ['M8', '礁湖星云', 4100],
    ['trappist', 'TRAPPIST-1', 40.66, 'trappist-1'],
  ]) {
    const source = portalId ? DEEP_SKY_PORTALS.find(p => p.id === portalId) : MESSIER_OBJECTS.find(m => m.id === id);
    const pos = toGalactic(source.ra, source.dec, ly);
    targets.push({ id, name, pos, alias: [source.catalog, source.name, id].filter(Boolean).join(' '),
      href: source.href, label: true, bv: id === 'trappist' ? 2 : .2, mag: id === 'trappist' ? 18 : null });
  }
  for (const [id, hip, proper, ra, dec, pc, mag, bv] of rows) {
    const code = hip ? 'HIP ' + hip : 'HYG ' + id;
    targets.push({ id: 'hyg-' + id, pos: toGalactic(ra, dec, pc * LY_PER_PC),
      name: chinese.get(id) || proper || code, alias: [proper, code, 'HYG ' + id].join(' '),
      code, label: chinese.has(id), mag, bv });
  }
  return targets;
}

const normalize = s => s.toLowerCase().replace(/[\s'-]/g, '');
export function searchGalaxy(targets, query) {
  const term = normalize(query);
  if (!term) return targets.filter(t => t.label).slice(0, 12);
  const matches = targets.filter(t => normalize(t.name + ' ' + t.alias).includes(term));
  function rank(t) {
    if ([t.name, t.code, t.id.replace('hyg-', 'hyg')].some(s => s && normalize(s) === term)) return 0;
    return t.label ? 1 : 2;
  }
  return matches.sort((a,b) => rank(a) - rank(b)).slice(0, 12);
}

export function formatLy(value) {
  return Number(value.toPrecision(3)).toLocaleString('zh-CN', { maximumSignificantDigits: 3 }) + ' 光年';
}
