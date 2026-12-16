import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { PNG } from 'pngjs';
import { launchBrowser } from './browser-launch.mjs';

const base = process.env.ATLAS_URL || 'http://127.0.0.1:4177';
const out = 'test-results/upgrade-20261216';
await mkdir(out, { recursive: true });

const viewports = [
  ['desktop', 1440, 900],
  ['phone', 390, 844],
  ['short', 800, 450],
  ['compact', 640, 360],
];

function diffPng(bufA, bufB) {
  const a = PNG.sync.read(bufA);
  const b = PNG.sync.read(bufB);
  assert.equal(a.width, b.width);
  assert.equal(a.height, b.height);
  let changed = 0, maxDiff = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    const d = Math.max(
      Math.abs(a.data[i] - b.data[i]),
      Math.abs(a.data[i + 1] - b.data[i + 1]),
      Math.abs(a.data[i + 2] - b.data[i + 2]),
    );
    if (d > maxDiff) maxDiff = d;
    if (d >= 4) changed++;
  }
  return { changed, maxDiff };
}

function nonBlankStats(buf) {
  const img = PNG.sync.read(buf);
  let lit = 0, bright = 0;
  for (let i = 0; i < img.data.length; i += 4) {
    const lum = img.data[i] + img.data[i + 1] + img.data[i + 2];
    if (lum > 45) lit++;
    if (lum > 220) bright++;
  }
  return { lit, bright, total: img.width * img.height };
}

async function checkTapTargets(page, selectors) {
  return page.evaluate((sels) => {
    const issues = [];
    for (const sel of sels) {
      for (const el of document.querySelectorAll(sel)) {
        const rect = el.getBoundingClientRect();
        if (rect.width === 0 && rect.height === 0) continue;
        if (rect.width < 43.5 || rect.height < 43.5) {
          issues.push(`${sel} (${el.id || el.className}): ${rect.width.toFixed(1)}x${rect.height.toFixed(1)}`);
        }
        if (rect.left < -1 || rect.right > innerWidth + 1 || rect.top < -1 || rect.bottom > innerHeight + 1) {
          issues.push(`${sel} out-of-bounds: [${rect.left.toFixed(0)},${rect.top.toFixed(0)},${rect.right.toFixed(0)},${rect.bottom.toFixed(0)}]`);
        }
      }
    }
    return issues;
  }, selectors);
}

// 1. Verify brand icons, OG image and manifest endpoints
for (const path of ['/shared/favicon.svg', '/shared/icon-192.png', '/shared/icon-512.png', '/shared/og-card.png', '/shared/manifest.webmanifest']) {
  const res = await fetch(new URL(path, base));
  assert.equal(res.status, 200, `${path} status ${res.status}`);
  if (path.endsWith('.webmanifest')) {
    const manifest = await res.json();
    assert.equal(manifest.start_url, '/solar-system/');
    assert.ok(manifest.icons.length >= 3);
  }
}

const browser = await launchBrowser();
const summary = { passed: true, viewports: {}, checks: {} };

