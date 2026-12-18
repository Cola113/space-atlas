import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import sharp from 'sharp';
import {launchBrowser} from './browser-launch.mjs';

const base=process.env.ATLAS_URL||'http://127.0.0.1:5389';
const output=new URL('../test-results/observatory-lifecycle/',import.meta.url);
await mkdir(output,{recursive:true});
const report={passed:false,viewports:[]};
const browser=await launchBrowser();
let page;
const state=()=>page.evaluate(()=>window.pillarsAtlas.snapshot());
const paint=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
const ready=async()=>{
  await page.waitForFunction(()=>window.pillarsAtlas?.snapshot().ready&&!window.pillarsAtlas.snapshot().disposed);
  await page.locator('#loading').waitFor({state:'hidden'});await paint();
};
const cloudPixels=async()=>sharp(await page.locator('#pillars-3d-canvas').screenshot({style:'#app > :not(canvas){visibility:hidden!important}'})).resize(144,90).removeAlpha().raw().toBuffer();
const range=async(selector,value)=>{
  await page.locator(selector).evaluate((el,v)=>{el.value=String(v);el.dispatchEvent(new Event('input',{bubbles:true}));},value);await paint();
};
const shot=async name=>page.screenshot({path:fileURLToPath(new URL(name+'.png',output))});
const samePose=(a,b)=>assert.ok(a?.length===7&&a.every((v,i)=>Math.abs(v-b[i])<1e-6),JSON.stringify({actual:a,expected:b}));
async function leaveAndReturn(expected) {
  await page.evaluate(()=>{
    addEventListener('pagehide',()=>sessionStorage.setItem('atlas-test-observatory-cleanup',JSON.stringify({
      state:window.pillarsAtlas.snapshot(),deleted:window.deletedObservatoryResources,
    })),{once:true});
  });
  await page.locator('#scene-switcher').click();
  await page.locator('#scene-menu [data-scene-link="orion-nebula"]').click();
  await page.waitForURL('**/orion-nebula/');
  await page.waitForFunction(()=>window.orionAtlas?.snapshot().ready);
  const cleanup=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('atlas-test-observatory-cleanup')));
  assert.equal(cleanup.state.disposed,true);assert.equal(cleanup.state.ready,false);
  await page.goBack();await ready();
  if(expected.mainMode==='pillars'&&expected.pillarsView==='3d')await page.waitForFunction(()=>!!window.pillarsAtlas.snapshot().flightPose);
  const restored=await state();
  for(const key of ['mainMode','pillarsView','structure','trappistView','trappistPlanet','transit'])assert.deepEqual(restored[key],expected[key],key+' history restore');
  if(expected.mainMode==='pillars'&&expected.flightPose)samePose(restored.flightPose,expected.flightPose);
  return cleanup;
}
try {
  for(const [width,height] of [[1440,900],[390,844],[640,360]]) {
    const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:width<500?2:1,reducedMotion:'reduce'});
    page=await context.newPage();page.setDefaultTimeout(20000);
    const errors=[];page.on('pageerror',error=>errors.push(error.message));
    await page.addInitScript(()=>{
      window.deletedObservatoryResources={textures:0,programs:0};
      for(const [method,key] of [['deleteTexture','textures'],['deleteProgram','programs']]){
        const original=WebGL2RenderingContext.prototype[method];
        WebGL2RenderingContext.prototype[method]=function(value){if(value)window.deletedObservatoryResources[key]++;return original.call(this,value);};
      }
    });
    await page.goto(base+'/pillars-of-creation/?mode=pillars&view=3d');await ready();
    await page.waitForFunction(()=>!!window.pillarsAtlas.snapshot().flightPose);
    await page.click('#structure-toggle');await page.selectOption('#structure-part','1');
    await page.check('#structure-isolate');await range('#structure-opacity',43);
    await page.check('#structure-clip');await range('#structure-cut',63);
    await page.locator('#structure-focus').click();await paint();
    const before=await state(),pixels=await cloudPixels();
    await page.evaluate(()=>{
      const gl=document.getElementById('pillars-3d-canvas').getContext('webgl2');
      window.observatoryContextLoss=gl.getExtension('WEBGL_lose_context');
      if(!window.observatoryContextLoss)throw Error('Context-loss extension unavailable');
      window.observatoryContextLoss.loseContext();
    });
    await page.waitForFunction(()=>window.pillarsAtlas.snapshot().contextLost&&window.pillarsAtlas.snapshot().pillarsView==='compare');
    assert.ok(await page.locator('[data-pillars-view="3d"]').isDisabled());
    assert.ok(await page.locator('#pillars-canvas').isVisible());
    await shot('fallback-'+width);
    await page.waitForTimeout(200);
    await page.evaluate(()=>window.observatoryContextLoss.restoreContext());
    await page.waitForFunction(()=>!window.pillarsAtlas.snapshot().contextLost);
    assert.ok(await page.locator('[data-pillars-view="3d"]').isEnabled());
    await page.click('[data-pillars-view="3d"]');
    await page.waitForFunction(()=>!!window.pillarsAtlas.snapshot().flightPose);await paint();
    const recovered=await state();samePose(recovered.flightPose,before.flightPose);
    assert.deepEqual(recovered.structure,before.structure);
    const afterPixels=await cloudPixels();
    assert.ok(pixels.equals(afterPixels),'restoring the same GPU view changed cloud pixels');
    await shot('recovered-'+width);
    const m16Cleanup=await leaveAndReturn(recovered);
    assert.ok(m16Cleanup.deleted.textures>=2&&m16Cleanup.deleted.programs>=2,JSON.stringify(m16Cleanup.deleted));
    await page.evaluate(()=>{window.pillarsAtlas.setMainMode('trappist1');window.pillarsAtlas.setTrappistView('transit');});await paint();
    await page.selectOption('#transit-planet','g');
    if(await page.locator('#transit-play').textContent()==='暂停')await page.click('#transit-play');
    await range('#transit-time',674);await range('#transit-impact',96);
    const transitBefore=await state();
    const transitCleanup=await leaveAndReturn(transitBefore);
    await shot('transit-history-'+width);
    await page.waitForTimeout(150);assert.deepEqual((await state()).transit,transitBefore.transit,'paused transit resumed after history return');
    await page.click('#mode-pillars');await page.waitForFunction(()=>!!window.pillarsAtlas.snapshot().flightPose);
    samePose((await state()).flightPose,recovered.flightPose);
    assert.deepEqual((await state()).structure,recovered.structure,'inactive M16 state was lost during transit history restore');
    assert.deepEqual(errors,[]);
    report.viewports.push({width,height,contextLossFallback:true,contextRestorePoseAndPixels:true,m16History:true,transitHistory:true,
      m16Cleanup:m16Cleanup.deleted,transitCleanup:transitCleanup.deleted,passed:true});
    console.log(JSON.stringify({width,contextAndHistoryPassed:true}));await context.close();
  }
  // A failed volume request keeps the observation plate available and permits
  // a fresh user-initiated retry after the resource becomes reachable again.
  const context=await browser.newContext({viewport:{width:1440,height:900},reducedMotion:'reduce'});
  page=await context.newPage();
  await page.route('**/pillars-of-creation/volume.bin',route=>route.fulfill({status:503,body:'temporarily unavailable'}));
  await page.goto(base+'/pillars-of-creation/?mode=pillars&view=3d');await ready();
  await page.waitForFunction(()=>window.pillarsAtlas.snapshot().pillarsView==='compare');
  assert.ok(await page.locator('#pillars-canvas').isVisible());
  await page.unroute('**/pillars-of-creation/volume.bin');await page.click('[data-pillars-view="3d"]');
  await page.waitForFunction(()=>!!window.pillarsAtlas.snapshot().flightPose);
  await shot('volume-retry');await context.close();
  report.volumeRetry=true;

  // Leaving while the volume stream is pending must abort its request and
  // release its renderer. Returning starts a fresh, usable 3D observation.
  const pendingContext=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
  page=await pendingContext.newPage();
  await page.addInitScript(()=>{
    const original=window.fetch;
    window.fetch=function(input,init){
      if(String(input).includes('/pillars-of-creation/volume.bin'))init?.signal?.addEventListener('abort',()=>sessionStorage.setItem('atlas-test-volume-aborted','yes'),{once:true});
      return original.call(this,input,init);
    };
  });
  let sawRequest,releaseRequest;
  const requested=new Promise(resolve=>{sawRequest=resolve;});
  const released=new Promise(resolve=>{releaseRequest=resolve;});
  await page.route('**/pillars-of-creation/volume.bin',async route=>{
    sawRequest();await released;await route.continue().catch(()=>{});
  });
  await page.goto(base+'/pillars-of-creation/?mode=pillars&view=3d');await ready();await requested;
  assert.ok(await page.locator('#flight-loading').isVisible());
  await page.locator('#scene-switcher').click();await page.locator('#scene-menu [data-scene-link="orion-nebula"]').click();
  await page.waitForURL('**/orion-nebula/');await page.waitForFunction(()=>window.orionAtlas?.snapshot().ready);
  assert.equal(await page.evaluate(()=>sessionStorage.getItem('atlas-test-volume-aborted')),'yes','pending volume fetch was not aborted');
  releaseRequest();await page.unroute('**/pillars-of-creation/volume.bin');
  await page.goBack();await ready();await page.waitForFunction(()=>!!window.pillarsAtlas.snapshot().flightPose);
  assert.equal((await state()).pillarsView,'3d');await shot('pending-volume-history');await pendingContext.close();
  report.pendingVolumeAbortAndRetry=true;report.passed=true;
} catch(error) {
  report.error=String(error.stack||error);console.error(error);process.exitCode=1;
  try{await shot('failure');report.state=await state();}catch{}
} finally {
  await writeFile(new URL('report.json',output),JSON.stringify(report,null,2));await browser.close();
}
