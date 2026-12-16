import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { PNG } from 'pngjs';
import { launchBrowser } from './browser-launch.mjs';

const base = process.argv[2] || process.env.ATLAS_URL || 'http://127.0.0.1:4180/';
const out = 'test-results/upgrade-phase2-20261216';
await mkdir(out, { recursive: true });

function nonBlankStats(buf) {
  const img = PNG.sync.read(buf);
  let lit = 0;
  for (let i = 0; i < img.data.length; i += 4) {
    if (img.data[i] + img.data[i + 1] + img.data[i + 2] > 36) lit++;
  }
  return { width: img.width, height: img.height, lit };
}

async function checkBounds(page, selectors, minSize = 40) {
  const vp = page.viewportSize();
  const issues = [];
  for (const sel of selectors) {
    const loc = page.locator(sel).first();
    if (!(await loc.isVisible().catch(() => false))) {
      issues.push(`${sel} not visible`);
      continue;
    }
    const r = await loc.boundingBox();
    if (!r) { issues.push(`${sel} no box`); continue; }
    if (r.width < minSize - 0.2 || r.height < minSize - 0.2) {
      issues.push(`${sel} small: ${r.width.toFixed(1)}x${r.height.toFixed(1)}`);
    }
    if (r.x < -1 || r.y < -1 || r.x + r.width > vp.width + 1 || r.y + r.height > vp.height + 1) {
      issues.push(`${sel} out-of-bounds: [${r.x.toFixed(0)},${r.y.toFixed(0)},${(r.x + r.width).toFixed(0)},${(r.y + r.height).toFixed(0)}] vs ${vp.width}x${vp.height}`);
    }
  }
  return issues;
}

const browser = await launchBrowser();
const summary = { passed: false, checks: {} };

