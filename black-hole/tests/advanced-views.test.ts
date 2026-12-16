import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aberrationCosTheta,
  dopplerBoostFactor,
  ehtAmberColormap,
  ehtBrightnessTemperatureNorm,
  ehtPsfSigmaUv,
  evaluateRetardedProbe,
  freefallAberratedShadowHalfAngle,
  horizonFreezeDecayRs,
  inverseAberrationCosTheta,
  probeLocalVelocity,
  redshiftTintRgb,
  schwarzschildStaticShadowHalfAngle,
  thickDiskHalfHeightRs,
  thickDiskVerticalDensity,
} from '../src/simulation/advanced-views';
import { ProbeFlight, TimelikeGeodesic } from '../src/simulation/Probe';

test('EHT 230 GHz brightness temperature and afmhot colormap are monotonic and bounded', () => {
  assert.equal(ehtBrightnessTemperatureNorm(0), 0);
  let prevTb = 0;
  let prevLum = 0;
  for (const intensity of [0.02, 0.1, 0.3, 0.7, 1.3, 1.8]) {
    const tb = ehtBrightnessTemperatureNorm(intensity);
    assert.ok(tb > prevTb && tb <= 1, `brightness temp not increasing at ${intensity}`);
    prevTb = tb;
    const [r, g, b] = ehtAmberColormap(tb);
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    assert.ok(r >= g && g >= b - 1e-6, `amber palette broke channel order at tb=${tb}`);
    assert.ok(lum >= prevLum - 1e-6 && lum <= 1.0001);
    prevLum = lum;
  }
  assert.equal(ehtBrightnessTemperatureNorm(12.0), 1);
  const nearSigma = ehtPsfSigmaUv(14, 45);
  const farSigma = ehtPsfSigmaUv(54, 45);
  assert.ok(nearSigma > farSigma && farSigma >= 0.0035 && nearSigma <= 0.065);
});

test('first-person probe aberration, Doppler boost, and shadow half-angle follow exact relativity', () => {
  // Exact inverse aberration round-trip
  for (const beta of [0, 0.25, 0.65, 0.92]) {
    for (const cosTheta of [-0.95, -0.3, 0, 0.4, 0.98]) {
      const cosPrime = aberrationCosTheta(cosTheta, beta);
      const back = inverseAberrationCosTheta(cosPrime, beta);
      assert.ok(Math.abs(back - cosTheta) < 1e-12, `aberration roundtrip drift for beta=${beta}`);
    }
    // Forward boost > 1 (blueshift), backward boost < 1 (redshift)
    if (beta > 0) {
      assert.ok(dopplerBoostFactor(1, beta) > 1);
      assert.ok(dopplerBoostFactor(-1, beta) < 1);
      assert.ok(Math.abs(dopplerBoostFactor(1, beta) * dopplerBoostFactor(-1, beta) - 1) < 1e-12);
    }
  }

  // Schwarzschild static shadow is exactly pi/2 at the photon sphere r = 1.5 R_s
  assert.ok(Math.abs(schwarzschildStaticShadowHalfAngle(1.5) - Math.PI / 2) < 1e-9);
  assert.ok(schwarzschildStaticShadowHalfAngle(6.8) < 0.45);
  assert.ok(schwarzschildStaticShadowHalfAngle(1.1) > Math.PI / 2);

  // Freefall radial velocity increases monotonically as probe falls inward, staying subluminal
  const orbit = new TimelikeGeodesic('radial', 0);
  const v0 = probeLocalVelocity(orbit.read(), orbit.energy, orbit.angularMomentum, 0);
  assert.equal(v0.beta, 0);
  orbit.advance(20.0);
  const rMid = orbit.read();
  const vMid = probeLocalVelocity(rMid, orbit.energy, orbit.angularMomentum, 0);
  const analyticBeta = Math.sqrt((1 / rMid.radius - 1 / 6.8) / (1 - 1 / 6.8));
  assert.ok(vMid.betaRadial < 0 && vMid.beta > 0.25 && vMid.beta < 1);
  assert.ok(Math.abs(vMid.beta - analyticBeta) < 1e-4, `expected ${analyticBeta}, got ${vMid.beta}`);

  // Aberrated inward shadow half-angle expands monotonically as radius decreases along freefall
  const sFar = freefallAberratedShadowHalfAngle(6.8, 0.0);
  const sMid = freefallAberratedShadowHalfAngle(2.5, 0.55);
  const sNear = freefallAberratedShadowHalfAngle(1.1, 0.88);
  assert.ok(sMid > sFar && sNear > sMid && sNear < Math.PI / 2);
});

test('volumetric thick disk scale height and Gaussian core/corona density taper cleanly at ISCO and outer edge', () => {
  assert.equal(thickDiskHalfHeightRs(2.9, 3), 0);
  assert.equal(thickDiskHalfHeightRs(16.1, 3), 0);
  const hInner = thickDiskHalfHeightRs(4.0, 3);
  const hMid = thickDiskHalfHeightRs(9.0, 3);
  assert.ok(hInner > 0 && hMid > hInner);

  const midplane = thickDiskVerticalDensity(0, hMid);
  const elevated = thickDiskVerticalDensity(hMid, hMid);
  const highCorona = thickDiskVerticalDensity(2.2 * hMid, hMid);
  assert.ok(midplane.total > elevated.total && elevated.total > highCorona.total);
  assert.ok(highCorona.corona > highCorona.core, 'corona dominates over core at high z/H');
});

test('retarded light-time clock asymptotically freezes probe outside horizon with extreme redshift', () => {
  const decaySch = horizonFreezeDecayRs(0);
  const decayKerr = horizonFreezeDecayRs(0.94);
  assert.ok(Math.abs(decaySch - 2) < 1e-9);
  assert.ok(decayKerr > decaySch);

  const early = evaluateRetardedProbe('radial', 0, 5);
  const mid = evaluateRetardedProbe('radial', 0, 28);
  const late = evaluateRetardedProbe('radial', 0, 70);
  const veryLate = evaluateRetardedProbe('radial', 0, 120);

  assert.ok(mid.radius < early.radius);
  assert.ok(late.radius > 1.0 && late.radius < 1.05, `expected freeze near horizon, got r=${late.radius}`);
  assert.ok(veryLate.radius > 1.0 && veryLate.radius < late.radius);
  assert.ok(veryLate.frozen && veryLate.zone === 'freeze');
  assert.ok(veryLate.redshift > late.redshift && veryLate.redshift > 100);
  assert.ok(Math.abs(veryLate.apparentRadialVelocity) < Math.abs(mid.apparentRadialVelocity));

  // Redshift tint drops blue channel much faster than red
  const [r, g, b] = redshiftTintRgb(4.0);
  assert.ok(r > g && g > b && b < 0.05);

  // Live ProbeFlight in retarded mode never hits arrived=true while ticking forward
  const flight = new ProbeFlight();
  flight.enabled = true;
  flight.setClockMode('retarded');
  flight.toggle();
  for (let i = 0; i < 80; i++) flight.tick(0.5);
  assert.equal(flight.phase, 'running');
  assert.ok(flight.current.radius > flight.radii.horizon);
  assert.equal(flight.current.zone, 'freeze');
  assert.ok(flight.current.redshift > 10);
});
