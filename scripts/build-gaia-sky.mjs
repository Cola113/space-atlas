// Offline companion to build-solar-sky.mjs. No generation request or credential
// is needed. Both source images are checked before any published file is touched.
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import sharp from 'sharp';

const root = new URL('../public/solar-system/sky/', import.meta.url);
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const source = JSON.parse(await readFile(new URL('gaia-edr3-source.json', root)));
const observation = await readFile(process.argv[2] || 'test-results/sky-sources/gaia-edr3.png');
const enhanced = await readFile(process.argv[3] || 'test-results/sky-sources/gaia-banana3.jpg');
if (sha(observation) !== source.sourceSha256 ||
    sha(enhanced) !== 'd8304c81b567fa34d002e3fb5d2e8bf510405960ccc8da593f8909ae67eb31fe') {
  throw new Error('Expected the registered Gaia EDR3 image and its reviewed Nano Banana 3 upscale');
}

const width = 8192, height = width / 2;
const raw = { width, height, channels: 3 };
// Use the measured colour map for the entire base. Suppress individual bright
// sources and survey noise, retaining the much wider dust lanes.
const filtered = await sharp(observation).median(3).blur(0.85).png().toBuffer();
const pixels = await sharp(filtered).resize(width, height).raw().toBuffer();
const neighbourhood = await sharp(pixels, { raw }).blur(6).raw().toBuffer();

// The direct upscale contains fine repeating dots. Keep only a bounded band
// of its luminance detail, never its colours, absolute brightness or star peaks.
const fine = await sharp(enhanced).resize(width, height).greyscale().blur(1.45).raw().toBuffer();
const broad = await sharp(fine, { raw: { width, height, channels: 1 } })
  .greyscale().blur(4.5).raw().toBuffer();
const clamp = (x, low, high) => Math.max(low, Math.min(high, x));
let detailSum = 0;
for (let i = 0; i < fine.length; ++i) {
  const j = i * 3;
  const detail = 0.7 * clamp(fine[i] - broad[i], -10, 10)
    * clamp((neighbourhood[j + 1] - 24) / 64, 0, 1);
  detailSum += Math.abs(detail);
  for (let c = j; c < j + 3; ++c) {
    const limit = neighbourhood[c] * 1.19 + 9;
    pixels[c] = clamp(Math.round(Math.min(pixels[c], limit) + detail), 0, 255);
  }
}
if (!(detailSum > 0)) throw new Error('No detail in registered layer');

function closeSphere(data, w) {
  const h = w / 2;
  for (let y = 0; y < h; ++y) {
    const first = y * w * 3;
    // At each pole all longitudes refer to one direction.
    const polarMix = Math.max(0, 1 - Math.min(y, h - 1 - y) / (h / 90));
    for (let k = 0; k < 3; ++k) {
      if (polarMix) {
        let total = 0;
        for (let x = 0; x < w; ++x) total += data[first + x * 3 + k];
        for (let x = 0; x < w; ++x) {
          const i = first + x * 3 + k;
          data[i] = Math.round(data[i] * (1 - polarMix) + polarMix * total / w);
        }
      }
      // Equalize only the wrap boundary, tapering its offset into adjacent texels.
      const shift = (data[first + (w - 1) * 3 + k] - data[first + k]) / 2;
      for (let x = 0; x < 5; ++x) {
        const a = first + x * 3 + k, b = first + (w - 1 - x) * 3 + k;
        const change = shift * (1 - x / 5) ** 2;
        data[a] = clamp(Math.round(data[a] + change), 0, 255);
        data[b] = clamp(Math.round(data[b] - change), 0, 255);
      }
    }
  }
}

const outputs = [];
for (const w of [width, 4096, 2048]) {
  const data = w === width ? pixels : await sharp(pixels, { raw }).resize(w, w/2).raw().toBuffer();
  closeSphere(data, w);
  const name = `gaia-edr3-${w / 1024}k.webp`;
  const bytes = await sharp(data, { raw: { width: w, height: w/2, channels: 3 } })
    .webp({ quality: 91, effort: 5, smartSubsample: true }).toBuffer();
  await writeFile(new URL(name, root), bytes);
  outputs.push({ name, width: w, height: w/2, bytes: bytes.length, sha256: sha(bytes) });
}
const provenance = {
  source: source.page, observationSha256: source.sourceSha256, originalPixels: [4000, 2000],
  credit: source.credit, license: source.license, licenseUrl: source.licenseUrl, projection: source.projection,
  model: 'gemini-nano-banana-3', provider: 'RouteK', imageConfig: { task: 'UPSCALE', imageSize: '8K' },
  prompt: null, input: 'Single official Gaia EDR3 PNG. Direct upsampling takes no text prompt.',
  response: { format: 'jpeg', pixels: [11520, 5760], sha256: sha(enhanced) },
  processing: 'Median and Gaussian filtered Gaia EDR3 base, isolated peak suppression, registered AI luminance band limited to +/-7 of 255 before rounding, pole and wrap correction, WebP Q91. Display detail only, not additional observations.',
  meanAbsoluteDetail: Number((detailSum / fine.length).toFixed(4)), outputs,
};
await writeFile(new URL('gaia-refinement.json', root), JSON.stringify(provenance, null, 2) + '\n');
console.log(outputs, provenance.meanAbsoluteDetail);
