import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ORION_RULER_SPEC,
  WHIRLPOOL_RULER_SPEC,
  measureDeepSkySpan,
} from '../platform/deep-sky-ruler';

test('Orion M42 ruler matches Trapezium-to-Orion-Bar (~2.1 arcmin) and full Hubble 30.03 arcmin span (~11.8 ly)', () => {
  // Full frame width across M42/M43 at 414 pc = ~11.80 light-years (matches Landmarks.ts overview)
  const full = measureDeepSkySpan(ORION_RULER_SPEC, [0, 0.5], [1, 0.5]);
  assert.ok(Math.abs(full.arcmin - 30.03) < 1e-6);
  assert.ok(full.lightYears > 11.7 && full.lightYears < 11.9, `full ly=${full.lightYears}`);

  // Trapezium [0.445, 0.55] -> Orion Bar [0.417, 0.486] (~2.1 arcmin)
  const bar = measureDeepSkySpan(ORION_RULER_SPEC, [0.445, 0.55], [0.417, 0.486]);
  assert.ok(bar.arcmin > 1.9 && bar.arcmin < 2.3, `bar arcmin=${bar.arcmin}`);
  assert.ok(bar.lightYears > 0.75 && bar.lightYears < 0.90, `bar ly=${bar.lightYears}`);
});

test('Whirlpool M51 ruler reproduces catalogued ~4.4 arcmin NGC 5194–5195 core separation (~36 kly at 8.58 Mpc)', () => {
  // M51a core (0.387125, 0.485411) -> NGC 5195 companion (0.836375, 0.334834)
  const sep = measureDeepSkySpan(
    WHIRLPOOL_RULER_SPEC,
    [0.387125, 0.485411],
    [0.836375, 0.334834],
  );
  assert.ok(sep.arcmin > 4.2 && sep.arcmin < 4.7, `M51 separation=${sep.arcmin}'`);
  assert.ok(sep.lightYears > 33000 && sep.lightYears < 39000, `M51 kly=${sep.lightYears / 1000}`);
  assert.match(sep.formattedPhysical, /千光年/);
});
