import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Vector3 } from 'three';
import { localPhysics } from './physical-fixture.js';
import { resolveLandingSite, surfaceFrame, lookDirection } from '../src/surface/geometry.js';
import { solarVisibility, surfaceLight } from '../src/surface/SurfaceSky.js';
import { SurfaceClock } from '../src/surface/SurfaceClock.js';
import { physicalAxes, physicalGeometryRotation, ellipsoidRayDistance } from '../src/moon-transits.js';
import { ECLIPSE_EPOCH, ECLIPSE_INTERVAL, ECLIPSE_SITES, eclipseBearing, exposedSun } from '../src/experiences/phobos-geometry.js';

const provider = localPhysics();
const sites = ECLIPSE_SITES.map(resolveLandingSite);
const sky = (site, seconds) => surfaceFrame(site, new Date(ECLIPSE_EPOCH + seconds * 1000), provider);
const reference = JSON.parse(await readFile(new URL('phobos-eclipse-reference.json', import.meta.url), 'utf8'));

before(() => provider.ensure(new Date(ECLIPSE_EPOCH), ['mars', 'phobos'], { prefetch: false }));
after(() => provider.dispose());

// Independent path: uniform-area spiral samples of the photosphere, intersected
// with the project's three-axis solid in the *Mars-fixed* coordinate system.
function sampledArea(frame) {
  const { Mars, Sun } = frame.targets;
  const axes = physicalAxes('mars');
  const toLocal = physicalGeometryRotation(Mars.orientation).invert();
  const origin = frame.observerKm.clone().sub(Mars.positionKm).applyQuaternion(toLocal);
  const z = Sun.positionKm.clone().sub(frame.observerKm).applyQuaternion(toLocal).normalize();
  const x = z.clone().cross(new Vector3(0, 1, 0)).normalize();
  const y = z.clone().cross(x);
  const count = 16384;
  let exposed = 0;
  for (let i = 0; i < count; i++) {
    const radius = Math.sqrt((i + .5) / count) * Math.tan(Sun.angularDiameter / 2);
    const theta = i * Math.PI * (3 - Math.sqrt(5));
    const ray = z.clone().addScaledVector(x, radius * Math.cos(theta)).addScaledVector(y, radius * Math.sin(theta));
    if (ellipsoidRayDistance(origin, ray, axes) === null) exposed++;
  }
  return exposed / count;
}

test('two sites use one UTC, an oblate limb and the actual sky pole, not the mean-sphere flux', () => {
  const west = sky(sites[0], 0), east = sky(sites[1], 0);
  assert.equal(west.date.toISOString(), '2026-09-27T00:39:00.000Z');
  assert.equal(west.date.getTime(), east.date.getTime());
  assert.ok(west.observerKm.distanceTo(east.observerKm) > 17);
  assert.ok(Math.abs(solarVisibility(west, sites[0].parentRadiusKm, 'Mars') - .2428) < .001);
  assert.ok(Math.abs(exposedSun(west) - .1079) < .001);
  assert.equal(exposedSun(east), 0);
  for (const site of sites) {
    for (const seconds of [-45, -4, 0, 4, 8, 14, 21, 24, 30, 45]) {
      const frame = sky(site, seconds);
      const fraction = exposedSun(frame);
      assert.ok(Math.abs(fraction - sampledArea(frame)) < .002, site.siteId + ' ' + seconds);
      assert.equal(surfaceLight(frame, site, 25, fraction).eclipse, fraction);
      const { altitude, azimuth } = eclipseBearing(frame);
      const limb = lookDirection(azimuth, altitude);
      assert.ok(limb.angleTo(frame.targets.Sun.direction) < .016);
      assert.ok(altitude > 10);
    }
  }
});

test('MAR099 egress at both Phobos stations stays within independent Horizons sphere bounds', () => {
  const windows = sites.map(site => {
    let first, last, prior = -1;
    for (let sec = -45; sec <= 45; sec++) {
      const fraction = exposedSun(sky(site, sec));
      assert.ok(fraction >= prior && fraction <= 1);
      if (fraction > 0) first ??= sec;
      if (fraction === 1) last ??= sec;
      prior = fraction;
    }
    const bounds = reference.egress.sites[site.siteId];
    assert.ok(ECLIPSE_EPOCH + last * 1000 >= Date.parse(bounds.meanSphere[0]));
    assert.ok(ECLIPSE_EPOCH + last * 1000 <= Date.parse(bounds.equatorialSphere[1]));
    assert.ok(Math.abs(last - first - 26) <= 1);
    return [first, last];
  });
  assert.equal(windows[1][0] - windows[0][0], 8);
  assert.equal(windows[1][1] - windows[0][1], 8);
});

test('bounded event runs at 1×, pauses at its edges or in background, and never alters ordinary rates', () => {
  const { start, end } = ECLIPSE_INTERVAL;
  const clock = new SurfaceClock(ECLIPSE_EPOCH, 1, null, ECLIPSE_INTERVAL);
  assert.throws(() => new SurfaceClock(ECLIPSE_EPOCH, 1), RangeError);
  assert.throws(() => clock.setRate(500), RangeError);
  assert.equal(clock.setTime(start - 1), false);
  clock.tick(0);
  assert.equal(clock.tick(1000), ECLIPSE_EPOCH + 1000);
  clock.tick(1500, false);
  assert.equal(clock.tick(9000), ECLIPSE_EPOCH + 1000);
  clock.setTime(end - 250);
  clock.tick(9100);
  assert.equal(clock.tick(9500), end);
  assert.equal(clock.playing, false);
  clock.setTime(start + 100);
  clock.setDirection(-1); clock.playing = true;
  clock.tick(9600);
  assert.equal(clock.tick(9840), start);
  assert.equal(clock.playing, false);
});
