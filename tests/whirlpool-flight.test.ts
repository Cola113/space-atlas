import test from 'node:test';
import assert from 'node:assert/strict';
import {
  basis, differentialPose, FAR, focusPose, navigate, NEAR, orbit, project, type Vec,
} from '../whirlpool-galaxy/src/flight-view.ts';

const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-8, `${a} ≠ ${b}`);
const screen = (p: { x: number; y: number }, w: number, h: number) => ({ x: p.x * w, y: p.y * h });

test('M51 orbit keeps the pivot, moves the foreground and background separately, and stops at the poles', () => {
  const pose = focusPose('overview', 1.6);
  const moved = orbit(pose, 125, 50, 800);
  assert.ok(moved.azimuth < pose.azimuth && moved.elevation > pose.elevation);
  assert.deepEqual(moved.target, pose.target);
  assert.equal(moved.distance, pose.distance);
  const before = basis(pose, 1.6), after = basis(moved, 1.6);
  near(project(after, pose.target).x, .5);
  near(project(after, pose.target).y, .5);
  const delta = (v: Vec) => project(after, v).x - project(before, v).x;
  assert.ok(delta([1, 0, 2]) > 0 && delta([1, 0, -2]) < 0);
  near(orbit(moved, -125, -50, 800).elevation, pose.elevation);
  assert.ok(orbit(pose, 0, -1e4, 800).elevation > 0);
  assert.ok(orbit(pose, 0, 1e4, 800).elevation < Math.PI / 2);
});

test('M51 wheel and two-finger transforms keep an off-center disk feature under the pointer or centroid', () => {
  const feature: Vec = [1.232, 0, .7072];
  for (const [w, h] of [[1440, 900], [390, 844], [568, 320]]) {
    const pose = focusPose('overview', w / h);
    const at = screen(project(basis(pose, w / h), feature), w, h);
    for (const shift of [0, 24]) {
      const end = { x: at.x + shift, y: at.y - shift / 2 };
      const moved = navigate(pose, w, h, at, end, .55);
      const projected = screen(project(basis(moved, w / h), feature), w, h);
      near(projected.x, end.x);
      near(projected.y, end.y);
      near(moved.distance, .55 * pose.distance);
      const restored = navigate(moved, w, h, end, at, 1 / .55);
      restored.target.forEach((value, i) => near(value, pose.target[i]));
    }
  }
});

test('M51 navigation bounds remain finite at the horizon and zoom stops do not creep', () => {
  const low = orbit(focusPose('dust', 1.6), 0, -1e4, 800);
  const edge = { x: 20, y: 10 }, center = { x: 640, y: 400 };
  const moved = navigate(low, 1280, 800, edge, center, 1e-5);
  assert.equal(moved.distance, NEAR);
  assert.ok(moved.target.every(Number.isFinite));
  assert.ok(Math.hypot((moved.target[0] - .85) / 5.72, moved.target[2] / 4.08) <= 1.000001);
  assert.deepEqual(navigate(moved, 1280, 800, edge, edge, .5), moved);
  assert.equal(navigate(moved, 1280, 800, edge, edge, 1e3).distance, FAR);
  assert.deepEqual(navigate(low, 0, 0, edge, edge), low);
  assert.deepEqual(navigate(low, 1280, 800, edge, center, NaN), low);
});

test('M51 positioning leaves space for the outer tracer in a short landscape', () => {
  for (const [w, h] of [[568, 320], [640, 360], [800, 450]]) {
    const view = basis(differentialPose, w / h, true, h);
    const outer = project(view, [0, 0, 2]);
    assert.ok(outer.y * h + 10 < h - 116);
    assert.ok(project(view, [0, 0, 0]).y * h > 56);
  }
});
