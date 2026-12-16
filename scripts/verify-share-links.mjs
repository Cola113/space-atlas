import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { Vector3 } from 'three';
import { launchBrowser } from './browser-launch.mjs';

const base = process.env.ATLAS_URL || 'http://127.0.0.1:3000';
const solar = new URL('/solar-system/', base);
const black = new URL('/black-hole/', base);
const orion = new URL('/orion-nebula/', base);
const out = 'test-results/share-links';
const date = Date.UTC(2029, 9, 14, 18, 7, 2, 345);
const landDate = Date.UTC(2008, 4, 25, 23, 53, 17, 678);
const screens = [
  ['desktop', 1440, 900], ['phone', 390, 844], ['short', 800, 450], ['compact', 640, 360],
];
const browser = await launchBrowser();
const reports = [];
await mkdir(out, { recursive: true });

const solarState = page => page.evaluate(() => window.solarAtlas.snapshot());
const blackState = page => page.evaluate(() => window.observatory.getState());
const settled = page => page.waitForFunction(() => {
  const s = window.solarAtlas?.snapshot();
  return s?.loading.renderedFrames >= 2 && !s.flight && !s.ephemeris.blocked && document.querySelector('#loading-screen').hidden;
});
const landed = page => page.waitForFunction(() => document.querySelector('.surface-view')?.dataset.phase === 'landed');
const observed = page => page.waitForFunction(() => window.observatory?.getState().frames >= 2 && document.querySelector('#loading').hidden);
const capture = (page, name, scene) => page.screenshot({ path: `${out}/${name}-${scene}.png` });
const delta = (a, b) => new Vector3().fromArray(a).distanceTo(new Vector3().fromArray(b));
const bearing = a => new Vector3().fromArray(a.camera).sub(new Vector3().fromArray(a.target)).normalize();

