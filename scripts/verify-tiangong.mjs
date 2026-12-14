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
const wait=(page,fn,arg)=>page.waitForFunction(fn,arg,{timeout:base.startsWith('https:')?150000:60000});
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

// Project a reference point with the renderer’s actual camera, then use a
// native pointer. This never calls the object-selection code from the test.
async function pointAt(page,point,touch){
  const {width,height}=page.viewportSize();
  const {cameraWorld:m,fov}=await station(page);
  const u=point.map((value,i)=>value-m[12+i]);
  const dot=i=>u[0]*m[i]+u[1]*m[i+1]+u[2]*m[i+2];
  const k=-height/(2*dot(8)*Math.tan(fov*Math.PI/360));
  const x=width/2+dot(0)*k,y=height/2-dot(4)*k;
  assert.ok(x>0&&x<width&&y>0&&y<height,'part lies outside viewport');
  if(touch)await page.touchscreen.tap(x,y);else await page.mouse.click(x,y);
}
async function structures(page,touch,name,press){
  for(const [id,point,actuator] of [
    ['wentian',[6,0,0],'arm'],['mengtian',[-7,0,0],'cargo'],['wing-1',[18.1,0,12]],
    ['wing-0',[-18.1,0,12]],
  ]){
    await pointAt(page,point,touch);
    await wait(page,()=>!window.solarAtlas.snapshot().tiangong.transition);
    const s=await station(page);
    assert.equal(s.selected,id);assert.ok(!s.port);
    const extended=await shot(page,name+'-'+id);
    if(actuator){
      assert.equal(s.pose[actuator],1);
      await pointAt(page,s.pose.target,touch);
      const closed=await station(page);
      assert.equal(closed.selected,id);assert.equal(closed.pose[actuator],0);
      const dim=page.viewportSize();
      const still=await shot(page,name+'-'+id+'-stowed');
      const pixels=async data=>sharp(data).resize(Math.min(560,dim.width)).removeAlpha().raw().toBuffer();
      const [a,b]=await Promise.all([pixels(extended),pixels(still)]);
      let changed=0;
      for(let i=1;i<a.length;i+=3)if(Math.abs(a[i]-b[i])>22)changed++;
      assert.ok(changed>a.length*.0006,'mechanism did not move: '+id);
    }else{
      assert.ok(s.panelRoll.slice(0,2).every(v=>Math.abs(v)>.1));
      assert.ok(s.panelRoll.slice(2).every(v=>v===0));
    }
    await press('reset');
    assert.equal((await station(page)).selected,null);
    assert.equal((await station(page)).time,s.time);
  }
}

async function coastRegistration(a,b,width,height){
  const rect={left:Math.round(width*.30),top:Math.round(height*.41),width:Math.round(width*.40),height:Math.round(height*.25)};
  const rgb=data=>sharp(data).extract(rect).removeAlpha().raw().toBuffer();
  const [one,two]=await Promise.all([rgb(a),rgb(b)]);
  let lights=0,fixed=0;
  // Only compare real lit pixels, never count the surrounding dark ocean.
  for(let i=0;i<one.length;i+=3){
    if(one[i]<64||one[i+1]<38)continue;
    lights++;
    if(Math.abs(one[i]-two[i])<=2&&Math.abs(one[i+1]-two[i+1])<=2)fixed++;
  }
  assert.ok(lights>rect.width*rect.height*.032,'No city lights in the overlap');
  assert.ok(fixed/lights>.76,'The lit coastline moved: '+fixed+'/'+lights);
  return +(fixed/lights).toFixed(4);
}

