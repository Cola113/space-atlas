import test from 'node:test';
import assert from 'node:assert/strict';
import { basis, differentialPose, flightPose, FLIGHT_SECONDS, project, type Vec } from '../whirlpool-galaxy/src/flight-view.ts';
import { createField, FIELD_SIZE, STAR_COUNT } from '../whirlpool-galaxy/src/flight-field.ts';

const view = (seconds: number) => basis(flightPose(seconds / FLIGHT_SECONDS), 1.6, false);

test('M51 flyby has depth-dependent parallax and passes the dust lane in front of the core', () => {
  const core: Vec = [0, 0, 0];
  const ridge: Vec = [-.38, .205, 1.9];
  const offset = (t: number) => project(view(t), ridge).x - project(view(t), core).x;
  assert.ok(offset(0) > .08 && offset(3) < -.08);
  const mid = view(1.5);
  assert.ok(Math.abs(offset(1.5)) < .02);
  assert.ok(Math.abs(project(mid, ridge).y - project(mid, core).y) < .03);
  assert.ok(mid.eye[2] > ridge[2] && ridge[2] > core[2]);
  assert.ok(view(FLIGHT_SECONDS).eye[1] > view(3).eye[1] + 4);
});

test('M51 positioning leaves space for the outer tracer in a short landscape', () => {
  for (const [w, h] of [[568, 320], [640, 360], [800, 450]]) {
    const view = basis(differentialPose, w / h, true, h);
    const outer = project(view, [0, 0, 2]);
    assert.ok(outer.y * h + 10 < h - 116);
    assert.ok(project(view, [0, 0, 0]).y * h > 56);
  }
});

test('M51 scalar field and interleaved particle LOD retain independent foreground and background stars', () => {
  const { stars, field } = createField();
  assert.equal(stars.length, 7 * STAR_COUNT);
  assert.equal(field.length, FIELD_SIZE ** 2 * 4);
  assert.ok(stars.every(Number.isFinite));
  let front = 0, back = 0;
  for (let i = 0; i < Math.floor(.35 * STAR_COUNT); i++) {
    const x = stars[i * 7], z = stars[i * 7 + 2];
    if (Math.abs(x) < .85 && z > 1.95 && z < 3) front++;
    if (Math.abs(x) < .85 && z < 0 && z > -1) back++;
  }
  assert.ok(front > 50 && back > 50);
  const lane = (x: number, z: number) => field[1 + 4 * (
    Math.floor((x / 14 + .5) * FIELD_SIZE) + FIELD_SIZE * Math.floor((z / 14 + .5) * FIELD_SIZE)
  )];
  assert.ok(lane(-.38, 1.9) > lane(0, 0));
});
