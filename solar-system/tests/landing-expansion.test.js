import test, {before} from 'node:test';
import {prepareSurfaceTests} from './physical-fixture.js';
before(prepareSurfaceTests);
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { MathUtils, Vector3 } from 'three';
import { landingSites,sitesForBody,defaultSiteId,surfaceFrame,angularDiameter,horizonAngles,bodyBasis,nextDaylight,sunHiddenByParent } from '../src/surface/geometry.js';
import { landableBodyIds } from '../src/surface/sites.js';
import { solarVisibility,surfaceLight } from '../src/surface/SurfaceSky.js';

const altitudeOf=(site,target,offsetMs=0)=>
  horizonAngles(surfaceFrame(site,new Date(Date.parse(site.date)+offsetMs)).targets[target].direction).altitude;

test('every landing site has a decodable local image and never draws the observer body in the sky',async()=>{
  assert.equal(landableBodyIds.length,31);
  assert.equal(Object.keys(landingSites).length,44);
  for(const [siteId,site] of Object.entries(landingSites)){
    assert.equal(site.siteId,siteId,'a site id must match its key');
    const frame=surfaceFrame(site);
    const file=await readFile(new URL(`../../public${site.texture}`,import.meta.url));
    assert.equal(file.toString('ascii',8,12),'WEBP',siteId);
    assert.ok(frame.targets[site.parent],siteId);
    if(site.body)assert.equal(frame.targets[site.body],undefined,siteId);
    for(const target of Object.values(frame.targets))assert.ok(Number.isFinite(target.distanceKm)&&target.distanceKm>0,siteId);
    assert.ok(Number.isFinite(surfaceLight(frame,site,25).brightness),siteId);
  }
});

test('Mercury’s double sunrise uses the upper limb and changes the ground exposure',()=>{
  const site=landingSites['mercury-double-sunrise'];
  const times=['2027-05-01T06:00:00Z','2027-05-09T08:00:00Z','2027-05-15T00:00:00Z'];
  const frames=times.map(time=>surfaceFrame(site,new Date(time)));
  const limb=frames.map(({targets:{Sun}})=>horizonAngles(Sun.direction).altitude+MathUtils.radToDeg(Sun.angularDiameter/2));
  assert.ok(limb[0]>.7 && limb[1]<-.25 && limb[2]>.35, JSON.stringify(limb));
  const daylight=frames.map(frame=>surfaceLight(frame,site,site.referenceSolarAltitude).brightness);
  assert.ok(daylight[0]>daylight[1] && daylight[2]>daylight[1], JSON.stringify(daylight));
});

test('a body may carry several sites and keeps its own-keyed one as the default',()=>{
  assert.deepEqual(sitesForBody('moon').map(s=>s.siteId),['moon','moon-farside','moon-connecting-ridge']);
  assert.deepEqual(sitesForBody('europa').map(s=>s.siteId),['europa','europa-subjovian']);
  for(const bodyId of landableBodyIds){
    const sites=sitesForBody(bodyId);
    assert.ok(sites.length>=1,bodyId);
    for(const site of sites)assert.equal(site.id,bodyId);
    if(bodyId==='phobos') assert.equal(defaultSiteId(bodyId),'phobos-60e','Phobos uses its first registered site as the default');
    else assert.equal(defaultSiteId(bodyId),bodyId,`${bodyId} keeps its original site as the default`);
  }
  const coords=new Set(Object.values(landingSites).map(site=>`${site.id}:${site.latitude},${site.longitude}`));
  assert.equal(coords.size,Object.keys(landingSites).length,'two sites on one body must not share coordinates');
});

