import { MODEL } from './model';

export const PROBE_PRESETS = {
  radial: { label: '径向自由落体', radius: 6.8, radialVelocity: 0, angularMomentum: 0, angle: 0.48 },
  spiral: { label: '亚临界螺旋坠落', radius: 6.8, radialVelocity: -0.18, angularMomentum: 1.68, angle: 0.48 },
  isco: { label: 'ISCO 边缘稳定圆轨', radius: MODEL.diskInner, radialVelocity: 0, angularMomentum: Math.sqrt(3), angle: 0.48 },
} as const;

export type ProbePreset = keyof typeof PROBE_PRESETS;
export type ProbePhase = 'ready' | 'running' | 'paused' | 'arrived';
export type ProbeZone = 'outer' | 'isco' | 'photon' | 'freeze' | 'horizon' | 'circular';

const EXTERIOR_LIMIT = MODEL.horizon + 1e-7;
const STEP = 0.006;
const tortoiseRadius = (r: number) => r + Math.log(r - MODEL.horizon);

// Coordinates are in Rₛ and times in Rₛ/c. Integrate ingoing Eddington–Finkelstein
// v = t + r* internally, so the RK4 derivative stays regular through r = 1.
type Orbit = [radius: number, radialVelocity: number, angle: number, advancedTime: number];

function rk4(state: Orbit, h: number, energy: number, angularMomentum: number): Orbit {
  const l2 = angularMomentum ** 2;
  const rate = ([r, velocity]: Orbit): Orbit => [
    velocity,
    (l2 * (2 * r - 3) - r * r) / (2 * r ** 4),
    angularMomentum / (r * r),
    (1 + l2 / (r * r)) / (energy - velocity),
  ];
  const shift = (k: Orbit, dt: number) => state.map((value, i) => value + dt * k[i]) as Orbit;
  const a = rate(state);
  const b = rate(shift(a, h / 2));
  const c = rate(shift(b, h / 2));
  const d = rate(shift(c, h));
  return state.map((value, i) => value + h / 6 * (a[i] + 2 * b[i] + 2 * c[i] + d[i])) as Orbit;
}

export interface ProbeReading {
  tau: number;
  time: number;
  dilation: number;
  radius: number;
  radialVelocity: number;
  angle: number;
  redshift: number;
  brightness: number;
  tide: number;
  zone: ProbeZone;
}

export class TimelikeGeodesic {
  readonly energy: number;
  readonly angularMomentum: number;
  private orbit: Orbit;
  private tau = 0;

  constructor(readonly preset: ProbePreset) {
    const { radius, radialVelocity, angularMomentum, angle } = PROBE_PRESETS[preset];
    this.angularMomentum = angularMomentum;
    this.energy = Math.sqrt(radialVelocity ** 2 + (1 - 1 / radius) * (1 + (angularMomentum / radius) ** 2));
    this.orbit = [radius, radialVelocity, angle, tortoiseRadius(radius)];
  }

  get arrived() { return this.orbit[0] === MODEL.horizon; }

  advance(delta: number) {
    if (!(delta > 0) || !Number.isFinite(delta)) return;
    const step = (h: number) => rk4(this.orbit, h, this.energy, this.angularMomentum);
    while (delta > 1e-13 && !this.arrived) {
      const h = Math.min(STEP, delta);
      const next = step(h);
      if (next[0] <= MODEL.horizon) {
        // Locate the finite proper-time crossing without evaluating singular t or g there.
        let low = 0;
        let high = h;
        for (let i = 0; i < 32; i++) {
          const mid = (low + high) / 2;
          if (step(mid)[0] > MODEL.horizon) low = mid;
          else high = mid;
        }
        this.orbit = step(high);
        this.orbit[0] = MODEL.horizon;
        this.tau += high;
        return;
      }
      this.orbit = next;
      this.tau += h;
      delta -= h;
    }
  }

  read(): ProbeReading {
    const [radius, radialVelocity, angle, v] = this.orbit;
    const r = Math.max(radius, EXTERIOR_LIMIT);
    const f = (r - MODEL.horizon) / r;
    // k·u for an outward radial ray with unit frequency at infinity.
    // Transverse Doppler shift is already included in the conserved energy.
    const redshift = (this.energy - radialVelocity) / f;
    let zone: ProbeZone = 'outer';
    if (this.preset === 'isco') zone = 'circular';
    else if (this.arrived) zone = 'horizon';
    else if (radius <= 1.075) zone = 'freeze';
    else if (radius <= MODEL.photonSphere) zone = 'photon';
    else if (radius <= MODEL.diskInner) zone = 'isco';
    return {
      tau: this.tau, time: Math.max(0, v - tortoiseRadius(r)),
      dilation: this.energy / f, radius, angle, radialVelocity,
      redshift, brightness: redshift ** -4, tide: radius ** -3, zone,
    };
  }
}

export class ProbeFlight {
  enabled = false;
  phase: ProbePhase = 'ready';
  private orbit = new TimelikeGeodesic('radial');
  private reading = this.orbit.read();
  private trail: ProbeReading[] = [this.reading];
  private lastSample = 0;
  fade = 1;

  get preset() { return this.orbit.preset; }
  get current() { return this.reading; }
  get samples(): readonly ProbeReading[] { return this.trail; }

  reset(preset = this.preset) {
    this.orbit = new TimelikeGeodesic(preset);
    this.reading = this.orbit.read();
    this.trail = [this.reading];
    this.lastSample = 0;
    this.phase = 'ready';
    this.fade = 1;
  }

  toggle() {
    if (this.phase === 'arrived') this.reset();
    this.phase = this.phase === 'running' ? 'paused' : 'running';
  }

  tick(simulationDelta: number) {
    if (!this.enabled || simulationDelta <= 0) return;
    if (this.phase === 'arrived') this.fade = Math.max(0, this.fade - simulationDelta * 0.45);
    if (this.phase !== 'running') return;
    // Demonstration pacing stretches the final exterior segment long enough to read.
    // Integrator τ and t retain their physical meaning throughout.
    while (simulationDelta > 1e-12 && !this.orbit.arrived) {
      const dt = Math.min(simulationDelta, 0.0125);
      const pace = Math.min(1, Math.max(0.004, (this.current.radius - MODEL.horizon) * 0.65));
      this.orbit.advance(dt * 4 * pace);
      this.reading = this.orbit.read();
      if (this.reading.tau - this.lastSample >= 0.11 || this.orbit.arrived) {
        this.trail.push(this.reading);
        if (this.trail.length > 360) this.trail.shift();
        this.lastSample = this.reading.tau;
      }
      simulationDelta -= dt;
    }
    if (this.orbit.arrived) this.phase = 'arrived';
  }
}
