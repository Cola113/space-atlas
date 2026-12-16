import { clampSpin, kerrRadii } from './kerr';
import { probeRetardedLightDelayRs } from './light-echo';
import { MODEL } from './model';
import { PROBE_PRESETS, TimelikeGeodesic, type ProbeClockMode, type ProbePreset, type ProbeReading } from './Probe';

export type ObservationMode = 'optical' | 'eht230';
export type DiskStructure = 'thin' | 'thick';
export type ProbeViewMode = 'distant' | 'first-person';
export type { ProbeClockMode };

export interface AdvancedViewState {
  observationMode: ObservationMode;
  ehtPsf: boolean;
  ehtPolarization: boolean;
  diskStructure: DiskStructure;
  probeView: ProbeViewMode;
  probeClock: ProbeClockMode;
}

export const DEFAULT_ADVANCED_VIEWS: Readonly<AdvancedViewState> = Object.freeze({
  observationMode: 'optical',
  ehtPsf: false,
  ehtPolarization: false,
  diskStructure: 'thin',
  probeView: 'distant',
  probeClock: 'proper',
});

export const EHT_REFERENCES = Object.freeze({
  m87: {
    name: 'M87*',
    frequencyGHz: 230,
    ringDiameterUas: 42,
    beamFwhmUas: 20,
    publication: 'EHT 2019 / 2021',
  },
  sgr: {
    name: '人马座 A*',
    frequencyGHz: 230,
    ringDiameterUas: 51.8,
    beamFwhmUas: 20,
    publication: 'EHT 2022 / 2024',
  },
});

/**
 * Power-law synchrotron brightness temperature compression (230 GHz / 1.3 mm).
 * Matches the GLSL curve in `eht.frag.glsl` so normalized T_b stays in [0, 1].
 */
export function ehtBrightnessTemperatureNorm(intensity: number, gamma = 0.65): number {
  if (!(intensity > 0) || !Number.isFinite(intensity)) return 0;
  const compressed = intensity / (1 + 0.32 * intensity);
  return Math.min(1, Math.pow(compressed * 0.85, gamma));
}

const EHT_STOPS: readonly [number, [number, number, number]][] = [
  [0.00, [0.000, 0.000, 0.000]],
  [0.18, [0.240, 0.025, 0.004]],
  [0.42, [0.660, 0.175, 0.012]],
  [0.68, [0.955, 0.505, 0.065]],
  [0.88, [1.000, 0.820, 0.360]],
  [1.00, [1.000, 0.975, 0.890]],
];

/**
 * Perceptually ordered EHT amber-gold-orange false-color scale (sRGB [0, 1]).
 * Represents 230 GHz radio brightness temperature T_b, NOT human-eye optical color.
 */
export function ehtAmberColormap(t: number): [number, number, number] {
  const x = Math.min(1, Math.max(0, Number.isFinite(t) ? t : 0));
  for (let i = 0; i < EHT_STOPS.length - 1; i++) {
    const [t0, c0] = EHT_STOPS[i];
    const [t1, c1] = EHT_STOPS[i + 1];
    if (x <= t1) {
      const f = (x - t0) / (t1 - t0);
      return [
        c0[0] + (c1[0] - c0[0]) * f,
        c0[1] + (c1[1] - c0[1]) * f,
        c0[2] + (c1[2] - c0[2]) * f,
      ];
    }
  }
  return [...EHT_STOPS[EHT_STOPS.length - 1][1]];
}

/**
 * Vertical UV Gaussian sigma approximating a ~20 uas EHT Earth-baseline restoring beam
 * relative to the black hole photon ring angular scale (~5.2 R_s diameter -> 42-51.8 uas).
 */
export function ehtPsfSigmaUv(cameraRadiusRs: number, fovDeg: number, beamSigmaRs = 0.92): number {
  const r = Math.max(1.5, Number.isFinite(cameraRadiusRs) ? cameraRadiusRs : 27);
  const tanHalf = Math.tan((Math.max(10, Math.min(120, fovDeg)) * Math.PI) / 360);
  const raw = beamSigmaRs / (r * 2 * tanHalf);
  return Math.min(0.065, Math.max(0.0035, raw));
}

export interface LocalFrameVelocity {
  betaRadial: number;
  betaAzimuthal: number;
  beta: number;
  gamma: number;
}

/**
 * Exact physical 3-velocity of an equatorial timelike probe measured by the local
 * static observer (Schwarzschild, a* = 0) or local ZAMO (Kerr, a* > 0).
 */
