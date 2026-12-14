import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { SkyMotion } from '../src/simulation/SkyMotion';

function offset(sky: SkyMotion, time: number) {
  const v = new Vector3();
  sky.offset(time,v);
  return v;
}

test('background motion loops smoothly, independently of the disk and camera', () => {
  const sky = new SkyMotion();
  assert.equal(sky.state(0).moving,true);
  assert.deepEqual(offset(sky,0),offset(sky,120));
  assert.ok(offset(sky,120-.01).distanceTo(offset(sky,.01)) < .0011);
  const t = 1e12;
  assert.deepEqual(offset(sky,t),offset(sky,t%120));
  assert.ok(offset(sky,t).distanceTo(offset(sky,t-.025)) > .00032);
  for (let i = 0; i < 1200; i++) {
    // Even at the closest shell the observer must stay strictly inside
    // the sphere so every escaping ray has a unique forward intersection.
    assert.ok(offset(sky,i/10).length() * .392 < .5);
  }
});

test('holding and resuming the sky preserves this epoch, including a saved session', () => {
  const sky = new SkyMotion();
  const t = 119.98;
  const atHold = offset(sky,t);
  sky.set(false,t);
  assert.deepEqual(offset(sky,2000),atHold);
  const held = sky.state(241.05);
  const restored = new SkyMotion();
  restored.set(held.moving,241.05,held.seconds);
  assert.deepEqual(offset(restored,241.05),atHold);
  restored.set(true,241.05);
  assert.ok(offset(restored,241.05).distanceTo(atHold) < 1e-12);
  const moving = new SkyMotion();
  assert.ok(offset(restored,241.09).distanceTo(offset(moving,t+.04)) < 1e-12);
  const state = restored.state(270.28);
  moving.set(state.moving,270.28,state.seconds);
  assert.ok(offset(moving,272.99).distanceTo(offset(restored,272.99)) < 1e-12);
});
