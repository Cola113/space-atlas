import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { bodies } from '../src/data.js';
import { physicalData } from '../src/physical-scale.js';
import {
  J2000_MS,
  MS_PER_DAY,
  GAUSS_K_RAD_PER_DAY,
  MAIN_BELT_INNER_AU,
  MAIN_BELT_OUTER_AU,
  KIRKWOOD_GAPS,
  resolveBeltLayout,
  mainBeltDensity,
  meanMotionRadPerDay,
  evaluateAsteroidPosition,
  generateAsteroidPopulation,
  computeJupiterFrame,
  generateTrojanPopulation,
  evaluateTrojanPosition,
  createAsteroidBelt,
} from '../src/asteroid-belt.js';

test('belt radial layout matches physical Mars-to-Jupiter AU proportions and preserves margins', () => {
  const layout = resolveBeltLayout({ bodies, physicalData });
  const mars = bodies.find((b) => b.id === 'mars');
  const vesta = bodies.find((b) => b.id === 'vesta');
  const ceres = bodies.find((b) => b.id === 'ceres');
  const jupiter = bodies.find((b) => b.id === 'jupiter');

  assert.equal(layout.marsOrbit, mars.orbit);
  assert.equal(layout.jupiterOrbit, jupiter.orbit);
  assert.ok(layout.innerCoreRadius > mars.orbit + 4.5, 'inner belt should leave clear margin outside Mars');
  assert.ok(layout.outerCoreRadius < jupiter.orbit - 16, 'main belt core should stay well clear of Jupiter');
  assert.ok(layout.outerSkirtRadius < jupiter.orbit - 12, 'outer Cybele skirt should stay clear of Jupiter');
  assert.ok(
    layout.outerCoreRadius - layout.innerCoreRadius > 10,
    'main belt should have realistic radial breadth rather than a narrow ribbon',
  );
  // Both catalogue main-belt bodies sit inside the main belt core radial envelope.
  assert.ok(vesta.orbit >= layout.innerCoreRadius && vesta.orbit <= layout.outerCoreRadius);
  assert.ok(ceres.orbit >= layout.innerCoreRadius && ceres.orbit <= layout.outerCoreRadius);

  // Round-trip AU <-> display conversion.
  for (const aAu of [2.065, 2.501, 2.824, 3.278]) {
    assert.ok(Math.abs(layout.displayRadiusToAu(layout.auToDisplayRadius(aAu)) - aAu) < 1e-10);
  }
});

test('mainBeltDensity exhibits Kirkwood resonant depletions and bounded tails', () => {
  assert.equal(mainBeltDensity(1.8), 0);
  assert.equal(mainBeltDensity(4.2), 0);

  // Compare each major Kirkwood resonance trough to its populated flanks.
  for (const gap of KIRKWOOD_GAPS) {
    const trough = mainBeltDensity(gap.aAu);
    const leftFlank = mainBeltDensity(gap.aAu - gap.sigmaAu * 3.0);
    const rightFlank = mainBeltDensity(gap.aAu + gap.sigmaAu * 3.0);
    const flankAvg = 0.5 * (leftFlank + rightFlank);
    assert.ok(
      trough < flankAvg * 0.5,
      `Kirkwood ${gap.label} (${gap.aAu} AU) should be depleted: trough=${trough.toFixed(3)}, flanks=${flankAvg.toFixed(3)}`,
    );
  }

  // Cybele outer skirt is real but far sparser than the main core.
  const corePeak = mainBeltDensity(2.68);
  const cybele = mainBeltDensity(3.40);
  assert.ok(cybele > 0.01 && cybele < corePeak * 0.25);
});

