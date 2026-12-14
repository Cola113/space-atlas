import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
import sharp from 'sharp';

const base=process.env.ATLAS_URL||'http://127.0.0.1:53193';
const dir='test-results/encounters';
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'msedge'});
await mkdir(dir,{recursive:true});
const layouts=[
  ['overview',1440,900],['phone-overview',390,844],['short-overview',844,390],
  ['desktop',1440,900],['phone',390,844],['short',844,390]
];
try {
  for(const [kind,width,height] of layouts){
    if(process.env.VIEW&&!process.env.VIEW.split(',').includes(kind))continue;
    const overview=kind.endsWith('overview');
    const touch=kind.startsWith('phone')||kind.startsWith('short');
    const p=await browser.newPage({viewport:{width,height},hasTouch:touch,isMobile:touch});
    const cdp=touch?await p.context().newCDPSession(p):null;
    const errors=[],historyRequests=[];
    p.setDefaultTimeout(65000);
    p.on('pageerror',e=>errors.push(e.message));
    p.on('console',message=>{if(message.type()==='error')errors.push(message.text().slice(0,1800))});
    p.on('request',r=>{if(/frontier\/reference\/|\/lens-.*\.js/.test(r.url()))historyRequests.push(r.url())});
    p.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url())});
    const snapshot=()=>p.evaluate(()=>window.solarAtlas.snapshot());
    const hit=selector=>touch?p.locator(selector).tap():p.locator(selector).click();
    const shot=async name=>{
      const pixels=await p.screenshot({path:dir+'/'+kind+'-live-'+name+'.png'});
      assert.ok((await sharp(pixels).stats()).channels[1].stdev>7,kind+': blank canvas');
    };
    const step=async(age,name)=>{
      await p.waitForFunction(t=>window.solarAtlas.snapshot().jovianImpact?.age>=t,age);
      const s=await snapshot();
      assert.equal(s.selected,overview?null:'jupiter');
      assert.equal(s.flight,null);
      assert.equal(s.jovianImpact.count,1);
      assert.equal(await p.locator('.world-lens,dialog[open]').count(),0);
      assert.equal(s.playing,true);
      await shot(name);
      assert.deepEqual(errors,[]);
      return s;
    };
    try {
      const suffix=overview?'':'&body=jupiter'+(kind==='desktop'?'&m=close':'');
      const url=base+'/solar-system/?v=1&t=1797256800000&p=1'+suffix;
      await p.goto(url,{waitUntil:'domcontentloaded'});
      await p.waitForFunction(()=>{
        const s=window.solarAtlas?.snapshot();
        return s?.ready&&!s.flight&&!s.ephemeris.blocked&&document.querySelector('#loading-screen').hidden;
      });
      const initial=await snapshot();
      // Do not touch the scene until all five stages have appeared.
      const incoming=await step(1.73,'approach');
      assert.equal(incoming.jovianImpact.stage,'approach');
      const marker=p.locator(overview?'#jovian-sky-label':'#jovian-event');
      if(!await marker.isVisible())console.error('label',await marker.evaluate(e=>e.outerHTML),
        incoming.bodies.filter(b=>b.id==='jupiter').map(b=>[b.x,b.y,b.radiusPx,b.occluded,b.inView]));
      assert.equal(await marker.isVisible(),true);
      assert.match(await marker.textContent(),/模拟/);
      await step(4.3,'entry');
      const flash=await step(5.42,'flash');
      const plume=await step(7.95,'plume');
      const rain=await step(9.97,'rain');
      const scar=await step(11.82,'scar');
      assert.deepEqual([flash,plume,rain,scar].map(s=>s.jovianImpact.stage),['flash','plume','rain','scar']);
      assert.ok(flash.jovianImpact.attached&&plume.jovianImpact.attached);
      assert.deepEqual(flash.jovianImpact.site,plume.jovianImpact.site);
      assert.ok(Math.abs(scar.distance-initial.distance)<.0001,'unrequested camera change');
      assert.ok(scar.date>initial.date&&scar.date-initial.date<120000000);
      assert.deepEqual(historyRequests,[]);
      await hit('#play-toggle');
      const paused=await snapshot();
      await p.waitForTimeout(560);
      assert.deepEqual((await snapshot()).jovianImpact,paused.jovianImpact);
      if(!overview){
        const jupiter=paused.bodies.find(b=>b.id==='jupiter');
        const {x,y}=jupiter;
        if(touch){
          const send=(type,...points)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points});
          const point=(id,dx,dy)=>({x:x+dx,y:y+dy,id});
          await send('touchStart',point(1,0,0));
          await send('touchMove',point(1,-28,13));
          await send('touchEnd');
          await send('touchStart',point(1,-21,0),point(2,21,0));
          await send('touchMove',point(1,-36,0),point(2,36,0));
          await send('touchEnd');
        }else{
          await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x-51,y+18,{steps:4});await p.mouse.up();
          await p.mouse.wheel(0,-112);
        }
        await p.waitForTimeout(760);
        const changed=await snapshot();
        assert.notDeepEqual(changed.cameraWorldMatrix,paused.cameraWorldMatrix);
        assert.notEqual(changed.distance,paused.distance);
        assert.equal(changed.jovianImpact.age,paused.jovianImpact.age);
        await shot('drag');
      }
      await hit('#display-settings > summary');
      await hit('#activity-toggle');
      await p.waitForFunction(()=>window.solarAtlas.snapshot().jovianImpact.age===null);
      assert.equal((await snapshot()).jovianImpact.shown,false);
      assert.equal(await marker.isVisible(),false);
      if(!await p.locator('#activity-toggle').isVisible())await hit('#display-settings > summary');
      await hit('#activity-toggle');
      if(await p.locator('#display-settings-close').isVisible())await hit('#display-settings-close');
      if(!overview){
        await hit('#body-details-button');
        await p.locator('#activity-rate').selectOption('4');
        await hit('#close-body-details');
      }
      assert.equal((await snapshot()).jovianImpact.count,1);
      await hit('#play-toggle');
      await p.waitForFunction(()=>window.solarAtlas.snapshot().jovianImpact.count===2);
      const repeated=await snapshot();
      assert.equal(repeated.jovianImpact.stage,'approach');
      assert.notDeepEqual(repeated.jovianImpact.site,incoming.jovianImpact.site);
      assert.deepEqual(errors,[]);
      console.log(kind,'five autonomous stages, pause, free camera, dynamics reset, re-entry OK');
    }catch(error){
      console.error(kind,errors,(await snapshot().catch(()=>null))?.jovianImpact);
      await p.screenshot({path:dir+'/'+kind+'-live-fail.png'}).catch(()=>{});
      throw error;
    }finally{await p.close()}
  }
}finally{await browser.close()}
