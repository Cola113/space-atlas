// Run with npx tsx: display definitions reference the shared JSON registry.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { bodies } from '../solar-system/src/data.js';
import { highTextureCandidates } from '../solar-system/src/texture-variants.js';
import { firstScreenTextures } from '../solar-system/src/texture-resources.js';

const base = process.env.ATLAS_URL || 'http://127.0.0.1:5191';
const output = new URL('../test-results/solar-loading/', import.meta.url);
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const report = [];
const bodyKey = id => { const body = bodies.find(item => item.id === id); return body.baseTexture || `2k_${body.texture}.jpg`; };
async function ready(page) {
  await page.waitForFunction(() => window.solarAtlas?.snapshot().loading.interactiveAt || !document.getElementById('error-screen')?.hidden, null, { timeout: 45000 });
  assert.equal(await page.locator('#error-screen').isVisible(), false, await page.locator('#error-message').textContent());
}
async function capture(page, name) {
  await page.screenshot({ path: fileURLToPath(new URL(name + '.png', output)) });
  const { data } = await sharp(await page.locator('#universe canvas').screenshot()).resize(160, 100).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  assert.ok([...data].filter(value => value > 25).length > 60, 'rendered scene is blank');
}
async function choose(page, id, catalog) {
  await page.locator('#catalog-filter').selectOption(catalog);
  await page.locator(`.planet-choice[data-body="${id}"]`).click();
  await page.waitForFunction(id => window.solarAtlas.snapshot().selected === id, id);
}
async function instrumentation(page) {
  await page.addInitScript(() => {
    window.resourceStarts = [];
    const original = window.fetch;
    window.fetch = function(input, options) {
      const request = { url: String(input), start: performance.now(), priority: options?.priority };
      options?.signal?.addEventListener('abort', () => { request.aborted = true; }, { once: true });
      window.resourceStarts.push(request);
      return original.call(this, input, options);
    };
  });
}