test('generated population is deterministic, 3D inclined, compositionally graded, and clear of Mars/Jupiter', () => {
  const layout = resolveBeltLayout({ bodies, physicalData });
  const popA = generateAsteroidPopulation({ layout, particleCount: 2400, rockCount: 160, seed: 4242 });
  const popB = generateAsteroidPopulation({ layout, particleCount: 2400, rockCount: 160, seed: 4242 });

  assert.equal(popA.length, 2400);
  assert.deepEqual(popA[0], popB[0]);
  assert.deepEqual(popA[999], popB[999]);

  let innerStony = 0, innerTotal = 0, innerAlbedo = 0;
  let outerDark = 0, outerTotal = 0, outerAlbedo = 0;
  let maxAbsY = 0;
  let minRadius = Infinity;
  let maxRadius = 0;

  for (const r of popA) {
    const pos = evaluateAsteroidPosition(r, J2000_MS);
    const radial = Math.hypot(pos[0], pos[1], pos[2]);
    minRadius = Math.min(minRadius, radial);
    maxRadius = Math.max(maxRadius, radial);
    maxAbsY = Math.max(maxAbsY, Math.abs(pos[1]));

    assert.ok(r.incDeg > 0 && r.incDeg <= 15.5, `inclination out of bounds: ${r.incDeg}`);
    if (r.aAu < 2.48) {
      innerTotal++;
      innerAlbedo += r.albedo;
      if (r.type === 'S' || r.type === 'V') innerStony++;
    } else if (r.aAu > 2.86) {
      outerTotal++;
      outerAlbedo += r.albedo;
      if (r.type === 'C' || r.type === 'D') outerDark++;
    }
  }

  // Radial clearance from Mars (even at eccentric aphelion) and Jupiter display orbits.
  assert.ok(
    minRadius > layout.marsAphelionDisplay + 1.0,
    `closest asteroid (${minRadius.toFixed(2)}) too close to Mars aphelion (${layout.marsAphelionDisplay.toFixed(2)})`,
  );
  assert.ok(maxRadius < layout.jupiterOrbit - 8.0, `farthest asteroid (${maxRadius.toFixed(2)}) too close to Jupiter (${layout.jupiterOrbit})`);

  // Genuine 3D lenticular thickness (well beyond old flat +/-0.275 slab).
  assert.ok(maxAbsY > 8.0 && maxAbsY < 24.0, `expected realistic 3D vertical envelope, got max |y|=${maxAbsY.toFixed(2)}`);

  // DeMeo & Carry (2013) radial spectral gradient: inner stony/bright -> outer carbonaceous/dark.
  assert.ok(innerStony / innerTotal > 0.55, `inner belt should be stony-dominated, got ${(innerStony / innerTotal).toFixed(2)}`);
  assert.ok(outerDark / outerTotal > 0.60, `outer belt should be carbonaceous-dominated, got ${(outerDark / outerTotal).toFixed(2)}`);
  assert.ok(innerAlbedo / innerTotal > outerAlbedo / outerTotal * 1.15, 'inner belt mean albedo should exceed outer belt');
});

test('Keplerian differential motion is prograde, matches Gauss third law, and is strictly time-reversible', () => {
  const layout = resolveBeltLayout({ bodies, physicalData });
  const pop = generateAsteroidPopulation({ layout, particleCount: 400, rockCount: 40, seed: 777 });

  // Verify Kepler's third law against Vesta and Ceres periods.
  const vestaPeriodYears = (2 * Math.PI / meanMotionRadPerDay(physicalData.vesta.orbitAU)) / 365.25;
  const ceresPeriodYears = (2 * Math.PI / meanMotionRadPerDay(physicalData.ceres.orbitAU)) / 365.25;
  assert.ok(Math.abs(vestaPeriodYears - physicalData.vesta.orbitYears) < 0.005);
  assert.ok(Math.abs(ceresPeriodYears - physicalData.ceres.orbitYears) < 0.005);
  assert.ok(Math.abs(meanMotionRadPerDay(1.0) - GAUSS_K_RAD_PER_DAY) < 1e-12);

  // Inner asteroids orbit faster than outer asteroids.
  const inner = pop.find((r) => r.aAu < 2.28);
  const outer = pop.find((r) => r.aAu > 3.10);
  assert.ok(inner && outer);
  assert.ok(inner.n > outer.n * 1.45, 'inner belt must have higher Keplerian mean motion than outer belt');

  // Every asteroid orbits prograde (positive +Y angular momentum in scene coordinates, matching planets).
  const t0 = Date.UTC(2026, 6, 1, 0, 0, 0);
  const t1 = t0 + 10 * MS_PER_DAY;
  for (let i = 0; i < 60; i++) {
    const rec = pop[i];
    const p0 = evaluateAsteroidPosition(rec, t0);
    const p1 = evaluateAsteroidPosition(rec, t1);
    const vx = p1[0] - p0[0];
    const vz = p1[2] - p0[2];
    // Right-handed scene: L_y = z * vx - x * vz > 0 means CCW from +Y (prograde).
    const ly = p0[2] * vx - p0[0] * vz;
    assert.ok(ly > 0, `asteroid ${i} should move prograde (L_y=${ly})`);

    // Time reversibility: stepping forward and returning to t0 gives identical coordinates.
    const back = evaluateAsteroidPosition(rec, t0);
    assert.ok(Math.hypot(back[0] - p0[0], back[1] - p0[1], back[2] - p0[2]) < 1e-12);
  }
});

