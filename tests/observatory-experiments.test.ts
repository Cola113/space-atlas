import test from 'node:test';
import assert from 'node:assert/strict';
import {
  overlapArea,
  limbDarkenedIntensity,
  meanStellarIntensity,
  occultedFlux,
  transitDurationHours,
  transitExposureSample,
  transitContactsHours,
  transitSample,
  transitWindowHours,
  TRANSIT_BANDS,
  SPITZER_EXPOSURE_MINUTES,
} from '../pillars-of-creation/src/transit-model';
import { defaultStructure, PILLAR_PARTS, pillarPartAtDepth, validateStructure } from '../pillars-of-creation/src/pillar-structure';
import { TRAPPIST1_PLANETS, TRAPPIST1_STAR, trappistOrbitState } from '../pillars-of-creation/src/trappist1';
import { AU_KM, EARTH_RADIUS_KM, SOLAR_RADIUS_KM } from '../pillars-of-creation/src/astronomical-units';

test('TRAPPIST-1 constants follow the cited Agol tables and IAU nominal radii', () => {
  assert.equal(AU_KM,149597870.7);
  assert.equal(EARTH_RADIUS_KM,6378.1);
  assert.equal(SOLAR_RADIUS_KM,695700);
  // Agol et al. (2021), Tables 2, 5, 6 and 7. The tabulated marginal
  // radius-ratio medians need not equal the ratio of rounded radius medians.
  const periods=[1.5108213441174134,2.421950583840937,4.049193371169735,6.101020579535407,9.207561404953193,12.352405680384926,18.772977044536184];
  const ratios=[.08590,.08440,.06063,.07079,.08040,.08692,.05809];
  const impacts=[.095,.109,.063,.191,.312,.379,.378];
  TRAPPIST1_PLANETS.forEach((p,i)=>{
    assert.equal(p.periodDays,periods[i]);
    assert.equal(p.impactParameter,impacts[i]);
    assert.ok(Math.abs(p.radiusEarth*EARTH_RADIUS_KM/TRAPPIST1_STAR.radiusKm/ratios[i]-1)<.001);
  });
});

test('TRAPPIST-1 orbit states use fit-derived eccentricity vectors and transit epochs', () => {
  for(const p of TRAPPIST1_PLANETS) {
    const atTransit=trappistOrbitState(p,p.transitEpochOffsetDays);
    assert.ok(Math.abs(atTransit.xAu)<1e-12,p.id+' transit alignment');
    assert.ok(atTransit.yAu>0,p.id+' planet in front at fitted transit epoch');
    assert.ok(atTransit.eccentricity>0&&atTransit.eccentricity<.01,p.id+' eccentricity vector');
    const afterOrbit=trappistOrbitState(p,p.transitEpochOffsetDays+p.periodDays);
    assert.ok(Math.hypot(afterOrbit.xAu-atTransit.xAu,afterOrbit.yAu-atTransit.yAu)<1e-10,p.id+' closes one Keplerian orbit');
  }
});

test('Spitzer band profiles use the published limb-darkening medians and disk normalization', () => {
  assert.deepEqual(TRANSIT_BANDS.map(({id,u1,u2})=>({id,u1,u2})),[
    {id:'irac-36',u1:.161,u2:.20},
    {id:'irac-45',u1:.218,u2:.021},
  ]);
  for(const band of TRANSIT_BANDS) {
    assert.equal(limbDarkenedIntensity(1,band.id),1);
    assert.ok(Math.abs(limbDarkenedIntensity(0,band.id)-(1-band.u1-band.u2))<1e-14);
    assert.ok(Math.abs(meanStellarIntensity(band.id)-(1-band.u1/3-band.u2/6))<1e-14);
    assert.ok(occultedFlux(.08,1.2,band.id)===0);
    assert.ok(occultedFlux(.08,0,band.id)>.08**2,'the bright stellar center produces a deeper central transit');
  }
  assert.equal(SPITZER_EXPOSURE_MINUTES,2.15);
  const planet=TRAPPIST1_PLANETS[3],star=TRAPPIST1_STAR.radiusKm;
  const short=transitSample(planet,star,0,.191,'irac-36');
  const long=transitSample(planet,star,0,.191,'irac-45');
  assert.ok(short.deficit>long.deficit,'the distinct band profiles change the measured transit depth');
  assert.equal(transitSample(planet,star,0,.191,'irac-36').stage,'完全进入');
  const contacts=transitContactsHours(planet,star,.191)!;
  const atContact=transitSample(planet,star,contacts.first,.191,'irac-36');
  const exposureAtContact=transitExposureSample(planet,star,contacts.first,.191,'irac-36');
  assert.equal(atContact.deficit,0);
  assert.ok(exposureAtContact.deficit>0,'finite exposures blend ingress with the out-of-transit baseline');
  assert.ok(exposureAtContact.deficit<short.deficit);
});

