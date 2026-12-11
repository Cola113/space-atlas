// Independent solar/parent geometry and illumination for every landing site.
// One body can carry several sites, so samples are keyed by siteId and the body id is kept
// separately: the independent positions are per body, the observer geometry is per site.
// Run: npx tsx scripts/build-ground-audit.mjs [--download]
import { mkdir, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { landingSites } from '../solar-system/src/surface/geometry.js';
import { physicalTime } from '../solar-system/src/physics/time.js';
import { physicalDefinitions } from '../solar-system/src/physics/definitions.js';
import { bodyOrientation } from '../solar-system/src/physics/orientation.js';

const requests = [];
for (const [siteId, site] of Object.entries(landingSites)) {
  // Pluto's observer rotation repeats on the Charon orbit, not its solar year;
  // Haumea's 283-year orbit would push +4 cycles past 2100/2500, so sample 4 Earth years + full 1900–2100 span.
  const cycle = site.id === 'haumea'
    ? 365.25
    : physicalDefinitions.bodies[site.id === 'pluto' ? 'charon' : site.id].orbit.periodDays;
  const rotProvider = physicalDefinitions.bodies[site.id]?.rotation?.provider;
  const illustrativeSpin = rotProvider === 'illustrative-tumbling' || rotProvider === 'mean-spin';
  const dates = site.id === 'pan'
    ? new Set(['1950-01-01T00:00:00Z', '1971-08-01T17:00:00Z', '2000-01-01T12:00:00Z', '2049-12-31T23:59:59Z', site.date])
    : site.id === 'bennu' ? new Set(['2016-01-01T00:00:00Z', '2022-12-31T23:59:59Z', site.date])
    : new Set(['1900-01-01T00:00:00Z', '1900-12-31T23:59:59Z',
        '1971-08-01T17:00:00Z', '2000-01-01T12:00:00Z', '2100-12-31T23:59:59Z', site.date]);
  const observedPeriod = ['bennu','comet-67p'].includes(site.id) ? site.solarDay : cycle;
  for (let step = 0; step <= 32; step++) {
    dates.add(new Date(Date.parse(site.date) + step * observedPeriod / 8 * 86400000).toISOString());
  }
  for (const date of dates) {
    const time = physicalTime(new Date(date));
    const basis = illustrativeSpin ? bodyOrientation(site.id, time) : null;
    requests.push({siteId, id:site.id, parent:site.parent.toLowerCase(), date,
      tdbSeconds:time.tdbSeconds, latitude:site.latitude, longitude:site.longitude,
      radiusKm:site.observerRadiusKm ?? site.radiusKm, parentRadiusKm:site.parentRadiusKm,
      ...(basis ? { illustrativeOrientation: true, illustrativeBasis: {
        prime: basis.prime.toArray(), east: basis.east.toArray(), north: basis.north.toArray(),
      } } : {}),
      // The Earth viewer stands on the Moon's parent: the Moon is what that site is
      // for, so its sky geometry gets an independent sample beside the Sun's.
      ...(site.id === 'earth' ? {extraTargets:['moon'],
        targetRadiiKm:{moon:physicalDefinitions.bodies.moon.radius.value}} : {}),
      ...(site.id === 'phobos' ? {extraTargets:['mars']} : {})});
  }
}
const root = fileURLToPath(new URL('../', import.meta.url));
await mkdir(root + 'data/science-audit', {recursive:true});
await writeFile(root + 'data/science-audit/ground-input.json', JSON.stringify(requests));
if (process.argv.includes('--input-only')) process.exit(0);
const result = spawnSync(root + 'data/ephemeris-tools/Scripts/python.exe',
  ['scripts/build-ground-audit.py', ...process.argv.slice(2)], {cwd:root, stdio:'inherit'});
if (result.status !== 0) process.exit(result.status || 1);
