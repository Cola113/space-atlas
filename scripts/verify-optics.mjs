// Isolated launcher-contract check. No atlas production code is altered and
// no third-party requests are needed. Run locally: node scripts/verify-optics.mjs
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { launchBrowser } from './browser-launch.mjs';

const report = [];
const output = fileURLToPath(new URL('../test-results/optics/', import.meta.url));
await mkdir(output, { recursive: true });
const host = await createServer({
  configFile: false, cacheDir: output + 'cache',
  server: { host: '127.0.0.1', port: 0, watch: null, hmr: false },
  optimizeDeps: { include: ['astronomy-engine', 'three'] },
  logLevel: 'error',
});
const profiles = [
  ['desktop', 1366, 820, false],
  ['phone', 390, 844, true],
  ['short', 812, 375, true],
  ['compact', 640, 360, true],
  ['shortest', 568, 320, true],
  ['narrow', 320, 568, true],
];
const harness = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <link rel="stylesheet" href="/platform/tokens.css">
  <link rel="stylesheet" href="/solar-system/src/style.css">
  <link rel="stylesheet" href="/solar-system/src/controls-layout.css">
  </head><body><button id="open">打开</button><script type="module">
  window.closes = 0;
  document.querySelector('#open').onclick = async () => {
    const launch = location.search === '?eclipse'
      ? (await import('/solar-system/src/eclipse-2027/index.js')).openEclipse2027
      : (await import('/solar-system/src/mars-echo/index.js')).openMarsEcho;
    window.stopper = new AbortController();
    window.active = launch({ signal: stopper.signal, onClose: () => window.closes++,
      solar: {snapshot: () => ({ date: Date.parse('2032-04-24T11:30:00Z') })} });
  };
  </script></body></html>`;
const read = page => page.evaluate(() => active.snapshot());
async function capture(page, name) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].map(img => img.decode()));
  });
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const metrics = await page.locator('.optics-dialog').evaluate(dialog => {
    const scroll = dialog.querySelector('.optics-scroll');
    const close = dialog.querySelector('[data-dismiss]').getBoundingClientRect();
    const overflows = [...dialog.querySelectorAll('button,.echo-epoch,.echo-readout,.echo-actions,.echo-line,.umbra-panel,.umbra-data,.umbra-actions,.umbra-coordinates,.optics-scroll')]
      .filter(el => el.scrollWidth > el.clientWidth + 2).map(el => el.className || el.textContent);
    const crop = scroll.getBoundingClientRect();
    const occluded = [...dialog.querySelectorAll('.umbra-reading,.umbra-map,.umbra-coordinates,.echo-sky,.echo-actions,.lab-play-target')]
      .filter(el => el.getClientRects().length)
      .filter(el => el.getBoundingClientRect().top < crop.top - 1 || el.getBoundingClientRect().bottom > crop.bottom + 1)
      .map(el => el.className);
    return { occluded, width: scroll.clientWidth, height: scroll.clientHeight, contentHeight: scroll.scrollHeight,
      closeVisible: close.left >= 0 && close.right <= innerWidth && close.top >= 0 && close.bottom <= innerHeight,
      overflows };
  });
  await page.screenshot({ path: output + name + '.png' });
  report.push({ name, metrics, state: await read(page) });
  assert.ok(metrics.closeVisible);
  assert.deepEqual(metrics.overflows, [], name + ': horizontal overflow');
  assert.deepEqual(metrics.occluded, [], name + ': controls out of view');
}

async function checkEcho(page, profile, hit) {
  const snapshot = await read(page);
  assert.equal(snapshot.elapsed, 0);
  assert.equal(snapshot.delivery.moon.phase, 'start');
  assert.equal(snapshot.delivery.mars.phase, 'start');
  await capture(page, profile + '-echo-play');
  await hit('.echo-transmit');
  await page.waitForFunction(() => active.snapshot().elapsed > .05);
  const sent = await read(page);
  assert.equal(sent.playing, true);
  assert.equal(sent.delivery.mars.phase, 'outbound');
  assert.equal(sent.delivery.moon.phase, 'outbound');
  await hit('.echo-transmit');
  const paused = await read(page);
  await hit('.lab-more-toggle[aria-expanded="false"]');
  assert.equal((await read(page)).elapsed, paused.elapsed);
  await hit('[data-target="mars"]');
  assert.deepEqual((await read(page)).lanes.map(x => x.phase), ['returning', 'returned']);
  await capture(page, profile + '-echo');
  await hit('[data-leg="B"] [data-stop="arrival"]');
  assert.equal((await read(page)).lanes[1].phase, 'arrived');
  await hit('.echo-date-toggle');
  assert.equal((await read(page)).lanes[0].timestamp, Date.parse('2032-04-24T11:30:00Z'));
  await hit('.echo-date-toggle');
  await hit('[data-target="moon"]');
  assert.deepEqual((await read(page)).lanes.map(x => x.phase), ['returning', 'returned']);
  await capture(page, profile + '-moon');
  await hit('.echo-reset');
  assert.equal((await read(page)).elapsed, 0);
  await hit('.optics-play');
  await page.waitForFunction(() => active.snapshot().elapsed > 0.02);
  await hit('.optics-play');
  assert.equal((await read(page)).playing, false);
  const slider = page.locator('#echo-time');
  await slider.scrollIntoViewIfNeeded();
  const box = await slider.boundingBox();
  await hit('#echo-time', { position: {x: box.width * 0.15, y: box.height * 0.5} });
  assert.equal((await read(page)).lanes[0].phase, 'outbound');
  await slider.press('End');
  assert.equal((await read(page)).elapsed, 3);
  await slider.press('Home');
  assert.equal((await read(page)).elapsed, 0);
  await hit('[data-target="mars"]');
  await hit('[data-leg="A"] [data-stop="returned"]');
  assert.equal((await read(page)).lanes[0].phase, 'returned');
}

async function checkEclipse(page, profile, hit, touch) {
  await page.waitForFunction(() => active.snapshot().view.mapReady);
  const initial = await read(page);
  assert.equal(initial.time, '10:00');
  const canvas = page.locator('.umbra-map canvas');
  await page.waitForFunction(() => {
    const ctx = document.querySelector('.umbra-map canvas').getContext('2d');
    const sample = ctx.getImageData(ctx.canvas.width / 2, ctx.canvas.height / 2, 1, 1);
    return sample.data[3] > 200;
  });
  await capture(page, profile + '-eclipse-play');
  await hit('.lab-play-target:first-child');
  assert.equal((await read(page)).time, '08:40');
  await hit('.lab-play-target:last-child');
  assert.equal((await read(page)).time, '11:40');
  await hit('.lab-play-target:nth-child(2)');
  await hit('.lab-more-toggle[aria-expanded="false"]');
  assert.equal((await read(page)).index, initial.index);
  await capture(page, profile + '-eclipse');
  // Expanding the controls may resize the globe and change the screen projection.
  const selected = (await read(page)).view.selected;
  await hit('[data-pin]');
  await hit('[data-step="1"]');
  assert.equal((await read(page)).reference, initial.index);
  assert.equal((await read(page)).time, '10:02');
  await hit('[data-step="1"]');
  assert.ok((await page.locator('[data-delta]').textContent()).includes('短 0.2 秒'));
  const range = page.locator('#umbra-time');
  await range.press('Home');
  assert.equal((await read(page)).time, '08:26');
  await hit('.umbra-map canvas', { position: selected });
  assert.equal((await read(page)).time, '10:00');
  await hit('[data-boundary="south"]');
  let state = await read(page);
  assert.equal(state.focus, 'south');
  assert.equal(state.view.lat, state.south.lat);
  assert.ok(state.view.zoom > 4);
  await hit('[data-boundary="north"]');
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(resolve)));
  await page.waitForFunction(() => {
    const {view} = active.snapshot();
    return !view.detailRequested || view.detailReady;
  });
  await capture(page, profile + '-north');
  await range.press('End');
  state = await read(page);
  assert.equal(state.time, '11:48');
  assert.equal(state.north, null);
  assert.equal(state.focus, 'center');
  assert.equal(await page.locator('[data-boundary="north"]').isDisabled(), true);
  assert.equal(state.view.lat, state.center.lat);
  if (profile === 'desktop' || profile === 'phone') await capture(page, profile + '-edge');
  await hit('[data-zoom="reset"]');
  assert.equal((await read(page)).view.zoom, 1);
  await hit('.optics-play');
  await page.waitForFunction(() => active.snapshot().playing && active.snapshot().index > 0);
  await hit('.optics-play');
  assert.equal((await read(page)).playing, false);
  await hit('#umbra-time', {position: {x: (await range.boundingBox()).width * .7, y: 15}});
  assert.ok(Math.abs((await read(page)).index - 70) < 4);
  await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  if (touch) {
    const session = await page.context().newCDPSession(page);
    const send = (type, touchPoints) => session.send('Input.dispatchTouchEvent', { type, touchPoints });
    await send('touchStart', [{x, y}]);
    await send('touchMove', [{x:x + 35, y:y + 10}]);
    await send('touchEnd', []);
    assert.notEqual((await read(page)).view.lon, initial.view.lon);
    await send('touchStart', [{x:x - 20,y,id:1}, {x:x + 20,y,id:2}]);
    await send('touchMove', [{x:x - 44,y,id:1}, {x:x + 44,y,id:2}]);
    await send('touchEnd', []);
    await session.detach();
  } else {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 36, y + 10, {steps:4});
    await page.mouse.up();
    assert.notEqual((await read(page)).view.lon, initial.view.lon);
    await page.mouse.wheel(0, -170);
  }
  await page.waitForFunction(() => active.snapshot().view.zoom > 1.2);
  await canvas.press('Home');
  assert.equal((await read(page)).view.zoom, 1);
}

let browser;
try {
  await host.listen();
  browser = await launchBrowser();
  for (const mode of (process.argv[2] ? [process.argv[2]] : ['echo', 'eclipse'])) for (const [profile, width, height, touch] of profiles) {
    const page = await browser.newPage({ viewport: {width, height}, isMobile: touch, hasTouch: touch,
      reducedMotion: touch ? 'reduce' : 'no-preference' });
    const faults = [];
    page.on('pageerror', error => faults.push(error.message));
    page.on('response', res => { if (res.status() >= 400) faults.push(res.url() + ': ' + res.status()); });
    await page.route('**/optics-check*', route => route.fulfill({contentType:'text/html',body:harness}));
    await page.goto(new URL('/optics-check?' + mode, host.resolvedUrls.local[0]).href);
    const hit = (selector, options) => page.locator(selector)[touch ? 'tap' : 'click'](options);
    await hit('#open');
    await page.locator('.optics-dialog').waitFor();
    if (mode === 'echo') await checkEcho(page, profile, hit);
    else await checkEclipse(page, profile, hit, touch);
    await page.keyboard.press('Escape');
    await page.locator('.optics-dialog').waitFor({state:'detached'});
    assert.equal(await page.evaluate(() => window.closes), 1);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'open');
    await hit('#open');
    await page.locator('.optics-dialog').waitFor();
    await hit(mode === 'echo' ? '.echo-transmit' : '.optics-play');
    await page.evaluate(() => { stopper.abort(); active.dispose(); active.dispose(); });
    assert.equal(await page.locator('.optics-dialog').count(), 0);
    assert.equal(await page.evaluate(() => window.closes), 1, 'abort must not call onClose');
    assert.equal((await read(page)).playing, false);
    assert.deepEqual(faults, []);
    await page.close();
  }
  console.log('Optics checks passed:', report.map(x => x.name).join(', '));
} finally {
  await browser?.close();
  await host.close();
  await writeFile(output + 'report.json', JSON.stringify(report, null, 2));
}
