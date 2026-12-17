import { strict as assert } from 'node:assert';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { launchBrowser } from './browser-launch.mjs';

// Capture the actual full-screen shots with the interface hidden.
// Review test-results/observatory-thumbs/contact.png before using --write.
const url = new URL('/solar-system/', process.env.ATLAS_URL || 'http://127.0.0.1:4173');
assert.ok(['127.0.0.1','localhost','[::1]'].includes(url.hostname));
const output = 'test-results/observatory-thumbs';
const dest = 'public/solar-system/observatory-thumbs';
await mkdir(output, { recursive:true });

const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width:1440, height:810 }, deviceScaleFactor:1 });
const errors = [];
page.on('pageerror', error => errors.push(error.message));
const el = selector => page.locator(selector);
const click = selector => el(selector).click();
const recipes = {
  echo:1560, 'mars-loop':1280, analemma:1000,
  'lunar-libration':550, 'gravity-assist':1320, 'laplace-resonance':310,
  'earth-seasons':1000, 'horseshoe-orbit':290, 'lagrange-jwst':1800, 'kepler-area':1340,
};
const cards = [];
try {
  await page.goto(url.href);
  await page.waitForFunction(() => window.solarAtlas?.snapshot().ready && document.querySelector('#loading-screen').hidden, null, { timeout:90000 });
  await click('#topbar-observatory');
  for (const [id, position] of Object.entries(recipes)) {
    await click('[data-experiment="'+id+'"]');
    await el('#observatory-dialog').waitFor({state:'hidden'});
    await el('#atlas-observation[data-ready="true"]').waitFor();
    await page.waitForLoadState('networkidle');
    await el('#atlas-observation input').fill(String(position));
    await el('#atlas-observation[data-position="'+position+'"]').waitFor();
    if (id === 'gravity-assist') {
      await click('.ob-switch');
      await el('#atlas-observation[data-choice="1"]').waitFor();
    }
    await click('.ob-clean');
    if (await el('#atlas-observation[data-spatial]').count()) {
      await page.mouse.move(720,405);
      const zoom = {'lunar-libration':-354,'gravity-assist':-374,'earth-seasons':-454,
        'lagrange-jwst':-343,'kepler-area':-272,'laplace-resonance':-312,'horseshoe-orbit':-321};
      await page.mouse.wheel(0,zoom[id]);
      await page.waitForTimeout(160);
    }
    const screenshot = await page.screenshot({animations:'disabled'});
    const data = await sharp(screenshot).resize(384,216,{ fit:'inside', withoutEnlargement:true }).webp({ quality:89, effort:6, smartSubsample:true }).toBuffer();
    const {width,height,hasAlpha} = await sharp(data).metadata();
    assert.equal(hasAlpha, false, id + ' has transparent edges');
    assert.deepEqual([width,height],[384,216],id);
    const {entropy} = await sharp(data).stats();
    assert.ok(entropy>1 && data.length < 32000, id + ' blank or too big');
    await writeFile(join(output,id+'.webp'),data);
    console.log(id,data.length);
    cards.push({ id, data });
    await click('.ob-screen');
    await click('.ob-exit');
    await el('#observatory-dialog').waitFor();
  }
  assert.deepEqual(errors,[]);
} finally { await browser.close(); }
for (const [name, width, columns] of [['contact',384,2],['small',128,5]]) {
  const height=width*9/16, gap=8;
  const images=await Promise.all(cards.map(async ({data},i)=>({
    left:gap+(i%columns)*(width+gap), top:gap+Math.floor(i/columns)*(height+gap),
    input:await sharp(data).resize(width,height).png().toBuffer(),
  })));
  await sharp({ create: { width:columns*(width+gap)+gap, height:Math.ceil(images.length/columns)*(height+gap)+gap, channels:3,background:'#090d13' } })
    .composite(images).png().toFile(join(output,name+'.png'));
}
if (process.argv.includes('--write')) {
  await mkdir(dest, { recursive:true });
  for (const {id,data} of cards) await writeFile(join(dest,id+'.webp'),data);
}
