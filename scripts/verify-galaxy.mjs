import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import sharp from 'sharp';
import { launchBrowser } from './browser-launch.mjs';

const base = process.env.ATLAS_URL || 'http://127.0.0.1:4286';
const dir = 'test-results/galaxy/';
await mkdir(dir, { recursive: true });
const browser = await launchBrowser();
const errors = [];
try {
  for (const [name,width,height] of [['desktop',1366,850],['phone',390,844],['short',640,360],['narrow',320,568]]) {
    const touch = name !== 'desktop';
    const page = await browser.newPage({ viewport: {width,height}, isMobile: touch, hasTouch: touch,
      deviceScaleFactor: touch ? 2 : 1, reducedMotion: touch ? 'reduce' : 'no-preference' });
    page.setDefaultTimeout(12000);
    page.on('pageerror', err => errors.push(err.message));
    page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text().slice(0,350)); });
    await page.goto(base + '/solar-system/', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.solarAtlas?.snapshot().ready, null, {timeout:60000});
    await page.waitForTimeout(850);
    const state = () => page.evaluate(() => {
      const {date,selected,playing,speed,camera} = window.solarAtlas.snapshot();
      return {date,selected,playing,speed,camera};
    });
    const dialog = page.locator('.galaxy-roam');
    const snap = async view => {
      await page.waitForTimeout(170);
      const shot = await page.screenshot({path:dir+name+'-'+view+'.png',scale:'css'});
      const pixels = await sharp(shot).resize(120,80).removeAlpha().raw().toBuffer();
      assert.ok(pixels.filter(c=>c>32).length > 250, 'blank frame');
      assert.deepEqual(await dialog.locator('button:visible, input:visible').evaluateAll(els => els.filter(el => {
        const b = el.getBoundingClientRect();
        return b.left < -1 || b.top < -1 || b.right > innerWidth+1 || b.bottom > innerHeight+1;
      }).map(el => el.textContent)), []);
    };
    if (touch) {
      await page.locator('#display-settings summary').tap();
      await page.locator('#galaxy-open').tap();
    } else await page.keyboard.press('g');
    await dialog.locator('.gr-scale').waitFor();
    const before = await state();
    await snap('disk');
    for (const target of ['太阳','银心']) {
      await dialog.locator('.gr-markers button:visible').filter({hasText:target}).first().waitFor({ timeout: 2000 });
    }
    const toggle = dialog.locator('[data-clean]');
    if (touch) await toggle.tap();
    else await page.keyboard.press('h');
    await dialog.locator('.gr-readout').waitFor({state:'hidden'});
    await snap('clean');
    const sample = await dialog.locator('canvas').screenshot();
    const data = await sharp(sample).resize(144,96).removeAlpha().raw().toBuffer();
    assert.ok(data.filter(c => c > 35).length > 200);
    // Measure the unobstructed disk, not the brightness of overlay labels.
    const pixels = await sharp(sample).resize(360,240).removeAlpha().raw().toBuffer();
    let lit = 0, clipped = 0;
    for (let i=0; i<pixels.length; i+=3) {
      if (pixels[i+1] > 38) lit++;
      if (Math.min(pixels[i],pixels[i+1],pixels[i+2]) > 248) clipped++;
    }
    assert.ok(lit > 1450 && clipped < .02 * lit, name + ' disk too faint or overexposed');
    if (touch) await toggle.tap();
    else await page.keyboard.press('Escape');
    await dialog.locator('.gr-readout').waitFor();
    for (const view of ['arm','bubble','near']) {
      await dialog.locator('[data-view='+view+']').click();
      await dialog.locator('[data-view='+view+'][aria-pressed=true]').waitFor();
      if (!touch) await page.waitForTimeout(850);
      await snap(view);
    }
    const search = async query => {
      await dialog.locator('input').fill(query);
      await dialog.locator('.gr-results button').first().click();
    };
    await search('天狼星');
    assert.equal(await dialog.locator('h2').textContent(),'天狼星');
    await dialog.locator('[data-measure]').click();
    await search('HIP 91262');
    assert.match(await dialog.locator('.gr-distance').textContent(), /天狼星 → 织女星.*光年/);
    if (!touch) await page.waitForTimeout(1600);
    await snap('measure');
    await dialog.locator('[data-measure]').click();
    await search('TRAPPIST-1');
    await dialog.locator('.gr-actions a').waitFor();
    await snap('portal');
    if (!touch) {
      await page.waitForTimeout(1800);
      const old = await dialog.locator('canvas').screenshot();
      await page.keyboard.down('w');
      await page.waitForTimeout(450);
      await page.keyboard.up('w');
      assert.ok(!old.equals(await dialog.locator('canvas').screenshot()), 'flight did not move');
    }
    assert.deepEqual(await state(),before);
    await dialog.locator('[data-return]').click();
    await dialog.waitFor({state:'detached'});
    const after = await state();
    assert.deepEqual({...after,date:before.date},before);
    if (!touch) {
      await page.mouse.move(width/2,height/2);
      for (let i=0;i<12;i++) { await page.mouse.wheel(0,700); await page.waitForTimeout(100); }
      await page.locator('.galactic-explore').click();
      await dialog.locator('[data-view=near][aria-pressed=true]').waitFor();
      await page.keyboard.press('Escape');
      await dialog.waitFor({state:'detached'});
      await page.keyboard.press('/');
      await page.locator('.palette-input').fill('银河系');
      await page.locator('.palette-item').filter({hasText:'银河系三维漫游'}).click();
      await dialog.locator('[data-view=disk][aria-pressed=true]').waitFor();
      await dialog.locator('[data-help]').click();
      await dialog.locator('aside').waitFor();
      await page.keyboard.press('Escape');
      await dialog.locator('aside').waitFor({state:'hidden'});
      await page.keyboard.press('Escape');
      await dialog.waitFor({state:'detached'});
    }
    if (name === 'desktop') {
      await page.goto(base + '/solar-system/?galaxy=1', {waitUntil:'domcontentloaded'});
      await dialog.locator('[data-view=disk][aria-pressed=true]').waitFor({timeout:60000});
      await page.keyboard.press('h');
      const move = async dy => {
        await page.mouse.move(800,400);
        await page.mouse.down();
        await page.mouse.move(800,400+dy,{steps:5});
        await page.mouse.up();
      };
      await move(-159);
      await snap('edge');
      await move(339);
      await snap('face');
      const edge = await sharp(dir+name+'-edge.png').resize(144,96).removeAlpha().raw().toBuffer();
      const face = await sharp(dir+name+'-face.png').resize(144,96).removeAlpha().raw().toBuffer();
      assert.ok(edge.filter(c=>c>35).length > 300);
      assert.ok(face.filter(c=>c>35).length > 2*edge.filter(c=>c>35).length);
      await page.keyboard.press('h');
      await page.keyboard.press('Escape');
      await dialog.waitFor({state:'detached'});
    }
    console.log(name,'passed');
    await page.close();
  }
  assert.deepEqual(errors,[]);
} finally {
  if(errors.length) console.warn(errors);
  await browser.close();
}
