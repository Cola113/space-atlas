import test from 'node:test';
import assert from 'node:assert/strict';
import { Group,PerspectiveCamera,Vector3 } from 'three';
import { createKeelerApproach } from '../src/keeler-approach.js';

function setup(){
  const camera=new PerspectiveCamera();
  const moon={root:new Group(),radius:.033};
  const saturn={root:new Group(),tilted:new Group()};
  moon.root.position.x=2.47;
  const initial=new Vector3(1,-.39,.23).normalize();
  const guide=createKeelerApproach();
  camera.position.copy(moon.root.position).addScaledVector(initial,1.45);
  const move=(distance,zooming=true,portrait=false)=>{
    camera.position.sub(moon.root.position).setLength(distance*moon.radius).add(moon.root.position);
    guide.update(camera,moon,saturn,true,zooming,portrait);
    return camera.position.clone().sub(moon.root.position).divideScalar(moon.radius);
  };
  return {camera,moon,saturn,guide,move,initial};
}

test('zoom keeps Daphnis centred and reverses over the same bearings on both layouts',()=>{
  for(const portrait of [true,false]){
    const {guide,move,initial}=setup();
    const path=new Map();
    for(let d=40;d>=2;d--){
      const offset=move(d,!portrait,portrait);
      assert.ok(Math.abs(offset.length()-d)<1e-9);
      path.set(d,offset);
      if(d===10){
        assert.ok(guide.strength>.99);
        assert.ok(offset.y<0 && Math.abs(offset.y)<.6);
        assert.ok(offset.x>4 && offset.x<6);
      }
    }
    for(let d=3;d<=40;d++){
      const offset=move(d,!portrait,portrait);
      assert.ok(offset.distanceTo(path.get(d))<1e-8);
    }
    assert.ok(!guide.active && path.get(40).normalize().distanceTo(initial)<1e-9);
  }
});

test('follow ring azimuth during playback, let go on drag or leaving the system',()=>{
  const {guide,camera,moon,saturn,move}=setup();
  move(21);
  const before=move(9);
  const delta=moon.root.position.clone().negate();
  moon.root.position.set(0,0,-2.47);
  camera.position.add(delta).add(moon.root.position);
  assert.ok(move(9,false).distanceTo(before.applyAxisAngle(new Vector3(0,1,0),Math.PI/2))<1e-8);
  camera.position.y+=.1;
  const manual=camera.position.clone().sub(moon.root.position).normalize();
  assert.ok(move(8,false).normalize().distanceTo(manual)<1e-8);
  assert.ok(!guide.active);
  guide.update(camera,moon,saturn,false,false,false);
  assert.equal(guide.strength,0);
});
