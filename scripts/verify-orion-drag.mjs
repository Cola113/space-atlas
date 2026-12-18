import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import sharp from 'sharp';
import {launchBrowser} from './browser-launch.mjs';

const base=process.env.ATLAS_URL||'http://127.0.0.1:5389';
const output=new URL('../test-results/orion-drag/',import.meta.url);
await mkdir(output,{recursive:true});
const browser=await launchBrowser();
const report={passed:false,browser:browser.version(),actual:[],pointSpread:[]};
let page;
const snapshot=()=>page.evaluate(()=>window.orionAtlas.snapshot());
const paint=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
const imagePath=name=>fileURLToPath(new URL(name+'.png',output));
const screenshot=()=>page.locator('#universe').screenshot();
const pose=async(yaw,pitch,zoom=1)=>{
  await page.evaluate(view=>window.orionAtlas.restore(0,false,view),{yaw,pitch,zoom,u:.5,v:.5});await paint();
};
const quality=async mode=>{
  await page.locator('#quality').selectOption(mode);await paint();
};
function pointMoments(data,width,height) {
  let maximum=0;
  for(let i=0;i<data.length;i+=3)maximum=Math.max(maximum,data[i]);
  let weight=0,xs=0,ys=0,count=0;
  for(let y=0;y<height;y++)for(let x=0;x<width;x++) {
    const v=Math.max(0,data[(y*width+x)*3]-maximum*.2);
    if(v)count++;
    weight+=v;xs+=x*v;ys+=y*v;
  }
  const cx=xs/weight,cy=ys/weight;
  let xx=0,xy=0,yy=0;
  for(let y=0;y<height;y++)for(let x=0;x<width;x++) {
    const v=Math.max(0,data[(y*width+x)*3]-maximum*.2);
    xx+=v*(x-cx)**2;xy+=v*(x-cx)*(y-cy);yy+=v*(y-cy)**2;
  }
  xx/=weight;xy/=weight;yy/=weight;
  const trace=xx+yy,delta=Math.hypot(xx-yy,2*xy);
  const major=Math.sqrt((trace+delta)/2),minor=Math.sqrt((trace-delta)/2);
  return {maximum,count,major,minor,ratio:major/minor,cx,cy};
}
async function raw(png) { return sharp(png).removeAlpha().raw().toBuffer({resolveWithObject:true}); }
async function start(context) {
  page=await context.newPage();
  await page.goto(base+'/orion-nebula/?v=1&p=0&cam=0~0~1~.5~.5');
  await page.waitForFunction(()=>window.orionAtlas?.snapshot().ready);
  await page.locator('#loading').waitFor({state:'hidden'});
}
try {
  const context=await browser.newContext({viewport:{width:1440,height:900},reducedMotion:'reduce'});
  await start(context);
  const errors=[],assets=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  page.on('request',r=>{if(/cloud-guide|infrared-guide|density-guide|stars\.json/.test(r.url()))assets.push(r.url());});
  const gpu=(await snapshot()).rendering.capabilities.gpu;report.gpu=gpu;
  assert.ok(!/swiftshader|llvmpipe|software|microsoft basic render/i.test(gpu),'Orion drag acceptance needs a hardware GPU');
  await page.click('#quality-button');await quality('high');await page.keyboard.press('Escape');
  for(const [name,yaw,pitch] of [['front',0,0],['left',-.46,0],['right',.46,0],['up',0,.46],['down',0,-.46],['diagonal',.325,.325]]) {
    await pose(yaw,pitch);
    const state=await snapshot();assert.deepEqual(state.errors,[]);
    await page.screenshot({path:imagePath(name)});
    const overlays=await page.addStyleTag({content:'#interface,#notice,#loading{visibility:hidden!important}'});
    const optical=await screenshot();
    await page.evaluate(()=>window.orionAtlas.band(1));await paint();const infrared=await screenshot();
    const a=await sharp(optical).resize(160,100).removeAlpha().raw().toBuffer();
    const b=await sharp(infrared).resize(160,100).removeAlpha().raw().toBuffer();
    let difference=0,visible=0;
    for(let i=0;i<a.length;i++){difference+=Math.abs(a[i]-b[i]);if(a[i]>30)visible++;}
    assert.ok(difference/a.length>8,'wavebands lost their distinct appearance');
    assert.ok(visible/a.length>.08,'oblique cloud disappeared');
    await page.evaluate(()=>window.orionAtlas.band(.5,true));await paint();
    assert.ok(await page.locator('#band-divider').getAttribute('hidden')===null);
    await page.evaluate(()=>window.orionAtlas.band(0));await paint();
    const restored=await screenshot();
    assert.ok(optical.equals(restored),'same paused viewpoint and band changed pixels');
    const frames=(await snapshot()).frames;await page.waitForTimeout(180);
    assert.equal((await snapshot()).frames,frames,'paused drag view kept rendering');
    await overlays.evaluate(el=>el.remove());
    report.actual.push({name,yaw,pitch,visible:visible/a.length,meanBandDifference:difference/a.length,repeatPixelsIdentical:true,passed:true});
  }
  // Exercise the actual pointer handler in both directions and at its limit.
  await pose(0,0);
  assert.equal(await page.evaluate(()=>document.elementFromPoint(1100,430)?.id),'universe');
  await page.mouse.move(1100,430);await page.mouse.down();await page.mouse.move(1330,630,{steps:30});await page.mouse.up();await paint();
  let state=await snapshot();
  assert.ok(state.view.yaw<0&&state.view.pitch>0);
  assert.ok(Math.hypot(state.view.yaw,state.view.pitch)<=28*Math.PI/180+1e-9);
  await page.screenshot({path:imagePath('pointer-drag')});
  for(let i=0;i<6;i++) {
    await page.mouse.move(950,540);await page.mouse.down();
    await page.mouse.move(i%2?380:1130,i%2?300:620,{steps:16});await page.mouse.up();
  }
  state=await snapshot();assert.deepEqual(state.errors,[]);
  assert.equal(assets.length,0,'drag or band changes refetched source assets');
  assert.deepEqual(errors,[]);report.pointerDrag=true;await context.close();

  // Replace only the appearance guides with a single circular Gaussian point.
  // The density field remains unchanged. Repeated per-depth photo sampling
  // turns this point into an elongated, dotted trail at an oblique angle.
  const size=2048,pixels=Buffer.alloc(size*size*3);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++) {
    const v=Math.round(255*Math.exp(-((x-size*.46)**2+(y-size*.48)**2)/128));
    const i=(y*size+x)*3;pixels[i]=pixels[i+1]=pixels[i+2]=v;
  }
  const point=await sharp(pixels,{raw:{width:size,height:size,channels:3}}).png().toBuffer();
  const pointContext=await browser.newContext({viewport:{width:960,height:640},reducedMotion:'reduce'});
  await pointContext.route(/\/orion-nebula\/(cloud-guide|infrared-guide)\.webp/,r=>r.fulfill({contentType:'image/png',body:point}));
  await start(pointContext);
  await page.click('#settings-button');
  await page.locator('#stars').fill('0');await page.locator('#stars').dispatchEvent('input');
  for(const mode of ['high','low','smooth','minimal']) {
    await quality(mode);
    const ui=await page.addStyleTag({content:'#interface,#notice,#loading{visibility:hidden!important}'});
    for(const [yaw,pitch] of [[0,0],[-.46,0],[.46,0],[0,-.46],[0,.46],[.325,.325]]) {
      await pose(yaw,pitch);
      const png=await screenshot(),{data,info}=await raw(png);
      const moments=pointMoments(data,info.width,info.height);
      assert.ok(moments.maximum>60,JSON.stringify({mode,yaw,pitch,...moments}));
      assert.ok(moments.major<8&&moments.ratio<3,JSON.stringify({mode,yaw,pitch,...moments}));
      if(mode==='high')await writeFile(imagePath(`point-${yaw}-${pitch}`),png);
      report.pointSpread.push({mode,yaw,pitch,...moments,passed:true});
    }
    await ui.evaluate(el=>el.remove());
  }
  assert.deepEqual((await snapshot()).errors,[]);await pointContext.close();
  report.passed=true;
}catch(error) {
  report.error=String(error.stack||error);console.error(error);process.exitCode=1;
  try {await page.screenshot({path:imagePath('failure')});report.state=await snapshot();}catch{}
}finally {
  await writeFile(new URL('report.json',output),JSON.stringify(report,null,2));
  await browser.close();
}
