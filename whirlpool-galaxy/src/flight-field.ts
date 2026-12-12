// Approximate ridge traced in the 1280 × 888 Hubble heic0506a preview.
// The camera faces the inner dark lane near (619,502). Rotate this *image*
// coordinate basis for composition, not as a claim to deproject the galaxy.
const RIDGE = [
  [443,405], [464,380], [521,350], [577,357], [615,394], [632,444],
  [629,489], [601,541], [559,586], [505,627], [427,661], [342,644],
  [265,606], [199,552], [162,484], [149,399], [160,310], [197,242],
  [252,204], [329,158], [414,115], [502,90], [615,76],
].map(([u, v]) => {
  const x = (u - 495.5) / 70, y = (v - 431) / 70;
  return { x: .5 * x - .8660254 * y, z: .8660254 * x + .5 * y };
});

export const FIELD_SIZE = 512;
export const NOISE_SIZE = 64;
export const STAR_COUNT = 156000;
const TAU = Math.PI * 2;

// A fixed seed keeps the same field at every frame, resolution and viewing angle.
function seedGenerator() {
  let seed = 0x51a32;
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function ridge(t: number) {
  const index = Math.min(RIDGE.length - 2, Math.floor(t));
  const a = RIDGE[Math.max(index - 1, 0)], b = RIDGE[index];
  const c = RIDGE[index + 1], d = RIDGE[Math.min(index + 2, RIDGE.length - 1)];
  const u = t - index;
  function interpolate(x: number, y: number, z: number, w: number) {
    return y + .5 * u * (z - x + u * (2 * x - 5 * y + 4 * z - w + u * (3 * (y - z) + w - x)));
  }
  return { x: interpolate(a.x, b.x, c.x, d.x), z: interpolate(a.z, b.z, c.z, d.z) };
}

export function createField() {
  const random = seedGenerator();
  const gaussian = () => Math.sqrt(-2 * Math.log(Math.max(1e-8, random()))) * Math.cos(TAU * random());
  const field = new Uint8Array(FIELD_SIZE * FIELD_SIZE * 4);
  const noise = new Uint8Array(NOISE_SIZE ** 3 * 4);
  for (let i = 0; i < noise.length; i++) noise[i] = random() * 256;

  // RGBA are four *scalar* guides: diffuse arm light, dust, emission regions,
  // young clusters. None is an RGB picture. The fragment shader integrates
  // different, inhomogeneous 3D distributions from these profiles.
  function stamp(x: number, z: number, radius: number, channel: number, weight: number) {
    const u = (x / 14 + .5) * FIELD_SIZE, v = (z / 14 + .5) * FIELD_SIZE;
    const sigma = radius * FIELD_SIZE / 14, scale = .5 / (sigma * sigma);
    const extent = Math.ceil(sigma * 3);
    for (let j = Math.max(0, Math.floor(v) - extent); j <= Math.min(FIELD_SIZE - 1, v + extent); j++) {
      const row = weight * 255 * Math.exp(-((j - v) ** 2) * scale);
      for (let i = Math.max(0, Math.floor(u) - extent); i <= Math.min(FIELD_SIZE - 1, u + extent); i++) {
        const offset = 4 * (i + j * FIELD_SIZE) + channel;
        const value = row * Math.exp(-((i - u) ** 2) * scale);
        if (value > field[offset]) field[offset] = value;
      }
    }
  }

  const knots: { x: number; z: number; radius: number; red: boolean }[] = [];
  for (let i = 0; i < 360; i++) {
    const t = (RIDGE.length - 1) * i / 360, p = ridge(t);
    const envelope = Math.min(1, t / 2, (RIDGE.length - 1 - t) / 3);
    const thick = .25 + t * .014;
    const inner = 1 - .18 / Math.hypot(p.x, p.z);
    stamp(p.x, p.z, thick, 0, envelope);
    stamp(p.x * inner, p.z * inner, .115 + .05 * Math.sin(2.5 * t) ** 2, 1, envelope);
    stamp(p.x * (inner - .11), p.z * (inner - .11), .048, 1, envelope * .55);
    if (random() < .39 * envelope) {
      const red = random() < .51;
      const ratio = 1 + (red ? .017 : .075);
      const x = p.x * ratio + .13 * gaussian(), z = p.z * ratio + .13 * gaussian();
      const radius = .03 + .14 * random() ** 2;
      knots.push({ x, z, radius, red });
      stamp(x, z, radius * 1.45, red ? 2 : 3, .25 + .73 * random());
    }
  }

  // Interleave populations so lower LOD uses the same positions, not a new seed.
  const stars = new Float32Array(STAR_COUNT * 7);
  for (let i = 0; i < STAR_COUNT; i++) {
    const group = random(), white = random();
    let x: number, y: number, z: number, heat: number;
    if (group < .35) {
      const a = TAU * random(), r = Math.abs(gaussian()) * 2.2;
      x = r * Math.sin(a); z = r * Math.cos(a);
      y = gaussian() * (.16 + .16 * Math.exp(-r));
      heat = .15 + .43 * random();
    } else if (group < .79) {
      const t = random() * (RIDGE.length - 1), p = ridge(t);
      x = p.x + gaussian() * .31; z = p.z + gaussian() * .31;
      y = gaussian() * .13;
      heat = .28 + .72 * random();
    } else if (group < .96) {
      const k = knots[Math.floor(random() * knots.length)];
      x = k.x + k.radius * gaussian(); z = k.z + k.radius * gaussian();
      y = gaussian() * .065;
      heat = .58 + random() * .42;
    } else {
      const a = random() * TAU;
      x = Math.cos(a) * 16; z = Math.sin(a) * 16; y = gaussian() * 7;
      heat = random();
    }
    const size = .25 + .51 * white ** 3 + .48 * white ** 22 + 1.64 * white ** 247;
    const j = i * 7;
    stars[j] = x; stars[j + 1] = y; stars[j + 2] = z;
    stars[j + 3] = 1.15 - heat * .68;
    stars[j + 4] = .65 + .23 * heat;
    stars[j + 5] = .36 + .96 * heat;
    stars[j + 6] = size * (group > .96 ? 2 : 1);
  }
  return { field, noise, stars };
}