test('createAsteroidBelt manages overview LOD, close-up 3D rocks, date sync, and disposal cleanly', () => {
  const belt = createAsteroidBelt({ bodies, physicalData, mobile: false });
  const camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.025, 2400);

  // Sync date while paused / scrubbing.
  const dateMs = Date.UTC(2026, 11, 2, 12, 0, 0);
  belt.setDate(dateMs);

  // Wide Solar System overview: dust + particles visible, 3D rocks culled for zero overview overhead.
  camera.position.set(0, 488, 740);
  belt.update({ camera, context: 1, focused: null, pixelRatio: 1, viewportHeight: 900 });
  const overviewSnap = belt.snapshot();
  assert.equal(overviewSnap.visible, true);
  assert.equal(overviewSnap.dustVisible, true);
  assert.equal(overviewSnap.rocksVisible, false);
  assert.ok(Math.abs(overviewSnap.daysSinceJ2000 - (dateMs - J2000_MS) / MS_PER_DAY) < 1e-9);

  // Close-up inside the belt: 3D sculpted rocks active, wide dust veil cleanly dissolved.
  camera.position.set(61, 3, 0);
  belt.update({ camera, context: 1, focused: null, pixelRatio: 2, viewportHeight: 900 });
  const closeSnap = belt.snapshot();
  assert.equal(closeSnap.visible, true);
  assert.equal(closeSnap.rocksVisible, true);
  assert.equal(closeSnap.dustVisible, false);
  assert.ok(closeSnap.rockBlend > 0.9);

  // Close-up inside the L4 Trojan camp: 3D Trojan boulders active, Trojan dust dissolved.
  camera.position.fromArray(overviewSnap.trojans.l4);
  belt.update({ camera, context: 1, focused: null, pixelRatio: 2, viewportHeight: 900 });
  const l4Snap = belt.snapshot();
  assert.equal(l4Snap.trojans.rocksVisible, true);
  assert.equal(l4Snap.trojans.dustVisible, false);
  assert.ok(l4Snap.trojans.rockBlend > 0.9);

  // Planet close-up portrait (context = 0): entire belt and Trojans hidden.
  belt.update({ camera, context: 0, focused: null, pixelRatio: 1, viewportHeight: 900 });
  const hiddenSnap = belt.snapshot();
  assert.equal(hiddenSnap.visible, false);
  assert.equal(hiddenSnap.rocksVisible, false);
  assert.equal(hiddenSnap.dustVisible, false);
  assert.equal(hiddenSnap.trojans.rocksVisible, false);
  assert.equal(hiddenSnap.trojans.dustVisible, false);

  belt.dispose();
});

