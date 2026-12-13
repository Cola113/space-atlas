import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera, Vector3 } from 'three';
import { cassiniStateAt, loadCassiniE21 } from '../src/missions/cassini-e21.js';
import { JETS, toView, jetBasis, behindIce, nearestReading, windowAt, utcLabel } from '../src/missions/cassini-geometry.js';
import { missionCamera, grabFlight } from '../src/missions/cassini-camera.js';

const data=await loadCassiniE21();
const at=t=>cassiniStateAt(data,t);
const ends=[data.startMs,data.endMs].map(t=>at(t).position);
const pass=at(data.closestMs);
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-10, a+' != '+b);

test('E-21 view rotates the body frame without flipping east; all eight illustrative jets start below the winter terminator',()=>{
  assert.deepEqual(toView([1,2,3]).toArray(),[1,3,-2]);
  const x=toView([1,0,0]),y=toView([0,1,0]),z=toView([0,0,1]);
  assert.ok(x.cross(y).equals(z));
  assert.equal(JETS.length,8);
  const [a,b,c]=data.radii;
  for(const jet of JETS){
    const {origin,axis,across,along}=jetBasis(data.radii,jet);
    near(Math.hypot(origin.x/a,origin.y/c,origin.z/b),1);
    const up=origin.clone().divide(new Vector3(a*a,c*c,b*b)).normalize();
    near(up.dot(axis),Math.cos(jet[2]*Math.PI/180));
    near(across.dot(axis),0);near(along.dot(axis),0);
    near(axis.length(),1);
    for(const t of [data.startMs,data.endMs]) assert.ok(up.dot(toView(at(t).sun))<0);
  }
});

test('E-21 timeline selects a real sample on either side of the gap and never invents one at closest approach',()=>{
  const reading=dt=>nearestReading(data.samples,data.closestMs+dt);
  assert.equal(utcLabel(data.closestMs,3),'15:22:41.541');
  assert.equal(utcLabel(reading(0).utcMs,3),'15:22:40.553');
  assert.equal(reading(0).c2,36);
  assert.equal(reading(2000).c2,28);
  assert.deepEqual(windowAt(data,false),[data.startMs,data.endMs]);
  assert.deepEqual(windowAt(data,true),[data.closestMs-20000,data.closestMs+20000]);
});

test('E-21 overview fits its entire visible path, with enough room for the marker on desktop, narrow phone and short landscape',()=>{
  const rig=missionCamera(ends);
  for(const [width,height,safe] of [[1440,900,540],[390,844,510],[640,360,195],[568,320,158],[320,568,264],[1920,900,530]]){
    rig.resize(width,height,safe);
    rig.reset('wide');
    const {eye,center}=rig.view(pass.position);
    const camera=new PerspectiveCamera(38,width/height,.8,480000);
    camera.position.copy(eye);camera.lookAt(center);camera.updateMatrixWorld();
    for(let i=0;i<=360;i++){
      const craft=toView(at(data.startMs+1000*i).position);
      assert.equal(behindIce(eye,craft,data.radii),false);
      const {x,y}=craft.project(camera);
      assert.ok(Math.abs(x)*width*.5<=width*.5-57.99);
      assert.ok(Math.abs(y)*height*.5<=safe*.5-22.99);
    }
  }
});

test('E-21 free camera maintains independent focus and ice occlusion rather than moving the measured path',()=>{
  const rig=missionCamera(ends);
  rig.resize(1440,900,540);
  const p=toView(pass.position);
  assert.equal(behindIce(new Vector3(0,700,0),p,data.radii),true);
  assert.equal(behindIce(new Vector3(0,-700,0),p,data.radii),false);
  assert.equal(behindIce(rig.view(pass.position).eye,p,data.radii),false);
  rig.reset('follow');
  assert.ok(rig.view(pass.position).center.equals(p));
  rig.orbit(-146,105);rig.shift(30,-15);rig.dolly(2.5);
  const {eye,center}=rig.view(pass.position);
  assert.ok(center.distanceTo(p)>0);
  assert.ok(eye.length()>=261.99);
  const step=at(data.closestMs+733).position;
  const travel=rig.view(step).center.clone().sub(center);
  near(travel.distanceTo(toView(step).sub(p)),0);
  rig.reset('pole');
  assert.ok(rig.view(pass.position).center.equals(rig.view(step).center));
  rig.dolly(1e6);
  assert.ok(rig.view(pass.position).eye.length()>=261.99);
});

test('E-21 drags follow the projected craft, including camera motion and a reverse pass',()=>{
  const start=data.closestMs-12000,end=data.closestMs+14000;
  for(const [width,height,safe] of [[1440,900,670],[390,844,660],[640,360,227]]){
    const rig=missionCamera(ends,pass.position);
    rig.resize(width,height,safe);
    rig.reset('crossing');
    const camera=new PerspectiveCamera(38,width/height,.8,75000);
    const screen=time=>{
      const {position}=at(time);
      const {eye,center,up}=rig.view(position);
      assert.equal(behindIce(eye,toView(position),data.radii),false);
      camera.position.copy(eye);
      camera.up.copy(up);
      camera.lookAt(center);
      camera.updateMatrixWorld();
      const point=toView(position).project(camera);
      return {x:point.x*width/2,y:-point.y*height/2};
    };
    const a=screen(start),b=screen(end);
    assert.ok(a.x< -width*.15 && b.x>width*.15);
    const forward=grabFlight(rig,data,start,start,end,width);
    const backward=grabFlight(rig,data,end,start,end,width);
    let previous=-Infinity;
    for(let time=start;time<end;time+=137){
      const p=screen(time);
      assert.ok(p.x>previous,'the ship must not double back in projection');
      previous=p.x;
      assert.ok(Math.abs(forward(p.x-a.x,p.y-a.y)-time)<2);
      assert.ok(Math.abs(backward(p.x-b.x,p.y-b.y)-time)<2);
    }
    rig.reset('follow');
    const scrub=grabFlight(rig,data,data.closestMs,start,end,width);
    assert.equal(scrub(width,0),end);
    assert.equal(scrub(-width,0),start);
  }
});
