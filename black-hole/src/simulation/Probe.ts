import { MODEL } from './model';
import { circularEquatorial, clampSpin, kerrRadii } from './kerr';
import { probeRetardedLightDelayRs } from './light-echo';

export const PROBE_PRESETS = {
  radial: { label: '自由落下（零角动量）', radius: 6.8, radialVelocity: 0, angularMomentum: 0, angle: 1.79 },
  spiral: { label: '带着侧向速度出发', radius: 6.8, radialVelocity: -0.18, angularMomentum: 1.68, angle: 1.79 },
  isco: { label: '圆形轨道（ISCO）', radius: MODEL.diskInner, radialVelocity: 0, angularMomentum: Math.sqrt(3), angle: 1.79 },
} as const;

export type ProbePreset = keyof typeof PROBE_PRESETS;
export type ProbePhase = 'ready' | 'running' | 'paused' | 'arrived';
export type ProbeZone = 'outer' | 'isco' | 'photon' | 'freeze' | 'horizon' | 'circular';
export type ProbeClockMode = 'proper' | 'retarded';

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

// Ingoing equatorial Kerr, with BL r and regular (v, phi-tilde). The
// rationalized expression (P+r² dr/dτ)/Δ = B/(P-r² dr/dτ) cancels the
// horizon pole on the infalling branch. Internal r and proper time use M.
function kerrRate([r, velocity]: Orbit, e: number, l: number, a: number): Orbit {
  const delta = r * r - 2 * r + a * a;
  const p = e * (r * r + a * a) - a * l;
  const b = r * r + (l - a * e) ** 2;
  const radialPotential = p * p - delta * b;
  const acceleration = (4 * r * e * p - 2 * (r - 1) * b - 2 * r * delta - 4 * radialPotential / r) / (2 * r ** 4);
  const inward = b / (p - r * r * velocity);
  return [velocity, acceleration, (l - a * e + a * inward) / (r * r),
    (a * (l - a * e) + (r * r + a * a) * inward) / (r * r)];
}

function kerrStep(state: Orbit, h: number, e: number, l: number, a: number): Orbit {
  const shift = (k: Orbit, dt: number) => state.map((value, i) => value + dt * k[i]) as Orbit;
  const k1 = kerrRate(state, e, l, a);
  const k2 = kerrRate(shift(k1, h / 2), e, l, a);
  const k3 = kerrRate(shift(k2, h / 2), e, l, a);
  const k4 = kerrRate(shift(k3, h), e, l, a);
  return state.map((value, i) => value + h / 6 * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i])) as Orbit;
}

