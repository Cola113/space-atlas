import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { launchBrowser } from './browser-launch.mjs';

// Use the production picker by default. The explicit isolated mode is for
// developing one lazy module in a checkout without the common launcher.
export async function verifyLab(id, entry, run) {
  const base = process.env.ATLAS_URL || 'http://127.0.0.1:5191';
  const out = resolve(process.env.ATLAS_OUTPUT || 'test-results/' + id + '-lab');
  await mkdir(out, { recursive: true });
  const browser = await launchBrowser();
  const isolated = process.argv.includes('--isolated');
  try {
    for (const [name, width, height, dpr] of [['desktop', 1366, 820, 1], ['phone', 390, 844, 2], ['short', 640, 360, 2]]) {
      const touch = name !== 'desktop';
      const context = await browser.newContext({
        viewport: { width, height }, deviceScaleFactor: dpr, hasTouch: touch, isMobile: touch,
        reducedMotion: touch ? 'reduce' : 'no-preference',
      });
      const page = await context.newPage();
      const failures = [];
      page.on('pageerror', error => failures.push(error.message));
      page.on('console', message => {
        if (message.type() === 'error' && /shader|gl_invalid|program|webgl/i.test(message.text()))
          failures.push(message.text());
      });
      page.on('response', response => {
        if (response.url().startsWith(base) && response.status() >= 400) failures.push(response.status() + ' ' + response.url());
      });
      await page.goto(base + '/solar-system/', { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => window.solarAtlas?.snapshot().ready && document.querySelector('#loading-screen')?.hidden, null, { timeout: 90000 });
      const press = selector => touch ? page.locator(selector).tap() : page.locator(selector).click();
      if (isolated) {
        await page.evaluate(async ({ id, entry }) => {
          const module = await import('/solar-system/src/experiences/' + id + '.js');
          const controller = new AbortController();
          const view = await module[entry]({ signal: controller.signal, onClose: () => controller.abort() });
          controller.signal.addEventListener('abort', () => view.dispose(), { once: true });
        }, { id, entry });
      } else {
        await press('#topbar-observatory');
        await press('[data-experiment="' + id + '"]');
        await press('.ob-tools');
      }
      const shot = suffix => page.screenshot({ path: resolve(out, name + '-' + suffix + '.png'), scale: 'css', animations: 'disabled' });
      const checkControls = async selector => {
        const controls = await page.locator(selector).evaluateAll(list =>
          list.filter(el => el.checkVisibility({ visibilityProperty: true })).map(el => {
            const { x, y, width, height } = el.getBoundingClientRect();
            return { name: el.textContent.trim(), x, y, width, height };
          }));
        assert.ok(controls.length > 4);
        for (const r of controls) {
          assert.ok(r.width >= 43.9 && r.height >= 43.9, 'small: ' + JSON.stringify(r));
          assert.ok(r.x >= -.5 && r.y >= -.5 && r.x + r.width <= width + .5 && r.y + r.height <= height + .5,
            'clipped: ' + JSON.stringify(r));
        }
      };
      const dragZoom = async () => {
        const x = width * .5, y = height * .44;
        if (touch) {
          const client = await context.newCDPSession(page);
          const dispatch = (type, coords) => client.send('Input.dispatchTouchEvent', {
            type, touchPoints: coords.map((px, id) => ({ x: px, y, id })),
          });
          await dispatch('touchStart', [x]);
          await dispatch('touchMove', [x + 40]);
          await dispatch('touchEnd', []);
          await dispatch('touchStart', [x - 40, x + 40]);
          await dispatch('touchMove', [x - 60, x + 60]);
          await dispatch('touchEnd', []);
          await client.detach();
        } else {
          await page.mouse.move(x, y);
          await page.mouse.down();
          await page.mouse.move(x + 40, y, { steps: 5 });
          await page.mouse.up();
          await page.mouse.wheel(0, -140);
        }
      };
      try {
        await run({ page, press, shot, checkControls, dragZoom, name, width, height });
        if (!isolated) {
          await press('.ob-exit');
          await page.waitForSelector('#observatory-dialog[open]');
          await page.keyboard.press('Escape');
          await page.waitForSelector('#observatory-dialog[open]', { state: 'detached' });
        }
        assert.deepEqual(failures, []);
      } catch (error) {
        await shot('failure');
        console.error(name, failures);
        throw error;
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }
}
