import assert from 'node:assert/strict';
import sharp from 'sharp';
import { verifyLab } from './observation-lab-browser.mjs';

await verifyLab('phobos', 'openPhobosEclipse', async ({ page, press, shot, checkControls, dragZoom, name, width, height }) => {
  const view = page.locator('.phobos-eclipse');
  const time = page.locator('.pe-time time');
  const range = page.locator('.pe-track input');
  const station = id => '[data-pe-site="phobos-' + id + 'e"]';
  const action = id => '[data-pe="' + id + '"]';
  const waitTime = stamp => page.waitForFunction(value => document.querySelector('.pe-time time').textContent === value, stamp);
  const camera = () => view.evaluate(el => [el.dataset.heading, el.dataset.pitch, el.dataset.magnification]);
  const exposed = async suffix => {
    const buffer = await shot(suffix);
    // Include the upper edge of the fully exposed disc at the closer framing.
    const { data } = await sharp(buffer).extract({
      left: Math.floor(width / 2 - height * .13), top: Math.floor(height * .17),
      width: Math.floor(height * .26), height: Math.floor(height * .38),
    }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    let pixels = 0;
    for (let i = 0; i < data.length; i += 3)
      if (data[i] > 210 && data[i + 1] > 150) pixels++;
    return pixels;
  };
  await page.waitForSelector('.phobos-eclipse[data-ready="true"]', { timeout: 90000 });
  await waitTime('00:39:00');
  await page.waitForTimeout(600);
  await checkControls('.phobos-eclipse button, .phobos-eclipse input');
  assert.equal(await page.locator(station(311) + ' strong').textContent(), '11%');
  assert.equal(await page.locator(station(60) + ' strong').textContent(), '全遮');
  const areas = () => page.locator('.pe-window canvas').evaluateAll(elems => elems.map(c => {
    const data = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let area = 0;
    for (let i = 0; i < data.length; i += 4)
      if (data[i] > 238 && data[i + 1] > 168 && data[i + 2] < 168) area++;
    return area;
  }));
  await shot('dual');
  const [sun, night] = await areas();
  assert.match(await page.locator('.pe-window strong').first().textContent(), /^日面露出 \d+%$/);
  assert.ok(sun > 40 && night < sun * .14, name + ': dual first light ' + [sun, night]);
  await press('.pe-jumps button:first-child');
  await page.waitForFunction(() => [...document.querySelectorAll('.pe-window strong')].every(x => x.textContent === '火星完全遮住太阳'));
  await shot('dual-dark');
  assert.ok((await areas()).every(a => a < sun * .14), name + ': dual totality');
  await press('.pe-jumps button:last-child');
  await page.waitForFunction(() => [...document.querySelectorAll('.pe-window strong')].every(x => x.textContent === '日面全部露出'));
  await shot('dual-clear');
  const clear = await areas();
  assert.ok(clear.every(a => a > sun * 2), name + ': dual clear ' + [sun, night, ...clear]);
  await press('.pe-jumps button:nth-child(2)');
  await waitTime('00:39:00');
  await press('.lab-more-toggle');
  await page.waitForTimeout(300);
  const canvas = await page.locator('.surface-canvas canvas').elementHandle();
  const sliver = await exposed('first-light');
  assert.ok(sliver > 40, name + ': first light missing');
  await press(station(60));
  await page.waitForSelector(station(60) + '[aria-pressed="true"]');
  assert.equal(await time.textContent(), '00:39:00');
  assert.equal(await canvas.evaluate(c => c === document.querySelector('.surface-canvas canvas')), true);
  const total = await exposed('totality');
  assert.ok(total < sliver * .03, name + ': unexpected light during totality: ' + total);
  await checkControls('.phobos-eclipse button, .phobos-eclipse input');
  await press(action('next'));
  await waitTime('00:39:01');
  await press(action('back'));
  await waitTime('00:39:00');
  await range.press('Home');
  await waitTime('00:38:15');
  await range.press('End');
  await waitTime('00:39:45');
  await press(action('anchor'));
  await waitTime('00:39:00');
  await press(action('play'));
  await page.waitForFunction(() => document.querySelector('.pe-time time').textContent !== '00:39:00');
  await press(action('play'));
  const paused = await time.textContent();
  await page.waitForTimeout(1100);
  assert.equal(await time.textContent(), paused);
  await press(station(311));
  await page.waitForSelector(station(311) + '[aria-pressed="true"]');
  assert.equal(await time.textContent(), paused);
  const track = await range.boundingBox();
  await page.mouse.click(track.x + 10 + (track.width - 20) * 70 / 90, track.y + track.height / 2);
  await waitTime('00:39:25');
  const disc = await exposed('clear');
  const area = sliver / disc;
  assert.ok(Math.abs(area - .108) < .045, name + ': screenshot area ratio ' + area);
  const before = await camera();
  await dragZoom();
  await page.waitForFunction(([h, , z]) => {
    const d = document.querySelector('.phobos-eclipse').dataset;
    return d.heading !== h && d.magnification !== z;
  }, before);
  const after = await camera();
  await press(action('next'));
  await waitTime('00:39:26');
  assert.deepEqual(await camera(), after, 'time controls should not steal the camera');
  await press(action('sky'));
  assert.equal((await camera())[2], '1');
  await shot('panorama');
  await press(action('focus'));
  assert.ok(+(await camera())[2] >= 24);
  await press('.phobos-eclipse .surface-info-button');
  assert.match(await page.locator('.pe-story').textContent(), /MAR099/);
  await shot('details');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.surface-details').isVisible(), false);
  await press('.phobos-eclipse .surface-exit');
  await view.waitFor({ state: 'detached' });
  console.log(name, { sliver, total, disc, area, before, after });
});
