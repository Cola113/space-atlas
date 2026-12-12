// Optional, offline, deterministic rebuild: node scripts/build-whirlpool-guide.mjs
// Hubble heic0506a (CC BY 4.0): NASA, ESA, S. Beckwith (STScI), and
// The Hubble Heritage Team (STScI/AURA). See public/whirlpool-galaxy/sources.json.
// Regional weights extracted from the *published composite*, not photometry,
// measured distances, a gas column map or deprojection of the disk.
import sharp from 'sharp';
import { fileURLToPath } from 'node:url';

const path = name => fileURLToPath(new URL('../public/whirlpool-galaxy/' + name, import.meta.url));
const width = 1600;
const input = await sharp(path('overview.webp')).removeAlpha().resize(width).raw().toBuffer({ resolveWithObject: true });
const { height } = input.info;
const blur = sigma => sharp(input.data, { raw: input.info }).blur(sigma).raw().toBuffer();
const [fine, middle, broad] = await Promise.all([blur(.74), blur(4.1), blur(18)]);
const out = Buffer.alloc(width * height * 4);
const clamp = x => Math.max(0, Math.min(1, x));
const smooth = x => { x = clamp(x); return x * x * (3 - 2 * x); };
const quantize = x => Math.round(clamp(x) * 63) * 4;
for (let j = 0; j < height; j++) {
  for (let i = 0; i < width; i++) {
    const x = ((i + .5) / width - .387125) * 12.8;
    const z = ((j + .5) / height - .485411) * 8.8832;
    const r = Math.hypot(x, z), companion = Math.hypot(x - 5.7504, z + 1.3376);
    const near = Math.exp(-r * .9), warm = Math.exp(-companion * 1.33);
    const k = (j * width + i) * 3;
    const red = fine[k], green = fine[k + 1], blue = fine[k + 2];
    const mid = middle[k + 1], base = broad[k + 1];
    // Exclude isolated field stars and feather the finite reach of the mosaic.
    const gate = smooth((base - 20) / 28) * smooth(Math.min(i, j, width - i, height - j) / 90);
    const deficit = clamp((base - green - 3) / (base + 16));
    const excess = red - green - 18 * near - 51 * warm;
    const burst = clamp((excess - 10) / 83) * smooth((red - broad[k] - 9) / 49);
    const pink = burst * smooth((blue - green + 23) / 26);
    const lane = (2.9 * deficit + .014 * Math.max(0, excess)) * (1 - pink);
    const cold = Math.max(0, blue - red);
    const arm = (.26 * green + .54 * mid + .2 * base + 1.2 * cold
      - 25 - 137 * near - 231 * warm) / 126;
    const knots = (cold + .69 * (green - base) + .32 * (blue - middle[k + 2]) - 6) / 53;
    const q = 4 * (i + j * width);
    // R arm emissivity, G extinction, B emission knots, A young stellar
    // concentration. Keep A >= 128 for browsers with premultiplied readback.
    out[q] = quantize(gate * clamp(arm) ** 1.5);
    out[q + 1] = quantize(gate * lane);
    out[q + 2] = quantize(gate * pink);
    out[q + 3] = 128 + quantize(gate * knots * smooth((blue - red + 30) / 37)) / 2;
  }
}
const result = await sharp(out, { raw: { width, height, channels: 4 } })
  .webp({ lossless: true, effort: 5 }).toFile(path('field.webp'));
console.log('M51 guide:', result.width, result.height, result.size, 'bytes');

// A coarse, independent prior for the broad stellar population. Collapse
// the blurred image (sigma 18 at width 1600) to one scalar before decimating.
// Relative levels only: no display colours, distance or inferred mass.
const envelope = Buffer.alloc(width * height);
for (let i = 0; i < envelope.length; i++) {
  const x = i % width, z = Math.floor(i / width);
  const edge = smooth(Math.min(x, z, width - x, height - z) / 129);
  const luma = .21 * broad[3 * i] + .72 * broad[3 * i + 1] + .07 * broad[3 * i + 2];
  envelope[i] = Math.round(255 * clamp((luma - 13) / 204) * edge);
}
const continuum = await sharp(envelope, { raw: { width, height, channels: 1 } })
  .resize(400, 278, { fit: 'fill' }).webp({ lossless: true, effort: 5 }).toFile(path('continuum.webp'));
console.log('M51 continuum:', continuum.width, continuum.height, continuum.size, 'bytes');