async function newPage(width, height, { seed, fallback = false } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', hasTouch: width < height });
  await context.addInitScript(({ seed, fallback }) => {
    if (seed) sessionStorage.setItem(`space-atlas:scene:${seed.scene}`, JSON.stringify({ version: 1, value: seed.value }));
    if (fallback) {
      Object.defineProperty(navigator, 'clipboard', { value: undefined });
      const copy = document.execCommand.bind(document);
      document.execCommand = (command, ...args) => {
        if (command === 'copy') {
          const field = document.activeElement;
          if (field?.tagName === 'TEXTAREA' && field.selectionStart === 0 && field.selectionEnd === field.value.length) {
            window.copiedObservation = field.value;
            window.copyMethod = 'legacy';
          }
        }
        return copy(command, ...args);
      };
    } else {
      Object.defineProperty(navigator, 'clipboard', { value: {
        writeText: async link => { window.copiedObservation = link; window.copyMethod = 'clipboard'; },
      } });
    }
  }, { seed, fallback });
  const page = await context.newPage();
  page.setDefaultTimeout(90_000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('dialog', dialog => void dialog.dismiss());
  return { context, page, errors };
}

async function checkControl(button) {
  await button.scrollIntoViewIfNeeded();
  await button.press('Tab');
  await button.focus();
  const bounds = await button.evaluate(element => {
    const r = element.getBoundingClientRect();
    const peers = [...element.parentElement.children].filter(node =>
      node !== element && node.matches('button,summary') && node.getClientRects().length);
    const gap = Math.min(Infinity, ...peers.map(node => {
      const b = node.getBoundingClientRect();
      return Math.hypot(Math.max(0, r.left - b.right, b.left - r.right), Math.max(0, r.top - b.bottom, b.top - r.bottom));
    }));
    const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return { visible: element.contains(hit), width: r.width, height: r.height,
      inside: r.x >= 0 && r.y >= 0 && r.right <= innerWidth + .1 && r.bottom <= innerHeight + .1,
      gap,
      focus: element.matches(':focus-visible') ? parseFloat(getComputedStyle(element).outlineWidth) : 0,
      overflow: document.documentElement.scrollWidth - innerWidth };
  });
  assert.ok(bounds.visible && bounds.width >= 44 && bounds.height >= 44 && bounds.inside && bounds.gap >= 7.95 && bounds.focus >= 2 && bounds.overflow === 0,
    JSON.stringify(bounds));
  return bounds;
}

async function copied(page, button, toast) {
  await button.click();
  await page.waitForFunction(selector => {
    const notice = document.querySelector(selector);
    return window.copiedObservation && !notice.hidden && notice.textContent.includes('已复制观测链接');
  }, toast);
  return page.evaluate(() => ({ url: window.copiedObservation, method: window.copyMethod, history: history.length }));
}

const seededSolar = value => ({ scene: 'solar-system', value: { playing: false, speed: 5000, speedUnit: 'realtime', ...value } });
const otherSolar = seededSolar({ selected: 'jupiter', date: Date.UTC(2016, 0, 1), direction: 1 });

try {
  for (const [name, width, height] of screens.filter(([name]) => !process.env.ATLAS_VIEWPORT || name === process.env.ATLAS_VIEWPORT)) {
    const contexts = [];
    let lastPage;
    const open = async options => {
      const handle = await newPage(width, height, options);
      contexts.push(handle);
      lastPage = handle.page;
      return lastPage;
    };
    try {
      const orbit = await open({ seed: seededSolar({ selected: 'mars', date, direction: -1, followRotation: true }) });
      await orbit.goto(solar.href);
      await settled(orbit);
      await orbit.locator('#observation-settings summary').click();
      await orbit.locator('#landmark-select').selectOption('olympus');
      await orbit.locator('#observation-settings[open]').waitFor({ state: 'hidden' });
      await settled(orbit);
      assert.equal((await solarState(orbit)).landmarks.active, 'olympus');
      await orbit.locator('#zoom-out').click();
      await settled(orbit);
      const a = await solarState(orbit);
      await orbit.locator('#display-settings summary').click();
      const orbitButton = orbit.locator('#share-orbit');
      const orbitBounds = await checkControl(orbitButton);
      await capture(orbit, name, 'orbit-share');
      const aLink = await copied(orbit, orbitButton, '#toast');
      assert.equal(aLink.method, 'clipboard');
      assert.equal(new URL(aLink.url).searchParams.get('landmark'), 'olympus');
      assert.equal(orbit.url(), solar.href);
      await orbit.close();

      const orbitReplay = await open({ seed: otherSolar });
      await orbitReplay.goto(aLink.url);
      await settled(orbitReplay);
      const aReplay = await solarState(orbitReplay);
      assert.equal(aReplay.selected, 'mars');
      assert.equal(aReplay.landmarks.active, 'olympus');
      assert.equal(aReplay.date, date);
      assert.equal(aReplay.speed, a.speed);
      assert.equal(aReplay.followRotation, a.followRotation);
      assert.equal(aReplay.direction, -1);
      assert.equal(aReplay.playing, false);
      const positionError = delta(a.camera, aReplay.camera);
      assert.ok(positionError < .002 && delta(a.target, aReplay.target) < .002, `${name} orbital position error: ${positionError}`);
      await capture(orbitReplay, name, 'orbit-restored');
      const length = await orbitReplay.evaluate(() => history.length);
      await orbitReplay.locator('#zoom-out').click();
      assert.equal(await orbitReplay.evaluate(() => history.length), length);
      assert.equal(orbitReplay.url(), aLink.url);
      await orbitReplay.close();

      if (name === 'desktop') {
        const cross = await newPage(390, 844, { seed: otherSolar });
        contexts.push(cross);
        await cross.page.goto(aLink.url);
        await settled(cross.page);
        const s = await solarState(cross.page);
        assert.equal(s.landmarks.active, 'olympus');
        assert.ok(bearing(a).distanceTo(bearing(s)) < 1e-5);
        assert.ok(s.bodies.find(body => body.id === 'mars').inView);
        await capture(cross.page, name, 'orbit-to-phone');
        await cross.page.close();
      }

      const surface = await open({ seed: otherSolar, fallback: name === 'phone' });
      const seedLanding = new URL(`?v=1&t=${landDate}&site=mars-phoenix&p=0&s=20000&d=-1&h=180&u=-7`, solar);
      await surface.goto(seedLanding.href);
      await landed(surface);
      const canvas = surface.locator('.surface-canvas canvas');
      await canvas.focus();
      await canvas.press('ArrowLeft');
      await canvas.press('ArrowDown');
      await canvas.press('+');
      await canvas.press('+');
      await surface.waitForFunction(() => window.solarAtlas.snapshot().surface?.heading === 177);
      const b = (await solarState(surface)).surface;
      const surfaceButton = surface.locator('.surface-share');
      const surfaceBounds = await checkControl(surfaceButton);
      const bLink = await copied(surface, surfaceButton, '.surface-message');
      assert.equal(bLink.method, name === 'phone' ? 'legacy' : 'clipboard');
      assert.equal(new URL(bLink.url).searchParams.get('site'), 'mars-phoenix');
      await capture(surface, name, 'surface-share');
      await surface.close();

      const surfaceReplay = await open({ seed: otherSolar });
      await surfaceReplay.goto(bLink.url);
      await landed(surfaceReplay);
      const bReplay = (await solarState(surfaceReplay)).surface;
      assert.equal(bReplay.siteId, 'mars-phoenix');
      assert.equal(bReplay.date, landDate);
      for (const key of ['playing', 'rate', 'direction']) assert.equal(bReplay[key], b[key]);
      for (const key of ['heading', 'pitch', 'magnification']) assert.ok(Math.abs(bReplay[key] - b[key]) < 1e-6, `${name} surface ${key}`);
      await capture(surfaceReplay, name, 'surface-restored');
      await surfaceReplay.close();

      const invalid = await open({ seed: otherSolar });
      await invalid.goto(new URL('?v=1&t=%E0%A4%A&body=constructor&site=nonexistent&cam=Infinity', solar).href);
      await settled(invalid);
      assert.equal((await solarState(invalid)).selected, null);
      assert.equal((await solarState(invalid)).surface, null);
      assert.match(await invalid.locator('#toast').innerText(), /日期无效.*默认观测/);
      await capture(invalid, name, 'invalid');
      await invalid.close();

      const hole = await open();
      await hole.goto(black.href);
      await observed(hole);
      await hole.evaluate(() => {
        window.observatory.setPaused(true);
        window.observatory.setTime(12.345678);
        window.observatory.setView('disk', true);
      });
      await hole.locator('#probe-button').click();
      await hole.locator('#probe-data').click();
      await hole.locator('#probe-preset').selectOption('spiral');
      await hole.locator('#settings-button').click();
      await hole.locator('#spin-preset').selectOption('0.94');
      await hole.locator('#mass-scale').selectOption('sgr');
      const blackButton = hole.locator('#share-button');
      const blackBounds = await checkControl(blackButton);
      const c = await blackState(hole);
      const cLink = await copied(hole, blackButton, '#notice');
      assert.equal(new URL(cLink.url).searchParams.get('on'), '1');
      assert.equal(new URL(cLink.url).searchParams.get('spin'), '0.94');
      assert.equal(new URL(cLink.url).searchParams.get('mass'), 'sgr');
      await capture(hole, name, 'black-share');
      await hole.close();

      const holeReplay = await open({ seed: { scene: 'black-hole', value: { time: 99, paused: false, speed: 4 } } });
      await holeReplay.goto(cLink.url);
      await observed(holeReplay);
      const cReplay = await blackState(holeReplay);
      assert.equal(cReplay.time, c.time);
      assert.equal(cReplay.paused, true);
      assert.equal(cReplay.probe.preset, 'spiral');
      assert.equal(cReplay.probe.enabled, true);
      assert.equal(cReplay.appearance.spin,.94);
      assert.equal(cReplay.mass,'sgr');
      assert.ok(delta(c.position, cReplay.position) < .001 && delta(c.target, cReplay.target) < .001);
      await capture(holeReplay, name, 'black-restored');
      await holeReplay.close();
      const nebula=await open();
      await nebula.goto(new URL('?v=1&p=0&ir=.64&exp=1.4&sky=.8&landmark=dark-bay&cam=.12~-.05~2.7~.333~.625',orion).href);
      await nebula.waitForFunction(()=>window.orionAtlas?.snapshot().ready);
      await nebula.locator('#settings-button').click();
      const orionButton=nebula.locator('#share-button');
      const orionBounds=await checkControl(orionButton);
      const oLink=await copied(nebula,orionButton,'#notice');
      assert.equal(new URL(oLink.url).searchParams.get('ir'),'0.64');
      assert.equal(new URL(oLink.url).searchParams.get('landmark'),'dark-bay');
      await capture(nebula,name,'orion-share');
      await nebula.close();
      const replay=await open();
      await replay.goto(oLink.url);
      await replay.waitForFunction(()=>window.orionAtlas?.snapshot().ready);
      const state=await replay.evaluate(()=>window.orionAtlas.snapshot());
      assert.equal(state.infrared,.64);assert.equal(state.landmark,'dark-bay');
      assert.equal(state.view.zoom,2.7);assert.equal(state.cruise,false);
      if(name==='desktop'){
        const phone=await newPage(390,844);
        contexts.push(phone);
        await phone.page.goto(oLink.url);
        await phone.page.waitForFunction(()=>window.orionAtlas?.snapshot().ready);
        const portrait=await phone.page.evaluate(()=>window.orionAtlas.snapshot());
        assert.deepEqual(portrait.view,state.view);
        assert.equal(portrait.infrared,state.infrared);
        assert.equal(portrait.landmark,state.landmark);
        await capture(phone.page,name,'orion-to-phone');
        await phone.page.close();
      }
      await replay.goto(new URL('?v=1&p=0&ir=oops&landmark=invalid&cam=99~99~99~1~0',orion).href);
      await replay.waitForFunction(()=>window.orionAtlas?.snapshot().ready);
      assert.match(await replay.locator('#notice').textContent(),/部分设置无效/);
      const fallbackState=await replay.evaluate(()=>window.orionAtlas.snapshot());
      assert.equal(fallbackState.infrared,0);
      assert.equal(fallbackState.view.zoom,3.5);
      await replay.close();
      for (const { errors } of contexts) assert.deepEqual(errors, []);
      reports.push({ name, width, height, orbitBounds, surfaceBounds, blackBounds, orionBounds, positionError, clipboardFallback: bLink.method === 'legacy', malformedFallback: true });
      await writeFile(`${out}/report.json`, JSON.stringify(reports, null, 2));
      console.log(name, 'orbit, surface, Kerr, Orion and malformed links passed');
    } catch (error) {
      if (lastPage && !lastPage.isClosed()) await capture(lastPage, name, 'failure').catch(() => {});
      await writeFile(`${out}/failure-${name}.json`, JSON.stringify({ error: error.stack, errors: contexts.flatMap(value => value.errors) }, null, 2));
      throw error;
    } finally {
      for (const { context } of contexts) await context.close();
    }
  }
} finally {
  await browser.close();
}
