import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import { launchBrowser } from './browser-launch.mjs';

const base=process.env.ATLAS_URL||'http://127.0.0.1:5194';
const output='test-results/orion-cruise';
const screens=[['desktop',1440,900],['phone',390,844],['short',800,450],['compact',640,360]];
await mkdir(output,{recursive:true});
const browser=await launchBrowser(process.env.ATLAS_FORCE_SOFTWARE==='1'
 ? {args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']} : {});
const results=[];
const read=page=>page.evaluate(()=>window.orionAtlas.snapshot());
const ready=async page=>{
 await page.waitForFunction(()=>window.orionAtlas?.snapshot().ready&&window.orionAtlas.snapshot().frames>0,null,{timeout:60000});
 await page.locator('#loading').waitFor({state:'hidden'});
};
const ids=['trapezium','bar','dark-bay','m43','proplyds','overview'];
const controls=['#scene-switcher','#settings-button','#science-button','#cruise-button','#capture-button','#quality-button','#bands-button','#landmarks-button'];
const shot=(page,path)=>page.screenshot({path:`${output}/${path}.png`,animations:'disabled'});
async function canvasOnly(page){
 const overlays=await page.addStyleTag({content:'#interface,#notice,#loading{visibility:hidden!important}'});
 try{
  return await page.locator('#universe').screenshot();
 }finally{
  await overlays.evaluate(style=>style.remove());
 }
}
async function regionPixels(png,region){
 return sharp(png).extract(region).removeAlpha().raw().toBuffer();
}
function rgbDifference(a,b,threshold){
 assert.equal(a.length,b.length);
 let pixels=0,absolute=0;
 for(let i=0;i<a.length;i+=3){
  const r=Math.abs(a[i]-b[i]),g=Math.abs(a[i+1]-b[i+1]),blue=Math.abs(a[i+2]-b[i+2]);
  if(Math.max(r,g,blue)>=threshold)pixels++;
  absolute+=r+g+blue;
 }
 return {pixels,fraction:pixels/(a.length/3),meanAbsoluteRgb:absolute/a.length};
}
async function darkBayRegion(page){
 // The coordinates come from the projected landmark, so portrait framing
 // and depth-dependent shifts cannot accidentally sample another nebula region.
 const pin=page.locator('[data-pin="dark-bay"]');
 const {x,y}=await pin.evaluate(el=>({x:parseFloat(el.style.left),y:parseFloat(el.style.top)}));
 const {width,height}=page.viewportSize();
 assert.ok(x>0&&x<width&&y>0&&y<height,'Dark Bay is outside the frame');
 const size=Math.round(Math.min(width,height)*.24);
 return {left:Math.max(0,Math.min(width-size,Math.round(x-size/2))),
  top:Math.max(0,Math.min(height-size,Math.round(y-size/2))),width:size,height:size};
}
async function showBand(page,band){
 const before=(await read(page)).frames;
 await page.evaluate(value=>window.orionAtlas.band(value),band);
 await page.waitForFunction(previous=>window.orionAtlas.snapshot().frames>previous,before);
}
async function embeddedStarControl(page,region,optical,infrared,view){
 // Keep every entry, coordinate and seeded depth. Turning off only these
 // emitters tests their rendered contribution with identical clouds and sky.
 await page.route('**/orion-nebula/infrared-stars.json',async route=>{
  const response=await route.fetch();
  const stars=await response.json();
  await route.fulfill({response,json:stars.map(star=>({...star,power:0}))});
 });
 await page.reload();
 await ready(page);
 assert.deepEqual((await read(page)).view,view);
 await showBand(page,0);
 const mutedOptical=await regionPixels(await canvasOnly(page),region);
 await showBand(page,1);
 const mutedInfrared=await regionPixels(await canvasOnly(page),region);
 const opticalResidual=rgbDifference(optical,mutedOptical,3);
 const infraredContribution=rgbDifference(infrared,mutedInfrared,8);
 assert.ok(opticalResidual.pixels<=2,JSON.stringify(opticalResidual));
 assert.ok(infraredContribution.pixels>=12,JSON.stringify(infraredContribution));
 return {opticalResidual,infraredContribution};
}
async function layout(page,selectors,namePattern=/button "[^"]+"/) {
 const items=[];
 for(const id of selectors){
  const target=page.locator(id),bounds=await target.boundingBox();
  assert.ok(bounds&&bounds.width>=44&&bounds.height>=44,`${id} ${JSON.stringify(bounds)}`);
  const {width,height}=page.viewportSize();
  assert.ok(bounds.x>=0&&bounds.y>=0&&bounds.x+bounds.width<=width+.1&&bounds.y+bounds.height<=height+.1,id);
  assert.match(await target.ariaSnapshot(),namePattern);
  for(const b of items)assert.ok(bounds.x>=b.x+b.width+7.9||b.x>=bounds.x+bounds.width+7.9||bounds.y>=b.y+b.height+7.9||b.y>=bounds.y+bounds.height+7.9,`${id} spacing`);
  items.push(bounds);
 }
 return items;
}
async function verifyBriefAndBands(page,name) {
 const safe=await page.addStyleTag({content:':root{--safe-top:22px;--safe-bottom:18px;--safe-left:12px;--safe-right:12px}'});
 try {
  const brief=page.locator('#landmark-brief');
  const bands=page.locator('#bands-button');
  assert.ok(await brief.isVisible());
  await bands.click();
  assert.equal(await brief.isVisible(),false,'The landmark brief obscures the waveband panel');
  const controls=[];
  for(const id of ['band-mode','infrared','band-split']){
   await page.keyboard.press('Tab');
   const target=page.locator('#'+id);
   const sample=await target.evaluate(el=>{
    const rect=el.getBoundingClientRect();
    const panel=el.closest('.panel');
    const bounds=panel.getBoundingClientRect();
    const header=panel.querySelector('.panel-header').getBoundingClientRect();
    const style=getComputedStyle(el);
    const focusRing=el.matches(':focus-visible')?parseFloat(style.outlineWidth):0;
    const clearance=focusRing+parseFloat(style.outlineOffset);
    const ringVisible=rect.top-clearance>=header.bottom&&rect.bottom+clearance<=bounds.bottom-1;
    return {id:el.id,width:rect.width,height:rect.height,hasFocus:el===document.activeElement,focusRing,ringVisible,
     hit:el.contains(document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2))};
   });
   assert.ok(sample.width>=44&&sample.height>=44&&sample.hasFocus&&sample.focusRing>=2&&sample.ringVisible&&sample.hit,JSON.stringify(sample));
   if(id==='band-mode'){
    assert.match(await target.ariaSnapshot(),/combobox "观测模式"/);
    await shot(page,name+'-band-panel-safe');
   }
   controls.push(sample);
  }
  await page.keyboard.press('Escape');
  assert.equal(await bands.evaluate(el=>el===document.activeElement),true);
  assert.ok(await brief.isVisible());
  assert.equal((await read(page)).landmark,'dark-bay');
  return {controls,briefRestored:true};
 }finally{
  await safe.evaluate(style=>style.remove());
 }
}

