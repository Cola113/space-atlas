export const MODEL = Object.freeze({
  horizon: 1,
  photonSphere: 1.5,
  criticalImpact: Math.sqrt(27) / 2,
  diskInner: 3,
  diskOuter: 16,
  maxPhi: 4 * Math.PI,
});

export interface Appearance {
  exposure: number;
  bloom: number;
  diskIntensity: number;
  stars: number;
  spin: number;
}

export const DEFAULT_APPEARANCE: Appearance = {
  exposure: 1.15,
  bloom: 0.36,
  diskIntensity: 1,
  stars: 1,
  spin: 0,
};

export const mod = (value: number, period: number) => ((value % period) + period) % period;

// Each 8 s pair of eddy fields evolves inside a slower, independent envelope.
// Do range reduction on the CPU so large timestamps retain sub-frame precision.
export function timePhases(time: number) {
  return {
    flow: mod(time, 48),
    pulse: mod(time, 120) * Math.PI * 2 / 120,
  };
}
