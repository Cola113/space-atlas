import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { bodies } from '../src/data.js';
import { updateDisplayState, syncVisibleOrbitGuides } from '../src/orbits.js';
import {
  createOrbitSharedUniforms,
  setOrbitResolution,
  createOrbitTrack,
  createOrbitMarkers,
  pickOrbit,
  orbitTier,
  isDashedOrbit,
  isRetrogradeOrbit,
  orbitSegmentCount,
} from '../src/orbit-renderer.js';
import { localPhysics } from './physical-fixture.js';

function createTrackedScene() {
  const shared = createOrbitSharedUniforms(1280, 720, 2);
  const objects = new Map(bodies.map((b) => {
    const root = new THREE.Group(), tilted = new THREE.Group(), mesh = new THREE.Mesh();
    root.add(tilted); tilted.add(mesh);
    const orbitTrack = b.orbit ? createOrbitTrack(b, shared) : null;
    const orbitLine = orbitTrack ? orbitTrack.mesh : null;
    if (orbitLine) orbitLine.visible = !b.parent;
    return [b.id, { ...b, root, tilted, mesh, orbitCenter: new THREE.Vector3(), orbitLine, orbitTrack }];
  }));
  return { shared, objects };
}

test('orbit tiers, dashing, retrograde flags and adaptive segments match body taxonomy', () => {
  const byId = Object.fromEntries(bodies.map((b) => [b.id, b]));
  assert.equal(orbitTier(byId.earth), 'planet');
  assert.equal(orbitTier(byId.saturn), 'planet');
  assert.equal(orbitTier(byId.pluto), 'minor');
  assert.equal(orbitTier(byId.ceres), 'minor');
  assert.equal(orbitTier(byId.titan), 'major-moon');
  assert.equal(orbitTier(byId.triton), 'major-moon');
  assert.equal(orbitTier(byId.pan), 'minor-moon');
  assert.equal(orbitTier(byId.phoebe), 'minor-moon');

  assert.equal(isDashedOrbit(byId.earth), false);
  assert.equal(isDashedOrbit(byId.pluto), true);
  assert.equal(isDashedOrbit(byId.eris), true);
  assert.equal(isDashedOrbit(byId.phoebe), true);
  assert.equal(isDashedOrbit(byId.pan), false);

  assert.equal(isRetrogradeOrbit(byId.triton), true);
  assert.equal(isRetrogradeOrbit(byId.phoebe), true);
  assert.equal(isRetrogradeOrbit(byId.titan), false);

  assert.equal(orbitSegmentCount(byId.earth), 256);
  assert.equal(orbitSegmentCount(byId.saturn), 384);
  assert.equal(orbitSegmentCount(byId.eris), 512);
  assert.equal(orbitSegmentCount(byId.nereid), 512);
});

test('Uranus major moons have strictly increasing display orbits outside the outer dust ring', () => {
  const byId = Object.fromEntries(bodies.map((b) => [b.id, b]));
  const uranusOuterRing = byId.uranus.radius * byId.uranus.rings.outer;
  const sequence = ['miranda', 'ariel', 'umbriel', 'titania', 'oberon'].map((id) => byId[id].orbit);
  assert.ok(sequence[0] > uranusOuterRing, `Miranda (${sequence[0]}) must sit outside Uranus outer ring (${uranusOuterRing})`);
  for (let i = 1; i < sequence.length; i++) {
    assert.ok(sequence[i] > sequence[i - 1] + 0.5, `Uranus moon orbits must not overlap: ${sequence.join(', ')}`);
  }
});

