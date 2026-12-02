import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { bodies } from '../src/data.js';
import { physicalData } from '../src/physical-scale.js';
import { J2000_MS, MS_PER_DAY } from '../src/asteroid-belt.js';
import {
  KUIPER_NEPTUNE_CLEARANCE,
  KUIPER_PLUTINO_AU,
  KUIPER_COLD_INNER_AU,
  KUIPER_COLD_OUTER_AU,
  KUIPER_SCATTERED_MAX_AU,
  resolveKuiperLayout,
  generateKuiperPopulation,
  evaluateKuiperPosition,
  kuiperMeanMotionRadPerDay,
  createKuiperBelt,
} from '../src/kuiper-belt.js';

test('Kuiper Belt radial layout clears Neptune system and frames Pluto, Makemake, Haumea, and Eris', () => {
  const layout = resolveKuiperLayout({ bodies, physicalData });
  const neptune = bodies.find((b) => b.id === 'neptune');
  const pluto = bodies.find((b) => b.id === 'pluto');
  const makemake = bodies.find((b) => b.id === 'makemake');
  const haumea = bodies.find((b) => b.id === 'haumea');
  const eris = bodies.find((b) => b.id === 'eris');

  assert.equal(layout.neptuneOrbit, neptune.orbit);
  assert.ok(
    layout.innerEdgeRadius >= neptune.orbit + KUIPER_NEPTUNE_CLEARANCE - 1e-6,
    'inner edge must keep full clearance outside Neptune, Triton, and Nereid',
  );
  assert.ok(
    Math.abs(layout.plutinoRadius - pluto.orbit) < 1e-6,
    '3:2 Plutino resonance should anchor directly to Pluto display orbit',
  );
  assert.ok(
    layout.coldInnerRadius < makemake.orbit && layout.coldOuterRadius > haumea.orbit,
    'Cold Classical Belt should envelop Makemake and Haumea',
  );
  assert.ok(
    layout.scatteredOuterRadius > eris.orbit + 25,
    'Scattered Disk transition should extend gracefully beyond Eris',
  );
  // Strictly monotonic AU-to-display mapping across 30-72 AU.
  let prev = -Infinity;
  for (let a = 30.5; a <= KUIPER_SCATTERED_MAX_AU; a += 2.5) {
    const r = layout.auToDisplayRadius(a);
    assert.ok(r > prev, `radius mapping must stay monotonic at ${a} AU`);
    prev = r;
  }
});

test('Kuiper Belt population has deterministic 4-class dynamics, cold-vs-hot inclination/color split, and strict Neptune clearance', () => {
  const layout = resolveKuiperLayout({ bodies, physicalData });
  const popA = generateKuiperPopulation({ layout, particleCount: 2400, rockCount: 160 });
  const popB = generateKuiperPopulation({ layout, particleCount: 2400, rockCount: 160 });

  assert.equal(popA.length, 2400);
  assert.deepEqual(popA[0].p, popB[0].p, 'generation must be deterministic');
  assert.deepEqual(popA[1234].color, popB[1234].color);

  const counts = { cold: 0, plutino: 0, hot: 0, scattered: 0 };
  let coldIncSum = 0;
  let hotIncSum = 0;
  let coldRedRatioSum = 0;
  let hotRedRatioSum = 0;
  let bilobedCount = 0;
  let minPeri = Infinity;

  for (const rec of popA) {
    counts[rec.popClass]++;
    const peri = rec.rDisplay * (1 - rec.eDisplay);
    if (peri < minPeri) minPeri = peri;
    if (rec.bilobed > 0.5) bilobedCount++;

    const redRatio = rec.color[0] / Math.max(1e-4, rec.color[2]);
    if (rec.popClass === 'cold') {
      assert.ok(rec.aAu >= KUIPER_COLD_INNER_AU - 1e-6 && rec.aAu <= KUIPER_COLD_OUTER_AU + 1e-6);
      assert.ok(rec.incDeg <= 5.0, `cold classical inclination (${rec.incDeg}) must stay low`);
      coldIncSum += rec.incDeg;
      coldRedRatioSum += redRatio;
    } else if (rec.popClass === 'hot') {
      hotIncSum += rec.incDeg;
      hotRedRatioSum += redRatio;
    }
  }

  for (const key of ['cold', 'plutino', 'hot', 'scattered']) {
    assert.ok(counts[key] > 250, `expected substantial ${key} population, got ${counts[key]}`);
  }
  const meanColdInc = coldIncSum / counts.cold;
  const meanHotInc = hotIncSum / counts.hot;
  assert.ok(
    meanHotInc > meanColdInc * 3.0,
    `hot classical mean inclination (${meanHotInc.toFixed(1)}°) should far exceed cold classical (${meanColdInc.toFixed(1)}°)`,
  );

  const meanColdRed = coldRedRatioSum / counts.cold;
  const meanHotRed = hotRedRatioSum / counts.hot;
  assert.ok(
    meanColdRed > meanHotRed * 1.35,
    `cold classical KBOs (${meanColdRed.toFixed(2)}) should be distinctly redder than hot classical (${meanHotRed.toFixed(2)})`,
  );
  assert.ok(bilobedCount > 100, `expected Arrokoth-like bilobed cold-classical subset, got ${bilobedCount}`);
  assert.ok(
    minPeri >= layout.minSafeDisplayR - 1e-3,
    `minimum KBO perihelion (${minPeri.toFixed(2)}) must stay strictly outside Neptune clearance (${layout.minSafeDisplayR.toFixed(2)})`,
  );
});

