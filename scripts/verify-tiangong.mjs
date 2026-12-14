// ATLAS_URL=http://127.0.0.1:53241 node scripts/verify-tiangong.mjs
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { launchBrowser } from './browser-launch.mjs';

const base=process.env.ATLAS_URL||'http://127.0.0.1:53241';
const dirname=new URL('../test-results/tiangong/',import.meta.url);
await mkdir(dirname,{recursive:true});
const browser=await launchBrowser();
const report=[];
const earth='/solar-system/?v=1&body=earth&t=1797287400000&p=0';
const atlas=page=>page.evaluate(()=>{
  const {selected,date,speed,playing,direction,close,system}=window.solarAtlas.snapshot();
  return {selected,date,speed,playing,direction,close,system};
});
const station=page=>page.evaluate(()=>window.solarAtlas.snapshot().tiangong);
const wait=(page,fn,arg)=>page.waitForFunction(fn,arg,{timeout:60000});
const ready=(page,area)=>wait(page,name=>{
  const s=window.solarAtlas?.snapshot()?.tiangong;
  return s?.initialized&&!s.lost&&(!name||s.maps[name]==='ready')&&Object.values(s.maps).every(v=>v==='ready');
},area);
const loaded=page=>wait(page,()=>window.solarAtlas?.snapshot().ready&&document.getElementById('loading-screen').hidden);
const button=(page,key)=>page.locator('[data-tg="'+key+'"]');

async function shot(page,name){
  await page.waitForTimeout(140);
  return page.screenshot({path:fileURLToPath(new URL(name+'.png',dirname)),animations:'disabled',scale:'css'});
}
async function compare(a,b,w,h){
  const rect={left:Math.round(w*.2),top:Math.round(h*.3),width:Math.round(w*.6),height:Math.round(h*.4)};
  const crop=src=>sharp(src).extract(rect).removeAlpha().raw().toBuffer();
  const [before,after]=await Promise.all([crop(a),crop(b)]);
  let delta=0;
  for(let i=0;i<before.length;i+=3)if(Math.abs(before[i+1]-after[i+1])>18)delta++;
  const ratio=delta/(rect.width*rect.height);
  assert.ok(ratio>.04,'View did not actually change: '+ratio);
  return +ratio.toFixed(3);
}
async function layout(page){
  const boxes=await page.evaluate(()=>{
    const dialog=document.querySelector('dialog.tg-orbit');
    return [...dialog.querySelectorAll('button,input')].filter(t=>t.getClientRects().length)
      .map(t=>({name:t.dataset.tg,...t.getBoundingClientRect().toJSON()}));
  });
  const {width,height}=page.viewportSize();
  assert.equal(boxes.length,9);
  for(const [i,a] of boxes.entries()){
    assert.ok(a.width>=44&&a.height>=44,a.name+' target is too small');
    assert.ok(a.left>=0&&a.top>=0&&a.right<=width+.5&&a.bottom<=height+.5,a.name+' clipped');
    for(const b of boxes.slice(i+1)){
      const sep=Math.max(b.left-a.right,a.left-b.right,b.top-a.bottom,a.top-b.bottom);
      assert.ok(sep>=7.99,a.name+' overlaps '+b.name+' ('+sep+')');
    }
  }
  return boxes.map(t=>t.name);
}
async function touchGesture(page,pinch=false){
  const {width:w,height:h}=page.viewportSize();
  const cdp=await page.context().newCDPSession(page);
  const send=(type,d=0)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:
    type==='touchEnd'?[]:pinch?
      [-1,1].map((side,i)=>({id:i+1,x:w/2+side*w*(.12+.10*d),y:h*.5})):
      [{id:1,x:w*(.4+.23*d),y:h*(.47+.07*d)}]});
  await send('touchStart');
  for(let i=1;i<=10;i++){await send('touchMove',i/10);await page.waitForTimeout(24);}
  await send('touchEnd');await cdp.detach();await page.waitForTimeout(640);
}
async function restoreGraphics(page){
  // Exercise a real browser context loss, not a synthetic DOM event. The old
  // renderer must release all generation-specific resources before restoring.
  const previous=await station(page);
  const supported=await page.evaluate(()=>{
    const gl=document.querySelector('.tg-orbit canvas').getContext('webgl2');
    const ext=gl.getExtension('WEBGL_lose_context');
    if(!ext)return false;
    window.tgRestoreTest=()=>{ext.restoreContext();delete window.tgRestoreTest;};
    ext.loseContext();return true;
  });
  if(!supported)return false;
  await wait(page,()=>window.solarAtlas.snapshot().tiangong.lost);
  await page.waitForTimeout(330);
  await page.evaluate(()=>window.tgRestoreTest());
  await ready(page,'mozambique');
  const current=await station(page);
  assert.equal(current.time,previous.time);
  assert.deepEqual(current.pose,previous.pose);
  assert.equal(current.triangles,previous.triangles);
  return true;
}

