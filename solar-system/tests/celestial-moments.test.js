import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { bodies } from '../src/data.js';
import { eclipseGeometry } from '../src/ambient/eclipses.js';
import { physicalData } from '../src/physical-scale.js';
import { updateDisplayState } from '../src/orbits.js';
import { createBodyGeometry } from '../src/body-geometry.js';
import { computeMoonTransit, physicalAxes, physicalGeometryRotation } from '../src/moon-transits.js';
import { geographicNormal, mirrorStrength } from '../src/titan-glint.js';
import { resolveLandingSite, surfaceFrame, horizonAngles, sunHiddenByParent } from '../src/surface/geometry.js';
import { evaluateSunspots } from '../src/solar-sunspots.js';
import {
  MOMENT_GROUPS,
  CELESTIAL_MOMENTS,
  momentById,
  pickRandomMoment,
  computeMomentCameraOffset,
  findNextJupiterShadowTransit,
} from '../src/celestial-moments.js';
import { localPhysics, prepareSurfaceTests } from './physical-fixture.js';

before(prepareSurfaceTests);

function mockObjects(ids) {
  return new Map(bodies.filter((b) => ids.includes(b.id)).map((b) => {
    const root = new THREE.Group();
    const tilted = new THREE.Group();
    const mesh = new THREE.Mesh(createBodyGeometry(b, new THREE.SphereGeometry(1, 24, 16)), new THREE.MeshStandardMaterial());
    root.add(tilted);
    tilted.add(mesh);
    mesh.scale.setScalar(b.radius);
    return [b.id, { ...b, root, tilted, mesh, orbitCenter: new THREE.Vector3() }];
  }));
}

test('curated celestial moments have valid metadata, categories, targets, and dates inside 1900-2100', () => {
  const seen = new Set();
  const bodyIds = new Set(bodies.map((b) => b.id));
  const groupIds = new Set(MOMENT_GROUPS.map((g) => g.id));
  const groupCounts = new Map(MOMENT_GROUPS.map((g) => [g.id, 0]));
  assert.ok(CELESTIAL_MOMENTS.length >= 24);
  for (const m of CELESTIAL_MOMENTS) {
    assert.ok(!seen.has(m.id), `duplicate moment id ${m.id}`);
    seen.add(m.id);
    assert.equal(momentById(m.id), m);
    assert.ok(groupIds.has(m.group), `unknown moment group ${m.group} for ${m.id}`);
    groupCounts.set(m.group, groupCounts.get(m.group) + 1);
    assert.ok(bodyIds.has(m.bodyId), `unknown bodyId ${m.bodyId}`);
    const year = new Date(m.date).getUTCFullYear();
    assert.ok(year >= 1900 && year <= 2100, `moment ${m.id} date out of ephemeris range: ${m.date}`);
    assert.ok(m.provenance && m.summary && m.title && m.meta && m.brief);
    assert.ok(m.brief.length <= 26, `moment ${m.id} brief too verbose (${m.brief.length}): ${m.brief}`);
    if (m.category === 'surface') {
      const site = resolveLandingSite(m.siteId);
      assert.ok(site && site.id === m.bodyId, `invalid surface site ${m.siteId} for ${m.id}`);
    }
  }
  for (const [group, count] of groupCounts) {
    assert.ok(count >= 4, `expected >=4 moments in group ${group}, got ${count}`);
  }
});

