import test from 'node:test';
import assert from 'node:assert/strict';
import {
  INITIAL, INNER, OUTER, PRESETS, SPAN, MAX_ZOOM, SOURCE,
  frame, sampleDomain, profile, readStar, transmission,
} from '../src/missions/rings-experiment.js';
import { RING_TAU_PROFILE } from '../src/ring-optical-depth.js';
import { chartX, percent } from '../src/missions/rings-plot.js';

const near = (a,b,eps=1e-9) => assert.ok(Math.abs(a-b)<=eps,`${a} ≠ ${b}`);

test('ring photometer: direct unscattered beam, not reflected ring brightness', () => {
  assert.equal(transmission(0,5),1);
  near(transmission(.5,90),Math.exp(-.5));
  near(transmission(.5,30),Math.exp(-1));
  for (const a of [0, -1, NaN, 90.1]) assert.throws(()=>transmission(1,a),RangeError);
  assert.throws(()=>transmission(-1,18),RangeError);
  assert.equal(percent(0),'<0.1');
  assert.equal(percent(1),'>99.9');
  const gap=readStar(133600,18), b=readStar(106055,18);
  assert.equal(gap.name,'恩克缝');
  near(gap.depth,.003);
  near(gap.transmission,.99033876855);
  assert.equal(b.name,'B 环');
  near(b.depth,6.681);
  assert.ok(b.transmission < 1e-8 && readStar(133400,18).transmission < .1);
  assert.ok(readStar(77875,18).transmission < 1e-4 && readStar(77855,18).transmission > .9);
  assert.ok(readStar(119000,90).transmission > readStar(119000,18).transmission);
});

test('ring photometer: archivally flagged bins stay distinguishable from measurements', () => {
  assert.equal(SOURCE.product,'UVIS_HSP_2008_210_BETCEN_E_TAU01KM.TAB');
  assert.equal(SOURCE.ringEventElevationDeg,66.7);
  assert.equal(SOURCE.radialResolutionKm,1);
  assert.equal(readStar(88567,18).note,'坏点插值');
  assert.equal(readStar(133550,18).note,'插值点');
  assert.equal(readStar(133600,18).note,'低于检测下限');
  assert.equal(readStar(99104,18).note,'达到检测上限');
  const counts={};
  for(let r=INNER;r<=OUTER;r++) {
    const star=readStar(r,18);
    counts[star.note]=(counts[star.note]||0)+1;
    assert.equal(star.depth,RING_TAU_PROFILE.tau[r-INNER]/RING_TAU_PROFILE.scale);
  }
  assert.deepEqual(counts,{'实测剖面':60780,'坏点插值':17,'插值点':2316,'低于检测下限':2713,'达到检测上限':296});
  assert.equal(counts['插值点']+counts['坏点插值'],RING_TAU_PROFILE.interpolatedSamples);
});

test('ring photometer: chart, image and cursor share the selected radius at edge zooms', () => {
  for (const [radius,z] of [[INNER,2000],[OUTER,MAX_ZOOM],[100000,.1],[101010,3.12],...PRESETS.map(p=>[p.radius,p.zoom])]) {
    const state=sampleDomain({...INITIAL,radius},z);
    const span=SPAN/state.zoom;
    assert.ok(state.left>=INNER && state.left+span<=OUTER+1e-6);
    assert.ok(span>=129 && span<=SPAN);
    for (const [width,height] of [[320,390],[390,650],[568,218],[1280,510]]) {
      const f=frame(state,width,height);
      near(f.radiusAt(f.xAt(radius)),radius);
      assert.ok(f.xAt(radius)>=43 && f.xAt(radius)<=width-43);
      const cx=chartX(state,width);
      assert.ok(cx>=0&&cx<width);
      const bins=width*2;
      const line=profile(state,bins);
      for (let j=0; j<line.length; j+=3) {
        assert.ok(0<=line[j] && line[j]<=line[j+1] && line[j+1]<=line[j+2] && line[j+2]<=1);
      }
      const index=Math.min(bins-1,Math.floor((radius-state.left)*bins/span))*3;
      const t=readStar(radius,state.elevation).transmission;
      assert.ok(t>=line[index]-1e-6&&t<=line[index+2]+1e-6);
    }
  }
});