async function labelContrast(page) {
 const selectors='.readout span, .image-credit a, .view-caption span, .view-caption p, #orion-scale output';
 const labels=await page.locator(selectors).evaluateAll(elements=>elements.flatMap(element=>{
  const style=getComputedStyle(element);
  if(!element.getClientRects().length||style.visibility!=='visible')return [];
  const range=document.createRange();range.selectNodeContents(element);
  return [{name:element.id||element.closest('[data-band-credit]')?.dataset.bandCredit||element.textContent,
   color:style.color.match(/[\d.]+/g).slice(0,3).map(Number),rects:[...range.getClientRects()].map(r=>r.toJSON())}];
 }));
 const {data,info}=await sharp(await page.screenshot({scale:'css',style:`${selectors}{color:transparent!important;text-shadow:none!important}`}))
  .removeAlpha().raw().toBuffer({resolveWithObject:true});
 const linear=Array.from({length:256},(_,i)=>i<=10?i/3294.6:((i/255+.055)/1.055)**2.4);
 const luminance=(r,g,b)=>.2126*linear[r]+.7152*linear[g]+.0722*linear[b];
 return labels.map(({name,color,rects})=>{
  const text=luminance(...color);
  let minimum=Infinity;
  for(const {left,top,right,bottom} of rects){
   for(let y=Math.max(0,Math.ceil(top));y<Math.min(info.height,Math.floor(bottom));y++){
    for(let x=Math.max(0,Math.ceil(left));x<Math.min(info.width,Math.floor(right));x++){
     const i=(y*info.width+x)*3,background=luminance(data[i],data[i+1],data[i+2]);
     minimum=Math.min(minimum,(Math.max(text,background)+.05)/(Math.min(text,background)+.05));
    }
   }
  }
  assert.ok(Number.isFinite(minimum)&&minimum>=4.5,`${name} contrast ${minimum.toFixed(2)}:1`);
  return {name,minimum};
 });
}

