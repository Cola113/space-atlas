import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  schwarzschildDtDphi,
  kerrDtDmino,
  photonRingHalfOrbitDelay,
  secondaryImageDelayRs,
  formatRelativisticDelay,
  probeRetardedLightDelayRs,
} from '../src/simulation/light-echo';

test('Schwarzschild coordinate travel-time matches the flat-space Euclidean path and photon-ring orbit period', () => {
  // At Schwarzschild photon sphere r = 1.5 R_s (u = 2/3, b = 3*sqrt(3)/2), dt/dphi === b exactly.
  const bCrit = (3 * Math.sqrt(3)) / 2;
  const rate = schwarzschildDtDphi(2 / 3, bCrit);
  assert.ok(Math.abs(rate - bCrit) < 1e-12, `expected ${bCrit}, got ${rate}`);

  // Half-orbit delay equals pi * b_crit ≈ 8.1621 R_s/c.
  const halfOrbit = photonRingHalfOrbitDelay(0);
  assert.ok(Math.abs(halfOrbit - Math.PI * bCrit) < 1e-12);

  // Far-field integral of dt/dphi from phi = pi/6 to pi/2 for straight line r*sin(phi) = b -> sqrt(r^2 - b^2)
  const b = 1000;
  const steps = 4000;
  const phi0 = Math.PI / 6;
  const phi1 = Math.PI / 2;
  const h = (phi1 - phi0) / steps;
  let integral = 0;
  for (let i = 0; i < steps; i++) {
    const phi = phi0 + (i + 0.5) * h;
    integral += schwarzschildDtDphi(Math.sin(phi) / b, b) * h;
  }
  const euclidean = b / Math.tan(phi0); // sqrt(r0^2 - b^2)
  // Small positive Shapiro delay (~2*ln(2r/b)) makes relativistic travel slightly longer than Euclidean
  assert.ok(integral > euclidean && (integral - euclidean) / euclidean < 0.004);
});

test('Kerr coordinate-time rate matches Schwarzschild in the zero-spin limit and scales cleanly across black hole masses', () => {
  for (const rRs of [2.5, 5, 10]) {
    const u = 1 / rRs;
    const x = 0.5 * u;
    const bRs = 4;
    const bM = bRs * 2;
    const schDtDphi = schwarzschildDtDphi(u, bRs);
    // In a=0 equatorial plane, dphi/dMino = bM, so dt_Rs / dphi = (dt_Rs / dMino) / bM
    const kerrDtDphi = kerrDtDmino(x, 0, bM, 0) / bM;
    assert.ok(Math.abs(kerrDtDphi - schDtDphi) < 1e-11, `r=${rRs}: ${kerrDtDphi} vs ${schDtDphi}`);
  }

  // Higher spin slightly tightens the prograde critical orbit while keeping half-orbit delay physical (~7.5-8.2 R_s/c)
  const highSpin = photonRingHalfOrbitDelay(0.94);
  assert.ok(highSpin > 7.2 && highSpin < 8.2, `highSpin delay=${highSpin}`);

  const delay = secondaryImageDelayRs(6, 0.9);
  assert.match(formatRelativisticDelay(delay, 'geometric'), /Rₛ\/c/);
  assert.match(formatRelativisticDelay(delay, 'stellar'), /μs|ms/);
  assert.match(formatRelativisticDelay(delay, 'sgr'), /分钟|秒/);
  assert.match(formatRelativisticDelay(delay, 'm87'), /天|小时/);
});

test('Probe retarded radial light-time matches exact tortoise coordinate and diverges logarithmically near the horizon', () => {
  // Exact Schwarzschild value at r = 6.8 R_s, r_obs = 26 R_s: (26 - 6.8) + ln(25 / 5.8)
  const expected = (26 - 6.8) + Math.log(25 / 5.8);
  const sch = probeRetardedLightDelayRs(6.8, 0, 26);
  assert.ok(Math.abs(sch - expected) < 1e-12, `sch=${sch} vs ${expected}`);

  // Kerr a* -> 0+ matches Schwarzschild seamlessly
  const nearZero = probeRetardedLightDelayRs(6.8, 1e-5, 26);
  assert.ok(Math.abs(nearZero - sch) < 1e-6, `Kerr a->0 mismatch: ${nearZero} vs ${sch}`);

  // Near horizon logarithmic divergence
  const nearHorizon = probeRetardedLightDelayRs(1.0001, 0, 26);
  assert.ok(nearHorizon > sch + 10, `expected strong logarithmic delay near horizon, got ${nearHorizon}`);

  // At or inside horizon returns Infinity
  assert.equal(probeRetardedLightDelayRs(1.0, 0, 26), Infinity);

  // Kerr spinning black hole has smaller horizon so r = 0.8 R_s is still outside horizon for a* = 0.94
  const kerrClose = probeRetardedLightDelayRs(0.8, 0.94, 26);
  assert.ok(Number.isFinite(kerrClose) && kerrClose > 25, `kerrClose=${kerrClose}`);
});
