import { verifyInstrumentReturn } from './observation-entry.mjs';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { launchBrowser } from './browser-launch.mjs';
import { momentViews, experiments } from '../solar-system/src/experiment-catalog.js';

const base = process.env.ATLAS_URL || 'http://127.0.0.1:4173';
const output = 'test-results/observation-routes';
await mkdir(output, { recursive: true });
const browser = await launchBrowser();
try {
  for (const [name, width, height] of [
    ['desktop', 1366, 820],
    ['phone', 390, 844],
    ['short', 640, 360],
  ]) {
    const page = await browser.newPage({
      viewport: { width, height },
      hasTouch: name !== 'desktop',
      isMobile: name !== 'desktop',
      reducedMotion: name === 'desktop' ? 'no-preference' : 'reduce',
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error' || m.text().includes('Observation unavailable')) errors.push(m.text().slice(0, 250));
    });
    const hit = (selector) => page.locator(selector).click({ timeout: 12000 });
    const shot = (suffix) =>
      page.screenshot({ path: output + '/' + name + '-' + suffix + '.png', animations: 'disabled' });
    try {
      await page.goto(base + '/solar-system/', { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(
        () => window.solarAtlas?.snapshot().ready && document.querySelector('#loading-screen').hidden,
        null,
        { timeout: 90000 },
      );
      await hit('#topbar-observatory');
      await page.locator('#observatory-dialog[open]').waitFor();
      assert.deepEqual(
        await page.locator('[data-experiment]').evaluateAll((list) => list.map((el) => el.dataset.experiment)),
        experiments.map((e) => e[0]),
      );
      await hit('.observatory-close');
      await hit('#topbar-moments');
      await shot('list');
      const catalog = await page.evaluate(() => window.solarAtlas.snapshot().moments);
      assert.equal(catalog.length, 49);
      for (const [id, [view]] of momentViews) {
        const detail = '[data-moment-shot="' + view + '"]';
        const moment = catalog.find((a) => a.id === id);
        console.log(name, id, view);
        await hit(detail);
        await page
          .locator('#atlas-observation[data-scene="' + view + '"][data-ready="true"]')
          .waitFor({ timeout: 25000 });
        assert.equal(await page.locator('#observatory-dialog[open]').count(), 0);
        if (view === 'mercury-resonance') {
          await shot('mercury-3d');
          await verifyInstrumentReturn(page, view);
        }
        await hit('.ob-exit');
        await page.locator('#moments-dialog[open]').waitFor();
        assert.equal(await page.evaluate(() => document.activeElement.dataset.momentShot), view);
        await hit('[data-moment-id="' + id + '"]');
        await page.waitForFunction(
          (m) => {
            const a = window.solarAtlas.snapshot();
            if (m.siteId)
              return (
                a.surface?.siteId === m.siteId && document.querySelector('.surface-view')?.dataset.ready === 'true'
              );
            return (
              a.selected === m.bodyId &&
              !a.flight &&
              !a.ephemeris.blocked &&
              (m.bodyId === 'enceladus'
                ? a.playing && Math.abs(a.date - Date.parse(m.date)) < 86400000
                : a.date === Date.parse(m.date))
            );
          },
          moment,
          { timeout: 45000 },
        );
        if (name === 'short' && !moment.siteId) {
          assert.equal(await page.locator('#toast').isVisible(), false, 'toast obscures ' + id);
        }
        await page.waitForTimeout(500);
        await shot(view);
        if (moment.siteId) {
          await hit('.surface-exit');
          await page.locator('.surface-view').waitFor({ state: 'detached' });
        }
        await hit('#topbar-moments');
      }
      await page.goto(base + '/solar-system/?v=1&lab=venus&pos=870&ch=1', { waitUntil: 'domcontentloaded' });
      await page
        .locator('#atlas-observation[data-scene="venus"][data-position="870"][data-choice="1"]')
        .waitFor({ timeout: 45000 });
      await hit('.ob-exit');
      await page.locator('#moments-dialog[open]').waitFor();
      assert.deepEqual(errors, []);
    } catch (e) {
      console.log(errors);
      await shot('error');
      throw e;
    } finally {
      await page.close();
    }
  }
} finally {
  await browser.close();
}
