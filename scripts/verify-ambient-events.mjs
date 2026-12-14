import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
import sharp from 'sharp';

const base=process.env.ATLAS_URL||'http://127.0.0.1:53193';
const folder='test-results/encounters';
const scenes=[
  ['gem','earth','2026-12-14T14:00:00Z',true],
  ['solar','earth','2027-08-02T10:06:00Z',true],
  ['lunar','moon','2026-03-03T11:33:00Z',true],
  ['moon-lit','moon','2026-03-03T15:44:00Z',true],
  ['phobos','phobos','2026-09-27T00:34:00Z',true],
  ['phobos-lit','phobos','2026-09-27T00:43:00Z',true],
  ['halley','halley','2061-07-28T12:00:00Z'],
  ['67p','comet-67p','2015-08-13T00:00:00Z'],
  ['3i','atlas3i','2025-10-29T12:00:00Z'],
  ['halley-far','halley','2026-12-14T12:00:00Z'],
  ['saturn-wide','saturn','2026-12-14T13:00:00Z'],
  ['daphnis','daphnis','2026-12-14T13:00:00Z']
];
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'msedge'});
await mkdir(folder,{recursive:true});
try{
  for(const [view,width,height] of [['desktop',1440,900],['phone',390,844],['short',844,390]]){
    if(process.env.VIEW&&!process.env.VIEW.split(',').includes(view))continue;
    const touch=view!=='desktop';
    const p=await browser.newPage({viewport:{width,height},isMobile:touch,hasTouch:touch});
    const cdp=touch?await p.context().newCDPSession(p):null;
    const errors=[],lens=[],light={};
    p.setDefaultTimeout(70000);
    p.on('pageerror',e=>errors.push(e.message));
    p.on('console',m=>{if(m.type()==='error'||m.text().includes('Ambient sky effects unavailable'))errors.push(m.text().slice(0,1700))});
    p.on('request',r=>{if(/frontier\/reference\/|\/lens-.*\.js|\/lab-.*\.js/.test(r.url()))lens.push(r.url())});
    p.on('response',r=>{if(r.status()>=400)errors.push(r.status()+': '+r.url())});
    const click=selector=>touch?p.locator(selector).tap():p.locator(selector).click();
    const shot=name=>p.screenshot({path:folder+'/'+view+'-sky-'+name+'.png'});
    const snap=()=>p.evaluate(()=>window.solarAtlas.snapshot());
    const stats=async (img,body)=>{
      const radius=Math.floor(Math.min(body.radiusPx*.48,width*.18,height*.18));
      const cut=await sharp(img).extract({left:Math.round(body.x)-radius,top:Math.round(body.y)-radius,
        width:radius*2,height:radius*2}).png().toBuffer();
      return (await sharp(cut).stats()).channels.map(c=>c.mean);
    };
    const dragZoom=async body=>{
      // A named surface landmark can be directly on the body centre.
      // Exercise the actual canvas rather than accidentally tapping its button.
      const at=await p.evaluate(({x,y})=>{
        for(const dy of [0,-28,28,-54,54])for(const dx of [0,-55,55,-86,86]){
          const free=[-30,0,30].every(t=>document.elementFromPoint(x+dx+t,y+dy)?.tagName==='CANVAS');
          if(free)return {x:x+dx,y:y+dy};
        }
      },{x:body.x,y:body.y});
      assert.ok(at,'no unobstructed drag target');
      const {x,y}=at;
      if(touch){
        const send=(type,...points)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points});
        const point=(id,dx,dy)=>({x:x+dx,y:y+dy,id});
        await send('touchStart',point(1,0,0));
        await send('touchMove',point(1,-32,13));
        await send('touchEnd');
        await send('touchStart',point(1,-23,0),point(2,23,0));
        await send('touchMove',point(1,-35,0),point(2,35,0));
        await send('touchEnd');
      }else{
        await p.mouse.move(x,y);await p.mouse.down();
        await p.mouse.move(x-48,y+19,{steps:4});await p.mouse.up();await p.mouse.wheel(0,-118);
      }
      await p.waitForTimeout(680);
    };
    try{
      for(const [name,id,stamp,close=false]of scenes){
        if(process.env.ONLY&&!process.env.ONLY.split(',').includes(name))continue;
        const play=name==='gem';
        console.log(view,'opening',name);
        const url=base+'/solar-system/?v=1&t='+Date.parse(stamp)+'&p='+Number(play)+'&body='+id+(close?'&m=close':'');
        await p.goto(url,{waitUntil:'domcontentloaded'});
        await p.waitForFunction(id=>{
          const s=window.solarAtlas?.snapshot();
          return s?.ready&&!s.flight&&!s.ephemeris.blocked&&s.ambient&&document.querySelector('#loading-screen').hidden&&
            (id!=='saturn'||(s.loading.ringDetails&&s.starfield.mode==='catalogue'))&&
            (id!=='daphnis'||s.loading.ringDetails);
        },id);
        if(play)await p.waitForFunction(()=>window.solarAtlas.snapshot().ambient.meteors.shown>=3);
        await p.waitForTimeout(590);
        // No clicks, lab navigation, hooks into renderer internals or synthetic
        // event dispatch before this first real screenshot.
        const s=await snap(),a=s.ambient;
        const body=s.bodies.find(b=>b.id===id);
        assert.equal(s.selected,id);
        assert.equal(s.playing,play);
        assert.equal(s.flight,null);
        if(!play)assert.equal(s.date,Date.parse(stamp));
        assert.deepEqual(errors,[]);
        assert.deepEqual(lens,[]);
        assert.deepEqual(s.failedTextures,[]);
        assert.equal(await p.locator('.world-lens,dialog[open]').count(),0);
        const image=await shot(name);
        assert.ok((await sharp(image).stats()).channels[1].stdev>7,'blank frame');
        if(a.label){
          await p.locator('#jovian-event').waitFor({state:'visible',timeout:3500});
          assert.equal(await p.locator('#jovian-event').textContent(),a.label);
        }
        if(['moon','phobos'].includes(id)){
          const [r,g,b]=await stats(image,body);
          light[name]=r+g+b;
          if(name.endsWith('-lit')){
            assert.equal(a.eclipses[id],undefined);
            const dark=light[id==='moon'?'lunar':id];
            if(dark)assert.ok(light[name]>dark*1.3,'no visible release from shadow');
          }else{
            assert.equal(a.eclipses[id].full,true);
            if(id==='moon')assert.ok(r>1.5*g && r>2*b,'missing copper tint');
            if(id==='phobos'){
              await click('#play-toggle');
              await p.waitForFunction(()=>!window.solarAtlas.snapshot().ambient.eclipses.phobos);
              await click('#play-toggle');
              await shot('phobos-egress');
              assert.ok((await snap()).date>s.date);
            }
          }
        }
        if(name==='solar')assert.ok(a.eclipses.earth.peak>.99);
        if(name==='gem'){
          assert.ok(a.meteors.shown>0);
          assert.equal(a.meteors.shower,'双子座');
          await p.waitForTimeout(750);
          await shot(name+'-later');
          assert.ok((await snap()).ambient.meteors.now>a.meteors.now);
          await click('#play-toggle');
          const fixed=await snap();
          await p.waitForTimeout(550);
          assert.deepEqual((await snap()).ambient.meteors,fixed.ambient.meteors);
          await click('#display-settings > summary');
          await click('#activity-toggle');
          await p.waitForFunction(()=>!window.solarAtlas.snapshot().ambient.meteors.shown);
          assert.equal((await snap()).ambient.label,'');
          assert.equal(await p.locator('#jovian-event').isVisible(),false);
          if(!await p.locator('#activity-toggle').isVisible())await click('#display-settings > summary');
          await click('#activity-toggle');
          if(await p.locator('#display-settings-close').isVisible())await click('#display-settings-close');
          await click('#play-toggle');
          await p.waitForFunction(()=>window.solarAtlas.snapshot().ambient.meteors.shown>0);
        }
        if(name==='halley-far')assert.equal(a.comets.halley,undefined);
        if(['halley','3i','67p'].includes(name))assert.ok(a.comets[id]?.power>.8);
        if(name==='daphnis')assert.ok(a.wake.shown&&a.wake.extent>0);
        if(name==='saturn-wide'){
          if(!a.stars.length)assert.equal(a.label,'','announced a star with no real alignment');
          assert.ok(a.stars.every(star=>star.transmission>=0&&star.transmission<=1));
        }
        if(['saturn-wide','daphnis','halley'].includes(name)){
          await dragZoom(body);
          const after=await snap();
          assert.notDeepEqual(after.cameraWorldMatrix,s.cameraWorldMatrix);
          assert.notEqual(after.distance,s.distance);
          assert.equal(after.date,s.date);
          if(id==='saturn'){
            console.log(view,'actual rays before and after move',a.stars.length,after.ambient.stars.length);
            assert.notDeepEqual(after.ambient.stars,a.stars);
          }
          if(id==='daphnis')assert.deepEqual(after.ambient.wake.ringCentre,a.wake.ringCentre);
          if(id==='halley')assert.deepEqual(after.ambient.comets[id],a.comets[id]);
          await shot(name+'-drag');
          if(id==='daphnis'){
            await click('#play-toggle');
            await p.waitForFunction(x=>Math.abs(window.solarAtlas.snapshot().ambient.wake.ringCentre?.[0]-x)>.003,
              a.wake.ringCentre[0]);
            await shot('daphnis-moving');
          }
        }
        console.log(view,name,'OK',a.label||'quiet',a.stars.length,Math.round(light[name]||0));
      }
      assert.deepEqual(errors,[]);
      assert.deepEqual(lens,[]);
    }catch(e){
      const s=await snap().catch(()=>null);
      console.error(view,errors,lens,s?.ambient?.label,JSON.stringify(s?.ambient??null).slice(0,550));
      await shot('failure').catch(()=>{});
      throw e;
    }finally{await p.close()}
  }
}finally{await browser.close()}
