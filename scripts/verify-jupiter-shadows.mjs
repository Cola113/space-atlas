import assert from 'node:assert/strict';
import sharp from 'sharp';
import { verifyLab } from './observation-lab-browser.mjs';

// Measure actual rendered brightness, with all event labels switched off.
// Estimate the radius from a clean equatorial chord through the cloud deck;
// the sample locations are in Jupiter radii (north up, east to the left).
async function imagePhotometry(buffer, field) {
  const { data, info } = await sharp(buffer).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const cx = field.x + field.width / 2, cy = field.y + field.height / 2;
  const level = (x, y) => data[(Math.floor(y) * info.width + Math.floor(x)) * 3 + 1];
  const dy = .065 * Math.min(field.width, field.height);
  let chord = 0;
  while (chord < field.width / 2 && level(cx + chord, cy + dy) > 34) chord++;
  const radius = Math.hypot(chord, dy / .935);
  assert.ok(radius > 75 && radius < field.width / 2, 'no resolved Jupiter');
  const shadow = (x, y) => {
    const values = [];
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++)
      values.push(level(cx + x * radius + i, cy - y * radius + j));
    return Math.min(...values);
  };
  return {
    radius: Math.round(radius),
    io: shadow(.614, .001), europa: shadow(-.551, -.067),
    callisto: shadow(.319, .028), bright: shadow(.18, .03),
  };
}

await verifyLab('jupiter', 'openJupiterShadows', async ({ page, press, shot, checkControls, dragZoom, name }) => {
  const lab = page.locator('.jupiter-lab');
  const canvas = lab.locator('canvas');
  const act = key => '[data-jl="' + key + '"]';
  const moon = id => '[data-jl-moon="' + id + '"]';
  const counts = () => lab.locator('.jl-counts b').allTextContents();
  const times = () => lab.locator('time').allTextContents();
  const time = text => page.waitForFunction(target => document.querySelector('.jupiter-lab time').textContent === target, text);
  const wait = selector => page.waitForSelector('.jupiter-lab' + selector);
  const point = async locator => {
    const { x, y, width, height } = await locator.boundingBox();
    const input = name === 'desktop' ? page.mouse.click.bind(page.mouse) : page.touchscreen.tap.bind(page.touchscreen);
    await input(x + width / 2, y + height / 2);
  };
  async function labelsOff() {
    await press(act('labels'));
    await lab.locator('.jl-tag:not([hidden])').first().waitFor({ state: 'hidden' });
  }
  await wait('[data-ready="true"]');
  await time('06:28:00');
  assert.equal(await canvas.count(), 1);
  const initial = await canvas.elementHandle();
  await shot('play');
  await press('.lab-play-target' + moon('io'));
  await wait('[data-tracking="pair"][data-selected="io"]');
  await press('.lab-more-toggle[aria-expanded="false"]');
  await wait('[data-more="true"][data-tracking="pair"]');
  await press(moon('io'));
  await wait('[data-tracking=""][data-zoom="1.000"]');
  await checkControls('.jupiter-lab button, .jupiter-lab input');
  assert.deepEqual(await times(), ['06:28:00', '05:51:38']);
  assert.deepEqual(await counts(), ['2', '3']);
  await shot('early');
  await labelsOff();
  const early = await imagePhotometry(await shot('early-clean'), await canvas.boundingBox());
  assert.ok(early.io < 85 && early.callisto < 110 && early.europa > 145 && early.bright > 160, JSON.stringify(early));
  await press(act('labels'));
  const target = lab.locator('[data-jl-target="io-shadow"] span');
  await target.waitFor({ state: 'visible' });
  await point(target);
  await wait('[data-tracking="shadow"]');
  assert.ok(+(await lab.getAttribute('data-zoom')) > 3);
  await shot('io-shadow');
  await press(act('end'));
  await time('07:10:00');
  await wait('[data-tracking=""][data-zoom="1.000"]');
  await press(act('start'));
  await time('06:28:00');
  await press(moon('europa'));
  await wait('[data-tracking="pair"][data-selected="europa"]');
  assert.match(await lab.locator('.jl-note').textContent(), /本体在盘外/);
  await shot('europa');
  await press(act('end'));
  await time('07:10:00');
  assert.deepEqual(await times(), ['07:10:00', '06:33:38']);
  assert.deepEqual(await counts(), ['3', '2']);
  assert.match(await lab.locator('.jl-note').textContent(), /本体在盘前/);
  await press(act('home'));
  await wait('[data-zoom="1.000"][data-view="earth"]');
  await shot('late');
  assert.equal(await lab.locator('[data-jl-target="io-shadow"]').isVisible(), false);
  await labelsOff();
  const late = await imagePhotometry(await shot('late-clean'), await canvas.boundingBox());
  assert.ok(late.europa < 80 && late.callisto > 145, JSON.stringify(late));
  await press(act('labels'));
  await press(moon('callisto'));
  await wait('[data-tracking="pair"][data-selected="callisto"]');
  await shot('callisto');
  await press(act('home'));
  await wait('[data-zoom="1.000"]');
  const range = lab.locator('input');
  await point(range);
  await time('06:49:00');
  await range.press('ArrowRight');
  await time('06:49:01');
  await range.press('Home');
  await time('06:28:00');
  await press(act('play'));
  await page.waitForFunction(() => document.querySelector('.jupiter-lab time').textContent > '06:28:02');
  await press(act('play'));
  await page.waitForSelector(act('play') + '[aria-pressed="false"]');
  const paused = await times();
  await page.waitForTimeout(700);
  assert.deepEqual(await times(), paused);
  await dragZoom();
  await wait('[data-view="free"]:not([data-zoom="1.000"])');
  const zoom = await lab.getAttribute('data-zoom');
  await press(act('end'));
  await time('07:10:00');
  assert.equal(await lab.getAttribute('data-view'), 'free');
  assert.equal(await lab.getAttribute('data-zoom'), zoom);
  await shot('free-view');
  await press(act('home'));
  await wait('[data-zoom="1.000"][data-view="earth"]');
  await canvas.press('ArrowLeft');
  await wait('[data-view="free"]');
  await canvas.press('0');
  await wait('[data-view="earth"]');
  await press(act('start'));
  await time('06:28:00');
  await press(act('info'));
  assert.match(await page.locator('#jl-info').textContent(), /IMCCE L1.2/);
  await shot('details');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#jl-info').isVisible(), false);
  assert.ok(await initial.evaluate(c => c === document.querySelector('.jupiter-lab canvas')));
  await press(act('exit'));
  await lab.waitFor({ state: 'detached' });
  console.log(name, { early, late, paused, zoom });
});
