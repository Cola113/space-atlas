// Display units only. XZ is the disk, +Y is up; angles describe a camera,
// not the measured inclination or position angle of M51.
export type Pose = { azimuth: number; elevation: number; distance: number };
export type Vec = [number, number, number];
export const FLIGHT_SECONDS = 14;
const smooth = (x: number) => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);
export const clamp = (x: number, low: number, high: number) => Math.max(low, Math.min(high, x));

export function flightPose(progress: number): Pose {
  const seconds = progress * FLIGHT_SECONDS;
  const cross = smooth((seconds + 2) / 7);
  const lift = smooth((seconds - 2) / 12);
  return {
    azimuth: -.71 + 1.03 * cross + .6 * lift,
    elevation: .12 + .125 * smooth(Math.abs(seconds - 1.5) / 2) + .79 * lift,
    distance: 5.25 - .7 * cross + 3.85 * lift,
  };
}

export const differentialPose: Pose = { azimuth: -.16, elevation: 1.27, distance: 6.4 };

export function basis(pose: Pose, aspect: number, differential: boolean, height = Infinity) {
  const { azimuth: a, elevation: b, distance } = pose;
  const sa = Math.sin(a), ca = Math.cos(a), sb = Math.sin(b), cb = Math.cos(b);
  const right: Vec = [ca, 0, -sa];
  const up: Vec = [-sb * sa, cb, -sb * ca];
  const forward: Vec = [-cb * sa, -sb, -cb * ca];
  // In very short landscapes frame the model slightly higher, so the
  // outer tracer clears the transport controls even at the start of its arc.
  const shift = aspect > 1 ? .64 * clamp((505 - height) / 160, 0, 1) : 0;
  const target: Vec = differential ? [.35, 0, 1.05 + shift] : [0, -.08, .78];
  const eye = target.map((value, i) => value - distance * forward[i]) as Vec;
  const fov = .378 * Math.max(1, Math.min(1.58, .84 / aspect));
  return { eye, right, up, forward, fov, aspect };
}

export function project(camera: ReturnType<typeof basis>, point: Vec) {
  const dot = (axis: Vec) => axis.reduce((value, v, i) => value + v * (point[i] - camera.eye[i]), 0);
  const d = dot(camera.forward) * camera.fov;
  return { x: .5 + .5 * dot(camera.right) / (d * camera.aspect), y: .5 - .5 * dot(camera.up) / d };
}
