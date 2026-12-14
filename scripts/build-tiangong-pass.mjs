// Usage: node scripts/build-tiangong-pass.mjs <unpacked CSS_OEM_20261214011203_0001.dat>
// Source: CMSEO's 14 December 2026 OEM, issued by BACC. Keep one crossing-to-
// crossing pass, with two surrounding knots on each side for interpolation.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const original=await readFile(process.argv[2]);
const hash=createHash('sha256').update(original).digest('hex');
assert.equal(hash,'46ecad29f2b2d8de29d7b2a55d626d7ce28df7da2217626b8525c751b9cac242');
const text=original.toString('utf8');
for(const value of ['TIME_SYSTEM    = UTC','REF_FRAME      = EME2000','CENTER_NAME    = EARTH'])assert.ok(text.includes(value));
const records=text.split(/\r?\n/).map(l=>l.trim().split(/\s+/)).filter(row=>/^\d{4}-/.test(row[0]));
assert.equal(records.length,2521);
const origin=Date.parse('2026-12-14T00:00:00Z');
const samples=records.map(([tag,...values],index)=>{
  // OEM text alternates 239.999999 and 240.000001 s at floating-point
  // boundaries. Verify to 1 ms before storing as exact four-minute knots.
  assert.ok(Math.abs(Date.parse(tag+'Z')-(origin+index*240000))<=1);
  const row=values.map(Number);
  assert.equal(row.length,6);assert.ok(row.every(Number.isFinite));
  return row;
});
const first=127,last=157;
const data={archive:'https://www.cmse.gov.cn/gfgg/zgkjzgdcs/202612/W020261214526940233576.zip',
  issued:'2026-12-14T01:12:03Z',file:'CSS_OEM_20261214011203_0001.dat',sha256:hash,
  frame:'EME2000',units:['km','km/s'],startUTC:new Date(origin+first*240000).toISOString(),
  stepSeconds:240,states:samples.slice(first,last+1)};
await writeFile(new URL('../solar-system/src/tiangong/pass.json',import.meta.url),
  JSON.stringify(data).replace('"states":[[','"states":[\n[').replaceAll('],[','],\n[')+'\n');
