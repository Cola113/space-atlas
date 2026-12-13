// Exercise the sky and telescope experiments from the real observatory,
// on the same paused, selected scene. No injected UI state or lab handles.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { launchBrowser } from './browser-launch.mjs';

const base = process.env.ATLAS_URL || 'http://127.0.0.1:52968';
const out = process.env.ATLAS_OUTPUT || 'test-results/paired-views';
const labs = (process.env.ATLAS_SIGHTS || 'jupiter,venus,analemma').split(',');
const sizes = process.argv.includes('--compact')
  ? [['small', 320, 568, true], ['shortest', 568, 320, true]]
  : [['desktop', 1366, 820, false], ['phone', 390, 844, true], ['short', 640, 360, true]];
const browser = await launchBrowser();
try {
  await mkdir(out, { recursive: true });
  for (const [id, width, height, touch] of sizes) {
    const context = await browser.newContext({ viewport: { width, height }, isMobile: touch, hasTouch: touch, locale: 'zh-CN' });
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(new URL('/solar-system/', base).href, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.solarAtlas?.snapshot().ready && document.getElementById('loading-screen').hidden, null, { timeout: 90000 });
    const snapshot = () => page.evaluate(() => {
      const { date, selected, playing } = window.solarAtlas.snapshot();
      return { date, selected, playing };
    });
    const tap = async selector => {
      const el = page.locator(selector);
      await el.waitFor();
      const box = await el.boundingBox();
      assert.ok(box.width >= 39 && box.height >= 39 && box.y >= -1 && box.x >= -1 &&
        box.x + box.width <= width + 1 && box.y + box.height <= height + 1, selector + ' ' + JSON.stringify(box));
      if (touch) await el.tap(); else await el.click();
    };
    if ((await snapshot()).playing) await page.locator('#play-toggle').click();
    const before = await snapshot();
    await page.locator('#topbar-observatory').click();
    const gallery = page.locator('#observatory-dialog');
    await gallery.waitFor();
    const shot = async name => {
      await page.waitForTimeout(180);
      await page.screenshot({ path: join(out, id + '-' + name + '.jpg'), type: 'jpeg', quality: 91 });
    };
    // Dispatch pointer motion while the finger is down. A jump-on-click
    // cannot satisfy the mid-gesture assertions below.
    const cdp = touch && await context.newCDPSession(page);
    async function swipe(selector, left, right, check, yFraction = .5) {
      const b = await page.locator(selector).boundingBox();
      for (let step = 0; step <= 9; step++) {
        const x = b.x + (left + (right - left) * step / 9) * b.width, y = b.y + b.height * yFraction;
        if (touch) await cdp.send('Input.dispatchTouchEvent', { type: step ? 'touchMove' : 'touchStart', touchPoints: [{ x, y }] });
        else { await page.mouse.move(x, y); if (!step) await page.mouse.down(); }
      }
      await page.waitForTimeout(115);
      await check();
      if (touch) await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      else await page.mouse.up();
    }
    const state = page.locator('[data-lab-play-state]:visible');
    for (const lab of labs) {
      await gallery.locator('[data-experiment="' + lab + '"]').click();
      await gallery.waitFor({ state: 'hidden' });
      await tap('.ob-tools');
      await state.waitFor();
      if (lab === 'jupiter') {
        const jl = '[data-ready="true"].jupiter-lab';
        await page.locator(jl).waitFor({ timeout: 30000 });
        await shot('jupiter');
        // The apparently closest shadow to Io belongs to Callisto.
        const nearIo = await page.locator('[data-jl-spot="callisto-shadow"]').boundingBox();
        if (touch) await page.touchscreen.tap(nearIo.x, nearIo.y); else await page.mouse.click(nearIo.x, nearIo.y);
        await page.locator(jl + '[data-tracking="pair"][data-selected="callisto"]').waitFor();
        assert.equal(await page.locator('.jl-spot.jl-match:not([hidden])').count(), 2);
        await shot('callisto');
        await tap('[data-jl="sun"]');
        await page.locator(jl + '[data-view="sun"]').waitFor();
        assert.equal(await page.locator('.jl-spot[data-kind="shadow"]:not([hidden])').count(), 0);
        await shot('sun');
        await tap('[data-jl="sun"]');
        await page.locator(jl + '[data-view="earth"]').waitFor();
        await tap('[data-jl-moon="io"]');
        await shot('io');
        await tap('[data-jl-moon="europa"]');
        await shot('europa');
        await tap('[data-jl="end"]');
        await shot('europa-late');
      }
      if (lab === 'venus') {
        const live = '[data-disc="B"] canvas';
        const sky = '[data-disc="A"] canvas';
        await page.locator('[data-disc="A"][data-maps="ready"]').waitFor();
        await shot('venus');
        const day = () => page.locator('.sl-track input').evaluate(el => el.valueAsNumber);
        // At 20 February, Venus is left of Earth. Drag the globe onto the
        // Sun-Earth axis. A linear swipe alone would overshoot conjunction.
        await swipe(sky, .38, .5, async () => assert.ok(Math.abs(await day() - 185) <= 1), .7);
        await shot('venus-thin');
        const first = await day();
        await swipe(live, .36, .56, async () => assert.ok(await day() > first + 44));
        await page.waitForTimeout(140);
        await shot('venus-flip');
        await swipe(sky, .88, .16, async () => assert.ok(await day() < 15));
        await shot('venus-far');
        const saved = await day();
        await tap('.sl-v-save');
        await page.locator('[data-compare="true"]').waitFor();
        await shot('venus-pair');
        const date = page.locator('[data-disc="A"] time');
        const pinned = await date.innerText();
        assert.match(await page.locator('[data-disc="B"] .sl-v-distance').textContent(), /视直径.*倍/);
        await swipe(live, .4, .2, async () => assert.ok(await day() > saved));
        assert.equal(await date.innerText(), pinned);
        await tap('[data-disc="A"]');
        await page.waitForTimeout(120);
        assert.equal(await day(), saved);
        await tap('.sl-v-save');
        await page.locator('[data-compare="false"]').waitFor();
      }
      if (lab === 'analemma') {
        await page.locator('[data-sky="earth"][data-landscape="ready"]').waitFor();
        await page.locator('[data-sky="mars"][data-landscape="ready"]').waitFor();
        await shot('analemma');
        const day = () => page.locator('.sl-track input').evaluate(el => el.valueAsNumber);
        const a = await day();
        await tap('.sl-shoot');
        await page.waitForTimeout(150);
        assert.ok(a < 668);
        assert.equal(await day(), 668);
        assert.deepEqual(await page.locator('.sl-s-day').allTextContents(), ['正午 · 8 字形', '正午 · 水滴形']);
        await tap('.sl-shoot');
        assert.equal(await day(), 0);
        await tap('[data-sky="earth"] canvas');
        assert.equal(await day(), 167);
        await swipe('[data-sky="earth"] canvas', .12, .91, async () => assert.equal(await day(), 668));
        await shot('stack');
        await tap('[data-time="360"]');
        await shot('morning');
        await tap('[data-time="1080"]');
        await shot('evening');
        await swipe('[data-sky="mars"] canvas', .88, .47, async () => assert.ok(await day() < 380));
        await tap('[data-time="720"]');
        await page.locator('[data-lab-play-state^="720:"]').waitFor();
      }
      const prior = await state.getAttribute('data-lab-play-state');
      await tap('.lab-more-toggle:visible');
      await page.waitForTimeout(200);
      await tap('.lab-more-toggle:visible');
      await page.waitForTimeout(200);
      assert.equal(await state.getAttribute('data-lab-play-state'), prior, lab + ': lost view state');
      await page.keyboard.press('Escape');
      await tap('.ob-exit');
      await gallery.waitFor();
      assert.deepEqual(await snapshot(), before, 'Changed solar view on closing ' + lab);
      assert.deepEqual(errors, []);
      console.log(id, lab, 'interactions, controls and return OK');
    }
    await page.keyboard.press('Escape');
    await gallery.waitFor({ state: 'hidden' });
    assert.deepEqual(await snapshot(), before);
    await context.close();
  }
} finally { await browser.close(); }
