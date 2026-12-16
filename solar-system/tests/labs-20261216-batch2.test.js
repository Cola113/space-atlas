import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MASS_RATIO_J_TO_E,
  HORSESHOE_SWAP1_DAY,
  HORSESHOE_SWAP2_DAY,
  HORSESHOE_CYCLE_DAYS,
  horseshoeStateAt,
} from '../src/sky-lab/horseshoe-orbit-model.js';
import {
  MERCURY_ORBIT_DAYS,
  MERCURY_ROTATION_RATE_DEG_DAY,
  mercuryStateAt,
  sampleDoubleSunriseWindow,
} from '../src/sky-lab/mercury-resonance-model.js';
import {
  MU_SUN_EARTH,
  SUN_EARTH_LAGRANGE,
  cr3bpGradient,
  jwstHaloStateAt,
  simulateLagrangeRelease,
} from '../src/sky-lab/lagrange-jwst-model.js';
import {
  KEPLER_PRESETS,
  keplerStateAt,
  sampleSweptSector,
} from '../src/sky-lab/kepler-area-model.js';

test('Janus/Epimetheus horseshoe co-orbital model swaps inner/outer orbits and conserves mass-weighted radial offset', () => {
  const before = horseshoeStateAt(HORSESHOE_SWAP1_DAY - 200);
  const after = horseshoeStateAt(HORSESHOE_SWAP1_DAY + 200);
  const after2 = horseshoeStateAt(HORSESHOE_SWAP2_DAY + 200);
  assert.notEqual(before.janusIsOuter, after.janusIsOuter, 'first encounter must exchange inner/outer orbits');
  assert.equal(before.janusIsOuter, after2.janusIsOuter, 'second encounter returns moons to original radial ordering');
  // Epimetheus radial excursion must be ~3.6x larger than Janus (inverse mass ratio)
  const ratio = Math.abs(before.epimetheus.daKm / before.janus.daKm);
  assert.ok(Math.abs(ratio - MASS_RATIO_J_TO_E) < 0.05, `radial excursion ratio ${ratio} vs mass ratio ${MASS_RATIO_J_TO_E}`);
  // Minimum separation stays far outside collision (sum of radii = 147.6 km)
  let minSep = Infinity;
  for (let d = 0; d <= HORSESHOE_CYCLE_DAYS; d += 5) {
    minSep = Math.min(minSep, horseshoeStateAt(d).separationKm);
  }
  assert.ok(minSep > 10000, `minimum separation ${minSep} km must avoid collision`);
});

test('Mercury 3:2 resonance overtakes rotation near perihelion and produces double sunrise at 90°E', () => {
  const peri = mercuryStateAt(0, 90);
  assert.ok(peri.omegaOrbDegDay > MERCURY_ROTATION_RATE_DEG_DAY, 'perihelion orbital rate exceeds spin rate');
  assert.equal(peri.isRetrograde, true);
  const aph = mercuryStateAt(MERCURY_ORBIT_DAYS * 0.5, 90);
  assert.ok(aph.omegaOrbDegDay < MERCURY_ROTATION_RATE_DEG_DAY, 'aphelion orbital rate is slower than spin rate');
  assert.equal(aph.isRetrograde, false);
  // Check double sunrise sign reversals around 2nd perihelion at 90°E
  const win = sampleDoubleSunriseWindow(90, 240).points;
  let rises = 0;
  for (let i = 1; i < win.length; i++) {
    if (win[i - 1].solarAltDeg <= 0 && win[i].solarAltDeg > 0) rises++;
  }
  assert.ok(rises >= 2, `expected >= 2 horizon rises at 90°E during perihelion window, got ${rises}`);
});

test('Sun-Earth CR3BP Lagrange points are true stationary equilibria and JWST halo stays clear of Earth shadow', () => {
  assert.equal(SUN_EARTH_LAGRANGE.length, 5);
  for (const pt of SUN_EARTH_LAGRANGE) {
    const grad = cr3bpGradient(pt.x, pt.y, 0, MU_SUN_EARTH);
    assert.ok(grad.mag < 1e-8, `${pt.id} gradient ${grad.mag} not zero`);
  }
  const l2 = SUN_EARTH_LAGRANGE.find((p) => p.id === 'L2');
  assert.ok(l2.x > 1.009 && l2.x < 1.011, `L2 x=${l2.x}`);
  for (let d = 0; d < 180; d += 10) {
    const j = jwstHaloStateAt(d);
    assert.equal(j.inShadow, false, `JWST entered shadow on day ${d}`);
    assert.ok(j.distEarthKm > 1.0e6 && j.distEarthKm < 2.2e6);
  }
  const relL4 = simulateLagrangeRelease('L4');
  assert.ok(relL4.trail.length > 20 && relL4.escaped === false, 'L4 perturbation must stay bounded');
  const relL2 = simulateLagrangeRelease('L2');
  assert.ok(relL2.trail.length > 20 && relL2.escaped === true, 'L2 saddle perturbation must diverge');
});

test('Kepler 2nd law sweeps strictly equal areas in equal time across Earth, Mars, and Halley eccentricities', () => {
  for (const preset of KEPLER_PRESETS) {
    const periSec = sampleSweptSector(preset.aAu, preset.e, 0.0, 0.08, 360);
    const aphSec = sampleSweptSector(preset.aAu, preset.e, 0.5, 0.08, 360);
    assert.ok(periSec.relativeAreaError < 1e-4, `${preset.id} perihelion sector error ${periSec.relativeAreaError}`);
    assert.ok(aphSec.relativeAreaError < 1e-4, `${preset.id} aphelion sector error ${aphSec.relativeAreaError}`);
    const diff = Math.abs(periSec.numericalAreaAu2 - aphSec.numericalAreaAu2) / periSec.exactAreaAu2;
    assert.ok(diff < 1e-4, `${preset.id} equal-area mismatch ${diff}`);
    const vPeri = keplerStateAt(preset.aAu, preset.e, 0).speedKmS;
    const vAph = keplerStateAt(preset.aAu, preset.e, 0.5).speedKmS;
    assert.ok(vPeri > vAph);
  }
});
