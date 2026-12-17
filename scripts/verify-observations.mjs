import {strict as assert} from 'node:assert';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import sharp from 'sharp';
import {verifyInstrumentReturn} from './observation-entry.mjs';
import {launchBrowser} from './browser-launch.mjs';

const url=new URL('/solar-system/',process.env.ATLAS_URL||'http://127.0.0.1:52931');
const output=process.env.ATLAS_OUTPUT||'test-results/observations';
const profiles=process.argv.includes('--compact')
  ? [['small',320,568],['shortest',568,320]]
  : [['desktop',1440,900],['portrait',390,844],['short',640,360]];
const limits=process.env.ATLAS_PROFILES?.split(',');
const browser=await launchBrowser();
const errors=[];
try {
  await mkdir(output,{recursive:true});
  for(const [name,width,height] of profiles) {
    if(limits&&!limits.includes(name))continue;
    const touch=name!=='desktop';
    const page=await browser.newPage({viewport:{width,height},hasTouch:touch,isMobile:touch,
      reducedMotion:name==='portrait'?'reduce':'no-preference'});
    page.on('pageerror',e=>errors.push(String(e)));
    page.on('console',msg=>{
      if(msg.type()==='error'||msg.text().includes('Observation unavailable')) {
        console.log(msg.text().slice(0,400));errors.push(msg.text().slice(0,400));
      }
    });
    await page.goto(url.href);
    await page.waitForFunction(()=>window.solarAtlas?.snapshot().ready && document.querySelector('#loading-screen').hidden,null,{timeout:90000});
    await page.locator('#topbar-observatory').click();
    const gallery=page.locator('#observatory-dialog[open]');
    await gallery.waitFor();
    const entries=await gallery.locator('[data-experiment]').evaluateAll(nodes=>nodes.map(el=>el.dataset.experiment));
    assert.equal(entries.length,10);
    const main=page.locator('#atlas-observation');
    const hit=async selector=>touch?page.tap(selector):page.click(selector);
    for(const id of process.env.ATLAS_LAB_IDS?.split(',')||entries) {
      const prefix=name+'-'+id;
      await hit('[data-experiment="'+id+'"]');
      await page.waitForFunction(()=>['true','error'].includes(document.querySelector('#atlas-observation')?.dataset.ready),null,{timeout:35000});
      if(await main.getAttribute('data-ready')!=='true') {
        errors.push(prefix+' failed to load'); console.log(errors.at(-1));await hit('.ob-exit');continue;
      }
      const shot=async key=>{
        const file=join(output,prefix+'-'+key+'.png');
        const pixels=await page.screenshot({path:file,animations:'disabled'});
        const {channels}=await sharp(pixels).extract({left:0,top:Math.floor(.2*height),width,height:Math.floor(.45*height)}).stats();
        if(!channels.some(ch=>ch.max-ch.min>32)) errors.push(prefix+' '+key+' low contrast');
        const issues=await main.evaluate(dialog=>[...dialog.querySelectorAll('button:not([hidden]),input,output,h2,small,.ob-reading span,.ob-credit')]
          .filter(el=>{
            const b=el.getBoundingClientRect();
            return b.left<-.5||b.top<-.5||b.right>innerWidth+.5||b.bottom>innerHeight+.5
              ||el.scrollWidth>el.clientWidth+2&&el.clientWidth>0
              ||el.matches('button,input')&&!el.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2));
          }).map(el=>el.textContent||el.className));
        if(issues.length)errors.push(prefix+' '+key+' overflow '+issues.join(','));
      };
      await shot('open');
      for(const value of [0,1000,2000]) {
        await main.locator('input').fill(String(value));
        await page.waitForFunction(value=>document.querySelector('#atlas-observation').dataset.position===String(value),value);
        await shot(value);
      }
      if(await main.locator('.ob-switch').isVisible()) {
        await hit('.ob-switch');
        await page.locator('[data-choice="1"]#atlas-observation').waitFor();
        await shot('alt');
      }
      await hit('.ob-clean');
      assert.equal(await main.locator('.ob-footer').isVisible(),false);
      await hit('.ob-screen');
      await hit('.ob-play');
      await page.waitForFunction(()=>Number(document.querySelector('#atlas-observation').dataset.position)<1800);
      await hit('.ob-play');
      assert.equal(await main.locator('.ob-play').getAttribute('aria-pressed'),'false');
      await hit('.ob-shots button:nth-of-type(2)');
      await page.locator('#atlas-observation[data-position="1000"]').waitFor();
      await page.keyboard.press('ArrowRight');
      await page.locator('#atlas-observation[data-position="1020"]').waitFor();
      await page.keyboard.press('h');
      assert.equal(await main.locator('.ob-top').isVisible(),false);
      await page.keyboard.press('Escape');
      await main.locator('.ob-top').waitFor();
      if(name==='desktop') {
        const spatial=await main.getAttribute('data-spatial');
        const before=spatial?await main.locator('.ob-screen').screenshot():null;
        await page.mouse.move(width*.5,height*.48);
        await page.mouse.down();await page.mouse.move(width*.27,height*.48,{steps:3});await page.mouse.up();
        if(spatial) {
          const after=await main.locator('.ob-screen').screenshot();
          assert.ok(!before.equals(after),id+' camera did not rotate');
          assert.equal(await main.getAttribute('data-position'),'1020');
          await hit('.ob-reset');
          await verifyInstrumentReturn(page,id);
        } else await page.waitForFunction(()=>Number(document.querySelector('#atlas-observation').dataset.position)<550);
      }
      await hit('.ob-exit');
      await gallery.waitFor();
      console.log(prefix,'passed through playback and return',errors.length);
    }
    await page.close();
  }
} finally {await browser.close();}
assert.deepEqual(errors,[]);
