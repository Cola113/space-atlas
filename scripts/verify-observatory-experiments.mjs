import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import sharp from 'sharp';
import {launchBrowser} from './browser-launch.mjs';

const base=process.env.ATLAS_URL||'http://127.0.0.1:5389';
const output=new URL('../test-results/observatory-experiments/',import.meta.url);
await mkdir(output,{recursive:true});
const browser=await launchBrowser();
const report={passed:false,browser:browser.version(),orbit:[],transit:[],structure:[],sky:[]};
let page;
const shot=async name=>page.screenshot({path:fileURLToPath(new URL(name+'.png',output))});
// A canvas locator screenshot includes translucent UI drawn above the canvas.
// Hide those overlays while comparing the rendered volume itself.
const cloudPixels=async()=>sharp(await page.locator('#pillars-3d-canvas').screenshot({
  style:'#app > :not(canvas) { visibility:hidden!important; }',
})).resize(144,90).removeAlpha().raw().toBuffer();
const state=()=>page.evaluate(()=>window.pillarsAtlas.snapshot());
const paint=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
const accessibleNames=async()=>{
  const cdp=await page.context().newCDPSession(page);
  try {
    const {nodes}=await cdp.send('Accessibility.getFullAXTree');
    const roles=new Set(['button','link','checkbox','combobox','slider','tab','DisclosureTriangle','Canvas']);
    const controls=nodes.filter(node=>!node.ignored&&roles.has(node.role?.value));
    assert.ok(controls.length>10,'accessible controls missing');
    assert.deepEqual(controls.filter(node=>!node.name?.value?.trim()).map(node=>({role:node.role?.value,id:node.backendDOMNodeId})),[],'unnamed accessible controls');
    return controls.map(node=>({role:node.role.value,name:node.name.value}));
  } finally { await cdp.detach(); }
};
const range=async(selector,value)=>{
  await page.locator(selector).evaluate((el,v)=>{el.value=String(v);el.dispatchEvent(new Event('input',{bubbles:true}));},value);
  await paint();
};
const checkHit=async selector=>{
  await page.locator(selector).scrollIntoViewIfNeeded();
  const result=await page.locator(selector).evaluate(el=>{
    const r=el.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
    return {visible:el.checkVisibility(),hit:el.contains(hit),left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height,viewport:[innerWidth,innerHeight]};
  });
  assert.ok(result.visible&&result.hit,selector+' '+JSON.stringify(result));
  assert.ok(result.left>=-.5&&result.right<=result.viewport[0]+.5&&result.top>=-.5&&result.bottom<=result.viewport[1]+.5,selector+' out of viewport '+JSON.stringify(result));
  assert.ok(result.width>=43.9&&result.height>=43.9,selector+' target too small');
  return result;
};
async function open(width,height,reducedMotion='reduce') {
  const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:width<500?2:1,reducedMotion,hasTouch:width<500,isMobile:width<500});
  page=await context.newPage();page.setDefaultTimeout(15000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  await page.addInitScript(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async url=>{window.copiedObservation=url;}}}));
  return {context,errors};
}
async function go(path) {
  await page.goto(base+path,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.pillarsAtlas?.snapshot().ready);
  await paint();
}
async function shareRoundTrip(keys) {
  const before=await state();await page.click('#btn-share');
  await page.waitForFunction(()=>typeof window.copiedObservation==='string');
  const url=await page.evaluate(()=>window.copiedObservation);
  await page.goto(url);await page.waitForFunction(()=>window.pillarsAtlas?.snapshot().ready);
  if(before.pillarsView==='3d'&&before.mainMode==='pillars') await page.waitForFunction(()=>!!window.pillarsAtlas.snapshot().flightPose);
  await paint();const after=await state();
  for(const key of keys) {
    if(key==='flightPose')assert.ok(after[key].every((v,i)=>Math.abs(v-before[key][i])<1e-6),key+' share round trip');
    else assert.deepEqual(after[key],before[key],key+' share round trip');
  }
  return url;
}
async function pausedFrames(label) {
  await paint();const frames=(await state()).frames;
  await page.waitForTimeout(250);
  assert.equal((await state()).frames,frames,label+' rendered while paused');
}
async function stellarPixels(reference=false) {
  return page.locator('#transit-canvas').evaluate((canvas,reference)=>{
    const ctx=canvas.getContext('2d'),p=ctx.getImageData(0,0,canvas.width,Math.floor(canvas.height*.61)).data;
    if(reference){canvas.stellarReference=p;return;}
    const full=canvas.stellarReference,scaleX=canvas.width/canvas.clientWidth,scaleY=canvas.height/canvas.clientHeight;
    const cx=canvas.clientWidth*.5*scaleX,cy=canvas.clientHeight*.30*scaleY;
    const radius=Math.max(18,Math.min(canvas.clientWidth*.235,canvas.clientHeight*.20))*scaleX;
    const left=Math.max(0,Math.floor(cx-radius)),right=Math.min(canvas.width,Math.ceil(cx+radius));
    const top=Math.max(0,Math.floor(cy-radius)),bottom=Math.min(Math.floor(canvas.height*.61),Math.ceil(cy+radius));
    let total=0,loss=0;
    for(let y=top;y<bottom;y++)for(let x=left;x<right;x++)if((x-cx)**2+(y-cy)**2<=radius**2){
      const i=(y*canvas.width+x)*4;
      const ref=full[i]*.2126+full[i+1]*.7152+full[i+2]*.0722;
      const now=p[i]*.2126+p[i+1]*.7152+p[i+2]*.0722;
      total+=ref;loss+=ref-now;
    }
    return loss/total;
  },reference);
}
try {
  for(const [width,height] of [[1440,900],[390,844],[320,568],[640,360]]) {
    const {context,errors}=await open(width,height);
    await go('/pillars-of-creation/?mode=trappist1&tpview=transit&planet=e&playing=0&transit=.5&impact=.25');
    assert.equal((await state()).trappistView,'transit');
    assert.ok(await page.locator('#trappist-canvas').isHidden());
    assert.ok(await page.locator('#trappist-card').isHidden());
    await pausedFrames('transit');
    const accessibility=await accessibleNames();
    await checkHit('#transit-planet');
    await checkHit('#transit-band');
    await checkHit('#transit-play');await checkHit('#transit-replay');await checkHit('#transit-speed');
    const planets=[];
    for(const id of ['b','c','d','e','f','g','h']) {
      await page.selectOption('#transit-planet',id);await paint();
      assert.equal((await state()).trappistPlanet,id);
      const depth=await page.locator('#transit-max-depth').textContent();
      const duration=await page.locator('#transit-duration').textContent();
      assert.ok(Number.parseFloat(depth)>3000&&Number.parseFloat(depth)<9000,depth);
      assert.ok(Number.parseFloat(duration)>15&&Number.parseFloat(duration)<100,duration);
      planets.push({id,depth,duration});
    }
    await page.selectOption('#transit-planet','e');
    const defaultImpact=await page.locator('#transit-impact').inputValue();
    assert.ok(Math.abs(Number(defaultImpact)-19.1)<.01,'selecting planet e restores its measured impact parameter');
    const shortwaveDepth=await page.locator('#transit-max-depth').textContent();
    await page.selectOption('#transit-band','irac-45');await paint();
    assert.equal((await state()).transit.band,'irac-45');
    const longwaveDepth=await page.locator('#transit-max-depth').textContent();
    assert.notEqual(longwaveDepth,shortwaveDepth,'band-specific limb darkening changes the model profile');
    await page.selectOption('#transit-band','irac-36');await paint();
    // Exercise browser pointer capture and the real curve hit area, including
    // touch seeking on portrait devices. Holding a drag freezes time only
    // until release and preserves the original play/pause intent.
    const canvasBox=await page.locator('#transit-canvas').boundingBox();
    const chartLeft=canvasBox.width<400?49:63,chartRight=canvasBox.width-22;
    const point=fraction=>({x:canvasBox.x+chartLeft+(chartRight-chartLeft)*fraction,y:canvasBox.y+canvasBox.height*.75});
    await page.mouse.move(point(.3).x,point(.3).y);await page.mouse.down();
    await page.mouse.move(point(.72).x,point(.72).y,{steps:6});await page.mouse.up();await paint();
    assert.ok(Math.abs((await state()).transit.progress-.72)<.005,'pointer drag missed the curve');
    if(width<500){await page.touchscreen.tap(point(.43).x,point(.43).y);await paint();assert.ok(Math.abs((await state()).transit.progress-.43)<.005,'touch seek missed the curve');}
    await page.click('#transit-play');await paint();
    await page.mouse.move(point(.37).x,point(.37).y);await page.mouse.down();await paint();
    const held=(await state()).transit.progress;await page.waitForTimeout(160);
    assert.equal((await state()).transit.progress,held,'time advanced during curve dragging');
    await page.mouse.up();await page.waitForTimeout(160);
    assert.ok((await state()).transit.progress>held,'curve release did not resume playback');
    await page.click('#transit-play');await range('#transit-time',500);
    await page.locator('#transit-canvas').focus();await page.keyboard.press('ArrowRight');await paint();
    assert.ok(Math.abs((await state()).transit.progress-.505)<1e-9);
    await page.keyboard.press('Shift+ArrowLeft');await paint();
    assert.ok(Math.abs((await state()).transit.progress-.455)<1e-9);
    await page.keyboard.press('Space');await page.waitForTimeout(160);
    const moving=(await state()).transit.progress;
    assert.ok(moving>.455);
    await page.keyboard.press('Space');await paint();await pausedFrames('keyboard pause');
    await checkHit('#transit-time');
    await page.locator('#transit-time').press('Home');await paint();
    assert.equal((await state()).transit.progress,0);
    assert.equal(await page.locator('#transit-depth').textContent(),'0 ppm');
    await page.locator('#transit-time').press('End');await paint();
    assert.equal((await state()).transit.progress,1);
    await range('#transit-time',500);
    await checkHit('#transit-impact');
    await page.locator('#transit-impact').press('End');await paint();
    assert.equal((await state()).transit.impact,1.2);
    assert.equal(await page.locator('#transit-depth').textContent(),'0 ppm');
    assert.equal(await page.locator('#transit-duration').textContent(),'无凌星');
    await page.locator('#transit-impact').press('Home');await paint();
    assert.equal((await state()).transit.impact,0);
    assert.equal(await page.locator('#transit-impact').getAttribute('aria-valuetext'),'0.000 倍恒星半径');
    await page.locator('#transit-canvas').focus();await page.keyboard.press('r');await paint();
    assert.equal((await state()).transit.progress,0,'R did not rewind the transit experiment');
    await range('#transit-time',500);
    let measuredDiscRatio;
    if(width===1440) {
      await range('#transit-time',0);await stellarPixels(true);
      await range('#transit-time',500);measuredDiscRatio=await stellarPixels();
      const numeric=Number.parseFloat(await page.locator('#transit-depth').textContent())/1e6;
      assert.ok(Math.abs(measuredDiscRatio/numeric-1)<.12,JSON.stringify({measuredDiscRatio,numeric}));
    }
    await range('#transit-impact',25);
    await page.locator('#transit-panel').evaluate(el=>el.scrollTop=0);await paint();
    await shot('transit-'+width);
    await page.locator('.transit-settings a').last().scrollIntoViewIfNeeded();
    await checkHit('.transit-settings a:last-child');await shot('transit-model-'+width);
    await page.locator('#transit-panel').evaluate(el=>el.scrollTop=0);
    const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth);
    assert.equal(overflow,false);
    const url=await shareRoundTrip(['mainMode','trappistView','trappistPlanet','transit','trappistDays']);
    await page.reload();await page.waitForFunction(()=>window.pillarsAtlas?.snapshot().ready);await paint();
    assert.equal((await state()).trappistView,'transit');
    assert.deepEqual((await state()).transit,{progress:.5,impact:.25,band:'irac-36'});
    await page.click('[data-trappist-view=orbit]');assert.ok(await page.locator('#transit-layout').isHidden());await paint();
    const orbitState=await state();assert.equal(orbitState.trappistView,'orbit');
    await shot('orbit-'+width);
    report.orbit.push({width,height,days:orbitState.trappistDays,passed:true});
    await page.click('[data-trappist-view=transit]');await paint();
    assert.deepEqual((await state()).transit,{progress:.5,impact:.25,band:'irac-36'});
    assert.deepEqual(errors,[]);
    report.transit.push({width,height,planets,measuredDiscRatio,url,accessibility,pausedOnDemand:true,keyboard:true,pointerScrubbing:true,touchSeek:width<500,modelLinksReachable:true,passed:true});
    console.log(JSON.stringify({transit:width,passed:true}));await context.close();
  }
  for(const [width,height] of [[1440,900],[390,844],[320,568],[640,360]]) {
    const {context,errors}=await open(width,height);
    await go('/pillars-of-creation/?mode=pillars&view=3d');
    await page.waitForFunction(()=>!!window.pillarsAtlas.snapshot().flightPose);
    await paint();await checkHit('#structure-toggle');await page.click('#structure-toggle');
    assert.equal(await page.locator('#structure-close').evaluate(el=>el===document.activeElement),true);
    const originalPose=(await state()).flightPose;
    const isolated=[];
    for(let i=0;i<4;i++) {
      await page.selectOption('#structure-part',String(i));await page.check('#structure-isolate');await paint();
      assert.ok((await state()).flightPose.every((v,j)=>Math.abs(v-originalPose[j])<1e-6),'selection moved camera');
      const data=await cloudPixels();
      const mean=data.reduce((sum,v)=>sum+v,0)/data.length;
      assert.ok(mean>10&&mean<160,'cloud/background lost '+mean);
      isolated.push({part:i,mean});
      if(width===1440)await shot('structure-isolate-'+i);
    }
    assert.ok(new Set(isolated.map(p=>p.mean.toFixed(2))).size>=3,'isolation produced identical frames');
    await range('#structure-opacity',28);await page.check('#structure-clip');
    await page.selectOption('#structure-axis','height');await range('#structure-cut',65);
    const accessibility=await accessibleNames();
    assert.equal(await page.locator('#structure-opacity').getAttribute('aria-valuetext'),'28%');
    assert.equal(await page.locator('#structure-cut').getAttribute('aria-valuetext'),'65%');
    assert.deepEqual((await state()).structure,{selected:3,isolated:true,opacity:.28,clipping:true,cut:14.400000000000002,axis:'height'});
    const shared=await shareRoundTrip(['structure','flightPose']);
    await page.click('#structure-toggle');await checkHit('#structure-reset');await page.click('#structure-reset');
    assert.deepEqual((await state()).structure,{selected:-1,isolated:false,opacity:1,clipping:false,cut:80,axis:'depth'});
    const baseline=await cloudPixels();
    const imageDifference=async()=>{
      const sample=await cloudPixels();
      let absolute=0,changed=0;
      for(let i=0;i<sample.length;i++){const d=Math.abs(sample[i]-baseline[i]);absolute+=d;if(d>8)changed++;}
      return {mean:absolute/sample.length,changed:changed/sample.length};
    };
    await range('#structure-opacity',15);const opacityPixels=await imageDifference();
    assert.ok(opacityPixels.mean>.5&&opacityPixels.changed>.01,JSON.stringify(opacityPixels));
    await range('#structure-opacity',100);await page.check('#structure-clip');
    await range('#structure-cut',0);const clippedPixels=await imageDifference();
    assert.ok(clippedPixels.mean>1&&clippedPixels.changed>.02,JSON.stringify(clippedPixels));
    await range('#structure-cut',100);const restoredPixels=await imageDifference();
    assert.equal(restoredPixels.mean,0,'fully retained model changed');
    await page.selectOption('#structure-axis','height');await range('#structure-cut',0);
    const heightPixels=await imageDifference();
    assert.equal(heightPixels.mean,clippedPixels.mean,'empty clipping planes retained different cloud fragments');
    await page.click('#structure-reset');
    await page.selectOption('#structure-part','2');await page.check('#structure-isolate');
    await checkHit('#structure-focus');await page.click('#structure-focus');await paint();
    assert.notDeepEqual((await state()).flightPose,originalPose);
    const focused=(await state()).flightPose;
    assert.ok(Math.hypot(focused[0]-focused[3],focused[1]-focused[4],focused[2]-focused[5])>100,'focus cropped full cloud');
    if(await page.locator('#structure-panel').isHidden())await page.click('#structure-toggle');
    await checkHit('#structure-close');await shot('structure-'+width);
    await page.locator('#structure-panel a').scrollIntoViewIfNeeded();await checkHit('#structure-panel a');
    // The close control remains reachable after reading the final source link.
    const closeAfterScroll=await page.locator('#structure-close').evaluate(el=>{
      const r=el.getBoundingClientRect();return {top:r.top,bottom:r.bottom,hit:el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))};
    });
    assert.ok(closeAfterScroll.top>=0&&closeAfterScroll.bottom<=height&&closeAfterScroll.hit,JSON.stringify(closeAfterScroll));
    await shot('structure-sources-'+width);
    await page.locator('#structure-panel').evaluate(el=>el.scrollTop=0);
    await page.locator('#structure-close').click();
    assert.equal(await page.locator('#structure-toggle').evaluate(el=>el===document.activeElement),true);
    await page.click('#structure-toggle');await page.locator('#pillars-3d-canvas').focus();await page.keyboard.press('Escape');
    assert.ok(await page.locator('#structure-panel').isHidden());
    assert.equal((await state()).pillarsView,'3d');
    await page.click('#structure-toggle');await page.locator('#structure-opacity').focus();await page.keyboard.press('Escape');
    assert.ok(await page.locator('#structure-panel').isHidden(),'Escape from a range control did not close the panel');
    assert.equal(await page.locator('#structure-toggle').evaluate(el=>el===document.activeElement),true);
    await page.click('#structure-toggle');await page.keyboard.press('h');
    assert.ok(await page.locator('#structure-panel').isHidden());
    assert.ok(await page.locator('#structure-toggle').isHidden());
    await page.keyboard.press('Escape');assert.ok(await page.locator('#structure-toggle').isVisible());
    await pausedFrames('structure');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    assert.deepEqual(errors,[]);
    report.structure.push({width,height,isolated,shared,opacityPixels,clippedPixels,restoredPixels,heightPixels,accessibility,keyboardAndFocus:true,pausedOnDemand:true,passed:true});
    console.log(JSON.stringify({structure:width,passed:true}));await context.close();
  }
  for(const [width,height] of [[1440,900],[390,844],[320,568],[640,360]]) {
    const {context,errors}=await open(width,height);
    for(const [days,label] of [[0,'reference'],[1.35,'libration']]) {
      await go('/pillars-of-creation/?mode=trappist1&tpview=sky&planet=e&days='+days+'&playing=0');
      const skyState=await state();
      assert.equal(skyState.trappistView,'sky');
      assert.ok(Math.abs(skyState.trappistDays-days)<1e-6);
      assert.ok(await page.locator('#trappist-canvas').isVisible());
      await pausedFrames('fixed-site eccentric-orbit sky '+label);
      await shot('sky-'+width+'-'+label);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
      report.sky.push({width,height,days:skyState.trappistDays,view:label,fixedSiteOpticalLibration:true,pausedOnDemand:true,passed:true});
    }
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify({sky:width,passed:true}));await context.close();
  }
  // Normal transitions and reduced-motion focus both receive browser coverage.
  const {context,errors}=await open(1440,900,'no-preference');
  await go('/pillars-of-creation/?mode=pillars&view=3d');
  await page.waitForFunction(()=>!!window.pillarsAtlas.snapshot().flightPose);
  await page.click('#structure-toggle');await page.selectOption('#structure-part','0');
  const before=(await state()).flightPose;await page.click('#structure-focus');
  await page.waitForTimeout(140);const during=await state();
  assert.ok(during.flying);assert.notDeepEqual(during.flightPose,before);
  await page.waitForFunction(()=>!window.pillarsAtlas.snapshot().flying);await paint();
  await pausedFrames('completed focus transition');assert.deepEqual(errors,[]);
  report.normalTransition=true;report.passed=true;await context.close();
} catch(error) {
  report.error=String(error.stack||error);
  try {await shot('failure');report.state=await state();} catch {}
  console.error(error);process.exitCode=1;
} finally {
  await writeFile(new URL('report.json',output),JSON.stringify(report,null,2));
  await browser.close();
}
