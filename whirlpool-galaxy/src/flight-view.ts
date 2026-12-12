// Display units only: XZ is the reconstruction plane. These are camera
// angles and distances, not measured positions or inclinations of M51.
export type Vec = [number, number, number];
export type Pose = { azimuth: number; elevation: number; distance: number; target: Vec };
export type ScreenPoint = { x: number; y: number };
export type Focus = 'overview' | 'dust' | 'cluster';
export const clamp = (x: number, low: number, high: number) => Math.max(low, Math.min(high, x));
export const NEAR = 1.05;
export const FAR = 26;
const lens = (aspect: number) => .4 * clamp(.8 / aspect, 1, 1.65);

// Tilt the pair along the long side of a phone. The observer picks a new
// pose only on entry or an explicit preset, never on an ordinary drag.
export function focusPose(focus: Focus, aspect: number): Pose {
  if (focus === 'dust') return { target: [1.232, 0, .7072], azimuth: .35, elevation: .36, distance: 2.65 };
  if (focus === 'cluster') return { target: [-2.4288, 0, -2.2752], azimuth: -.4, elevation: .68, distance: 2.2 };
  const portrait = aspect < .88;
  const extent = portrait ? 4.42 : 5.83;
  return {
    target: portrait ? [.65, 0, -.38] : [1.06, 0, .05],
    azimuth: portrait ? -1.25 : .13, elevation: 1.04,
    distance: clamp(1.15 + extent / (lens(aspect) * aspect), 11.4, FAR),
  };
}

export const differentialPose: Pose = { azimuth: -.16, elevation: 1.27, distance: 6.4, target: [.35, 0, 1.05] };

export function basis(pose: Pose, aspect: number, differential = false, height = Infinity) {
  const { azimuth: a, elevation: b, distance } = pose;
  const sa = Math.sin(a), ca = Math.cos(a), sb = Math.sin(b), cb = Math.cos(b);
  const right: Vec = [ca, 0, -sa];
  const up: Vec = [-sb * sa, cb, -sb * ca];
  const forward: Vec = [-cb * sa, -sb, -cb * ca];
  const eye = pose.target.map((v, i) => v - distance * forward[i]) as Vec;
  // Leave room below both tracers for the controls on very short screens.
  if (differential && aspect > 1) eye[2] += .64 * clamp((505 - height) / 160, 0, 1);
  const fov = differential ? .378 * clamp(.84 / aspect, 1, 1.58) : lens(aspect);
  return { eye, right, up, forward, fov, aspect };
}

export function project(camera: ReturnType<typeof basis>, point: Vec) {
  const dot = (axis: Vec) => axis.reduce((value, v, i) => value + v * (point[i] - camera.eye[i]), 0);
  const d = dot(camera.forward) * camera.fov;
  return { x: .5 + .5 * dot(camera.right) / (d * camera.aspect), y: .5 - .5 * dot(camera.up) / d };
}

export function orbit(pose: Pose, dx: number, dy: number, height: number): Pose {
  const speed = Math.PI / clamp(height, 460, 960);
  return {
    ...pose, azimuth: pose.azimuth - dx * speed,
    elevation: clamp(pose.elevation + dy * speed * .8, .07, 1.56),
  };
}

// Invert the perspective ray at y=0. Near the horizon a ray can miss the
// disk or hit it arbitrarily far away. Ease into a bounded navigation plane
// there instead of letting a one-pixel drag fling the galaxy off the screen.
function offset(pose: Pose, width: number, height: number, at: ScreenPoint) {
  const f = lens(width / height) / height;
  const u = (2 * at.x - width) * f, v = (2 * at.y - height) * f;
  const { azimuth: a, elevation } = pose;
  const b = Math.max(.35, elevation), s = Math.sin(b);
  const divisor = Math.max(.33, s + v * Math.cos(b));
  const right = s * u / divisor, radial = v / divisor;
  return { x: right * Math.cos(a) + radial * Math.sin(a), z: radial * Math.cos(a) - right * Math.sin(a) };
}

// Pan and pinch share one transform. The point under the old centroid lands
// under the new one, using the actual (possibly clamped) camera distance.
export function navigate(pose: Pose, width: number, height: number, from: ScreenPoint, to: ScreenPoint, scale = 1): Pose {
  if (width <= 0 || height <= 0 || scale <= 0 || ![width, height, from.x, from.y, to.x, to.y, scale].every(Number.isFinite)) return pose;
  const distance = clamp(pose.distance * scale, NEAR, FAR);
  if (distance === pose.distance && from.x === to.x && from.y === to.y) return pose;
  const before = offset(pose, width, height, from), after = offset(pose, width, height, to);
  const x = pose.target[0] + before.x * pose.distance - after.x * distance;
  const z = pose.target[2] + before.z * pose.distance - after.z * distance;
  // Keep the pivot within the reconstructed region, including NGC 5195.
  const edge = Math.max(1, Math.hypot((x - .85) / 5.72, z / 4.08));
  return { ...pose, distance, target: [.85 + (x - .85) / edge, 0, z / edge] };
}
