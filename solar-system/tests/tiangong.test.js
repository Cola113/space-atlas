import test from 'node:test';
import assert from 'node:assert/strict';
import { Box3, Vector3 } from 'three';
import { readFile } from 'node:fs/promises';
import sharp from 'sharp';
import { buildTiangong } from '../src/tiangong/station-model.js';
import { EARTH_RADIUS, PASS, stationFrame, orbitState, passTime, locationName, interpolateTrack } from '../src/tiangong/orbit.js';
import { classifyHull, handTime, interpolatePose, marks, presets } from '../src/tiangong/director.js';
import source from '../src/tiangong/pass.json';

const epoch=Date.parse(source.startUTC);
const close=(actual,expected,tol)=>assert.ok(Math.abs(actual-expected)<tol,actual+' != '+expected);

test('Tiangong: exact OEM positions AND velocities; no extrapolation',()=>{
  assert.equal(source.states.length,31);
  assert.equal(source.frame,'EME2000');
  assert.deepEqual(source.units,['km','km/s']);
  assert.equal(source.stepSeconds,240);
  assert.equal(source.sha256,'46ecad29f2b2d8de29d7b2a55d626d7ce28df7da2217626b8525c751b9cac242');
  for(let i=1;i<source.states.length-1;i++){
    const row=source.states[i],s=orbitState(epoch+i*240000);
    close(s.position.distanceTo(new Vector3(...row)),0,1e-8);
    close(s.velocity.distanceTo(new Vector3(...row.slice(3))),0,1e-10);
  }
  for(const t of [NaN,epoch,epoch+30*240000])assert.throws(()=>orbitState(t),RangeError);
});

test('Tiangong: withheld records on a deliberately coarser 8-minute OEM grid',()=>{
  // This checks interpolation against the published forecast, not the real
  // flight. It is not an accuracy claim about the station in orbit.
  const rows=source.states.filter((_,i)=>i%2===0);
  for(let i=3;i<source.states.length-3;i+=2){
    const row=source.states[i],s=interpolateTrack(rows,480,i*.5);
    close(s.position.distanceTo(new Vector3(...row)),0,.040);
    close(s.velocity.distanceTo(new Vector3(...row.slice(3))),0,.00012);
  }
});

test('Tiangong: descending-node pass, Earth rotation, and local frame orientation',()=>{
  close(PASS.duration/60000,92.21878,.00001);
  assert.equal(passTime(PASS.start),'16:41:18');assert.equal(passTime(PASS.end),'18:13:31');
  for(const t of [PASS.start,PASS.end]){
    close(stationFrame(t).latitude,0,.0001);
    assert.ok(stationFrame(t-500).latitude>0&&stationFrame(t+500).latitude<0);
  }
  const from=stationFrame(PASS.start),to=stationFrame(PASS.end);
  assert.ok(from.longitude-to.longitude>22&&from.longitude-to.longitude<24);
  for(let t=PASS.start;t<=PASS.end;t+=47000){
    const f=stationFrame(t);
    close(f.basis.determinant(),1,1e-10);close(f.earthFrame.determinant(),1,1e-10);
    close(f.sun.length(),1,1e-12);
    const up=new Vector3(0,1,0).applyMatrix3(f.basis);
    close(up.dot(f.position),EARTH_RADIUS+f.height,1e-7);
    const forward=new Vector3(0,0,-1).applyMatrix3(f.basis);
    assert.ok(forward.dot(f.velocity)>7.5);
    assert.ok(f.height>385&&f.height<404);
    const nadir=new Vector3(0,1,0).applyMatrix3(f.earthFrame);
    close(Math.atan2(nadir.y,nadir.x)*180/Math.PI,f.longitude,1e-9);
    close(Math.asin(nadir.z)*180/Math.PI,f.latitude,1e-9);
  }
});

test('Tiangong: sunrise in South America, cloud deck and Yangtze night lights',()=>{
  assert.equal(passTime(PASS.dawn),'16:46:38');assert.equal(passTime(PASS.dusk),'17:42:58');
  for(const [t,rising] of [[PASS.dawn,true],[PASS.dusk,false]]){
    close(stationFrame(t).altitude,0,.0001);
    assert.equal(stationFrame(t-9000).visible,rising?0:1);
    assert.equal(stationFrame(t+9000).visible,rising?1:0);
    close(stationFrame(t).visible,.5,.002);
  }
  const dawn=stationFrame(PASS.dawn),day=stationFrame(PASS.ocean),city=stationFrame(PASS.city);
  assert.equal(locationName(dawn),'南美洲');
  close(dawn.latitude,-13.61,.01);close(dawn.longitude,-71.82,.01);
  assert.equal(locationName(day),'马达加斯加岛以南');
  assert.ok(day.sun.y>.96);
  assert.equal(locationName(city),'长三角上空');
  close(city.latitude,30.37,.01);close(city.longitude,120.18,.01);
  // The Sun is below the horizon at ground level but visible at orbital altitude.
  assert.ok(city.sun.y<-.14&&city.altitude>10&&city.visible===1);
});

