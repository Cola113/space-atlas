import test from 'node:test';
import assert from 'node:assert/strict';
import { coordinateText, defaultView, durationText, forecast, initialIndex, orthographic,
  pickSample, samples } from '../src/eclipse-2027/model.js';

// Independent spot checks transcribed directly from Fred Espenak / NASA GSFC:
// https://eclipse.gsfc.nasa.gov/SEpath/SEpath2001/SE2027Aug02Tpath.html
test('All regularly timed rows remain ordered; preserve a missing northern limit', () => {
  assert.equal(forecast.date, '2027-08-02');
  assert.equal(forecast.scale, 'UT');
  assert.equal(samples.length, 102);
  for (const [i, sample] of samples.entries()) {
    const [hours, minutes] = sample.time.split(':').map(Number);
    assert.equal(60 * hours + minutes, 506 + 2 * i);
    assert.ok(sample.center && sample.south && (sample.north || i === 101));
    if (sample.north) assert.ok(sample.north.lat > sample.center.lat);
    if (i < 101) assert.ok(sample.center.lat > sample.south.lat);
    assert.ok(sample.width > 200 && sample.width < 270);
    assert.ok(sample.seconds > 180 && sample.seconds < 390);
  }
  assert.equal(samples[0].time, '08:26');
  assert.equal(coordinateText(samples[0].center), '30°29.3′N  36°14.0′W');
  assert.equal(samples[0].seconds, 204.6);
  const peak = samples[initialIndex];
  assert.equal(peak.time, '10:00');
  assert.equal(coordinateText(peak.north), '27°51.4′N  31°44.0′E');
  assert.equal(coordinateText(peak.center), '26°53.3′N  31°00.8′E');
  assert.equal(coordinateText(peak.south), '25°55.3′N  30°18.2′E');
  assert.equal(peak.width, 257);
  assert.equal(durationText(peak.seconds), '6 分 23.2 秒');
  const last = samples.at(-1);
  assert.equal(last.time, '11:48');
  assert.equal(last.north, null);
  assert.equal(coordinateText(last.center), '11°06.1′S  86°25.2′E');
  assert.equal(coordinateText(last.south), '11°02.4′S  83°31.9′E');
  assert.equal(last.width, 211);
  assert.equal(last.seconds, 194.9);
});

test('Globe projects north upward and east right; horizon rejects far-side selection', () => {
  const neutral = orthographic({lat:0,lon:0,zoom:1}, 300, 400);
  assert.deepEqual(neutral.project({lat:0,lon:0}), {x:150,y:200});
  assert.equal(neutral.project({lat:0,lon:160}), null);
  assert.equal(neutral.project(null), null);
  assert.equal(neutral.invert(299, 399), null);
  assert.ok(neutral.project({lat:4,lon:0}).y < 200);
  assert.ok(neutral.project({lat:0,lon:2}).x > 150);
  const overview = orthographic(defaultView(), 400, 300);
  for (const [index, sample] of samples.entries()) {
    for (const boundary of ['north','center','south']) {
      const point = sample[boundary];
      if (!point) continue;
      const {x,y} = overview.project(point);
      assert.ok(x > 0 && x < 400 && y > 0 && y < 300);
      const inverse = overview.invert(x,y);
      assert.ok(Math.abs(inverse.lat - point.lat) < 1e-8);
      assert.ok(Math.abs(inverse.lon - point.lon) < 1e-8);
      assert.deepEqual(pickSample(overview,x,y), {index,boundary});
    }
  }
  assert.equal(pickSample(overview,0,0), null);
});

test('Projected focus remains centered even at high zoom or near poles', () => {
  for (const point of [samples[initialIndex].north, samples.at(-1).south, {lat:-84.85, lon:179.4}]) {
    const view = orthographic({...point,zoom:12}, 450, 510);
    const center = view.project(point);
    assert.ok(Math.abs(center.x - view.cx) < 1e-8);
    assert.ok(Math.abs(center.y - view.cy) < 1e-8);
  }
});
