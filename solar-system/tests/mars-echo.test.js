import test from 'node:test';
import assert from 'node:assert/strict';
import { LIGHT_KM_S, sampleEchoes, signalAt } from '../src/mars-echo/model.js';

// Direct Horizons query, Dec 12 2026: VECTORS, target 499 (MAR099) and
// 301 (DE441), center 500@399, VEC_CORR=NONE, KM-S, TIME_TYPE=UT.
// https://ssd-api.jpl.nasa.gov/doc/horizons.html
const reference = [
  ['2026-12-12T00:00:00Z', 161791018.8413254, 406215.4839104251],
  ['2027-02-20T00:00:00Z', 101415245.8467261, 361407.2133294946],
];
test('Earth-center echo ranges agree with independent JPL geometry at both epochs', () => {
  const { presets } = sampleEchoes();
  assert.equal(LIGHT_KM_S, 299792.458);
  for (const [i, [iso, marsKm, moonKm]] of reference.entries()) {
    const {timestamp, mars, moon} = presets[i];
    assert.equal(timestamp, Date.parse(iso));
    // These are geometric models, not equivalent to measuring a surface reflector.
    assert.ok(Math.abs(mars.km - marsKm) < 3000);
    assert.ok(Math.abs(moon.km - moonKm) < 30);
    assert.ok(Math.abs(mars.returned - 2 * marsKm / LIGHT_KM_S) < .021);
    assert.ok(Math.abs(moon.returned - 2 * moonKm / LIGHT_KM_S) < .00021);
  }
});
test('One stopwatch, two distinct outcomes, in both minutes and seconds', () => {
  const { presets } = sampleEchoes();
  for (const [target, elapsed] of [['mars', 720], ['moon', 2.5]]) {
    const [a,b] = presets.map(sample => signalAt(sample[target], elapsed));
    assert.equal(a.phase, 'returning');
    assert.equal(b.phase, 'returned');
    assert.equal(b.position, 0);
    assert.ok(a.position > 0 && a.position < 1);
    const route = presets[0][target];
    assert.equal(signalAt(route, route.arrival).phase, 'arrived');
    assert.equal(signalAt(route, route.arrival).position, 1);
    assert.equal(signalAt(route, route.arrival / 2).phase, 'outbound');
    assert.equal(signalAt(route, route.arrival / 2).position, .5);
    assert.equal(signalAt(route, 0).phase, 'start');
    assert.equal(signalAt(route, route.returned).phase, 'returned');
    assert.deepEqual(signalAt(route, elapsed), a);
  }
});
test('A simultaneous signal to Mars is still near Earth when the lunar response arrives', () => {
  const { presets, simulation } = sampleEchoes(Date.UTC(2032, 3, 24, 11, 30));
  for (const { moon, mars } of [...presets, simulation]) {
    const outbound = signalAt(mars, moon.returned);
    assert.equal(signalAt(moon, moon.returned).phase, 'returned');
    assert.equal(outbound.phase, 'outbound');
    // Measure distance traveled on the single clock, not the scaled diagram.
    assert.ok(Math.abs(outbound.position * mars.km - 2 * moon.km) < 1e-6);
    assert.ok(outbound.position < .01);
    assert.equal(signalAt(mars, mars.arrival).phase, 'arrived');
    assert.equal(signalAt(moon, mars.arrival).phase, 'returned');
    assert.equal(signalAt(mars, mars.returned).phase, 'returned');
  }
});
test('Simulated date is an optional fixed extra sample, never a substitute for a preset', () => {
  const t = Date.UTC(2032, 3, 24, 11, 30);
  const { simulation, presets } = sampleEchoes(t);
  assert.equal(simulation.timestamp, t);
  assert.notEqual(simulation.mars.km, presets[0].mars.km);
  assert.ok(simulation.moon.returned < 3);
  for (const value of [undefined, NaN, Date.UTC(1800, 1, 1), Date.UTC(2101, 0, 1)]) {
    assert.equal(sampleEchoes(value).simulation, null);
  }
});
