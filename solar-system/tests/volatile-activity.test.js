import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bodies } from '../src/data.js';
import { physicalDefinitions, sourceFor } from '../src/physics/definitions.js';
import { meanMotion } from '../src/physics/mean-motion.js';
import { physicalTime } from '../src/physics/time.js';
import { dockCatalogFor, catalogSections, matchesCatalog, systemMembers } from '../src/catalog.js';
import { landableBodyIds } from '../src/surface/sites.js';
import { candidatePlumeStage, createVolatileScatter, EUROPA_PLUME, occatorHazeStrength, OCCATOR } from '../src/volatile-activity.js';
import { landmarks } from '../src/landmarks.js';

test('MK2 is an unlandable catalogue moon with a qualified physical model', () => {
  const mk2 = bodies.find(body => body.id === 'mk2');
  const primary = bodies.find(body => body.id === 'makemake');
  assert.deepEqual(systemMembers('makemake').map(body => body.id), ['makemake', 'mk2']);
  assert.deepEqual(catalogSections.find(section => section.id === 'moons-makemake').items.map(body => body.id), ['mk2']);
  assert.equal(dockCatalogFor(primary), 'system:makemake');
  assert.equal(dockCatalogFor(mk2), 'system:makemake');
  assert.ok(matchesCatalog(mk2, { query: 'MK2', type: 'moons', system: 'makemake' }));
  assert.ok(matchesCatalog(mk2, { query: 'S/2015 (136472) 1' }));
  assert.ok(!landableBodyIds.includes(mk2.id));
  const { radius, orbit } = physicalDefinitions.bodies.mk2;
  assert.equal(radius.value, 87.5);
  assert.equal(radius.estimated, true);
  assert.match(sourceFor(radius.source).reference, /Parker/);
  assert.equal(orbit.a.value, 22250);
  assert.equal(orbit.periodDays, 18.023);
  assert.match(orbit.validity, /初步.*仍有歧义.*不作位置/);
  const time = physicalTime(new Date('2015-04-27T13:46:00Z'));
  const start = meanMotion('mk2', time);
  const quarter = meanMotion('mk2', { ...time, tdbDays: time.tdbDays + orbit.periodDays / 4 });
  assert.equal(start.approximate, true);
  assert.ok(Math.abs(start.relativeKm.length() - 22250) < 1e-8);
  assert.ok(Math.abs(start.relativeKm.angleTo(quarter.relativeKm) - Math.PI / 2) < 1e-11);
});

test('Occator haze is dark below the horizon, continuous and bounded in daylight', () => {
  assert.equal(occatorHazeStrength(-0.25), 0);
  assert.equal(occatorHazeStrength(0), 0);
  const dawn = occatorHazeStrength(Math.sin(Math.PI / 18));
  assert.ok(dawn > 0.49 && dawn < 0.52);
  assert.equal(occatorHazeStrength(Math.sin(Math.PI / 9)), 1);
  assert.equal(occatorHazeStrength(1, false), 0);
  assert.equal(occatorHazeStrength(NaN), 0);
  assert.match(OCCATOR.text, /后续.*未复现.*Herschel.*未确定/);
  assert.equal(landmarks.ceres.find(point => point.id === 'occator').text, OCCATOR.text);
});

test('Europa shows a finite candidate demonstration and discloses the non-detections', () => {
  assert.match(EUROPA_PLUME.text, /JWST 2023.*未检出.*哈勃.*候选.*重分析.*仍待确认/);
  assert.ok(landmarks.europa.some(item => item.dynamic === 'europa-plumes'));
  assert.deepEqual(candidatePlumeStage(-0.1), { height: 0, strength: 0 });
  assert.deepEqual(candidatePlumeStage(1), { height: 0, strength: 0 });
  assert.deepEqual(candidatePlumeStage(0.32, false), { height: 0, strength: 0 });
  assert.ok(candidatePlumeStage(0.30).height > candidatePlumeStage(0.10).height);
  assert.ok(candidatePlumeStage(0.70).strength < candidatePlumeStage(0.35).strength);
  assert.equal(EUROPA_PLUME.heightKm, 200);
});

test('volatile volumes keep ordinary depth testing and go invisible at zero strength', () => {
  for (const type of ['mist', 'jet']) {
    const scatter = createVolatileScatter(type);
    assert.equal(scatter.mesh.visible, false);
    assert.equal(scatter.mesh.material.transparent, true);
    assert.equal(scatter.mesh.material.depthTest, true);
    assert.equal(scatter.mesh.material.depthWrite, false);
    scatter.update({ strength: 0.3, time: 15, sun: scatter.mesh.position.clone().set(0, 1, 0) });
    assert.equal(scatter.mesh.visible, true);
    assert.equal(scatter.mesh.material.uniforms.uTime.value, 15);
    scatter.update({ strength: 0, time: 17, sun: scatter.mesh.position.clone().set(0, 1, 0) });
    assert.equal(scatter.mesh.visible, false);
    scatter.mesh.geometry.dispose();
    scatter.mesh.material.dispose();
  }
});
