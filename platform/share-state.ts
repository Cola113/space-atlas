import { sceneById } from './scenes.js';
import { MASS_SOLAR, MAX_SPIN, type MassScale } from '../black-hole/src/simulation/kerr';

export type Triplet = [number, number, number];
type ShareScene = 'solar-system' | 'black-hole' | 'orion-nebula' | 'whirlpool-galaxy';
type SolarClock = { date: number; playing: boolean; speed: number; direction: 1 | -1 };

export type OrbitShare = SolarClock & {
  kind: 'orbit';
  body?: string;
  landmark?: string;
  mode?: 'close' | 'system';
  follow: boolean;
  dynamics?: boolean;
  brief?: boolean;
  camera?: { offset: Triplet; target: Triplet };
};

export type SurfaceShare = SolarClock & {
  kind: 'surface';
  site: string;
  heading?: number;
  pitch?: number;
  zoom: number;
  dynamics?: boolean;
};

export type BlackHoleShare = {
  kind: 'black-hole';
  time: number;
  playing: boolean;
  speed: number;
  cruise: boolean;
  camera?: { zoom: number; polar: number; azimuth: number; target: Triplet };
  probe: 'radial' | 'spiral' | 'isco';
  probeEnabled: boolean;
  spin?: number;
  mass?: MassScale;
};

export type OrionShare = {
  kind: 'orion-nebula';
  time: number;
  playing: boolean;
  camera?: { yaw: number; pitch: number; zoom: number; u: number; v: number };
  landmark?: string;
  infrared: number;
  exposure: number;
  stars: number;
  split?: boolean;
};

export const OBSERVATORY_LAB_IDS = [
  'rings', 'echo', 'samples', 'venus', 'jupiter', 'cassini',
  'phobos', 'mars-loop', 'earth-eclipse', 'analemma',
  'lunar-libration', 'gravity-assist', 'laplace-resonance', 'earth-seasons',
  'horseshoe-orbit', 'mercury-resonance', 'lagrange-jwst', 'kepler-area',
] as const;
export const TIANGONG_SHOTS = ['ocean', 'dawn', 'city'] as const;

export type LabShare = {
  kind: 'lab';
  lab: typeof OBSERVATORY_LAB_IDS[number];
  position?: number;
  choice?: number;
};

export type TiangongShare = {
  kind: 'tiangong';
  shot?: typeof TIANGONG_SHOTS[number];
  offset?: number;
  porthole?: boolean;
};

export type WhirlpoolFlightShare = {
  azimuth: number;
  elevation: number;
  distance: number;
  target: [number, number];
  differential?: boolean;
  phase?: number;
};

export const ORION_LANDMARK_IDS = ['trapezium', 'bar', 'dark-bay', 'm43', 'proplyds', 'overview'] as const;
export const ORION_VIEW_CONE = 28 * Math.PI / 180;
export const WHIRLPOOL_PINS = ['core', 'formation', 'dust', 'companion'] as const;
export const WHIRLPOOL_MAX_ZOOM = 8;
export type WhirlpoolShare = {
  kind: 'whirlpool-galaxy';
  // Image coordinates, not screen pixels. The split is a percentage of the detail frame.
  camera: { u: number; v: number; zoom: number };
  landmark?: typeof WHIRLPOOL_PINS[number];
  pins: boolean;
  split: number;
  flight?: WhirlpoolFlightShare;
};
export type ShareState = OrbitShare | SurfaceShare | LabShare | TiangongShare | BlackHoleShare | OrionShare | WhirlpoolShare;
export type SharePolicy = {
  rates: readonly number[];
  defaultRate: number;
  dateLimit: number;
  zoomRange: readonly [number, number];
  validBody: (id: string) => boolean;
  validSite: (id: string, date: number) => boolean;
  validLandmark: (body: string, id: string) => boolean;
};
export type ReadShare = { state: ShareState | null; warning?: string } | null;

const VERSION = '1';
const BLACK_HOLE_DEFAULT_POSE = [1, 1.31, 0.32, 0, 0, 0] as const;
const BLACK_HOLE_RATES = [0.25, 0.5, 1, 2, 4];
const KEYS = ['v', 't', 'p', 's', 'd', 'body', 'landmark', 'site', 'm', 'f', 'a', 'b', 'cam', 'h', 'u', 'z', 'c', 'probe', 'on', 'spin', 'mass', 'ir', 'exp', 'sky', 'split', 'lab', 'pos', 'ch', 'tt', 'port', 'fcam', 'diff', 'ph'];
const ZERO: Triplet = [0, 0, 0];
const ID = /^[a-z0-9][a-z0-9-]{0,63}$/;
const DECIMAL = /^-?(?:\d+(?:\.\d+)?|\.\d+)$/;
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const wrap = (value: number, period: number) => ((value % period) + period) % period;
const degree = (value: number) => wrap(value, 360);
const azimuth = (value: number) => wrap(value + Math.PI, Math.PI * 2) - Math.PI;
const short = (value: number) => String(Number(value.toFixed(6)));
const join = (values: readonly number[]) => values.map(short).join('~');

