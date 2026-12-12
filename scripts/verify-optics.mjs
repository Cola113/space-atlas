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
    const launch = (await import('/solar-system/src/mars-echo/index.js')).openMarsEcho;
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
  const metrics = await page.locator('.optics-dialog').evaluate(dialog => {
    const scroll = dialog.querySelector('.optics-scroll');
    const close = dialog.querySelector('[data-dismiss]').getBoundingClientRect();
    const overflows = [...dialog.querySelectorAll('button,.echo-epoch,.echo-readout,.echo-actions,.echo-line,.optics-scroll')]
      .filter(el => el.scrollWidth > el.clientWidth + 2).map(el => el.className || el.textContent);
    return { width: scroll.clientWidth, height: scroll.clientHeight, contentHeight: scroll.scrollHeight,
      closeVisible: close.left >= 0 && close.right <= innerWidth && close.top >= 0 && close.bottom <= innerHeight,
      overflows };
  });
  await page.screenshot({ path: output + name + '.png' });
  report.push({ name, metrics, state: await read(page) });
  assert.ok(metrics.closeVisible);
  assert.deepEqual(metrics.overflows, [], name + ': horizontal overflow');
}

async function checkEcho(page, profile, hit) {
  const snapshot = await read(page);
  assert.equal(snapshot.elapsed, 720);
  assert.deepEqual(snapshot.lanes.map(x => x.phase), ['returning', 'returned']);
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

let browser;
try {
  await host.listen();
  browser = await launchBrowser();
  for (const [profile, width, height, touch] of profiles) {
    const page = await browser.newPage({ viewport: {width, height}, isMobile: touch, hasTouch: touch,
      reducedMotion: touch ? 'reduce' : 'no-preference' });
    const faults = [];
    page.on('pageerror', error => faults.push(error.message));
    page.on('response', res => { if (res.status() >= 400) faults.push(res.url() + ': ' + res.status()); });
    await page.route('**/optics-check', route => route.fulfill({contentType:'text/html',body:harness}));
    await page.goto(new URL('/optics-check', host.resolvedUrls.local[0]).href);
    const hit = (selector, options) => page.locator(selector)[touch ? 'tap' : 'click'](options);
    await hit('#open');
    await page.locator('.optics-dialog').waitFor();
    await checkEcho(page, profile, hit);
    await page.keyboard.press('Escape');
    await page.locator('.optics-dialog').waitFor({state:'detached'});
    assert.equal(await page.evaluate(() => window.closes), 1);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'open');
    await hit('#open');
    await page.locator('.optics-dialog').waitFor();
    await hit('.optics-play');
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
