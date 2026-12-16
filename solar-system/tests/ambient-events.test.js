import test from 'node:test';
import assert from 'node:assert/strict';
import { Matrix4, Vector3, Group, Vector4 } from 'three';
import { diskCovered,eclipseGeometry } from '../src/ambient/eclipses.js';
import { cometAxes,cometActivity } from '../src/ambient/comets.js';
import { showerAt } from '../src/ambient/showers.js';
import { ringRay } from '../src/ambient/occultation.js';
import { createDustArcs } from '../src/ambient/dust-arcs.js';
import { bodies } from '../src/data.js';
import { momentById } from '../src/celestial-moments.js';
import { createWake } from '../src/ambient/ring-wake.js';
import { opticalDepthAt,SATURN_EQUATORIAL_KM } from '../src/ring-optical-depth.js';
import { localPhysics } from './physical-fixture.js';

test('eclipse contacts and filled, annular and grazing discs have bounded areas',()=>{
  assert.equal(diskCovered(1,2,3),0);
  assert.equal(diskCovered(1,2,1),1);
  assert.equal(diskCovered(2,1,0),.25);
  assert.ok(Math.abs(diskCovered(1,1,1)-(2/3-Math.sqrt(3)/(2*Math.PI)))<1e-9);
  for(let d=0;d<=2.5;d+=.025)assert.ok(diskCovered(1,1,d)>=diskCovered(1,1,d+.001));
});

test('the Moon and Earth cast different moving shadows only on eclipse dates',async()=>{
  const physics=localPhysics();
  try {
    const frame=stamp=>physics.frame(new Date(stamp));
    const solar=eclipseGeometry(frame('2027-08-02T10:06:00Z'),'earth','moon');
    assert.ok(solar && solar.peak>.99&&!solar.full);
    assert.equal(eclipseGeometry(frame('2027-08-03T10:06:00Z'),'earth','moon'),null);
    const lunar=eclipseGeometry(frame('2026-03-03T11:33:00Z'),'moon','earth');
    assert.ok(lunar.full && lunar.centre===1);
    assert.equal(eclipseGeometry(frame('2026-03-03T15:44:00Z'),'moon','earth'),null);
  }finally{physics.dispose()}
});

test('Phobos enters Mars shadow, crosses penumbra and recovers under the observation clock',async()=>{
  const physics=localPhysics();
  try {
    await physics.ensure(new Date('2026-09-27T00:34:00Z'),['phobos'],{prefetch:false});
    const at=t=>eclipseGeometry(physics.frame(new Date('2026-09-27T00:'+t+'Z')),'phobos','mars');
    assert.equal(at('34:00').full,true);
    assert.ok(at('39:08')&&!at('39:08').full);
    assert.equal(at('43:00'),null);
  }finally{physics.dispose()}
});

test('three annual radiant windows recur by solar longitude, leaving quiet seasons',()=>{
  for(const [longitude,ra,dec] of [[262.2,112,33],[45.5,338,-1],[208,95,16]]){
    const peak=showerAt(longitude);
    assert.deepEqual([peak.ra,peak.dec],[ra,dec]);
    assert.ok(showerAt(longitude+360).strength>.5);
    assert.ok(showerAt(longitude+2).strength<peak.strength);
  }
  assert.equal(showerAt(155),null);
});

test('comet ion axis points away from Sun; the dust bend lags the projected velocity',()=>{
  const anti=new Vector3(3,2,3),vel=new Vector3(-1,4,2);
  const x=new Vector3(),y=new Vector3(),z=new Vector3();
  const axes=cometAxes(anti,vel);
  axes.extractBasis(x,y,z);
  assert.ok(x.dot(anti.normalize())>.9999999);
  assert.ok(y.dot(vel)>0 && Math.abs(x.dot(y))<1e-10);
  assert.ok(Math.abs(axes.determinant()-1)<1e-12);
  assert.ok(cometAxes(anti,anti) instanceof Matrix4);
  for(const id of ['halley','comet-67p','atlas3i']){
    assert.ok(cometActivity(id,1.4)>.8);
    assert.equal(cometActivity(id,30),0);
  }
});

test('stellar rays use the local ring plane and the same Cassini optical depth as the laboratory',()=>{
  const angle=18*Math.PI/180;
  const ray=new Vector3(0,Math.cos(angle),-Math.sin(angle));
  function at(r){
    const eye=new Vector3(r/SATURN_EQUATORIAL_KM,0,0).addScaledVector(ray,-6);
    return ringRay(eye,ray,opticalDepthAt);
  }
  assert.ok(at(106055).transmission<1e-8);
  assert.ok(Math.abs(at(133600).transmission-.99033876855)<1e-8);
  assert.ok(at(119000).transmission>at(106055).transmission);
  assert.equal(at(199000),null);
  assert.equal(ringRay(new Vector3(2,0,1),new Vector3(1,0,0),opticalDepthAt),null);
  assert.equal(ringRay(new Vector3(2,0,-1),ray,opticalDepthAt),null);
  assert.equal(ringRay(new Vector3(-2,0,.1),new Vector3(4,0,-.1).normalize(),opticalDepthAt),null);
});

