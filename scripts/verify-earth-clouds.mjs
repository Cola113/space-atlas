// Local GPU regression for the orbit view. Satellite loading has its own fixture
// in verify-solar-cloud-loading.mjs. Run against the dev or preview server.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { launchBrowser } from './browser-launch.mjs';

const base = process.env.ATLAS_URL || 'http://127.0.0.1:5191';
const out = 'test-results/earth-clouds';
await mkdir(out, { recursive: true });
const browser = await launchBrowser();
const report = [];

// Measure the same interior patch of the WebGL canvas independently of menus,
// labels, compression and the sky exposure transition outside the disc.
async function compare(page, frame, reference) {
  return page.evaluate(({ frame, reference }) => {
    const canvas = document.querySelector('#universe canvas');
    const gl = canvas.getContext('webgl2');
    const earth = window.solarAtlas.snapshot().bodies.find(b => b.id === 'earth');
    const ratio = canvas.width / innerWidth;
    const side = Math.floor(earth.radiusPx * ratio * 1.2);
    const pixels = new Uint8Array(side * side * 4);
    gl.readPixels(Math.round(earth.x * ratio - side / 2),
      Math.round(canvas.height - earth.y * ratio - side / 2), side, side, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    if (gl.getError() !== gl.NO_ERROR) throw new Error('Unable to read Earth pixels');
    const frames = window.cloudFrames ??= {};
    frames[frame] = pixels;
    if (!reference) return;
    const before = frames[reference];
    if (before.length !== pixels.length) throw new Error('Framing changed');
    let changed = 0, brighter = 0, darker = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      const diff = (pixels[i] + pixels[i + 1] + pixels[i + 2]) - (before[i] + before[i + 1] + before[i + 2]);
      if (Math.abs(diff) > 3) changed++;
      if (diff > 3) brighter++;
      if (diff < -3) darker++;
    }
    return { count: side * side, changed, brighter, darker };
  }, { frame, reference });
}

async function toggle(page, control, checked) {
  const layer = control === 'layer';
  await page.locator(layer ? '#body-details-button' : '#observation-settings summary').click();
  if (layer) {
    assert.equal(await page.locator('#cloud-mode').inputValue(), 'simulation');
    assert.equal(await page.locator('#cloud-time').isVisible(), false);
  }
  await page.locator('#' + control + '-toggle').setChecked(checked);
  await page.keyboard.press('Escape');
  await page.waitForFunction(({ layer, checked }) => {
    const s = window.solarAtlas.snapshot();
    return (layer ? s.bodies.find(b => b.id === 'earth').cloudsVisible : s.shadows) === checked;
  }, { layer, checked });
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

try {
  for (const [name, width, height, dpr] of [['desktop', 1440, 900, 1], ['phone', 390, 844, 2], ['short', 640, 360, 2]]) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: dpr, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.location().url + ' ' + m.text()); });
    await page.addInitScript(() => sessionStorage.setItem('space-atlas:scene:solar-system', JSON.stringify({
      version: 1, value: { selected: 'earth', date: Date.UTC(2026, 11, 12, 5), playing: false,
        shadows: true, observedEarth: false, dynamics: true, activityRate: 4, followRotation: true,
        speed: 500, speedUnit: 'realtime' },
    })));
    await page.goto(base + '/solar-system/', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => {
      const s = window.solarAtlas?.snapshot();
      return s?.ready && !s.flight && !s.ephemeris.blocked && document.querySelector('#loading-screen').hidden
        && s.bodies.find(b => b.id === 'earth').textureWidth >= 2048
        && performance.getEntriesByType('resource').some(r => r.name.endsWith('/2k_earth_clouds.jpg'));
    }, null, { timeout: 90000 });
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${out}/${name}.png` });
    await compare(page, 'lit');
    await toggle(page, 'shadow', false);
    const shadow = await compare(page, 'noShadow', 'lit');
    assert.ok(shadow.brighter > .005 * shadow.count && shadow.darker < .001 * shadow.count,
      name + ' removing shadows should only brighten the surface ' + JSON.stringify(shadow));
    await toggle(page, 'layer', false);
    const clouds = await compare(page, 'clear', 'noShadow');
    assert.ok(clouds.darker > .04 * clouds.count, name + ' missing sunlit clouds');
    await toggle(page, 'shadow', true);
    const residual = await compare(page, 'clearAgain', 'clear');
    assert.equal(residual.changed, 0, name + ' hidden clouds must cast no shadow');
    await toggle(page, 'layer', true);
    const restored = await compare(page, 'restored', 'lit');
    assert.equal(restored.changed, 0, name + ' paused layers did not restore');
    await page.locator('#play-toggle').click();
    await page.waitForFunction(() => window.solarAtlas.snapshot().dynamics.bodies.find(b => b.id === 'earth').event > .9);
    await page.locator('#play-toggle').click();
    const time = () => page.evaluate(() => window.solarAtlas.snapshot().dynamics.bodies.find(b => b.id === 'earth').time);
    const pausedAt = await time();
    const evolved = await compare(page, 'storm', 'lit');
    assert.ok(evolved.changed > .1 * evolved.count);
    await page.waitForTimeout(350);
    assert.equal(await time(), pausedAt);
    const paused = await compare(page, 'still', 'storm');
    assert.equal(paused.changed, 0, name + ' clouds drifted during pause');
    assert.deepEqual(errors, []);
    report.push({ name, shadow, clouds, residual, restored, pausedAt, evolved, paused });
    console.log(name, report.at(-1));
    await page.close();
  }
  await writeFile(out + '/results.json', JSON.stringify(report, null, 2));
} finally {
  await browser.close();
}