async function verifySplitGuide(page) {
 await page.waitForFunction(()=>{
  const divider=document.querySelector('#band-divider').getBoundingClientRect();
  const dock=document.querySelector('.dock').getBoundingClientRect();
  const brief=document.querySelector('#landmark-brief').getBoundingClientRect();
  const cutsBrief=brief.left<divider.left&&brief.right>divider.left;
  return divider.height>0&&divider.bottom<=dock.top-9.9&&(!cutsBrief||divider.top>=brief.bottom+7.9);
 });
 const guide=await page.locator('#band-divider').evaluate(element=>{
  const style=getComputedStyle(element),bounds=element.getBoundingClientRect();
  return {pointerEvents:style.pointerEvents,zIndex:Number(style.zIndex),top:bounds.top,bottom:bounds.bottom,
   dockTop:document.querySelector('.dock').getBoundingClientRect().top};
 });
 assert.equal(guide.pointerEvents,'none');
 assert.equal(guide.zIndex,0);
 await page.locator('#science-button').click();
 assert.ok(!(await page.locator('#band-divider').isVisible()));
 await page.keyboard.press('Escape');
 assert.ok(await page.locator('#band-divider').isVisible());
 return guide;
}
try{
 for(const [name,width,height] of screens.filter(([name])=>!process.env.ATLAS_VIEWPORT||process.env.ATLAS_VIEWPORT===name)){
  const context=await browser.newContext({viewport:{width,height},reducedMotion:name==='desktop'?'no-preference':'reduce',isMobile:name==='phone',hasTouch:name==='phone'});
  const page=await context.newPage(),errors=[],external=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('console',message=>{if(message.type()==='error')errors.push(message.text());});
  page.on('request',request=>{if(request.url().startsWith('http')&&!request.url().startsWith(base))external.push(request.url());});
  await page.goto(base+'/orion-nebula/');await ready(page);
  assert.equal((await read(page)).cruise,true);
  const before=await read(page);
  await page.waitForFunction(t=>window.orionAtlas.snapshot().cruiseTime>t+.1,before.cruiseTime);
  await page.locator('#cruise-button').click();
  const paused=await read(page);
  await page.waitForTimeout(350);
  assert.equal((await read(page)).cruiseTime,paused.cruiseTime);
  const boxes=await layout(page,controls);
  await shot(page,name+'-overview');
  const y=height*.46,x=width*.30;
  await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(width*.08,height*.73,{steps:10});await page.mouse.up();
  await page.mouse.wheel(0,-600);
  await page.waitForFunction(()=>window.orionAtlas.snapshot().view?.zoom>1.15);
  const free=await read(page);
  assert.ok(Math.hypot(free.view.yaw,free.view.pitch)<=28*Math.PI/180+1e-8);
  assert.notDeepEqual(free.pose,paused.pose);
  assert.equal(free.cruise,false);
  const land=[];
  for(const id of ids){
   await page.locator('#landmarks-button').click();
   await page.locator(`[data-landmark="${id}"]`).click();
   assert.equal((await read(page)).landmark,id);
   const brief=page.locator('#landmark-brief');
   assert.ok(await brief.isVisible()&&await brief.locator('a').getAttribute('href'));
   const rect=await brief.boundingBox(),dock=await page.locator('.dock').boundingBox();
   assert.ok(rect.y>=0&&rect.y+rect.height<=dock.y-7.9,`${name} ${id} overlaps dock`);
   land.push({id,brief:rect});
   await page.keyboard.press('Escape');
   assert.equal(await brief.isVisible(),false);
   assert.equal((await read(page)).landmark,id);
  }
  await page.locator('#landmarks-button').click();await page.locator('[data-landmark="dark-bay"]').click();
  await page.waitForFunction(()=>window.orionAtlas.snapshot().view?.zoom===2.7);
  const briefAndBands=await verifyBriefAndBands(page,name);
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#landmarks-button').evaluate(el=>el===document.activeElement),true);
  // Compare the same internal render size across the main and ablation loads.
  await page.locator('#quality-button').click();
  await page.locator('#quality').selectOption('low');
  await page.keyboard.press('Escape');
  const darkBay=await darkBayRegion(page);
  const settledView=(await read(page)).view;
  await page.locator('#bands-button').click();
  await page.locator('#band-mode').selectOption('0');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#bands-button').evaluate(el=>el===document.activeElement),true);
  const visible=await canvasOnly(page);
  const opticalRegion=await regionPixels(visible,darkBay);
  await shot(page,name+'-optical');
  const opticalContrast=await labelContrast(page);
  await page.locator('#bands-button').click();
  await page.locator('#band-mode').selectOption('1');
  await page.keyboard.press('Escape');
  const infrared=await canvasOnly(page);
  const infraredRegion=await regionPixels(infrared,darkBay);
  const difference=rgbDifference(opticalRegion,infraredRegion,20);
  assert.ok(difference.fraction>.10,`${name} Dark Bay difference: ${JSON.stringify(difference)}`);
  assert.ok((await read(page)).rendering.infraredStars>12);
  await shot(page,name+'-nir');
  const infraredContrast=await labelContrast(page);
  await page.locator('#bands-button').click();
  await page.locator('#band-split').click();
  await page.keyboard.press('Escape');
  assert.ok(await page.locator('#band-divider').isVisible());
  await page.evaluate(()=>{
   window.captureCreditLines=[];
   const write=CanvasRenderingContext2D.prototype.fillText;
   CanvasRenderingContext2D.prototype.fillText=function(value,...args){
    window.captureCreditLines.push(value);
    return write.call(this,value,...args);
   };
  });
  const pending=page.waitForEvent('download');
  await page.locator('#capture-button').click();
  const download=await pending;await download.saveAs(`${output}/${name}-capture.png`);
  const credits=await page.evaluate(()=>window.captureCreditLines.join(' '));
  assert.match(credits,/Hubble Space Telescope Orion Treasury Project Team/);
  assert.match(credits,/ESO\/J. Emerson\/VISTA/);
  assert.match(credits,/Cambridge Astronomical Survey Unit/);
  const still=await read(page);
  await page.waitForTimeout(1500);
  assert.equal((await read(page)).frames,still.frames);
  await page.reload();await ready(page);
  const restored=await read(page);
  assert.equal(restored.infrared,1);assert.equal(restored.split,true);assert.equal(restored.landmark,'dark-bay');
  await page.addStyleTag({content:':root{--safe-top:22px;--safe-bottom:18px;--safe-left:12px;--safe-right:12px}'});
  await layout(page,controls);
  const creditBoxes=await layout(page,['.image-credit [data-band-credit="optical"]','.image-credit [data-band-credit="infrared"]'],/link "[^"]+"/);
  for(const selector of ['.dock','.readout']){
   const box=await page.locator(selector).boundingBox();
   if(box)assert.ok(creditBoxes.every(credit=>credit.y>=box.y+box.height+7.9),`${name} credit links overlap ${selector}`);
  }
  const splitGuide=await verifySplitGuide(page);
  const splitContrast=await labelContrast(page);
  await shot(page,name+'-split-safe');
  const starControl=await embeddedStarControl(page,darkBay,opticalRegion,infraredRegion,settledView);
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  results.push({name,width,height,boxes,landmarks:land,briefAndBands,splitGuide,
   contrast:{optical:opticalContrast,infrared:infraredContrast,split:splitContrast},darkBay:{region:darkBay,difference,starControl},
   infraredCandidates:restored.rendering.infraredStars,idleFrameDelta:0,credits,creditBoxes,errors,external});
  console.log(name,JSON.stringify({darkBay:difference,starControl,landmarks:land.length}));
  await context.close();
 }
 for(const asset of ['cloud-guide.webp','infrared-guide.webp','density-guide.webp','stars.json']){
  const context=await browser.newContext(),page=await context.newPage();
  await page.route('**/orion-nebula/'+asset,route=>route.abort());
  await page.goto(base+'/orion-nebula/');await page.locator('#fatal').waitFor({state:'visible'});
  assert.equal(await page.locator('#loading').isVisible(),false);await context.close();
 }
 await writeFile(`${output}/verification.json`,JSON.stringify({results,assetFailuresHandled:true},null,2));
}finally{await browser.close();}
