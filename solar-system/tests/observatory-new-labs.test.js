import test from 'node:test';
import assert from 'node:assert/strict';
import {
  librationAt,
  sampleLunation,
  LIBRATION_START_MS,
} from '../src/sky-lab/lunar-libration-model.js';
import {
  VOYAGER_ENCOUNTERS,
  voyagerStateAt,
  solarEscapeSpeedKmS,
  sampleVoyagerTour,
} from '../src/sky-lab/gravity-assist-model.js';
import {
  sampleLaplaceCycle,
  laplaceStateAt,
  LAPLACE_START_MS,
} from '../src/sky-lab/laplace-resonance-model.js';
import {
  sampleSeasonYear,
  seasonStateAt,
  insolationAt,
} from '../src/sky-lab/earth-seasons-model.js';

test('Lunar Libration model reproduces real perigee/apogee diameter swing and optical libration amplitudes', () => {
  const { minDist, maxDist, minLon, maxLon, minLat, maxLat, perigee, apogee } = sampleLunation(112);
  // Real lunar orbit perigee ~356k-370k km, apogee ~404k-407k km
  assert.ok(minDist > 350000 && minDist < 372000, `perigee=${minDist}`);
  assert.ok(maxDist > 402000 && maxDist < 408000, `apogee=${maxDist}`);
  const sizeRatio = perigee.angularDiameterArcmin / apogee.angularDiameterArcmin;
  assert.ok(sizeRatio > 1.09 && sizeRatio < 1.15, `apparent size ratio=${sizeRatio}`);
  // Longitude libration spans ~10-16 deg peak-to-peak; latitude libration spans ~12-14 deg
  assert.ok(maxLon - minLon > 8 && maxLon - minLon < 18, `lon span=${maxLon - minLon}`);
  assert.ok(maxLat - minLat > 10 && maxLat - minLat < 15, `lat span=${maxLat - minLat}`);
  // Feature projections stay inside unit sphere
  const sample = librationAt(LIBRATION_START_MS);
  for (const f of sample.features) {
    assert.ok(Math.abs(Math.hypot(f.x, f.y, f.z) - 1) < 1e-9, f.id);
  }
});

test('Voyager 2 Grand Tour begins bound to the Sun and crosses escape velocity at Jupiter while counterfactual stays bound', () => {
  // Solar escape speed at 1 AU is sqrt(2) * 29.78 ≈ 42.1 km/s
  const vEsc1Au = solarEscapeSpeedKmS(1.0);
  assert.ok(Math.abs(vEsc1Au - 42.12) < 0.1, `vEsc(1AU)=${vEsc1Au}`);

  const atLaunch = voyagerStateAt(VOYAGER_ENCOUNTERS[0].timeMs);
  assert.equal(atLaunch.escaped, false, 'bound to Sun at launch (39.0 < 41.9 km/s)');

  const afterJupiter = voyagerStateAt(VOYAGER_ENCOUNTERS[1].timeMs + 5 * 86400_000);
  assert.equal(afterJupiter.escaped, true, 'escapes solar system after Jupiter gravity assist');
  assert.ok(afterJupiter.speedKmS > afterJupiter.escapeSpeedKmS);

  const atNeptune = voyagerStateAt(VOYAGER_ENCOUNTERS[4].timeMs);
  assert.ok(atNeptune.rAu > 29.5 && atNeptune.rAu < 31.0, `Neptune r=${atNeptune.rAu}`);
  assert.equal(atNeptune.escaped, true);

  // Every transfer leg obeys vis-viva energy conservation without unphysical dips;
  // counterfactual no-assist orbit never escapes and stalls far short of Saturn (9.58 AU)
  const tour = sampleVoyagerTour(120);
  assert.ok(tour.every(pt => pt.speedKmS >= 9.5), 'no unphysical heliocentric speed drop along transfer legs');
  assert.ok(tour.every(pt => pt.noAssist.rAu < 7.0), 'no-assist spacecraft never reaches Saturn (9.58 AU)');
  assert.ok(tour.every(pt => pt.noAssist.speedKmS < solarEscapeSpeedKmS(pt.noAssist.rAu)), 'no-assist remains gravitationally bound');
});

