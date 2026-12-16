import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import {
  SCALE_PRESETS,
  bodyDimensionsKm,
  compareBodies,
  formatDistanceKm,
  formatLightTime,
  formatAngularSize,
  SPEED_OF_LIGHT_KM_S,
} from '../src/scale-comparator-model.js';
import { AU_KM } from '../src/physics/definitions.js';

test('physical body dimensions preserve real oblateness, ring spans and authoritative radii', () => {
  const sun = bodyDimensionsKm('sun');
  const earth = bodyDimensionsKm('earth');
  const saturn = bodyDimensionsKm('saturn');
  const jupiter = bodyDimensionsKm('jupiter');

  assert.equal(sun.equatorialKm, 695700);
  assert.ok(earth.equatorialKm > 6370 && earth.equatorialKm < 6385);
  assert.ok(saturn.oblateness > 0.09 && saturn.oblateness < 0.11, 'Saturn polar flattening ~9.8%');
  assert.ok(jupiter.oblateness > 0.06 && jupiter.oblateness < 0.07, 'Jupiter polar flattening ~6.5%');
  assert.ok(saturn.ringOuterKm > 135000 && saturn.ringOuterKm < 145000, 'Saturn main rings outer edge ~136,775 km');
  for (const preset of SCALE_PRESETS) {
    assert.ok(bodyDimensionsKm(preset.a), preset.a);
    assert.ok(bodyDimensionsKm(preset.b), preset.b);
  }
});

test('real-time distance, light-time and angular size calculations match exact physics', () => {
  const frame = {
    bodies: new Map([
      ['sun', { positionKm: new Vector3(0, 0, 0), model: 'Astronomy Engine', available: true }],
      ['earth', { positionKm: new Vector3(AU_KM, 0, 0), model: 'Astronomy Engine', available: true }],
    ]),
  };
  const comp = compareBodies('sun', 'earth', frame);
  assert.ok(Math.abs(comp.diameterRatio - 695700 / comp.b.equatorialKm) < 1e-6);
  assert.ok(Math.abs(comp.distanceAu - 1) < 1e-12);
  assert.ok(Math.abs(comp.oneWayLightSec - AU_KM / SPEED_OF_LIGHT_KM_S) < 1e-6);
  assert.ok(Math.abs(comp.roundTripLightSec - 2 * comp.oneWayLightSec) < 1e-9);
  // Sun angular diameter from 1 AU is ~0.533 deg
  const sunDegFromEarth = comp.angularAFromB * 180 / Math.PI;
  assert.ok(sunDegFromEarth > 0.53 && sunDegFromEarth < 0.54, `Sun angular diameter ${sunDegFromEarth}`);

  assert.match(formatLightTime(comp.oneWayLightSec), /8 分 19 秒/);
  assert.match(formatDistanceKm(AU_KM), /1\.000 AU/);
  assert.match(formatAngularSize(comp.angularAFromB), /31\.9/);
});
