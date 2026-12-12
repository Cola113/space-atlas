import test from 'node:test';
import assert from 'node:assert/strict';
import { createJovianTransit, jovianProjection, HST_START, HST_END, JOVIAN_AXES } from '../src/experiences/jupiter-geometry.js';
import { physicalState } from '../src/physics/state.js';

const seconds = t => new Date(Math.round(t / 1000) * 1000).toISOString().slice(11, 19);
const sample = createJovianTransit({});

test('retarded Jupiter epoch uses reception Earth and emission Jupiter, never reception Jupiter', () => {
  for (const [t, stamp] of [[HST_START, '05:51:38'], [HST_END, '06:33:38']]) {
    const s = sample(t);
    const earth = physicalState.frame(new Date(t)).bodies.get('earth').positionKm;
    const delta = earth.clone().sub(s.jupiter.positionKm);
    assert.ok(Math.abs(delta.length() / 299792.458 - (t - s.emission) / 1000) < .00051);
    assert.ok(delta.normalize().distanceTo(s.toEarth) < 1e-11);
    assert.equal(seconds(s.emission), stamp);
    assert.equal(s.frame.date.getTime(), s.emission);
    assert.ok(Math.abs((t - s.emission) - 2182000) < 500);
  }
});

// Independent observational constraints, not a list of self-generated coordinates:
// https://science.nasa.gov/missions/hubble/hubble-captures-rare-triple-moon-conjunction/
test('Hubble 06:28 and 07:10 UT frames: foreground moons, shadow order and sky quadrants', () => {
  const expected = [
    [HST_START, ['callisto', 'io'], ['europa', 'callisto', 'io']],
    [HST_END, ['europa', 'callisto', 'io'], ['europa', 'callisto']],
  ];
  for (const [epoch, moons, shadows] of expected) {
    const s = sample(epoch), p = jovianProjection(s);
    const right = s.jupiter.orientation.north.clone().cross(s.toEarth).normalize();
    const up = s.toEarth.clone().cross(right);
    const order = (flag, key) => p.rows.filter(m => m[flag])
      .sort((a, b) => a[key].dot(right) - b[key].dot(right)).map(m => m.id);
    assert.deepEqual(order('inFront', 'centre'), moons);
    assert.deepEqual(order('shadowSeen', 'shadowCentre'), shadows);
    assert.equal(p.bodies, moons.length);
    assert.equal(p.shadows, shadows.length);
    const [io, europa, callisto] = p.rows;
    assert.ok(europa.centre.dot(up) < 0 && europa.centre.dot(right) < 0);
    assert.ok(callisto.centre.dot(up) > 0 && callisto.centre.dot(right) < 0);
    assert.ok(io.centre.dot(right) > 0);
    if (epoch === HST_END) assert.ok(io.centre.dot(right) > .95);
  }
});

test('camera motion changes visibility but not the physical shadow, its shader uniforms or satellite scale', () => {
  const parent = {}, record = createJovianTransit(parent);
  const s = record(HST_START), p = jovianProjection(s);
  assert.equal(parent.moonTransitUniforms.uMoonTransitCount.value, 4);
  for (const row of p.rows) {
    const unit = JOVIAN_AXES[0];
    assert.ok(Math.abs(row.centre.length() * unit - row.sat.relativeKm.length()) < 1e-7);
    const surface = row.shadow.hitLocalKm.reduce((sum, d, i) => sum + (d / JOVIAN_AXES[i]) ** 2, 0);
    assert.ok(Math.abs(surface - 1) < 1e-10);
    const sunRay = row.sat.positionKm.clone().normalize();
    const axis = row.shadowCentre.clone().sub(row.centre).normalize();
    assert.ok(axis.distanceTo(sunRay) < 1e-10);
    const slot = parent.moonTransitUniforms.uTransitMoons.value.find(m => Math.abs(m.w * unit - row.sat.radiusKm) < 1e-6);
    assert.ok(slot);
    const uniformPosition = row.centre.clone().applyQuaternion(s.rotation.clone().invert());
    assert.ok(Math.hypot(slot.x - uniformPosition.x, slot.y - uniformPosition.y, slot.z - uniformPosition.z) < 1e-10);
  }
  const far = jovianProjection(s, s.toEarth.clone().negate());
  assert.equal(far.shadows, 0);
  assert.equal(far.bodies, 0);
  assert.deepEqual(jovianProjection(s), p);
});

test('changing observation time moves the shadows, with an interval of just two moons and two shadows', () => {
  const p = jovianProjection(sample(HST_START + 31 * 60000));
  assert.equal(p.bodies, 2);
  assert.equal(p.shadows, 2);
  assert.ok(!p.rows[0].shadowSeen && !p.rows[1].inFront);
  const next = jovianProjection(sample(HST_END));
  assert.ok(next.rows[1].centre.distanceTo(p.rows[1].centre) > .1);
  assert.ok(next.rows[1].shadowCentre.distanceTo(p.rows[1].shadowCentre) > .1);
});
