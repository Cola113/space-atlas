// Without an endpoint: exercise the three lazy exports against the real
// scene, using the existing moments dialog as the pause owner. ATLAS_URL
// exercises the integrated observatory on a local preview instead.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { createServer } from 'vite';
import sharp from 'sharp';
import { launchBrowser } from './browser-launch.mjs';

const compact = process.argv.includes('--compact');
const output = 'test-results/sky-lab/' + (compact ? 'compact-' : '') + (process.env.ATLAS_URL ? 'integration' : 'isolated');
await mkdir(output, { recursive: true });
const labs = [
  ['mars-loop', 'openMarsLoop', 'mars-loop'],
  ['venus-phases', 'openVenusPhases', 'venus'],
  ['analemma', 'openAnalemma', 'analemma'],
];
const report = [], errors = [];
const server = process.env.ATLAS_URL ? null : await createServer({
  configFile: false, server: { host: '127.0.0.1', port: 5347, watch: null, open: false },
});
if (server) await server.listen();
const base = process.env.ATLAS_URL || server.resolvedUrls.local[0];
const browser = await launchBrowser();
const settle = page => page.evaluate(() =>
  new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
const scene = page => page.evaluate(() => {
  const { selected, date, playing, speed, distance, target } = window.solarAtlas.snapshot();
  return { selected, date, playing, speed, distance, target };
});
const pixels = locator => locator.evaluate(canvas => {
  const { width, height } = canvas;
  const data = canvas.getContext('2d').getImageData(0, 0, width, height).data;
  const center = getComputedStyle(canvas).getPropertyValue('--v-side') ? .72 : .5;
  let bright = 0, lit = 0, xsum = 0, hash = 0;
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i], g = data[i + 1], b = data[i + 2];
    if (Math.max(r, g, b) > 120) bright++;
    if (r > 140 && g > 95 && r > b + 15) {
      lit++;
      xsum += (i / 4 % width) / width - center;
    }
    hash = Math.imul(hash ^ (r + 2 * g + 3 * b), 16777619);
  }
  return { bright, lit, shift: xsum / Math.max(1, lit), hash };
});

