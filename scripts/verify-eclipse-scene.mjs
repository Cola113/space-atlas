// Run with the atlas dev server, or ATLAS_URL pointing at a production preview.
// Exercise the real launcher, not a separately mounted canvas.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { launchBrowser } from './browser-launch.mjs';

const url = new URL('/solar-system/', process.env.ATLAS_URL || 'http://127.0.0.1:52968');
const output = process.env.ATLAS_OUTPUT || 'test-results/eclipse-scene';
const profiles = [
  ['desktop', 1366, 820, false], ['portrait', 390, 844, true], ['short', 640, 360, true],
];
await mkdir(output, { recursive: true });
const browser = await launchBrowser();
try {
  for (const [id, width, height, touch] of profiles) {
    const page = await browser.newPage({viewport: {width,height}, isMobile:touch, hasTouch:touch,
      reducedMotion: touch ? 'reduce' : 'no-preference'});
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(url.href, {waitUntil:'domcontentloaded'});
    await page.waitForFunction(() => window.solarAtlas?.snapshot().ready &&
      document.querySelector('#loading-screen').hidden, null, {timeout:90000});
    const hit = (target, options) => page.locator(target)[touch ? 'tap':'click'](options);
    const orbital = () => page.evaluate(() => {
      const { date, playing, selected } = window.solarAtlas.snapshot();
      return { date, playing, selected };
    });
    if ((await orbital()).playing) await hit('#play-toggle');
    const before = await orbital();
    await hit('#topbar-observatory');
    const entry = '#observatory-dialog [data-experiment="earth-eclipse"]';
    await hit(entry);
    const dialog = page.locator('#eclipse-2027');
    const sky = dialog.locator('.umbra-scene canvas');
    const slider = dialog.locator('#umbra-phase');
    const capture = async name => {
      await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
      await page.screenshot({ path:join(output, id+'-'+name+'.png') });
    };
    await sky.waitFor();
    await dialog.locator('.umbra-loading').waitFor({state:'hidden'});
    const issues = await dialog.evaluate(root => {
      const targets = [...root.querySelectorAll('.umbra-scene,.umbra-map,.umbra-actions,.umbra-credits,button')];
      return targets.filter(t => t.getClientRects().length).filter(t => {
        const b=t.getBoundingClientRect();
        return b.left < 0 || b.top < 0 || b.bottom > innerHeight || b.right > innerWidth ||
          t.clientWidth+2 < t.scrollWidth || (t.matches('button') && Math.min(b.width,b.height)<40);
      }).map(t => t.className || t.textContent);
    });
    assert.deepEqual(issues, []);
    assert.equal(await slider.inputValue(),'500');
    await capture('africa');
    // Require an actual dark disc and luminous outer corona, not just a label.
    const pixels = () => sky.evaluate(c => {
      const ctx = c.getContext('2d');
      const w=c.width,h=c.height,r=Math.min(w*.18,h*.198);
      const y=h*(.52-.00155*80.85);
      const brightness = (x,y) => {
        const [a,b,c] = ctx.getImageData(x,y,1,1).data;
        return (a+b+c)/3;
      };
      return { center:brightness(w/2,y), rim:brightness(w/2+1.1*r,y), upper:brightness(.12*w,.3*h) };
    });
    const dark = await pixels();
    assert.ok(dark.center < 32 && dark.rim > 145, JSON.stringify(dark));
    await slider.press('Home');
    assert.equal(await slider.inputValue(), '0');
    await capture('day');
    const day = await pixels();
    assert.ok(day.center > 215 && day.upper > dark.upper+45, JSON.stringify({day,dark}));
    // Scrub through both contacts without lifting the pointer. Tap the sky
    // as an independent alternative to the slider and the playback button.
    const b = await sky.boundingBox();
    const x = t => b.x + b.width*t;
    const y = b.y+b.height/2;
    const session = touch && await page.context().newCDPSession(page);
    const move = async (type, t) => {
      if (touch) {
        await session.send('Input.dispatchTouchEvent', { type, touchPoints: type.endsWith('End') ? [] : [{x:x(t),y}] });
      } else if (type === 'touchStart') {
        await page.mouse.move(x(t),y);
        await page.mouse.down();
      } else if (type === 'touchEnd') await page.mouse.up();
      else await page.mouse.move(x(t),y,{steps:3});
    };
    await move('touchStart', .08);
    for (const [name, at] of [['crescent',.235],['diamond',.389],['total',.501],['return',.79],['back',.5]]) {
      await move('touchMove', at);
      await page.waitForFunction(t => Math.abs(+document.querySelector('#umbra-phase').value-t*1000)<7, at);
      await capture(name);
    }
    await move('touchEnd');
    if (session) await session.detach();
    await hit('.umbra-scene canvas');
    assert.equal(await slider.inputValue(), '802');
    await hit('.umbra-stops button:first-child');
    assert.equal(await slider.inputValue(), '500');
    await capture('atlantic');
    await hit('.umbra-stops button:last-child');
    await capture('indian');
    await hit('#eclipse-2027 .optics-play');
    await page.waitForFunction(() => +document.querySelector('#umbra-phase').value > 35 &&
      +document.querySelector('#umbra-phase').value < 450);
    await hit('#eclipse-2027 .optics-play');
    const retained = await slider.inputValue();
    await hit('#eclipse-2027 .lab-more-toggle');
    assert.equal(await dialog.locator('[data-time]').textContent(), '11:40');
    await hit('#eclipse-2027 .lab-more-toggle');
    assert.equal(await slider.inputValue(), retained);
    await hit('#eclipse-2027 [data-zoom="in"]');
    await page.waitForFunction(() => document.querySelector('#eclipse-2027 [data-scale]').textContent !== '1×');
    await hit('#eclipse-2027 [data-zoom="reset"]');
    await hit('#eclipse-2027 [data-dismiss]');
    await page.locator(entry).waitFor();
    assert.deepEqual(await orbital(), before);
    await hit(entry);
    await sky.waitFor();
    assert.equal(await slider.inputValue(), '500');
    await hit('#eclipse-2027 .optics-play');
    await page.keyboard.press('Escape');
    await page.locator(entry).waitFor();
    await hit('.observatory-close');
    assert.deepEqual(await orbital(), before);
    assert.deepEqual(errors, []);
    console.log(id, 'Eclipse: local phases, scrub, maps, More and exit passed.');
    await page.close();
  }
} finally { await browser.close(); }