async function probe(name,width,height,touch=false){
  const page=await browser.newPage({viewport:{width,height},hasTouch:touch,isMobile:touch,
    deviceScaleFactor:touch?2:1,reducedMotion:'reduce'});
  const failures=[],requested=[];
  page.on('pageerror',e=>failures.push(e.message));
  page.on('response',r=>{if(r.status()>=400)failures.push(r.status()+' '+r.url());});
  page.on('console',m=>{if(m.type()==='error'||m.text().includes('WebGL: INVALID_OPERATION'))failures.push(m.text().slice(0,350));});
  page.on('request',r=>requested.push(r.url()));
  const act=locator=>touch?locator.tap():locator.click();
  const press=key=>act(button(page,key));
  try{
    await page.goto(base+earth,{waitUntil:'domcontentloaded'});await loaded(page);
    await wait(page,()=>!window.solarAtlas.snapshot().flight);
    const previous=await atlas(page);
    assert.equal(previous.selected,'earth');assert.equal(previous.playing,false);
    assert.ok(!requested.some(u=>/\/tiangong\/|\/experience-[^/]+\.(js|css)/.test(u)),'Station loaded before opening');
    const trigger=page.locator('#tiangong-button'),b=await trigger.boundingBox();
    assert.ok(b&&b.width>=44&&b.height>=44);
    await shot(page,name+'-earth');await act(trigger);await ready(page,'mozambique');
    const first=await station(page);
    assert.ok(!first.playing&&!first.port&&first.triangles>60000);
    assert.equal(first.time,1797239721000);
    const controls=await layout(page);
    const recovered=name==='desktop'?await restoreGraphics(page):null;
    await wait(page,()=>window.solarAtlas.snapshot().tiangong.stars===8920);
    const main=await shot(page,name+'-exterior');
    const x=width/2,y=height/2;
    if(touch)await page.touchscreen.tap(x,y);else await page.mouse.click(x,y);
    await wait(page,()=>window.solarAtlas.snapshot().tiangong.port);
    assert.equal((await station(page)).time,first.time);
    const windowChange=await compare(main,await shot(page,name+'-window'),width,height);
    await press('view');
    assert.equal((await station(page)).port,false);
    if(touch)await touchGesture(page);
    else{
      await page.mouse.move(x-65,y-17);await page.mouse.down();
      await page.mouse.move(x+108,y+54,{steps:10});await page.mouse.up();
    }
    const turned=await station(page);
    assert.ok(!turned.port&&Math.abs(turned.pose.yaw-first.pose.yaw)>9);
    if(touch)await touchGesture(page,true);else await page.mouse.wheel(0,-340);
    await wait(page,()=>window.solarAtlas.snapshot().tiangong.pose.zoom>1.3);
    const rotated=await compare(main,await shot(page,name+'-rotate'),width,height);
    const zoom=(await station(page)).pose.zoom;
    await press('dawn');await ready(page,'andes');
    const sunrise=await station(page);
    assert.ok(!sunrise.port&&sunrise.longitude< -68&&sunrise.latitude< -12&&sunrise.visible===1);
    const dawnChange=await compare(main,await shot(page,name+'-sunrise'),width,height);
    await press('city');await ready(page,'east-china');
    const city=await station(page);
    assert.ok(city.port&&city.sun[1]<-.14&&city.visible===1&&city.location==='长三角上空');
    const lightsChange=await compare(main,await shot(page,name+'-lights'),width,height);
    await press('view');assert.equal((await station(page)).time,city.time);
    await shot(page,name+'-lights-exterior');
    await press('info');await shot(page,name+'-details');
    assert.equal((await station(page)).info,true);
    await page.keyboard.press('Escape');await wait(page,()=>!window.solarAtlas.snapshot().tiangong.info);
    await press('reset');await ready(page,'mozambique');
    await press('play');
    await wait(page,t=>window.solarAtlas.snapshot().tiangong.time>t+2600,first.time);
    await press('play');
    const advanced=await station(page);
    assert.ok(!advanced.playing&&Math.abs(advanced.panelAngles[0]-first.panelAngles[0])>.001);
    assert.notEqual(first.longitude,advanced.longitude);
    await page.waitForTimeout(220);
    assert.equal((await station(page)).time,advanced.time);
    await press('speed');assert.equal((await station(page)).speed,30);
    const slider=button(page,'timeline');
    const sb=await slider.boundingBox();
    if(touch)await page.touchscreen.tap(sb.x+sb.width*.84,sb.y+sb.height/2);
    else await page.mouse.click(sb.x+sb.width*.84,sb.y+sb.height/2);
    await wait(page,()=>window.solarAtlas.snapshot().tiangong.visible===0);
    await shot(page,name+'-night');
    const scrub=await station(page);assert.ok(scrub.time>city.time&&!scrub.playing);
    await slider.focus();await page.keyboard.press('ArrowLeft');
    assert.equal((await station(page)).time,scrub.time-5000);
    await page.keyboard.press('End');
    await wait(page,()=>window.solarAtlas.snapshot().tiangong.time===1797243211339);
    await press('play');
    await wait(page,()=>window.solarAtlas.snapshot().tiangong.time<1797237998413);
    await press('play');
    await press('back');await wait(page,()=>!window.solarAtlas.snapshot().tiangong);
    assert.deepEqual(await atlas(page),previous);
    assert.equal(await page.evaluate(()=>document.activeElement?.id),'tiangong-button');
    await act(trigger);await ready(page,'mozambique');
    assert.equal((await station(page)).time,first.time);
    await page.keyboard.press('Escape');await wait(page,()=>!window.solarAtlas.snapshot().tiangong);
    assert.deepEqual(await atlas(page),previous);
    assert.equal(await page.locator('.tg-orbit').count(),0);
    assert.deepEqual(failures,[]);
    const entry={name,width,height,touch,zoom,windowChange,rotated,dawnChange,lightsChange,
      controls:controls.length,recovered,triangles:first.triangles,errors:failures};
    report.push(entry);console.log(entry);
  }finally{await page.close();}
}

