// Offline only. Inputs and registration notes in textures/polar/provenance.json.
// Pass the previous north WebP and the unlabelled PJ1+4 disc from BAA Fig. 1.
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import sharp from 'sharp';

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const dir = new URL('../public/solar-system/textures/polar/', import.meta.url);
const [northFile, southFile] = process.argv.slice(2);
if (!southFile) throw new Error('Usage: node scripts/prepare-jupiter-poles.mjs <old-north.webp> <PJ1+4-Fig1.jpg>');
const north = await readFile(northFile), south = await readFile(southFile);
assert.equal(hash(north), '95a29d7fe37eb656ad9c52d80e9fd847809e9a837ede8f1709b467ab7846669a');
assert.equal(hash(south), '64d67301277fd4e96a96aefdaf32528434fd229f52bd2f1f34e5ace5f0a4ef57');

// Estimate exposure steps along the actual stitch lines. Only correct the
// low-frequency jump, keeping cloud texture on each side of the join.
function matchJoin(pixels, n, quarter, begin, end, seam) {
  function index(x, y) {
    for (let i = 0; i < quarter; i++) [x, y] = [n - 1 - y, x];
    return 3 * (n * y + x);
  }
  const input = Buffer.from(pixels);
  for (let y = begin; y < end; y++) {
    const x = seam(y);
    for (let c = 0; c < 3; c++) {
      let jump = 0, weight = 0;
      for (let k = Math.max(0, y - 12); k <= Math.min(n - 1, y + 12); k++) {
        const cx = seam(k);
        for (let j = 0; j < 6; j++) {
          const w = (13 - Math.abs(k - y)) * (6 - j);
          jump += w * (input[index(cx + j, k) + c] - input[index(cx - j - 1, k) + c]);
          weight += w;
        }
      }
      jump = Math.max(-48, Math.min(48, jump / weight));
      const taper = end === n ? 1 : Math.min(1, (end - y) / 24);
      for (let dx = -34; dx < 34; dx++) {
        const id = index(x + dx, y) + c;
        const offset = (dx < 0 ? .5 : -.5) * jump * Math.exp(-(((dx + .5) / 17) ** 2));
        // Blend the residual high-contrast one-pixel cut over eight columns.
        const bridge = (dx + 5) / 9;
        const cross = input[index(x - 5, y) + c] * (1 - bridge) + input[index(x + 4, y) + c] * bridge;
        const weightCut = Math.max(0, 1 - Math.abs(dx + .5) / 4.5) * taper;
        const value = (input[id] + offset * taper) * (1 - weightCut) + cross * weightCut;
        pixels[id] = Math.min(255, Math.max(0, Math.round(value)));
      }
    }
  }
}

async function save(side, pixels, size) {
  const bytes = await sharp(pixels, { raw: { width: size, height: size, channels: 3 } })
    .webp({ quality: 96, effort: 6, smartSubsample: true }).toBuffer();
  await writeFile(new URL('jupiter-' + side + '-pole.webp', dir), bytes);
  console.log(side, size, bytes.length, hash(bytes));
}

const n = await sharp(north).removeAlpha().raw().toBuffer();
for (const [i, offset, slope] of [[0,508,.167],[1,517,.215],[2,511,.178],[3,512,.197]]) {
  matchJoin(n, 1024, i, 0, 445, y => Math.round(offset + slope * (y - 512)));
}
await save('north', n, 1024);
const s = await sharp(south).extract({left:466, top:652, width:720, height:720}).removeAlpha().raw().toBuffer();
matchJoin(s, 720, 0, 0, 720, () => 358);
await save('south', s, 720);
