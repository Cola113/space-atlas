import assert from 'node:assert/strict';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { launchBrowser } from './browser-launch.mjs';
import { configureDeploymentAccess } from './deployment-access.mjs';

const base = process.env.ATLAS_URL || 'http://127.0.0.1:5191';
const dist = new URL('../dist/', import.meta.url);
const output = new URL('../test-results/landmark-lightbox/', import.meta.url);
const viewports = [['desktop', 1440, 900], ['phone', 390, 844], ['short', 800, 450], ['compact', 640, 360]];
await mkdir(output, { recursive: true });

const html = await readFile(new URL('solar-system/index.html', dist), 'utf8');
const entry = html.match(/<script[^>]+src="\/(assets\/[^"]+\.js)"/)?.[1];
assert.ok(entry, 'solar-system production entry missing');
const assets = await readdir(new URL('assets/', dist));
const files = assets.filter(name => /^landmark-photos-data-.+\.js$/.test(name));
assert.equal(files.length, 1, 'photo catalog should be a single asynchronous chunk');
const chunk = files[0];
const [entryCode, catalogCode] = await Promise.all([
  readFile(new URL(entry, dist), 'utf8'),
  readFile(new URL('assets/' + chunk, dist), 'utf8'),
]);
assert.ok(entryCode.includes('import(') && entryCode.includes(chunk));
assert.ok(!html.includes(chunk) && !entryCode.includes('/landmarks/thumbs/'));
assert.ok(catalogCode.includes('/landmarks/thumbs/') && catalogCode.includes('ceres/occator'));
for (const name of assets.filter(name => name.endsWith('.js'))) {
  const code = await readFile(new URL('assets/' + name, dist), 'utf8');
  assert.doesNotMatch(code, /\bwith["']?\s*:?\s*\{\s*["']?type["']?\s*:\s*["']json["']/, name);
}
const build = { entry, entryBytes: Buffer.byteLength(entryCode), chunk, chunkBytes: Buffer.byteLength(catalogCode) };
console.log('Production chunks:', JSON.stringify(build));

const browser = await launchBrowser();
const reports = [];
const screenshot = (page, name) => page.screenshot({
  path: fileURLToPath(new URL(name + '.png', output)), animations: 'disabled', timeout: 60000,
});
const snapshot = page => page.evaluate(() => window.solarAtlas.snapshot());
const settle = page => page.waitForFunction(() => {
  const state = window.solarAtlas?.snapshot();
  return state?.ready && !state.flight && !state.ephemeris.blocked && document.querySelector('#loading-screen').hidden;
}, null, { timeout: 90000 });

async function control(locator, { scroll = false } = {}) {
  if (scroll) await locator.scrollIntoViewIfNeeded();
  const bounds = await locator.evaluate(element => {
    const r = element.getBoundingClientRect();
    return {
      x: r.x, y: r.y, width: r.width, height: r.height,
      inBounds: r.x >= -.1 && r.y >= -.1 && r.right <= innerWidth + .1 && r.bottom <= innerHeight + .1,
      clickable: element.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)),
    };
  });
  assert.ok(bounds.width >= 43.9 && bounds.height >= 43.9 && bounds.inBounds && bounds.clickable,
    locator.toString() + ' ' + JSON.stringify(bounds));
  return bounds;
}

async function checkLayout(page, dialogId, selectors) {
  const dialog = page.locator(dialogId);
  const geometry = await dialog.evaluate(element => {
    const r = element.getBoundingClientRect();
    return { width: r.width, height: r.height, fits: r.x >= 0 && r.y >= 0 && r.right <= innerWidth && r.bottom <= innerHeight,
      overflow: element.scrollWidth > element.clientWidth || document.documentElement.scrollWidth > innerWidth };
  });
  assert.ok(geometry.fits && !geometry.overflow, dialogId + ' ' + JSON.stringify(geometry));
  const boxes = await Promise.all(selectors.map(selector => control(dialog.locator(selector))));
  for (const [index, first] of boxes.entries()) {
    for (const [secondOffset, second] of boxes.slice(index + 1).entries()) {
      const dx = Math.max(0, first.x - second.x - second.width, second.x - first.x - first.width);
      const dy = Math.max(0, first.y - second.y - second.height, second.y - first.y - first.height);
      assert.ok(Math.hypot(dx, dy) >= 7.9, selectors[index] + ' is too close to ' + selectors[index + secondOffset + 1]);
    }
  }
  return geometry;
}

