import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { PNG } from 'pngjs';
import { launchBrowser } from './browser-launch.mjs';

const base = process.env.ATLAS_URL || 'http://127.0.0.1:3000';
const solar = new URL('/solar-system/', base);
const out = 'test-results/volatile-activity';
const dawn = Date.parse('2026-09-18T00:20:25Z');
const night = dawn + 4.54 * 3_600_000;
const screens = [['desktop', 1440, 900], ['phone', 390, 844], ['short', 800, 450], ['compact', 640, 360]];
const browser = await launchBrowser();
const report = [];
await mkdir(out, { recursive: true });

function pixelDifference(before, after, region) {
  const a = PNG.sync.read(before), b = PNG.sync.read(after);
  assert.equal(a.width, b.width);
  assert.equal(a.height, b.height);
  let changed = 0, peak = 0, total = 0;
  let left = a.width, right = 0, top = a.height, bottom = 0;
  for (let index = 0; index < a.data.length; index += 4) {
    const x = index / 4 % a.width, y = Math.floor(index / 4 / a.width);
    if (region && (Math.abs(x - region.x) > region.dx || Math.abs(y - region.y) > region.dy)) continue;
    const difference = Math.max(Math.abs(a.data[index] - b.data[index]),
      Math.abs(a.data[index + 1] - b.data[index + 1]), Math.abs(a.data[index + 2] - b.data[index + 2]));
    peak = Math.max(peak, difference);
    if (difference < 6) continue;
    left = Math.min(left, x); right = Math.max(right, x);
    top = Math.min(top, y); bottom = Math.max(bottom, y);
    total += difference;
    changed++;
  }
  return { changed, peak, meanChanged: changed ? total / changed : 0, area: a.width * a.height,
    bounds: changed ? { left, right, top, bottom } : null };
}

function share(fields) {
  const url = new URL(solar);
  for (const [key, value] of Object.entries({ v: '1', t: dawn, p: '0', ...fields })) url.searchParams.set(key, String(value));
  return url.href;
}

const snap = page => page.evaluate(() => window.solarAtlas.snapshot());
const settled = page => page.waitForFunction(() => {
  const s = window.solarAtlas?.snapshot();
  return s?.loading.renderedFrames >= 2 && !s.flight && !s.ephemeris.blocked && document.querySelector('#loading-screen').hidden;
});
const landed = page => page.waitForFunction(() => document.querySelector('.surface-view')?.dataset.phase === 'landed');
const frames = page => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
const capture = (page, name, kind) => page.screenshot({ path: `${out}/${name}-${kind}.png` });

async function scenePixels(page, surface = false) {
  const sheet = await page.addStyleTag({ content: surface
    ? '.surface-view > :not(.surface-canvas){opacity:0!important}'
    : '#app > :not(#universe){opacity:0!important}' });
  try {
    await frames(page);
    return await page.locator(surface ? '.surface-canvas canvas' : '#universe canvas').screenshot();
  } finally { await sheet.evaluate(node => node.remove()); }
}

async function bounds(page, selector) {
  const target = page.locator(selector).first();
  await target.scrollIntoViewIfNeeded();
  await target.press('Tab');
  await target.focus();
  const result = await target.evaluate(element => {
    const r = element.getBoundingClientRect(), hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return [r.x, r.y, r.right, r.bottom, r.width, r.height, element.contains(hit), parseFloat(getComputedStyle(element).outlineWidth)];
  });
  const [x, y, right, bottom, width, height, hit, ring] = result;
  const vp = page.viewportSize();
  assert.ok(x >= 0 && y >= 0 && right <= vp.width + .1 && bottom <= vp.height + .1 && width >= 44 && height >= 44 && hit && ring >= 2,
    `${selector}: ${JSON.stringify(result)}`);
  return result;
}

async function toggleOrbitActivity(page) {
  await page.locator('#display-settings summary').click();
  await page.locator('#activity-toggle').click();
  await page.locator('#display-settings-close').click();
  await frames(page);
}