function kerrTransforms(r: number, a: number) {
  const root = Math.sqrt(1 - a * a);
  const past = Math.log(r - 1 - root), inner = Math.log(r - 1 + root);
  return { tortoise: r + ((1 + root) * past - (1 - root) * inner) / root,
    twist: a * (past - inner) / (2 * root) };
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
  readonly spin: number;
  readonly radii;

  constructor(readonly preset: ProbePreset, spin = 0) {
    const { radius, radialVelocity, angularMomentum, angle } = PROBE_PRESETS[preset];
    this.spin = clampSpin(spin);
    this.radii = kerrRadii(this.spin);
    if (this.spin > 0) {
      const r = 2 * (preset === 'isco' ? this.radii.isco : radius);
      const a = this.spin, delta = r * r - 2 * r + a * a;
      const circular = circularEquatorial(r, a);
      const l = preset === 'isco' ? circular.momentum : angularMomentum * 2;
      // Solve R(E,L,r) = r⁴ (dr/dτ)² for the positive-energy root.
      const rA = r * r + a * a;
      const qa = rA * rA - delta * a * a;
      const qb = a * l * (delta - rA);
      const qc = a * a * l * l - delta * (r * r + l * l) - r ** 4 * radialVelocity ** 2;
      this.energy = preset === 'isco' ? circular.energy : (-qb + Math.sqrt(qb * qb - qa * qc)) / qa;
      this.angularMomentum = l / 2;
      const { tortoise, twist } = kerrTransforms(r, a);
      this.orbit = [r, radialVelocity, angle + twist, tortoise];
      return;
    }
    this.angularMomentum = angularMomentum;
    this.energy = Math.sqrt(radialVelocity ** 2 + (1 - 1 / radius) * (1 + (angularMomentum / radius) ** 2));
    this.orbit = [radius, radialVelocity, angle, tortoiseRadius(radius)];
  }

  private get horizon() { return this.spin === 0 ? MODEL.horizon : this.radii.horizon * 2; }
  get arrived() { return this.orbit[0] === this.horizon; }

  clone(): TimelikeGeodesic {
    const copy = new TimelikeGeodesic(this.preset, this.spin);
    copy.orbit = [...this.orbit] as Orbit;
    copy.tau = this.tau;
    return copy;
  }

  advance(delta: number) {
    if (!(delta > 0) || !Number.isFinite(delta)) return;
    const step = (h: number) => this.spin === 0 ? rk4(this.orbit, h, this.energy, this.angularMomentum) :
      kerrStep(this.orbit, h * 2, this.energy, this.angularMomentum * 2, this.spin);
    while (delta > 1e-13 && !this.arrived) {
      const h = Math.min(STEP, delta);
      const next = step(h);
      if (next[0] <= this.horizon) {
        // Locate the finite proper-time crossing without evaluating singular t or g there.
        let low = 0;
        let high = h;
        for (let i = 0; i < 32; i++) {
          const mid = (low + high) / 2;
          if (step(mid)[0] > this.horizon) low = mid;
          else high = mid;
        }
        this.orbit = step(high);
        this.orbit[0] = this.horizon;
        this.tau += high;
        return;
      }
      this.orbit = next;
      this.tau += h;
      delta -= h;
    }
  }

  read(): ProbeReading {
    if (this.spin > 0) return this.readKerr();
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

  private readKerr(): ProbeReading {
    const [rM, velocity, phi, v] = this.orbit;
    const r = Math.max(rM, this.horizon + 2e-7), a = this.spin;
    const l = this.angularMomentum * 2, delta = r * r - 2 * r + a * a;
    const p = this.energy * (r * r + a * a) - a * l;
    const { tortoise, twist } = kerrTransforms(r, a);
    const dilation = (a * (l - a * this.energy) + (r * r + a * a) * p / delta) / (r * r);
    // Outward equatorial Lz=0 photon, normalized to unit energy at infinity.
    const kRadial = Math.sqrt((r * r + a * a) ** 2 - delta * a * a) / (r * r);
    const redshift = dilation - kRadial * r * r / delta * velocity;
    const radius = rM / 2;
    const zone = this.preset === 'isco' ? 'circular' : this.arrived ? 'horizon' :
      radius < this.radii.horizon + .075 ? 'freeze' : radius < this.radii.prograde ? 'photon' :
        radius < this.radii.isco ? 'isco' : 'outer';
    // Radial stretching eigenvalue in the equatorial comoving principal frame.
    const tide = (1 + 1.5 * ((l - a * this.energy) / r) ** 2) / radius ** 3;
    return { tau: this.tau, time: Math.max(0, (v - tortoise) / 2), radius, radialVelocity: velocity,
      angle: phi - twist, dilation, redshift, brightness: redshift ** -4, tide, zone };
  }
}

export class ProbeFlight {
  enabled = false;
  phase: ProbePhase = 'ready';
  private orbit = new TimelikeGeodesic('radial');
  private reading = this.orbit.read();
  private trail: ProbeReading[] = [this.reading];
  private lastSample = 0;
  private _clockMode: ProbeClockMode = 'proper';
  private _observerTime = 0;
  private initialDelay = probeRetardedLightDelayRs(this.reading.radius, this.orbit.spin, 26);
  private retardedVel = this.reading.radialVelocity / Math.max(1, this.reading.redshift);
  private freezeBase?: { reading: ProbeReading; observerTime: number };
  fade = 1;

  get preset() { return this.orbit.preset; }
  get current() { return this.reading; }
  get samples(): readonly ProbeReading[] { return this.trail; }
  get spin() { return this.orbit.spin; }
  get radii() { return this.orbit.radii; }
  get energy() { return this.orbit.energy; }
  get angularMomentum() { return this.orbit.angularMomentum; }
  get clockMode(): ProbeClockMode { return this._clockMode; }
  get observerTime() { return this._observerTime; }
  get apparentRadialVelocity() {
    return this._clockMode === 'retarded' ? this.retardedVel : this.reading.radialVelocity;
  }

  private arrivalElapsed(reading: ProbeReading) {
    const delay = probeRetardedLightDelayRs(reading.radius, this.spin, 26);
    if (!Number.isFinite(delay)) return Infinity;
    return Math.max(0, reading.time + delay - this.initialDelay);
  }

  setClockMode(mode: ProbeClockMode) {
    if (this._clockMode === mode) return;
    this._clockMode = mode;
    this.freezeBase = undefined;
    if (mode === 'retarded') {
      if (this.orbit.arrived) {
        // Distant observer still sees the infaller asymptotically frozen just outside r_+.
        const fresh = new TimelikeGeodesic(this.preset, this.spin);
        const samples: ProbeReading[] = [fresh.read()];
        let lastTau = 0;
        const stopRadius = fresh.radii.horizon + 0.04;
        for (let i = 0; i < 6000 && !fresh.arrived; i++) {
          const cur = fresh.read();
          if (cur.radius <= stopRadius) break;
          const step = Math.min(0.08, Math.max(0.0005, (cur.radius - fresh.radii.horizon) * 0.25));
          fresh.advance(step);
          const next = fresh.read();
          if (next.tau - lastTau >= 0.11) {
            samples.push(next);
            if (samples.length > 360) samples.shift();
            lastTau = next.tau;
          }
        }
        this.orbit = fresh;
        this.reading = fresh.read();
        this.trail = samples;
        this.lastSample = lastTau;
        this.phase = 'paused';
        this.fade = 1;
      }
      this._observerTime = this.arrivalElapsed(this.reading);
      if (!Number.isFinite(this._observerTime)) this._observerTime = 0;
      this.retardedVel = this.reading.radialVelocity / Math.max(1, this.reading.redshift);
      if (this.preset !== 'isco' && this.reading.radius - this.radii.horizon < 0.08) {
        this.reading = { ...this.reading, zone: 'freeze' };
      }
    } else {
      this.reading = this.orbit.read();
      this.lastSample = this.reading.tau;
      this.retardedVel = this.reading.radialVelocity / Math.max(1, this.reading.redshift);
    }
  }

  reset(preset = this.preset, spin = this.spin) {
    this.orbit = new TimelikeGeodesic(preset, spin);
    this.reading = this.orbit.read();
    this.trail = [this.reading];
    this.lastSample = 0;
    this._observerTime = 0;
    this.initialDelay = probeRetardedLightDelayRs(this.reading.radius, this.orbit.spin, 26);
    this.retardedVel = this.reading.radialVelocity / Math.max(1, this.reading.redshift);
    this.freezeBase = undefined;
    this.phase = 'ready';
    this.fade = 1;
  }

  toggle() {
    if (this.phase === 'arrived') this.reset();
    this.phase = this.phase === 'running' ? 'paused' : 'running';
  }

  private tickRetarded(simulationDelta: number) {
    this._observerTime += simulationDelta * 4.5;
    const horizon = this.radii.horizon;
    const targetT = this._observerTime;

    if (!this.freezeBase) {
      const floorDelta = 2e-5;
      for (let iter = 0; iter < 500; iter++) {
        const cur = this.orbit.read();
        const curT = this.orbit.arrived ? Infinity : this.arrivalElapsed(cur);
        if (curT >= targetT) break;
        const gap = cur.radius - horizon;
        if (gap <= floorDelta) {
          this.freezeBase = { reading: cur, observerTime: Number.isFinite(curT) ? curT : targetT };
          break;
        }
        const dtau = Math.min(0.18, Math.max(1e-5, gap * 0.22));
        const nextOrbit = this.orbit.clone();
        nextOrbit.advance(dtau);
        const nextReading = nextOrbit.read();
        const nextT = nextOrbit.arrived ? Infinity : this.arrivalElapsed(nextReading);
        if (nextT >= targetT && nextReading.radius > horizon + 1e-6) {
          let lo = 0;
          let hi = dtau;
          for (let b = 0; b < 24; b++) {
            const mid = 0.5 * (lo + hi);
            const probeMid = this.orbit.clone();
            probeMid.advance(mid);
            const rMid = probeMid.read();
            const tMid = probeMid.arrived ? Infinity : this.arrivalElapsed(rMid);
            if (tMid < targetT) lo = mid;
            else hi = mid;
          }
          this.orbit.advance(0.5 * (lo + hi));
          break;
        }
        if (nextOrbit.arrived || nextReading.radius <= horizon + floorDelta) {
          if (nextReading.radius > horizon + 1e-6 && Number.isFinite(nextT) && nextT < targetT) {
            this.orbit = nextOrbit;
            this.freezeBase = { reading: nextReading, observerTime: nextT };
          } else {
            this.freezeBase = { reading: cur, observerTime: Number.isFinite(curT) ? curT : targetT };
          }
          break;
        }
        this.orbit = nextOrbit;
        if (nextReading.tau - this.lastSample >= 0.11) {
          this.trail.push(nextReading);
          if (this.trail.length > 360) this.trail.shift();
          this.lastSample = nextReading.tau;
        }
      }
    }

    if (this.freezeBase) {
      const a = this.spin;
      const decayTau = (2 * horizon) / Math.sqrt(Math.max(1e-6, 1 - a * a));
      const dt = Math.max(0, targetT - this.freezeBase.observerTime);
      const factor = Math.exp(-dt / decayTau);
      const gap = Math.max(1e-15, (this.freezeBase.reading.radius - horizon) * factor);
      const appRedshift = Math.min(1e15, this.freezeBase.reading.redshift / Math.max(factor, 1e-15));
      const appDilation = Math.min(1e15, this.freezeBase.reading.dilation / Math.max(factor, 1e-15));
      this.reading = {
        ...this.freezeBase.reading,
        time: this.freezeBase.reading.time + 0.5 * dt,
        radius: horizon + gap,
        dilation: appDilation,
        redshift: appRedshift,
        brightness: appRedshift ** -4,
        zone: 'freeze',
      };
      this.retardedVel = -gap / decayTau;
    } else {
      const raw = this.orbit.read();
      const frozen = this.preset !== 'isco' && raw.radius - horizon < 0.08;
      this.reading = frozen ? { ...raw, zone: 'freeze' } : raw;
      this.retardedVel = raw.radialVelocity / Math.max(1, raw.redshift);
      if (this.reading.tau - this.lastSample >= 0.11) {
        this.trail.push(this.reading);
        if (this.trail.length > 360) this.trail.shift();
        this.lastSample = this.reading.tau;
      }
    }
  }

  tick(simulationDelta: number) {
    if (!this.enabled || simulationDelta <= 0) return;
    if (this._clockMode === 'retarded') {
      if (this.phase !== 'running') return;
      this.tickRetarded(simulationDelta);
      return;
    }
    if (this.phase === 'arrived') this.fade = Math.max(0, this.fade - simulationDelta * 0.45);
    if (this.phase !== 'running') return;
    // Demonstration pacing stretches the final exterior segment long enough to read.
    // Integrator τ and t retain their physical meaning throughout.
    while (simulationDelta > 1e-12 && !this.orbit.arrived) {
      const dt = Math.min(simulationDelta, 0.0125);
      const pace = Math.min(1, Math.max(0.004, (this.current.radius - this.radii.horizon) * 0.65));
      this.orbit.advance(dt * 4 * pace);
      this.reading = this.orbit.read();
      if (this.reading.tau - this.lastSample >= 0.11 || this.orbit.arrived) {
        this.trail.push(this.reading);
        if (this.trail.length > 360) this.trail.shift();
        this.lastSample = this.reading.tau;
      }
      simulationDelta -= dt;
    }
    this._observerTime = this.orbit.arrived ? Infinity : this.arrivalElapsed(this.reading);
    this.retardedVel = this.reading.radialVelocity / Math.max(1, this.reading.redshift);
    if (this.orbit.arrived) this.phase = 'arrived';
  }
}