async function exercise(view, width, height, touch) {
  const context = await browser.newContext({
    viewport: { width, height }, deviceScaleFactor: touch ? 2 : 1,
    isMobile: touch, hasTouch: touch, reducedMotion: touch ? 'reduce' : 'no-preference',
  });
  const page = await context.newPage();
  const root = page.locator('#sky-lab-dialog');
  const pointer = touch && await context.newCDPSession(page);
  const click = selector => touch ? page.locator(selector).tap() : page.locator(selector).click();
  const range = root.locator('.sl-track input');
  const wait = async () => { await settle(page); await settle(page); };
  async function drag(selector, from, to) {
    const bounds = await page.locator(selector).boundingBox();
    for (let i = 0; i <= 8; i++) {
      const x = bounds.x + bounds.width * (from[0] + (to[0] - from[0]) * i / 8);
      const y = bounds.y + bounds.height * (from[1] + (to[1] - from[1]) * i / 8);
      if (touch) {
        await pointer.send('Input.dispatchTouchEvent', { type: i ? 'touchMove' : 'touchStart', touchPoints: [{ x, y }] });
      } else {
        await page.mouse.move(x, y);
        if (!i) await page.mouse.down();
      }
    }
    if (touch) await pointer.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    else await page.mouse.up();
    await wait();
  }
  page.on('pageerror', err => errors.push(err.message));
  await page.goto(new URL('/solar-system/', base).href, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.solarAtlas?.snapshot().ready && document.querySelector('#loading-screen').hidden,
    null, { timeout: 90000 });
  const before = await page.evaluate(() => performance.getEntriesByType('resource').map(item => item.name));
  assert.deepEqual(before.filter(path => /\/sky-lab\/|\/(mars-loop|venus-phases|analemma)-[^/]+\.(js|css)/.test(path)), []);
  if (server) await click('#topbar-moments');
  await wait();
  for (const [lab, method, key] of labs) {
    console.log(view, lab);
    const open = async () => {
      if (server) {
        await page.evaluate(async ([id, method]) => {
          const module = await import('/solar-system/src/sky-lab/' + id + '.js');
          const controller = new AbortController();
          const trial = { controller, closed: 0 };
          trial.lab = module[method]({ signal: controller.signal, onClose() { trial.closed++; }, solar: window.solarAtlas });
          window.trial = trial;
        }, [lab, method]);
      } else {
        if (!await page.locator('#observatory-dialog[open]').isVisible()) await click('#topbar-observatory');
        await click(`#observatory-dialog [data-experiment="${key}"]`);
        await click('.ob-tools');
      }
      await root.waitFor({ state: 'visible' });
      await wait();
      assert.equal(await root.getAttribute('data-lab'), lab);
    };
    async function capture(suffix = '') {
      await wait();
      const name = lab + '-' + view + suffix, path = output + '/' + name;
      const problems = await root.evaluate(dialog => {
        const failures = [];
        for (const el of dialog.querySelectorAll('button, input, canvas, .sl-sun > div, .sl-v-data, .sl-vector, .sl-now, .sl-hint')) {
          const r = el.getBoundingClientRect();
          if (r.width < 1 && r.height < 1) continue;
          const clipped = r.top < -1 || r.left < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1;
          const tiny = el.matches('button, input') && (r.width < 43.9 || r.height < 43.9);
          if (tiny || clipped) failures.push([el.className, r.toJSON()]);
        }
        return failures;
      });
      assert.deepEqual(problems, [], name + ': clipped or tiny control ' + JSON.stringify(problems));
      const png = await page.screenshot({ path: path + '.png' });
      await sharp(png).resize(width).png().toFile(path + '-css.png');
      const stats = [];
      for (const canvas of await root.locator('canvas').all()) {
        const p = await pixels(canvas);
        if (suffix !== '-night') assert.ok(p.bright > 30, name + ': blank canvas');
        stats.push(p);
      }
      report.push({ name, stats, value: await range.getAttribute('aria-valuetext') });
      return stats;
    }
    await open();
    const frozen = await scene(page);
    // The default view keeps model controls out of the way. Open the real
    // advanced panel before checking the detailed measurements and gestures.
    await click('#sky-lab-dialog .lab-more-toggle[aria-expanded="false"]');
    await wait();
    if (server && lab === 'mars-loop') await page.waitForFunction(() => window.trial.lab.snapshot().stars > 1000);
    if (server && lab === 'venus-phases') await page.waitForFunction(() => window.trial.lab.snapshot().clouds);
    const initial = await capture();
    if (lab === 'mars-loop') {
      await click('.sl-magnify');
      await click('.sl-options button:first-child');
      const first = await capture('-first');
      assert.notEqual(initial[0].hash, first[0].hash);
      assert.notEqual(initial[1].hash, first[1].hash);
      assert.equal(await range.inputValue(), '79');
      await drag('.sl-orbit canvas', [.60, .36], [.13, .46]);
      assert.ok(Number(await range.inputValue()) > 145, 'Earth did not advance on drag');
      await click('.sl-magnify');
      await drag('.sl-map canvas', [.8, .56], [.11, .60]);
      assert.ok(Number(await range.inputValue()) > 212, 'Mars did not move along its track');
      await range.press('End');
      await capture('-end');
    } else if (lab === 'venus-phases') {
      if (server) {
        const { layout, diameters } = await page.evaluate(() => window.trial.lab.snapshot());
        assert.equal(layout[0].scale, layout[1].scale);
        assert.ok(Math.abs(layout[0].radius / layout[1].radius - diameters[0] / diameters[1]) < 1e-9);
      }
      await click('[data-pair="2"]');
      const swapped = await capture('-swap');
      assert.ok(swapped[0].shift > .015 && swapped[1].shift < -.015, 'Bright limbs must face opposite ways');
      await click('[data-pair="1"]');
      await capture('-thin');
      await click('[data-disc="A"]');
      const fixed = await root.locator('[data-disc="B"] time').innerText();
      await drag('.sl-graph canvas', [.7, .55], [.25, .5]);
      assert.ok(Number(await range.inputValue()) < 90);
      assert.equal(await root.locator('[data-disc="B"] time').innerText(), fixed);
      assert.equal(await root.locator('[data-disc="A"]').getAttribute('aria-pressed'), 'true');
    } else {
      const initialDay = await range.inputValue();
      await drag('[data-sky="mars"] canvas', [.4, .4], [.3, .14]);
      assert.notEqual(await range.inputValue(), initialDay);
      await drag('#sl-clock', [.5, .5], [.16, .5]);
      assert.ok(Number(await root.locator('#sl-clock').inputValue()) < 430);
      await root.locator('#sl-clock').press('Home');
      await root.locator('#sl-clock').press('PageUp');
      await root.locator('#sl-clock').press('ArrowRight');
      const dawn = await capture('-dawn');
      assert.notEqual(initial[0].hash, dawn[0].hash);
      assert.notEqual(initial[1].hash, dawn[1].hash);
      await root.locator('#sl-clock').press('End');
      const night = await capture('-night');
      assert.equal(await root.locator('.sl-s-alt').allInnerTexts().then(t => t.join('')), '地平线下地平线下');
      assert.ok(night.every(p => p.lit === 0), 'Do not paint a Sun below the horizon');
      await click('[data-time="720"]');
      await wait();
      assert.equal(await root.locator('#sl-clock').inputValue(), '720');
    }
    await drag('.sl-track input', [.8, .5], [.34, .5]);
    const selected = Number(await range.inputValue());
    assert.ok(Math.abs(selected / Number(await range.getAttribute('max')) - .34) < .05);
    await click('.sl-play');
    await page.waitForFunction(last => Number(document.querySelector('.sl-track input').value) > last + 1, selected);
    await click('.sl-play');
    await wait();
    const paused = await range.inputValue();
    await page.waitForTimeout(220);
    assert.equal(await range.inputValue(), paused);
    await click('.sl-info');
    assert.ok(await root.locator('#sl-notes').isVisible());
    await page.keyboard.press('Escape');
    await wait();
    assert.ok(await range.isVisible());
    assert.deepEqual(await scene(page), frozen, lab + ': mutated orbit scene');
    if (touch) await click('.sl-close'); else await page.keyboard.press('Escape');
    await root.waitFor({ state: 'detached' });
    if (!server) await click('.ob-exit');
    if (!server) await page.locator('#observatory-dialog[open]').waitFor({ state: 'visible' });
    if (server) {
      assert.equal(await page.evaluate(() => { window.trial.lab.dispose(); return window.trial.closed; }), 1);
      await open();
      await page.evaluate(() => { window.trial.controller.abort(); window.trial.lab.dispose(); });
      assert.equal(await root.count(), 0);
      assert.equal(await page.evaluate(() => window.trial.closed), 0);
    }
  }
  await context.close();
}
try {
  const screens = compact
    ? [['narrow', 320, 480, true], ['mini', 480, 320, true], ['tablet', 820, 1180, true]]
    : [['desktop', 1440, 900, false], ['mobile', 390, 844, true], ['landscape', 640, 360, true]];
  for (const view of screens) await exercise(...view);
  assert.deepEqual(errors, []);
  console.log('Sky lab: verified', report.length, 'captures', output);
} finally {
  await browser.close();
  await server?.close();
  await writeFile(output + '/report.json', JSON.stringify({ report, errors }, null, 2));
}
