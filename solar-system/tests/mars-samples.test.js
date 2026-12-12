import test from 'node:test';
import assert from 'node:assert/strict';
import { atSol, firstSol, lastSol, mapFrames, metersPerPixel, project, route, samples } from '../src/mars-samples/mission.js';
import { expeditionSites } from '../src/surface/expedition-sites.js';

test('Three Forks: published PDS drop events are later than their rover arrivals',()=>{
  assert.deepEqual(samples.map(s=>s.sol),[653,655,661,666,668,672,675,680,682,690]);
  assert.deepEqual(samples.map(s=>s.arrival),[652,654,658,663,667,670,674,678,681,686]);
  assert.deepEqual(samples.map(s=>s.bearing),[325,144,117,221,82,173,146,233,46,206]);
  assert.equal(samples[0].lmst,'13:38:22.157');
  assert.equal(samples.at(-1).lmst,'14:36:26.755');
  assert.deepEqual(samples.map(s=>s.name),['Malay','Mageik','Crosswind Lake','Roubion','Coulettes',
    'Montdenier','Bearwallow','Skyland','Atsah','Amalik Witness']);
  for (const s of samples) {
    const {sample, drive}=atSol(s.sol);
    assert.equal(sample,s);
    assert.equal(drive.drive,s.drive);
    assert.equal(drive.sol,s.arrival);
    assert(Math.hypot(...s.point.map((n,i)=>n-drive.points.at(-1)[i]))<0.01);
    assert(s.circle[0]>0 && s.circle[0]<mapFrames.tube.w && s.circle[1]>0 && s.circle[1]<mapFrames.tube.h);
  }
});

test('Depot map projection matches MMGIS localizations, not terrestrial degrees or PIA25682 pixels',()=>{
  const [[e,n],[x,y]] = [samples[0].point,project([77.40843777,18.4534195])];
  const near=(actual,expected)=>assert(Math.abs(actual-expected)<.001);
  near(e*metersPerPixel+4351988,4352069.219);
  near(1093915-n*metersPerPixel,1093773.855);
  near(x*metersPerPixel+4351988,4352107.549);
  near(1093915-y*metersPerPixel,1093820.859);
  assert.notDeepEqual(samples[0].point,samples[0].circle);
  for (const {points} of route) for (const [x,y] of points) {
    assert(x>=0 && x<mapFrames.route.w && y>=0 && y<mapFrames.route.h);
  }
});

test('MMGIS 667/668 repeated drive is counted once and Sol 693 stops at the panorama area',()=>{
  assert.deepEqual(route.map(d=>d.sol),[652,654,658,663,667,670,674,678,681,684,686,693]);
  const between=route.filter(d=>d.sol>firstSol && d.sol<=690);
  assert.equal(between.reduce((sum,d)=>sum+d.path.length,0),172);
  assert.equal(between.reduce((sum,d)=>sum+d.meters,0).toFixed(2),'121.64');
  for (let i=1;i<route.length;i++) assert.deepEqual(route[i-1].path.at(-1),route[i].path[0]);
  const site=expeditionSites['mars-three-forks'];
  const {drive}=atSol(lastSol);
  assert.equal(drive.drive,1208);
  assert.equal(drive.meters,null);
  const [lon,lat]=drive.path.at(-1);
  assert(Math.abs(site.latitude-lat)<.000005 && Math.abs(site.longitude-lon)<.000005);
});

test('Daily scrubber separates travel days from deployment days',()=>{
  assert.equal(atSol(652).sol,653);
  assert.equal(atSol(693).sol,lastSol);
  assert.equal(atSol(720).sol,693);
  assert.equal(atSol(667).sample.name,'Roubion');
  assert.equal(atSol(667).drive.drive,580);
  assert.equal(atSol(668).sample.name,'Coulettes');
  assert.equal(atSol(684).drive.drive,1174);
  assert.equal(atSol(686).sample.name,'Atsah');
  assert.equal(atSol(690).sample.name,'Amalik Witness');
  for (let day=firstSol;day<=lastSol;day++) {
    const {sample,drive}=atSol(day);
    assert(sample.sol<=day && drive.sol<=day);
  }
});
