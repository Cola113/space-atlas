import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, Mesh, Vector3 } from 'three';
import { bodies } from '../src/data.js';
import { physicalData } from '../src/physical-scale.js';
import { AU_KM } from '../src/physics/definitions.js';
import { localPhysics } from './physical-fixture.js';
import { overviewRadius } from '../src/overview-scale.js';
import { MAX_ORBIT_DISTANCE, overviewFraming } from '../src/overview-camera.js';
import { skyRotation } from '../src/sky-coordinates.js';
import { updateDisplayState } from '../src/orbits.js';
import { createOrbitTrack, createOrbitSharedUniforms } from '../src/orbit-renderer.js';

function makeScene() {
  const uniforms = createOrbitSharedUniforms(1440, 900, 1);
  return new Map(bodies.map(b => {
    const orbitTrack = b.orbit && !b.openOrbit ? createOrbitTrack(b, uniforms) : null;
    return [b.id, { ...b, root: new Group(), tilted: new Group(), mesh: new Mesh(),
      orbitCenter: new Vector3(), orbitLine: orbitTrack?.mesh, orbitTrack }];
  }));
}

test('one smooth increasing radius covers the inner planets, extended Neptune system and distant visitors', () => {
  const byId = Object.fromEntries(bodies.map(b => [b.id, b]));
  const baseline = { mercury:18, venus:26, earth:35.54, mars:50.35, jupiter:87.8, saturn:160.595, uranus:221.7 };
  for (const [id, old] of Object.entries(baseline)) {
    assert.ok(Math.abs(byId[id].orbit / old - 1.35) < 1e-12, id);
  }
  assert.ok(Math.abs(byId.neptune.orbit - 355.76) < 0.02);
  assert.equal(byId.moon.orbit, 7.2);
  assert.equal(overviewRadius(0), 0);
  let previous = 0;
  for (let distance = 0.001; distance < 4000; distance *= 1.006) {
    const current = overviewRadius(distance);
    assert.ok(Number.isFinite(current) && current > previous, String(distance));
    previous = current;
  }
  for (const id of [...Object.keys(baseline), 'neptune', 'pluto', 'eris']) {
    const au = physicalData[id].orbitAU;
    const h = 1e-6;
    const slopeChange = (overviewRadius(au+h) + overviewRadius(au-h) - 2*overviewRadius(au)) / h;
    assert.ok(Math.abs(slopeChange) < 0.001, id);
  }
});

test('a distant Mars alignment clears Dinkinesh; the 2029 flyby stays inside the Moon and on its true Earth bearing', async t => {
  const provider = localPhysics(), objects = makeScene();
  t.after(() => provider.dispose());
  for (const [when, hostId, smallId] of [
    ['2023-05-03T00:00:00Z', 'mars', 'dinkinesh'],
    ['2029-04-13T21:46:00Z', 'earth', 'apophis'],
  ]) {
    const date = new Date(when);
    await provider.ensure(date, [...objects.keys()], { prefetch: false });
    const frame = provider.frame(date);
    const positions = [...frame.bodies.values()].map(b => b.positionKm.clone());
    updateDisplayState(objects, frame);
    assert.deepEqual([...frame.bodies.values()].map(b => b.positionKm), positions);
    const host = objects.get(hostId), small = objects.get(smallId);
    const physical = small.physical.positionKm.clone().sub(host.physical.positionKm);
    const displayed = small.root.position.clone().sub(host.root.position);
    assert.ok(displayed.length() > host.radius + small.radius);
    if (hostId === 'mars') {
      assert.ok(Math.abs(physical.length() - 55831403) < 10);
      assert.ok(Math.abs(displayed.length() - 7.248) < 0.01);
      const selam = objects.get('selam');
      const offset = selam.physical.relativeKm.length() * selam.orbit / physicalData.selam.orbitKm;
      assert.ok(Math.abs(selam.root.position.distanceTo(small.root.position) - offset) < 1e-9);
    } else {
      assert.ok(Math.abs(physical.length() - 38197) < 1);
      assert.ok(3.7 < displayed.length() && displayed.length() < 3.8);
      assert.ok(displayed.length() < objects.get('moon').root.position.distanceTo(host.root.position));
      const direction = physical.applyMatrix3(skyRotation(frame.time.astronomy)).normalize();
      assert.ok(displayed.normalize().distanceTo(direction) < 1e-10);
      const shift = small.guidePosition.distanceTo(small.root.position);
      assert.ok(small.orbitTrack.uniforms.uClearanceRadius.value * 0.88 >= shift);
    }
    for (const id of ['earth', 'halley', 'pluto', 'eris']) {
      const track = objects.get(id).orbitTrack;
      for (const [index, point, km] of [
        [0, track.periapsisLocal, track.periapsisKm],
        [track.segments / 2, track.apoapsisLocal, track.apoapsisKm],
      ]) {
        assert.ok(Math.abs(overviewRadius(km / AU_KM) - point.length()) < 1e-8, id);
        assert.ok(new Vector3().fromArray(track.samplePoints, index * 3).distanceTo(point) < 5e-5, id);
        assert.ok(track.geometry.boundingSphere.containsPoint(point), id);
      }
    }
  }
});

test('a distant binary clears the Deimos orbit even between daily samples, without moving Selam relative to its primary', async t => {
  const provider = localPhysics(), objects = makeScene();
  t.after(() => provider.dispose());
  const then = Date.parse('1987-05-01T23:40:00Z');
  await provider.ensure(new Date(then), [...objects.keys()], { prefetch: false });
  for (let minutes = -60; minutes <= 60; minutes += 5) {
    const frame = provider.frame(new Date(then + minutes * 60000));
    updateDisplayState(objects, frame, { guides: false });
    const pair = objects.get('dinkinesh'), moon = objects.get('selam'), other = objects.get('deimos');
    const offset = moon.root.position.clone().sub(pair.root.position);
    const direction = moon.physical.relativeKm.clone().applyMatrix3(skyRotation(frame.time.astronomy)).normalize();
    assert.ok(Math.abs(offset.length() - moon.orbit) < 1e-7);
    assert.ok(offset.normalize().distanceTo(direction) < 1e-10);
    assert.ok(moon.root.position.distanceTo(other.root.position) > moon.radius + other.radius);
  }
});

test('overview remains within zoom limits and does not undo the new spacing with a proportional camera retreat', () => {
  for (const [w,h] of [[1440,900],[1366,768],[640,360],[390,844],[320,568],[768,1024],[360,960]]) {
    const { distance, bearing, offset } = overviewFraming(w, h);
    assert.ok(distance <= MAX_ORBIT_DISTANCE && distance > 0);
    assert.ok([...bearing, ...offset].every(Number.isFinite));
  }
  assert.ok(overviewFraming(1440, 900).distance < 1.06 * 913.49);
});