export function probeLocalVelocity(
  reading: Pick<ProbeReading, 'radius' | 'radialVelocity'>,
  energy: number,
  angularMomentum: number,
  spin: number,
): LocalFrameVelocity {
  const a = clampSpin(spin);
  const { horizon } = kerrRadii(a);
  let betaRadial: number;
  let betaAzimuthal: number;

  if (a === 0) {
    const r = Math.max(reading.radius, MODEL.horizon + 1e-6);
    const f = (r - MODEL.horizon) / r;
    const safeE = Math.max(1e-6, energy);
    betaRadial = reading.radialVelocity / safeE;
    betaAzimuthal = (angularMomentum * Math.sqrt(f)) / (r * safeE);
  } else {
    const rM = Math.max(reading.radius * 2, horizon * 2 + 2e-6);
    const r2 = rM * rM;
    const a2 = a * a;
    const delta = Math.max(1e-8, r2 - 2 * rM + a2);
    const area = (r2 + a2) ** 2 - a2 * delta;
    const alpha = Math.sqrt((r2 * delta) / area);
    const omega = (2 * a * rM) / area;
    const lM = angularMomentum * 2;
    const gammaRaw = Math.max(1, (energy - omega * lM) / alpha);
    betaRadial = (rM * reading.radialVelocity) / (Math.sqrt(delta) * gammaRaw);
    betaAzimuthal = (rM * lM) / (Math.sqrt(area) * gammaRaw);
  }

  const rawBeta = Math.hypot(betaRadial, betaAzimuthal);
  const maxBeta = 0.9985;
  if (rawBeta > maxBeta) {
    const scale = maxBeta / rawBeta;
    betaRadial *= scale;
    betaAzimuthal *= scale;
  }
  const beta = Math.min(maxBeta, rawBeta);
  const gamma = 1 / Math.sqrt(Math.max(1e-6, 1 - beta * beta));
  return { betaRadial, betaAzimuthal, beta, gamma };
}

/**
 * Special-relativistic light aberration for source direction cosines relative to velocity vector:
 * cos(theta') = (cos(theta) + beta) / (1 + beta * cos(theta))
 */
export function aberrationCosTheta(cosThetaStatic: number, beta: number): number {
  const b = Math.min(0.999999, Math.max(-0.999999, beta));
  const c = Math.min(1, Math.max(-1, cosThetaStatic));
  return (c + b) / (1 + b * c);
}

/**
 * Inverse aberration: maps cockpit viewing ray cosine cos(theta') back into the local
 * static/ZAMO frame ray cosine cos(theta) = (cos(theta') - beta) / (1 - beta * cos(theta')).
 */
export function inverseAberrationCosTheta(cosThetaPrime: number, beta: number): number {
  const b = Math.min(0.999999, Math.max(-0.999999, beta));
  const c = Math.min(1, Math.max(-1, cosThetaPrime));
  return (c - b) / (1 - b * c);
}

/**
 * Relativistic Doppler frequency factor nu'_probe / nu_local = 1 / (gamma * (1 - beta * cos(theta'))).
 */
export function dopplerBoostFactor(cosThetaPrime: number, beta: number): number {
  const b = Math.min(0.999999, Math.max(-0.999999, beta));
  const c = Math.min(1, Math.max(-1, cosThetaPrime));
  const gamma = 1 / Math.sqrt(Math.max(1e-12, 1 - b * b));
  return 1 / (gamma * Math.max(1e-9, 1 - b * c));
}

/**
 * Exact local static observer black hole shadow half-angle (radians) in Schwarzschild spacetime.
 * Equals pi/2 (90 deg, half the celestial sphere) at the photon sphere r = 1.5 R_s and approaches pi as r -> 1+.
 */
export function schwarzschildStaticShadowHalfAngle(radiusRs: number): number {
  if (!Number.isFinite(radiusRs) || radiusRs <= MODEL.horizon) return Math.PI;
  const sinAlpha = Math.min(1, (MODEL.criticalImpact * Math.sqrt(1 - MODEL.horizon / radiusRs)) / radiusRs);
  const acute = Math.asin(sinAlpha);
  return radiusRs >= MODEL.photonSphere ? acute : Math.PI - acute;
}

/**
 * Apparent black hole shadow half-angle (radians) after applying local radial aberration
 * for an observer moving radially inward at speed betaInward in [0, 1).
 */
export function freefallAberratedShadowHalfAngle(radiusRs: number, betaInward: number): number {
  const thetaStatic = schwarzschildStaticShadowHalfAngle(radiusRs);
  const cosPrime = aberrationCosTheta(Math.cos(thetaStatic), Math.max(0, Math.min(0.999999, betaInward)));
  return Math.acos(Math.min(1, Math.max(-1, cosPrime)));
}

