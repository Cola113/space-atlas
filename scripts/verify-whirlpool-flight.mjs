import assert from 'node:assert/strict';
import { launchBrowser } from './browser-launch.mjs';

const url = (process.env.ATLAS_URL || 'http://127.0.0.1:5190') + '/whirlpool-galaxy/';
const browser = await launchBrowser();
try {
  for (const [width, height] of [[1440, 900], [390, 844], [640, 360], [568, 320]]) {
    const page = await browser.newPage({
      viewport: { width, height }, deviceScaleFactor: width === 1440 ? 1 : 2,
      isMobile: width === 390, hasTouch: width < 1000, reducedMotion: 'reduce',
    });
    const requests = [], errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => requests.push(request.url()));
    const snapshot = () => page.evaluate(() => window.whirlpoolAtlas.snapshot());
    const complete = () => page.evaluate(() => new Promise(ok => {
      requestAnimationFrame(() => requestAnimationFrame(() => ok()));
    }));
    await page.goto(url);
    await page.waitForFunction(() => window.whirlpoolAtlas?.snapshot().ready);
    assert.ok(!requests.some(path => path.includes('/assets/flight-')), 'WebGL code is lazy');
    const initial = (await snapshot()).camera;
    await page.click('#fly');
    await page.waitForFunction(() => window.whirlpoolAtlas.snapshot().flight?.frames > 0);
    const first = (await snapshot()).flight;
    assert.equal(first.playing, false, 'Reduced motion starts paused');
    await page.focus('#flight-canvas');
    await page.keyboard.press('ArrowRight');
    await complete();
    const manual = (await snapshot()).flight;
    assert.notEqual(manual.pose.azimuth, first.pose.azimuth);

    await page.click('#flight-mode');
    await complete();
    const frozen = (await snapshot()).flight;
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
    await complete();
    const moved = (await snapshot()).flight;
    assert.equal(moved.progress, 1);
    assert.deepEqual(moved.pose, frozen.pose);
    assert.equal(moved.frames, frozen.frames, 'Only annotations redraw during model time');
    assert.notDeepEqual(moved.tracers, frozen.tracers);
    await page.keyboard.press('Home');
    await complete();
    assert.deepEqual((await snapshot()).flight.tracers, frozen.tracers, 'Model time is reversible');

    await page.click('#flight-mode');
    await complete();
    assert.deepEqual((await snapshot()).flight.pose, manual.pose);
    await page.keyboard.press('Escape');
    assert.deepEqual((await snapshot()).camera, initial);
    assert.equal((await snapshot()).flight, undefined);
    assert.deepEqual(errors, []);
    console.log(width, height, 'flight, controls, observing view passed');
    await page.close();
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
  console.log('WebGL unavailable: retained interactive observation');
} finally { await browser.close(); }
