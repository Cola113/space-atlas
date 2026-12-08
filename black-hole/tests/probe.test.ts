import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SimulationClock } from '../src/simulation/Clock.ts';
import { ProbeFlight, PROBE_PRESETS, TimelikeGeodesic } from '../src/simulation/Probe.ts';

const properFallTime = (r0: number, r: number) => {
  const eta = 2 * Math.acos(Math.sqrt(r / r0));
  return r0 ** 1.5 * (eta + Math.sin(eta)) / 2;
};

test('radial release matches the finite-radius analytic proper time through the crossing', () => {
  const orbit = new TimelikeGeodesic('radial');
  const r0 = PROBE_PRESETS.radial.radius;
  let maxError = 0;
  while (!orbit.arrived) {
    orbit.advance(0.037);
    const { radius, tau } = orbit.read();
    maxError = Math.max(maxError, Math.abs(properFallTime(r0, radius) - tau));
  }
  assert.ok(maxError < 5e-9, `proper-time error ${maxError}`);
  assert.equal(orbit.read().radius, 1);
  assert.equal(orbit.read().angle, PROBE_PRESETS.radial.angle);
});

test('subcritical plunge conserves energy and angular momentum and crosses all exterior zones', () => {
  const orbit = new TimelikeGeodesic('spiral');
  let previous = orbit.read();
  let energyError = 0;
  let momentumError = 0;
  const zones = new Set([previous.zone]);
  while (!orbit.arrived) {
    orbit.advance(0.002);
    const reading = orbit.read();
    const { radius: r, radialVelocity: dr } = reading;
    const energy2 = dr * dr + (1 - 1 / r) * (1 + (orbit.angularMomentum / r) ** 2);
    energyError = Math.max(energyError, Math.abs(energy2 - orbit.energy ** 2));
    const midpointRadius = (previous.radius + r) / 2;
    if (!orbit.arrived) {
      const angularMomentum = midpointRadius ** 2 * (reading.angle - previous.angle) / (reading.tau - previous.tau);
      momentumError = Math.max(momentumError, Math.abs(angularMomentum - orbit.angularMomentum));
    }
    assert.ok(reading.angle > previous.angle && r < previous.radius);
    zones.add(reading.zone);
    previous = reading;
  }
  assert.ok(energyError < 2e-10, `energy² error ${energyError}`);
  assert.ok(momentumError < 3e-6, `angular momentum error ${momentumError}`);
  assert.deepEqual([...zones], ['outer', 'isco', 'photon', 'freeze', 'horizon']);
});

test('ISCO remains circular and advances at the analytic proper-time angular velocity', () => {
  const orbit = new TimelikeGeodesic('isco');
  orbit.advance(100);
  const reading = orbit.read();
  assert.ok(Math.abs(reading.radius - 3) < 1e-10);
  assert.ok(Math.abs(reading.angle - PROBE_PRESETS.isco.angle - 100 * Math.sqrt(3) / 9) < 1e-9);
  assert.ok(Math.abs(reading.time - 100 * Math.sqrt(2)) < 1e-8);
  assert.ok(Math.abs(reading.redshift - Math.sqrt(2)) < 1e-10);
  assert.equal(reading.zone, 'circular');
});

test('finite proper-time endpoints guard the logarithmic t divergence and monotone redshift', () => {
  for (const preset of ['radial', 'spiral'] as const) {
    const orbit = new TimelikeGeodesic(preset);
    let previous = orbit.read();
    while (previous.radius > 1.001) {
      orbit.advance(Math.min(0.024, 0.01 * (previous.radius - 1)));
      const current = orbit.read();
      assert.ok(current.time > previous.time && current.dilation >= previous.dilation);
      assert.ok(current.redshift > previous.redshift && current.brightness < previous.brightness && current.tide > previous.tide);
      previous = current;
    }
    const outside = previous;
    while (previous.radius > 1.000001) {
      orbit.advance(0.03 * (previous.radius - 1));
      previous = orbit.read();
    }
    const slope = (previous.time - outside.time) / Math.log((outside.radius - 1) / (previous.radius - 1));
    assert.ok(Math.abs(slope - 1) < 0.001, `asymptotic logarithmic slope ${slope}`);
    orbit.advance(1);
    const endpoint = orbit.read();
    assert.ok(Object.values(endpoint).filter(value => typeof value === 'number').every(Number.isFinite));
    assert.ok(endpoint.redshift > 1e7 && endpoint.brightness < 1e-28);
    assert.ok(endpoint.time > previous.time && endpoint.tau < previous.tau + 0.001);
    orbit.advance(5);
    assert.deepEqual(orbit.read(), endpoint);
  }
});

test('probe and simulation pauses, disabled state and background recovery never catch up', () => {
  const clock = new SimulationClock();
  const probe = new ProbeFlight();
  const frame = (now: number) => probe.tick(clock.tick(now) * (clock.paused ? 0 : clock.speed));
  probe.enabled = true;
  probe.reset('spiral');
  probe.toggle();
  frame(0);
  frame(20);
  assert.ok(Math.abs(probe.current.tau - 0.08) < 1e-12);
  const moving = probe.current;
  probe.toggle();
  frame(45);
  assert.equal(probe.current, moving);
  probe.toggle();
  clock.paused = true;
  frame(65);
  assert.equal(probe.current, moving);
  clock.setSuspended(true);
  frame(125000);
  clock.setSuspended(false);
  clock.paused = false;
  frame(185000);
  assert.equal(probe.current, moving);
  clock.speed = 2;
  frame(185025);
  assert.ok(Math.abs(probe.current.tau - 0.28) < 1e-12);
  probe.enabled = false;
  const hidden = probe.current;
  frame(185050);
  assert.equal(probe.current, hidden);
  probe.reset();
  assert.equal(probe.phase, 'ready');
  assert.equal(probe.current.tau, 0);
});
