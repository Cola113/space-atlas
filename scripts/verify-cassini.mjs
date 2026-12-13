// Production-compile just the E-21 entry, then exercise the public launcher
// contract under the same CSS and raw maps. No running server or network access.
import { build } from 'vite';
import { PNG } from 'pngjs';
import { mkdir, readFile } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import assert from 'node:assert/strict';
import { launchBrowser } from './browser-launch.mjs';
import atlas from '../vite.config.js';

const root = resolve('public'), out = 'test-results/cassini';
await mkdir(out,{recursive:true});
const result = await build({
  configFile:false, publicDir:false, logLevel:'error',
  plugins:atlas.plugins.filter(p=>p.name==='split-body-shapes'),
  build:{
    target:'es2022', write:false, cssCodeSplit:false,
    rollupOptions:{
      input:resolve('solar-system/src/missions/cassini.js'), preserveEntrySignatures:'strict',
      output:{entryFileNames:'cassini.js'},
    },
  },
});
const bundle = new Map(result.output.map(x=>['/'+x.fileName,x.code??x.source]));
const styles = (await Promise.all(['style','controls-layout'].map(name=>
  readFile('solar-system/src/'+name+'.css','utf8')))).join('\n');
const css = [...bundle.keys()].find(k=>k.endsWith('.css'));
const html = `<!doctype html><html lang="zh-CN">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>${styles}</style><link rel="stylesheet" href="${css}">
<body><button id="origin">观测实验室</button>
<script type="module">
  import { openCassini } from './cassini.js';
  window.openCassini=openCassini;
  window.closedCount=0;
  window.launch=async()=>{
    document.querySelector('#origin').focus();
    window.controller=new AbortController();
    window.mission=await openCassini({signal:window.controller.signal,onClose:()=>window.closedCount++});
  };
</script></body></html>`;

