import test from 'node:test';
import assert from 'node:assert/strict';
import { landableBodyIds } from '../src/surface/sites.js';
import { computeSurfaceGravity, formatSurfaceSkyState } from '../src/surface/surface-telemetry.js';

test('Surface gravity and 1m free-fall telemetry covers every landable body with physically accurate values', () => {
  for (const id of landableBodyIds) {
    const info = computeSurfaceGravity(id);
    assert.ok(info, `missing gravity telemetry for landable body ${id}`);
    assert.ok(Number.isFinite(info.gMs2) && info.gMs2 > 0, `invalid g for ${id}: ${info.gMs2}`);
    assert.ok(Number.isFinite(info.escapeKmS) && info.escapeKmS > 0);
    assert.ok(Number.isFinite(info.drop1mSec) && info.drop1mSec > 0);
  }

  // Earth (~9.82 m/s², escape ~11.19 km/s, 1m drop ~0.45 s)
  const earth = computeSurfaceGravity('earth');
  assert.ok(Math.abs(earth.gMs2 - 9.82) < 0.05, `earth g=${earth.gMs2}`);
  assert.ok(Math.abs(earth.escapeKmS - 11.19) < 0.05, `earth v_esc=${earth.escapeKmS}`);

  // Moon (~1.62 m/s², 1m drop ~1.11 s)
  const moon = computeSurfaceGravity('moon');
  assert.ok(Math.abs(moon.gMs2 - 1.62) < 0.03, `moon g=${moon.gMs2}`);
  assert.ok(Math.abs(moon.drop1mSec - 1.11) < 0.03, `moon drop=${moon.drop1mSec}`);

  // Mars (~3.72 m/s²), Phobos (~0.0057 m/s²), Bennu (< 0.0002 m/s²)
  const mars = computeSurfaceGravity('mars');
  assert.ok(Math.abs(mars.gMs2 - 3.72) < 0.05, `mars g=${mars.gMs2}`);
  const phobos = computeSurfaceGravity('phobos');
  assert.ok(phobos.gMs2 > 0.004 && phobos.gMs2 < 0.008, `phobos g=${phobos.gMs2}`);
  const bennu = computeSurfaceGravity('bennu');
  assert.ok(bennu.gMs2 < 0.0002 && bennu.escapeKmS * 1000 < 0.3, `bennu=${JSON.stringify(bennu)}`);
});

test('Surface sky state formatter handles daylight, eclipse obscuration, and parent illumination phase', () => {
  const eclipsed = formatSurfaceSkyState({
    sunAltitudeDeg: 18,
    sunDiameterDeg: 0.35,
    sunVisibleFraction: 0.25,
    parentName: '火星',
    parentPhaseFraction: 0.02,
  });
  assert.match(eclipsed, /主星偏食（太阳被遮 75%）/);
  assert.match(eclipsed, /0\.35°/);
  assert.match(eclipsed, /火星相位受光 2%/);

  const night = formatSurfaceSkyState({ sunAltitudeDeg: -24, sunDiameterDeg: 0.53 });
  assert.match(night, /黑夜/);
});