// Independent midpoint integration of vertical circle intersections. This does
// not reuse the closed-form circle-overlap expression used by the experiment.
function integratedOverlap(r: number, s: number, d: number) {
  const left = Math.max(-r,d-s), right = Math.min(r,d+s);
  if (right <= left) return 0;
  const n = 30000, dx = (right-left)/n;
  let sum = 0;
  for (let i=0;i<n;i++) {
    const x = left+(i+.5)*dx;
    sum += 2*Math.min(Math.sqrt(Math.max(0,r*r-x*x)),Math.sqrt(Math.max(0,s*s-(x-d)**2)))*dx;
  }
  return sum;
}

test('circle overlap agrees with independent numerical area integration', () => {
  for (const [r,s,d] of [[1,.08,0],[1,.08,.95],[1,.08,1],[1,.08,1.079],[1,1,.7],[1,2,1.7],[2,1,1.7]]) {
    const area = overlapArea(r,s,d);
    assert.ok(Math.abs(area-integratedOverlap(r,s,d)) < 2e-6, `${r},${s},${d} yielded ${area}`);
    assert.ok(Math.abs(area-overlapArea(s,r,d)) < 1e-13);
  }
  assert.equal(overlapArea(1,.1,1.1),0);
  assert.equal(overlapArea(1,.1,4),0);
  assert.equal(overlapArea(1,.1,0),Math.PI*.01);
  for (const args of [[0,1,0],[1,-1,0],[1,1,-1],[NaN,1,0],[1,1,Infinity]]) assert.equal(overlapArea(...args as [number,number,number]),0);
});

test('all seven transit curves preserve physical radius ratios and contact geometry', () => {
  const starKm = TRAPPIST1_STAR.radiusKm;
  for (const p of TRAPPIST1_PLANETS) {
    const k = p.radiusEarth*EARTH_RADIUS_KM/starKm;
    const center = transitSample(p,starKm,0,0);
    assert.ok(Math.abs(center.deficit-occultedFlux(k,0)) < 1e-13,p.id);
    assert.ok(center.deficit>k*k,p.id+' limb darkening brightens the central transit chord');
    assert.ok(center.deficit>.003 && center.deficit<.009,p.id);
    for (const b of [0,.25,.8,1,1+k*.9]) {
      const contacts=transitContactsHours(p,starKm,b);
      assert.ok(contacts,p.id+' contacts');
      const duration=contacts.fourth-contacts.first;
      assert.ok(duration>0 && duration<p.periodDays*24*.02,p.id);
      assert.ok(Math.abs(transitSample(p,starKm,0,b).separation-b)<5e-8,p.id+' fitted impact parameter');
      for (const [time,insideTime,outsideTime] of [[contacts.first,contacts.first*.999,contacts.first*1.001],[contacts.fourth,contacts.fourth*.999,contacts.fourth*1.001]] as const) {
        const contact = transitSample(p,starKm,time,b);
        assert.ok(Math.abs(contact.separation-(1+k))<1e-11,p.id+' contact');
        assert.ok(contact.deficit<1e-9,p.id+' first/fourth contact');
        assert.ok(transitSample(p,starKm,insideTime,b).deficit>0,p.id+' inside contact');
        assert.equal(transitSample(p,starKm,outsideTime,b).deficit,0);
      }
      assert.equal(duration,transitDurationHours(p,starKm,-b));
    }
    assert.equal(transitDurationHours(p,starKm,1+k),0);
    assert.equal(transitDurationHours(p,starKm,1.2),0);
    assert.equal(transitSample(p,starKm,0,1.2).flux,1);
    const rear = transitSample(p,starKm,p.periodDays*12,0);
    assert.equal(rear.front,false);
    assert.equal(rear.flux,1,'planet behind star must not cause transit loss');
    const span = transitWindowHours(p,starKm);
    assert.equal(transitSample(p,starKm,-span/2).flux,1);
    assert.equal(transitSample(p,starKm,span/2).flux,1);
    for (let i=0;i<200;i++) {
      const t = span*i/200;
      const a = transitSample(p,starKm,t,.25), b = transitSample(p,starKm,-t,.25);
      assert.ok(Math.abs(a.flux-b.flux)<.001,p.id+' low-eccentricity curve stays nearly symmetric');
      assert.ok(a.flux>=0 && a.flux<=1);
    }
    const ingress = transitSample(p,starKm,transitContactsHours(p,starKm,0)!.first*.98,0);
    assert.equal(ingress.stage,'进入恒星圆面');
    assert.equal(transitSample(p,starKm,p.periodDays*24+transitContactsHours(p,starKm,0)!.first*.98,0).stage,ingress.stage);
  }
});