export function observationURL(origin: string, state: ShareState, defaultSolarRate = 1000): string {
  const scene = state.kind === 'orbit' || state.kind === 'surface' || state.kind === 'lab' || state.kind === 'tiangong' ? 'solar-system' : state.kind;
  const url = new URL(sceneById(scene)!.path, origin);
  const params = url.searchParams;
  params.set('v', VERSION);
  const set = (key: string, value: string | number | undefined, fallback?: string | number) => {
    if (value !== undefined && value !== fallback) params.set(key, String(value));
  };
  if (state.kind === 'black-hole') {
    set('t', short(state.time), '0');
    set('p', Number(state.playing), 1);
    set('s', state.speed, 1);
    set('c', Number(state.cruise), 0);
    set('probe', state.probe, 'radial');
    set('on', Number(state.probeEnabled), 0);
    if (state.spin !== undefined) set('spin', short(state.spin), '0');
    set('mass', state.mass, 'geometric');
    if (state.camera) {
      const c = state.camera;
      set('cam', join([c.zoom, c.polar, azimuth(c.azimuth), ...c.target]), join(BLACK_HOLE_DEFAULT_POSE));
    }
  } else if (state.kind === 'orion-nebula') {
    set('t', short(state.time), '0');
    set('p', Number(state.playing), 1);
    set('landmark', state.landmark);
    set('ir', short(state.infrared), '0');
    set('exp', short(state.exposure), '1.25');
    set('sky', short(state.stars), '0.7');
    set('split', Number(state.split === true), 0);
    if (state.camera) {
      const c = state.camera;
      set('cam', join([c.yaw, c.pitch, c.zoom, c.u, c.v]));
    }
  } else if (state.kind === 'whirlpool-galaxy') {
    const { u, v, zoom } = state.camera;
    set('cam', join([u, v, zoom]), '0.5~0.5~1');
    set('landmark', state.landmark);
    set('p', Number(state.pins), 1);
    set('split', short(state.split), '50');
    if (state.flight) {
      const f = state.flight;
      params.set('explore', '1');
      set('fcam', join([azimuth(f.azimuth), f.elevation, f.distance, f.target[0], f.target[1]]));
      if (f.differential) {
        params.set('diff', '1');
        if (f.phase !== undefined) set('ph', short(clamp(f.phase, 0, 1)), '0');
      }
    }
  } else if (state.kind === 'lab') {
    params.set('lab', state.lab);
    if (state.position !== undefined) set('pos', Math.round(clamp(state.position, 0, 2) * 1000), 1000);
    if (state.choice !== undefined) set('ch', Math.max(0, Math.min(9, Math.trunc(state.choice))), 0);
  } else if (state.kind === 'tiangong') {
    params.set('station', 'tiangong');
    set('shot', state.shot, 'ocean');
    if (state.offset !== undefined) set('tt', Math.max(0, Math.round(state.offset)));
    set('port', Number(state.porthole === true), 0);
  } else {
    // Signed Unix milliseconds preserve the UTC instant, including pre-1970 dates.
    set('t', Math.trunc(state.date));
    set('p', Number(state.playing), 1);
    set('s', state.speed, defaultSolarRate);
    set('d', state.direction, 1);
    set('a', Number(state.dynamics !== false), 1);
    if (state.kind === 'surface') {
      set('site', state.site);
      if (state.heading !== undefined) set('h', short(degree(state.heading)));
      if (state.pitch !== undefined) set('u', short(state.pitch));
      set('z', short(state.zoom), '1');
    } else {
      set('body', state.body);
      set('landmark', state.landmark);
      if (!state.landmark) set('m', state.mode);
      if (state.landmark) set('b', Number(state.brief !== false), 1);
      set('f', Number(state.follow), 0);
      if (state.camera) {
        const { offset, target } = state.camera;
        set('cam', join(target.some(Boolean) ? [...offset, ...target] : offset));
      }
    }
  }
  // The delimiter is URL-safe and deliberately human-inspectable.
  url.search = params.toString().replace(/%7E/g, '~');
  return url.href;
}

