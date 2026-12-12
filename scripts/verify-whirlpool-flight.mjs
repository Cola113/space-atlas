import assert from 'node:assert/strict';
import { PNG } from 'pngjs';
import { launchBrowser } from './browser-launch.mjs';

const url = (process.env.ATLAS_URL || 'http://127.0.0.1:5190') + '/whirlpool-galaxy/';
const browser = await launchBrowser();
const near = (actual, expected, tolerance = .025) =>
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} ≠ ${expected}`);

// Compare the scene, not the buttons or a debug attribute. Relative pixel
// tests tolerate the different sampling presets and GPU implementations.
function change(a, b) {
  const { width, height } = a;
  let count = 0, changed = 0;
  for (let y = Math.ceil(height * .25); y < height * .65; y += 2) {
    for (let x = Math.ceil(width * .12); x < width * .88; x += 2) {
      const i = (y * width + x) * 4;
      count++;
      if (Math.abs(a.data[i + 1] - b.data[i + 1]) > 7) changed++;
    }
  }
  return changed / count;
}

async function inspect(width, height) {
  const touch = width < 1000;
  const page = await browser.newPage({
    viewport: { width, height }, deviceScaleFactor: touch ? 2 : 1,
    isMobile: touch, hasTouch: touch, reducedMotion: width === 568 ? 'reduce' : 'no-preference',
  });
  const requests = [], errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => requests.push(request.url()));
  const snapshot = () => page.evaluate(() => window.whirlpoolAtlas.snapshot());
  const state = async () => (await snapshot()).flight;
  const settle = () => page.evaluate(() => new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(() => ok()))));
  const see = async () => {
    await settle();
    return PNG.sync.read(await page.screenshot({ scale: 'css', style:
      '.flight-header, .flight-footer { visibility: hidden !important; }' }));
  };
  const hit = async selector => {
    if (touch) await page.locator(selector).tap();
    else await page.locator(selector).click();
    await settle();
  };
  const cx = Math.round(width / 2), cy = Math.round(height / 2);
  const dx = Math.round(width * .11), dy = -Math.round(height * .24);
  await page.goto(url + (width === 320 ? '?explore=1' : ''));
  await page.waitForFunction(() => window.whirlpoolAtlas?.snapshot().ready);
  const initial = (await snapshot()).camera;
  if (width !== 320) {
    assert.ok(!requests.some(path => /\/assets\/flight-|\/(?:field|continuum)\.webp/.test(path)), '3D guide and code are lazy');
    await hit('#fly');
  }
  await page.waitForFunction(() => window.whirlpoolAtlas.snapshot().flight?.frames > 0);
  const first = await state(), start = await see();
  assert.equal(first.mode, 'explore');
  assert.equal(first.playing, false);
  assert.equal(await page.locator('#flight-progress').isVisible(), false, 'No timeline on entry');
  await page.waitForTimeout(200);
  assert.deepEqual(await state(), first, 'No autoplay, camera drift or idle rendering');
  const controls = await page.locator('#flight button:visible').evaluateAll(buttons => buttons.every(b => {
    const r = b.getBoundingClientRect();
    return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight &&
      b.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
  }));
  assert.ok(controls, 'All exploration controls accessible');

  const mouseDrag = async (button, x, y) => {
    await page.mouse.move(cx, cy);
    await page.mouse.down({ button });
    await page.mouse.move(cx + x, cy + y, { steps: 6 });
    await page.mouse.up({ button });
    await settle();
  };
  const session = touch ? await page.context().newCDPSession(page) : null;
  const gesture = async (count, deltaX, deltaY, factor = 1) => {
    for (let step = 0; step <= 6; step++) {
      const t = step / 6, x = cx + t * deltaX, y = cy + t * deltaY;
      const radius = 48 * (1 + (factor - 1) * t);
      const points = count === 1 ? [{ x, y, id: 1 }] : [{ x: x - radius, y, id: 1 }, { x: x + radius, y, id: 2 }];
      await session.send('Input.dispatchTouchEvent', { type: step ? 'touchMove' : 'touchStart', touchPoints: points });
    }
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await settle();
  };

  if (touch) await gesture(1, dx, dy);
  else await mouseDrag('left', dx, dy);
  const turned = await state();
  assert.ok(turned.pose.azimuth < first.pose.azimuth - .12 && turned.pose.elevation < first.pose.elevation - .25);
  assert.deepEqual(turned.pose.target, first.pose.target);
  assert.equal(turned.pose.distance, first.pose.distance);
  assert.ok(change(start, await see()) > .08, 'Orbit visibly changes the image');
  assert.equal(await page.locator('#flight-hint').isVisible(), false);
  await page.waitForTimeout(125);
  assert.deepEqual(await state(), turned, 'Pointer release stops movement');

  await hit('#flight-reset');
  assert.deepEqual((await state()).pose, first.pose);
  if (touch) await gesture(2, 24, 0);
  else await mouseDrag('right', 24, 0);
  const pan = (await state()).pose;
  assert.ok(pan.target[0] < first.pose.target[0] - .03, 'Pan follows the pointer');
  near(pan.distance, first.pose.distance);
  near(pan.azimuth, first.pose.azimuth);
  assert.ok(change(start, await see()) > .02, 'Panning moves actual structure');
  await hit('#flight-reset');
  if (touch) {
    await gesture(2, 18, -6, 1.5);
    const zoomed = (await state()).pose;
    near(zoomed.distance, first.pose.distance / 1.5, .06);
    near(zoomed.elevation, first.pose.elevation);
    assert.notDeepEqual(zoomed.target, first.pose.target);
    await gesture(1, 12, 0);
    const resumed = (await state()).pose;
    assert.deepEqual(resumed.target, zoomed.target, 'A fresh pointer is not an old pinch');
    near(resumed.distance, zoomed.distance);
    near(resumed.azimuth, zoomed.azimuth - 12 * Math.PI / Math.max(460, height));
  } else {
    await page.mouse.move(cx + 80, cy - 40);
    await page.mouse.wheel(0, -240);
    await page.waitForFunction(d => window.whirlpoolAtlas.snapshot().flight.pose.distance < d, first.pose.distance);
    const zoomed = (await state()).pose;
    near(zoomed.distance, first.pose.distance * Math.exp(-.456));
    assert.ok(zoomed.target[0] > first.pose.target[0], 'Wheel anchors towards cursor');
    await page.keyboard.down('Shift');
    await mouseDrag('left', 45, 0);
    await page.keyboard.up('Shift');
    const shifted = (await state()).pose;
    near(shifted.azimuth, zoomed.azimuth);
    assert.ok(shifted.target[0] < zoomed.target[0]);
  }
  assert.ok(change(start, await see()) > .1, 'Zoom changes the frame');
  await hit('#flight-dust');
  const dust = await see();
  assert.ok((await state()).pose.distance < first.pose.distance * .35);
  assert.ok(change(start, dust) > .15, 'Close-up differs from overview');
  await hit('#flight-cluster');
  assert.ok(change(dust, await see()) > .15, 'Distinct target regions');
  await hit('#flight-in');
  assert.ok((await state()).pose.distance < 2);
  await hit('#flight-reset');
  assert.ok(change(start, await see()) < .02, 'Reset restores composition');

  await page.focus('#flight-canvas');
  await page.keyboard.press('ArrowRight');
  await settle();
  const manual = await state();
  assert.notEqual(manual.pose.azimuth, first.pose.azimuth);
  await hit('#flight-mode');
  const frozen = await state();
  assert.equal(frozen.mode, 'differential');
  assert.equal(frozen.playing, false);
  const space = await page.evaluate(() => {
    const controls = document.querySelector('.flight-controls').getBoundingClientRect();
    const hint = document.querySelector('#flight-hint').getBoundingClientRect();
    return { y: controls.top, hint: { top: hint.top, bottom: hint.bottom } };
  });
  assert.ok(frozen.tracers.outer.y + 10 < space.y, 'Outer marker clears controls');
  assert.ok(frozen.tracers.outer.y + 10 < space.hint.top || frozen.tracers.inner.y - 10 > space.hint.bottom);
  await page.focus('#flight-progress');
  await page.keyboard.press('End');
  await settle();
  const moved = await state();
  assert.equal(moved.progress, 1);
  assert.deepEqual(moved.pose, frozen.pose);
  assert.equal(moved.frames, frozen.frames, 'Only annotations redraw during model time');
  assert.notDeepEqual(moved.tracers, frozen.tracers);
  await page.keyboard.press('Home');
  await settle();
  assert.deepEqual((await state()).tracers, frozen.tracers, 'Reversible differential motion');
  await hit('#flight-mode');
  assert.deepEqual((await state()).pose, manual.pose);
  await page.keyboard.press('Escape');
  await page.locator('#flight').waitFor({ state: 'hidden' });
  assert.deepEqual((await snapshot()).camera, initial);
  assert.equal(await state(), undefined);
  assert.deepEqual(errors, []);
  console.log(width, height, 'free camera, visual response, markers and return passed');
  await page.close();
}

try {
  for (const [width, height] of [[1440, 900], [390, 844], [640, 360], [568, 320], [320, 568]]) await inspect(width, height);

  for (const file of ['field.webp', 'continuum.webp']) {
    const retry = await browser.newPage();
    await retry.route('**/' + file, route => route.abort(), { times: 1 });
    await retry.goto(url);
    await retry.click('#fly');
    await retry.waitForFunction(() => !document.querySelector('#fly').hasAttribute('aria-busy'));
    assert.equal(await retry.isVisible('#flight'), false);
    assert.equal(await retry.isVisible('#notice'), true);
    await retry.click('#fly');
    await retry.waitForFunction(() => window.whirlpoolAtlas.snapshot().flight?.frames > 0);
    await retry.close();
  }

  const fallback = await browser.newPage();
  await fallback.addInitScript(() => {
    const context = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      return type === 'webgl2' ? null : context.call(this, type, ...args);
    };
  });
  await fallback.goto(url);
  await fallback.waitForFunction(() => window.whirlpoolAtlas?.snapshot().ready);
  await fallback.click('#fly');
  await fallback.waitForFunction(() => !document.querySelector('#fly').hasAttribute('aria-busy'));
  assert.equal(await fallback.isVisible('#flight'), false);
  assert.equal(await fallback.isVisible('#notice'), true);
  await fallback.click('#zoom-in');
  assert.ok(await fallback.evaluate(() => window.whirlpoolAtlas.snapshot().camera.zoom > 1));
  console.log('Missing guide, retry and WebGL fallback passed');
} finally { await browser.close(); }
