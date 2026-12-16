import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
import sharp from 'sharp';

const base=process.env.ATLAS_URL||'http://127.0.0.1:53183';
const folder='test-results/keeler';
await mkdir(folder,{recursive:true});
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'msedge'});
try {
  for(const [name,width,height] of [['desktop',1440,900],['phone',390,844],['short',844,390]]){
    if(process.env.VIEW&&process.env.VIEW!==name)continue;
    const touch=name!=='desktop';
    const page=await browser.newPage({viewport:{width,height},isMobile:touch,hasTouch:touch,
      reducedMotion:name==='short'?'reduce':'no-preference'});
    const errors=[];
    page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
    page.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.error(m.text().slice(0,1600))}});
    const snap=()=>page.evaluate(()=>window.solarAtlas.snapshot());
    const settle=async()=>{
      await page.waitForFunction(()=>{const s=window.solarAtlas?.snapshot();return s?.ready&&!s.flight&&!s.ephemeris.blocked&&
        s.ambient&&s.loading.ringDetails&&document.getElementById('loading-screen').hidden;},null,{timeout:60000});
      await page.waitForTimeout(240);
    };
    const shot=async label=>{
      const state=await snap();
      const img=await page.screenshot({path:folder+'/'+name+'-'+label+'.png'});
      console.log(name,label,state.distance.toFixed(4),state.keelerApproach?.toFixed(3),state.ambient.wake.iceDetail);
      assert.deepEqual(errors,[]);
      assert.equal(await page.locator('dialog[open]').count(),0);
      const body=state.bodies.find(b=>b.id==='daphnis');
      const cut=await sharp(img).extract({left:Math.round(body.x)-44,top:Math.round(body.y)-40,width:88,height:80}).png().toBuffer();
      assert.ok((await sharp(cut).stats()).channels[0].stdev>3);
      return state;
    };
    const date=Number(process.env.STAMP||1797386400000);
    await page.goto(base+'/solar-system/?v=1&t='+date+'&p=0&body=daphnis',{waitUntil:'domcontentloaded'});
    await settle();
    const initial=await shot('arrival');
    await page.locator('#keeler-flight').click();
    await settle();
    const inside=await shot('ice');
    assert.ok(inside.keelerApproach>.95 && inside.ambient.wake.iceDetail>.98);
    assert.equal(inside.date,date);
    assert.ok(!inside.playing);
    await page.waitForTimeout(200);
    assert.deepEqual((await snap()).camera,inside.camera);
    await page.locator('#keeler-flight').click();
    await settle();
    const reset=await shot('return');
    assert.ok(reset.distance>inside.distance && !reset.keelerApproach);
    if(!touch){
      const count=Math.round(Math.log(reset.distance/.29)/.18);
      await page.mouse.move(width*.57,height*.45);
      for(let i=0;i<count;i++){
        await page.mouse.wheel(0,-120);
        await page.waitForTimeout(105);
      }
      await settle();
      const near=await shot('wheel');
      assert.ok(near.keelerApproach>.85);
      await page.mouse.wheel(0,-310);
      await settle();
      await shot('closer');
      await page.mouse.wheel(0,310);
      for(let i=0;i<count;i++)await page.mouse.wheel(0,120);
      await settle();
      const far=await shot('out');
      assert.ok(far.keelerApproach<.01);
      assert.ok(Math.abs(far.distance-reset.distance)<.002);
    }else{
      const cdp=await page.context().newCDPSession(page);
      const {x,y}=initial.bodies.find(b=>b.id==='daphnis');
      for(let i=0;i<3;i++){
        const pinch=(type,span)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:span?
          [{id:1,x:x-span,y},{id:2,x:x+span,y}]:[]});
        await pinch('touchStart',32);
        for(const span of [38,44,50,56])await pinch('touchMove',span);
        await pinch('touchEnd');
        await page.waitForTimeout(100);
      }
      await settle();
      const pinched=await shot('pinch');
      assert.ok(pinched.distance<reset.distance && pinched.keelerApproach>0);
      await cdp.detach();
    }
    await page.locator('#play-toggle').click();
    await page.waitForTimeout(630);
    assert.ok((await snap()).date>date);
    await page.locator('#play-toggle').click();
    await shot('playing');
    await page.close();
  }
}finally{await browser.close();}
