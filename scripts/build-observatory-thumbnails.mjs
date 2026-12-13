import { strict as assert } from 'node:assert';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { launchBrowser } from './browser-launch.mjs';

// Run from the repository root against the local 8bb737b production preview.
// The recipes are based on that release's real, paused experiments, not the
// catalogue's own artwork. No new imagery, scene overrides or fabricated measurements.
// Review test-results/observatory-thumbs/contact.png before using --write.
const url = new URL('/solar-system/', process.env.ATLAS_URL || 'http://127.0.0.1:4173');
assert.ok(['127.0.0.1','localhost','[::1]'].includes(url.hostname));
const output = 'test-results/observatory-thumbs';
const dest = 'public/solar-system/observatory-thumbs';
await mkdir(output, { recursive:true });

const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width:1440, height:900 }, deviceScaleFactor:1 });
const errors = [];
page.on('pageerror', error => errors.push(error.message));
const el = selector => page.locator(selector);
const click = selector => el(selector).click();
const hide = selectors => page.addStyleTag({ content:selectors + ' {visibility:hidden !important}' });
const settle = () => page.evaluate(() => new Promise(resolve =>
  requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))));
const crop = (left, top, width, height) => ({left, top, width, height});
async function frame(left, top, width, height) {
  await settle();
  return page.screenshot({ clip:{x:left,y:top,width,height} });
}
// Read 2D layers without HTML controls or text panels. For comparisons, crop
// both frames identically so the native angular scale survives side by side.
async function canvas(selector, i = 0) {
  await settle();
  const encoded = await el(selector).nth(i).evaluate(c => c.toDataURL('image/png').split(',')[1]);
  return Buffer.from(encoded,'base64');
}
async function pair(selector, width, y) {
  const height = width * 9 / 8;
  const inputs = [];
  for (let i=0; i<2; i++) {
    const layer = sharp(await canvas(selector,i));
    const meta = await layer.metadata();
    const left = Math.round((meta.width-width)/2), top = Math.round(y*meta.height-height/2);
    inputs.push({ left:i*width, top:0, input:await layer.extract(crop(left,top,width,height)).png().toBuffer() });
  }
  return sharp({create:{width:2*width,height,channels:3,background:'#040811'}}).composite(inputs).png().toBuffer();
}

const recipes = {
  async cassini() {
    // E-21 south-pole view at closest approach. Keep the actual position dot,
    // SPICE track and schematic plumes; remove the craft name and data strip.
    await el('.e21-marker i').waitFor();
    await hide('.e21-desk,.e21-marker span,.e21-marker b');
    return frame(478,406,496,279);
  },
  async phobos() {
    // First site, eight seconds after 00:39:00 UTC. Recenter on the solar limb.
    await el('.pe-track input').fill('8');
    await click('[data-pe="focus"]');
    return frame(528,264,384,216);
  },
  async rings() {
    // UVIS profile and one virtual star through the Cassini Division.
    assert.equal(await el('.oc-fallback').isVisible(),false);
    await hide('.oc-head,.oc-angle,.oc-readout,.oc-stage::after');
    return frame(122,1,1184,666);
  },
  async samples() {
    // NASA/JPL-Caltech/MSSS PIA25738 WATSON, chart A. Use the actual fourth
    // tube tile reached via “上一支”, not a re-render of a landing site.
    for (let i=0; i<6; i++) await click('.tf-prev');
    const src = await el('.tf-photo img').evaluate(async i => { await i.decode(); return new URL(i.src).pathname; });
    assert.equal(src, '/solar-system/three-forks/watson-4.webp');
    return sharp(await readFile('public'+src)).extract(crop(20,34,384,216)).png().toBuffer();
  },
  async 'mars-loop'() {
    await click('.sl-magnify');
    await el('.sl-track input').fill('188');
    return sharp(await canvas('.sl-map canvas')).extract(crop(5,38,768,432)).png().toBuffer();
  },
  async jupiter() {
    // Mid-event, no callouts. These are rendered satellite and shadow discs.
    await el('.jupiter-lab[data-ready=true]').waitFor();
    if (await el('[data-jl=labels]').getAttribute('aria-pressed')==='true') await click('[data-jl=labels]');
    await el('.jupiter-lab input').fill('730');
    return frame(328,203,784,441);
  },
  async echo() {
    // Same elapsed time for both radio paths. In the compact graphic, omit
    // readouts and fit the two tracks into the card; distances, phases, pulse
    // positions and orbital thumbnails still come from the experiment.
    await el('#echo-time').fill('414');
    await page.addStyleTag({content: `
      #mars-echo .echo-sky {width:384px;height:216px; margin:auto; border:0}
      #mars-echo .echo-line {grid-template-columns:1fr; height:108px; padding:0 14px}
      #mars-echo :is(.echo-stops,.echo-epoch,.echo-readout){display:none}
      #mars-echo {--echo-earth:86px;--echo-end:64px}
    `});
    await settle();
    assert.deepEqual(await el('.echo-line').evaluateAll(lines=>lines.map(n=>n.dataset.phase)), ['outbound','returning']);
    return el('.echo-sky').screenshot();
  },
  async 'earth-eclipse'() {
    // GSFC forecast band, focused on the 10:00 UT sample.
    await el('.umbra-loading').waitFor({ state:'hidden' });

    await hide('.umbra-tools,.umbra-map figcaption');
    const globe = await el('.umbra-map canvas').boundingBox();
    return frame(Math.round(globe.x) + 4, Math.round(globe.y) + 72, 560, 315);
  },
  venus: () => pair('.sl-venus canvas', 216, .49),
  analemma: () => pair('.sl-sun canvas', 384, .52),
};
const cards = [];
try {
  await page.goto(url.href);
  await page.waitForFunction(() => window.solarAtlas?.snapshot().ready && document.querySelector('#loading-screen').hidden, null, { timeout:90000 });
  await click('#topbar-observatory');
  for (const [id, recipe] of Object.entries(recipes)) {
    await click('[data-experiment="'+id+'"]');
    await el('#observatory-dialog').waitFor({state:'hidden'});
    await el('dialog[open], [role="dialog"][aria-modal="true"]').first().waitFor();
    await page.waitForLoadState('networkidle');
    await settle();
    const screenshot = await recipe();
    const data = await sharp(screenshot).resize(384,216,{ fit:'inside', withoutEnlargement:true }).webp({ quality:89, effort:6, smartSubsample:true }).toBuffer();
    const {width,height,hasAlpha} = await sharp(data).metadata();
    assert.equal(hasAlpha, false, id + ' has transparent edges');
    assert.deepEqual([width,height],[384,216],id);
    const {entropy} = await sharp(data).stats();
    assert.ok(entropy>1 && data.length < 32000, id + ' blank or too big');
    await writeFile(join(output,id+'.webp'),data);
    console.log(id,data.length);
    cards.push({ id, data });
    await page.keyboard.press('Escape');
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