try {
  // 2. Four-viewport verification of Solar System: Constellations, Scale Comparator, Command Palette, Live 1x
  for (const [vpName, width, height] of viewports) {
    const errors = [];
    const context = await browser.newContext({
      viewport: { width, height },
      reducedMotion: 'reduce',
      hasTouch: width < height,
    });
    const page = await context.newPage();
    page.on('pageerror', e => errors.push(`pageerror: ${e.message}`));
    page.on('console', m => { if (m.type() === 'error') errors.push(`console.error: ${m.text()}`); });

    await page.goto(new URL('/solar-system/', base).href, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => {
      const s = window.solarAtlas?.snapshot();
      return s?.ready && s.loading.renderedFrames >= 2 && document.querySelector('#loading-screen').hidden;
    }, null, { timeout: 90000 });

    // Confirm no stray ">" text node after #play-toggle
    const strayText = await page.evaluate(() => {
      const btn = document.getElementById('play-toggle');
      const next = btn?.nextSibling;
      return next?.nodeType === 3 ? next.textContent.trim() : '';
    });
    assert.equal(strayText, '', `${vpName}: stray text after #play-toggle: "${strayText}"`);

    // Pause clock for deterministic before/after constellation pixel diff
    await page.evaluate(() => {
      if (window.solarAtlas.snapshot().playing) document.getElementById('play-toggle').click();
    });
    await page.waitForTimeout(250);
    const beforeConst = await page.locator('#universe canvas').screenshot({ animations: 'disabled' });

    // Open Display Settings & toggle Constellations + Deep-Sky Portals
    await page.locator('#display-settings summary').click();
    await page.locator('#constellation-toggle').click();
    await page.locator('#display-settings-close').click();
    await page.waitForFunction(() => window.solarAtlas.snapshot().constellations === true && document.querySelectorAll('.sky-atlas-constellation').length >= 25);
    await page.waitForTimeout(300);

    const afterConst = await page.locator('#universe canvas').screenshot({ animations: 'disabled' });
    const constDiff = diffPng(beforeConst, afterConst);
    assert.ok(constDiff.changed > 80 && constDiff.maxDiff >= 12, `${vpName}: constellation lines not rendered (${JSON.stringify(constDiff)})`);

    if (vpName === 'desktop' || vpName === 'phone') {
      await page.screenshot({ path: `${out}/${vpName}-constellations.png`, animations: 'disabled' });
    }

    // Verify a visible Deep-Sky Portal button can open its card with valid href and >=44px controls
    const visiblePortals = await page.locator('.sky-atlas-portal:not([hidden])').count();
    if (visiblePortals > 0) {
      await page.locator('.sky-atlas-portal:not([hidden])').first().click();
      await page.waitForSelector('.sky-portal-card:not([hidden])');
      const portalIssues = await checkTapTargets(page, ['.sky-portal-card-close', '.sky-portal-card-go']);
      assert.deepEqual(portalIssues, [], `${vpName} portal card issues: ${portalIssues}`);
      await page.locator('.sky-portal-card-close').click();
    }

    // Turn constellations off before scale comparator
    await page.locator('#display-settings summary').click();
    await page.locator('#constellation-toggle').click();

    // Open 1:1 Scale & Real-Time Distance Comparator
    await page.locator('#scale-compare-button').click();
    await page.waitForSelector('#scale-comparator-dialog[open]');
    await page.locator('.scale-preset[data-preset="saturn-earth"]').click();
    await page.waitForTimeout(250);
    const scaleCanvasShot = await page.locator('.scale-canvas').screenshot({ animations: 'disabled' });
    const scaleStats = nonBlankStats(scaleCanvasShot);
    assert.ok(scaleStats.lit > 1200, `${vpName}: scale comparator canvas blank (${JSON.stringify(scaleStats)})`);
    const scaleIssues = await checkTapTargets(page, ['.scale-close', '#scale-swap', '#scale-rings-toggle', '#scale-focus-small', '#scale-fit-both']);
    assert.deepEqual(scaleIssues, [], `${vpName} scale comparator tap issues: ${scaleIssues}`);
    const metricsText = await page.locator('#scale-metrics').innerText();
    assert.match(metricsText, /km|AU/, `${vpName}: missing distance telemetry`);
    if (vpName === 'desktop' || vpName === 'phone') {
      await page.screenshot({ path: `${out}/${vpName}-scale-comparator.png`, animations: 'disabled' });
    }
    await page.locator('.scale-close').click();

    // Open Global Command Palette via '/' shortcut & verify search
    await page.keyboard.press('/');
    await page.waitForSelector('#command-palette-dialog[open]');
    await page.locator('.palette-input').fill('旅行者');
    await page.waitForTimeout(120);
    const paletteHits = await page.locator('.palette-item').count();
    assert.ok(paletteHits >= 1, `${vpName}: command palette found no results for 旅行者`);
    if (vpName === 'desktop') {
      await page.screenshot({ path: `${out}/${vpName}-command-palette.png`, animations: 'disabled' });
    }
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('#command-palette-dialog')?.open);

    // Test 1x Live Real-Time Sync toggle in Time Settings
    await page.locator('#time-settings-toggle').click();
    await page.locator('#time-live-sync').click();
    const liveState = await page.evaluate(() => window.solarAtlas.snapshot());
    assert.equal(liveState.liveClock, true, `${vpName}: liveClock failed to activate`);
    assert.ok(Math.abs(liveState.date - Date.now()) < 15000, `${vpName}: liveClock did not sync to now`);
    await page.locator('#time-live-sync').click();
    assert.equal(await page.evaluate(() => window.solarAtlas.snapshot().liveClock), false);
    await page.locator('#time-settings-close').click();

    assert.deepEqual(errors, [], `${vpName} solar errors: ${errors.join('; ')}`);
    summary.viewports[vpName] = { constDiff, visiblePortals, scaleLitPx: scaleStats.lit, paletteHits };
    await context.close();
  }

  // 3. Direct Share Links for New Observatory Labs (Lunar Libration + Voyager 2 Gravity Assist), Tiangong, Whirlpool 3D, and Black Hole Light-Echo
  const desktopCtx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  const page = await desktopCtx.newPage();
  const labErrors = [];
  page.on('pageerror', e => labErrors.push(`pageerror: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error') labErrors.push(`console.error: ${m.text()}`); });

  // 3a. Lunar Libration direct share link + interactive instrument panel
  await page.goto(new URL('/solar-system/?v=1&lab=lunar-libration&pos=850', base).href, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#atlas-observation[data-scene="lunar-libration"][data-ready="true"]', { timeout: 60000 });
  await page.waitForTimeout(300);
  const llShot = await page.locator('#atlas-observation .ob-screen').screenshot({ animations: 'disabled' });
  assert.ok(nonBlankStats(llShot).lit > 4000, 'Lunar libration full-screen observation appears blank');
  await page.screenshot({ path: `${out}/desktop-lab-lunar-libration.png`, animations: 'disabled' });
  const obTapIssues = await checkTapTargets(page, ['#atlas-observation .ob-exit', '#atlas-observation .ob-tools', '#atlas-observation .ob-share', '#atlas-observation .ob-clean']);
  assert.deepEqual(obTapIssues, [], `Lunar libration tap issues: ${obTapIssues}`);
  await page.locator('#atlas-observation .ob-tools').click();
  await page.waitForSelector('#sky-lab-dialog[data-lab="lunar-libration"][open]', { timeout: 30000 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${out}/desktop-lab-lunar-libration-tools.png`, animations: 'disabled' });
  summary.checks.lunarLibration = { lit: nonBlankStats(llShot).lit };

  // 3b. Voyager 2 Gravity Assist direct share link + vector mode + interactive instrument panel
  await page.goto(new URL('/solar-system/?v=1&lab=gravity-assist&pos=1200', base).href, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#atlas-observation[data-scene="gravity-assist"][data-ready="true"]', { timeout: 60000 });
  await page.waitForTimeout(300);
  const gaShot = await page.locator('#atlas-observation .ob-screen').screenshot({ animations: 'disabled' });
  assert.ok(nonBlankStats(gaShot).lit > 3000, 'Voyager gravity assist observation appears blank');
  await page.screenshot({ path: `${out}/desktop-lab-gravity-assist.png`, animations: 'disabled' });
  await page.locator('#atlas-observation .ob-switch').click();
  await page.waitForTimeout(250);
  await page.screenshot({ path: `${out}/desktop-lab-gravity-assist-vector.png`, animations: 'disabled' });
  await page.locator('#atlas-observation .ob-tools').click();
  await page.waitForSelector('#sky-lab-dialog[data-lab="gravity-assist"][open]', { timeout: 30000 });
  await page.waitForTimeout(350);
  await page.screenshot({ path: `${out}/desktop-lab-gravity-assist-tools.png`, animations: 'disabled' });
  summary.checks.gravityAssist = { lit: nonBlankStats(gaShot).lit };

  // 3c. Tiangong share link
  await page.goto(new URL('/solar-system/?v=1&station=tiangong&shot=dawn&tt=240000', base).href, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('dialog.tg-orbit[open]', { timeout: 60000 });
  await page.waitForSelector('[data-tg="share"]');
  const tgIssues = await checkTapTargets(page, ['[data-tg="back"]', '[data-tg="share"]', '[data-tg="info"]']);
  assert.deepEqual(tgIssues, [], `Tiangong tap issues: ${tgIssues}`);
  summary.checks.tiangongShare = { open: true };

  // 3d. Whirlpool Galaxy 3D Exploration direct share link
  await page.goto(new URL('/whirlpool-galaxy/?v=1&explore=1&fcam=0.42~0.65~12.5~1.2~-0.8', base).href, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean(window.whirlpoolAtlas?.snapshot()?.flight?.frames >= 1), null, { timeout: 60000 });
  const m51State = await page.evaluate(() => window.whirlpoolAtlas.snapshot().flight);
  assert.ok(Math.abs(m51State.pose.azimuth - 0.42) < 0.01, `M51 azimuth=${m51State.pose.azimuth}`);
  assert.ok(Math.abs(m51State.pose.distance - 12.5) < 0.05, `M51 distance=${m51State.pose.distance}`);
  assert.equal(await page.locator('#flight-share').isVisible(), true);
  await page.screenshot({ path: `${out}/desktop-whirlpool-3d-share.png`, animations: 'disabled' });
  summary.checks.whirlpool3DShare = { azimuth: m51State.pose.azimuth, distance: m51State.pose.distance };

  // 3e. Black Hole Relativistic Light-Echo on Sgr A* scale
  await page.goto(new URL('/black-hole/?v=1&spin=0.9&mass=sgr', base).href, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.observatory?.getState().frames >= 2 && document.querySelector('#loading').hidden, null, { timeout: 60000 });
  // Find a disk pixel via observatory.pick and click it on canvas
  const diskSpot = await page.evaluate(() => {
    for (const [x, y] of [[0.34, 0.52], [0.66, 0.52], [0.5, 0.36], [0.5, 0.64], [0.38, 0.50]]) {
      const p = window.observatory.pick(x, y);
      if (p.structure === 'disk' || p.structure === 'lensed-disk') return { x, y, ...p };
    }
    return null;
  });
  assert.ok(diskSpot, 'Could not find accretion disk pixel to test light-echo');
  const box = await page.locator('#universe').boundingBox();
  await page.mouse.click(box.x + box.width * diskSpot.x, box.y + box.height * diskSpot.y);
  await page.waitForSelector('#sector-strip:not([hidden])');
  const sectorText = await page.locator('#sector-label').innerText();
  assert.match(sectorText, /次级像约滞后/, `Missing relativistic delay label: "${sectorText}"`);
  await page.locator('#echo-sector').click();
  await page.waitForTimeout(300);
  const bhState = await page.evaluate(() => window.observatory.getState());
  assert.equal(bhState.sector.echo, true, 'Light echo toggle failed');
  assert.deepEqual(bhState.shaderErrors, [], `Black hole shader errors: ${bhState.shaderErrors}`);
  await page.screenshot({ path: `${out}/desktop-black-hole-light-echo.png`, animations: 'disabled' });
  summary.checks.blackHoleLightEcho = { sectorText, delayEcho: bhState.sector.echo };

  // 3f. Surface View Constellations & Deep-Sky Portals on Apollo 15 Moon
  await page.goto(new URL('/solar-system/?v=1&t=50000400000&site=moon&p=0', base).href, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.querySelector('.surface-view')?.dataset.phase === 'landed', null, { timeout: 90000 });
  await page.waitForTimeout(350);
  const surfBefore = await page.locator('.surface-canvas canvas').screenshot({ animations: 'disabled' });
  await page.locator('.surface-aim').click();
  await page.locator('.surface-aim-list button[data-constellations="toggle"]').click();
  await page.waitForFunction(() => window.solarAtlas.snapshot().surface?.constellations === true);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(350);
  const surfAfter = await page.locator('.surface-canvas canvas').screenshot({ animations: 'disabled' });
  const surfDiff = diffPng(surfBefore, surfAfter);
  assert.ok(surfDiff.changed > 40, `Surface constellations did not draw (${JSON.stringify(surfDiff)})`);
  await page.screenshot({ path: `${out}/desktop-surface-constellations.png`, animations: 'disabled' });
  summary.checks.surfaceConstellations = surfDiff;

  assert.deepEqual(labErrors, [], `Feature checks errors: ${labErrors.join('; ')}`);
  await desktopCtx.close();

  await writeFile(`${out}/report.json`, JSON.stringify(summary, null, 2));
  console.log('UPGRADE 2026-12-16 GPU VERIFICATION PASSED:', JSON.stringify(summary));
} finally {
  await browser.close();
}
