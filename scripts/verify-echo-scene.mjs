// Run node scripts/verify-echo-scene.mjs against the local dev/preview server.
// This uses the full Solar System launcher, including restoring its paused state.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { launchBrowser } from './browser-launch.mjs';

const url = new URL('/solar-system/', process.env.ATLAS_URL || 'http://127.0.0.1:52968');
const output = process.env.ATLAS_OUTPUT || 'test-results/echo-scene';
const profiles = [
  ['desk', 1366, 820, false], ['phone', 390, 844, true], ['short', 640, 360, true],
  ['small', 320, 568, true], ['shortest', 568, 320, true],
];
const entry = '#observatory-dialog [data-experiment="echo"]';
const more = '#mars-echo .lab-more-toggle';
const moon = '.echo-world[data-world="moon"]';
const mars = '.echo-world[data-world="mars"]';

// The two spheres, their live captions, and the entire antenna button
// (not just its icon) must fit and be tappable, even in short landscape.
function inspect(root) {
  const bounds = root.querySelector('.echo-stage').getBoundingClientRect();
  const issues = [];
  const clipped = (el, parent) => {
    const b = el.getBoundingClientRect();
    if (b.top < parent.top - 1 || b.bottom > parent.bottom + 1 ||
        b.left < parent.left - 1 || b.right > parent.right + 1) issues.push(el.className);
  };
  for (const el of root.querySelectorAll('.echo-stage button, .echo-state, .echo-letter:not([hidden])')) {
    clipped(el, bounds);
  }
  for (const el of root.querySelectorAll('.echo-story :is(button,input), .optics-heading button')) {
    const b = el.getBoundingClientRect();
    clipped(el, root.getBoundingClientRect());
    if (b.width < 43.9 || b.height < 43.9) issues.push('small ' + el.className);
    if (!el.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2))) {
      issues.push('occluded ' + el.className);
    }
  }
  return issues;
}

// Sample the scene canvas itself, not CSS glows or text in front of it.
function inspectDiscs(root) {
  const canvas = root.querySelector('.echo-space'), box = canvas.getBoundingClientRect();
  const ctx = canvas.getContext('2d');
  return [...root.querySelectorAll('.echo-world')].map(body => {
    const b = body.getBoundingClientRect();
    const x = b.left + b.width / 2 - box.left, y = b.top + b.height / 2 - box.top;
    const r = b.height / 2;
    const sample = (dx, dy) => ctx.getImageData((x + dx * r) * canvas.width / box.width,
      (y + dy * r) * canvas.height / box.height, 1, 1).data;
    const [red, green, blue] = sample(-.45, -.25);
    const [a, b1, c] = sample(.8, .3);
    return {world:body.dataset.world, contrast:red + green + blue - a - b1 - c, warmth:red - blue};
  });
}

async function drag(page, touch, slider) {
  const {x, y, width, height} = await slider.boundingBox();
  const point = fraction => ({x: x + 8 + (width - 16) * fraction, y: y + height / 2});
  const device = touch && await page.context().newCDPSession(page);
  const move = async (type, fraction) => {
    const p = point(fraction);
    if (touch) {
      await device.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [p] });
    } else if (type === 'touchStart') {
      await page.mouse.move(p.x, p.y);
      await page.mouse.down();
    } else if (type === 'touchEnd') await page.mouse.up();
    else await page.mouse.move(p.x, p.y, {steps: 4});
  };
  await move('touchStart', .01);
  await move('touchMove', .21);
  await page.locator(moon + '[data-phase="returning"]').waitFor();
  await move('touchMove', .81);
  await page.locator(mars + '[data-phase="returning"]').waitFor();
  await move('touchEnd');
  if (device) await device.detach();
}