test('second sites on one body show a different sky from the first',()=>{
  // Earth is the Moon's parent, so a far-side site is decided by libration alone.
  assert.ok(altitudeOf(landingSites['moon-farside'],'Earth')<-30);
  assert.ok(altitudeOf(landingSites.moon,'Earth')>40);
  // Mutually locked Pluto and Charon: each other's sites sit on opposite hemispheres.
  assert.ok(altitudeOf(landingSites['pluto-charonface'],'Charon')>60);
  assert.ok(altitudeOf(landingSites.pluto,'Charon')<-60);
  // The sub-Jovian point is the highest ground for Jupiter; the first sites sat 55 to 62 degrees from it.
  assert.ok(altitudeOf(landingSites['io-subjovian'],'Jupiter')>80);
  assert.ok(altitudeOf(landingSites.io,'Jupiter')<40);
  assert.ok(altitudeOf(landingSites['europa-subjovian'],'Jupiter')>80);
  assert.ok(altitudeOf(landingSites.europa,'Jupiter')<40);
  assert.ok(altitudeOf(landingSites.charon,'Pluto')>80);
});

test('the two Phobos sites keep the Mars disc and daylight window',()=>{
  const ranges={
    'phobos-60e':{altitude:[27,33],diameter:[41,44]},
    'phobos-311e':{altitude:[38,44],diameter:[41,44]},
  };
  for(const [id,range] of Object.entries(ranges)){
    const site=landingSites[id],frame=surfaceFrame(site,new Date(site.date));
    const marsAltitude=horizonAngles(frame.targets.Mars.direction).altitude;
    const marsDiameter=MathUtils.radToDeg(angularDiameter(site.parentRadiusKm,frame.targets.Mars.distanceKm));
    const sunAltitude=horizonAngles(frame.targets.Sun.direction).altitude;
    assert.ok(marsAltitude>=range.altitude[0]&&marsAltitude<=range.altitude[1],`${id}: Mars ${marsAltitude}`);
    assert.ok(marsDiameter>=range.diameter[0]&&marsDiameter<=range.diameter[1],`${id}: diameter ${marsDiameter}`);
    assert.ok(marsAltitude-marsDiameter/2>0,`${id}: Mars disc must clear the horizon`);
    assert.ok(sunAltitude>8,`${id}: default Sun altitude ${sunAltitude}`);
  }
});

test('synchronous rotation keeps the parent in place at a sub-parent site',()=>{
  for(const id of ['charon','pluto-charonface','io-subjovian','europa-subjovian']){
    const site=landingSites[id], half=site.solarDay*86400000/2;
    const drift=Math.abs(altitudeOf(site,site.parent)-altitudeOf(site,site.parent,half));
    assert.ok(drift<6,`${id}: parent altitude drifts ${drift.toFixed(2)} degrees over half a rotation`);
  }
});

test('Mercury has a slowly moving solar direction and the physically larger Sun',()=>{
  const site=landingSites.mercury,date=new Date(site.date),a=surfaceFrame(site,date),b=surfaceFrame(site,new Date(+date+86400000));
  const diameter=MathUtils.radToDeg(angularDiameter(695700,a.targets.Sun.distanceKm));
  assert.ok(diameter>1.1&&diameter<1.8);
  assert.ok(a.targets.Sun.direction.angleTo(b.targets.Sun.direction)<.12);
  assert.equal(solarVisibility(a,695700,'Sun'),1,'Sun must never eclipse itself');
  assert.equal(a.targets.Mercury,undefined);
});

test('the polar Sun at Mercury stays within a couple of degrees of the horizon',()=>{
  const site=landingSites['mercury-pole'],start=Date.parse(site.date),cycle=site.solarDay*86400000;
  const altitudes=[];
  for(let n=0;n<=96;n++)altitudes.push(horizonAngles(surfaceFrame(site,new Date(start+n*cycle/96)).targets.Sun.direction).altitude);
  assert.ok(Math.max(...altitudes)<4&&Math.min(...altitudes)>-4,`polar Sun reached ${Math.max(...altitudes).toFixed(1)} degrees`);
  // A whole Mercurian year goes by without the Sun climbing; it circles instead.
  assert.ok(Math.max(...altitudes)-Math.min(...altitudes)>2,'the Sun must still travel around the horizon');
});