/**
 * Analytical flared thick-disk scale height H(r) in R_s units (matching `disk.glsl`).
 */
export function thickDiskHalfHeightRs(radiusRs: number, iscoRs: number): number {
  if (!Number.isFinite(radiusRs) || radiusRs <= iscoRs || radiusRs >= MODEL.diskOuter) return 0;
  const smoothstep = (e0: number, e1: number, x: number) => {
    const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
  };
  const inner = smoothstep(iscoRs, iscoRs + 1.35, radiusRs);
  const outer = 1 - smoothstep(13.8, MODEL.diskOuter, radiusRs);
  const aspect = 0.14 + (0.28 - 0.14) * smoothstep(iscoRs, 14, radiusRs);
  return radiusRs * aspect * (0.35 + 0.65 * inner) * (0.25 + 0.75 * outer);
}

/**
 * Two-component vertical density profile (dense Gaussian core + tenuous flared corona).
 */
export function thickDiskVerticalDensity(zRs: number, halfHeightRs: number) {
  if (!(halfHeightRs > 0)) return { core: 0, corona: 0, total: 0 };
  const uCore = zRs / halfHeightRs;
  const uCorona = zRs / (1.85 * halfHeightRs);
  const core = Math.exp(-0.5 * uCore * uCore);
  const corona = 0.22 * Math.exp(-0.5 * uCorona * uCorona);
  return { core, corona, total: core + corona };
}

/**
 * Distant observer reception time elapsed since the launch signal arrived (in R_s / c):
 * T_obs(tau) = t_em(tau) + Delta_t_light(r(tau), a*, r_obs) - Delta_t_light(r_0, a*, r_obs).
 */
export function retardedArrivalElapsedRs(
  reading: Pick<ProbeReading, 'time' | 'radius'>,
  spin: number,
  initialRadiusRs: number,
  observerRadiusRs = 26,
): number {
  const initialDelay = probeRetardedLightDelayRs(initialRadiusRs, spin, observerRadiusRs);
  const currentDelay = probeRetardedLightDelayRs(reading.radius, spin, observerRadiusRs);
  if (!Number.isFinite(currentDelay)) return Infinity;
  return Math.max(0, reading.time + currentDelay - initialDelay);
}

/**
 * Characteristic exponential e-folding time tau_decay (in R_s / c) for the distant-observer
 * horizon freeze law r_app - r_+ ~ exp(-T_obs / tau_decay), derived from Boyer-Lindquist
 * tortoise coordinate + coordinate-time divergence: tau_decay = 2 r_+ / sqrt(1 - a*^2).
 */
export function horizonFreezeDecayRs(spin: number): number {
  const a = clampSpin(spin);
  const { horizon } = kerrRadii(a);
  return (2 * horizon) / Math.sqrt(Math.max(1e-6, 1 - a * a));
}

export interface RetardedProbeReading extends ProbeReading {
  observerTime: number;
  apparentRadialVelocity: number;
  retardedDelay: number;
  frozen: boolean;
}

/**
 * Invert distant-observer reception time T_obs (in R_s / c) to the apparent emission state
 * of the probe along its exact timelike geodesic using the r* tortoise light-time delay model.
 * Smoothly transitions to the analytical Kerr/Schwarzschild surface-gravity freeze asymptote
 * when r_app - r_+ falls below the numerical exterior floor.
 */