async function originalReady(page) {
  await page.waitForFunction(() => {
    const image = document.querySelector('#photo-lightbox[open] .lightbox-original.is-loaded');
    return image?.complete && image.naturalWidth > 0;
  }, null, { timeout: 15000 });
}

async function focused(locator) {
  await locator.evaluate(element => new Promise((resolve, reject) => {
    if (document.activeElement === element) resolve();
    else requestAnimationFrame(() => document.activeElement === element ? resolve() : reject(new Error('Focus was not restored')));
  }));
}

async function selectBody(page, id) {
  const tab = page.locator('#atlas-tab');
  if (await tab.getAttribute('aria-pressed') !== 'true') await tab.click();
  await page.locator('#atlas-filter').selectOption('all');
  await page.locator('#atlas-system').selectOption('all');
  await page.locator('#atlas-search').fill(id);
  await page.locator('.atlas-item[data-body="' + id + '"]').click();
  await settle(page);
}

async function swipe(context, page, stage) {
  const r = await stage.boundingBox();
  const client = await context.newCDPSession(page);
  const y = Math.round(r.y + r.height / 2);
  const x = Math.round(r.x + r.width * .8);
  try {
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x - 75, y }] });
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } finally { await client.detach(); }
}

let currentPage, currentName;
try {
  for (const [name, width, height] of viewports.filter(([name]) => !process.env.ATLAS_VIEWPORT || process.env.ATLAS_VIEWPORT === name)) {
    currentName = name;
    const context = await browser.newContext({
      viewport: { width, height }, reducedMotion: 'reduce', hasTouch: name === 'phone',
    });
    await configureDeploymentAccess(context, base);
    await context.addInitScript(() => sessionStorage.setItem('space-atlas:scene:solar-system', JSON.stringify({
      version: 1, value: { selected: 'mars', date: Date.UTC(2026, 0, 15), playing: false, followRotation: false },
    })));
    const page = currentPage = await context.newPage();
    const errors = [], requests = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => requests.push(new URL(request.url()).pathname));
    await page.goto(base + '/solar-system/');
    await settle(page);
    assert.ok(!requests.some(path => path.endsWith(chunk) || path.includes('/landmarks/thumbs/')), name + ' loaded photo data before use');

    await page.locator('#atlas-tab').click();
    const atlasEntry = page.locator('#atlas-photo-gallery');
    await control(atlasEntry);
    await atlasEntry.click();
    const gallery = page.locator('#photo-gallery-dialog');
    const count = gallery.locator('#photo-gallery-count');
    const search = gallery.locator('#photo-gallery-search');
    const groups = gallery.locator('#photo-gallery-groups');
    await count.getByText('102 个题材 · 189 张图').waitFor();
    assert.ok(requests.some(path => path.endsWith(chunk)));
    assert.equal(await gallery.locator('.photo-subject-card').count(), 102);
    assert.equal(await gallery.locator('img:not([loading="lazy"]), img:not([decoding="async"]), img:not([src*="/landmarks/thumbs/"])').count(), 0);
    assert.ok(!requests.some(path => path.startsWith('/landmarks/') && !path.startsWith('/landmarks/thumbs/')));
    const groupControls = await groups.locator('[data-group]').evaluateAll(buttons =>
      buttons.map(button => '[data-group="' + button.dataset.group + '"]'));
    assert.equal(groupControls.length, 12);
    const galleryLayout = await checkLayout(page, '#photo-gallery-dialog', [
      '#close-photo-gallery', '#photo-gallery-search', ...groupControls,
    ]);
    await page.keyboard.press('Tab');
    const ringWidth = await page.evaluate(() => parseFloat(getComputedStyle(document.activeElement).outlineWidth));
    assert.ok(ringWidth >= 2, name + ' photo gallery keyboard focus outline');
    await screenshot(page, name + '-gallery');

    const smallBodies = groups.locator('[data-group="dwarf-and-small"]');
    assert.equal(await smallBodies.locator('.photo-group-name').textContent(), '矮行星与小天体');
    assert.equal(await smallBodies.locator('.photo-group-count').textContent(), '20');
    assert.equal(await smallBodies.locator('.photo-group-count').evaluate(badge => getComputedStyle(badge).whiteSpace), 'nowrap');
    await control(smallBodies, { scroll: true });
    await smallBodies.click();
    await count.getByText('10 个题材 · 20 张图').waitFor();
    const comet = gallery.locator('[data-target-key="comet-67p/comet-67p"]');
    assert.equal(await comet.locator('.photo-subject-jump').count(), 0);
    await search.fill('罗塞塔');
    await count.getByText('1 个题材 · 2 张图').waitFor();
    await comet.locator('.photo-subject-open').click();
    await originalReady(page);
    assert.equal(await page.locator('#lightbox-scene').isVisible(), false);
    assert.match(await page.locator('#lightbox-rights').textContent(), /ESA 标准许可/);
    await page.keyboard.press('Escape');
    await focused(comet.locator('.photo-subject-open'));
    await groups.locator('[data-group="all"]').click();
    await search.fill('Cassini 雷达成像');
    await gallery.locator('[data-target-key="saturn/titan-lakes"]').waitFor();
    await search.fill('不存在的影像');
    await gallery.getByText('没有匹配的影像。').waitFor();
    await search.fill('金星号着陆器');
    const venera = gallery.locator('[data-target-key="venus/venera-surface"] .photo-subject-open');
    await venera.click();
    await originalReady(page);
    assert.equal(await page.locator('.lightbox-original').evaluate(image => getComputedStyle(image).transitionDuration), '0s');
    const stage = page.locator('#lightbox-stage');
    const lightboxLayout = await checkLayout(page, '#photo-lightbox', [
      '#lightbox-info-toggle', '#close-lightbox', '#lightbox-fit', '#lightbox-native', '#lightbox-zoom-out',
      '#lightbox-zoom-in', '#lightbox-survey', '#lightbox-prev', '#lightbox-next', '.lightbox-frame:first-child',
    ]);
    await page.locator('#lightbox-survey').click();
    assert.equal(await stage.getAttribute('data-view'), 'survey');
    const viewport = await stage.boundingBox();
    const plane = await page.locator('#lightbox-plane').boundingBox();
    const stageHeight = await stage.evaluate(element => element.clientHeight);
    assert.ok(plane.width > viewport.width && Math.abs(plane.height - stageHeight) <= 1);
    const startTransform = await page.locator('#lightbox-plane').evaluate(element => element.style.transform);
    await page.mouse.move(viewport.x + viewport.width * .7, viewport.y + viewport.height / 2);
    await page.mouse.down();
    await page.mouse.move(viewport.x + viewport.width * .35, viewport.y + viewport.height / 2, { steps: 4 });
    await page.mouse.up();
    assert.notEqual(await page.locator('#lightbox-plane').evaluate(element => element.style.transform), startTransform);
    await screenshot(page, name + '-panorama');
    await page.locator('#lightbox-native').click();
    assert.equal(await stage.getAttribute('data-scale'), '1.0000');
    await page.keyboard.press('0');
    assert.equal(await stage.getAttribute('data-view'), 'fit');
    await stage.dblclick();
    assert.equal(await stage.getAttribute('data-view'), 'native');
    await stage.dblclick();
    assert.equal(await stage.getAttribute('data-view'), 'fit');
    if (name === 'phone') await swipe(context, page, stage);
    else await page.keyboard.press('ArrowRight');
    await page.locator('#lightbox-title').getByText('金星九号的黑白地面全景').waitFor();
    await originalReady(page);
    await page.locator('#lightbox-film .lightbox-frame').first().click();
    await page.locator('#lightbox-title').getByText('金星十三号的彩色地面全景').waitFor();
    await page.locator('#lightbox-info-toggle').click();
    assert.equal(await page.locator('#lightbox-info').isVisible(), false);
    await page.locator('#lightbox-info-toggle').click();
    await page.keyboard.press('Escape');
    await focused(venera);
    if (name === 'desktop') {
      await search.fill('PIA00278');
      await gallery.locator('[data-target-key="jupiter/ganymede-galileo"] .photo-subject-open').click();
      await originalReady(page);
      assert.equal(await stage.getAttribute('data-view'), 'fit');
      assert.equal(await stage.getAttribute('data-scale'), '1.0000');
      const smallStage = await stage.boundingBox();
      const position = { x: smallStage.width / 2 + 32, y: smallStage.height / 2 + 24 };
      await stage.dblclick({ position });
      assert.equal(await stage.getAttribute('data-view'), 'custom');
      assert.equal(await stage.getAttribute('data-scale'), '2.0000');
      await stage.dblclick({ position });
      assert.equal(await stage.getAttribute('data-view'), 'fit');
      assert.equal(await stage.getAttribute('data-scale'), '1.0000');
      await page.keyboard.press('Escape');
    }
    await page.keyboard.press('Escape');
    await focused(atlasEntry);

    await page.locator('#overview-tab').click();
    const settings = page.locator('#display-settings summary');
    await settings.click();
    await control(page.locator('#settings-photo-gallery'), { scroll: true });
    await page.locator('#settings-photo-gallery').click();
    await count.getByText('102 个题材 · 189 张图').waitFor();
    await search.fill('大红斑');
    await gallery.locator('[data-target-key="jupiter/red-spot"] .photo-subject-jump').click();
    await settle(page);
    assert.equal((await snapshot(page)).selected, 'jupiter');
    assert.equal((await snapshot(page)).landmarks.active, 'red-spot');
    assert.equal(await gallery.isVisible(), false);

    await selectBody(page, 'mars');
    await page.locator('#observation-settings summary').click();
    await page.locator('#landmark-select').selectOption('north-pole');
    await page.locator('#observation-settings[open]').waitFor({ state: 'hidden' });
    await settle(page);
    const strip = page.locator('#landmark-photo-strip');
    const briefTrigger = strip.locator('button').first();
    await briefTrigger.waitFor();
    assert.equal(await strip.locator('button').count(), 2);
    await control(briefTrigger);
    await screenshot(page, name + '-landmark-photos');
    const before = await snapshot(page);
    await briefTrigger.click();
    await originalReady(page);
    await page.keyboard.press('+');
    assert.equal(await stage.getAttribute('data-view'), 'custom');
    let r = await stage.boundingBox();
    await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
    const beforeWheel = Number(await stage.getAttribute('data-scale'));
    await page.mouse.wheel(0, -180);
    await page.waitForFunction(previous => Number(document.querySelector('#lightbox-stage').dataset.scale) > previous, beforeWheel);
    await page.locator('#lightbox-next').click();
    await originalReady(page);
    assert.match(await page.locator('#lightbox-telemetry').textContent(), /2 \/ 2/);
    await page.keyboard.press('Escape');
    await focused(briefTrigger);
    const after = await snapshot(page);
    assert.deepEqual([after.selected, after.landmarks.active, after.followRotation, after.date, after.camera, after.target],
      [before.selected, before.landmarks.active, before.followRotation, before.date, before.camera, before.target]);

    await selectBody(page, 'europa');
    await page.locator('#body-details-button').click();
    const body = page.locator('#body-photo-gallery');
    await body.waitFor();
    assert.equal(await body.locator('.body-photo-subject').count(), 2);
    assert.equal(await body.locator('.body-photo-button').count(), 4);
    assert.match(await body.textContent(), /存在观测争议/);
    await body.locator('.body-photo-heading').scrollIntoViewIfNeeded();
    assert.equal(await body.locator('img[loading="eager"]').count(), 4);
    await page.waitForFunction(() => {
      const images = [...document.querySelectorAll('#body-photo-gallery img')]
        .filter(image => image.getClientRects().length);
      return images.length > 0 && images.every(image => image.complete && image.naturalWidth > 0);
    });
    await body.locator('img:visible').evaluateAll(images => Promise.all(images.map(image => image.decode())));
    await screenshot(page, name + '-body-photos');
    const bodyTrigger = body.locator('.body-photo-button').nth(1);
    await bodyTrigger.click();
    await originalReady(page);
    await page.keyboard.press('ArrowRight');
    assert.match(await page.locator('#lightbox-subject').textContent(), /疑似水汽羽流/);
    assert.match(await page.locator('#lightbox-telemetry').textContent(), /3 \/ 4/);
    await page.keyboard.press('Escape');
    await focused(bodyTrigger);
    await body.locator('#body-all-photos').click();
    await count.getByText('102 个题材 · 189 张图').waitFor();
    await page.keyboard.press('Escape');
    await focused(body.locator('#body-all-photos'));
    await page.keyboard.press('Escape');
    await focused(page.locator('#body-details-button'));

    await settings.click();
    await page.locator('#settings-photo-gallery').click();
    await count.getByText('102 个题材 · 189 张图').waitFor();
    await search.fill('盖尔');
    await gallery.locator('[data-target-key="mars/gale"] .photo-subject-open').click();
    await originalReady(page);
    await page.locator('#lightbox-survey').click();
    r = await stage.boundingBox();
    const tall = await page.locator('#lightbox-plane').boundingBox();
    const stageWidth = await stage.evaluate(element => element.clientWidth);
    assert.ok(tall.height > r.height && Math.abs(tall.width - stageWidth) <= 1);
    await page.keyboard.press('Escape');
    await search.fill('土卫二南极冰粒喷流');
    await gallery.locator('[data-target-key="enceladus/ice-plume"] .photo-subject-open').click();
    await originalReady(page);
    const lift = page.locator('#lightbox-brighten');
    assert.equal(await lift.getAttribute('aria-pressed'), 'false');
    await lift.click();
    assert.equal(await page.locator('#lightbox-preview-note').isVisible(), true);
    assert.ok(await page.locator('.lightbox-original').evaluate(element => getComputedStyle(element).filter !== 'none'));
    await page.locator('#lightbox-next').click();
    assert.equal(await lift.getAttribute('aria-pressed'), 'false');
    await page.keyboard.press('Escape');

    // A known original request fails while its independently loaded WebP remains usable.
    await page.route('**/landmarks/saturn/titan-lakes/*.jpg', route => route.fulfill({ status: 503 }));
    await search.fill('土卫六湖区');
    await gallery.locator('[data-target-key="saturn/titan-lakes"] .photo-subject-open').click();
    await page.locator('#lightbox-load-status').waitFor();
    await page.waitForFunction(() => document.querySelector('.lightbox-thumbnail')?.naturalWidth > 0);
    assert.equal(await page.locator('.lightbox-original').count(), 0);
    assert.match(await page.getByRole('link', { name: '官方来源页' }).getAttribute('href'), /^https:\/\/images\.nasa\.gov\//);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await focused(settings);

    await settings.click();
    await page.locator('#settings-photo-gallery').click();
    await search.fill('奥卡托');
    await gallery.locator('[data-target-key="ceres/occator"] .photo-subject-open').click();
    await originalReady(page);
    await page.locator('#lightbox-scene').click();
    await settle(page);
    assert.equal((await snapshot(page)).selected, 'ceres');
    assert.equal((await snapshot(page)).landmarks.active, 'occator');
    assert.equal(await page.locator('#landmark-brief-title').textContent(), '奥卡托亮斑');
    assert.equal(await page.locator('#photo-lightbox').isVisible(), false);
    assert.equal(await gallery.isVisible(), false);

    await selectBody(page, 'makemake');
    await page.locator('#body-details-button').click();
    await page.locator('#planet-title').getByText('鸟神星').waitFor();
    assert.equal(await body.isVisible(), false);
    await page.keyboard.press('Escape');

    assert.deepEqual(errors, []);
    reports.push({ name, width, height, galleryLayout, lightboxLayout, counts: [102, 189], passed: true });
    console.log(name + ' ' + width + '×' + height + ': 3 entries, layout, navigation, gestures, originals and fallback passed');
    await context.close();
    currentPage = null;
  }
  await writeFile(new URL('report.json', output), JSON.stringify({ build, viewports: reports }, null, 2));
} catch (error) {
  if (currentPage && !currentPage.isClosed()) await screenshot(currentPage, currentName + '-failure');
  throw error;
} finally {
  await browser.close();
}