test('grazing geometry reduces duration and central depth continuously', () => {
  for (const p of TRAPPIST1_PLANETS) {
    const star = TRAPPIST1_STAR.radiusKm;
    assert.ok(transitDurationHours(p,star,.8)<transitDurationHours(p,star,0));
    assert.ok(transitSample(p,star,0,1).deficit<transitSample(p,star,0,0).deficit);
    assert.ok(transitSample(p,star,0,1).deficit>0);
    assert.equal(transitDurationHours(p,star,NaN),0);
    assert.equal(transitDurationHours(p,0,0),0);
  }
});

test('transit contact markers follow the projected orbit and omit inner contacts for grazing events', () => {
  const planet=TRAPPIST1_PLANETS[3],star=TRAPPIST1_STAR.radiusKm;
  const contacts=transitContactsHours(planet,star,planet.impactParameter);
  assert.ok(contacts);
  assert.ok(contacts.first<contacts.second!&&contacts.second!<0&&contacts.third!>0&&contacts.third!<contacts.fourth);
  assert.ok(Math.abs((contacts.fourth-contacts.first)-transitDurationHours(planet,star,planet.impactParameter))<1e-9);
  const circular=transitContactsHours({periodDays:planet.periodDays,semiMajorAu:planet.semiMajorAu,radiusEarth:planet.radiusEarth},star,planet.impactParameter)!;
  assert.ok(Math.abs((contacts.fourth-contacts.first)-(circular.fourth-circular.first))>.001,'fit eccentricity changes the model contact duration');
  const grazing=transitContactsHours(planet,star,1-planet.radiusEarth*EARTH_RADIUS_KM/star+.005);
  assert.ok(grazing);
  assert.equal(grazing.second,null);
  assert.equal(grazing.third,null);
  assert.equal(transitContactsHours(planet,star,1.2),null);
});

test('structure selection and clipping sanitize shared state without mutating defaults', () => {
  const baseline = defaultStructure();
  assert.deepEqual(validateStructure(undefined),baseline);
  assert.deepEqual(validateStructure({ selected: 99, isolated: true, opacity: NaN, cut: Infinity }),baseline);
  assert.deepEqual(validateStructure({ selected: -1, isolated: true }),baseline);
  assert.equal(validateStructure({selected: 1.5}).selected,-1);
  const state = validateStructure({selected: 2,isolated: true,opacity: 4,clipping: true,cut: -999,axis: 'height'});
  assert.deepEqual(state,{selected: 2,isolated: true,opacity: 1,clipping: true,cut: -48,axis: 'height'});
  assert.equal(validateStructure({opacity: -.2}).opacity,.08);
  assert.equal(validateStructure({cut: 999}).cut,80);
  assert.deepEqual(defaultStructure(),baseline);
  assert.equal(PILLAR_PARTS.length,4);
  for (let i=0;i<PILLAR_PARTS.length;i++) {
    const p = PILLAR_PARTS[i];
    assert.equal(pillarPartAtDepth(p.center[2]),i);
    assert.ok(p.center[2]>=p.range[0] && p.center[2]<=p.range[1]);
    if(i) assert.equal(PILLAR_PARTS[i-1].range[1],p.range[0]);
  }
});
