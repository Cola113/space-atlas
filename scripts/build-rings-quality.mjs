// Usage: node scripts/build-rings-quality.mjs /outside/UVIS_HSP_2008_210_BETCEN_E_TAU01KM.TAB
// The existing profile intentionally fills negative/invalid samples. Recover flags from
// the exact 12-column archive, not by guessing from unusually high transmission.
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { strict as assert } from 'node:assert';

const source = new URL('../solar-system/src/', import.meta.url);
const profile = JSON.parse(await readFile(new URL('ring-tau-profile.json', source), 'utf8'));
const product = profile.source.product;
if (!process.argv[2]) throw new Error('Supply the local copy of ' + profile.source.url);
const tab = await readFile(process.argv[2]);
const sha256 = createHash('sha256').update(tab).digest('hex');
assert.equal(sha256, '4686e27151d5cf1598b75b45d25a523a03597a6bae56c99e6fc7d5dda8fd2975');
const flags = Buffer.alloc(Math.ceil(profile.samples / 4));
const invalid = [];
const lowLimit = 0.01; // LOWEST_DETECTABLE_OPACITY, .LBL (instrument-level guidance)
let index = 0, filled = 0;
for (const line of tab.toString('ascii').trim().split('\n')) {
  const cols = line.split(',');
  const r = Math.round(Number(cols[0]));
  if (r < profile.startKm || r > profile.coversKm[1]) continue;
  assert.equal(r, profile.startKm + index);
  const tau = Number(cols[4]), highLimit = Number(cols[5]), note = Number(cols[11]);
  assert.ok(note === 16 || note === 80, 'unexpected NOTE_FLAG, re-evaluate source');
  if (note & 64) {
    assert.equal(tau, -1);
    invalid.push(r);
  }
  if (tau < 0) filled++;
  else assert.equal(Math.abs(Math.round(tau * profile.scale)), profile.tau[index]);
  const flag = tau < 0 ? 1 : tau < lowLimit ? 2 : tau >= highLimit ? 3 : 0;
  flags[index >> 2] |= flag << ((index & 3) * 2);
  index++;
}
assert.equal(index, profile.samples);
assert.equal(filled, profile.interpolatedSamples);
const out = { product, sha256, lowLimit, invalid, flags: flags.toString('base64') };
await mkdir(new URL('missions/', source), { recursive: true });
await writeFile(new URL('missions/rings-quality.json', source), JSON.stringify(out) + '\n');
console.log(`${index} bins: ${filled} filled, including ${invalid.length} invalid.`);
