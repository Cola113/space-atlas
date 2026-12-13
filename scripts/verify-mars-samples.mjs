// Standalone production-bundle smoke test. No web access, shared dev-server
// state or ephemeris cache required. The parent integration owns site changes.
import assert from 'node:assert/strict';
import {mkdir,readFile} from 'node:fs/promises';
import {build} from 'vite';
import {launchBrowser} from './browser-launch.mjs';
import {samples} from '../solar-system/src/mars-samples/mission.js';

const out='test-results/mars-samples/verified';
await mkdir(out,{recursive:true});
const result=await build({configFile:false,publicDir:false,logLevel:'error',build:{
  write:false, target:'es2022', minify:'esbuild',
  lib:{entry:'solar-system/src/mars-samples/index.js',formats:['es']},
}});
const bundles=[result].flat().flatMap(v=>v.output);
const js=bundles.find(b=>b.isEntry).code;
const css=bundles.find(b=>b.fileName.endsWith('.css')).source;
const baseStyles=await Promise.all(['platform/tokens.css','solar-system/src/style.css','platform/style.css']
  .map(name=>readFile(name,'utf8')));
const html=`<!DOCTYPE html><html lang="zh-CN"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>${baseStyles.join('\n')}</style><button id="open">打开样本库</button>
<script type="module">
let saved;
window.result={closed:0,site:null};
window.launch=async()=>{
  const {openMarsSamples}=await import('/feature.js');
  if (!saved) {
    saved=document.createElement('link');
    saved.rel='stylesheet';saved.href='/feature.css';
    await new Promise(resolve=>{saved.onload=resolve;document.head.append(saved)});
  }
  const ac=window.ac=new AbortController();
  window.lab=openMarsSamples({signal:ac.signal,onClose(){result.closed++},
    solar:{openSurface(site){result.site=site;lab.dispose()}}});
};
document.querySelector('#open').onclick=window.launch;
</script></html>`;
const browser=await launchBrowser();
try {
  for (const [width,height] of [[1440,900],[390,844],[320,568],[640,360],[568,320],[844,390],[1024,690],[768,1024]]) {
    const touch=width<=844;
    const page=await browser.newPage({viewport:{width,height},hasTouch:touch,isMobile:touch,
      reducedMotion:touch?'reduce':'no-preference'});
    page.setDefaultTimeout(5500);
    const errors=[],requests=[];
    let missing=false;
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',async route=>{
      const file=new URL(route.request().url()).pathname;
      requests.push(file);
      if (file==='/') return route.fulfill({contentType:'text/html',body:html});
      if (file==='/feature.js') return route.fulfill({contentType:'text/javascript',body:js});
      if (file==='/feature.css') return route.fulfill({contentType:'text/css',body:css});
      if (/^\/shared\/fonts\/[\w.-]+\.woff2$/.test(file) ||
          (!missing && /^\/solar-system\/three-forks\/[\w-]+\.webp$/.test(file))) {
        return route.fulfill({path:'public'+file});
      }
      return route.fulfill({status:404,body:''});
    });
    const state=()=>page.evaluate(()=>lab.snapshot());
    const capture=async name=>{
      await page.evaluate(async()=>{
        await document.fonts.ready;
        await Promise.all([...document.images].filter(x=>x.isConnected&&!x.hidden).map(x=>x.decode()));
      });
      await page.screenshot({path:`${out}/${width}x${height}-${name}.png`});
    };
    const click=async selector=>{
      const el=typeof selector==='string'?page.locator(selector):selector;
      if (touch) await el.tap(); else await el.click();
    };
    await page.goto('https://mars-samples.test/');
    assert(!requests.some(s=>s.includes('three-forks')||s.includes('feature')));
    await click('#open');
    await page.waitForSelector('.tf-sheet img');
    await capture('map');
    assert.deepEqual(requests.filter(s=>s.includes('three-forks')).map(x=>x.split('/').at(-1)).sort(),
      ['orbital.webp','watson-10.webp']);
    await click(page.locator('.tf-pin').first());
    assert.equal((await state()).station,1);
    await click('.lab-more-toggle');
    await page.waitForSelector('.tf-footer');
    for (const mode of ['route','tube']) {
      if (mode==='tube') {await click('[data-map="tube"]'); await capture('tubes');}
      assert.equal((await state()).mode,mode);
      for (const [i,s] of samples.entries()) {
        await click(page.locator('.tf-pin').nth(i));
        assert.equal((await state()).sol,s.sol);
        assert.equal(await page.locator('.tf-title h2').innerText(),s.name);
        const failures=await page.evaluate(()=>{
          const issues=[];
          for (const selector of ['.tf-card','.tf-header','.tf-note','.tf-current','.tf-title','.tf-ground','.tf-footer']) {
            const el=document.querySelector(selector),r=el.getBoundingClientRect();
            if (r.left<-.5||r.right>innerWidth+.5||r.bottom>innerHeight+.5||
              el.scrollWidth>el.clientWidth+1||el.scrollHeight>el.clientHeight+1) issues.push(selector);
          }
          return issues;
        });
        assert.deepEqual(failures,[],`${width}/${s.name} overflow: ${failures}`);
      }
    }
    await click('[data-map="route"]');
    await click('.tf-next');
    assert.equal((await state()).sol,693);
    await click('.tf-prev');
    assert.equal((await state()).sol,690);
    const slider=page.locator('.tf-time input');
    await slider.press('Home');
    assert.equal((await state()).sol,653);
    const r=await slider.boundingBox();
    const y=r.y+r.height/2;
    await page.mouse.move(r.x+8,y); await page.mouse.down();
    await page.mouse.move(r.x+8+(r.width-16)*.475,y,{steps:12});
    await page.mouse.up();
    assert.equal((await state()).sol,672);
    await capture('midway');
    await click('.tf-photo'); await capture('photo');
    await page.keyboard.press('Escape');
    await page.waitForSelector('.tf-more',{state:'hidden'});
    assert.equal(await page.locator('.tf-depot[open]').count(),1);
    await click('.tf-source'); await capture('source'); await click('.tf-dismiss');
    await click('.tf-zoom-in');
    assert((await state()).zoom>1);
    const view=await page.locator('.tf-viewport').boundingBox();
    const start=await state();
    const [x0,y0]=[view.x+view.width*.29,view.y+view.height*.42];
    await page.mouse.move(x0,y0);
    await page.mouse.down(); await page.mouse.move(x0+45,y0+35,{steps:6}); await page.mouse.up();
    assert.notDeepEqual((await state()).center,start.center);
    await page.mouse.wheel(0,-140);
    await page.waitForFunction(()=>lab.snapshot().zoom>1.6);
    await click('.tf-fit');
    assert.equal((await state()).zoom,1);
    // A user can pan even before zooming. Scrubbing back to an off-frame
    // stop must bring the true localization back into view.
    const viewEl=page.locator('.tf-viewport');
    await viewEl.focus();
    for (let i=0;i<9;i++) await viewEl.press('ArrowRight');
    await slider.press('Home');
    const cursor=await page.locator('.tf-rover').boundingBox();
    assert(cursor.x>view.x && cursor.x+cursor.width<view.x+view.width);
    await slider.fill('672');
    await click('.tf-fit');
    if (width===390) {
      const cdp=await page.context().newCDPSession(page);
      const touchEvent=(type,d)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:d?
        [-d,d].map((n,id)=>({x:view.width/2+n,y:view.y+view.height/2,id})) : []});
      await touchEvent('touchStart',40);
      await touchEvent('touchMove',66);
      await touchEvent('touchEnd');
      assert((await state()).zoom>1.4);
      await capture('pinch');
      await cdp.detach();
    }
    await click('.tf-ground');
    assert.equal(await page.evaluate(()=>result.site),'mars-three-forks');
    assert.equal(await page.locator('.tf-depot').count(),0);
    await click('#open');
    await page.waitForSelector('.tf-depot');
    await page.keyboard.press('Escape');
    await page.waitForSelector('.tf-depot',{state:'detached'});
    assert.equal(await page.evaluate(()=>result.closed),1);
    assert.equal(await page.evaluate(()=>document.activeElement.id),'open');
    missing=true;
    await page.reload(); // discard the previous document’s decoded <img> objects
    await click('#open');
    await page.waitForSelector('.tf-map-status');
    await page.waitForSelector('.tf-photo em');
    await click('.lab-more-toggle');
    await click('[data-map="tube"]');
    await page.waitForFunction(()=>lab.snapshot().mode==='route');
    await click('.tf-prev');
    assert.equal((await state()).station,9);
    await page.evaluate(()=>{ac.abort();lab.dispose();});
    assert.equal(await page.evaluate(()=>result.closed),0);
    assert.equal(await page.locator('.tf-depot').count(),0);
    assert.deepEqual(errors,[]);
    await page.close();
    console.log('PASS',width,height);
  }
} finally {await browser.close()}