test('the three-dimensional wake follows the real moon, not a fixed point on a screen',()=>{
  const ring=new Group();
  ring.userData.ambientGap=new Vector4(0,0,0,0);
  const moon={root:new Group(),radius:.033};
  const saturn={ring,radius:2.18,sunDirection:new Vector3(1,0,0)};
  const ctx={selected:'daphnis',camera:{position:new Vector3(-2.26,.5,0)},
    seen:()=>true,bounds:()=>({radius:19}),enabled:true,time:3,mobile:true};
  const wake=createWake(saturn,moon);
  moon.root.position.set(-2.26,.01,0);
  wake.update(ctx);
  assert.deepEqual(wake.snapshot().ringCentre,[-2.26,.01,0]);
  assert.ok(ring.userData.ambientGap.z>moon.radius/saturn.radius);
  moon.root.position.set(0,-2.26,0);
  ctx.camera.position.set(0,-2.26,.5);
  wake.update(ctx);
  assert.deepEqual(wake.snapshot().ringCentre,[0,-2.26,0]);
  assert.equal(ring.children.length,1);
  ctx.enabled=false;
  wake.update(ctx);
  assert.equal(wake.snapshot().shown,false);
  assert.equal(ring.children[0].visible,false);
});

test('the Daphnis wake stays closed during Saturn wide views so the global ring never splits',()=>{
  const ring=new Group();
  ring.userData.ambientGap=new Vector4(0,0,0,0);
  const moon={root:new Group(),radius:.033};
  const saturn={ring,radius:2.18,sunDirection:new Vector3(1,0,0)};
  moon.root.position.set(-2.26,.01,0);
  const wake=createWake(saturn,moon);
  const wideCtx={
    selected:'saturn',
    seen:(_,minPx)=>2.5>=minPx,
    bounds:()=>({radius:2.5}),
    enabled:true,
    time:3,
    mobile:false,
  };
  assert.equal(wake.update(wideCtx),'');
  assert.equal(wake.snapshot().shown,false);
  assert.equal(ring.userData.ambientGap.z,0);
  ring.userData.keelerBlend={value:0};
  Object.assign(wideCtx,{selected:'daphnis',camera:{position:new Vector3()},
    seen:()=>true,bounds:()=>({radius:110})});
  let previous=Infinity;
  for(const distance of [20,23,26,29,32,33,43,54,90,500]){
    wideCtx.camera.position.copy(moon.root.position).addScaledVector(new Vector3(0,0,1),distance*moon.radius);
    wake.update(wideCtx);
    const cut=ring.userData.ambientGap.z;
    assert.ok(cut<=previous);
    assert.equal(cut>0,distance<33);
    assert.equal(wake.snapshot().shown,distance<33);
    assert.equal(ring.userData.keelerBlend.value>0,distance<33);
    previous=cut;
  }
  for(const selected of ['saturn',null,'pan']){
    wideCtx.camera.position.copy(moon.root.position).add(new Vector3(.4,0,0));
    wake.update({...wideCtx,selected:'daphnis'});
    assert.ok(wake.snapshot().cut>0);
    wake.update({...wideCtx,selected});
    assert.equal(wake.snapshot().cut,0);
    assert.equal(ring.userData.keelerBlend.value,0);
  }
});

test('dust arcs follow the selected moon in the display plane and disappear on exit',()=>{
  const saturn={root:new Group(),tilted:new Group()};
  const objects=new Map([['saturn',saturn]]);
  const update=createDustArcs(objects);
  for(const [id,degrees] of [['methone',10],['anthe',20],['pallene',360]]){
    const moon={...bodies.find(b=>b.id===id),physicalAvailable:true,root:new Group()};
    objects.set(id,moon);
    moon.root.position.set(3,.02,2);
    update({enabled:true,selected:id});
    const shown=saturn.root.children.filter(c=>c.visible);
    assert.equal(shown.length,1);
    const {span,radius}=shown[0].children[0].material.uniforms;
    assert.ok(Math.abs(span.value-degrees*Math.PI/180)<1e-8);
    const centre=new Vector3(radius.value,0,0).applyQuaternion(shown[0].quaternion);
    assert.ok(centre.distanceTo(moon.root.position)<1e-8);
  }
  for(const ctx of [{enabled:false,selected:'anthe'},{enabled:true,selected:'saturn'}]){
    update(ctx);
    assert.equal(saturn.root.children.some(c=>c.visible),false);
  }
});

test('curated Daphnis long shadows use low solar elevation on the sunward side',()=>{
  const provider=localPhysics();
  try{
    const moment=momentById('daphnis-shadows');
    const frame=provider.frame(new Date(moment.date));
    const saturn=frame.bodies.get('saturn');
    const sun=saturn.positionKm.clone().negate().normalize();
    const altitude=Math.asin(sun.dot(saturn.orientation.north))*180/Math.PI;
    assert.ok(Math.abs(altitude+.15)<.01);
    assert.ok(sun.dot(frame.bodies.get(moment.bodyId).relativeKm)>0);
  }finally{provider.dispose();}
});