test('Sputnik Planitia stays on the hemisphere facing away from Charon',()=>{
  for(const date of ['1971-08-01','2000-01-01','2026-09-12','2040-05-20']){
    const f=surfaceFrame(landingSites.pluto,new Date(date));
    assert.ok(horizonAngles(f.targets.Charon.direction).altitude < -65);
    assert.ok(Math.abs(f.targets.Charon.distanceKm-20700)<400);
  }
});

test('outer moon parent sizes retain physical scale with independently changing IAU attitudes',()=>{
  for(const [id,min,max] of [['titan',5,6],['enceladus',27,30],['miranda',21,24]]){
    const site=landingSites[id],a=surfaceFrame(site),b=surfaceFrame(site,new Date(Date.parse(site.date)+86400000));
    const size=MathUtils.radToDeg(angularDiameter(site.parentRadiusKm,a.targets[site.parent].distanceKm));
    assert.ok(size>min&&size<max,`${id}: ${size}`);
    assert.notDeepEqual(a.targets[site.parent].direction.toArray(),b.targets[site.parent].direction.toArray(),'geometric libration remains; precise amplitude is checked against CSPICE');
    assert.ok(a.targets.Sun.direction.angleTo(b.targets.Sun.direction)>.01,id);
    const basis=bodyBasis(site.body,new Date(site.date));
    assert.ok(Math.abs(basis.prime.dot(basis.north))<1e-12);
  }
});

test('the Phoenix site is in polar day at its own landing date',()=>{
  const site=landingSites['mars-phoenix'],start=Date.parse(site.date),sol=site.solarDay*86400000;
  const altitudes=[];
  for(let n=0;n<48;n++)altitudes.push(horizonAngles(surfaceFrame(site,new Date(start+n*sol/48)).targets.Sun.direction).altitude);
  assert.ok(Math.min(...altitudes)>0,`the Sun sets at the polar site: ${Math.min(...altitudes).toFixed(1)} degrees`);
  assert.ok(Math.max(...altitudes)<60,'the polar Sun must stay low');
});

test('the moon-viewer site on Earth lands at night with a half-degree Moon already up',()=>{
  const site=landingSites.earth,frame=surfaceFrame(site);
  const moon=frame.targets.Moon;
  assert.ok(moon,'the Moon must be a computed neighbour from the ground');
  const diameter=MathUtils.radToDeg(moon.angularDiameter);
  assert.ok(diameter>.45&&diameter<.62,`the Moon spans ${diameter.toFixed(3)} degrees`);
  assert.ok(horizonAngles(moon.direction).altitude>8,'the default instant has the Moon above the cloud sea');
  assert.ok(horizonAngles(frame.targets.Sun.direction).altitude<-8,'the default instant is night');
  // 满月窗口：月亮几乎正对太阳的反方向，亮度比例接近 1。
  const elongation=moon.direction.angleTo(frame.targets.Sun.direction);
  assert.ok(elongation>2.9&&elongation<3.4,'the default instant is near full moon');
});

