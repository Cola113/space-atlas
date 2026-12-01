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
  formatOrbitDistanceKm,
  formatOrbitMarkerInfo,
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

test('all 8 major planets show physical apsides while ultra-circular moons stay clean and retrograde inclination stays true', async () => {
  const provider = localPhysics();
  await provider.ensure(new Date('2026-01-01T00:00:00Z'), ['enceladus', 'miranda', 'triton', 'pluto', 'ceres', 'phobos'], { prefetch: false });
  const { objects } = createTrackedScene();
  for (const body of objects.values()) if (body.orbitLine) body.orbitLine.visible = true;
  updateDisplayState(objects, provider.frame(new Date('2026-01-01T00:00:00Z')), { visibleOnly: false });

  for (const id of ['mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune']) {
    const track = objects.get(id).orbitTrack;
    assert.equal(track.hasApsides, true, `${id} should display perihelion/aphelion`);
    assert.ok(track.periapsisKm > 0 && track.apoapsisKm > track.periapsisKm, `${id} physical apsides must be ordered`);
  }

  // Earth physical perihelion (~1.471亿 km) and aphelion (~1.521亿 km)
  const earth = objects.get('earth');
  assert.ok(Math.abs(earth.orbitTrack.periapsisKm / 1e8 - 1.471) < 0.02);
  assert.ok(Math.abs(earth.orbitTrack.apoapsisKm / 1e8 - 1.521) < 0.02);
  assert.equal(earth.orbitTrack.hasNodes, false, 'Earth defines the ecliptic and should have no ecliptic nodes');

  // Triton is nearly circular (e ~ 0.000016) and retrograde (~157 deg inclination to Neptune equator)
  const triton = objects.get('triton');
  assert.equal(triton.orbitTrack.hasApsides, false, 'Ultra-circular Triton should not show unstable apsides');
  assert.equal(triton.orbitTrack.hasNodes, true, 'Inclined Triton should display ascending/descending nodes');
  assert.ok(triton.orbitTrack.trueInclinationDeg > 150 && triton.orbitTrack.trueInclinationDeg < 165,
    `Expected true retrograde inclination ~157 deg for Triton, got ${triton.orbitTrack.trueInclinationDeg}`);

  // Formatter check for Sun, Moon, and retrograde Triton
  assert.equal(formatOrbitDistanceKm(46_000_000), '4,600 万 km');
  assert.equal(formatOrbitDistanceKm(147_100_000), '1.47 亿 km');
  assert.equal(formatOrbitDistanceKm(363_000), '36.3 万 km');
  const earthPeri = formatOrbitMarkerInfo(earth, 'periapsis');
  assert.equal(earthPeri.title, '地球 · 近日点');
  assert.ok(earthPeri.detail.includes('1.47 亿 km'));

  const moonPeri = formatOrbitMarkerInfo(objects.get('moon'), 'periapsis', earth);
  assert.equal(moonPeri.title, '月球 · 近地点');
  const tritonNode = formatOrbitMarkerInfo(triton, 'ascNode', objects.get('neptune'));
  assert.equal(tritonNode.title, '海卫一 · 升交点');
  assert.ok(tritonNode.detail.includes('逆行'));

  provider.dispose();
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

  assert.equal(earth.orbitTrack.hasGeometry, true);
  assert.equal(eris.orbitTrack.hasGeometry, true);
  assert.equal(titan.orbitTrack.hasGeometry, false);
  assert.equal(titan.guideDirty, true);

  assert.equal(eris.orbitTrack.hasApsides, true);
  assert.equal(eris.orbitTrack.hasNodes, true);
  assert.ok(eris.orbitTrack.uniforms.uInclined.value > 0.9);
  assert.ok(Math.abs(eris.orbitTrack.ascNodeLocal.y) < 1e-4, 'Eris ascending node must lie on ecliptic plane');
  assert.ok(Math.abs(eris.orbitTrack.descNodeLocal.y) < 1e-4, 'Eris descending node must lie on ecliptic plane');
  assert.ok(eris.orbitTrack.periapsisLocal.length() < eris.orbitTrack.apoapsisLocal.length());

  const posArr = eris.orbitTrack.geometry.attributes.position.array;
  assert.equal(posArr, posArrayBefore, 'updateEllipse must write in-place without reallocating typed arrays');
  const lastBase = eris.orbitTrack.segments * 6;
  assert.ok(Math.hypot(posArr[0] - posArr[lastBase], posArr[1] - posArr[lastBase + 1], posArr[2] - posArr[lastBase + 2]) < 1e-5);

  titan.orbitLine.visible = true;
  triton.orbitLine.visible = true;
  syncVisibleOrbitGuides(objects, frame1);
  assert.equal(titan.orbitTrack.hasGeometry, true);
  assert.equal(triton.orbitTrack.hasGeometry, true);

  const earthPhase1 = earth.orbitTrack.uniforms.uBodyPhase.value;
  const tritonPhase1 = triton.orbitTrack.uniforms.uBodyPhase.value;
  const frame2 = provider.frame(new Date('2026-01-01T06:00:00Z'));
  updateDisplayState(objects, frame2, { visibleOnly: true });
  const deltaWrap = (a, b) => ((b - a) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
  const dEarth = deltaWrap(earthPhase1, earth.orbitTrack.uniforms.uBodyPhase.value);
  const dTriton = deltaWrap(tritonPhase1, triton.orbitTrack.uniforms.uBodyPhase.value);
  assert.ok(dEarth > 0 && dEarth < 0.1, `Expected small positive prograde phase step for Earth, got ${dEarth}`);
  assert.ok(dTriton > 0 && dTriton < 0.5, `Expected small positive wake phase step for retrograde Triton, got ${dTriton}`);

  const markers = createOrbitMarkers(shared);
  markers.update(eris, 0.9, 'periapsis');
  assert.equal(markers.object.visible, true);
  assert.ok(markers.object.geometry.attributes.aScale.array[0] > 1.4, 'Hovered marker should enlarge');
  assert.equal(markers.object.geometry.attributes.aScale.array[1], 1);
  markers.update(null, 0);
  assert.equal(markers.object.visible, false);
  markers.dispose();

  setOrbitResolution(shared, 800, 600, 1.5);
  assert.equal(shared.uResolution.value.x, 1200);
  assert.equal(shared.uResolution.value.y, 900);
  assert.equal(shared.uPixelRatio.value, 1.5);

  provider.dispose();
});

test('pickOrbit respects the ~3/4 visible arc when idle, full 360 deg when highlighted, and markers pick accurately', async () => {
  const provider = localPhysics();
  await provider.ensure(new Date('2026-01-01T00:00:00Z'), ['enceladus', 'miranda', 'triton', 'pluto', 'ceres', 'phobos'], { prefetch: false });
  const { shared, objects } = createTrackedScene();
  // Keep only Mercury visible so neighboring orbits cannot interfere with leading-gap assertions
  for (const b of objects.values()) if (b.orbitLine) b.orbitLine.visible = b.id === 'mercury';
  updateDisplayState(objects, provider.frame(new Date('2026-01-01T00:00:00Z')), { visibleOnly: false });

  const camera = new THREE.PerspectiveCamera(42, 1280 / 720, 0.025, 2400);
  camera.position.set(0, 60, 75);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  camera.updateProjectionMatrix();

  const mercury = objects.get('mercury');
  const track = mercury.orbitTrack;
  const segs = track.segments;
  const bodyPhase = track.uniforms.uBodyPhase.value;

  const projectAtPhase = (phase) => {
    const norm = ((phase % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    const idx = Math.floor((norm / (Math.PI * 2)) * segs) % segs;
    const pt = new THREE.Vector3(
      track.samplePoints[idx * 3],
      track.samplePoints[idx * 3 + 1],
      track.samplePoints[idx * 3 + 2],
    ).add(mercury.orbitLine.position);
    const ndc = pt.project(camera);
    return { x: (ndc.x + 1) * 640, y: (1 - ndc.y) * 360 };
  };

  // Point 20% orbit BEHIND Mercury is in the visible trailing arc -> must hit when idle.
  const behindPt = projectAtPhase(bodyPhase - 0.20 * Math.PI * 2);
  const hitBehind = pickOrbit(behindPt.x, behindPt.y, 1280, 720, camera, objects, { maxDistancePx: 8.5 });
  assert.equal(hitBehind?.id, 'mercury');

  // Point 12% orbit AHEAD of Mercury is in the hidden ~1/4 leading gap -> must miss when idle.
  const aheadPt = projectAtPhase(bodyPhase + 0.12 * Math.PI * 2);
  const missAhead = pickOrbit(aheadPt.x, aheadPt.y, 1280, 720, camera, objects, { maxDistancePx: 8.5 });
  assert.equal(missAhead, null, 'Hidden leading gap ahead of an idle body should not trigger pickOrbit');

  // Once highlighted, full 360° orbit completes -> ahead point becomes pickable!
  track.highlightCurrent = 0.8;
  const hitAheadHighlighted = pickOrbit(aheadPt.x, aheadPt.y, 1280, 720, camera, objects, { maxDistancePx: 8.5 });
  assert.equal(hitAheadHighlighted?.id, 'mercury');

  // Marker picking accurately hits Mercury's perihelion dot in screen space.
  const markers = createOrbitMarkers(shared);
  markers.update(mercury, 0.9);
  const periNdc = track.periapsisLocal.clone().add(mercury.orbitLine.position).project(camera);
  const periX = (periNdc.x + 1) * 640;
  const periY = (1 - periNdc.y) * 360;
  const markerHit = markers.pick(periX + 4, periY - 3, 1280, 720, camera, { maxDistancePx: 13.5 });
  assert.equal(markerHit?.bodyId, 'mercury');
  assert.equal(markerHit?.kind, 'periapsis');
  markers.dispose();

  provider.dispose();
});
