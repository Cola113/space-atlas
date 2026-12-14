import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { PNG } from 'pngjs';
import { launchBrowser } from './browser-launch.mjs';

const url = new URL('/black-hole/',process.env.ATLAS_URL || 'http://127.0.0.1:3000');
const out = 'test-results/black-hole-sky';
await mkdir(out,{recursive:true});
const report = [];
const browser = await launchBrowser(process.env.ATLAS_SOFTWARE_RENDERER ? {
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader'],
} : {});
const screens = [['desktop',1440,900],['phone',390,844],['compact',640,360]];

function difference(a,b,region) {
  let n = 0, sum = 0, overEight = 0;
  for (let y=0; y<a.height; y++) for (let x=0; x<a.width; x++) {
    if (!region(x/a.width,y/a.height)) continue;
    const i = 4*(x+y*a.width);
    const delta = Math.max(...[0,1,2].map(k => Math.abs(a.data[i+k]-b.data[i+k])));
    n++; sum += delta;
    if (delta>8) overEight++;
  }
  return {mean:sum/n,changed:overEight/n};
}

try {
  for (const [name,width,height] of screens) {
    const touch = name!=='desktop';
    const page = await browser.newPage({viewport:{width,height},reducedMotion:'reduce',hasTouch:touch});
    const errors = [];
    page.on('pageerror',error=>errors.push(error.message));
    page.on('console',m=>{ if(m.type()==='error') errors.push(m.text()); });
    const state = () => page.evaluate(()=>window.observatory.getState());
    const tap = id => touch ? page.locator('#'+id).tap() : page.locator('#'+id).click();
    const wait = () => page.waitForFunction(()=>window.observatory?.getState().idle && document.querySelector('#loading').hidden);
    const render = async (t,label) => {
      const data = await page.evaluate(options=>window.observatory.renderAt(options).dataUrl,
        {time:t,width,height,quality:'high'});
      const raw = Buffer.from(data.split(',')[1],'base64');
      if (label) await writeFile(`${out}/${name}-${label}.png`,raw);
      return PNG.sync.read(raw);
    };
    try {
      await page.goto(url.href); await wait();
      assert.ok((await state()).paused,'Respect reduced motion on entry');
      await page.evaluate(()=>{
        const api=window.observatory;
        api.setView('overview',true); api.setTime(0);
      });
      await wait();
      const before = await state();
      assert.equal(before.cruise,false);
      assert.ok(before.sky.moving);
      await page.screenshot({path:`${out}/${name}-start.png`});
      await tap('settings-button');
      const select = page.locator('#sky-motion');
      await select.scrollIntoViewIfNeeded();
      const box = await select.boundingBox();
      assert.ok(box.height>=44 && box.x>=0 && box.x+box.width<=width);
      assert.equal(await select.inputValue(),'drift');
      await page.screenshot({path:`${out}/${name}-settings.png`});
      // Exclude light scattered from the independently moving disk.
      await page.locator('#bloom').evaluate(el=>{
        el.value='0'; el.dispatchEvent(new Event('input',{bubbles:true}));
      });
      await wait();
      const edge = (x,y) => y<.12 || y>.9;
      const disk = (x,y) => y>.49 && y<.56 && x>.08 && x<.92;
      const shadow = (x,y) => Math.abs(x-.5)<.009 && Math.abs(y-.48)<.009;
      const zero = await render(0), moved = await render(1.5,'drift');
      const skyChange = difference(zero,moved,edge);
      assert.ok(skyChange.mean>1 && skyChange.changed>.03,JSON.stringify(skyChange));
      assert.deepEqual((await render(0)).data,zero.data,'Seeking must not change the sky seed');
      const wrap = difference(await render(119.99),await render(120.01),edge);
      assert.ok(wrap.mean<skyChange.mean*.27,JSON.stringify(wrap));
      await select.selectOption('fixed'); await wait();
      const held = await render(1.5,'fixed');
      const skyStill = difference(zero,held,edge),diskChange = difference(zero,held,disk);
      const leakage = difference(moved,held,shadow);
      assert.ok(skyStill.mean<.04,JSON.stringify(skyStill));
      assert.ok(diskChange.mean>3,JSON.stringify(diskChange));
      assert.equal(leakage.changed,0);
      await page.evaluate(()=>window.observatory.setTime(9)); await wait();
      const lastFixed = await render(9);
      assert.deepEqual((await state()).sky,{moving:false,seconds:0});
      await select.selectOption('drift'); await wait();
      assert.deepEqual((await render(9)).data,lastFixed.data,'Resuming the sky must not jump ahead');
      await tap('close-settings');
      await tap('pause-button');
      await page.waitForFunction(()=>window.observatory.getState().sky.seconds>.33);
      await tap('pause-button'); await wait();
      const paused = await state();
      assert.ok(paused.sky.seconds>.33 && paused.paused);
      assert.deepEqual(paused.camera,before.camera);
      await page.reload(); await wait();
      const restored = await state();
      assert.ok(Math.abs(restored.sky.seconds-paused.sky.seconds)<1e-6);
      assert.deepEqual(restored.shaderErrors,[]);
      assert.deepEqual(errors,[]);
      const item = {name,skyChange,skyStill,diskChange,wrap,leakage,pausedAt:paused.sky.seconds};
      report.push(item);
      console.log(JSON.stringify(item));
    } finally {await page.close();}
  }
  await writeFile(out+'/report.json',JSON.stringify(report,null,2));
} finally { await browser.close(); }
