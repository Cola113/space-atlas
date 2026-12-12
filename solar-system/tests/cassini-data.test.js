import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cassiniStateAt, loadCassiniE21 } from '../src/missions/cassini-e21.js';

const near = (actual, reference, tolerance) =>
  assert.ok(Math.abs(actual - reference) <= tolerance, `${actual} vs ${reference} ± ${tolerance}`);
const vectorNear = (value, expected, eps) => {
  assert.equal(value.length, 3);
  near(Math.hypot(...value.map((x, i) => x - expected[i])), 0, eps);
};

test('E-21 reproduces CSPICE reference states and normal altitude, including off-grid samples', async () => {
  const d = await loadCassiniE21();
  assert.deepEqual(d.radii, [256.21, 251.39, 248.63]);
  assert.equal(new Date(d.startMs).toISOString(), '2015-10-28T15:19:42.000Z');
  assert.equal(d.endMs - d.startMs, 360000);
  assert.equal(new Date(d.closestMs).toISOString(), '2015-10-28T15:22:41.541Z');
  // CSPICE N0067 spkezr(-82, ET, IAU_ENCELADUS, NONE, 602) + nearpt;
  // speed evaluated separately with spkezr in the non-rotating J2000 frame.
  for (const [dt, p, v, alt, speed] of [
    [0,[1510.4451178,245.4981354,-266.3623523],[-8.33267943,-1.62411234,-0.16259901],1297.406658,8.48887859],
    [123456,[480.4742201,51.7282449,-286.4185945],[-8.35319450,-1.51495486,-0.16214080],307.572414,8.48919816],
    [179541,[11.6982323,-31.8447533,-295.4649671],[-8.36335496,-1.46516384,-0.15972203],48.733695,8.49045498],
    [301400,[-1008.4597317,-203.7348047,-314.6596752],[-8.38018503,-1.35615701,-0.15685526],820.486815,8.48870890],
    [360000,[-1499.7913781,-281.6744747,-323.8476967],[-8.38882695,-1.30389432,-0.15674022],1304.269170,8.48884181],
  ]) {
    const frame = cassiniStateAt(d, d.startMs + dt);
    vectorNear(frame.position, p, 5e-6);
    vectorNear(frame.velocity, v, 1e-6);
    near(frame.altitudeKm, alt, 5e-6);
    near(frame.speedKmS, speed, 1.1e-5);
    near(frame.rangeKm, Math.hypot(...p), 5e-6);
  }
  const at = dt => cassiniStateAt(d, d.closestMs + dt);
  assert.ok(at(-100).altitudeKm > at(0).altitudeKm && at(100).altitudeKm > at(0).altitudeKm);
  assert.ok(at(55).rangeKm < at(0).rangeKm, 'closest centre is not closest reference surface');
  assert.ok(at(0).sun[2] > 0, 'north is sunlit, not the south pole');
  vectorNear(d.saturn, [237658.28, -17447.9321, -0.1225], 0.01);
  vectorNear(d.sun, [977514238, 933395077, 642315272], 2);
  assert.ok(at(-100000).sun[0] < d.sun[0] && at(100000).sun[0] > d.sun[0]);
});

test('E-21 keeps UTC INMS C2 samples discrete, including zeros and the gap at closest approach', async () => {
  const d = await loadCassiniE21();
  const { samples } = d;
  assert.equal(samples.length, 121);
  assert.equal(samples.reduce((sum, s) => sum + s.c2, 0), 199);
  for (const [i, s] of samples.entries()) {
    assert.ok(Number.isInteger(s.c2) && s.c2 >= 0);
    assert.ok(s.utcMs >= d.startMs && s.utcMs <= d.endMs);
    if (i) assert.ok(s.utcMs > samples[i - 1].utcMs);
  }
  assert.deepEqual(samples[0], { utcMs: d.startMs + 370, c2: 0 });
  assert.deepEqual(samples.filter(s => Math.abs(s.utcMs - d.closestMs) < 6700)
    .map(s => [s.utcMs - d.startMs, s.c2]), [[177430,35],[178553,36],[184371,28],[185494,19]]);
  assert.equal(samples.at(-1).utcMs, d.startMs + 356751);
  assert.equal(d.sources.some(s => s.url === 'https://doi.org/10.17189/1519605'), true);
});

test('E-21 clamps outside the archive and declines cancelled opens', async () => {
  const d = await loadCassiniE21();
  for (const [a,b] of [[d.startMs-300,d.startMs],[d.endMs+300,d.endMs]]) {
    assert.deepEqual(cassiniStateAt(d, a), cassiniStateAt(d, b));
  }
  assert.throws(() => cassiniStateAt(d, NaN), RangeError);
  await assert.rejects(loadCassiniE21(AbortSignal.abort()), { name: 'AbortError' });
});