async function pullSun(page,touch,direction){
  const {width:w,height:h}=page.viewportSize();
  const start=w*(direction>0 ? .29 : .66),dx=direction*.22*Math.min(800,w),y=h*.5;
  if(!touch){
    await page.mouse.move(start,y);await page.mouse.down();
    await page.mouse.move(start+dx,y,{steps:12});await page.mouse.up();return;
  }
  const cdp=await page.context().newCDPSession(page);
  const send=(type,p)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:
    type==='touchEnd'?[]:[{id:1,x:start+dx*p,y}]});
  await send('touchStart',0);
  for(let i=1;i<=10;i++){await send('touchMove',i/10);await page.waitForTimeout(20);}
  await send('touchEnd');await cdp.detach();await page.waitForTimeout(400);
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
    await structures(page,touch,name,press);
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
    assert.ok(!sunrise.port&&sunrise.longitude< -68&&sunrise.latitude< -12&&sunrise.visible===0&&sunrise.fine);
    assert.equal(await button(page,'timeline').getAttribute('max'),'60000');
    const beforeSun=await shot(page,name+'-dawn-before');
    await pullSun(page,touch,1);
    await wait(page,()=>window.solarAtlas.snapshot().tiangong.visible===1);
    const afterSun=await station(page);
    assert.ok(!afterSun.playing&&afterSun.time>sunrise.time+11000);
    assert.equal(afterSun.pose.yaw,sunrise.pose.yaw);
    const risen=await shot(page,name+'-sunrise');
    const dawnChange=await compare(main,risen,width,height);
    assert.ok(!beforeSun.equals(risen));
    await pullSun(page,touch,-1);
    await wait(page,()=>window.solarAtlas.snapshot().tiangong.visible===0);
    assert.ok(Math.abs((await station(page)).time-sunrise.time)<210);
    await press('speed');assert.equal((await station(page)).fine,false);
    assert.equal(await button(page,'timeline').getAttribute('max'),'5533127');
    await press('city');await ready(page,'east-china');
    const city=await station(page);
    assert.ok(city.port&&city.sun[1]<-.14&&city.visible===1&&city.location==='长三角上空');
    const interior=await shot(page,name+'-lights');
    const lightsChange=await compare(main,interior,width,height);
    await press('view');assert.equal((await station(page)).time,city.time);
    const exterior=await shot(page,name+'-lights-exterior');
    const fixedLights=await coastRegistration(interior,exterior,width,height);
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
      fixedLights,controls:controls.length,recovered,triangles:first.triangles,errors:failures};
    report.push(entry);console.log(entry);
  }finally{await page.close();}
}

async function animatedExamples(page,bookmark){
  if(bookmark==='dawn')return;
  await button(page,'play').click();
  const initial=await station(page);
  assert.ok(!initial.playing);
  if(bookmark==='city')await button(page,'view').click();
  else await pointAt(page,[6,0,0],false);
  // Observe the rendered pose at requestAnimationFrame cadence. Endpoints
  // alone cannot distinguish a genuine transition from an instantaneous cut.
  const motion=await page.evaluate(async ({time,cameraWorld,port})=>{
    const views=[];
    for(let frame=0;frame<400;frame++){
      await new Promise(resolve=>requestAnimationFrame(resolve));
      const s=window.solarAtlas.snapshot().tiangong;
      const phase=port?s.inside:s.arm;
      const angleError=Math.max(...s.cameraWorld.slice(0,12).map((v,i)=>Math.abs(v-cameraWorld[i])));
      views.push({phase,drift:s.time-time,angleError});
      if(!s.transition)break;
    }
    return {moving:views.some(s=>s.phase>0&&s.phase<1),fixed:views.every(s=>s.drift===0),
      stable:views.every(s=>s.angleError<1e-6),end:views.at(-1).phase};
  },initial);
  assert.ok(motion.moving&&motion.fixed,'Expected motion with a stationary orbit: '+JSON.stringify(motion));
  if(bookmark==='city')assert.ok(motion.stable,'The camera jumped on its way through the window');
  assert.equal(motion.end,bookmark==='city'?0:1);
  if(bookmark==='ocean'){
    assert.equal((await station(page)).selected,'wentian');
    await pointAt(page,[3.45,2.33,-.95],false);
    await wait(page,()=>!window.solarAtlas.snapshot().tiangong.transition);
    const stowed=await station(page);
    assert.equal(stowed.selected,'wentian');
    assert.equal(stowed.arm,0);
    await button(page,'reset').click();
    await wait(page,()=>!window.solarAtlas.snapshot().tiangong.transition);
    await pointAt(page,[18.1,0,12],false);
    await wait(page,()=>!window.solarAtlas.snapshot().tiangong.transition);
    const angled=await station(page);
    assert.equal(angled.selected,'wing-1');
    const slider=await button(page,'timeline').boundingBox();
    await page.mouse.click(slider.x+slider.width*.61,slider.y+slider.height*.5);
    await wait(page,t=>window.solarAtlas.snapshot().tiangong.time>t+1000000,angled.time);
    await page.waitForTimeout(140);
    const moved=await station(page);
    assert.equal(moved.selected,'wing-1');
    assert.ok(Math.abs(moved.panelAngles[1]-angled.panelAngles[1])>.9);
    assert.deepEqual(moved.cameraWorld,angled.cameraWorld);
  }
}