async function direct(){
  const page=await browser.newPage({viewport:{width:1300,height:800},reducedMotion:'no-preference'});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url());});
  try{
    for(const [shot,region] of [['dawn','andes'],['city','east-china'],['ocean','mozambique']]){
      await page.goto(base+earth+'&station=tiangong&shot='+shot,{waitUntil:'domcontentloaded'});
      await ready(page,region);await loaded(page);
      const a=await station(page);assert.ok(a.playing);assert.equal(a.port,shot==='city');
      await wait(page,start=>window.solarAtlas.snapshot().tiangong.time>start+140,a.time);
      await button(page,'info').click();
      const saved=(await station(page)).time;await page.waitForTimeout(220);
      assert.equal((await station(page)).time,saved);
      await button(page,'dismiss').click();await button(page,'back').click();
      assert.equal((await atlas(page)).selected,'earth');
    }
    await page.goto(base+earth.replace('body=earth','body=mars')+'&station=tiangong',{waitUntil:'domcontentloaded'});
    await loaded(page);assert.equal(await station(page),null);
    assert.equal(await page.locator('#tiangong-button').isVisible(),false);
    assert.deepEqual(errors,[]);report.push({bookmarks:3,otherBodyGuard:true,errors});
  }finally{await page.close();}
}

try{
  await probe('desktop',1440,900);
  await probe('phone',390,844,true);
  await probe('short',640,360,true);
  await direct();
  await writeFile(new URL('qa.json',dirname),JSON.stringify(report,null,2)+'\n');
  console.log('Tiangong: 3 viewport flows, 3 bookmarks, non-Earth guard passed.');
}finally{await browser.close();}