test('Tiangong: real meshes, fixed hinges, bounded draw calls, articulated wings',()=>{
  const ship=buildTiangong();
  try{
    assert.ok(ship.triangles>60000&&ship.triangles<85000);
    assert.ok(ship.draws<=24);assert.equal(ship.wings.length,5);
    const extents=new Box3().setFromObject(ship.model,true).getSize(new Vector3());
    close(extents.x,44.63,.02);close(extents.z,54.466,.02);
    const roots=ship.wings.map(w=>w.position.clone());
    for(const time of [PASS.dawn,PASS.ocean,PASS.city]){
      const {sun}=stationFrame(time);
      ship.follow(sun);
      for(const [i,w] of ship.wings.entries()){
        assert.equal(w.position.distanceTo(roots[i]),0);
        const normal=new Vector3(0,1,0).applyQuaternion(w.quaternion);
        const projected=new Vector3(0,sun.y,sun.z).normalize();
        if(i<2){
          close(normal.dot(sun),1,1e-10);
          assert.ok(Math.abs(w.rotation.z)>.12);
          // Roll about the array's own spar leaves its centreline intact.
          close(new Vector3(0,0,1).applyQuaternion(w.quaternion).x,0,1e-10);
        }else{
          close(normal.dot(projected),1,1e-10);
          close(new Vector3(1,0,0).applyQuaternion(w.quaternion).x,1,1e-10);
        }
      }
    }
  }finally{ship.dispose();}
});

test('Tiangong: georeferenced native GIBS atlases contain their actual subpoints',async()=>{
  const root=new URL('../../public/solar-system/tiangong/',import.meta.url);
  const manifest=JSON.parse(await readFile(new URL('tiles.json',root),'utf8'));
  const events={andes:PASS.dawn,mozambique:PASS.ocean,'east-china':PASS.city};
  assert.equal(manifest.length,3);
  for(const tile of manifest){
    assert.ok(tile.source.startsWith('https://gibs.earthdata.nasa.gov/wmts/epsg4326/'));
    const f=stationFrame(events[tile.name]);
    const [left,top,right,bottom]=tile.bounds;
    const span=360/(1.25*2**tile.level);
    close(right-left,8*span,1e-8);close(top-bottom,4*span,1e-8);
    assert.ok(f.longitude>left&&f.longitude<right&&f.latitude>bottom&&f.latitude<top);
    const data=await readFile(new URL(tile.name+'.webp',root));
    const metadata=await sharp(data).metadata();
    assert.equal(metadata.width,4096);assert.equal(metadata.height,2048);
    assert.equal(data.length,tile.bytes);assert.match(tile.sourceSHA256,/^[0-9a-f]{64}$/);
    const mip=await readFile(new URL('../src/tiangong/first-frame/'+tile.name+'.webp',import.meta.url));
    const first=await sharp(mip).metadata();
    assert.equal(first.width,512);assert.equal(first.height,256);
    assert.ok(mip.length<20000&&mip.length<data.length/16);
  }
});

test('Tiangong: first light is reachable from both directions on a small screen',()=>{
  assert.ok(marks.dawn<PASS.firstLight);
  close((PASS.fullLight-PASS.firstLight)/1000,8.4,.03);
  assert.ok(stationFrame(PASS.firstLight-20).visible===0);
  assert.ok(stationFrame(PASS.fullLight+20).visible===1);
  assert.equal(PASS.dawnEnd-PASS.dawnStart,60000);
  for(const w of [320,390,640,1440]){
    const pixels=w<=800?w:800;
    close(handTime(PASS.dawn,-pixels*.5,w),PASS.dawnStart,1);
    close(handTime(PASS.dawn,pixels*.5,w),PASS.dawnEnd,1);
    const a=handTime(PASS.dawn,1,w);
    assert.ok(a-PASS.dawn<200);
    assert.equal(handTime(a,-1,w),PASS.dawn);
    // Even a 320 CSS px screen has 44+ px of actual disc emergence.
    assert.ok((PASS.fullLight-PASS.firstLight)*pixels/60000>44);
  }
});
test('Tiangong: every camera ray stays on the same coast during a city view switch',()=>{
  for(const aspect of [1440/900,390/844,640/360,1]){
    const {interior,exterior}=presets('city',aspect);
    for(const t of [0,.03,.24,.5,.71,.88,1]){
      const now=interpolatePose(interior,exterior,t);
      for(const key of ['yaw','pitch','bank','fov','zoom','range'])assert.equal(now[key],interior[key]);
    }
  }
});
test('Tiangong: separate targets and reversible educational mechanisms',()=>{
  for(const [x,y,z,id] of [[0,1.68,0,'window'],[6,0,0,'wentian'],[-7,0,0,'mengtian'],[0,1,4,'tianhe'],
    [0,0,-8,'crew'],[0,0,19,'cargo']])assert.equal(classifyHull({x,y,z}),id);
  const ship=buildTiangong();
  try{
    const arm=ship.model.getObjectByName('Wentian / end effector');
    const tray=ship.model.getObjectByName('Mengtian / experiment');
    const cover=ship.model.getObjectByName('Mengtian / hatch');
    const parked=arm.getWorldPosition(new Vector3()),low=tray.position.y;
    ship.present(1,0);
    assert.ok(arm.getWorldPosition(new Vector3()).y>parked.y+1);
    assert.equal(tray.visible,false);assert.equal(cover.rotation.x,0);
    ship.present(0,.43);
    assert.ok(cover.rotation.x>1.12&&!tray.visible);
    close(arm.getWorldPosition(new Vector3()).distanceTo(parked),0,1e-6);
    ship.present(0,1);
    assert.ok(tray.visible&&tray.position.y>low+1.8);
    ship.present(0,0);
    assert.equal(cover.rotation.x,0);assert.equal(tray.visible,false);
  }finally{ship.dispose();}
});
