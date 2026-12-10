export const TEMPERATURE_SAMPLES = 256;
export const MIN_KELVIN = 1000;
export const MAX_KELVIN = 30000;

/** Planck spectrum integrated against the Wyman et al. (2013) analytic fits
 * to the CIE 1931 2° colour matching functions, then converted to linear sRGB.
 * The table retains chromaticity only. The disk flux and g^4 set brightness.
 */
export function blackbodyColors() {
  const bump = (w: number, center: number, left: number, right: number) =>
    Math.exp(-0.5 * ((w - center) * (w < center ? left : right)) ** 2);
  const data = new Float32Array(TEMPERATURE_SAMPLES * 4);
  for (let i = 0; i < TEMPERATURE_SAMPLES; i++) {
    const temperature = MIN_KELVIN + (MAX_KELVIN - MIN_KELVIN) * i / (TEMPERATURE_SAMPLES - 1);
    let x = 0, y = 0, z = 0;
    for (let w = 380; w <= 780; w += 2) {
      const planck = (560 / w) ** 5 / Math.expm1(1.438776877e7 / (w * temperature));
      x += planck * (1.056 * bump(w, 599.8, .0264, .0323) + .362 * bump(w, 442, .0624, .0374) - .065 * bump(w, 501.1, .049, .0382));
      y += planck * (.821 * bump(w, 568.8, .0213, .0247) + .286 * bump(w, 530.9, .0613, .0322));
      z += planck * (1.217 * bump(w, 437, .0845, .0278) + .681 * bump(w, 459, .0385, .0725));
    }
    const rgb = [
      Math.max(0, 3.2404542 * x - 1.5371385 * y - .4985314 * z),
      Math.max(0, -.969266 * x + 1.8760108 * y + .041556 * z),
      Math.max(0, .0556434 * x - .2040259 * y + 1.0572252 * z),
    ];
    const peak = Math.max(...rgb);
    rgb.forEach((channel, c) => { data[i * 4 + c] = channel / peak; });
    data[i * 4 + 3] = 1;
  }
  return data;
}
