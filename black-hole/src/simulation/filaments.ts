/** Periodic, seeded value noise. Each channel is a different range of eddy
 * scales, not an image of a disk. The gas is advected in the shader where
 * radius, orbital frequency and the ray's actual azimuth are known.
 */
export const FIELD_SIZE = 512;

export function filamentField() {
  const n = FIELD_SIZE;
  const data = new Uint8Array(n * n * 4);
  let seed = 0x7b1d35e5;
  const layer = new Float32Array(n * n);
  const lattice = new Float32Array(n * n);
  const smooth = (v: number) => v * v * (3 - 2 * v);
  const octave = (nx: number, ny: number, weight: number) => {
    for (let i = 0; i < nx * ny; i++) {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      lattice[i] = seed / 0x80000000 * weight;
    }
    for (let y = 0; y < n; y++) {
      const sy = y * ny / n, iy = Math.floor(sy), ty = smooth(sy - iy);
      const a = iy * nx, b = (iy + 1) % ny * nx;
      for (let x = 0; x < n; x++) {
        const sx = x * nx / n, ix = Math.floor(sx), jx = (ix + 1) % nx, tx = smooth(sx - ix);
        const left = lattice[a + ix] * (1 - ty) + lattice[b + ix] * ty;
        const right = lattice[a + jx] * (1 - ty) + lattice[b + jx] * ty;
        layer[y * n + x] += left * (1 - tx) + right * tx;
      }
    }
  };
  const pack = (channel: number) => {
    for (let i = 0; i < layer.length; i++) {
      data[i * 4 + channel] = Math.round(Math.max(0, Math.min(255, (1 + layer[i]) * 127.5)));
    }
    layer.fill(0);
  };
  octave(12, 12, .75); octave(27, 32, .39); octave(61, 77, .21); pack(0);
  octave(19, 48, .73); octave(43, 116, .41); octave(93, 230, .24); pack(1);
  octave(26, 141, .79); octave(67, 262, .43); octave(147, 415, .24); pack(2);
  octave(87, 84, .73); octave(197, 191, .46); octave(391, 366, .27); pack(3);
  return data;
}
