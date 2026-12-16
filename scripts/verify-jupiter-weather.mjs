import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { launchBrowser } from './browser-launch.mjs';

const base = process.env.ATLAS_URL || 'http://127.0.0.1:5191';
const output = new URL('../test-results/jupiter-weather/', import.meta.url);
await mkdir(output, {recursive:true});
const browser = await launchBrowser();
const report = [];
try {
  for (const [name,width,height,motion] of [
    ['desktop',1440,900,'no-preference'],['phone',390,844,'reduce'],['short',800,450,'reduce'],
  ]) {
    const page = await browser.newPage({viewport:{width,height},reducedMotion:motion,hasTouch:name==='phone'});
    const errors = [];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',e=>{if(e.type()==='error')errors.push(e.text().slice(0,1000))});
    await page.addInitScript(()=>sessionStorage.setItem('space-atlas:scene:solar-system',JSON.stringify({
      version:1,value:{selected:'jupiter',playing:false,followRotation:false,date:Date.UTC(2026,11,14,4),
        speed:500,speedUnit:'realtime',activityRate:4,dynamics:true,shadows:true},
    })));
    const state = () => page.evaluate(()=>window.solarAtlas.snapshot());
    const weather = s=>s.dynamics.bodies.find(b=>b.id==='jupiter').weather;
    const settle = () => page.waitForFunction(()=>{
      const s=window.solarAtlas?.snapshot(),j=s?.dynamics.bodies.find(b=>b.id==='jupiter')?.weather;
      return s?.ready && !s.flight && !s.ephemeris.blocked && document.getElementById('loading-screen').hidden
        && s.bodies.find(b=>b.id==='jupiter').detailReady && j?.northPoleReady && j?.southPoleReady;
    },null,{timeout:60000});
    const capture = async suffix=>{
      await page.mouse.move(0,0);
      await page.screenshot({path:fileURLToPath(new URL(name+'-'+suffix+'.png',output))});
    };
    const pixels = async()=>sharp(await page.locator('canvas').first().screenshot()).resize(240,160,{fit:'fill'}).greyscale().raw().toBuffer();
    const delta = (a,b)=>a.reduce((sum,x,i)=>sum+Math.abs(x-b[i]),0)/a.length;
    await page.goto(base+'/solar-system/');
    await settle();
    for (const side of ['north','south']) {
      const id=side+'-polar-cyclones';
      await page.locator('#observation-settings summary').click();
      await page.locator('#landmark-select').selectOption(id);
      await page.locator('#observation-settings[open]').waitFor({ state: 'hidden' });
      await settle();
      await page.waitForTimeout(400);
      await capture(side+'-info');
      const selected=await state();
      assert.equal(selected.landmarks.active,id);
      assert.ok(selected.landmarks.markers.find(m=>m.id===id)?.visible,'active marker is hidden');
      const marker=page.locator('[data-landmark="'+id+'"] .landmark-name');
      await marker.click({trial:true,timeout:4000});
      const bounds=await marker.boundingBox();
      assert.ok(bounds.x>=0 && bounds.y>=0 && bounds.x+bounds.width<=width && bounds.y+bounds.height<=height);
      await page.locator('#landmark-brief-close').click();
      await page.waitForTimeout(350);
      const a=await pixels();
      assert.ok(a.some(x=>x>40),'blank planet');
      await page.locator('#play-toggle').click();
      await page.waitForFunction(t=>window.solarAtlas.snapshot().dynamics.bodies.find(b=>b.id==='jupiter').weather.time>t+4,weather(selected).time);
      await page.locator('#play-toggle').click();
      await settle();
      await page.waitForTimeout(320);
      const frozen=await state();
      await capture(side);
      const b=await pixels();
      await page.waitForTimeout(400);
      const c=await pixels();
      assert.equal(frozen.landmarks.active,id);
      assert.deepEqual(weather(frozen),weather(await state()));
      const item={name,side,moving:delta(a,b),paused:delta(b,c),time:weather(frozen).time};
      console.log(item);
      report.push(item);
      assert.ok(item.moving>.05 && item.paused<.02,'motion or pause failed');
      for (const enabled of [false,true]) {
        await page.locator('#display-settings summary').click();
        await page.locator('#activity-toggle').click();
        await page.keyboard.press('Escape');
        await page.waitForFunction(on=>window.solarAtlas.snapshot().dynamics.enabled===on,enabled);
        const current=await state();
        const attitude=s=>s.bodies.find(body=>body.id==='jupiter').physicalOrientation;
        assert.deepEqual(attitude(current),attitude(frozen));
        assert.equal(current.date,frozen.date);
        assert.equal(current.landmarks.active,id);
        assert.equal(weather(current).time,weather(frozen).time);
      }
      await page.locator('#surface-button').click();
      await settle();
      assert.equal((await state()).landmarks.active,null);
    }
    await capture('return');
    assert.deepEqual(errors,[]);
    await page.close();
  }
  await writeFile(new URL('views.json',output),JSON.stringify(report,null,2));
} finally {
  await browser.close();
}
