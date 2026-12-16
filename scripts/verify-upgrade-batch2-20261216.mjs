import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { launchBrowser } from './browser-launch.mjs';

const base = process.env.ATLAS_URL || 'http://127.0.0.1:4197';
const outDir = new URL('../test-results/upgrade-20261216/', import.meta.url);
await mkdir(outDir, { recursive: true });

const browser = await launchBrowser();
const summary = [];

async function snap(page, name) {
  const path = fileURLToPath(new URL(`${name}.png`, outDir));
  await page.screenshot({ path, animations: 'disabled', timeout: 60000 });
  return path;
}

async function sampleCanvas(page, selector = 'canvas') {
  const buf = await page.locator(selector).first().screenshot({ animations: 'disabled', timeout: 60000 });
  const { data } = await sharp(buf).resize(96, 64).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  let active = 0, rSum = 0, gSum = 0, bSum = 0;
  for (let i = 0; i < data.length; i += 3) {
    rSum += data[i]; gSum += data[i + 1]; bSum += data[i + 2];
    if (Math.max(data[i], data[i + 1], data[i + 2]) > 20) active++;
  }
  const n = data.length / 3;
  return { raw: data, activeFraction: active / n, meanRgb: [rSum / n, gSum / n, bSum / n] };
}

function diffFraction(a, b) {
  let changed = 0;
  const n = Math.min(a.raw.length, b.raw.length) / 3;
  for (let i = 0; i < n * 3; i += 3) {
    if (Math.abs(a.raw[i] - b.raw[i]) + Math.abs(a.raw[i + 1] - b.raw[i + 1]) + Math.abs(a.raw[i + 2] - b.raw[i + 2]) > 18) {
      changed++;
    }
  }
  return changed / n;
}

function attachTrackers(page) {
  const errors = [];
  page.on('pageerror', (e) => {
    const msg = `pageerror: ${e.stack || e.message}`;
    errors.push(msg);
    console.error('[ERR]', msg);
  });
  page.on('console', (m) => {
    if (m.type() === 'error') {
      const msg = `console.error: ${m.text()}`;
      errors.push(msg);
      console.error('[ERR]', msg);
    }
  });
  page.on('response', (res) => {
    if (res.url().startsWith(base) && res.status() >= 400 && !res.url().includes('/api/clouds')) {
      const msg = `HTTP ${res.status()} ${res.url()}`;
      errors.push(msg);
      console.error('[ERR]', msg);
    }
  });
  return errors;
}

async function verifyNoOverflow(page, label) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  assert.equal(overflow, false, `${label}: horizontal overflow detected`);
}