async function progressive(){
  // Real network backpressure: hold the global Earth layers and each local
  // 4K map. The station must fly with preview imagery, not with a loading
  // overlay or a stopped clock. Release the requests and check the upgrade.
  const page=await browser.newPage({viewport:{width:1190,height:740},reducedMotion:'no-preference'});
  let unlock;
  const gate=new Promise(resolve=>{unlock=resolve;});
  const pending=new Set();
  const late=/\/solar-system\/(?:textures\/(?:2k_earth_\w+\.jpg|8k_earth_daymap\.jpg|earth_night_2016\.jpg|optimized\/earth_daymap-4096\.webp)|tiangong\/[a-z-]+\.webp)$/;
  await page.route(late,async route=>{
    pending.add(route.request().url().split('/').at(-1));
    await gate;await route.continue().catch(()=>{});
  });
  try{
    await page.goto(base+earth+'&station=tiangong&shot=city',{waitUntil:'domcontentloaded'});
    await wait(page,()=>window.solarAtlas?.snapshot().tiangong);
    const since=Date.now();
    const running=name=>page.waitForFunction(key=>{
      const s=window.solarAtlas.snapshot().tiangong;
      return s.initialized&&s.maps[key]==='loading'&&!s.lost;
    },name,{timeout:8500});
    await running('east-china');
    const first=await station(page),previewMs=Date.now()-since;
    assert.ok(first.playing&&first.port);
    assert.equal(first.maps.ground,'loading');
    await wait(page,t=>window.solarAtlas.snapshot().tiangong.time>t+150,first.time);
    await button(page,'play').click();
    const inside=await shot(page,'preview-night-lights');
    await button(page,'view').click();await wait(page,()=>!window.solarAtlas.snapshot().tiangong.transition);
    const outside=await shot(page,'preview-night-coast');
    const fixedLights=await coastRegistration(inside,outside,1190,740);
    await button(page,'dawn').click();await running('andes');
    await pullSun(page,false,1);await wait(page,()=>window.solarAtlas.snapshot().tiangong.visible===1);
    await shot(page,'preview-sunrise');
    await button(page,'reset').click();await running('mozambique');
    const before=await station(page);
    await shot(page,'preview-exterior');
    for(const file of ['east-china.webp','andes.webp','mozambique.webp','8k_earth_daymap.jpg'])
      assert.ok(pending.has(file),'Missing test request: '+file);
    unlock();await ready(page,'mozambique');
    const after=await station(page);
    assert.equal(after.time,before.time);assert.deepEqual(before.pose,after.pose);
    assert.equal(after.maps['east-china'],undefined);assert.equal(after.maps.andes,undefined);
    const entry={previewMs,fixedLights,heldAssets:pending.size,upgraded:true};
    report.push(entry);console.log(entry);
  }finally{unlock();await page.close();}
}

async function direct(){
  const page=await browser.newPage({viewport:{width:1300,height:800},reducedMotion:'no-preference'});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url());});
  try{
    for(const [shot,region,epoch] of [['dawn','andes',1797237992415],['city','east-china',1797241212000],
      ['ocean','mozambique',1797239721000]]){
      const link=earth.replace('1797287400000',String(epoch))+'&station=tiangong'+(shot==='ocean'?'':'&shot='+shot);
      await page.goto(base+link,{waitUntil:'domcontentloaded'});
      await loaded(page);
      await wait(page,key=>{
        const orbit=window.solarAtlas.snapshot().tiangong;
        return orbit?.initialized&&!!orbit.maps[key];
      },region);
      const a=await station(page);assert.ok(a.playing);assert.equal(a.port,shot==='city');
      await wait(page,start=>window.solarAtlas.snapshot().tiangong.time>start+140,a.time);
      await button(page,'info').click();
      const saved=(await station(page)).time;await page.waitForTimeout(220);
      assert.equal((await station(page)).time,saved);
      await button(page,'dismiss').click();await animatedExamples(page,shot);
      await button(page,'back').click();
      const restored=await atlas(page);
      assert.equal(restored.selected,'earth');assert.equal(restored.date,epoch);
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
  await progressive();
  await writeFile(new URL('qa.json',dirname),JSON.stringify(report,null,2)+'\n');
  console.log('Tiangong: 3 viewport flows, 3 bookmarks, non-Earth guard and delayed maps passed.');
}finally{await browser.close();}
