import { WHIRLPOOL_MAX_ZOOM, type WhirlpoolShare } from '../../platform/share-state';

export type Camera = WhirlpoolShare['camera'];
export type Landmark = NonNullable<WhirlpoolShare['landmark']>;
export const OVERVIEW = { u: .5, v: .5, zoom: 1 };
export const ASPECT = 4000 / 2776;

// Image-plane positions on heic0506a, measured from its top-left edge.
// These are guides to regions, not individual identified objects or celestial coordinates.
export const LANDMARKS = {
  core: {
    x: .387125, y: .485411, name: '星系核', title: '涡状星系的中心',
    text: '明亮的核心泛着淡黄光。这里聚集了许多较老的恒星，与旋臂上年轻的蓝色星团形成对比。',
  },
  formation: {
    x: .197375, y: .229287, name: '恒星形成区', title: '旋臂上的粉色亮斑',
    text: '沿着旋臂看，粉色亮斑一簇簇分布。年轻的大质量恒星照亮了附近的氢气，让这些恒星形成区显现出来。',
  },
  dust: {
    x: .483375, y: .565022, name: '尘埃带', title: '尘埃对照',
    text: '暗色条带并非空隙，尘埃挡住了来自后方的部分星光。',
  },
  companion: {
    x: .836375, y: .334834, name: '伴星系', title: '伴星系 NGC 5195',
    text: '顺着长长的旋臂望去，末端附近的淡黄色亮团是另一个星系。影像中两者看似相接，并不代表它们在同一平面上。',
  },
} satisfies Record<Landmark, { x: number; y: number; name: string; title: string; text: string }>;

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

export function constrain(camera?: Camera): Camera {
  if (!camera || ![camera.u, camera.v, camera.zoom].every(Number.isFinite)) return { ...OVERVIEW };
  const zoom = clamp(camera.zoom, 1, WHIRLPOOL_MAX_ZOOM);
  const margin = .5 / zoom;
  return { u: clamp(camera.u, margin, 1 - margin), v: clamp(camera.v, margin, 1 - margin), zoom };
}

// Fit the whole photograph at 1×. Normalised centers survive screen rotation,
// and the identical transform maps the preview, full resolution image and pins.
export function frame(camera: Camera, width: number, height: number) {
  const w = Math.min(width, height * ASPECT) * camera.zoom;
  const h = w / ASPECT;
  return { x: width / 2 - camera.u * w, y: height / 2 - camera.v * h, w, h };
}

export function move(camera: Camera, width: number, height: number, dx: number, dy: number,
  scale = 1, anchorX = width / 2, anchorY = height / 2): Camera {
  const { w, h } = frame(camera, width, height);
  const zoom = clamp(camera.zoom * scale, 1, WHIRLPOOL_MAX_ZOOM);
  const ratio = camera.zoom / zoom;
  return constrain({
    zoom,
    u: camera.u + ((anchorX - width / 2) * (1 - ratio) - dx * ratio) / w,
    v: camera.v + ((anchorY - height / 2) * (1 - ratio) - dy * ratio) / h,
  });
}