try {
  // 0. Check /sw.js is served cleanly with HTTP 200
  const swResp = await fetch(`${base}/sw.js`);
  assert.equal(swResp.status, 200, 'Service worker /sw.js must return 200');
  summary.push({ check: 'pwa-sw', status: 'pass', bytes: (await swResp.text()).length });

  // 1. Solar System Desktop — Constellations, Spacecraft, Shortcuts, 18 Labs, New Landings
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    const errors = attachTrackers(page);
    await page.goto(`${base}/solar-system/`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.solarAtlas?.snapshot()?.ready, null, { timeout: 60000 });
    await page.waitForTimeout(800);
    await verifyNoOverflow(page, 'solar-desktop');

    // Verify 5 scenes in switcher menu
    await page.locator('#scene-switcher').click();
    const sceneLinks = await page.locator('#scene-menu a[data-scene-link]').count();
    assert.equal(sceneLinks, 5, `expected 5 scenes in nav menu, got ${sceneLinks}`);
    await page.keyboard.press('Escape');

    // Toggle K (88 constellations + grid + Messier + 6 deep-sky portals)
    await page.keyboard.press('k');
    await page.waitForFunction(() => window.solarAtlas?.snapshot()?.constellations === true, null, { timeout: 15000 });
    await page.waitForTimeout(700);
    const portalCount = await page.locator('.sky-atlas-portal').count();
    assert.equal(portalCount, 6, `expected 6 deep-sky portals, got ${portalCount}`);
    await snap(page, '01-solar-constellations');
    await page.keyboard.press('k');

    // Toggle V (Deep-Space Spacecraft Layer)
    await page.keyboard.press('v');
    await page.waitForFunction(() => window.solarAtlas?.snapshot()?.spacecraft === true, null, { timeout: 15000 });
    await page.waitForTimeout(700);
    const scPins = await page.locator('.spacecraft-pin:not([hidden])').count();
    assert.ok(scPins >= 4, `expected >= 4 visible spacecraft pins, got ${scPins}`);
    await page.locator('.spacecraft-pin:not([hidden])').first().click({ force: true });
    await page.waitForSelector('.spacecraft-card:not([hidden])', { timeout: 5000 });
    await snap(page, '02-solar-spacecraft');
    await page.keyboard.press('v');

    // Press ? for Shortcuts Dialog
    await page.keyboard.press('Shift+?');
    await page.waitForSelector('#atlas-shortcuts-dialog[open]', { timeout: 8000 });
    await page.keyboard.press('Escape');

    // Open Observatory Labs -> verify 18 labs & open lagrange-jwst
    await page.locator('#topbar-observatory').click();
    await page.waitForSelector('.observatory-card', { timeout: 15000 });
    const labCount = await page.locator('.observatory-card').count();
    assert.equal(labCount, 18, `expected 18 observatory labs, got ${labCount}`);
    await page.locator('.observatory-card[data-experiment="lagrange-jwst"]').first().click();
    await page.waitForTimeout(900);
    await snap(page, '03-lab-lagrange-jwst');

    // Test binary .bin shape loading by selecting Arrokoth on fresh page
    const tNow = Date.parse('2026-12-16T12:00:00Z');
    await page.goto(`${base}/solar-system/?v=1&body=arrokoth&t=${tNow}&p=0`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.solarAtlas?.snapshot()?.ready, null, { timeout: 60000 });
    await page.waitForFunction(() => window.solarAtlas?.snapshot()?.bodies?.find((b) => b.id === 'arrokoth')?.shapeReady === true, null, { timeout: 25000 });

    // New Landing 1: Tromsø Arctic Aurora (earth-aurora)
    const tAurora = Date.parse('2026-12-16T22:00:00Z');
    await page.goto(`${base}/solar-system/?v=1&site=earth-aurora&t=${tAurora}&p=0`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.solarAtlas?.snapshot()?.surface?.siteId === 'earth-aurora', null, { timeout: 60000 });
    await page.waitForTimeout(1400);
    const auroraPx = await sampleCanvas(page, '.surface-canvas, #universe canvas');
    assert.ok(auroraPx.activeFraction > 0.15, `earth-aurora canvas too dark: ${auroraPx.activeFraction}`);
    await snap(page, '04-landing-earth-aurora');

    // New Landing 2: Ariel (ariel)
    const tAriel = Date.parse('2030-07-15T12:00:00Z');
    await page.goto(`${base}/solar-system/?v=1&site=ariel&t=${tAriel}&p=0`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.solarAtlas?.snapshot()?.surface?.siteId === 'ariel', null, { timeout: 60000 });
    await page.waitForTimeout(1400);
    const arielPx = await sampleCanvas(page, '.surface-canvas, #universe canvas');
    assert.ok(arielPx.activeFraction > 0.15, `ariel canvas too dark: ${arielPx.activeFraction}`);
    await snap(page, '05-landing-ariel');

    // New Landing 3: Dione (dione)
    const tDione = Date.parse('2029-09-10T18:00:00Z');
    await page.goto(`${base}/solar-system/?v=1&site=dione&t=${tDione}&p=0`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.solarAtlas?.snapshot()?.surface?.siteId === 'dione', null, { timeout: 60000 });
    await page.waitForTimeout(1400);
    const dionePx = await sampleCanvas(page, '.surface-canvas, #universe canvas');
    assert.ok(dionePx.activeFraction > 0.15, `dione canvas too dark: ${dionePx.activeFraction}`);
    await snap(page, '06-landing-dione');

    assert.deepEqual(errors, [], `Solar System errors: ${errors.join('; ')}`);
    summary.push({ check: 'solar-system', status: 'pass', sceneLinks, portalCount, scPins, labCount });
    console.log('[PASS] solar-system');
    await ctx.close();
  }

  // 2. Black Hole — EHT 230 GHz + EVPA + PSF, Thick Disk, First-Person Probe, Retarded Clock
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    const errors = attachTrackers(page);
    await page.goto(`${base}/black-hole/?v=1&spin=0.9&p=0`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.observatory?.getState()?.ready, null, { timeout: 60000 });
    await page.waitForTimeout(600);
    const st0 = await page.evaluate(() => window.observatory.getState());
    assert.deepEqual(st0.shaderErrors, [], `Black Hole shader errors: ${st0.shaderErrors}`);
    const optPx = await sampleCanvas(page, '#universe');
    assert.ok(optPx.activeFraction > 0.08);

    // EHT 230 GHz + 20 uas PSF + EVPA polarization
    await page.evaluate(() => window.observatory.setAdvancedViews({ observationMode: 'eht230', ehtPsf: true, ehtPolarization: true }));
    await page.waitForTimeout(600);
    const ehtPx = await sampleCanvas(page, '#universe');
    assert.ok(ehtPx.meanRgb[0] > ehtPx.meanRgb[1] && ehtPx.meanRgb[1] > ehtPx.meanRgb[2], `EHT palette not amber: ${ehtPx.meanRgb}`);
    assert.ok(diffFraction(optPx, ehtPx) > 0.08, 'EHT view did not visually diverge from optical');
    await snap(page, '07-bh-eht230-pol');

    // Volumetric Thick Disk in optical mode
    await page.evaluate(() => window.observatory.setAdvancedViews({ observationMode: 'optical', ehtPsf: false, ehtPolarization: false, diskStructure: 'thick' }));
    await page.waitForTimeout(600);
    const thickPx = await sampleCanvas(page, '#universe');
    assert.ok(diffFraction(optPx, thickPx) > 0.03, 'Thick disk did not visually diverge from thin disk');
    await snap(page, '08-bh-thick-disk');

    // First-person probe cockpit view
    await page.evaluate(() => {
      window.observatory.setAdvancedViews({ diskStructure: 'thin', probeView: 'first-person' });
    });
    await page.waitForSelector('#cockpit-hud:not([hidden])', { timeout: 5000 });
    await page.waitForTimeout(600);
    const fpPx = await sampleCanvas(page, '#universe');
    assert.ok(diffFraction(optPx, fpPx) > 0.15, 'First-person cockpit view did not visually diverge');
    await snap(page, '09-bh-first-person');

    // Retarded light-time clock mode
    await page.evaluate(() => window.observatory.setAdvancedViews({ probeView: 'distant', probeClock: 'retarded' }));
    await page.waitForTimeout(300);
    const stRet = await page.evaluate(() => window.observatory.getState());
    assert.equal(stRet.probe.clockMode, 'retarded');
    assert.deepEqual(errors, [], `Black Hole errors: ${errors.join('; ')}`);
    summary.push({ check: 'black-hole', status: 'pass', ehtMeanRgb: ehtPx.meanRgb.map((v) => Number(v.toFixed(1))) });
    await ctx.close();
  }

  // 3. Orion Nebula (Gaia/SIMBAD stars + Full Moon) & Whirlpool Galaxy (Full Moon)
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    const errors = attachTrackers(page);
    await page.goto(`${base}/orion-nebula/`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.orionAtlas?.snapshot()?.ready, null, { timeout: 60000 });
    await page.waitForTimeout(700);
    await page.keyboard.press('l');
    await page.waitForSelector('#orion-moon-hud:not([hidden])', { timeout: 5000 });
    await page.keyboard.press('s');
    await page.waitForSelector('#orion-star-markers:not([hidden])', { timeout: 5000 });
    await page.evaluate(() => window.orionAtlas.selectStar('theta1-ori-c'));
    await page.waitForSelector('#star-card:not([hidden])', { timeout: 5000 });
    await page.waitForTimeout(500);
    await snap(page, '10-orion-gaia-moon');

    await page.goto(`${base}/whirlpool-galaxy/`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.whirlpoolAtlas?.snapshot()?.ready, null, { timeout: 60000 });
    await page.waitForTimeout(500);
    await page.keyboard.press('l');
    await page.waitForSelector('#moon-hud:not([hidden])', { timeout: 5000 });
    await page.waitForTimeout(400);
    await snap(page, '11-whirlpool-moon');

    assert.deepEqual(errors, [], `Orion/Whirlpool errors: ${errors.join('; ')}`);
    summary.push({ check: 'orion-whirlpool', status: 'pass' });
    await ctx.close();
  }

  // 4. Fifth Scene: Pillars of Creation M16 & TRAPPIST-1 across 4 viewports
  const vpList = [
    ['desktop', { width: 1440, height: 900 }, false],
    ['phone', { width: 390, height: 844 }, true],
    ['short', { width: 640, height: 360 }, true],
    ['narrow', { width: 320, height: 568 }, true],
  ];
  for (const [vpName, viewport, isMobile] of vpList) {
    const ctx = await browser.newContext({ viewport, isMobile, hasTouch: isMobile, deviceScaleFactor: isMobile ? 2 : 1 });
    const page = await ctx.newPage();
    const errors = attachTrackers(page);
    await page.goto(`${base}/pillars-of-creation/`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.pillarsAtlas?.snapshot()?.ready, null, { timeout: 60000 });
    await page.waitForTimeout(600);
    await verifyNoOverflow(page, `m16-${vpName}`);
    const m16Px = await sampleCanvas(page, '#pillars-canvas');
    assert.ok(m16Px.activeFraction > 0.35, `m16-${vpName} canvas too empty: ${m16Px.activeFraction}`);

    if (vpName === 'desktop') {
      await snap(page, '12-m16-split-desktop');
      // Ruler & Moon ref
      await page.keyboard.press('m');
      await page.waitForSelector('#ruler-hud:not([hidden])', { timeout: 5000 });
      await page.keyboard.press('Escape');
      await page.keyboard.press('l');
      await page.waitForSelector('#moon-hud:not([hidden])', { timeout: 5000 });
      await page.keyboard.press('Escape');

      // 3D Volumetric Dust Pillar view
      await page.locator('[data-pillars-view="3d"]').click();
      await page.waitForSelector('#pillars-3d-canvas:not([hidden])', { timeout: 10000 });
      await page.waitForTimeout(1400);
      const px3d = await sampleCanvas(page, '#pillars-3d-canvas');
      assert.ok(px3d.activeFraction > 0.25, `m16 3d canvas too empty: ${px3d.activeFraction}`);
      await snap(page, '16-m16-3d');

      // JWST MIRI view
      await page.locator('[data-pillars-view="miri"]').click();
      await page.waitForTimeout(1000);
      await snap(page, '17-m16-miri');

      // TRAPPIST-1 Orbit + Size + 1e Surface Sky
      await page.locator('#mode-trappist').click();
      await page.waitForSelector('#trappist-card:not([hidden])', { timeout: 5000 });
      await page.waitForTimeout(600);
      const tpOrbitPx = await sampleCanvas(page, '#trappist-canvas');
      assert.ok(tpOrbitPx.activeFraction > 0.05);
      await snap(page, '18-trappist1-orbit');

      await page.locator('[data-trappist-view="sky"]').click();
      await page.waitForTimeout(600);
      const tpSkyPx = await sampleCanvas(page, '#trappist-canvas');
      assert.ok(tpSkyPx.activeFraction > 0.35, `TRAPPIST-1e sky too empty: ${tpSkyPx.activeFraction}`);
      await snap(page, '19-trappist1e-sky');
    } else {
      await snap(page, `m16-${vpName}`);
      await page.locator('#mode-trappist').click();
      await page.waitForTimeout(500);
      await verifyNoOverflow(page, `trappist-${vpName}`);
    }

    assert.deepEqual(errors, [], `M16/TRAPPIST-1 (${vpName}) errors: ${errors.join('; ')}`);
    summary.push({ check: `pillars-${vpName}`, status: 'pass' });
    await ctx.close();
  }

  await writeFile(fileURLToPath(new URL('summary.json', outDir)), JSON.stringify(summary, null, 2));
  console.log('ALL UPGRADE BATCH 2 VISUAL VERIFICATIONS PASSED:', JSON.stringify(summary));
} finally {
  await browser.close();
}
