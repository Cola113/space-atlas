import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
import sharp from 'sharp';

const base=process.env.ATLAS_URL || 'http://127.0.0.1:53193';
const dir='test-results/encounters';
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'msedge'});
await mkdir(dir,{recursive:true});
try {
  for(const [kind,w,h] of [['desktop',1440,900],['phone',390,844],['short',844,390]]) {
    if(process.env.VIEW && process.env.VIEW!==kind)continue;
    const touch=kind!=='desktop';
    const p=await browser.newPage({viewport:{width:w,height:h},isMobile:touch,hasTouch:touch});
    const errors=[];
    const cdp=touch?await p.context().newCDPSession(p):null;
    const click=q=>touch?q.tap():q.click();
    const snapshot=()=>p.evaluate(()=>window.solarAtlas.snapshot());
    const ready=()=>p.waitForFunction(()=>{
      const s=window.solarAtlas?.snapshot();
      return s?.ready&&!s.flight&&!s.ephemeris.blocked&&document.querySelector('#loading-screen').hidden;
    },null,{timeout:90000});
    const shot=async name=>{
      const image=await p.screenshot({path:dir+'/'+kind+'-'+name+'.png'});
      assert.ok((await sharp(image).stats()).channels[1].stdev>7,'blank frame: '+name);
    };
    p.on('pageerror',error=>{errors.push(error.message);console.error(String(error.stack))});
    p.on('console',m=>{if(m.type()==='error'||m.text().includes('Unable to open')){errors.push(m.text());console.log(m.type(),m.text().slice(0,1800))}});
    p.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url())});
    p.setDefaultTimeout(35000);
    try {
      await p.goto(base+'/solar-system/',{waitUntil:'domcontentloaded'});
      await ready();
      if((await snapshot()).playing)await click(p.locator('#play-toggle'));
      for(const [id,query] of [['apophis','99942'],['dinkinesh','丁基内什'],['selam','Selam'],['atlas3i','3I/ATLAS'],['jupiter','SL9']]){
        if(process.env.ONLY&&!process.env.ONLY.split(',').includes(id))continue;
        await click(p.locator('#atlas-tab'));
        await p.locator('#atlas-search').fill(query);
        const entry=p.locator('#atlas-grid [data-body="'+id+'"]');
        await click(entry);
        await ready();
        await p.waitForFunction(id=>window.solarAtlas.snapshot().bodies.find(b=>b.id===id)?.detailReady,id);
        const before=await snapshot();
        assert.equal(before.selected,id);
        await shot(id+'-globe');
        assert.equal(await p.locator('#sl9-button').isVisible(),id==='jupiter');
        await click(p.locator(id==='jupiter'?'#sl9-button':'#surface-button'));
        await p.locator('.world-lens[open]').waitFor();
        await p.waitForFunction(()=>document.querySelector('.wl-clock')?.textContent);
        const controls=p.locator('.wl-option');
        assert.equal(await controls.count(),3);
        const drag=async n=>{await p.locator('.wl-range').fill(String(n));await p.waitForTimeout(190)};
        const bounds=async()=>{
          const issues=await p.evaluate(()=>[...document.querySelectorAll('.world-lens button:not([hidden]),.wl-readout,.wl-note,.wl-clock')].flatMap(q=>{
            const r=q.getBoundingClientRect();
            return r.left<-.5||r.right>innerWidth+.5||r.top<-.5||r.bottom>innerHeight+.5||r.width<1?[q.textContent]:[];
          }));
          assert.deepEqual(issues,[]);
        };
        for(let i=0;i<3;i++){
          if(i)await click(controls.nth(i));
          await p.waitForTimeout(i?500:220);
          assert.equal(await controls.nth(i).getAttribute('aria-pressed'),'true');
          await bounds();
          await shot(id+'-'+i);
          if(i===0&&id!=='apophis'){
            await click(p.locator('.wl-evidence'));
            await p.waitForFunction(()=>[...document.querySelectorAll('.wl-gallery img')].every(img=>img.complete&&img.naturalWidth>300));
            await shot(id+'-photos');
            const inspect=p.locator('.wl-zoom-image').first();
            await click(inspect);assert.equal(await inspect.getAttribute('aria-pressed'),'true');
            assert.equal(await p.locator('.wl-strip figure:visible').count(),1);
            await click(inspect);assert.equal(await inspect.getAttribute('aria-pressed'),'false');
            await click(p.locator('.wl-gallery-return'));
            await p.locator('.wl-gallery').waitFor({state:'detached'});
          }
          if(i===1&&id==='atlas3i'){
            await click(p.getByRole('button',{name:'哈雷回来',exact:true}));
            await p.waitForTimeout(230);await shot('atlas3i-return');
            assert.equal(await p.locator('.wl-clock').textContent(),'2061-07-28');
          }
          if(i===0&&['jupiter','atlas3i','apophis'].includes(id)){
            await drag(id==='jupiter'?423:id==='apophis'?500:957);
            await shot(id+'-later');await bounds();
            if(id==='jupiter'){for(const tag of ['入云','升腾','落回','暗斑']){await click(p.getByRole('button',{name:tag, exact:true}));await p.waitForTimeout(260);await shot(id+'-'+tag);await bounds();if(tag==='升腾')assert.equal(await p.locator('.wl-clock').textContent(),'07:38:00')}}
            if(id==='atlas3i'){await drag(505);await shot(id+'-apart')}
          }
        }
        if(id==='jupiter'){await drag(820);await shot(id+'-earth')}
        const box=await p.locator('.wl-canvas').boundingBox();
        assert.ok(box.height>128);
        const x=box.x+box.width*.53,y=box.y+box.height*.52;
        await drag(612);
        const canvas=p.locator('.wl-canvas canvas');
        const frozen=await canvas.screenshot();
        if(touch){
          const send=(type,...points)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points});
          const point=(id,dx,dy)=>({x:x+dx,y:y+dy,id});
          await send('touchStart',point(1,0,0));
          await send('touchMove',point(1,54,-27));
          await send('touchEnd');
          await send('touchStart',point(1,-28,0),point(2,28,0));
          await send('touchMove',point(1,-49,0),point(2,49,0));
          await send('touchEnd');
        }else{
          await p.mouse.move(x,y); await p.mouse.down();await p.mouse.move(x+45,y-23,{steps:4});await p.mouse.up();await p.mouse.wheel(0,-100);
        }
        await p.waitForTimeout(260);
        assert.ok(!frozen.equals(await canvas.screenshot()),'frozen camera: '+id);
        assert.equal(await p.locator('.wl-range').inputValue(),'612');
        assert.equal(await p.locator('.wl-play').getAttribute('aria-label'),'播放');
        await click(p.locator('.wl-play'));await p.waitForTimeout(320);
        assert.notEqual(await p.locator('.wl-range').inputValue(),'612');
        await drag(1000);
        await click(p.locator('.wl-play'));await p.waitForTimeout(300);
        assert.ok(Number(await p.locator('.wl-range').inputValue())<100);
        await click(p.locator('.wl-exit'));
        await p.locator('.world-lens').waitFor({state:'detached'});
        const after=await snapshot();
        assert.equal(after.selected,id);assert.equal(after.date,before.date);assert.equal(after.playing,before.playing);
        assert.deepEqual(errors,[]);
        console.log(kind,id,'3 modes OK');
      }
    }catch(e){await shot('error').catch(()=>{});console.log(errors);throw e}
    finally{await p.close()}
  }
}finally{await browser.close()}
