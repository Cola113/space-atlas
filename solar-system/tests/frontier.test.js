import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { SphereGeometry } from 'three';
import { bodies } from '../src/data.js';
import { bodyType, matchesCatalog, systemMembers } from '../src/catalog.js';
import { createBodyGeometry } from '../src/body-geometry.js';
import { decodeEphemeris, evaluateEphemeris } from '../src/physics/ephemeris.js';
import { daphnisPosition } from '../src/physics/frontier.js';
import { atUTC, eventTracks, cometGeometry, conjunctions, relativeToEarth } from '../src/frontier/events.js';
import { localPhysics } from './physical-fixture.js';

test('all twelve are distinct, searchable, with Kamo and Arrokoth in heliocentric space',()=>{
  const selected = bodies.filter(b=>b.frontier);
  assert.equal(selected.length,12);
  for(const [q,id] of [['HO3','kamo'],['天问二号','kamo'],['Kamoʻoalewa','kamo'],['2016HO3','kamo'],['Keeler','daphnis'],
    ['MU69','arrokoth'],['土卫三十五','daphnis'],['Geminids','phaethon'],['1P/Halley','halley'],['433','eros']]) {
    assert.ok(selected.some(b=>b.id===id && matchesCatalog(b,{query:q})),q);
  }
  assert.deepEqual(systemMembers('neptune').map(b=>b.id),['neptune','triton','nereid','naiad','thalassa','proteus']);
  for(const id of ['kamo','eros','phaethon','arrokoth','halley'])
    assert.equal(bodyType(selected.find(b=>b.id===id)),'asteroids');
});

test('every new published year passes original kernel samples and byte checks',async()=>{
  const ref=JSON.parse(await readFile(new URL('frontier-reference.json',import.meta.url),'utf8'));
  let checked=0;
  for(const [system,{sources,files,center,fixtures}] of Object.entries(ref)){
    for(const source of Object.values(sources))assert.ok(source.maxCheckKm < .02);
    for(const [year,hash] of Object.entries(files)){
      const blob=await readFile(new URL('../../public/ephemeris/'+system+'/'+year+'.bin',import.meta.url));
      assert.equal(createHash('sha256').update(blob).digest('hex'),hash);
      const bundle=decodeEphemeris(blob.buffer.slice(blob.byteOffset,blob.byteOffset+blob.byteLength));
      assert.equal(bundle.year,Number(year));assert.equal(bundle.system,system);
      for(const [y,id,t,...pos] of fixtures){
        if(y!==Number(year))continue;
        const computed=evaluateEphemeris(bundle,id,center,t);
        assert.ok(Math.hypot(...computed.map((v,i)=>v-pos[i]))<.025,system+'/'+year+'/'+id);
        checked++;
      }
    }
  }
  assert.equal(checked,201*5*3+16*2*3);
});

test('Daphnis type 17 agrees with CSPICE in all three source segments',()=>{
  for(const [t,...point] of [[0,33679.49596876311,-132108.03599952377,6841.060755281576],
    [530000000,-124259.08956473997,56130.043453355596,6550.836343120599],
    [863000000,128587.87605254461,43544.250166420614,-14266.54548629034]]){
    const p=daphnisPosition(t);
    assert.ok(Math.hypot(...p.toArray().map((v,i)=>v-point[i]))<.001);
    assert.ok(p.length()>136487 && p.length()<136526);
  }
});

test('observed encounter order and changing orbital direction come from the date, not animation phase',async()=>{
  const p=localPhysics();
  try {
    const moons=conjunctions(await eventTracks(p.ephemeris,'naiad'));
    assert.deepEqual(moons.map(x=>Math.sign(x.above)),[1,1,-1,-1]);
    assert.deepEqual(moons.map(x=>new Date(x.ms).getUTCDate()),[12,18,23,28]);
    assert.ok(moons.every(({distance,above})=>distance>3000&&distance<4000&&Math.abs(above)>2300));
    const halley=await eventTracks(p.ephemeris,'halley');
    for(const date of ['1986-02-09','2061-07-28']){
      const near=cometGeometry(halley,atUTC(date));
      assert.ok(near.distanceAU>.55&&near.distanceAU<.61);
      assert.ok(near.outbound.dot(near.r.clone().normalize())>.999999);
      assert.equal(cometGeometry(halley,atUTC(date)-5*86400000).departing,false);
      assert.equal(cometGeometry(halley,atUTC(date)+5*86400000).departing,true);
    }
    const v=await eventTracks(p.ephemeris,'phaethon');
    for (const id of ['kamo', 'phaethon']) assert.ok(v(id, atUTC('2027-01-01')).length()>1e7);
    const ms=Date.parse('2026-12-14T14:00:00Z');
    const earth=v('earth',ms), rock=v('kamo',ms);
    assert.ok(Math.abs(v('phaethon',ms).distanceTo(earth)-210388776.44)<15000);
    assert.ok(Math.abs(relativeToEarth(rock,earth).length()-rock.distanceTo(earth))<.001);
    assert.ok(rock.distanceTo(earth)>1.5e7);
  }finally{p.dispose()}
});

test('measured plate meshes preserve both Arrokoth UV islands and the long axis of Eros',()=>{
  const sphere=new SphereGeometry(1);
  for(const id of ['arrokoth','eros']){
    const body=bodies.find(b=>b.id===id);
    const mesh=createBodyGeometry(body,sphere);
    assert.equal((mesh.index?.count||mesh.attributes.position.count)/3,id==='arrokoth'?40960:49152);
    mesh.computeBoundingBox();
    assert.ok(mesh.boundingBox.max.x-mesh.boundingBox.min.x>1.65);
    if(id==='arrokoth'){
      const uv=mesh.attributes.uv;
      assert.equal(uv.count,20484);
      for(let i=0;i<uv.count;i++)assert.ok(i<10242?uv.getY(i)<=.501:uv.getY(i)>=.499);
    }
    mesh.dispose();
  }
  sphere.dispose();
});

test('reversing at the two model boundaries is finite and position-continuous',async()=>{
  const p=localPhysics();
  try {
    for(const [id,first,last] of [['naiad',2020,2035],['thalassa',2020,2035],['phaethon',1900,2100],['halley',1900,2100]]){
      for(const [year,offset] of [[first,0],[last+1,-1]]){
        const t=Date.UTC(year,0,1), inside=new Date(t+offset), outside=new Date(t-1-offset);
        await p.ensure(inside,[id],{prefetch:false});
        const before=p.frame(inside).bodies.get(id), after=p.frame(outside).bodies.get(id);
        assert.equal(after.approximate,true);
        assert.ok(before.positionKm.distanceTo(after.positionKm)<.1,id);
      }
    }
  }finally{p.dispose()}
});