test('Jovian Laplace Resonance locks Phi_L = lambda_Io - 3*lambda_Europa + 2*lambda_Ganymede near 180 deg and forbids triple conjunctions', () => {
  const cycle = sampleLaplaceCycle(284);
  assert.ok(cycle.minPhi > 175 && cycle.maxPhi < 185, `Phi_L drifted out of 180 deg lock: [${cycle.minPhi}, ${cycle.maxPhi}]`);
  // Because Phi_L ~ 180 deg, Io, Europa, and Ganymede can never align on the same side simultaneously
  assert.ok(cycle.minTripleSpread > 45, `triple spread too small: ${cycle.minTripleSpread}`);
  assert.ok(cycle.ioEuropaHits.length >= 3, `expected >= 3 Io-Europa conjunctions in 14.2d, got ${cycle.ioEuropaHits.length}`);
  assert.ok(cycle.europaGanymedeHits.length >= 1, `expected >= 1 Europa-Ganymede conjunction`);
  const s0 = laplaceStateAt(LAPLACE_START_MS);
  assert.ok(s0.moons.io.rRj > 5.5 && s0.moons.io.rRj < 6.3, `Io rRj=${s0.moons.io.rRj}`);
  assert.ok(s0.moons.callisto.rRj > 25 && s0.moons.callisto.rRj < 27.5, `Callisto rRj=${s0.moons.callisto.rRj}`);
});

test('Earth Seasons model confirms Jan perihelion is Northern winter and axial tilt drives >2.8x Beijing insolation swing', () => {
  const year = sampleSeasonYear('beijing', 182);
  // Perihelion occurs in early January (~0.983 AU), Aphelion in early July (~1.017 AU)
  assert.ok(year.perihelion.day >= 0 && year.perihelion.day <= 7, `perihelion day=${year.perihelion.day}`);
  assert.ok(year.perihelion.rAu > 0.982 && year.perihelion.rAu < 0.985, `perihelion rAu=${year.perihelion.rAu}`);
  assert.ok(year.aphelion.day >= 180 && year.aphelion.day <= 192, `aphelion day=${year.aphelion.day}`);
  assert.ok(year.aphelion.rAu > 1.015 && year.aphelion.rAu < 1.018, `aphelion rAu=${year.aphelion.rAu}`);

  // Beijing receives > 2.8x daily insolation at June solstice compared to December solstice despite being farther from Sun!
  const june = seasonStateAt(year.milestones.junSolsticeDay, 'beijing');
  const dec = seasonStateAt(year.milestones.decSolsticeDay, 'beijing');
  assert.ok(june.rAu > dec.rAu, 'Earth is farther from Sun in June than December');
  assert.ok(june.dailyMJ / dec.dailyMJ > 2.8, `Beijing June/Dec ratio=${june.dailyMJ / dec.dailyMJ}`);
  assert.ok(june.daylightHours > 14.5 && dec.daylightHours < 9.6);

  // Arctic Circle reaches 24h midnight sun at June solstice and 0h polar night at December solstice
  const arcticJune = insolationAt(66.6, 23.44, 1.016);
  const arcticDec = insolationAt(66.6, -23.44, 0.984);
  assert.equal(arcticJune.daylightHours, 24);
  assert.equal(arcticDec.daylightHours, 0);

  // Southern hemisphere (Sydney) is inverted
  const sydneyJune = seasonStateAt(year.milestones.junSolsticeDay, 'sydney');
  const sydneyDec = seasonStateAt(year.milestones.decSolsticeDay, 'sydney');
  assert.ok(sydneyDec.dailyMJ > sydneyJune.dailyMJ * 2.2);
});
