import test from 'node:test';
import assert from 'node:assert/strict';
import { coveredArea, eclipseAt, localSky } from '../src/eclipse-2027/local-sky.js';
import { samples } from '../src/eclipse-2027/model.js';

test('Solar area lost to the Moon matches disjoint, contained and intersecting discs', () => {
  assert.equal(coveredArea(2, 1), 0);
  assert.equal(coveredArea(0, 1.07), 1);
  assert.equal(coveredArea(.1, .5), .25);
  // Two unit circles one radius apart cut out two 120-degree sectors.
  assert.ok(Math.abs(coveredArea(1, 1) - (2/3 - Math.sqrt(3)/(2*Math.PI))) < 1e-12);
  for (const ratio of [1.065, 1.079]) {
    let last = 1;
    for (let i = 0; i <= 215; i++) {
      const covered = coveredArea(i/100, ratio);
      assert.ok(covered >= 0 && covered <= last);
      last = covered;
    }
    assert.equal(last, 0);
  }
});

// Independent central-line apparent diameter ratios, solar altitude and
// azimuth from the columns not in path.json. Fred Espenak, NASA GSFC:
// https://eclipse.gsfc.nasa.gov/SEpath/SEpath2001/SE2027Aug02Tpath.html
test('The same local sky geometry yields totality at three GSFC stops', () => {
  for (const [time, ratio, altitude, azimuth] of [
    ['08:40',1.070,31,89], ['10:00',1.079,81,177], ['11:40',1.068,23,291],
  ]) {
    const index = samples.findIndex(row => row.time === time);
    const site = eclipseAt(index);
    const sky = localSky(site,500);
    assert.equal(sky.phase, 'total');
    assert.ok(Math.abs(sky.ratio-ratio) < .0015);
    assert.ok(Math.abs(sky.altitude-altitude) < .6);
    assert.ok(Math.abs(sky.azimuth-azimuth) < .7);
    const cover = localSky(site,200), reveal = localSky(site,800);
    assert.ok(cover.dx*reveal.dx + cover.dy*reveal.dy < 0, 'occulter crosses the disc');
    for (const p of [400,600])
      assert.ok(Math.abs(localSky(site,p).gap) < .001, 'limbs must meet at internal contacts');
  }
});

test('Each of 102 fixed observers agrees with the GSFC passage, but does not reuse its timing', () => {
  for (const [i, sample] of samples.entries()) {
    const site=eclipseAt(i);
    const peak=localSky(site,500);
    assert.equal(site.observer.latitude,sample.center.lat);
    assert.equal(site.observer.longitude,sample.center.lon);
    assert.ok(Math.abs((peak.track-i)*120) < 7);
    assert.ok(Math.abs((site.end-site.begin)/1000 - sample.seconds) < 5);
    assert.equal(peak.phase,'total');
    assert.equal(peak.covered, 1);
    assert.ok(peak.distance < .003);
    assert.equal(localSky(site,300).phase,'cover');
    assert.equal(localSky(site,700).phase,'reveal');
    let prev=-Infinity;
    for (const [position] of site.keys) {
      const state=localSky(site,position);
      assert.ok(state.altitude > .34, 'never draw an invisible sunrise or sunset contact');
      assert.ok(state.track > prev);
      prev=state.track;
    }
  }
  // No extrapolation of the moving shadow past the original table.
  assert.ok(localSky(eclipseAt(0),0).track < 0);
  assert.ok(localSky(eclipseAt(101),1000).track > 101);
});