test('orbital moments verify real shadow transits, Titan specular glint alignment, and sunspot framing', async () => {
  const provider = localPhysics();
  try {
    // 1. Io shadow transit on Jupiter
    const ioMoment = momentById('io-shadow-transit');
    const ioFrame = provider.frame(new Date(ioMoment.date));
    const ioShadow = computeMoonTransit({
      sunPositionKm: ioFrame.bodies.get('sun').positionKm,
      parentPositionKm: ioFrame.bodies.get('jupiter').positionKm,
      moonPositionKm: ioFrame.bodies.get('io').positionKm,
      parentAxesKm: physicalAxes('jupiter'),
      parentRotation: physicalGeometryRotation(ioFrame.bodies.get('jupiter').orientation),
      moonRadiusKm: physicalData.io.radiusKm,
      sunRadiusKm: physicalData.sun.radiusKm,
    });
    assert.ok(ioShadow && ioShadow.shadowDiameterKm > 2900 && ioShadow.shadowDiameterKm < 3150);

    // 2. Titan shadow transit on Saturn (SAT441)
    const titanTransit = momentById('titan-shadow-transit');
    await provider.ensure(new Date(titanTransit.date), ['titan'], { prefetch: false });
    const satFrame = provider.frame(new Date(titanTransit.date));
    const titanShadow = computeMoonTransit({
      sunPositionKm: satFrame.bodies.get('sun').positionKm,
      parentPositionKm: satFrame.bodies.get('saturn').positionKm,
      moonPositionKm: satFrame.bodies.get('titan').positionKm,
      parentAxesKm: physicalAxes('saturn'),
      parentRotation: physicalGeometryRotation(satFrame.bodies.get('saturn').orientation),
      moonRadiusKm: physicalData.titan.radiusKm,
      sunRadiusKm: physicalData.sun.radiusKm,
    });
    assert.ok(titanShadow && titanShadow.shadowDiameterKm > 3800 && titanShadow.shadowDiameterKm < 4200);

    // 2b. Triton shadow transit on Neptune (NEP098) + non-occulting camera offset
    const tritonTransit = momentById('triton-shadow-transit');
    await provider.ensure(new Date(tritonTransit.date), ['triton'], { prefetch: false });
    const nepFrame = provider.frame(new Date(tritonTransit.date));
    const tritonShadow = computeMoonTransit({
      sunPositionKm: nepFrame.bodies.get('sun').positionKm,
      parentPositionKm: nepFrame.bodies.get('neptune').positionKm,
      moonPositionKm: nepFrame.bodies.get('triton').positionKm,
      parentAxesKm: physicalAxes('neptune'),
      parentRotation: physicalGeometryRotation(nepFrame.bodies.get('neptune').orientation),
      moonRadiusKm: physicalData.triton.radiusKm,
      sunRadiusKm: physicalData.sun.radiusKm,
    });
    assert.ok(tritonShadow && tritonShadow.shadowDiameterKm > 2550 && tritonShadow.shadowDiameterKm < 2650);
    const nepObjs = mockObjects(['sun', 'neptune', 'triton']);
    updateDisplayState(nepObjs, nepFrame, { guides: false });
    const nepOffset = computeMomentCameraOffset({ moment: tritonTransit, body: nepObjs.get('neptune'), frame: nepFrame, baseDistance: 8 });
    assert.ok(nepOffset && Math.abs(nepOffset.length() - 8 * 0.80) < 1e-6);
    const nepSun = nepObjs.get('neptune').sunDirection.clone().normalize();
    const sepDeg = THREE.MathUtils.radToDeg(nepOffset.clone().normalize().angleTo(nepSun));
    assert.ok(sepDeg > 1.0 && sepDeg < 3.0, `expected 1-3 deg Triton parallax separation, got ${sepDeg}`);

    // 3. Titan sea glint exact mirror camera direction (finite-distance ray from surface point to camera)
    const glintMoment = momentById('titan-sea-glint');
    await provider.ensure(new Date(glintMoment.date), ['titan'], { prefetch: false });
    const glintFrame = provider.frame(new Date(glintMoment.date));
    const objs = mockObjects(['sun', 'saturn', 'titan']);
    updateDisplayState(objs, glintFrame, { guides: false });
    const titan = objs.get('titan');
    const offset = computeMomentCameraOffset({ moment: glintMoment, body: titan, frame: glintFrame, baseDistance: 5 });
    assert.ok(offset && offset.length() > 0);
    titan.mesh.updateWorldMatrix(true, false);
    const localNormal = geographicNormal(glintMoment.glintTarget.latitude, glintMoment.glintTarget.longitude);
    const normalWorld = localNormal.clone().transformDirection(titan.mesh.matrixWorld).normalize();
    const surfaceWorld = localNormal.clone().applyMatrix4(titan.mesh.matrixWorld);
    const cameraWorld = titan.root.position.clone().add(offset);
    const viewRay = cameraWorld.sub(surfaceWorld).normalize();
    const strength = mirrorStrength(titan.sunDirection, normalWorld, viewRay, 1);
    assert.ok(strength > 0.9999, `expected peak finite-distance Titan glint alignment, got ${strength}`);

    // 4. Sun differential spots moment
    const sunMoment = momentById('sun-differential-spots');
    assert.ok(evaluateSunspots(sunMoment.date).length >= 4);
    const sunObjs = mockObjects(['sun']);
    const sunFrame = provider.frame(new Date(sunMoment.date));
    updateDisplayState(sunObjs, sunFrame, { guides: false });
    const sunOffset = computeMomentCameraOffset({ moment: sunMoment, body: sunObjs.get('sun'), frame: sunFrame, baseDistance: 15 });
    assert.ok(sunOffset && Math.abs(sunOffset.length() - 15 * 0.86) < 1e-6);

    // 5. Jupiter double shadow transit (Io + Europa) and Ganymede solo central transit
    const doubleMoment = momentById('jupiter-double-transit');
    const doubleFrame = provider.frame(new Date(doubleMoment.date));
    const jupAxes = physicalAxes('jupiter');
    const jupRot = physicalGeometryRotation(doubleFrame.bodies.get('jupiter').orientation);
    const ioDouble = computeMoonTransit({
      sunPositionKm: doubleFrame.bodies.get('sun').positionKm,
      parentPositionKm: doubleFrame.bodies.get('jupiter').positionKm,
      moonPositionKm: doubleFrame.bodies.get('io').positionKm,
      parentAxesKm: jupAxes,
      parentRotation: jupRot,
      moonRadiusKm: physicalData.io.radiusKm,
      sunRadiusKm: physicalData.sun.radiusKm,
    });
    const euDouble = computeMoonTransit({
      sunPositionKm: doubleFrame.bodies.get('sun').positionKm,
      parentPositionKm: doubleFrame.bodies.get('jupiter').positionKm,
      moonPositionKm: doubleFrame.bodies.get('europa').positionKm,
      parentAxesKm: jupAxes,
      parentRotation: jupRot,
      moonRadiusKm: physicalData.europa.radiusKm,
      sunRadiusKm: physicalData.sun.radiusKm,
    });
    assert.ok(ioDouble && ioDouble.shadowDiameterKm > 2900 && euDouble && euDouble.shadowDiameterKm > 1950);
    assert.ok(ioDouble.hitLocalKm.distanceTo(euDouble.hitLocalKm) > 10000);
    const jupObjs = mockObjects(['sun', 'jupiter', 'io', 'europa']);
    updateDisplayState(jupObjs, doubleFrame, { guides: false });
    const doubleOffset = computeMomentCameraOffset({ moment: doubleMoment, body: jupObjs.get('jupiter'), frame: doubleFrame, baseDistance: 10 });
    assert.ok(doubleOffset && Math.abs(doubleOffset.length() - 10 * 0.80) < 1e-6);

    const ganyMoment = momentById('ganymede-shadow-transit');
    const ganyFrame = provider.frame(new Date(ganyMoment.date));
    const ganyShadow = computeMoonTransit({
      sunPositionKm: ganyFrame.bodies.get('sun').positionKm,
      parentPositionKm: ganyFrame.bodies.get('jupiter').positionKm,
      moonPositionKm: ganyFrame.bodies.get('ganymede').positionKm,
      parentAxesKm: jupAxes,
      parentRotation: physicalGeometryRotation(ganyFrame.bodies.get('jupiter').orientation),
      moonRadiusKm: physicalData.ganymede.radiusKm,
      sunRadiusKm: physicalData.sun.radiusKm,
    });
    assert.ok(ganyShadow && ganyShadow.shadowDiameterKm > 3400 && ganyShadow.shadowDiameterKm < 3700);

    // 6. Extended orbital framing modes: Saturn hexagon, Uranus 98 deg rings, Enceladus plume, Earth night lights
    for (const [id, needed] of [
      ['saturn-north-hexagon', ['sun', 'saturn']],
      ['uranus-tilted-rings', ['sun', 'uranus']],
      ['enceladus-south-plume', ['sun', 'saturn', 'enceladus']],
      ['earth-night-lights', ['sun', 'earth']],
    ]) {
      const m = momentById(id);
      await provider.ensure(new Date(m.date), needed, { prefetch: false });
      const f = provider.frame(new Date(m.date));
      const o = mockObjects(needed);
      updateDisplayState(o, f, { guides: false });
      const off = computeMomentCameraOffset({ moment: m, body: o.get(m.bodyId), frame: f, baseDistance: 10 });
      assert.ok(off && Number.isFinite(off.length()) && off.length() > 5, `invalid offset for ${id}`);
    }
  } finally {
    provider.dispose();
  }
});