await mkdir(output, {recursive: true});
const browser = await launchBrowser();
try {
  for (const [id, width, height, touch] of profiles) {
    const page = await browser.newPage({
      viewport: {width, height}, isMobile: touch, hasTouch: touch,
      reducedMotion: touch ? 'reduce' : 'no-preference', deviceScaleFactor: touch ? 2 : 1,
    });
    const errors = [];
    // Ignore the development server's live reload while other modules are
    // being edited. No production resource is intercepted.
    if (['localhost', '127.0.0.1'].includes(url.hostname)) {
      await page.routeWebSocket(ws => ws.host === url.host && ws.searchParams.has('token'), () => {});
    }
    page.on('pageerror', err => errors.push(err.message));
    page.on('response', r => { if (r.status() >= 400) errors.push(r.url() + ' ' + r.status()); });
    const hit = selector => page.locator(selector)[touch ? 'tap' : 'click']();
    const atlas = () => page.evaluate(() => {
      const {date, playing, selected} = window.solarAtlas.snapshot();
      return {date, playing, selected};
    });
    const dialog = page.locator('#mars-echo');
    const clock = () => dialog.getAttribute('data-lab-play-state');
    const phase = selector => page.locator(selector).getAttribute('data-phase');
    const slider = page.locator('#echo-scrub');
    const shot = async name => {
      await page.screenshot({path:join(output, id + '-' + name + '.png'), scale:'css'});
      if (name !== 'more') assert.deepEqual(await dialog.evaluate(inspect), [], id + '-' + name);
    };
    await page.goto(url.href, {waitUntil:'domcontentloaded'});
    await page.waitForFunction(() => window.solarAtlas?.snapshot().ready &&
      document.querySelector('#loading-screen')?.hidden, null, {timeout:90000});
    if ((await atlas()).playing) await hit('#play-toggle');
    const initial = await atlas();
    await hit('#topbar-observatory');
    await hit(entry);
    await hit('.ob-tools');
    await page.locator('.echo-stage[data-ready="true"]').waitFor();
    assert.equal(await clock(), 'idle:0.000');
    for (const {world, contrast, warmth} of await dialog.evaluate(inspectDiscs)) {
      assert.ok(contrast > 100, world + ' missing its day or night side');
      if (world === 'mars') assert.ok(warmth > 30, 'Mars lost its surface color');
    }
    await shot('start');

    await hit('.echo-aerial');
    await page.waitForFunction(() => +document.querySelector('#echo-scrub').value > 70);
    assert.equal(await phase(moon), 'outbound');
    assert.equal(await phase(mars), 'outbound');
    assert.equal(await dialog.locator('.echo-letter:visible').count(), 2);
    assert.ok(await page.locator('.echo-warp').isDisabled());
    await shot('send');
    await page.locator('.echo-transmit[data-action="skip"]').waitFor();
    assert.equal(await clock(), 'paused:2.710');
    assert.equal(await page.locator(mars + ' .echo-state > span > span').innerText(), '去程 0.50%');
    assert.equal(await phase(moon), 'returned');
    assert.equal(await phase(mars), 'outbound');
    assert.ok(await page.locator('[data-post="moon"]').isHidden());
    assert.ok(await page.locator('[data-post="mars"]').isVisible());
    await shot('moon');
    await hit(more);
    assert.equal(await clock(), 'mars:2.710');
    await hit(more);
    assert.equal(await clock(), 'paused:2.710');

    await hit('.echo-transmit');
    assert.equal(await page.locator('.echo-warp').getAttribute('aria-pressed'), 'true', await clock());
    await page.waitForFunction(() => +document.querySelector('#echo-scrub').value > 340);
    await hit('.echo-warp');
    assert.equal(await page.locator('.echo-warp').getAttribute('aria-pressed'), 'false');
    await hit('.echo-transmit');
    const paused = await clock();
    assert.match(paused, /^paused:/);
    await hit(more);
    await hit(more);
    assert.equal(await clock(), paused);
    await hit(mars);
    assert.equal(await phase(mars), 'arrived');
    await shot('arrive');
    await hit(mars);
    assert.equal(await phase(mars), 'returned');
    await hit('.echo-rewind');
    assert.equal(await clock(), 'idle:0.000');
    await drag(page, touch, slider);
    assert.equal(await phase(moon), 'returned');
    assert.equal(await phase(mars), 'returning');
    await shot('mars');
    await hit('.echo-warp');
    await page.locator('.echo-transmit[data-action="replay"]').waitFor();
    assert.match(await clock(), /^done:1079\./);
    assert.equal(await dialog.locator('h2').innerText(), '火星晚了 17 分 57 秒');
    assert.equal(await dialog.locator('.echo-letter:visible').count(), 0);
    await shot('done');

    // Replay must reset to real time. More pauses an in-flight letter and
    // changing the date in A updates the delivery stamps in the scene.
    await hit('.echo-transmit');
    await page.waitForFunction(() => +document.querySelector('#echo-scrub').value > 15);
    assert.ok(await page.locator('.echo-warp').isDisabled());
    await hit(more);
    const time = (await clock()).split(':')[1];
    await hit(more);
    assert.equal(await clock(), 'paused:' + time);
    await hit(more);
    await hit('.echo-date-toggle');
    const arrival = dialog.locator('[data-leg="A"] [data-stop="returned"]');
    const expected = await arrival.locator('b').textContent();
    await hit('[data-leg="A"] [data-stop="returned"]');
    await hit(more);
    assert.equal(await page.locator(mars + ' .echo-state > span > span').textContent(), expected);
    await hit(more);
    await hit('.echo-date-toggle');
    await hit('#mars-echo [data-target="mars"]');
    assert.deepEqual(await dialog.locator('.echo-line').evaluateAll(nodes => nodes.map(n => n.dataset.phase)),
      ['returning', 'returned']);
    await shot('more');
    await hit(more);
    assert.equal(await clock(), 'paused:720.000');
    await slider.press('Home');
    await hit(moon);
    await hit('#mars-echo [data-dismiss]');
    await hit('.ob-exit');
    await page.locator(entry).waitFor();
    assert.deepEqual(await atlas(), initial);
    await hit(entry);
    await hit('.ob-tools');
    await dialog.waitFor();
    assert.equal(await clock(), 'idle:0.000');
    await hit('.echo-transmit');
    await page.keyboard.press('Escape');
    await hit('.ob-exit');
    await page.locator(entry).waitFor();
    await hit('.observatory-close');
    assert.deepEqual(await atlas(), initial);
    assert.deepEqual(errors, []);
    console.log(id, 'Simultaneous send, Moon stop, speed, drag, Mars delivery, dates and close passed.');
    await page.close();
  }
} finally { await browser.close(); }
