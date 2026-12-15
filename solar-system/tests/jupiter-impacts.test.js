import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Group, Quaternion, Vector3 } from 'three';
import { createImpactClock, impactPhase, placeImpact } from '../src/jupiter-impacts.js';

const running={enabled:true,visible:true,focused:false,moving:true,rate:1,dt:.05};

test('ambient Jupiter impacts start and repeat in the overview without a trigger',()=>{
  const clock=createImpactClock(()=>.5);
  const seen=new Set();
  for(let i=0;i<1800;i++){
    const phase=clock.step(running);
    if(phase)seen.add(phase.stage);
  }
  assert.deepEqual([...seen],['approach','flash','plume','rain','scar']);
  assert.equal(clock.snapshot().count,2);
  const early=createImpactClock(()=>0),late=createImpactClock(()=>.999);
  for(let i=0;i<140;i++){early.step(running);late.step(running)}
  assert.equal(early.snapshot().count,1);
  assert.equal(late.snapshot().count,0);
});

test('the portrait schedules after a calm beat while pause, loss of view, disable and speed are honoured',()=>{
  const clock=createImpactClock(()=>.5);
  const portrait={...running,focused:true};
  for(let i=0;i<120;i++)clock.step(portrait);
  const start=clock.snapshot();
  assert.equal(start.stage,'approach');
  for(let i=0;i<65;i++)clock.step({...portrait,moving:false});
  for(let i=0;i<65;i++)clock.step({...portrait,visible:false});
  assert.deepEqual(clock.snapshot(),start);
  clock.step({...portrait,rate:4});
  assert.ok(Math.abs(clock.snapshot().age-start.age-.2)<1e-6);
  clock.step({...portrait,enabled:false});
  assert.equal(clock.snapshot().age,null);
  assert.equal(clock.step({...portrait,moving:false}),null);
});

test('entry and fall use one continuous ordered timeline, distinct from the SL9 archive',()=>{
  assert.equal(impactPhase(-.1),null);
  assert.equal(impactPhase(21),null);
  assert.equal(impactPhase(5).seconds,0);
  assert.equal(impactPhase(8.4).seconds,420);
  let previous=-Infinity;
  for(let i=0;i<2100;i++){
    const {seconds}=impactPhase(i/100);
    assert.ok(seconds>previous);
    previous=seconds;
  }
});

test('the approaching frame does not spin with Jupiter and the impact remains on its ellipsoid',()=>{
  const body={shape:[1,.935,1]},frame=new Group();
  const ray=new Vector3(-.53,.31,.71).normalize(), along=new Vector3(-.75,.29,.12);
  const axis=new Vector3(0,1,0);
  const positions=[];
  for(const turns of [0,.25,1.45,3.15,5.27]){
    const attitude=new Quaternion().setFromAxisAngle(axis,turns);
    placeImpact(body,frame,attitude,ray,along);
    const {x,y,z}=frame.position;
    const n=new Vector3(x,y/(.935*.935),z).normalize();
    assert.ok(Math.abs(Math.hypot(x,y/.935,z)-1)<1e-8);
    assert.ok(n.distanceTo(new Vector3(0,1,0).applyQuaternion(frame.quaternion))<1e-8);
    positions.push(frame.position.clone().applyQuaternion(attitude));
  }
  for(const p of positions)assert.ok(positions[0].distanceTo(p)<1e-8);
});
