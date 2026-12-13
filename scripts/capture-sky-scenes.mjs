// Capture the updated long-lens, signal and comparison scenes. Do not run against the previous production
// release: scripts/build-observatory-thumbnails.mjs documents the older cards.
// Local preview, 1440x900@1. Review both contact sheets before adding --write.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { launchBrowser } from './browser-launch.mjs';

const url = new URL('/solar-system/', process.env.ATLAS_URL || 'http://127.0.0.1:4173');
assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname));
const out = 'test-results/sky-scenes';
await mkdir(out, { recursive: true });
const browser = await launchBrowser();
const cards = [];
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const el = selector => page.locator(selector);
  const settle = () => page.evaluate(() => new Promise(resolve =>
    requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))));
  const canvas = async selector => {
    const data = await el(selector).evaluate(x => x.toDataURL().split(',')[1]);
    return Buffer.from(data, 'base64');
  };
  async function paired(selectors, zoom = 1) {
    const panels = [];
    for (const selector of selectors) {
      const view = await canvas(selector);
      const {width, height} = await sharp(view).metadata();
      const size = Math.floor(Math.min(width/8, height/9)/zoom);
      const crop = { width:8*size, height:9*size,
        left:Math.floor((width-8*size)/2), top:Math.floor((height-9*size)/2) };
      const input = await sharp(view).extract(crop).resize(384,432,{withoutEnlargement:true}).png().toBuffer();
      panels.push({ input, left:panels.length*384, top:0 });
    }
    return sharp({create:{width:768,height:432,background:'#040914',channels:3}}).composite(panels).png().toBuffer();
  }
  const shots = {
    async 'earth-eclipse'() {
      // The first observer (North Africa), just before totality. Local
      // contact geometry, not the independently tabulated GSFC map layer.
      await el('.umbra-scene canvas[data-plates="ready"]').waitFor();
      await el('.umbra-loading').waitFor({ state: 'hidden' });
      await el('#umbra-phase').fill('389');
      await el('#eclipse-2027[data-local-phase="389"]').waitFor();
      await settle();
      return canvas('.umbra-scene canvas');
    },
    async echo() {
      // First date. Nonlinear time ruler set to 808 / 1000; the lunar
      // message is home and the Martian one is returning. Same clock, no
      // common pixel distance. Hide words only, keeping the antenna and signals.
      await el('.echo-stage[data-ready="true"]').waitFor();
      await el('#echo-scrub').fill('808');
      await el('[data-world="moon"][data-phase="returned"]').waitFor();
      await el('[data-world="mars"][data-phase="returning"]').waitFor();
      await page.addStyleTag({ content: '.echo-state,.echo-transmit > span {visibility:hidden!important}' });
      await settle();
      return el('.echo-stage').screenshot({ animations: 'disabled' });
    },
    async analemma() {
      // Two fixed local-noon exposures spanning a year at each site.
      // Preserve the same crop/scale; the foreground strips are illustrative.
      for (const id of ['earth', 'mars']) await el('[data-sky="' + id + '"][data-landscape="ready"]').waitFor();
      await el('.sl-track input').fill('668');
      assert.equal(await el('#sl-clock').inputValue(), '720');
      await settle();
      return paired(['[data-sky="earth"] canvas', '[data-sky="mars"] canvas']);
    },
    async phobos() {
      await el('.phobos-eclipse[data-ready="true"]').waitFor();
      await el('.pe-pair[data-texture="ready"]').waitFor();
      await el('.pe-track input').fill('8');
      await settle();
      return paired(['.pe-window:first-child canvas', '.pe-window:last-child canvas'], 1.25);
    },
    async venus() {
      await el('[data-disc="A"][data-maps="ready"]').waitFor();
      await el('#sky-lab-dialog[data-clouds="ready"]').waitFor();
      await el('.sl-v-save').click();
      await el('[data-compare="true"]').waitFor();
      assert.deepEqual(await el('.sl-venus time').allTextContents(), ['2025.02.20', '2024.10.15']);
      await settle();
      // Earlier date first. Preserve the common angular scale.
      return paired(['[data-disc="B"] canvas','[data-disc="A"] canvas']);
    },
  };
  await page.goto(url.href, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.solarAtlas?.snapshot().ready && document.getElementById('loading-screen').hidden,
    null, { timeout: 90000 });
  await el('#topbar-observatory').click();
  for (const [id, shot] of Object.entries(shots)) {
    await el('#observatory-dialog [data-experiment="' + id + '"]').click();
    await el('#observatory-dialog').waitFor({ state: 'hidden' });
    await page.click('.ob-tools');
    const frame = await shot();
    const data = await sharp(frame).resize(384, 216, { fit: 'cover', withoutEnlargement: true })
      .webp({ quality: 89, effort: 6, smartSubsample: true }).toBuffer();
    const { width, height, hasAlpha } = await sharp(data).metadata();
    assert.deepEqual([width, height, hasAlpha], [384, 216, false]);
    assert.ok(data.length < 32000 && (await sharp(data).stats()).entropy > 1);
    cards.push({ id, data });
    await writeFile(join(out, id + '.webp'), data);
    console.log(id, data.length);
    await page.keyboard.press('Escape');
    await page.click('.ob-exit');
    await el('#observatory-dialog').waitFor();
  }
  assert.deepEqual(errors, []);
} finally { await browser.close(); }

for (const width of [384, 128]) {
  const height = width * 9 / 16;
  const tiles = await Promise.all(cards.map(async ({ data }, i) => ({
    input: await sharp(data).resize(width, height).png().toBuffer(), left: i * width, top: 0,
  })));
  await sharp({ create: { width: cards.length * width, height, channels: 3, background: '#111621' } })
    .composite(tiles).png().toFile(join(out, 'strip-' + width + '.png'));
}
if (process.argv.includes('--write')) {
  for (const { id, data } of cards) await writeFile('public/solar-system/observatory-thumbs/' + id + '.webp', data);
}