test('moonlight lifts the ground only where the site opts in',()=>{
  // Pure geometry fixture: the Sun sits 30 degrees below the horizon; the full
  // Moon is its exact opposite (30 degrees up, azimuth 180 away), the new Moon
  // sits at the Sun's position where a night side puts it anyway.
  const direction=(azimuth,altitude)=>new Vector3(Math.sin(azimuth)*Math.cos(altitude),Math.sin(altitude),-Math.cos(azimuth)*Math.cos(altitude));
  const frame=(moonAzimuth,moonAltitude)=>({targets:{
    Sun:{direction:direction(0,-30*Math.PI/180),distanceKm:1.496e8},
    Moon:{direction:direction(moonAzimuth,moonAltitude),distanceKm:3.844e8}}});
  const viewer={nightFloor:.025,moonlight:.15,parent:'Sun',parentRadiusKm:695700};
  const plain={nightFloor:.025,parent:'Sun',parentRadiusKm:695700};
  const full=surfaceLight(frame(Math.PI,30*Math.PI/180),viewer,25).brightness;
  const dark=surfaceLight(frame(0,-30*Math.PI/180),viewer,25).brightness;
  assert.ok(full>.09,`a full moon high in the sky lifts the ground, got ${full.toFixed(3)}`);
  assert.ok(Math.abs(dark-.025)<1e-9,`a new moon leaves the night floor, got ${dark.toFixed(4)}`);
  assert.ok(Math.abs(surfaceLight(frame(Math.PI,30*Math.PI/180),plain,25).brightness-.025)<1e-9,'sites without the opt-in stay at the floor');
  assert.ok(surfaceLight(frame(Math.PI,30*Math.PI/180),viewer,25).stars<1.2,'the full moon also dims the star field');
});

test('daylight jump advances a night landing to an actually illuminated time',()=>{
  for(const id of ['mars','mercury','io']){
    const site=landingSites[id],start=Date.parse(site.date),time=nextDaylight(site,start);
    assert.ok(time>start,id);
    assert.ok(horizonAngles(surfaceFrame(site,new Date(time)).targets.Sun.direction).altitude>8,id);
  }
  // When local terrain blocks low elevations, nextDaylight must climb clear of the ridge in one click.
  const mars = landingSites.mars;
  const nightStart = Date.parse('2026-12-07T07:23:00Z') + 12 * 3600000;
  const cleared = nextDaylight(mars, nightStart, undefined, { isOccluded: (_az, alt) => alt < 35 });
  assert.ok(cleared > nightStart);
  const clearedAlt = horizonAngles(surfaceFrame(mars, new Date(cleared)).targets.Sun.direction).altitude;
  assert.ok(clearedAlt >= 35, `expected Sun to clear 35° terrain ridge, got ${clearedAlt.toFixed(1)}°`);
  // Clicking again from already-bright midday advances to the next solar day's bright window (not +15 min downward).
  const nextCycle = nextDaylight(mars, cleared, undefined, { isOccluded: (_az, alt) => alt < 35 });
  assert.ok(nextCycle - cleared > 12 * 3600000, `expected next solar day jump, got ${((nextCycle - cleared) / 3600000).toFixed(2)}h`);
  assert.ok(horizonAngles(surfaceFrame(mars, new Date(nextCycle)).targets.Sun.direction).altitude >= 35);
});

test('the daylight jump never lands inside the parent\'s shadow',()=>{
  // At a sub-parent site the Sun passes behind the parent once per orbit; jumping to
  // the highest Sun would land in that eclipse, which is dark ground, not daylight.
  for(const id of ['io-subjovian','europa-subjovian','io','europa','enceladus']){
    const site=landingSites[id],start=Date.parse(site.date),time=nextDaylight(site,start);
    if(time===null)continue;
    const frame=surfaceFrame(site,new Date(time));
    assert.equal(sunHiddenByParent(frame,site),false,`${id}: daylight jump landed behind ${site.parent}`);
  }
  // The occultation itself is real and must not be optimised away: the sub-Jovian
  // point really does lose the Sun once an orbit.
  const site=landingSites['europa-subjovian'],start=Date.parse(site.date),cycle=site.solarDay*86400000;
  let hidden=0;
  for(let n=0;n<=240;n++){
    const time=start+n*cycle/240;
    if(sunHiddenByParent(surfaceFrame(site,new Date(time)),site))hidden++;
  }
  assert.ok(hidden>0,'the parent must still be able to occult the Sun');
});

