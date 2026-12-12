import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  DIFFERENTIAL_DURATION_SECONDS, stepDifferential, tracerPair,
} from '../whirlpool-galaxy/src/flight-motion.ts';

function near(actual: number, expected: number) {
  assert.ok(Math.abs(actual - expected) < 1e-12, `${actual} ≠ ${expected}`);
}

test('M51 tracers share a starting line and a linear speed, not an angular speed', () => {
  assert.deepEqual(tracerPair(0), { inner: { x: 0, z: .5 }, outer: { x: 0, z: 1 } });
  for (const progress of [.125, .5, .95, 1]) {
    const { inner, outer } = tracerPair(progress);
    near(Math.hypot(inner.x, inner.z), .5);
    near(Math.hypot(outer.x, outer.z), 1);
    near(Math.atan2(inner.x, inner.z), .7 * progress);
    near(Math.atan2(outer.x, outer.z), .35 * progress);
  }
});

test('M51 playback and scrubbing agree at different frame rates, in either direction', () => {
  for (const fps of [24, 60, 120]) {
    let phase = 0;
    for (let i = 0; i < fps * DIFFERENTIAL_DURATION_SECONDS / 2; i++) {
      phase = stepDifferential(phase, 1 / fps);
    }
    near(phase, .5);
    near(tracerPair(phase).inner.x, tracerPair(.5).inner.x);
    assert.equal(stepDifferential(phase, 0), phase);
    near(stepDifferential(phase, -DIFFERENTIAL_DURATION_SECONDS / 2), 0);
  }
  const before = tracerPair(.375);
  tracerPair(1);
  assert.deepEqual(tracerPair(.375), before);
});

test('M51 playback stops without wrapping and invalid inputs cannot poison coordinates', () => {
  assert.equal(stepDifferential(.9, 5), 1);
  assert.equal(stepDifferential(.1, -5), 0);
  assert.deepEqual(tracerPair(-1), tracerPair(0));
  assert.deepEqual(tracerPair(2), tracerPair(1));
  for (const invalid of [NaN, Infinity, -Infinity]) {
    assert.equal(stepDifferential(.4, invalid), .4);
    assert.deepEqual(tracerPair(invalid), tracerPair(0));
  }
});