try {
  const viewports = process.env.LOADING_CHECK === 'retry' ? [] : [['desktop',1440,900,1], ['phone',390,844,3], ['tablet',800,450,2], ['compact',640,360,2]];
  for (const [name, width, height, dpr] of viewports) {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: dpr });
    const page = await context.newPage(), errors = [], held = [];
    page.on('pageerror', error => errors.push(error.message));
    await instrumentation(page);
    let releaseBackground = false;
    // Keep every background texture and sky resource unavailable. Readiness
    // must depend only on the main globe and cloud previews, even on high DPI.
    await page.route(/\/solar-system\/(textures|sky)\//, async route => {
      if (route.request().url().includes('/textures/previews/') || releaseBackground) return route.continue();
      held.push(route);
    });
    try {
      await page.goto(base + '/solar-system/', { waitUntil: 'domcontentloaded' });
      await ready(page);
      await page.locator('#play-toggle').click();
      const initial = await page.evaluate(() => ({ snapshot: window.solarAtlas.snapshot(), starts: window.resourceStarts }));
      assert.equal(initial.snapshot.playing, false);
      assert.equal(initial.snapshot.bodies.length, bodies.length);
      const beforeFrame = initial.starts.filter(item => item.start < initial.snapshot.loading.firstFrameAt && item.url.includes('/textures/'));
      assert.deepEqual(beforeFrame.map(item => item.url).sort(),
        firstScreenTextures.map(item => '/solar-system/textures/' + item.file).sort());
      assert.ok(!initial.starts.some(item => item.start < initial.snapshot.loading.firstFrameAt && item.url.includes('/assets/shape-')));
      assert.ok(initial.snapshot.loading.queue.active <= 2);
      assert.ok(initial.snapshot.loading.queue.peak <= 4);
      assert.equal(initial.snapshot.starfield.mode, 'bright-stars');
      assert.equal(initial.snapshot.starfield.galaxyReady, false);
      assert.equal(initial.snapshot.starfield.previewWidth, 0);
      await capture(page, name + '-background-held');
      const initialIdentity = initial.snapshot.bodies.map(item => [item.id, item.meshId]);

      // Release just the sky preview. The paused scene must redraw even
      // while both the high-resolution map and full catalogue are blocked.
      const previewIndex = held.findIndex(route => route.request().url().endsWith('/milky-way-preview.webp'));
      assert.ok(previewIndex >= 0);
      const frames = await page.evaluate(() => window.solarAtlas.snapshot().loading.renderedFrames);
      await held.splice(previewIndex, 1)[0].continue();
      await page.waitForFunction(previous => {
        const state = window.solarAtlas.snapshot();
        return state.starfield.previewWidth === 1024 && state.loading.renderedFrames > previous;
      }, frames);
      const preview = await page.evaluate(() => window.solarAtlas.snapshot());
      assert.equal(preview.starfield.galaxyReady, false);
      assert.equal(preview.date, initial.snapshot.date);
      assert.equal(preview.playing, false);
      await capture(page, name + '-sky-preview');

      // Keep BOTH background slots blocked throughout the two selections.
      // The first target must start, then yield to the next without a release.
      const firstKey = '/solar-system/textures/' + bodyKey('charon');
      const targetKey = '/solar-system/textures/' + bodyKey('miranda');
      await choose(page, 'charon', 'system:pluto');
      await page.waitForFunction(url => window.resourceStarts.some(item => item.url === url), firstKey, { timeout: 5000 });
      await choose(page, 'miranda', 'system:uranus');
      await page.waitForFunction(url => window.resourceStarts.some(item => item.url === url), targetKey, { timeout: 5000 });
      const pending = await page.evaluate(() => window.solarAtlas.snapshot());
      assert.equal(pending.selected, 'miranda');
      assert.equal(pending.loading.queue.active, 2);
      assert.ok(!pending.loading.queue.queued.some(item => item.key === targetKey));
      const focusedRequests = await page.evaluate(keys => window.resourceStarts.filter(item => keys.includes(item.url)), [firstKey, targetKey]);
      assert.deepEqual(focusedRequests.map(item => [item.url, item.priority]), [[firstKey, 'high'], [targetKey, 'high']]);
      assert.equal(focusedRequests[0].aborted, true, 'the obsolete target should yield to the latest click');
      await page.waitForFunction(() => {const s=window.solarAtlas.snapshot();return !s.flight&&!s.ephemeris.blocked&&s.bodies.find(b=>b.id==='miranda').physicalAvailable;}, null, { timeout: 45000 });
      const stable = await page.evaluate(() => window.solarAtlas.snapshot());
      const body = stable.bodies.find(item => item.id === 'miranda');
      assert.equal(body.textureWidth, 0);
      assert.equal(body.detailReady, true);
      assert.match(await page.locator('#resolution-status').textContent(), /正在加载/);
      assert.match(await page.locator('#planet-english').textContent(), /细节加载中/);
      await capture(page, name + '-selected-loading');
      const targetIndex = held.findIndex(route => new URL(route.request().url()).pathname === targetKey);
      assert.ok(targetIndex >= 0, 'selected map should start before background resumes');
      await held.splice(targetIndex, 1)[0].continue();
      await page.waitForFunction(() => window.solarAtlas.snapshot().bodies.find(item => item.id === 'miranda').textureWidth >= 1900, null, { timeout: 10000 });
      const loaded = await page.evaluate(() => window.solarAtlas.snapshot());
      assert.equal(loaded.selected, 'miranda');
      assert.equal(loaded.date, stable.date);
      assert.ok(loaded.camera.every((value, i) => Math.abs(value - stable.camera[i]) < 1e-8));
      assert.ok(loaded.target.every((value, i) => Math.abs(value - stable.target[i]) < 1e-8));
      assert.deepEqual(loaded.bodies.map(item => [item.id, item.meshId]), initialIdentity);
      // A first JPL response legitimately replaces a missing physical state.
      // Texture replacement must preserve every already available body at the
      // frozen date, including the selected body whose gate has now resolved.
      for(const before of stable.bodies.filter(b=>b.physicalAvailable)){
        const after=loaded.bodies.find(b=>b.id===before.id);
        assert.deepEqual([after.position,after.rotation,after.physicalPositionKm,after.physicalOrientation],
          [before.position,before.rotation,before.physicalPositionKm,before.physicalOrientation],before.id+' changed during texture replacement');
      }
      assert.equal(loaded.loading.queue.concurrency, 2);
      assert.equal(loaded.failedTextures.length, 0);
      assert.equal(loaded.starfield.galaxyReady, false);
      const highUrl = '/solar-system/textures/' + highTextureCandidates(bodies.find(body => body.id === 'miranda').high)[0];
      await page.waitForFunction(url => window.resourceStarts.some(item => item.url === url && item.priority === 'high'), highUrl, { timeout: 5000 });
      releaseBackground = true;
      await Promise.all(held.splice(0).map(route => route.continue().catch(() => {})));
      await page.waitForFunction(() => window.solarAtlas.snapshot().starfield.galaxyReady);
      const sky = await page.evaluate(() => window.solarAtlas.snapshot().starfield);
      assert.equal(sky.previewWidth, 0);
      assert.ok(sky.galaxyWidth >= 2048);
      await capture(page, name + '-selected-loaded');
      // Hidden atlas entries must not have issued their image requests.
      const thumbnails = await page.evaluate(() => window.resourceStarts.filter(item => item.url.includes('/thumbnails/')).map(item => item.url));
      assert.ok(!thumbnails.some(url => url.endsWith('/eris.webp')));
      assert.equal(new Set(thumbnails).size, thumbnails.length, 'visible thumbnail requests were duplicated');
      assert.deepEqual(errors, []);
      report.push({ name, viewport: { width, height, dpr }, firstFrameAt: initial.snapshot.loading.firstFrameAt,
        beforeFrame, focusedRequests, queue: { peak: loaded.loading.queue.peak, backgroundConcurrency: loaded.loading.queue.concurrency },
        skyWidths: [preview.starfield.previewWidth, sky.galaxyWidth],
        stableDate: loaded.date, stableMeshCount: loaded.bodies.length, thumbnails });
      console.log(JSON.stringify({ name, status: 'passed', firstFrameAt: initial.snapshot.loading.firstFrameAt }));
    } catch (error) {
      await writeFile(new URL(name + '-failure.json', output), JSON.stringify({ error: String(error), errors,
        state: await page.evaluate(() => ({ snapshot: window.solarAtlas?.snapshot(), text: document.body.innerText, starts: window.resourceStarts })).catch(() => null) }, null, 2));
      await page.screenshot({ path: fileURLToPath(new URL(name + '-failure.png', output)) }).catch(() => {});
      throw error;
    } finally { await context.close(); }
  }

  // Production splits the shape buffers. Hold the two initial transfers and
  // fail Phobos once: no pin should attach to the temporary outline.
  if (report.some(item => item.name === 'desktop')) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    const page = await context.newPage(), held = [], errors = [];
    let fail = true, release = false;
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/assets/shape-*.json', route => {
      if (route.request().url().includes('/shape-phobos-'))
        return fail ? route.fulfill({ status: 503, body: '' }) : route.continue();
      if (release) return route.continue();
      held.push(route);
    });
    try {
      await page.goto(base + '/solar-system/', { waitUntil: 'domcontentloaded' });
      await ready(page);
      if (await page.locator('script[src*="/assets/solar-system-"]').count()) {
        await page.waitForFunction(() => window.solarAtlas.snapshot().loading.backgroundStarted);
        await choose(page, 'phobos', 'system:mars');
        await page.waitForFunction(() => window.solarAtlas.snapshot().failedTextures.some(key => key.includes('/shape-phobos-')));
        const failed = await page.evaluate(() => window.solarAtlas.snapshot());
        assert.ok(held.length >= 2);
        const body = failed.bodies.find(item => item.id === 'phobos');
        assert.equal(body.shapeReady, false);
        assert.equal(failed.landmarks.landing.length, 2);
        assert.ok(failed.landmarks.landing.every(pin => !pin.visible && !pin.exposed));
        fail = false;
        await page.locator('#resource-retry').click();
        await page.waitForFunction(() => {
          const state = window.solarAtlas.snapshot();
          return !state.ephemeris.blocked && state.bodies.find(item => item.id === 'phobos').shapeReady;
        });
        release = true;
        await Promise.all(held.map(route => route.continue().catch(() => {})));
        await page.waitForFunction(() => window.solarAtlas.snapshot().bodies.every(item => item.shapeReady));
        const loaded = await page.evaluate(() => window.solarAtlas.snapshot());
        assert.equal(loaded.bodies.find(item => item.id === 'phobos').meshId, body.meshId);
        assert.deepEqual(loaded.failedTextures, []);
        assert.deepEqual(errors, []);
        await capture(page, 'phobos-shape-recovered');
        report.push({ name: 'shape-priority-and-retry', stableMesh: body.meshId });
        console.log('selected Phobos shape bypassed blocked transfers, recovered after retry');
      }
    } finally { await context.close(); }
  }

  const context = await browser.newContext({ viewport: { width: 640, height: 360 }, deviceScaleFactor: 2 });
  const page = await context.newPage(), errors = [], blocked = [];
  page.on('pageerror', error => errors.push(error.message));
  let failPreview = true;
  await instrumentation(page);
  await page.route('**/textures/previews/earth.webp', route => {
    if (failPreview) blocked.push(route); else return route.continue();
  });
  // Do not allow the full map to conceal the preview's failure/retry result.
  await page.route('**/textures/2k_earth_daymap.jpg', route => blocked.push(route));
  const earthHigh = bodies.find(body => body.id === 'earth').high;
  for (const key of [earthHigh, ...highTextureCandidates(earthHigh)])
    await page.route('**/textures/' + key, route => blocked.push(route));
  try {
    await page.goto(base + '/solar-system/', { waitUntil: 'domcontentloaded' });
    await ready(page);
    const failed = await page.evaluate(() => window.solarAtlas.snapshot());
    assert.ok(failed.failedTextures.includes('previews/earth.webp'));
    assert.equal(failed.bodies.find(body => body.id === 'earth').textureWidth, 0);
    const duration = await page.evaluate(() => window.solarAtlas.snapshot().loading.firstFrameAt - window.resourceStarts.find(item => item.url.endsWith('/previews/earth.webp')).start);
    assert.ok(duration >= 7900 && duration < 14000, `8 second fallback took ${duration}ms`);
    await choose(page, 'earth', 'planets');
    const retry = page.locator('#resource-retry');
    const rect = await retry.boundingBox();
    assert.ok(rect.width >= 44 && rect.height >= 44);
    await retry.click({ trial: true });
    await capture(page, 'compact-preview-timeout');
    failPreview = false;
    await retry.focus();
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => !window.solarAtlas.snapshot().failedTextures.includes('previews/earth.webp'), null, { timeout: 20000 });
    await page.waitForFunction(() => window.solarAtlas.snapshot().bodies.find(body => body.id === 'earth').textureWidth === 768, null, { timeout: 20000 });
    assert.deepEqual(errors, []);
    await capture(page, 'compact-preview-recovered');
    report.push({ name: 'timeout-and-keyboard-retry', previewFailureMs: duration, retryButton: rect });
    console.log(JSON.stringify({ name: 'timeout-and-keyboard-retry', status: 'passed', duration }));
  } catch (error) {
    await writeFile(new URL('retry-failure.json', output), JSON.stringify({ error: String(error), errors,
      state: await page.evaluate(() => ({ snapshot: window.solarAtlas?.snapshot(), text: document.body.innerText, starts: window.resourceStarts })).catch(() => null) }, null, 2));
    await page.screenshot({ path: fileURLToPath(new URL('retry-failure.png', output)) }).catch(() => {});
    throw error;
  } finally { await context.close(); }
  await writeFile(new URL(process.env.LOADING_CHECK === 'retry' ? 'retry-report.json' : 'report.json', output), JSON.stringify(report, null, 2));
} finally { await browser.close(); }
