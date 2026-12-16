import { chromium } from 'playwright';
import sharp from 'sharp';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';

const origin = process.env.ATLAS_URL || 'http://127.0.0.1:53183';
const output = 'test-results/frontier';
await mkdir(output, { recursive: true });
const browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL || 'msedge'});
const errors=[];
try {
  for (const [name,width,height] of [['wide',1440,900],['phone',390,844],['short',844,390]]) {
    if (process.env.VIEW && process.env.VIEW !== name) continue;
    const page=await browser.newPage({viewport:{width,height},hasTouch:name!=='wide',isMobile:name!=='wide'});
    page.setDefaultTimeout(30000);
    page.on('pageerror',e=>{errors.push(String(e));console.log('pageerror',e.stack||String(e))});
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text());if (['warning','error'].includes(m.type())) console.log(m.text().slice(0,1400))});
    page.on('response',r=>{if(r.status()>=400) errors.push(r.status()+' '+r.url())});
    const snap=()=>page.evaluate(()=>window.solarAtlas.snapshot());
    const wait=()=>page.waitForFunction(()=>{const s=window.solarAtlas?.snapshot();return s?.ready&&!s.flight&&!s.ephemeris.blocked&&document.querySelector('#loading-screen').hidden;},null,{timeout:100000});
    const shot=async label=>{
      const png=await page.screenshot({path:output+'/'+name+'-'+label+'.png'});
      const check=await sharp(png).stats();
      assert.ok(check.channels[1].stdev>7,'blank frame: '+label);
    };
    try{
      await page.goto(origin+'/solar-system/',{waitUntil:'domcontentloaded'});
      await wait();
      console.log('ready',name);
      if ((await snap()).playing) await page.locator('#play-toggle').click();
      const entries=['daphnis','arrokoth','phaethon','kamo','naiad','thalassa','halley','eros','apophis','dinkinesh','selam','atlas3i'];
      for (const id of entries) {
        if(process.env.ONLY&&!process.env.ONLY.split(',').includes(id))continue;
        await page.locator('#atlas-tab').click();
        const atlas = page.locator('#atlas-grid');
        assert.equal(await atlas.locator('[data-body]').count(),76);
        await atlas.locator('[data-body="'+id+'"]').click();
        await wait();
        await page.waitForFunction(id=>{const b=window.solarAtlas.snapshot().bodies.find(b=>b.id===id);return b.detailReady&&b.shapeReady&&b.textureWidth>=500;},id);
        const before=await snap();
        assert.equal(before.selected,id);
        await shot(id+'-globe');
        await page.locator('#surface-button').click();
        await page.locator('.world-lens[open]').waitFor();
        await page.waitForFunction(()=>Boolean(document.querySelector('.wl-clock')?.textContent));
        await page.waitForTimeout(180);
        const controls=page.locator('.wl-option');
        const count=await controls.count();
        assert.ok(count>=2);
        for(let i=0;i<count;i++) {
          if(i)await controls.nth(i).click();
          await page.waitForTimeout(i?930:70);
          assert.equal(await controls.nth(i).getAttribute('aria-pressed'),'true');
          const issue=await page.evaluate(()=>{
            const d=document.querySelector('.world-lens');
            return [...d.querySelectorAll('button:not([hidden]), .wl-readout, .wl-note')].filter(n=>{
              const r=n.getBoundingClientRect();
              return r.y<-.5||r.x<-.5||r.right>innerWidth+.5||r.bottom>innerHeight+.5||r.width<1;
            }).map(n=>n.textContent);
          });
          assert.deepEqual(issue,[]);
          if(id==='daphnis' && i===2){
            await page.locator('.wl-range').fill('500');
            await page.waitForTimeout(180);
            await shot(id+'-midflight');
            await page.locator('.wl-range').fill('30');
            await page.locator('.wl-play').click();
            await page.waitForTimeout(140);
          }
          if(!i || id==='daphnis'|| name==='wide'||(id==='phaethon'&&i===1)) await shot(id+'-'+i);
        }
        if(['daphnis','eros','arrokoth'].includes(id)){
          await page.locator('.wl-evidence').click();
          await page.waitForFunction(()=>document.querySelector('.wl-gallery img')?.naturalWidth>250);
          await shot(id+'-observation');
          await page.locator('.wl-zoom-image').first().click();
          await page.locator('.wl-gallery-return').click();
          await page.locator('.wl-gallery').waitFor({state:'detached'});
        }
        const area=await page.locator('.wl-canvas').boundingBox();
        assert.ok(area.height>120);
        const x=area.x+area.width*.53,y=area.y+area.height*.48;
        if(name==='wide'){
          await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+50,y-26,{steps:4});await page.mouse.up();
          await page.mouse.wheel(0,-120);
        }else{
          const cdp=await page.context().newCDPSession(page);
          const send=(type,...touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
          await send('touchStart',{x,y,id:1});
          await send('touchMove',{x:x+52,y:y-23,id:1});
          await send('touchEnd');
          await send('touchStart',{x:x-25,y,id:1},{x:x+25,y,id:2});
          await send('touchMove',{x:x-42,y,id:1},{x:x+42,y,id:2});
          await send('touchEnd');
          await cdp.detach();
        }
        await page.locator('.wl-range').fill('670');
        await page.waitForTimeout(150);
        assert.equal(await page.locator('.wl-play').getAttribute('aria-label'),'播放');
        assert.equal(await page.locator('.wl-range').inputValue(),'670');
        await page.locator('.wl-play').click();
        await page.waitForTimeout(250);
        assert.notEqual(await page.locator('.wl-range').inputValue(),'670');
        if(name==='wide'&&id==='arrokoth')await page.keyboard.press('Escape');
        else await page.locator('.wl-exit').click();
        await page.locator('.world-lens').waitFor({state:'detached'});
        const after=await snap();
        assert.equal(after.playing,before.playing);assert.equal(after.date,before.date);assert.equal(after.selected,id);
        console.log(name,id,count,'OK');
      }
    }catch(e){
      await page.screenshot({path:output+'/'+name+'-error.png'}).catch(()=>{});
      console.log('Errors:',errors);throw e;
    }finally{await page.close()}
  }
  assert.deepEqual(errors,[]);
}finally{await browser.close()}