test('Jupiter L4/L5 Trojans preserve exact equilateral geometry, L4>L5 asymmetry, and Himalia clearance', () => {
  // Inclined eccentric Jupiter state moving prograde in scene space (+Y north, CCW from +Y).
  const jupPos = new THREE.Vector3(62, 1.8, -64); // r ~ 89.1
  const jupVel = new THREE.Vector3(-8.5, 0.2, -8.2); // prograde: u x v has +Y > 0
  const frameA = computeJupiterFrame({ jupiterPosition: jupPos, jupiterVelocity: jupVel });
  const rJ = jupPos.length();

  // Exact equilateral Lagrange triangle checks: |L4| = |L5| = |L4 - J| = |L5 - J| = |J|.
  assert.ok(Math.abs(frameA.l4.length() - rJ) < 1e-9);
  assert.ok(Math.abs(frameA.l5.length() - rJ) < 1e-9);
  assert.ok(Math.abs(frameA.l4.distanceTo(jupPos) - rJ) < 1e-9);
  assert.ok(Math.abs(frameA.l5.distanceTo(jupPos) - rJ) < 1e-9);
  // L4 leads along prograde velocity; L5 trails opposite to prograde velocity.
  assert.ok(frameA.l4.clone().sub(jupPos).dot(jupVel) > 0, 'L4 should lead Jupiter along prograde motion');
  assert.ok(frameA.l5.clone().sub(jupPos).dot(jupVel) < 0, 'L5 should trail Jupiter');

  const trojans = generateTrojanPopulation({ trojanCount: 1400, rockCount: 120, seed: 9191 });
  const l4List = trojans.filter((t) => t.camp === 'L4');
  const l5List = trojans.filter((t) => t.camp === 'L5');
  const l4Ratio = l4List.length / trojans.length;
  assert.ok(l4Ratio > 0.53 && l4Ratio < 0.63, `expected real L4>L5 asymmetry (~0.58), got ${l4Ratio.toFixed(3)}`);

  const t0 = Date.UTC(2026, 11, 2, 12, 0, 0);
  const t1 = Date.UTC(2050, 5, 15, 0, 0, 0);
  let l4AngleSum = 0;
  let l5AngleSum = 0;
  let minDistToJupiter = Infinity;
  let maxAbsZ = 0;

  for (const rec of trojans) {
    for (const ts of [t0, t1]) {
      const p = evaluateTrojanPosition(rec, frameA, ts);
      const v = new THREE.Vector3().fromArray(p);
      minDistToJupiter = Math.min(minDistToJupiter, v.distanceTo(jupPos));
      const z = v.dot(frameA.h);
      maxAbsZ = Math.max(maxAbsZ, Math.abs(z));
      if (ts === t0) {
        const angDeg = Math.atan2(v.dot(frameA.w), v.dot(frameA.u)) * (180 / Math.PI);
        if (rec.camp === 'L4') l4AngleSum += angDeg;
        else l5AngleSum += angDeg;
      }
    }
  }

  const l4MeanDeg = l4AngleSum / l4List.length;
  const l5MeanDeg = l5AngleSum / l5List.length;
  assert.ok(l4MeanDeg > 56 && l4MeanDeg < 70, `L4 mean longitude should sit near +60..+66 deg, got ${l4MeanDeg.toFixed(1)}`);
  assert.ok(l5MeanDeg < -56 && l5MeanDeg > -70, `L5 mean longitude should sit near -60..-66 deg, got ${l5MeanDeg.toFixed(1)}`);

  // Jupiter's outermost catalogue moon Himalia reaches display radius 26.52; Trojans must clear it widely.
  assert.ok(
    minDistToJupiter > 38,
    `closest Trojan (${minDistToJupiter.toFixed(1)}) must remain far clear of Jupiter & Himalia (26.5)`,
  );
  assert.ok(maxAbsZ > 10 && maxAbsZ < 22, `Trojans should exhibit balanced 3D inclination spread, got max |z|=${maxAbsZ.toFixed(1)}`);

  // Verify co-orbital lock when Jupiter advances ~90 deg around the Sun.
  const jupPos90 = new THREE.Vector3(-jupPos.z, jupPos.y, jupPos.x); // rotated +90 deg? Let's rotate around +Y by +90 deg
  jupPos90.copy(jupPos).applyAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);
  const jupVel90 = jupVel.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);
  const frameB = computeJupiterFrame({ jupiterPosition: jupPos90, jupiterVelocity: jupVel90 });
  const sampleA = new THREE.Vector3().fromArray(evaluateTrojanPosition(l4List[0], frameA, t0));
  const sampleB = new THREE.Vector3().fromArray(evaluateTrojanPosition(l4List[0], frameB, t0));
  const expectedB = sampleA.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);
  assert.ok(sampleB.distanceTo(expectedB) < 1e-6, 'Trojan clouds must co-rotate strictly with Jupiter');
});
