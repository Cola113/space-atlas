// XZ is the disk; world extents preserve the Hubble image-plane aspect.
// Heights and dispersions are illustrative. The companion is set slightly
// behind the main disk to separate the two volumes, not as a distance fit.
export const WORLD_WIDTH = 12.8, WORLD_HEIGHT = 8.8832;
export const ORIGIN = [.387125, .485411] as const;
export const COMPANION = [5.7504, -.38, -1.3376] as const;
export const NOISE_SIZE = 64;
export const STAR_COUNT = 262000;
const TAU = Math.PI * 2;

function seedGenerator() {
  let seed = 0x51a32;
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

export function createField(field: Uint8Array | Uint8ClampedArray, width: number, height: number, count = STAR_COUNT) {
  if (!width || !height || field.length !== width * height * 4) throw new Error('Invalid M51 field');
  const random = seedGenerator();
  const gaussian = () => Math.sqrt(-2 * Math.log(Math.max(1e-8, random()))) * Math.cos(TAU * random());
  const noise = new Uint8Array(NOISE_SIZE ** 3 * 4);
  for (let i = 0; i < noise.length; i++) noise[i] = random() * 256;
  // Build an inverse distribution over 2x2 cells. This permits subpixel
  // jitter and variable star heights without a particle for every pixel.
  const cells = Math.floor(width / 2), rows = Math.floor(height / 2);
  const weights = new Float64Array(cells * rows);
  let mass = 0;
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < cells; column++) {
      const i = 8 * (row * width + column);
      const young = Math.max(0, field[i + 3] - 128);
      mass += field[i] * field[i] * .003 + .85 * field[i + 2] + young * 1.42;
      weights[column + row * cells] = mass;
    }
  }
  if (!mass) throw new Error('Empty M51 field');

  // Interleave populations: reducing the draw count keeps exactly the same
  // stars in the same places. Only the camera moves, never the random seed.
  const stars = new Float32Array(count * 7);
  for (let i = 0; i < count; i++) {
    const group = random(), white = random();
    let x: number, y: number, z: number, heat: number;
    if (group < .55) {
      const selected = random() * mass;
      let low = 0, high = weights.length - 1;
      while (low < high) {
        const mid = (low + high) >>> 1;
        if (weights[mid] <= selected) low = mid + 1;
        else high = mid;
      }
      const u = 2 * (low % cells), v = 2 * Math.floor(low / cells);
      const k = 4 * (u + v * width);
      const young = Math.min(1, Math.max(0, field[k + 3] - 128) / 115 + field[k + 2] / 230);
      const radius = .038 - young * .031;
      x = ((u + 1) / width - ORIGIN[0]) * WORLD_WIDTH + radius * gaussian();
      z = ((v + 1) / height - ORIGIN[1]) * WORLD_HEIGHT + radius * gaussian();
      y = gaussian() * (.085 - .048 * young) + .046 * field[k + 2] / 255;
      heat = .38 + .37 * random() + .25 * young;
    } else if (group < .92) {
      const companion = group > .862;
      const a = TAU * random(), r = Math.sqrt(-Math.log(Math.max(1e-8, random())));
      const radius = r * (companion ? .85 : .18 + 3.1 * random() ** 1.17);
      x = radius * Math.sin(a);
      z = radius * Math.cos(a);
      y = gaussian() * (.098 + .156 * Math.exp(-radius));
      heat = .06 + .47 * random();
      if (companion) {
        x = x * .84 + COMPANION[0];
        z += COMPANION[2];
        y += COMPANION[1];
      }
    } else {
      const a = random() * TAU, polar = 2 * random() - 1;
      const radial = 55 * Math.sqrt(1 - polar * polar);
      x = Math.cos(a) * radial; z = Math.sin(a) * radial; y = polar * 55;
      heat = random();
    }
    const size = .223 + .465 * white ** 3 + .58 * white ** 21 + 1.68 * white ** 522;
    const j = i * 7;
    stars[j] = x; stars[j + 1] = y; stars[j + 2] = z;
    stars[j + 3] = 1.16 - heat * .66;
    stars[j + 4] = .65 + .23 * heat;
    stars[j + 5] = .37 + .95 * heat;
    stars[j + 6] = size * (group >= .92 ? 1.82 : 1);
  }
  return { noise, stars };
}