export function readObservationShare(search: string, scene: ShareScene, policy?: SharePolicy): ReadShare {
  const params = new URLSearchParams(search);
  if (!KEYS.some(key => params.has(key))) return null;
  if (search.length > 2048 || params.getAll('v').length !== 1 || params.get('v') !== VERSION) {
    return { state: null, warning: '观测链接缺少版本或版本暂不支持，已打开默认观测。' };
  }
  let repaired = false;
  const get = (key: string) => {
    const entries = params.getAll(key);
    if (entries.length > 1) { repaired = true; return null; }
    return entries[0] ?? null;
  };
  const fail = () => { repaired = true; return undefined; };
  const token = (key: string, valid: (value: string) => boolean) => {
    const value = get(key);
    return value === null ? undefined : valid(value) ? value : fail();
  };
  const number = (raw: string) => raw.length <= 28 && DECIMAL.test(raw) && Number.isFinite(Number(raw)) ? Number(raw) : undefined;
  const bounded = (value: number, min: number, max: number) => {
    const result = clamp(value, min, max);
    if (value !== result) repaired = true;
    return result;
  };
  const numeric = (key: string, validate: (value: number) => number | undefined = value => value) => {
    const raw = get(key);
    if (raw === null) return undefined;
    const value = number(raw);
    return value === undefined ? fail() : validate(value);
  };
  const bit = (key: string, fallback: boolean) => {
    const value = get(key);
    if (value === null) return fallback;
    if (value === '0' || value === '1') return value === '1';
    repaired = true;
    return fallback;
  };
  const vector = (lengths: number[]) => {
    const raw = get('cam');
    if (raw === null) return undefined;
    const values = raw.split('~').map(number);
    return lengths.includes(values.length) && values.every(value => value !== undefined) ? values as number[] : fail();
  };
  const rate = (rates: readonly number[], fallback: number) =>
    numeric('s', value => rates.includes(value) ? value : fail()) ?? fallback;
  const result = (state: ShareState | null, fallback?: string): ReadShare => ({ state,
    warning: fallback || (repaired ? '观测链接中的部分设置无效，已使用可用的观测设置。' : undefined),
  });

  if (scene === 'black-hole') {
    const raw = vector([6]) ?? BLACK_HOLE_DEFAULT_POSE;
    const length = Math.hypot(...raw.slice(3));
    const factor = length > 2.3 ? 2.3 / length : 1;
    if (factor !== 1) repaired = true;
    return result({
      kind: 'black-hole', time: numeric('t', value => bounded(value, 0, 1e12)) ?? 0,
      playing: bit('p', true), speed: rate(BLACK_HOLE_RATES, 1), cruise: bit('c', false),
      camera: {
        zoom: bounded(raw[0], 0.14, 5.19), polar: bounded(raw[1], 0.08, Math.PI - 0.08),
        azimuth: azimuth(raw[2]), target: [raw[3] * factor, raw[4] * factor, raw[5] * factor],
      },
      probe: (token('probe', value => ['radial', 'spiral', 'isco'].includes(value)) ?? 'radial') as BlackHoleShare['probe'],
      probeEnabled: bit('on', false),
      spin: numeric('spin', value => bounded(value, 0, MAX_SPIN)) ?? 0,
      mass: (token('mass', value => Object.hasOwn(MASS_SOLAR, value)) ?? 'geometric') as MassScale,
    });
  }

  if (scene === 'orion-nebula') {
    const raw = vector([5]);
    const magnitude = raw ? Math.hypot(raw[0], raw[1]) : 0;
    const factor = magnitude > ORION_VIEW_CONE ? bounded(magnitude, 0, ORION_VIEW_CONE) / magnitude : 1;
    return result({
      kind: 'orion-nebula', time: numeric('t', value => bounded(value, 0, 96)) ?? 0,
      playing: bit('p', true), landmark: token('landmark', value => ORION_LANDMARK_IDS.some(id => id === value)),
      infrared: numeric('ir', value => bounded(value, 0, 1)) ?? 0,
      exposure: numeric('exp', value => bounded(value, .5, 2.2)) ?? 1.25,
      stars: numeric('sky', value => bounded(value, 0, 1.5)) ?? .7,
      split: bit('split', false),
      camera: raw ? { yaw: raw[0] * factor, pitch: raw[1] * factor,
        zoom: bounded(raw[2], 1, 3.5), u: bounded(raw[3], .12, .88), v: bounded(raw[4], .12, .88) } : undefined,
    });
  }

  if (scene === 'whirlpool-galaxy') {
    const [u, v, zoom] = vector([3]) ?? [.5, .5, 1];
    const id = token('landmark', value => WHIRLPOOL_PINS.some(pin => pin === value));
    let flight: WhirlpoolFlightShare | undefined;
    if (params.has('fcam') || params.get('explore') === '1' || params.has('diff')) {
      const fraw = get('fcam');
      const fvals = fraw !== null ? fraw.split('~').map(number) : null;
      if (fvals && fvals.length === 5 && fvals.every(v => v !== undefined)) {
        const diff = bit('diff', false);
        const phase = numeric('ph', val => bounded(val, 0, 1));
        flight = {
          azimuth: azimuth(fvals[0]!),
          elevation: bounded(fvals[1]!, 0.05, Math.PI / 2 - 0.01),
          distance: bounded(fvals[2]!, 0.4, 48),
          target: [bounded(fvals[3]!, -10, 10), bounded(fvals[4]!, -10, 10)],
          ...(diff ? { differential: true, phase: phase ?? 0 } : {}),
        };
      } else if (fraw !== null) {
        repaired = true;
      }
    }
    return result({
      kind: scene, camera: { u: bounded(u, 0, 1), v: bounded(v, 0, 1), zoom: bounded(zoom, 1, WHIRLPOOL_MAX_ZOOM) },
      landmark: WHIRLPOOL_PINS.find(pin => pin === id),
      pins: bit('p', true), split: numeric('split', value => bounded(value, 0, 100)) ?? 50,
      ...(flight ? { flight } : {}),
    });
  }

  if (params.has('lab')) {
    const lab = token('lab', value => OBSERVATORY_LAB_IDS.some(id => id === value)) as LabShare['lab'] | undefined;
    if (!lab) return result(null, '观测链接中的实验室暂不可用，已打开太阳系总览。');
    const pos = numeric('pos', value => bounded(value, 0, 2000));
    const choice = numeric('ch', value => Math.trunc(bounded(value, 0, 9)));
    return result({
      kind: 'lab',
      lab,
      ...(pos !== undefined ? { position: pos / 1000 } : {}),
      ...(choice !== undefined ? { choice } : {}),
    });
  }

  if (params.get('station') === 'tiangong') {
    const shot = token('shot', value => TIANGONG_SHOTS.some(s => s === value)) as TiangongShare['shot'] | undefined;
    const offset = numeric('tt', value => bounded(value, 0, 10_000_000));
    const porthole = bit('port', false);
    return result({
      kind: 'tiangong',
      ...(shot ? { shot } : {}),
      ...(offset !== undefined ? { offset: Math.round(offset) } : {}),
      ...(porthole ? { porthole: true } : {}),
    });
  }

  if (!policy) return result(null, '暂时无法读取观测链接，已打开默认观测。');
  const date = numeric('t', value => Number.isSafeInteger(value) && Math.abs(value) < policy.dateLimit ? value : fail());
  if (date === undefined) return result(null, '观测链接的日期无效或缺失，已打开默认观测。');
  const clock = {
    date, playing: bit('p', true), speed: rate(policy.rates, policy.defaultRate),
    direction: (token('d', value => value === '-1' || value === '1') === '-1' ? -1 : 1) as 1 | -1,
    dynamics: bit('a', true),
  };
  if (params.has('site')) {
    const site = token('site', value => ID.test(value) && policy.validSite(value, date));
    if (!site) return result(null, '观测链接中的落点不可用，已打开太阳系总览。');
    return result({
      ...clock, kind: 'surface', site, heading: numeric('h', degree),
      pitch: numeric('u', value => bounded(value, -85, 89)),
      zoom: numeric('z', value => bounded(value, ...policy.zoomRange)) ?? 1,
    });
  }
  const body = token('body', value => ID.test(value) && policy.validBody(value));
  const landmark = token('landmark', value => Boolean(body && ID.test(value) && policy.validLandmark(body, value)));
  const raw = vector([3, 6]);
  let camera: OrbitShare['camera'];
  if (raw && (!params.has('body') || body)) {
    const distance = Math.hypot(...raw.slice(0, 3));
    if (distance < 0.00001) fail();
    else {
      const scale = bounded(distance, 0.00001, 1000) / distance;
      camera = {
        offset: raw.slice(0, 3).map(value => value * scale) as Triplet,
        target: raw.length === 3 ? [...ZERO] : raw.slice(3).map(value => bounded(value, -1200, 1200)) as Triplet,
      };
    }
  }
  const mode = token('m', value => Boolean(body && !landmark) && (value === 'close' || value === 'system')) as OrbitShare['mode'];
  return result({ ...clock, kind: 'orbit', body, landmark, mode,
    follow: bit('f', false), brief: bit('b', true), camera });
}

export async function copyObservationLink(link: string) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(link);
      return true;
    }
  } catch { /* Browser policy can deny asynchronous clipboard writes. */ }
  const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const field = document.createElement('textarea');
  field.value = link;
  field.readOnly = true;
  field.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;pointer-events:none';
  (previous?.closest('dialog[open]') ?? document.body).append(field);
  try {
    field.select();
    field.setSelectionRange(0, link.length);
    if (document.execCommand('copy')) return true;
  } catch { /* Some hosts disallow both Clipboard API and the legacy copy command. */ }
  finally { field.remove(); previous?.focus({ preventScroll: true }); }
  window.prompt('请手动复制观测链接', link);
  return false;
}
