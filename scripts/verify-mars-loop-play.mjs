import { strict as assert } from 'node:assert';
import { mkdir } from 'node:fs/promises';
import { launchBrowser } from './browser-launch.mjs';

const out = process.env.ATLAS_OUTPUT || 'test-results/mars-loop-play';
const site = new URL('/solar-system/', process.env.ATLAS_URL || 'http://127.0.0.1:4173');
await mkdir(out, { recursive: true });
const browser = await launchBrowser();
const errors = [];
try {
  for (const [id,width,height,touch] of [['desktop',1366,768,false],['phone',390,844,true],['short',640,360,true]]) {
    const page = await browser.newPage({ viewport:{ width, height }, hasTouch:touch, isMobile:touch });
    page.on('pageerror', e => errors.push(e.message));
    page.on('response', r => { if (r.status() >= 400) errors.push([r.status(), r.url()]); });
    await page.goto(site.href);
    await page.waitForFunction(() => window.solarAtlas?.snapshot().ready && document.getElementById('loading-screen').hidden,
      null, { timeout:90000 });
    const scene = () => page.evaluate(() => {
      const { selected, date, playing, speed, distance, target } = window.solarAtlas.snapshot();
      return { selected, date, playing, speed, distance, target };
    });
    if ((await scene()).playing) await page.click('#play-toggle');
    await page.click('#topbar-observatory');
    const picker = page.locator('#observatory-dialog[open]');
    await picker.waitFor();
    const before = await scene();
    const lab = page.locator('#sky-lab-dialog[data-lab="mars-loop"]');
    const frame = async () => Number(await lab.getAttribute('data-lap-frame'));
    const wait = n => page.waitForFunction(n => Number(document.querySelector('#sky-lab-dialog').dataset.lapFrame) === n, n,
      { timeout:6000 });
    const shot = label => page.screenshot({path:out+'/'+id+'-'+label+'.png'});
    const hit = async query => touch ? page.locator(query).tap({timeout:5000}) : page.locator(query).click();
    const drag = async (selector, from, to) => {
      const box = await page.locator(selector).boundingBox();
      const point = t => ({
        x:box.x + box.width * (from[0] + (to[0] - from[0]) * t),
        y:box.y + box.height * (from[1] + (to[1] - from[1]) * t),
      });
      if (touch) {
        const client = await page.context().newCDPSession(page);
        const move = (type, touchPoints) => client.send('Input.dispatchTouchEvent', { type, touchPoints });
        await move('touchStart',[point(0)]);
        for (let i=1; i<=8; i++) {
          await page.waitForTimeout(45);
          await move('touchMove',[point(i/8)]);
        }
        await page.waitForTimeout(110);
        await move('touchEnd',[]);
        await client.detach();
      } else {
        await page.mouse.move(point(0).x, point(0).y);
        await page.mouse.down();
        await page.mouse.move(point(1).x, point(1).y, {steps:8});
        await page.mouse.up();
      }
      // Avoid sending the next tap as a native fling-stop gesture.
      await page.waitForTimeout(touch ? 620 : 180);
    };
    await hit('#observatory-dialog [data-experiment="mars-loop"]');
    await hit('.ob-tools');
    await lab.waitFor();
    await wait(49);
    await page.waitForTimeout(650);
    await shot('chase');
    await hit('.sl-laps button:nth-child(2)');
    await page.waitForFunction(() => {
      const day = +document.querySelector('#sky-lab-dialog').dataset.lapFrame;
      return day > 65 && day < 132;
    }, null, {timeout:3000});
    assert.equal(await lab.locator('.sl-play').getAttribute('aria-label'), '暂停');
    await shot('moving');
    await wait(133);
    assert.match(await lab.locator('.sl-map .sl-motion').textContent(), /倒退/);
    await shot('pass');
    await hit('.sl-laps button:last-child');
    await wait(188);
    await shot('after');
    await drag('.sl-orbit canvas', [.21,.59], [.78,.43]);
    assert.ok(await frame() < 75, 'orbital drag did not rewind the day');
    await drag('.sl-map canvas', [.74,.57], [.09,.61]);
    assert.ok(await frame() > 220, 'sky drag did not reach the later months');
    await hit('.lab-more-toggle');
    await page.waitForTimeout(300);
    await shot('tools');
    assert.equal(await lab.locator('.lab-more-toggle').getAttribute('aria-expanded'), 'true');
    await hit('.sl-options button:first-child');
    await wait(79);
    await hit('.sl-magnify');
    await page.waitForTimeout(200);
    await shot('instrument');
    await hit('.sl-options button:nth-child(2)');
    await wait(119);
    await hit('.lab-more-toggle');
    await wait(119);
    await shot('alignment');
    await hit('.sl-play');
    await page.waitForTimeout(420);
    await hit('.sl-play');
    await page.waitForTimeout(140);
    const paused = await frame();
    assert.ok(paused > 119);
    await page.waitForTimeout(360);
    assert.equal(await frame(), paused);
    await page.emulateMedia({reducedMotion:'reduce'});
    await hit('.sl-laps button:first-child');
    await wait(49);
    await page.emulateMedia({reducedMotion:'no-preference'});
    await hit('.sl-laps button:nth-child(2)');
    await page.waitForTimeout(280);
    await hit('.sl-play');
    await page.waitForTimeout(200);
    const frozen = await frame();
    assert.ok(frozen > 49 && frozen < 133);
    await page.waitForTimeout(250);
    assert.equal(await frame(), frozen);
    await hit('.sl-laps button:nth-child(2)');
    await page.keyboard.press('Escape');
    await hit('.ob-exit');
    await picker.waitFor();
    assert.deepEqual(await scene(), before);
    console.log(id,'replay + gestures + instrument + pause + restore');
    await page.close();
  }
  assert.deepEqual(errors,[]);
} finally { await browser.close(); }