const browser=await launchBrowser();
const sizes = [['pc',1440,900],['phone',390,844],['short',640,360],['tiny',568,320],['small',320,568]];
async function fixture([label,width,height],opts={}) {
  const touch=label!=='pc';
  const page=await browser.newPage({
    viewport:{width,height}, isMobile:touch, hasTouch:touch,
    deviceScaleFactor:touch?2:1, reducedMotion:'reduce',
  });
  const errors=[], requests=[];
  page.setDefaultTimeout(8000);
  page.on('pageerror',e=>{errors.push(e.message); console.error(e);});
  page.on('console',m=>{
    if(m.type()==='error' && !m.text().startsWith('Failed to load resource') && !opts.noGL) {
      console.error(m.text());errors.push(m.text());
    }
    if(m.type()==='warning' && !opts.noGL && m.text().startsWith('Cassini')) console.warn(m.text());
  });
  await page.route('**/*', async route=>{
    const {origin,pathname}=new URL(route.request().url());
    if(origin!=='http://cassini.test')return route.abort();
    requests.push(pathname);
    if(pathname==='/') return route.fulfill({body:html,contentType:'text/html;charset=UTF-8'});
    if(pathname.endsWith('.bin') && bundle.has(pathname)){
      if(opts.failCraft)return route.abort();
      return route.fulfill({body:Buffer.from(bundle.get(pathname)),contentType:'application/octet-stream'});
    }
    if(bundle.has(pathname))return route.fulfill({body:bundle.get(pathname),
      contentType:pathname.endsWith('.css')?'text/css':'text/javascript'});
    if(opts.failIce && pathname.endsWith('2k_enceladus.jpg'))return route.abort();
    const path=resolve(root,'.'+pathname);
    if(!path.startsWith(root+sep))return route.abort();
    try{return await route.fulfill({path});}catch{return route.abort();}
  });
  if(opts.noGL) await page.addInitScript(()=>{
    const get=HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext=function(type,...args){
      return type.startsWith('webgl')?null:get.call(this,type,...args);
    };
  });
  await page.goto('http://cassini.test/');
  await page.waitForFunction(()=>window.launch);
  assert.ok(!requests.some(q=>q.match(/textures|sky|cassini-b.*\.bin/)));
  await page.evaluate(()=>window.launch());
  await page.waitForLoadState('networkidle');
  const snapshot=()=>page.evaluate(()=>window.mission.snapshot());
  const button=async s=>touch?page.locator(s).tap():page.locator(s).click();
  const click=name=>button('.e21-'+name);
  const camera=name=>button('[data-view="'+name+'"]');
  const shot=async name=>page.screenshot({path:out+'/'+label+'-'+name+'.png',scale:'css'});
  const painted=async()=>page.evaluate(()=>new Promise(resolve=>
    requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
  if(opts.noGL) await page.waitForSelector('.e21-error');
  else await page.waitForFunction(()=>window.mission.snapshot().rendered>0 && window.mission.snapshot().resolution!==0);
  await painted();
  if(!opts.noGL){
    assert.equal(await page.locator('.e21-strip').isVisible(),false);
    assert.equal(await page.locator('.e21-reading').isVisible(),false);
    if(!opts.failCraft)await page.waitForFunction(()=>window.mission.snapshot().marker?.hasModel);
    await shot(opts.failIce?'missing-ice':opts.failCraft?'missing-orbiter':'play');
    await button('.lab-more-toggle');
    await painted();
  }
  return {page,snapshot,click,camera,shot,painted,errors,requests,touch};
}

async function drag(page,touch,from,to,pan=false){
  if(!touch){
    const button=pan?'right':'left';
    await page.mouse.move(from.x,from.y);
    await page.mouse.down({button});
    await page.mouse.move(to.x,to.y,{steps:5});
    await page.mouse.up({button});
    return;
  }
  const client=await page.context().newCDPSession(page);
  for(let i=0;i<=6;i++){
    const x=from.x+(to.x-from.x)*i/5,y=from.y+(to.y-from.y)*i/5;
    const dx=29+4*i;
    const touchPoints=pan?[{id:0,x:x-dx,y},{id:1,x:x+dx,y}]:[{id:0,x,y}];
    await client.send('Input.dispatchTouchEvent',{
      type:i===0?'touchStart':i===6?'touchEnd':'touchMove', touchPoints:i===6?[]:touchPoints
    });
  }
  await client.detach();
}

function different(a,b){
  let n=0;
  for(let i=0;i<a.data.length;i+=4) if(Math.abs(a.data[i+2]-b.data[i+2])>=8)n++;
  return n;
}

async function exercise(size){
  const [label,width,height]=size;
  const {page,snapshot,shot,painted,click,camera,errors,requests,touch}=await fixture(size);
  await shot('open');
  const initial=await snapshot();
  assert.equal(initial.mode,'crossing');
  assert.equal(initial.utcMs,Date.parse('2015-10-28T15:22:29.541Z'));
  assert.ok(initial.marker.hasModel && initial.marker.radius>12 && !initial.playing);
  await click('tools');await painted();
  const from=await snapshot();
  assert.ok(await page.locator('.e21-handle').isVisible());
  await drag(page,touch,from.marker,{x:width*.5,y:from.marker.y});
  await painted();
  const inPlume=await snapshot();
  assert.ok(!inPlume.playing && Math.abs(inPlume.utcMs-initial.utcMs-12000)<700,'direct drag into plume');
  assert.ok(inPlume.marker.x>from.marker.x+width*.1 && inPlume.marker.radius>from.marker.radius,'ship crosses, camera moves closer');
  await shot('in-plume');
  await drag(page,touch,inPlume.marker,from.marker);
  await painted();
  assert.ok(Math.abs((await snapshot()).utcMs-initial.utcMs)<300,'reverse drag');
  await click('tools');await click('near');await painted();
  const first=await snapshot();
  assert.equal(first.utcMs,Date.parse('2015-10-28T15:22:41.541Z'));
  assert.equal(first.altitudeKm.toFixed(1),'48.7');
  assert.equal(first.reading.c2,36);
  assert.ok(first.marker.visible && first.utcMs===first.reading.utcMs+988);
  assert.equal(await page.locator('.e21-strip svg circle:not(.e21-sample)').count(),121);
  assert.equal(await page.locator('.e21-marker>i').isVisible(),false);
  const layout=await page.evaluate(()=>{
    const root=document.querySelector('#cassini-e21');
    return [...root.querySelectorAll('button,select,.e21-strip')].filter(e=>{
      const r=e.getBoundingClientRect();
      if(!r.width)return false;
      const center=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
      return r.left<0||r.right>innerWidth||r.bottom>innerHeight||!e.contains(center);
    }).map(e=>e.className);
  });
  assert.deepEqual(layout,[],label+' clipped controls');
  const {top,bottom}=first.bounds;
  const surface=async()=>PNG.sync.read(await page.screenshot({scale:'css',
    clip:{x:0,y:Math.ceil(top),width,height:Math.floor(bottom-top)-1}}));
  const image=await surface();
  await painted();
  assert.equal((await snapshot()).rendered,first.rendered,'no idle rendering');
  await click('plume');await painted();
  const jets=different(image,await surface());
  assert.ok(jets>25,'actual plume pixels');
  await click('aid');await painted();
  assert.ok(different(image,await surface())>width,'lit ice');
  if(label==='pc')await shot('night');
  await click('aid');await click('plume');
  assert.equal(requests.filter(x=>x.includes('4k_enceladus')).length,touch?0:1);
  await camera('follow'); await painted();
  if(!touch) await page.waitForFunction(()=>window.mission.snapshot().resolution===4);
  await shot('follow');
  assert.ok((await snapshot()).mode==='follow' && (await snapshot()).utcMs===first.utcMs);
  await camera('wide'); await painted(); await shot('wide');
  const slider=page.locator('.e21-strip');
  await slider.press('End'); await painted();
  const end=await snapshot();
  assert.equal(end.utcMs,Date.parse('2015-10-28T15:25:42Z'));
  assert.ok(await page.locator('.e21-marker>i').isVisible());
  await slider.press('Home');await painted();
  const start=await snapshot();
  assert.equal(start.utcMs,end.utcMs-360000);
  assert.ok(await page.locator('.e21-marker>i').isVisible());
  await drag(page,touch,start.marker,end.marker);await painted();
  assert.ok(Math.abs((await snapshot()).utcMs-end.utcMs)<2500,'trajectory hit test');
  await click('near'); await painted();
  assert.equal((await snapshot()).utcMs,first.utcMs,'first tap after scrub');
  await camera('pole');await painted();
  const pole=await snapshot(),poleImage=await surface();
  const anchor={x:Math.round(width*.35),y:Math.round(top+.26*(bottom-top))};
  await drag(page,touch,anchor,{x:anchor.x+65,y:anchor.y+32});await painted();
  assert.notEqual((await snapshot()).az,pole.az,'real orbit gesture');
  assert.ok(different(poleImage,await surface())>width,'real orbit pixels');
  await drag(page,touch,anchor,{x:anchor.x+23,y:anchor.y+17},true);
  if(!touch){
    await page.mouse.move(anchor.x,anchor.y);
    await page.mouse.wheel(0,-212);
  }
  await painted();
  const moved=await snapshot();
  assert.ok(moved.zoom>1.1 && Math.hypot(...moved.pan)>1,'pinch/wheel and pan');
  assert.equal(moved.utcMs,first.utcMs);
  await click('reset'); await painted();
  assert.equal((await snapshot()).zoom,1,'first tap after gesture');
  await camera('saturn');
  await page.waitForFunction(()=>window.mission.snapshot().saturnMaps);
  await painted();await shot('saturn');
  await camera('pole');await painted();
  await click('detail');await painted();await shot('detail');
  assert.equal((await snapshot()).detail,true);
  await click('reading');
  assert.equal((await snapshot()).utcMs,first.reading.utcMs);
  await page.locator('.e21-reading').press('ArrowRight');
  assert.equal((await snapshot()).reading.c2,28);
  await slider.press('ArrowLeft');
  assert.equal((await snapshot()).utcMs,first.utcMs+4730);
  const box=await slider.boundingBox();
  await drag(page,touch,{x:box.x+box.width*.4,y:box.y+7},{x:box.x+box.width*.7,y:box.y+7});
  await painted();
  const scrubbed=await snapshot();
  assert.ok(Math.abs(scrubbed.utcMs-first.utcMs-8000)<250,'40 s time ruler');
  await click('play');
  await page.waitForFunction(t=>window.mission.snapshot().utcMs>t+80,scrubbed.utcMs);
  await click('play');
  assert.equal((await snapshot()).playing,false);
  await click('detail');
  assert.equal((await snapshot()).detail,false);
  await click('near');
  await click('info'); await shot('info');
  await page.locator('.e21-guide nav a').last().scrollIntoViewIfNeeded();
  assert.ok(await page.locator('.e21-guide button').isVisible());
  await page.keyboard.press('Escape');await painted();
  assert.ok(await page.locator('#cassini-e21').isVisible());
  await click('tools'); await painted();
  await click('probe'); await painted();
  assert.equal((await snapshot()).mode,'follow');
  await click('probe');await painted();
  assert.equal((await snapshot()).mode,'crossing');
  await click('forward');
  await page.waitForFunction(t=>window.mission.snapshot().utcMs>t+600,first.utcMs);
  const next=await snapshot();
  assert.ok(next.playing && next.utcMs<first.utcMs+14000,'continuous fly-through, not an endpoint cut');
  await click('back');
  await page.waitForFunction(t=>window.mission.snapshot().utcMs<t-100,next.utcMs);
  await click('back');await painted();
  const paused=await snapshot();
  assert.equal(paused.playing,false);
  await click('tools');await click('tools');
  assert.equal((await snapshot()).utcMs,paused.utcMs,'preserve flight while using controls');
  const point=paused.marker;
  if(touch)await page.touchscreen.tap(point.x,point.y);else await page.mouse.click(point.x,point.y);
  await page.waitForFunction(()=>window.mission.snapshot().playing);
  await click('forward');await painted();
  assert.equal((await snapshot()).playing,false);
  await click('exit');await painted();
  assert.ok(await page.evaluate(()=>window.closedCount===1 && !!document.querySelector('#origin:focus') &&
    !document.querySelector('#cassini-e21') && document.body.style.overflow===''));
  if(touch)assert.ok(!requests.some(x=>x.includes('4k_enceladus')));
  console.log(label, width+'×'+height, 'plume pixels',jets,'orbit/pan/zoom/play/scrub/cleanup pass');
  assert.deepEqual(errors,[]);
  await page.close();
}

async function recovery(){
  const flags={failIce:true};
  const {page,click,snapshot,errors,shot}=await fixture(sizes[3],flags);
  assert.equal((await snapshot()).resolution,-1);
  await shot('missing');
  flags.failIce=false;
  await click('alert');
  await page.waitForFunction(()=>window.mission.snapshot().resolution>0);
  assert.equal(await page.locator('.e21-alert').isVisible(),false);
  await page.evaluate(()=>{
    document.querySelector('.e21-sky').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext();
  });
  await page.waitForSelector('.e21-error');
  await page.locator('.e21-strip').press('Home');
  assert.equal((await snapshot()).reading.c2,0);
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(()=>window.closedCount),1);
  assert.ok(await page.evaluate(async()=>{
    const cancel=new AbortController();
    const started=window.openCassini({signal:cancel.signal});
    cancel.abort();
    try{await started;return false;}catch(e){return e.name==='AbortError';}
  }));
  await page.evaluate(async()=>{
    await window.launch();window.controller.abort();window.mission.dispose();
  });
  assert.equal(await page.locator('#cassini-e21').count(),0);
  assert.equal(await page.evaluate(()=>window.closedCount),1);
  assert.deepEqual(errors,[]);
  await page.close();

  const modelFlags={failCraft:true};
  const fallback=await fixture(sizes[2],modelFlags);
  assert.equal((await fallback.snapshot()).marker.hasModel,false);
  assert.ok(await fallback.page.locator('.e21-alert').isVisible());
  modelFlags.failCraft=false;
  await fallback.click('alert');
  await fallback.page.waitForFunction(()=>window.mission.snapshot().marker.hasModel);
  assert.equal(await fallback.page.locator('.e21-alert').isVisible(),false);
  assert.deepEqual(fallback.errors,[]);
  await fallback.click('exit');
  await fallback.page.close();

  const noGL=await fixture(sizes[1],{noGL:true});
  assert.equal((await noGL.snapshot()).rendered,0);
  await noGL.shot('nogl');
  await noGL.click('reading');
  assert.equal((await noGL.snapshot()).utcMs,Date.parse('2015-10-28T15:22:40.553Z'));
  await noGL.click('exit');
  assert.deepEqual(noGL.errors,[]);
  await noGL.page.close();
  console.log('map + model retry/context loss/abort/reopen/no WebGL pass');
}

try {
  for (const size of sizes) await exercise(size);
  await recovery();
}finally{await browser.close();}
