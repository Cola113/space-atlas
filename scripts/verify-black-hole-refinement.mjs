import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { PNG } from 'pngjs';
import { launchBrowser } from './browser-launch.mjs';

const url = new URL('/black-hole/', process.env.ATLAS_URL || 'http://127.0.0.1:5191');
const out = 'test-results/black-hole-refinement';
await mkdir(out, {recursive:true});
const browser = await launchBrowser();
const report = [];
const cases = [['desktop',1440,900],['phone',390,844],['compact',640,360],['narrow',320,660]];

// Look for the upper image, separate from the lower (secondary) image.
function selectedArea(buffer) {
  const {width, height, data} = PNG.sync.read(buffer);
  let count = 0, sx = 0, sy = 0;
  for (let y = Math.floor(.12 * height); y < .49 * height; y++) {
    for (let x = Math.floor(.13 * width); x < .87 * width; x++) {
      const i = (y * width + x) * 4;
      if (data[i+1] > 145 && data[i+2] > 140 && data[i] + 60 < data[i+1]) {
        count++; sx+=x; sy+=y;
      }
    }
  }
  return {count,x:sx/count/width,y:sy/count/height};
}

async function flowCheck(page, camera) {
  const frames = await page.evaluate(camera => [0, 24, 47.999, 48.001, 0].map(time => {
    const {hash,dataUrl} = window.observatory.renderAt({width:800,height:500,time,camera,quality:'high',spin:0});
    return {hash,dataUrl};
  }),camera);
  const images = frames.map(({dataUrl}) => PNG.sync.read(Buffer.from(dataUrl.split(',')[1], 'base64')).data);
  const change = (a,b) => {
    let sum = 0, count = 0;
    for (let y = 126; y < 345; y++) for (let x = 60; x < 740; x++) {
      const i = (y * 800 + x) * 4;
      for (let c = i; c < i+3; c++) {sum += Math.abs(images[a][c]-images[b][c]); count++;}
    }
    return sum/count;
  };
  const after24 = change(0,1), acrossWrap = change(2,3);
  assert.equal(frames[0].hash,frames[4].hash,'time scrubbing must be deterministic');
  assert.ok(after24 > 5 && acrossWrap < after24*.18, JSON.stringify({after24,acrossWrap}));
  return {after24,acrossWrap};
}

try {
  for (const [name,width,height] of cases) {
    const touch = name !== 'desktop';
    const page = await browser.newPage({viewport:{width,height},deviceScaleFactor:touch?2:1,hasTouch:touch});
    const cdp = touch ? await page.context().newCDPSession(page) : null;
    const finger = (type,x,y) => cdp.send('Input.dispatchTouchEvent',{
      type,touchPoints:type==='touchEnd'?[]:[{x,y,id:1}],
    });
    const errors = [];
    page.on('pageerror', error=>errors.push(error.message));
    const state = () => page.evaluate(()=>window.observatory.getState());
    const idle = () => page.waitForFunction(()=>window.observatory.getState().idle);
    const shot = label => page.screenshot({path:`${out}/${name}-${label}.png`});
    const hit = async id => {
      const control = page.locator('#'+id);
      const box = await control.boundingBox();
      assert.ok(box && box.width>=43.9 && box.height>=43.9 && box.x>=0 && box.x+box.width<=width+.1,
        `${name} ${id} ${JSON.stringify(box)}`);
      if (touch) await control.tap();
      else await control.click();
    };
    try {
      await page.goto(url.href,{waitUntil:'domcontentloaded'});
      await page.waitForFunction(()=>window.observatory?.getState().ready && document.querySelector('#loading').hidden);
      await page.evaluate(()=>{
        const o=window.observatory;
        o.setView('overview',true); o.setPaused(true); o.setTime(0);
      });
      await idle();
      const start = await state();
      await shot('overview');
      const flow = touch ? undefined : await flowCheck(page,start.camera);
      const x=width/2, y=height*(.5 - 5.3/start.camera.radius);
      if (touch) await page.touchscreen.tap(x,y);
      else await page.mouse.click(x,y);
      await idle();
      const selected = await state();
      assert.equal(selected.sector?.structure,'disk',`${name}: expected an equatorial hit`);
      assert.match(await page.locator('#sector-label').innerText(),/后方/);
      const arc = selectedArea(await shot('arc'));
      assert.ok(arc.count>28 && Math.abs(arc.x-.5)<.06 && Math.abs(arc.y-y/height)<.045, JSON.stringify(arc));
      await hit('reveal-sector');
      await idle();
      const top = selectedArea(await shot('top'));
      const next = await state();
      assert.equal(next.sector.radius,selected.sector.radius);
      assert.equal(next.sector.angle,selected.sector.angle);
      assert.ok(top.count>100 && next.camera.polar<.3 && Math.abs(top.x-.5)<.06,
        `${name} top: ${JSON.stringify(top)}`);
      await hit('reveal-sector');
      await idle();
      const restored = await state();
      for (const key of ['radius','polar','azimuth']) assert.ok(Math.abs(start.camera[key]-restored.camera[key])<1e-6);
      await hit('clear-sector');
      await idle();
      assert.equal((await state()).sector,null);
      await hit('spin-button');
      const slider = page.locator('#quick-spin');
      await slider.focus();
      await page.keyboard.press('End');
      await idle();
      assert.equal((await state()).appearance.spin,.998);
      await shot('spin');
      const hold = await page.locator('#spin-compare').boundingBox();
      if (touch) await finger('touchStart',hold.x+hold.width/2,hold.y+hold.height/2);
      else {
        await page.mouse.move(hold.x+hold.width/2,hold.y+hold.height/2);
        await page.mouse.down();
      }
      await idle();
      const held = await state();
      assert.equal(held.displaySpin,0);
      assert.equal(held.appearance.spin,.998);
      await shot('compare');
      if (touch) await finger('touchEnd');
      else {await page.mouse.move(3,3); await page.mouse.up();}
      await idle();
      const released=await state();
      assert.equal(released.displaySpin,.998);
      assert.equal(released.time,held.time);
      assert.deepEqual(released.camera,held.camera);
      await hit('close-spin');
      await hit('probe-button');
      await hit('hide-probe');
      assert.equal((await state()).probe.enabled,true);
      await shot('probe');
      await hit('probe-button');
      await hit('close-probe');
      assert.equal((await state()).probe.enabled,false);
      if(touch) {
        await hit('settings-button');
        const range=page.locator('#spin');
        await range.scrollIntoViewIfNeeded();
        const box=await range.boundingBox();
        await finger('touchStart',box.x+box.width*.8,box.y+22);
        for (const t of [.75,.67,.61,.53]) await finger('touchMove',box.x+box.width*t,box.y+22);
        await idle();
        assert.ok(await page.locator('#spin-meter').isVisible());
        const spin = (await state()).appearance.spin;
        assert.ok(spin>.48 && spin<.58,`${name} touch spin: ${spin}`);
        await shot('peek');
        await finger('touchEnd');
        assert.ok(await page.locator('#spin-meter').isHidden());
        await hit('close-settings');
      }
      assert.deepEqual(errors,[]);
      assert.deepEqual((await state()).shaderErrors,[]);
      report.push({name,arc,top,flow,spin:released.displaySpin,gpu:start.capabilities.gpu,errors});
      console.log(name,'passed',JSON.stringify({arc,top,flow}));
    } catch(error) {
      await shot('failed');
      throw error;
    } finally { await page.close(); }
  }
  await writeFile(`${out}/report.json`,JSON.stringify(report,null,2));
} finally { await browser.close(); }