test('visibleOnly skips hidden orbits lazily, reuses GPU buffers, and computes nodes/apsides accurately', async () => {
  const provider = localPhysics();
  await provider.ensure(new Date('2026-01-01T00:00:00Z'), ['enceladus', 'miranda', 'triton', 'pluto', 'ceres', 'phobos'], { prefetch: false });
  const { shared, objects } = createTrackedScene();
  const frame1 = provider.frame(new Date('2026-01-01T00:00:00Z'));

  const earth = objects.get('earth');
  const eris = objects.get('eris');
  const titan = objects.get('titan');
  const triton = objects.get('triton');
  const posArrayBefore = eris.orbitTrack.geometry.attributes.position.array;

  updateDisplayState(objects, frame1, { visibleOnly: true });

  // Heliocentric orbits are visible and built; hidden satellite orbits are skipped lazily.
  assert.equal(earth.orbitTrack.hasGeometry, true);
  assert.equal(eris.orbitTrack.hasGeometry, true);
  assert.equal(titan.orbitTrack.hasGeometry, false);
  assert.equal(titan.guideDirty, true);

  // Eris is highly inclined (~44 deg) and eccentric (~0.44): both apsides and nodes must exist.
  assert.equal(eris.orbitTrack.hasApsides, true);
  assert.equal(eris.orbitTrack.hasNodes, true);
  assert.ok(eris.orbitTrack.uniforms.uInclined.value > 0.9);
  assert.ok(Math.abs(eris.orbitTrack.ascNodeLocal.y) < 1e-4, 'Eris ascending node must lie on ecliptic plane');
  assert.ok(Math.abs(eris.orbitTrack.descNodeLocal.y) < 1e-4, 'Eris descending node must lie on ecliptic plane');
  assert.ok(eris.orbitTrack.periapsisLocal.length() < eris.orbitTrack.apoapsisLocal.length());

  // Closed loop seam check: vertex 0 and vertex N match identically.
  const posArr = eris.orbitTrack.geometry.attributes.position.array;
  assert.equal(posArr, posArrayBefore, 'updateEllipse must write in-place without reallocating typed arrays');
  const lastBase = eris.orbitTrack.segments * 6;
  assert.ok(Math.hypot(posArr[0] - posArr[lastBase], posArr[1] - posArr[lastBase + 1], posArr[2] - posArr[lastBase + 2]) < 1e-5);

  // Revealing Titan and Triton hydrates them immediately via syncVisibleOrbitGuides.
  titan.orbitLine.visible = true;
  triton.orbitLine.visible = true;
  syncVisibleOrbitGuides(objects, frame1);
  assert.equal(titan.orbitTrack.hasGeometry, true);
  assert.equal(triton.orbitTrack.hasGeometry, true);

  // Phase advances positively with forward time for BOTH prograde (Earth) and retrograde (Triton),
  // guaranteeing the trailing wake always sits behind the physical velocity vector.
  const earthPhase1 = earth.orbitTrack.uniforms.uBodyPhase.value;
  const tritonPhase1 = triton.orbitTrack.uniforms.uBodyPhase.value;
  const frame2 = provider.frame(new Date('2026-01-01T06:00:00Z'));
  updateDisplayState(objects, frame2, { visibleOnly: true });
  const deltaWrap = (a, b) => ((b - a) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
  const dEarth = deltaWrap(earthPhase1, earth.orbitTrack.uniforms.uBodyPhase.value);
  const dTriton = deltaWrap(tritonPhase1, triton.orbitTrack.uniforms.uBodyPhase.value);
  assert.ok(dEarth > 0 && dEarth < 0.1, `Expected small positive prograde phase step for Earth, got ${dEarth}`);
  assert.ok(dTriton > 0 && dTriton < 0.5, `Expected small positive wake phase step for retrograde Triton, got ${dTriton}`);

  // Telemetry markers activate cleanly for Eris and hide cleanly when cleared.
  const markers = createOrbitMarkers(shared);
  markers.update(eris, 0.9);
  assert.equal(markers.object.visible, true);
  markers.update(null, 0);
  assert.equal(markers.object.visible, false);
  markers.dispose();

  // Resolution helper stores physical pixel dimensions.
  setOrbitResolution(shared, 800, 600, 1.5);
  assert.equal(shared.uResolution.value.x, 1200);
  assert.equal(shared.uResolution.value.y, 900);
  assert.equal(shared.uPixelRatio.value, 1.5);

  provider.dispose();
});

test('pickOrbit selects visible orbit arcs accurately in screen space and ignores hidden orbits', async () => {
  const provider = localPhysics();
  await provider.ensure(new Date('2026-01-01T00:00:00Z'), ['enceladus', 'miranda', 'triton', 'pluto', 'ceres', 'phobos'], { prefetch: false });
  const { objects } = createTrackedScene();
  updateDisplayState(objects, provider.frame(new Date('2026-01-01T00:00:00Z')), { visibleOnly: true });

  const camera = new THREE.PerspectiveCamera(42, 1280 / 720, 0.025, 2400);
  camera.position.set(0, 140, 210);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  camera.updateProjectionMatrix();

  // Project a known sample vertex on Earth's orbit to screen coordinates.
  const earth = objects.get('earth');
  const pts = earth.orbitTrack.samplePoints;
  const sampleIdx = 64 * 3;
  const worldPt = new THREE.Vector3(pts[sampleIdx], pts[sampleIdx + 1], pts[sampleIdx + 2]).add(earth.orbitLine.position);
  const ndc = worldPt.clone().project(camera);
  const sx = (ndc.x + 1) * 640;
  const sy = (1 - ndc.y) * 360;

  const hit = pickOrbit(sx + 2, sy - 2, 1280, 720, camera, objects, { maxDistancePx: 8.5 });
  assert.equal(hit?.id, 'earth');
  assert.ok(hit.distancePx <= 8.5);

  // Hiding Earth's orbit excludes it from picking.
  earth.orbitLine.visible = false;
  const miss = pickOrbit(sx, sy, 1280, 720, camera, objects, { maxDistancePx: 8.5 });
  assert.notEqual(miss?.id, 'earth');

  provider.dispose();
});
