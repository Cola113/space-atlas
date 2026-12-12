import assert from 'node:assert/strict';
import { test } from 'node:test';
import { scenes } from '../platform/scenes.js';
import { observationURL, readObservationShare, type WhirlpoolShare } from '../platform/share-state.ts';
import { ASPECT, LANDMARKS, OVERVIEW, constrain, frame, move } from '../whirlpool-galaxy/src/view.ts';

test('M51 is independent and does not change the default route', () => {
  assert.equal(scenes[0].id, 'solar-system');
  assert.deepEqual(scenes.filter(scene => scene.path === '/whirlpool-galaxy/').map(scene => scene.id), ['whirlpool-galaxy']);
});

test('M51 framing fits the full image, zooms at the pointer and preserves positions across devices', () => {
  const { x: u, y: v } = LANDMARKS.dust;
  for (const [width, height] of [[1440, 900], [390, 844], [800, 450], [640, 360]]) {
    const start = frame(OVERVIEW, width, height);
    assert.ok(start.w <= width && start.h <= height);
    assert.equal(start.w / start.h, ASPECT);
    const x = start.x + u * start.w, y = start.y + v * start.h;
    const zoomed = move(OVERVIEW, width, height, 0, 0, 2, x, y);
    const after = frame(move(zoomed, width, height, 10, -10), width, height);
    assert.ok(Math.abs(after.x + u * after.w - x - 10) < 1e-6);
    assert.ok(Math.abs(after.y + v * after.h - y + 10) < 1e-6);
    const centered = frame({ u, v, zoom: 3 }, width, height);
    assert.ok(Math.abs(centered.x + u * centered.w - width / 2) < 1e-6);
    assert.ok(Math.abs(centered.y + v * centered.h - height / 2) < 1e-6);
    assert.deepEqual(move(zoomed, width, height, 5, 3, .01), OVERVIEW);
  }
  assert.deepEqual(constrain({ u: NaN, v: .5, zoom: 99 }), OVERVIEW);
  assert.deepEqual(constrain({ u: -1, v: 1, zoom: 99 }), { u: .0625, v: .9375, zoom: 8 });
});

test('M51 share links restore the detail split, reject bad pins and bound camera data', () => {
  const state: WhirlpoolShare = {
    kind: 'whirlpool-galaxy', pins: false, split: 68, landmark: 'dust', camera: { u: .4, v: .72, zoom: 3 },
  };
  const url = new URL(observationURL('https://example.org', state));
  assert.equal(url.pathname, '/whirlpool-galaxy/');
  const parse = (search: string) => readObservationShare(search, 'whirlpool-galaxy');
  assert.deepEqual(parse(url.search)?.state, state);
  assert.equal(parse('?v=2')?.state, null);
  assert.equal(parse('?campaign=demo'), null);
  const bad = parse('?v=1&cam=-1~9~200&landmark=bogus&split=-1&p=1&p=0');
  assert.ok(bad?.warning);
  assert.deepEqual(bad.state, {
    kind: 'whirlpool-galaxy', camera: { u: 0, v: 1, zoom: 8 }, pins: true, landmark: undefined, split: 0,
  });
});
