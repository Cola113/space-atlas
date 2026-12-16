import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import sharp from 'sharp';

const base=process.env.ATLAS_URL||'http://127.0.0.1:53183';
const dir='test-results/keeler-wide';
await mkdir(dir,{recursive:true});
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'msedge'});
try{
  for(const [view,width,height] of [['desktop',1440,900],['phone',390,844],['short',844,390]]){
    if(process.env.VIEW && process.env.VIEW!==view)continue;
    const page=await browser.newPage({viewport:{width,height},hasTouch:view!=='desktop',isMobile:view!=='desktop',
      reducedMotion:view==='desktop'?'no-preference':'reduce'});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
    const snap=()=>page.evaluate(()=>window.solarAtlas.snapshot());
    async function settle(){
      await page.waitForFunction(()=>{
        const s=window.solarAtlas?.snapshot();
        return s?.ready&&!s.flight&&s.ambient&&s.loading.ringDetails&&!s.ephemeris.blocked&&document.getElementById('loading-screen').hidden;
      },null,{timeout:70000});
      await page.waitForTimeout(250);
    }
    async function capture(label,id,closed){
      await settle();
      const state=await snap();
      const shot=await page.screenshot({path:dir+'/'+view+'-'+label+'.png'});
      const {wake}=state.ambient;
      console.log(view,label,state.selected,state.distance.toFixed(3),wake.cut);
      assert.equal(state.selected,id);
      assert.deepEqual(errors,[]);
      assert.equal(wake.shown,!closed);
      assert.equal(wake.cut===0,closed);
      if(closed)assert.equal(wake.iceDetail,0);
      return shot;
    }
    async function toggle(){
      await page.locator('#display-settings summary').click();
      await page.locator('#activity-toggle').click();
      await page.locator('#display-settings-close').click();
      await page.mouse.move(2,height-1);
    }
    await page.goto(base+'/solar-system/?v=1&t=1797386400000&p=0&body=daphnis',{waitUntil:'domcontentloaded'});
    await settle();
    const radius=(await snap()).bodies.find(b=>b.id==='daphnis').radius;
    await page.locator('#keeler-flight').click();
    await capture('start','daphnis',false);
    const zoomTo=async units=>{
      const state=await snap();
      const target=units*radius;
      const steps=Math.ceil(Math.abs(Math.log(target/state.distance))/.55);
      const dy=Math.log(target/state.distance)/steps/.0015;
      const moon=state.bodies.find(b=>b.id==='daphnis');
      await page.mouse.move(moon.x,moon.y);
      for(let i=0;i<steps;i++){
        await page.mouse.wheel(0,dy);
        await page.waitForTimeout(110);
      }
      await settle();
      assert.ok(Math.abs((await snap()).distance/target-1)<.03);
    };
    const limit={desktop:33,phone:51,short:44}[view];
    for(const distance of [limit-6,limit+2,58,110,380]){
      await zoomTo(distance);
      await capture('range-'+distance,'daphnis',distance>=limit);
    }
    await page.locator('#atlas-tab').click();
    await page.locator('#atlas-grid [data-body=saturn]').click();
    await page.mouse.move(2,height-1);
    await settle();
    await page.waitForTimeout(900);
    const before=await capture('saturn','saturn',true);
    await toggle();
    const after=await capture('without-effects','saturn',true);
    // Compare both sides of the planet along the projected annulus.
    const pixels=img=>sharp(img).removeAlpha().raw().toBuffer();
    const [a,b]=await Promise.all([pixels(before),pixels(after)]);
    let changed=0,total=0;
    const planet=(await snap()).bodies.find(b=>b.id==='saturn');
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){
      const r=Math.hypot(x-planet.x,y-planet.y)/planet.radiusPx;
      if(r<1.05||r>2.44||y<.19*height||y>.75*height||x<.22*width)continue;
      const i=3*(y*width+x);
      total++;
      if(Math.abs(a[i]-b[i])>32)changed++;
    }
    console.log(view,'wide pixels with >32 red-channel change:',changed,'/',total);
    assert.ok(total>1000 && changed/total<.01);
    await toggle();
    await page.locator('#back-button').click();
    await capture('solar-system',null,true);
    await page.close();
  }
}finally{await browser.close();}