try {
  for (const [name, width, height] of screens.filter(([name]) => !process.env.ATLAS_VIEWPORT || name === process.env.ATLAS_VIEWPORT)) {
    const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', hasTouch: width < height });
    const page = await context.newPage();
    page.setDefaultTimeout(90_000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    page.on('response', response => { if (response.status() >= 400) errors.push(`HTTP ${response.status()} ${response.url()}`); });
    try {
      await page.goto(share({ body: 'makemake' }));
      await settled(page);
      const moonChoice = page.locator('.planet-choice[data-body="mk2"]');
      await bounds(page, '.planet-choice[data-body="mk2"]');
      assert.match(await moonChoice.innerText(), /MK2/);
      assert.equal(await moonChoice.locator('.landing-badge,[data-landing-site]').count(), 0);
      await moonChoice.click();
      await settled(page);
      await page.waitForFunction(() => window.solarAtlas.snapshot().bodies.some(body => body.id === 'mk2' && body.detailReady && body.textureWidth >= 1024));
      let state = await snap(page);
      assert.equal(state.selected, 'mk2');
      assert.equal(state.catalog, 'system:makemake');
      assert.equal(state.bodies.find(body => body.id === 'mk2').radiusKm, 87.5);
      assert.deepEqual(state.landmarks.landing, []);
      assert.match(await page.locator('#planet-facts').innerText(), /22,250/);
      await capture(page, name, 'mk2');
      await page.locator('#observation-settings summary').click();
      await page.locator('#family-select').selectOption('system:makemake');
      await settled(page);
      assert.equal((await snap(page)).system, true);
      await capture(page, name, 'makemake-system');

      if (name === 'desktop') await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.goto(share({ site: 'ceres' }));
      await landed(page);
      const day = (await snap(page)).surface;
      assert.ok(day.targets.Sun.direction[1] > .30 && day.occator.strength >= .9);
      await capture(page, name, 'occator-surface-day');
      const mistOn = await scenePixels(page, true);
      await page.locator('.surface-info-button').click();
      const toggleBounds = await bounds(page, '.surface-occator-toggle');
      const rateBounds = await bounds(page, '.surface-occator-rate');
      const header = await page.locator('.has-occator .surface-details-header').boundingBox();
      assert.ok(Math.min(toggleBounds[1], rateBounds[1]) >= header.y + header.height + 3);
      const gap = Math.hypot(Math.max(0, rateBounds[0] - toggleBounds[2], toggleBounds[0] - rateBounds[2]),
        Math.max(0, rateBounds[1] - toggleBounds[3], toggleBounds[1] - rateBounds[3]));
      assert.ok(gap >= 7.95);
      assert.match(await page.locator('.surface-occator p').innerText(), /未复现.*未确定/);
      await capture(page, name, 'occator-controls');
      await page.locator('.surface-occator-rate').selectOption('4');
      assert.equal((await snap(page)).surface.occator.rate, 4);
      await page.locator('.surface-occator-toggle').click();
      await page.keyboard.press('Escape');
      assert.equal((await snap(page)).surface.occator.enabled, false);
      await capture(page, name, 'occator-surface-off');
      const mistOff = await scenePixels(page, true);
      const surfaceDiff = pixelDifference(mistOff, mistOn);
      console.log(name, 'Occator surface pixels', JSON.stringify(surfaceDiff));
      assert.ok(surfaceDiff.changed > 40 && surfaceDiff.changed / surfaceDiff.area < 0.085, JSON.stringify(surfaceDiff));
      if (name === 'desktop') {
        await page.locator('.surface-info-button').click();
        await page.locator('.surface-occator-toggle').click();
        await page.keyboard.press('Escape');
        const elapsed = (await snap(page)).surface.occator.time;
        await page.locator('.surface-pause').click();
        await page.waitForFunction(previous => window.solarAtlas.snapshot().surface.occator.time > previous + .15, elapsed);
        await page.locator('.surface-pause').click();
        const paused = (await snap(page)).surface.occator.time;
        await frames(page);
        assert.equal((await snap(page)).surface.occator.time, paused);
        await page.emulateMedia({ reducedMotion: 'reduce' });
      }

      await page.goto(share({ site: 'ceres', t: night }));
      await landed(page);
      const afterDark = (await snap(page)).surface;
      assert.ok(afterDark.targets.Sun.direction[1] < 0 && afterDark.occator.enabled && afterDark.occator.strength === 0);
      await capture(page, name, 'occator-surface-night');
      const nightOn = await scenePixels(page, true);
      await page.locator('.surface-info-button').click();
      await page.locator('.surface-occator-toggle').click();
      await page.keyboard.press('Escape');
      const nightDiff = pixelDifference(await scenePixels(page, true), nightOn);
      assert.ok(nightDiff.changed <= 5, JSON.stringify(nightDiff));

      await page.goto(share({ body: 'ceres', landmark: 'occator' }));
      await settled(page);
      await page.waitForFunction(() => window.solarAtlas.snapshot().dynamics.bodies.find(body => body.id === 'ceres').volatile?.visible);
      state = await snap(page);
      assert.equal(state.landmarks.active, 'occator');
      const sunAgreement = Math.abs(state.dynamics.bodies.find(body => body.id === 'ceres').volatile.altitudeSine - day.targets.Sun.direction[1]);
      assert.ok(sunAgreement < .0001, `Occator solar altitude sine mismatch: ${sunAgreement}`);
      await capture(page, name, 'occator-orbit');
      const orbitOn = await scenePixels(page);
      await toggleOrbitActivity(page);
      const orbitDiff = pixelDifference(await scenePixels(page), orbitOn);
      console.log(name, 'Occator orbit pixels', JSON.stringify(orbitDiff));
      assert.ok(orbitDiff.changed > 12 && orbitDiff.changed / orbitDiff.area < .045);

      await page.goto(share({ body: 'europa' }));
      await settled(page);
      state = await snap(page);
      assert.ok(!state.dynamics.bodies.find(body => body.id === 'europa').volatile?.visible);
      await page.locator('#play-toggle').click();
      await page.locator('#body-details-button').click();
      await page.locator('#activity-rate').selectOption('4');
      await bounds(page, '#event-trigger');
      assert.match(await page.locator('#feature-description').innerText(), /JWST 2023.*未检出.*哈勃.*重分析.*仍待确认/);
      await page.locator('#event-trigger').click();
      await page.waitForFunction(() => {
        const s = window.solarAtlas.snapshot();
        const plume = s.dynamics.bodies.find(body => body.id === 'europa');
        return plume.volatile?.strength > 0.85 && plume.eventProgress >= 0.37 && s.landmarks.active === 'europa-plumes' && !s.flight;
      });
      await page.locator('#play-toggle').click();
      await frames(page);
      const plumeState = await snap(page);
      const plumeRecord = plumeState.dynamics.bodies.find(body => body.id === 'europa').volatile;
      assert.ok(plumeRecord.visible && plumeRecord.strength > .65);
      assert.match(await page.locator('#landmark-brief-text').innerText(), /尚未|仍待确认/);
      await capture(page, name, 'europa-candidate');
      const plumeOn = await scenePixels(page);
      await toggleOrbitActivity(page);
      const plumeOff = await scenePixels(page);
      const pin = plumeState.landmarks.markers.find(marker => marker.id === 'europa-plumes');
      assert.ok(pin.visible, `${name}: candidate plume marker is obscured`);
      const radius = plumeState.bodies.find(body => body.id === 'europa').radiusPx;
      const plumeDiff = pixelDifference(plumeOff, plumeOn, { x: pin.x, y: pin.y, dx: Math.max(18, radius * 0.29), dy: Math.max(24, radius * 0.48) });
      console.log(name, 'Europa candidate pixels', JSON.stringify(plumeDiff));
      assert.ok(plumeDiff.changed > 25 && plumeDiff.changed / plumeDiff.area < .04, JSON.stringify(plumeDiff));
      state = await snap(page);
      assert.equal(state.date, plumeState.date);
      assert.equal(state.landmarks.active, null);
      assert.ok(!state.dynamics.bodies.find(body => body.id === 'europa').volatile.visible);
      await capture(page, name, 'europa-disabled');
      assert.deepEqual(errors, []);
      report.push({ name, width, height, hazeControls: { toggleBounds, rateBounds, gap }, surfaceDiff, nightDiff, orbitDiff, plumeDiff,
        daySun: day.targets.Sun.direction[1], nightSun: afterDark.targets.Sun.direction[1], sunAgreement, europaPhase: plumeRecord.strength });
      await writeFile(`${out}/report.json`, JSON.stringify(report, null, 2));
      console.log(name, 'MK2, Occator and Europa passed');
    } catch (error) {
      await capture(page, name, 'failure').catch(() => {});
      await writeFile(`${out}/failure-${name}.json`, JSON.stringify({ error: error.stack, errors, state: await snap(page).catch(() => null) }, null, 2));
      throw error;
    } finally { await context.close(); }
  }
} finally { await browser.close(); }