try {
  // 1. Live Ephemeris Almanac (desktop + phone)
  for (const [vpName, width, height] of [['desktop', 1440, 900], ['phone', 390, 844]]) {
    const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', hasTouch: width < 600 });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(`pageerror: ${e.message}`));
    page.on('console', m => { if (m.type() === 'error') errors.push(`console.error: ${m.text()}`); });

    await page.goto(new URL('/solar-system/', base).href, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => {
      const s = window.solarAtlas?.snapshot();
      return s?.ready && s.loading.renderedFrames >= 2 && document.querySelector('#loading-screen').hidden;
    }, null, { timeout: 90000 });

    await page.locator('#topbar-moments').click();
    await page.waitForSelector('#moments-dialog[open]');
    await page.locator('[data-moment-tab="almanac"]').click();
    await page.waitForSelector('#moments-almanac-section [data-almanac-index="0"]', { timeout: 15000 });
    const count = await page.locator('#moments-almanac-section [data-almanac-index]').count();
    assert.ok(count >= 7, `${vpName}: expected >=7 almanac events, got ${count}`);
    await page.screenshot({ path: `${out}/${vpName}-almanac.png`, animations: 'disabled' });

    // Click first almanac event and confirm dialog closes & date changes cleanly
    const beforeDate = await page.evaluate(() => window.solarAtlas.snapshot().date);
    await page.locator('#moments-almanac-section [data-almanac-index="0"]').click();
    await page.waitForFunction(() => !document.querySelector('#moments-dialog')?.open);
    await page.waitForTimeout(300);
    const afterDate = await page.evaluate(() => window.solarAtlas.snapshot().date);
    assert.ok(afterDate !== beforeDate, `${vpName}: almanac jump did not update date`);

    assert.deepEqual(errors, [], `${vpName} almanac errors: ${errors.join('; ')}`);
    summary.checks[`almanac_${vpName}`] = { count };
    await ctx.close();
  }

  // 2. Labs #13 (Laplace Resonance) & #14 (Earth Seasons) on desktop
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(`pageerror: ${e.message}`));
    page.on('console', m => { if (m.type() === 'error') errors.push(`console.error: ${m.text()}`); });

    // 2a. Lab #13 Laplace Resonance
    await page.goto(new URL('/solar-system/?v=1&lab=laplace-resonance&pos=600', base).href, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#atlas-observation[data-scene="laplace-resonance"][data-ready="true"]', { timeout: 60000 });
    await page.waitForTimeout(300);
    const lrShot = await page.locator('#atlas-observation .ob-screen').screenshot({ animations: 'disabled' });
    assert.ok(nonBlankStats(lrShot).lit > 3000, 'Laplace resonance canvas appears blank');
    await page.screenshot({ path: `${out}/desktop-lab-laplace.png`, animations: 'disabled' });
    await page.locator('#atlas-observation .ob-switch').click();
    await page.waitForTimeout(250);
    await page.screenshot({ path: `${out}/desktop-lab-laplace-physics.png`, animations: 'disabled' });
    await page.locator('#atlas-observation .ob-tools').click();
    await page.waitForSelector('#sky-lab-dialog[data-lab="laplace-resonance"][open]', { timeout: 20000 });
    await page.waitForTimeout(350);
    await page.screenshot({ path: `${out}/desktop-lab-laplace-tools.png`, animations: 'disabled' });
    summary.checks.laplaceLab = { lit: nonBlankStats(lrShot).lit };

    // 2b. Lab #14 Earth Seasons
    await page.goto(new URL('/solar-system/?v=1&lab=earth-seasons&pos=940', base).href, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#atlas-observation[data-scene="earth-seasons"][data-ready="true"]', { timeout: 60000 });
    await page.waitForTimeout(350);
    const esShot = await page.locator('#atlas-observation .ob-screen').screenshot({ animations: 'disabled' });
    assert.ok(nonBlankStats(esShot).lit > 4000, 'Earth seasons canvas appears blank');
    await page.screenshot({ path: `${out}/desktop-lab-seasons.png`, animations: 'disabled' });
    await page.locator('#atlas-observation .ob-switch').click();
    await page.waitForTimeout(250);
    await page.screenshot({ path: `${out}/desktop-lab-seasons-orbit.png`, animations: 'disabled' });
    await page.locator('#atlas-observation .ob-tools').click();
    await page.waitForSelector('#sky-lab-dialog[data-lab="earth-seasons"][open]', { timeout: 20000 });
    await page.waitForTimeout(300);
    await page.locator('[data-es-loc="sydney"]').click();
    await page.waitForTimeout(200);
    const sydneyNow = await page.locator('#sky-lab-dialog .sl-now strong').innerText();
    assert.match(sydneyNow, /悉尼/, `expected Sydney readout, got ${sydneyNow}`);
    await page.screenshot({ path: `${out}/desktop-lab-seasons-tools.png`, animations: 'disabled' });
    summary.checks.seasonsLab = { lit: nonBlankStats(esShot).lit, sydneyNow };

    assert.deepEqual(errors, [], `new labs errors: ${errors.join('; ')}`);
    await ctx.close();
  }

  // 3. Orion Nebula M42 Astronomical Distance Ruler (desktop + phone)
  for (const [vpName, width, height] of [['desktop', 1440, 900], ['phone', 390, 844]]) {
    const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', hasTouch: width < 600 });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(`pageerror: ${e.message}`));
    page.on('console', m => { if (m.type() === 'error') errors.push(`console.error: ${m.text()}`); });

    await page.goto(new URL('/orion-nebula/', base).href, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.orionAtlas?.snapshot().ready && document.querySelector('#loading').hidden, null, { timeout: 60000 });
    await page.locator('#landmarks-button').click();
    await page.locator('#measure-button').click();
    await page.waitForSelector('#orion-ruler-hud:not([hidden])');
    await page.waitForTimeout(250);
    const barReadout = await page.locator('#orion-ruler-readout').innerText();
    assert.match(barReadout, /光年/, `${vpName} Orion ruler missing ly readout: ${barReadout}`);
    const hudIssues = await checkBounds(page, ['#orion-ruler-close', '[data-orion-preset="bar"]', '[data-orion-preset="m43"]'], 38);
    assert.deepEqual(hudIssues, [], `${vpName} Orion ruler issues: ${hudIssues}`);
    await page.screenshot({ path: `${out}/${vpName}-orion-ruler.png`, animations: 'disabled' });
    await page.locator('[data-orion-preset="bar"]').click();
    await page.waitForTimeout(150);
    const barPresetReadout = await page.locator('#orion-ruler-readout').innerText();
    assert.notEqual(barPresetReadout, barReadout, 'Orion Bar preset should update span');

    assert.deepEqual(errors, [], `${vpName} Orion ruler errors: ${errors.join('; ')}`);
    summary.checks[`orionRuler_${vpName}`] = { defaultReadout: barReadout, barPresetReadout };
    await ctx.close();
  }

  // 4. Whirlpool Galaxy M51 Astronomical Distance Ruler (desktop + phone + 320px narrow)
  for (const [vpName, width, height] of [['desktop', 1440, 900], ['phone', 390, 844], ['narrow', 320, 568]]) {
    const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', hasTouch: width < 600 });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(`pageerror: ${e.message}`));
    page.on('console', m => { if (m.type() === 'error') errors.push(`console.error: ${m.text()}`); });

    await page.goto(new URL('/whirlpool-galaxy/', base).href, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.whirlpoolAtlas?.snapshot().ready && document.querySelector('#loading').hidden, null, { timeout: 60000 });
    const btnIssues = await checkBounds(page, ['#ruler', '#fly', '#share', '#info'], 43.9);
    assert.deepEqual(btnIssues, [], `${vpName} M51 topbar issues: ${btnIssues}`);
    await page.locator('#ruler').click();
    await page.waitForSelector('#ruler-hud:not([hidden])');
    await page.waitForTimeout(200);
    const coresText = await page.locator('#ruler-readout').innerText();
    assert.match(coresText, /千光年/, `${vpName} M51 ruler missing kly: ${coresText}`);
    if (vpName !== 'narrow') {
      await page.screenshot({ path: `${out}/${vpName}-whirlpool-ruler.png`, animations: 'disabled' });
    }
    await page.locator('[data-ruler-preset="disk"]').click();
    await page.waitForTimeout(150);
    const diskText = await page.locator('#ruler-readout').innerText();
    assert.notEqual(diskText, coresText);

    assert.deepEqual(errors, [], `${vpName} M51 ruler errors: ${errors.join('; ')}`);
    summary.checks[`whirlpoolRuler_${vpName}`] = { coresText, diskText };
    await ctx.close();
  }

  // 5. Black Hole Probe Retarded Light-Time Telemetry (desktop + phone)
  for (const [vpName, width, height] of [['desktop', 1440, 900], ['phone', 390, 844]]) {
    const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', hasTouch: width < 600 });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(`pageerror: ${e.message}`));
    page.on('console', m => { if (m.type() === 'error') errors.push(`console.error: ${m.text()}`); });

    await page.goto(new URL('/black-hole/?v=1&mass=sgr&spin=0.9', base).href, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.observatory?.getState().ready && document.querySelector('#loading').hidden, null, { timeout: 60000 });
    await page.locator('#probe-button').click();
    await page.waitForSelector('#probe-panel:not([hidden])');
    await page.locator('#probe-data').click();
    await page.waitForSelector('#probe-inspector:not([hidden])');
    await page.waitForTimeout(250);
    const retardedText = await page.locator('#probe-retarded').innerText();
    assert.match(retardedText, /分钟|秒|小时/, `${vpName} Sgr A* probe retarded delay missing physical time: ${retardedText}`);
    await page.screenshot({ path: `${out}/${vpName}-bh-probe-retarded.png`, animations: 'disabled' });

    assert.deepEqual(errors, [], `${vpName} BH probe retarded errors: ${errors.join('; ')}`);
    summary.checks[`bhProbeRetarded_${vpName}`] = { retardedText };
    await ctx.close();
  }

  // 6. Surface View Live Elevation Readout + Gravity / Sky State Telemetry (desktop + phone)
  for (const [vpName, width, height] of [['desktop', 1440, 900], ['phone', 390, 844]]) {
    const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', hasTouch: width < 600 });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(`pageerror: ${e.message}`));
    page.on('console', m => { if (m.type() === 'error') errors.push(`console.error: ${m.text()}`); });

    await page.goto(new URL('/solar-system/', base).href, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.solarAtlas?.snapshot().ready && document.querySelector('#loading-screen').hidden, null, { timeout: 60000 });
    await page.locator('#topbar-moments').click();
    await page.waitForSelector('#moments-dialog[open]');
    await page.locator('[data-moment-id="moon-apollo15"]').click();
    await page.waitForFunction(() => document.querySelector('.surface-view')?.dataset.phase === 'landed', null, { timeout: 90000 });
    await page.waitForTimeout(300);
    const bearingText = await page.locator('.surface-bearing strong').innerText();
    assert.match(bearingText, /仰角/, `${vpName} surface bearing missing pitch readout: ${bearingText}`);
    await page.locator('.surface-info-button').click();
    await page.waitForSelector('.surface-details:not([hidden])');
    await page.waitForTimeout(200);
    const gravText = await page.locator('.surface-gravity-data').innerText();
    const skyText = await page.locator('.surface-sky-state').innerText();
    assert.match(gravText, /1\.62 m\/s²/, `${vpName} Moon gravity mismatch: ${gravText}`);
    assert.match(skyText, /日面视径/, `${vpName} Moon sky state missing sun diameter: ${skyText}`);
    await page.screenshot({ path: `${out}/${vpName}-surface-telemetry.png`, animations: 'disabled' });

    assert.deepEqual(errors, [], `${vpName} surface telemetry errors: ${errors.join('; ')}`);
    summary.checks[`surfaceTelemetry_${vpName}`] = { bearingText, gravText, skyText };
    await ctx.close();
  }

  summary.passed = true;
  await writeFile(`${out}/report.json`, JSON.stringify(summary, null, 2));
  console.log('UPGRADE PHASE 2 GPU VERIFICATION PASSED:', JSON.stringify(summary));
} finally {
  await browser.close();
}
