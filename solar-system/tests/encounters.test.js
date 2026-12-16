import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { bodies } from '../src/data.js';
import { bodyType, matchesCatalog, systemMembers } from '../src/catalog.js';
import { physicalDefinitions } from '../src/physics/definitions.js';
import { decodeEphemeris, evaluateEphemeris } from '../src/physics/ephemeris.js';
import { systemsForBodies } from '../src/physics/state.js';
import { openElements, openPosition } from '../src/physics/open-conic.js';
import { approachAt } from '../src/frontier/apophis.js';
import { cometDay, atDay } from '../src/frontier/comet-crossing.js';
import { historyAt, impacts } from '../src/frontier/jupiter-1994.js';
import { localPhysics } from './physical-fixture.js';

test('three heliocentric tracks and one real moon, not a surviving SL9 body', () => {
  assert.equal(new Set(bodies.map(b => b.id)).size, 76);
  const search = query => bodies.filter(b => matchesCatalog(b, { query })).map(b => b.id);
  for (const [query, id] of [['99942','apophis'],['152830','dinkinesh'],['Selam','selam'],['3I/ATLAS','atlas3i']]) {
    assert.ok(search(query).includes(id), query);
    assert.deepEqual(systemsForBodies([id]), ['encounters']);
  }
  for (const query of ['SL9','苏梅克–列维 9 号','Shoemaker-Levy 9','彗星撞木星'])
    assert.deepEqual(search(query), ['jupiter']);
  assert.deepEqual(systemMembers('dinkinesh').map(b => b.id), ['dinkinesh','selam']);
  assert.equal(bodyType(bodies.find(b => b.id === 'selam')), 'moons');
  const { selam, atlas3i } = physicalDefinitions.bodies;
  assert.equal(selam.orbit.a.value, 3.11);
  assert.equal(selam.orbit.periodDays * 24, 52.67);
  assert.equal(atlas3i.orbit.periodDays, undefined);
  assert.ok(atlas3i.orbit.open && atlas3i.orbit.e > 1 && atlas3i.orbit.a.value < 0);
});

test('201 encounter files match their hashes and all 1,809 independent SPK samples', async () => {
  const ref = JSON.parse(await readFile(new URL('encounter-reference.json', import.meta.url), 'utf8'));
  assert.equal(ref.center, 10);
  assert.equal(Object.keys(ref.files).length, 201);
  for (const source of Object.values(ref.sources)) assert.ok(source.maxCheckKm < .02);
  let count = 0;
  for (const [year, expected] of Object.entries(ref.files)) {
    const data = await readFile(new URL('../../public/ephemeris/encounters/'+year+'.bin', import.meta.url));
    assert.equal(createHash('sha256').update(data).digest('hex'), expected);
    const bundle = decodeEphemeris(data.buffer.slice(data.byteOffset, data.byteOffset+data.byteLength));
    assert.equal(bundle.year, Number(year));
    assert.equal(bundle.system, 'encounters');
    for (const [y,id,t,...point] of ref.fixtures) {
      if (y !== Number(year)) continue;
      const p = evaluateEphemeris(bundle, id, ref.center, t);
      assert.ok(Math.hypot(...p.map((v,i)=>v-point[i])) < .02, year+'/'+id);
      count++;
    }
  }
  assert.equal(count, 1809);
});

test('unbound trajectories do not wrap around and all heliocentric states join at the boundaries', async () => {
  const e = openElements([1,0,0], [0,2,0], 1, 0);
  const at = openPosition(e, 0);
  assert.ok(at.distanceTo(openPosition(e, 2*Math.PI/e.rate)) > 1);
  assert.ok(openPosition(e, 1e5).length() > openPosition(e, 1e4).length());
  assert.ok(openPosition(e, -1e5).y < 0 && openPosition(e, 1e5).y > 0);
  const physics = localPhysics();
  const ids = ['atlas3i','apophis','dinkinesh'];
  try {
    for (const [year,offset] of [[1900,0],[2101,-1]]) {
      const t=Date.UTC(year,0,1), inside=new Date(t+offset), outside=new Date(t-1-offset);
      await physics.ensure(inside,ids,{prefetch:false});
      for (const id of ids) {
        const a=physics.frame(inside).bodies.get(id), b=physics.frame(outside).bodies.get(id);
        assert.equal(b.approximate,true);
        assert.ok(a.positionKm.distanceTo(b.positionKm) < .1, id);
      }
    }
  } finally {physics.dispose()}
});

test('Apophis moves inside the synchronous altitude, never inside Earth', () => {
  const samples = Array.from({length:361}, (_,i) => approachAt(i/360));
  assert.equal(samples[180].ms, Date.parse('2029-04-13T21:45:00Z'));
  assert.ok(Math.abs(samples[180].altitude-31640) < 10);
  assert.equal(Math.min(...samples.map(r => r.altitude)), samples[180].altitude);
  assert.ok(!samples[0].inside && samples[180].inside && !samples.at(-1).inside);
  assert.equal(samples.filter((r,i) => i && r.inside !== samples[i-1].inside).length, 2);
});

test('the same continuous clock brings Halley back but carries 3I away', () => {
  const day = d => (Date.parse(d)-Date.parse('2024-01-01'))/86400000;
  for (let i=1;i<=1000;i++) assert.ok(cometDay(0,i/1000)>cometDay(0,(i-1)/1000));
  assert.equal(cometDay(0,.22), cometDay(1,1));
  assert.equal(cometDay(0,.77), cometDay(2,0));
  const first=day('2025-10-29'), last=day('2061-07-28');
  assert.ok(Math.abs(atDay('atlas3i',first).length()-1.36) < .02);
  assert.ok(atDay('halley',first).length()>34 && atDay('atlas3i',last).length()>400);
  assert.ok(Math.abs(atDay('halley',last).length()-.59) < .02);
  assert.ok(atDay('halley',day('1986-02-09')).distanceTo(atDay('halley',last))<.10);
});

test('historical timeline retains the 20 post-impact estimates in Earth-received UTC', () => {
  assert.equal(impacts.length,20);
  assert.equal(new Set(impacts.map(h=>h.name)).size,20);
  assert.ok(impacts.every((h,i) => !i || h.ms > impacts[i-1].ms));
  assert.ok(historyAt(1,0)<impacts[0].ms && historyAt(1,1)>impacts.at(-1).ms);
  const g = impacts.find(h => h.name === 'G');
  assert.equal(g.ms,Date.parse('1994-07-18T07:32:00Z'));
  for (const mode of [0,2]) assert.ok(historyAt(mode,0)<g.ms && historyAt(mode,1)>g.ms);
});

test('cloud-top and Earth views align with the two HST observation times; all cameras scrub forward', () => {
  assert.equal(historyAt(0,.28), Date.parse('1994-07-18T07:32:00Z'));
  assert.equal(historyAt(0,.53), Date.parse('1994-07-18T07:38:00Z'));
  assert.equal(historyAt(0,.53), historyAt(2,.26));
  assert.equal(historyAt(2,1), Date.parse('1994-07-18T09:19:00Z'));
  assert.equal(historyAt(0,1), historyAt(2,1));
  for (const [i,impact] of impacts.entries()) assert.equal(historyAt(1,(i+.5)/20), impact.ms);
  for(const mode of [0,1,2])for(let k=1;k<=1000;k++) {
    assert.ok(historyAt(mode,k/1000)>historyAt(mode,(k-1)/1000));
  }
});
