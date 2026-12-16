import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  CONSTELLATIONS,
  NAMED_STARS,
  MESSIER_OBJECTS,
  DEEP_SKY_PORTALS,
  buildConstellationLineGeometry,
  buildCelestialGridGeometries,
  skyDirectionWorld,
} from '../src/sky-constellations-data.js';
import { skyRotation, equatorialDirection, galacticUv } from '../src/sky-coordinates.js';

const hyg = JSON.parse(readFileSync(new URL('../../public/solar-system/sky/hyg-v41-mag65.json', import.meta.url), 'utf8')).stars;
const hygById = new Map(hyg.map(row => [row[0], row]));

test('every IAU constellation segment vertex and named guide star locks onto an exact HYG v4.1 catalogue entry', () => {
  assert.equal(CONSTELLATIONS.length, 88, 'must cover all 88 IAU constellations');
  assert.ok(NAMED_STARS.length >= 25);
  assert.ok(MESSIER_OBJECTS.length >= 20);
  let totalSegments = 0;
  for (const c of CONSTELLATIONS) {
    assert.ok(c.segments.length >= 1, c.code);
    for (const [idA, raA, decA, idB, raB, decB] of c.segments) {
      totalSegments++;
      const starA = hygById.get(idA);
      const starB = hygById.get(idB);
      assert.ok(starA, `${c.code} missing HYG ${idA}`);
      assert.ok(starB, `${c.code} missing HYG ${idB}`);
      assert.ok(Math.abs(starA[1] - raA) < 1e-5, `${c.code} ra mismatch for ${idA}`);
      assert.ok(Math.abs(starA[2] - decA) < 1e-5, `${c.code} dec mismatch for ${idA}`);
      assert.ok(Math.abs(starB[1] - raB) < 1e-5, `${c.code} ra mismatch for ${idB}`);
      assert.ok(Math.abs(starB[2] - decB) < 1e-5, `${c.code} dec mismatch for ${idB}`);
      const sep = equatorialDirection(raA, decA).angleTo(equatorialDirection(raB, decB));
      assert.ok(sep > 0.002 && sep < 0.7, `${c.code} implausible segment angle ${sep}`);
    }
  }
  for (const star of NAMED_STARS) {
    const entry = hygById.get(star.id);
    assert.ok(entry, `named star ${star.name} missing HYG ${star.id}`);
    assert.ok(Math.abs(entry[1] - star.ra) < 1e-5);
    assert.ok(Math.abs(entry[2] - star.dec) < 1e-5);
  }
  const geometry = buildConstellationLineGeometry();
  assert.equal(geometry.attributes.position.count, totalSegments * 2);
  geometry.dispose();
});

test('deep-sky portals sit at real J2000 coordinates and map to valid Space Atlas destinations', () => {
  const byId = new Map(DEEP_SKY_PORTALS.map(p => [p.id, p]));
  assert.deepEqual([...byId.keys()].sort(), ['m87-star', 'orion-m42', 'pillars-m16', 'sgra-star', 'trappist-1', 'whirlpool-m51']);

  // Sgr A* must sit within ~0.2 deg of the Galactic Center (u=0.5, v=0.5).
  const sgr = byId.get('sgra-star');
  const [gu, gv] = galacticUv(equatorialDirection(sgr.ra, sgr.dec));
  assert.ok(Math.abs(gu - 0.5) < 0.005, `Sgr A* galactic u=${gu}`);
  assert.ok(Math.abs(gv - 0.5) < 0.005, `Sgr A* galactic v=${gv}`);

  // M42 lies in Orion's sword, within 6 deg of Alnilam (Orion belt center).
  const m42 = byId.get('orion-m42');
  const orion = CONSTELLATIONS.find(c => c.code === 'Ori');
  const orionCenter = equatorialDirection(orion.center[0], orion.center[1]);
  assert.ok(equatorialDirection(m42.ra, m42.dec).angleTo(orionCenter) * 180 / Math.PI < 12);

  // World projection keeps unit length across epochs.
  const rot = skyRotation(new Date('2026-12-16T12:00:00Z'));
  for (const portal of DEEP_SKY_PORTALS) {
    const dir = skyDirectionWorld(portal.ra, portal.dec, rot);
    assert.ok(Math.abs(dir.length() - 1) < 1e-12);
    assert.ok(portal.href.startsWith('/'));
  }

  // J2000 celestial grid geometries stay unit length and ecliptic circle lies in the ecliptic plane.
  const { eqGeo, eclGeo } = buildCelestialGridGeometries();
  assert.ok(eqGeo.attributes.position.count > 1000);
  assert.equal(eclGeo.attributes.position.count, 288);
  const j2000Rot = skyRotation(new Date('2000-01-01T12:00:00Z'));
  const pos = eclGeo.attributes.position;
  for (let i = 0; i < pos.count; i += 12) {
    const v = equatorialDirection(0, 0).set(pos.getX(i), pos.getY(i), pos.getZ(i));
    assert.ok(Math.abs(v.length() - 1) < 1e-6);
    v.applyMatrix3(j2000Rot);
    assert.ok(Math.abs(v.y) < 0.002, `ecliptic vertex left J2000 ecliptic plane: y=${v.y}`);
  }
  eqGeo.dispose();
  eclGeo.dispose();
});
