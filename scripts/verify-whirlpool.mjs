import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { launchBrowser } from './browser-launch.mjs';

const base = process.env.ATLAS_URL || 'http://127.0.0.1:5190';
const out = new URL('../test-results/whirlpool/', import.meta.url);
await mkdir(out, { recursive: true });
const browser = await launchBrowser();
const report = [];
try {
  for (const [width, height] of [[1440, 900], [390, 844], [800, 450], [640, 360]]) {
    const phone = width === 390;
    const page = await browser.newPage({
      viewport: { width, height }, deviceScaleFactor: phone ? 3 : width === 1440 ? 1 : 2,
      isMobile: phone, hasTouch: width < 1000, reducedMotion: 'reduce',
    });
    const requests = [], errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', r => requests.push(r.url()));
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: async text => { window.clip = text; } } });
    });
    const snapshot = () => page.evaluate(() => window.whirlpoolAtlas.snapshot());
    const ready = () => page.waitForFunction(() => window.whirlpoolAtlas?.snapshot().ready);
    const shot = name => page.screenshot({ path: fileURLToPath(new URL(width + '-' + name + '.png', out)) });
    await page.goto(base + '/whirlpool-galaxy');
    await ready();
    assert.equal(new URL(page.url()).pathname, '/whirlpool-galaxy/');
    assert.equal(await page.locator('.pin:visible').count(), 4);
    assert.equal(requests.filter(url => url.endsWith('.webp')).length, 1, 'Only load the preview initially');
    await page.click('#info');
    await page.locator('#sources a').last().scrollIntoViewIfNeeded();
    await page.click('#close-info', { timeout: 3000 });
    await page.click('[data-landmark="core"]');
    await page.waitForFunction(() => window.whirlpoolAtlas.snapshot().highResolution);
    await page.locator('#brief a').scrollIntoViewIfNeeded();
    const beforeClose = (await snapshot()).camera;
    await page.click('#close-brief', { timeout: 3000 });
    assert.deepEqual((await snapshot()).camera, beforeClose);
    await page.click('#previous-view');
    assert.equal((await snapshot()).camera.zoom, 1);
    assert.ok(!requests.some(url => url.includes('detail-')));
    await shot('overview');

    const dust = page.locator('[data-landmark="dust"]');
    if (phone) await dust.tap(); else await dust.click();
    await page.waitForFunction(() => window.whirlpoolAtlas.snapshot().detailReady);
    await shot('detail');
    const slider = page.locator('#split');
    await slider.focus();
    await page.keyboard.press('ArrowRight');
    assert.equal((await snapshot()).split, 51);
    const pixels = async split => {
      await page.click('[data-split="' + split + '"]');
      return sharp(await page.locator('#plates').screenshot()).resize(64, 64).removeAlpha().raw().toBuffer();
    };
    const left = await pixels(100), right = await pixels(0);
    const changed = left.reduce((n, value, i) => n + Number(Math.abs(value - right[i]) > 15), 0);
    assert.ok(changed > left.length * .25, 'The two endpoints must show different images');
    const box = await slider.boundingBox();
    const point = { x: box.width * .28, y: box.height * .46 };
    if (phone) await slider.tap({ position: point }); else await slider.click({ position: point });
    const split = (await snapshot()).split;
    assert.ok(Math.abs(split - 28) <= 1);
    await page.click('#share-comparison');
    const link = await page.evaluate(() => window.clip);
    assert.equal(new URL(link).searchParams.get('landmark'), 'dust');
    await page.keyboard.press('Escape');
    await page.click('#reset');
    await page.goto(link);
    await ready();
    await page.waitForFunction(() => window.whirlpoolAtlas.snapshot().detailReady);
    assert.equal((await snapshot()).split, split);
    assert.equal(await page.locator('#comparison').isVisible(), true);
    assert.deepEqual(errors, []);
    assert.ok(requests.every(url => new URL(url).origin === new URL(base).origin));
    report.push({ width, height, changed, split, passed: true });
    await page.close();
  }
  const page = await browser.newPage();
  for (const file of ['overview.webp', 'detail-dust.webp']) {
    await page.route('**/' + file, route => route.abort(), { times: 1 });
  }
  await page.goto(base + '/whirlpool-galaxy/');
  await page.click('#zoom-in');
  await page.waitForSelector('#notice:visible');
  assert.equal(await page.evaluate(() => window.whirlpoolAtlas.snapshot().highResolution), false);
  await page.click('#reset');
  await page.click('#zoom-in');
  await page.waitForFunction(() => window.whirlpoolAtlas.snapshot().highResolution);
  await page.click('#compare');
  await page.click('#retry-pair');
  await page.waitForFunction(() => window.whirlpoolAtlas.snapshot().detailReady);
  await page.click('#close-comparison');
  await writeFile(new URL('report.json', out), JSON.stringify({ report, retryPassed: true }, null, 2));
  console.log('M51: four viewports, split, links, high-resolution and comparison retries passed.');
} finally {
  await browser.close();
}
