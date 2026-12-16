// Reuse the pinned HYG input from build-solar-sky.mjs, independent of the Gaia background.
import { createHash } from 'node:crypto';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { parse } from 'csv-parse/sync';

const sky = new URL('../public/solar-system/sky/', import.meta.url);
const cache = new URL('../test-results/sky-sources/hyg-v41.csv', import.meta.url);
const { catalogue, epoch, source, revision, sourceSha256, credit, license, licenseUrl } =
  JSON.parse(await readFile(new URL('hyg-v41-mag65.json', sky)));
let csv = await readFile(cache).catch(() => null);
if (!csv) {
  const res = await fetch(source, { signal: AbortSignal.timeout(120000) });
  if (!res.ok) throw new Error('HYG download failed ' + res.status);
  csv = Buffer.from(await res.arrayBuffer());
}
if (createHash('sha256').update(csv).digest('hex') !== sourceSha256) throw new Error('Unexpected HYG digest');
await mkdir(new URL('.', cache), { recursive: true });
await writeFile(cache, csv);
const stars = parse(csv, { columns: true, skip_empty_lines: true })
  .filter(r => +r.dist > 0 && (+r.dist <= 25 || (+r.dist <= 600 && r.mag !== '' && +r.mag <= 5.5)))
  .map(r => [+r.id, +r.hip || null, r.proper || r.gl || r.bf, +(+r.rarad).toFixed(8),
    +(+r.decrad).toFixed(8), +r.dist, r.absmag === '' ? null : +r.absmag, r.ci === '' ? null : +r.ci])
  .sort((a,b) => a[5] - b[5] || a[0] - b[0]);
const data = { catalogue, epoch, source, revision, sourceSha256, credit, license, licenseUrl,
  selection: '0 < dist <= 25 pc or 25 < dist <= 600 pc and V <= 5.5',
  columns: ['hygId','hip','properOrGlOrBf','raRad','decRad','distancePc','absoluteV','bv'], stars };
await writeFile(new URL('hyg-neighborhood.json', sky), JSON.stringify(data));
console.log(stars.length, 'stars');