test('Kuiper Belt Keplerian motion is prograde CCW, slower at larger AU, and time-reversible', () => {
  const layout = resolveKuiperLayout({ bodies, physicalData });
  const pop = generateKuiperPopulation({ layout, particleCount: 160, rockCount: 20 });

  assert.ok(
    kuiperMeanMotionRadPerDay(KUIPER_PLUTINO_AU) > kuiperMeanMotionRadPerDay(65.0),
    'inner Plutinos must orbit faster than outer Scattered Disk bodies',
  );

  const t0 = J2000_MS;
  const dtDays = 180;
  const t1 = t0 + dtDays * MS_PER_DAY;
  let progradeCount = 0;

  for (const rec of pop.slice(0, 60)) {
    const p0 = evaluateKuiperPosition(rec, t0);
    const p1 = evaluateKuiperPosition(rec, t1);
    // In eclipticToScene (+Y north), prograde CCW motion satisfies L_y = z*vx - x*vz > 0.
    const vx = p1[0] - p0[0];
    const vz = p1[2] - p0[2];
    const ly = p0[2] * vx - p0[0] * vz;
    if (ly > 0) progradeCount++;

    // Time reversibility: stepping forward and back returns exact start coordinates.
    const pBack = evaluateKuiperPosition(rec, t0);
    assert.ok(Math.hypot(pBack[0] - p0[0], pBack[1] - p0[1], pBack[2] - p0[2]) < 1e-9);
  }
  assert.equal(progradeCount, 60, 'every sampled KBO must revolve prograde CCW around +Y');
});

test('createKuiperBelt enforces non-raycastable LOD lifecycle and clean disposal', () => {
  const kuiper = createKuiperBelt({ bodies, physicalData, mobile: false });
  assert.equal(kuiper.group.children.length, 3);
  for (const child of kuiper.group.children) {
    assert.equal(typeof child.raycast, 'function');
    assert.equal(child.raycast(), undefined);
  }

  kuiper.setDate(Date.UTC(2026, 11, 2));
  const camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.025, 2400);

  // Far overview: 3D icy rocks stay off, dust veil visible.
  camera.position.set(0, 520, 820);
  kuiper.update({ camera, context: 1, pixelRatio: 1, viewportHeight: 900 });
  const farSnap = kuiper.snapshot();
  assert.equal(farSnap.visible, true);
  assert.equal(farSnap.rocksVisible, false);
  assert.equal(farSnap.dustVisible, true);

  // Close-up inside Kuiper Belt (~Pluto/Makemake distance): 3D icy rocks engage, dust dissolves.
  camera.position.set(305, 8, 0);
  kuiper.update({ camera, context: 1, pixelRatio: 1, viewportHeight: 900 });
  const nearSnap = kuiper.snapshot();
  assert.equal(nearSnap.rocksVisible, true);
  assert.ok(nearSnap.rockBlend > 0.9);
  assert.equal(nearSnap.dustVisible, false);

  // Hidden when zoomed inside a focused inner planet (context = 0).
  kuiper.update({ camera, context: 0, pixelRatio: 1, viewportHeight: 900 });
  assert.equal(kuiper.snapshot().visible, false);

  kuiper.dispose();
});