export function evaluateRetardedProbe(
  preset: ProbePreset,
  spin: number,
  observerTimeRs: number,
  observerRadiusRs = 26,
): RetardedProbeReading {
  const a = clampSpin(spin);
  const orbit = new TimelikeGeodesic(preset, a);
  const initial = orbit.read();
  const r0 = initial.radius;
  const delay0 = probeRetardedLightDelayRs(r0, a, observerRadiusRs);
  const targetT = Math.max(0, Number.isFinite(observerTimeRs) ? observerTimeRs : 0);

  if (targetT <= 0) {
    return {
      ...initial,
      observerTime: 0,
      apparentRadialVelocity: initial.radialVelocity / Math.max(1, initial.redshift),
      retardedDelay: delay0,
      frozen: false,
    };
  }

  const horizon = orbit.radii.horizon;
  const arrivalOf = (r: ProbeReading) => retardedArrivalElapsedRs(r, a, r0, observerRadiusRs);

  let prevOrbit = orbit.clone();
  let prevReading = initial;
  let prevT = 0;

  // Step forward adaptively until bracketing targetT or entering the analytical freeze regime.
  const floorDelta = 2e-5;
  for (let iter = 0; iter < 6000; iter++) {
    const gap = prevReading.radius - horizon;
    if (gap <= floorDelta) break;
    const dtau = Math.min(0.25, Math.max(1e-5, gap * 0.25));
    const nextOrbit = prevOrbit.clone();
    nextOrbit.advance(dtau);
    const nextReading = nextOrbit.read();
    const nextT = nextOrbit.arrived ? Infinity : arrivalOf(nextReading);

    if (nextT >= targetT && nextReading.radius > horizon + 1e-6) {
      // Bisect over [0, dtau] for sub-1e-6 observer-time precision.
      let lo = 0;
      let hi = dtau;
      let midReading = nextReading;
      for (let b = 0; b < 28; b++) {
        const mid = 0.5 * (lo + hi);
        const probeMid = prevOrbit.clone();
        probeMid.advance(mid);
        const rMid = probeMid.read();
        const tMid = probeMid.arrived ? Infinity : arrivalOf(rMid);
        midReading = rMid;
        if (tMid < targetT) lo = mid;
        else hi = mid;
      }
      const rDelay = probeRetardedLightDelayRs(midReading.radius, a, observerRadiusRs);
      const frozen = preset !== 'isco' && midReading.radius - horizon < 0.08;
      return {
        ...midReading,
        zone: frozen ? 'freeze' : midReading.zone,
        observerTime: targetT,
        apparentRadialVelocity: midReading.radialVelocity / Math.max(1, midReading.redshift),
        retardedDelay: rDelay,
        frozen,
      };
    }

    if (nextOrbit.arrived || nextReading.radius <= horizon + floorDelta) {
      if (nextReading.radius > horizon + 1e-6 && Number.isFinite(nextT) && nextT < targetT) {
        prevOrbit = nextOrbit;
        prevReading = nextReading;
        prevT = nextT;
      }
      break;
    }

    prevOrbit = nextOrbit;
    prevReading = nextReading;
    prevT = nextT;
  }

  // Analytical exponential horizon-freeze continuation for arbitrarily large distant T_obs.
  const decayTau = horizonFreezeDecayRs(a);
  const deltaT = Math.max(0, targetT - prevT);
  const factor = Math.exp(-deltaT / decayTau);
  const radiusGap = Math.max(1e-15, (prevReading.radius - horizon) * factor);
  const appRadius = horizon + radiusGap;
  const appRedshift = Math.min(1e15, prevReading.redshift / Math.max(factor, 1e-15));
  const appDilation = Math.min(1e15, prevReading.dilation / Math.max(factor, 1e-15));
  const appBrightness = appRedshift ** -4;
  const appRetarded = probeRetardedLightDelayRs(Math.max(appRadius, horizon + 1e-9), a, observerRadiusRs);
  return {
    ...prevReading,
    time: prevReading.time + 0.5 * deltaT,
    radius: appRadius,
    radialVelocity: prevReading.radialVelocity,
    dilation: appDilation,
    redshift: appRedshift,
    brightness: appBrightness,
    zone: 'freeze',
    observerTime: targetT,
    apparentRadialVelocity: -radiusGap / decayTau,
    retardedDelay: appRetarded,
    frozen: true,
  };
}

/**
 * Perceptual spectral shift for the spacecraft/beacon under gravitational redshift in
 * distant retarded-time view (turns blue/white -> warm amber -> deep crimson -> dark).
 */
export function redshiftTintRgb(redshift: number): [number, number, number] {
  const g = 1 / Math.max(1, Number.isFinite(redshift) ? redshift : 1);
  // Wien-like channel rolloff: blue shifts out of visible band first, red lingers longest.
  const r = Math.min(1, Math.pow(g, 0.85) * (1 + 0.55 * (1 - g)));
  const gr = Math.min(1, Math.pow(g, 1.85));
  const b = Math.min(1, Math.pow(g, 3.1));
  return [r, gr, b];
}

export function isObservationMode(value: unknown): value is ObservationMode {
  return value === 'optical' || value === 'eht230';
}

export function isDiskStructure(value: unknown): value is DiskStructure {
  return value === 'thin' || value === 'thick';
}

export function isProbeViewMode(value: unknown): value is ProbeViewMode {
  return value === 'distant' || value === 'first-person';
}

export function isProbeClockMode(value: unknown): value is ProbeClockMode {
  return value === 'proper' || value === 'retarded';
}

export { PROBE_PRESETS };
