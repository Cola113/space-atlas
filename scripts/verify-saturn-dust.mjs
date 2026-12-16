import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
import sharp from 'sharp';

const folder='test-results/saturn-dust';
await mkdir(folder,{recursive:true});
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'msedge'});
try{
  for(const [view,width,height] of [['wide',1440,900],['phone',390,844],['short',844,390]]){
    if(process.env.VIEW && process.env.VIEW!==view)continue;
    const page=await browser.newPage({viewport:{width,height},isMobile:view!=='wide',hasTouch:view!=='wide',
      reducedMotion:view==='short'?'reduce':'no-preference'});
    const errors=[];
    page.on('pageerror',error=>{console.error(error);errors.push(String(error))});
    page.on('console',msg=>{if(msg.type()==='error'){console.error(msg.text());errors.push(msg.text())}});
    const snap=()=>page.evaluate(()=>window.solarAtlas.snapshot());
    const ready=async id=>{
      await page.waitForFunction(id=>{
        const s=window.solarAtlas?.snapshot();
        return s?.ready && !s.flight && !s.ephemeris.blocked && s.ambient && s.selected===id &&
          document.querySelector('#loading-screen').hidden && s.bodies.find(b=>b.id===id)?.radiusPx>6;
      },id,{timeout:65000});
      await page.waitForTimeout(450);
    };
    const shot=async id=>{
      const img=await page.screenshot({path:folder+'/'+view+'-'+id+'.png'});
      const {x,y}= (await snap()).bodies.find(b=>b.id===(id==='shadows'?'daphnis':id));
      const sample=await sharp(img).extract({left:Math.round(x)-24,top:Math.round(y)-24,width:48,height:48}).png().toBuffer();
      assert.ok((await sharp(sample).stats()).channels[0].stdev>3,'blank '+id);
      assert.deepEqual(errors,[]);
    };
    const base=process.env.ATLAS_URL||'http://127.0.0.1:53183';
    await page.goto(base+'/solar-system/?v=1&t='+Date.parse('2026-12-16T02:00:00Z')+'&p=0&body=methone',{waitUntil:'domcontentloaded'});
    for(const [id,span] of [['methone','10°'],['pallene','完整尘环'],['anthe','20°']]){
      if(id!=='methone'){
        await page.locator('#atlas-tab').click();
        await page.locator('#atlas-grid [data-body="'+id+'"]').click();
      }
      await ready(id);
      const state=await snap();
      assert.ok(state.ambient.label.includes(span),state.ambient.label);
      assert.equal(state.playing,false);
      assert.deepEqual(state.failedTextures,[]);
      await shot(id);
      await page.locator('#surface-button').click();
      await page.locator('.world-lens[open] .wl-clock:not(:empty)').waitFor({timeout:10000});
      const options=page.locator('.wl-option');
      assert.equal(await options.count(),3);
      assert.ok((await options.first().textContent()).includes(span==='完整尘环'?'360°':span));
      await page.screenshot({path:folder+'/'+view+'-chart-'+id+'.png'});
      await options.nth(1).click();
      await options.nth(2).click();
      await page.locator('.wl-range').fill('600');
      await page.waitForFunction(()=>document.querySelector('.wl-clock').textContent==='+14.4 小时');
      await page.locator('.wl-exit').click();
      await ready(id);
      assert.equal((await snap()).date,state.date);
      assert.deepEqual(errors,[]);
      console.log(view,id,state.ambient.label);
    }
    await page.locator('#topbar-moments').click();
    await page.locator('[data-moment-id=daphnis-shadows]').click();
    await ready('daphnis');
    const state=await snap();
    assert.equal(state.date,Date.parse('2009-08-01T06:00:00Z'));
    assert.equal(state.playing,false);
    assert.ok(state.ambient.wake.shown);
    await shot('shadows');
    await page.close();
  }
}finally{await browser.close();}