test('Triton and Iapetus sites honor NEP098/SAT441 sky scale, daylight, and sunlit wide-open Saturn rings',()=>{
  const triton=landingSites.triton,tf=surfaceFrame(triton);
  const nepAlt=horizonAngles(tf.targets.Neptune.direction).altitude;
  const nepDiam=MathUtils.radToDeg(angularDiameter(triton.parentRadiusKm,tf.targets.Neptune.distanceKm));
  assert.ok(nepAlt>28&&nepAlt<32,`Triton Neptune altitude ${nepAlt}`);
  assert.ok(nepDiam>7.8&&nepDiam<8.2,`Triton Neptune diameter ${nepDiam}`);
  assert.ok(horizonAngles(tf.targets.Sun.direction).altitude>10,'Triton default instant is sunlit');
  assert.equal(sunHiddenByParent(tf,triton),false);

  const iapetus=landingSites.iapetus,ifrm=surfaceFrame(iapetus);
  const sat=ifrm.targets.Saturn;
  const satAlt=horizonAngles(sat.direction).altitude;
  const satDiam=MathUtils.radToDeg(angularDiameter(iapetus.parentRadiusKm,sat.distanceKm));
  assert.ok(satAlt>27&&satAlt<35,`Iapetus Saturn altitude ${satAlt}`);
  assert.ok(satDiam>1.8&&satDiam<2.0,`Iapetus Saturn diameter ${satDiam}`);
  assert.ok(horizonAngles(ifrm.targets.Sun.direction).altitude>15,'Iapetus default instant is sunlit');
  assert.equal(sunHiddenByParent(ifrm,iapetus),false);
  const los=sat.positionKm.clone().sub(ifrm.observerKm).normalize();
  const bObs=-MathUtils.radToDeg(Math.asin(MathUtils.clamp(los.dot(sat.orientation.north),-1,1)));
  const bSun=-MathUtils.radToDeg(Math.asin(MathUtils.clamp(sat.positionKm.clone().normalize().dot(sat.orientation.north),-1,1)));
  assert.ok(Math.abs(bObs)>14&&bObs*bSun>0,`expected sunlit wide-open Saturn rings on Iapetus, got B_obs=${bObs}, B_sun=${bSun}`);
});

test('2026-12-07 9-site batch honors horizon framing, angular scale, and daylight windows',()=>{
  const expected = [
    ['mimas',    'Saturn',  [4, 9],    [36, 39], true],
    ['amalthea', 'Jupiter', [8, 13],   [44, 47], true],
    ['metis',    'Jupiter', [8, 13],   [65, 68], true],
    ['proteus',  'Neptune', [7, 12],   [23, 26], true],
    ['ganymede', 'Jupiter', [5, 10],   [7, 8.2], false],
    ['hyperion', 'Saturn',  [10, 16],  [4.0, 5.2], false],
    ['pan',      'Saturn',  [18, 24],  [50, 53], true],
  ];
  for (const [id, parent, altRange, diamRange, halfBuried] of expected) {
    const site = landingSites[id], f = surfaceFrame(site);
    const pAlt = horizonAngles(f.targets[parent].direction).altitude;
    const pDiam = MathUtils.radToDeg(angularDiameter(site.parentRadiusKm, f.targets[parent].distanceKm));
    const sAlt = horizonAngles(f.targets.Sun.direction).altitude;
    assert.ok(pAlt >= altRange[0] && pAlt <= altRange[1], `${id} ${parent} alt ${pAlt}`);
    assert.ok(pDiam >= diamRange[0] && pDiam <= diamRange[1], `${id} ${parent} diam ${pDiam}`);
    assert.ok(sAlt > 9, `${id} default Sun alt ${sAlt}`);
    assert.equal(sunHiddenByParent(f, site), false, `${id} must not default inside eclipse`);
    if (halfBuried) {
      assert.ok(pAlt - pDiam / 2 < 0, `${id}: expected lower limb buried below horizon (${pAlt} - ${pDiam/2})`);
    }
  }
  for (const id of ['haumea', 'vesta']) {
    const site = landingSites[id], f = surfaceFrame(site);
    assert.ok(horizonAngles(f.targets.Sun.direction).altitude > 14, `${id} default instant is sunlit`);
  }
});
