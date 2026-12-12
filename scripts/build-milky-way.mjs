// Offline export of the approved text-only panorama. No image API or API key.
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import sharp from 'sharp';

const root = new URL('../public/solar-system/sky/', import.meta.url);
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const original = await readFile(process.argv[2] || 'outputs/solar-sky-text-20261212/milky-way-banana3-original.jpg');
if (sha(original) !== '93a2b2d8738fc1572c3b829ce06afdd2a4ae1d19f7880e30c953a3277a248cd2') {
  throw new Error('Expected the approved Nano Banana 3 Milky Way JPEG');
}
const width = 8192, height = width / 2;
const raw = { width, height, channels: 3 };
const clamp = (x, low, high) => Math.max(low, Math.min(high, x));

// Attenuate the generated grain before it can alias against the HYG points.
// Test opposing pairs at half resolution. A ridge continues through at
// least one pair. Expand and feather just the isolated peaks so that the
// coloured halo of an invented star does not survive as a sharp ring.
const pixels = await sharp(original).resize(width, height).blur(1.8).raw().toBuffer();
const w = width / 2, h = height / 2;
const guide = await sharp(pixels, { raw }).resize(w, h).greyscale().raw().toBuffer();
const peaks = Buffer.alloc(w * h);
const axes = [[6,0], [0,6], [4,4], [4,-4]];
for (let y = 6; y < h - 6; ++y) {
  for (let x = 0; x < w; ++x) {
    const i = y * w + x;
    let contrast = 255;
    for (const [dx, dy] of axes) {
      const a = (y + dy) * w + (x + dx) % w;
      const b = (y - dy) * w + (x - dx + w) % w;
      contrast = Math.min(contrast, guide[i] - (guide[a] + guide[b]) / 2);
    }
    peaks[i] = clamp((contrast - 15) * 11, 0, 255);
  }
}
const mono = { width: w, height: h, channels: 1 };
// Sharp erodes the black background to expand bright mask pixels.
const spread = await sharp(peaks, { raw: mono }).greyscale().erode(3).raw().toBuffer();
const mask = await sharp(spread, { raw: mono }).resize(width, height).greyscale().blur(3.2).raw().toBuffer();
const smooth = await sharp(pixels, { raw }).blur(8).raw().toBuffer();
for (let i = 0; i < mask.length; ++i) {
  const j = i * 3;
  if (mask[i]) {
    const weight = Math.min(1, mask[i] / 170);
    for (let k = j; k < j + 3; k++) pixels[k] = Math.round(pixels[k] + (smooth[k] - pixels[k]) * weight);
  }
  // Lift midtones for the low-exposure shader. Keep the poles dark and
  // roll off the gain in the core.
  const level = (pixels[j] + 2 * pixels[j + 1] + pixels[j + 2]) / 4;
  const lift = Math.max(0, Math.min((level - 24) * 0.28, (255 - level) * 0.56));
  const gain = 1 + lift / Math.max(level, 1);
  for (let k = j; k < j + 3; k++) pixels[k] = Math.min(255, Math.round(pixels[k] * gain));
}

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
for (const w of [width, 4096, 2048, 1024]) {
  const data = w === width ? pixels : await sharp(pixels, { raw }).resize(w, w/2).raw().toBuffer();
  closeSphere(data, w);
  const name = w === 1024 ? 'milky-way-preview.webp' : `milky-way-${w / 1024}k.webp`;
  const bytes = await sharp(data, { raw: { width: w, height: w/2, channels: 3 } })
    .webp({ quality: w === 1024 ? 80 : 91, effort: 5, smartSubsample: true }).toBuffer();
  await writeFile(new URL(name, root), bytes);
  outputs.push({ name, width: w, height: w/2, bytes: bytes.length, sha256: sha(bytes) });
}
const provenance = {
  source: 'Text-to-image artistic reconstruction of diffuse Milky Way light. No observational input or reference images.',
  model: 'gemini-nano-banana-3', provider: 'RouteK', prompt: 'milky-way-prompt.txt',
  request: { imageSize: '8K', thinkingLevel: 'HIGH', targetPixelsInPrompt: [11520, 5760] },
  response: { format: 'jpeg', pixels: [11520, 5760], sha256: sha(original) },
  projection: 'Equirectangular 360 x 180 degrees, north up, Galactic plane at mid-height, centre at l=0, b=0.',
  limitations: 'Dust and light patterns are illustrative. Generated specks can remain. Catalogue stars are a separate HYG layer.',
  processing: 'Resample to 8192 x 4096, reduce grain and isolated bright peaks, lift midtones, converge polar rows and close the wrap. WebP Q91 for display tiers, Q80 for preview.',
  preview: outputs.pop(), outputs,
};
await writeFile(new URL('milky-way.json', root), JSON.stringify(provenance, null, 2) + '\n');
console.table([provenance.preview, ...outputs], ['name', 'width', 'bytes']);