test('surface moments verify real Phobos daylight/Mars sky and Miranda 2085 summer sun', async () => {
  const provider = localPhysics();
  try {
    const phobosMoment = momentById('phobos-mars-sky');
    await provider.ensure(new Date(phobosMoment.date), ['phobos', 'mars'], { prefetch: false });
    const phobosSite = resolveLandingSite(phobosMoment.siteId);
    const phobosFrame = surfaceFrame(phobosSite, new Date(phobosMoment.date), provider);
    assert.equal(sunHiddenByParent(phobosFrame, phobosSite), false);
    assert.ok(horizonAngles(phobosFrame.targets.Mars.direction).altitude > 35);
    assert.ok(THREE.MathUtils.radToDeg(phobosFrame.targets.Mars.angularDiameter) > 40);

    const mirandaMoment = momentById('miranda-summer-2085');
    await provider.ensure(new Date(mirandaMoment.date), ['miranda', 'uranus'], { prefetch: false });
    const mirandaSite = resolveLandingSite(mirandaMoment.siteId);
    let maxAlt = -90;
    for (let h = 0; h < 36; h += 2) {
      const f = surfaceFrame(mirandaSite, new Date(Date.parse(mirandaMoment.date) + h * 3600000), provider);
      maxAlt = Math.max(maxAlt, horizonAngles(f.targets.Sun.direction).altitude);
    }
    assert.ok(maxAlt > 65, `expected high summer Sun on Miranda in 2085, maxAlt=${maxAlt}`);

    const tritonMoment = momentById('triton-neptune-sky');
    await provider.ensure(new Date(tritonMoment.date), ['triton', 'neptune'], { prefetch: false });
    const tritonFrame = surfaceFrame(resolveLandingSite(tritonMoment.siteId), new Date(tritonMoment.date), provider);
    assert.ok(horizonAngles(tritonFrame.targets.Neptune.direction).altitude > 28);
    assert.ok(horizonAngles(tritonFrame.targets.Sun.direction).altitude > 10);

    const iapetusMoment = momentById('iapetus-open-rings');
    await provider.ensure(new Date(iapetusMoment.date), ['iapetus', 'saturn'], { prefetch: false });
    const iapetusFrame = surfaceFrame(resolveLandingSite(iapetusMoment.siteId), new Date(iapetusMoment.date), provider);
    assert.ok(horizonAngles(iapetusFrame.targets.Saturn.direction).altitude > 27);
    assert.ok(horizonAngles(iapetusFrame.targets.Sun.direction).altitude > 15);

    // Verify all additional curated surface moments are genuinely sunlit and non-eclipsed.
    for (const id of [
      'moon-chang-e-4', 'mars-curiosity', 'mars-blue-twilight', 'mercury-pole-horizon', 'venus-venera13',
      'io-subjovian-sky', 'europa-subjovian-sky', 'enceladus-south-surface',
      'titan-huygens-surface', 'charon-pluto-sky',
    ]) {
      const m = momentById(id);
      const site = resolveLandingSite(m.siteId);
      await provider.ensure(new Date(m.date), [site.id, site.parent.toLowerCase()], { prefetch: false });
      const f = surfaceFrame(site, new Date(m.date), provider);
      assert.equal(sunHiddenByParent(f, site), false, `${id} should not be eclipsed by parent`);
      const sunAlt = horizonAngles(f.targets.Sun.direction).altitude;
      assert.ok(sunAlt > 1.5, `${id} expected sunlit sky, got sunAlt=${sunAlt}`);
      if (id === 'mars-blue-twilight') {
        assert.ok(sunAlt < 3.0, `mars-blue-twilight must sit in the low-altitude blue sunrise window, got ${sunAlt}`);
      }
    }
  } finally {
    provider.dispose();
  }
});

