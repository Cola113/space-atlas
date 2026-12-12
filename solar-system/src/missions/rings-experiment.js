import { RING_TABLE, RING_TAU_PROFILE } from '../ring-optical-depth.js';
import quality from './rings-quality.json' with { type: 'json' };

const { source, coversKm, tau, scale } = RING_TAU_PROFILE;
const flags = atob(quality.flags);
export const [INNER, OUTER] = coversKm;
export const SPAN = OUTER - INNER;
export const MAX_ZOOM = 512; // At least 129 km in view. Never invent sub-km structure.
export const SOURCE = source;
export const INITIAL = { radius: 119000, elevation: 18, zoom: 1, left: INNER };
export const PRESETS = [
  { label: '泰坦细环', radius: 77875, zoom: 256 },
  { label: 'B 环', radius: 106055, zoom: 2 },
  { label: '卡西尼缝', radius: 119000, zoom: 8 },
  { label: '恩克缝', radius: 133600, zoom: 64 },
  { label: '基勒缝', radius: 136495, zoom: 256 },
];
const LABELS = {
  'C ring': 'C 环', 'Titan Ringlet': '泰坦细环', 'Maxwell Ringlet': '麦克斯韦细环',
  'Bond Ringlet': '邦德细环', 'Dawes Ringlet': '道斯细环', 'Cassini Division': '卡西尼缝',
  'Huygens Ringlet': '惠更斯细环', 'Herschel Ringlet': '赫歇尔细环', 'Laplace Ringlet': '拉普拉斯细环',
  'Encke Gap': '恩克缝', 'Keeler Gap': '基勒缝', 'Roche Division': '洛希分界', 'F ring': 'F 环',
};
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const sine = angle => Math.sin(angle * Math.PI / 180);

export function locationName(r) {
  const name = RING_TABLE.find(([, a, b]) => r >= a && r < b)?.[0] || 'F ring';
  if (name.startsWith('B ring')) return 'B 环';
  if (name.startsWith('A ring')) return 'A 环';
  return LABELS[name] || name;
}

// Unscattered flux of one virtual point source; not the rings' reflected radiance.
// |B| is measured from the ring plane, not from its normal. Never simulate B = 0.
export function transmission(depth, angle) {
  if (!(depth >= 0 && angle >= 5 && angle <= 90)) throw new RangeError('Invalid thin-slab geometry');
  return Math.exp(-depth / sine(angle));
}

export function readStar(radius, elevation) {
  const r = clamp(Math.round(radius), INNER, OUTER);
  const i = r - INNER;
  const flag = flags.charCodeAt(i >> 2) >> ((i & 3) * 2) & 3;
  const depth = tau[i] / scale;
  const note = quality.invalid.includes(r) ? '坏点插值'
    : ['实测剖面', '插值点', '低于检测下限', '达到检测上限'][flag];
  return { radius: r, name: locationName(r), depth, note, transmission: transmission(depth, elevation) };
}

export function sampleDomain(state, zoom, anchor = state.radius, fraction = .5) {
  zoom = clamp(zoom, 1, MAX_ZOOM);
  const span = SPAN / zoom;
  const left = clamp(anchor - clamp(fraction, 0, 1) * span, INNER, OUTER - span);
  return { ...state, left, zoom, radius: clamp(Math.round(state.radius), Math.ceil(left), Math.floor(left + span)) };
}

// Both the image and the pointer use the same orthographic major axis. Along it,
// radius is linear in x and cannot hide behind Saturn for any allowed elevation.
export function frame(state, width, height) {
  const tight = Math.min(1, Math.log2(state.zoom) / 2);
  const startX = Math.max(44, (.365 - tight * .27) * width), endX = width - Math.max(44, width * .073);
  const scale = (endX - startX) / (SPAN / state.zoom);
  const slope = -Math.min(.49, (.60 - .17*tight) * height / width);
  const xAt = r => startX + (r - state.left) * scale;
  const yAt = x => height * .52 + (x - width * .56) * slope;
  return { startX, endX, scale, slope, xAt, yAt, radiusAt: x => state.left + (x - startX) / scale };
}

// One min/max envelope per chart pixel. Averaging the depth and exponentiating
// afterwards loses narrow transparent slots and overstates attenuation.
export function profile(state, bins) {
  const mu = sine(state.elevation), span = SPAN / state.zoom, step = span / bins;
  const out = new Float32Array(3 * bins);
  for (let j = 0; j < bins; j++) {
    const a = state.left - INNER + j * step, b = a + step;
    const start = step < 1 ? Math.round((a + b) * .5) : Math.ceil(a);
    const end = step < 1 ? start : Math.min(tau.length - 1, j===bins-1 ? Math.floor(b) : Math.ceil(b) - 1);
    let min = 1, max = 0, sum = 0;
    for (let k = start; k <= end; k++) {
      const t = Math.exp(-tau[k] / (scale * mu));
      min = Math.min(min, t);
      max = Math.max(max, t);
      sum += t;
    }
    out[j * 3] = min;
    out[j * 3 + 1] = sum / (end - start + 1);
    out[j * 3 + 2] = max;
  }
  return out;
}