test('pickRandomMoment chooses valid entries across all/filtered tabs and avoids consecutive repeats', () => {
  const first = pickRandomMoment({ group: 'all', random: () => 0 });
  assert.equal(first, CELESTIAL_MOMENTS[0]);
  const last = pickRandomMoment({ group: 'all', random: () => 0.999999 });
  assert.equal(last, CELESTIAL_MOMENTS[CELESTIAL_MOMENTS.length - 1]);
  const nonRepeat = pickRandomMoment({ group: 'all', excludeId: first.id, random: () => 0 });
  assert.ok(nonRepeat && nonRepeat.id !== first.id);
  for (const g of MOMENT_GROUPS) {
    const picked = pickRandomMoment({ group: g.id, random: () => 0.5 });
    assert.ok(picked && picked.group === g.id, `expected group ${g.id}, got ${picked?.group}`);
  }
});

test('live Jupiter shadow transit finder locates a real upcoming transit from any date', () => {
  const provider = localPhysics();
  try {
    for (const startIso of ['2026-01-01T00:00:00Z', '2026-06-01T00:00:00Z']) {
      const startMs = Date.parse(startIso);
      const found = findNextJupiterShadowTransit(startMs, provider);
      assert.ok(found, `failed to find Jupiter shadow transit after ${startIso}`);
      assert.ok(Date.parse(found.date) > startMs, 'found transit must lie strictly after start date');
      assert.equal(found.bodyId, 'jupiter');
      assert.ok(found.incidence > 0.65 && found.umbraKm > 1000);
      // Independently verify the returned date actually casts a shadow.
      const frame = provider.frame(new Date(found.date));
      const shadow = computeMoonTransit({
        sunPositionKm: frame.bodies.get('sun').positionKm,
        parentPositionKm: frame.bodies.get('jupiter').positionKm,
        moonPositionKm: frame.bodies.get(found.transitMoon).positionKm,
        parentAxesKm: physicalAxes('jupiter'),
        parentRotation: physicalGeometryRotation(frame.bodies.get('jupiter').orientation),
        moonRadiusKm: physicalData[found.transitMoon].radiusKm,
        sunRadiusKm: physicalData.sun.radiusKm,
      });
      assert.ok(shadow, `returned transit ${found.date} for ${found.transitMoon} did not intersect Jupiter`);
    }
  } finally {
    provider.dispose();
  }
});

test('the crescent looks from Earth and the solar eclipse opens off the Moon axis', () => {
  const provider = localPhysics();
  try {
    for (const id of ['venus-crescent', 'total-eclipse-2027']) {
      const moment = momentById(id);
      const frame = provider.frame(new Date(moment.date));
      const objects = mockObjects(['sun', 'venus', 'earth', 'moon']);
      updateDisplayState(objects, frame);
      const body = objects.get(moment.bodyId);
      const offset = computeMomentCameraOffset({ moment, body, frame, baseDistance: 1 }).normalize();
      const phase = (1 + offset.dot(body.sunDirection)) / 2;
      if (id === 'venus-crescent') {
        assert.ok(phase > 0 && phase < .1, 'thin sunlit crescent');
      } else {
        assert.ok(eclipseGeometry(frame, 'earth', 'moon')?.peak > .99);
        assert.ok(phase > .85 && phase < .97, 'oblique daylight view');
      }
    }
  } finally { provider.dispose(); }
});
