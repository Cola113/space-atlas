import '../../platform/tokens.css';
import './style.css';
import { NebulaRenderer } from './Renderer';
import { isQuality } from './Quality';
import { NebulaCamera, type FreeView } from './Camera';
import { Vector3 } from 'three';
import { NebulaUI } from './Interface';
import { LANDMARKS, type LandmarkId } from './Landmarks';
import { copyObservationLink, observationURL, readObservationShare, type OrionShare } from '../../platform/share-state';
import { mountNavigation } from '../../platform/navigation';
import { readSession, rememberScene } from '../../platform/session';
import { mountSceneLoader, type LoaderController } from '../../platform/loader';
const canvas=document.querySelector<HTMLCanvasElement>('#universe')!;
let pipeline:NebulaRenderer, rig:NebulaCamera, ui:NebulaUI;
let loader:LoaderController | undefined;
let raf=0, previous=0, ready=false, disposed=false, contextLost=false;
let detachNavigation=()=>{},detachSession=()=>{};
let uiTime=0;
let landmark:LandmarkId|undefined;
const events=new AbortController();
const state=()=>({version:5,ready,disposed,mode:rig.view?'free':'cruise',cruise:rig.cruising,cruiseTime:rig.time,shot:rig.shot,pose:rig.pose(),view:rig.view,landmark,infrared:pipeline.band,split:pipeline.split,aspect:rig.camera.aspect,quality:pipeline.quality,currentQuality:pipeline.current,exposure:pipeline.exposure,stars:pipeline.starBrightness,frames:pipeline.frames,fps:pipeline.adaptive.fps,rendering:pipeline.diagnostics(),errors:pipeline.errors});
function sync(){
 if(!ready)return;
 ui.sync(rig.cruising,rig.shot,pipeline.quality,pipeline.current,pipeline.adaptive.fps);
 ui.updateBand(pipeline.band,pipeline.split);
}
function band(value:number,split=false){
 pipeline.band=Math.max(0,Math.min(1,value));pipeline.split=split;
 sync();requestRender();
}
function clearLandmark(){
 if(!landmark)return;
 landmark=undefined;ui.closeBrief(false,true);
}
function focusLandmark(id:LandmarkId,opener?:HTMLElement){
 const entry=LANDMARKS.find(item=>item.id===id);
 if(!entry)return;
 landmark=id;rig.focus(entry.view);ui.showBrief(id,opener,Boolean(opener));
 sync();requestRender();
}
async function share(){
 const payload:OrionShare={kind:'orion-nebula',time:rig.time,playing:rig.cruising,camera:rig.view,
  landmark,infrared:pipeline.band,split:pipeline.split,exposure:pipeline.exposure,stars:pipeline.starBrightness};
 if(await copyObservationLink(observationURL(location.origin,payload)))ui.notice('已复制观测链接');
}
function requestRender(){if(ready&&!disposed&&!document.hidden&&!contextLost&&!raf)raf=requestAnimationFrame(frame);}
function resize(){if(!rig)return;rig.resize(innerWidth,innerHeight);pipeline.resize(innerWidth,innerHeight);previous=0;requestRender();}
function frame(now:number){
 raf=0;
 if(disposed||document.hidden||contextLost)return;
 const elapsed=previous?now-previous:1000/60;previous=now;
 if(rig.cruising&&elapsed>0)pipeline.sample(elapsed,now);
 rig.update(Math.min(.07,elapsed/1000));pipeline.render(rig.camera);ui.project(rig.camera);
 if(now-uiTime>450){uiTime=now;sync();}
 if(rig.moving)requestRender();else previous=0;
}
function visibility(){cancelAnimationFrame(raf);raf=0;previous=0;pipeline.adaptive.exclude(performance.now());requestRender();}
function dispose(){if(disposed)return;disposed=true;ready=false;cancelAnimationFrame(raf);loader?.dispose();detachSession();detachNavigation();events.abort();ui?.dispose();pipeline?.dispose();}
function fail(error:unknown){if(disposed)return;console.error(error);if(loader)loader.hideImmediate();else document.getElementById('loading')!.hidden=true;const host=document.getElementById('fatal')!;host.hidden=false;host.textContent='星云未能加载，请检查网络与浏览器硬件加速后刷新。';dispose();}

async function capture() {
 try {
  pipeline.adaptive.exclude(performance.now());previous=0;
  pipeline.render(rig.camera);
  const output=document.createElement('canvas');
  output.width=Math.max(640,canvas.width);output.height=Math.round(canvas.height*output.width/canvas.width);
  const ctx=output.getContext('2d')!;ctx.drawImage(canvas,0,0,output.width,output.height);
  const font=Math.max(12,Math.round(output.width/112));ctx.font=font+'px Arial';
  const lines:string[]=[];
  for(const credit of ui.creditLines(pipeline.band,pipeline.split)){
   let line='';
   for(const word of credit.split(' ')){
    const candidate=line?line+' '+word:word;
    if(line&&ctx.measureText(candidate).width>output.width-32){lines.push(line);line=word;}
    else line=candidate;
   }
   if(line)lines.push(line);
  }
  lines.push('Orion Nebula | Illustrative 3D depths and star distances');
  const height=lines.length*(font+5)+20;ctx.fillStyle='#06090cf5';ctx.fillRect(0,output.height-height,output.width,height);
  ctx.fillStyle='#dae4e0';lines.forEach((value,i)=>ctx.fillText(value,16,output.height-height+font+10+i*(font+5)));
  const blob=await new Promise<Blob|null>(resolve=>output.toBlob(resolve,'image/png'));
  if(!blob)throw new Error('Capture failed');
  const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download='orion-nebula.png';link.click();setTimeout(()=>URL.revokeObjectURL(url),10000);
  ui.notice('画面已保存');
 }catch{ui.notice('截图未能保存，请重试');}
}
async function start(){
 loader=mountSceneLoader(document.getElementById('loading'),{
  theme:'orion-nebula',
  eyebrow:'DEEP SKY // M42 / NGC 1976',
  title:'正在建立星云观测场',
  initialStatus:'加载哈勃云气密度图与梯形星团星表',
  indeterminate:true,
 });
 pipeline=new NebulaRenderer(canvas);
 rig=new NebulaCamera();
 ui=new NebulaUI({
  cruise:()=>{rig.toggleCruise();if(rig.cruising)clearLandmark();previous=0;pipeline.adaptive.exclude(performance.now());sync();requestRender();},capture:()=>{void capture();},
  band, switchBand:()=>band(pipeline.band>=.5?0:1), toggleSplit:()=>band(pipeline.band,!pipeline.split),
  landmark:focusLandmark,zoom:factor=>{rig.zoom(factor);requestRender();},refresh:requestRender,share:()=>{void share();},
  quality:value=>{pipeline.setQuality(value);previous=0;sync();requestRender();},
  exposure:value=>{pipeline.exposure=value;requestRender();},stars:value=>{pipeline.starBrightness=value;requestRender();},
 });
 detachNavigation=mountNavigation('orion-nebula');resize();
 loader.setProgress(0.32,'解析三维云气与尘埃密度场');
 await pipeline.initialize();if(disposed)return;
 loader.setProgress(0.88,'装配梯形星团与背景恒星');
 const shared=readObservationShare(location.search,'orion-nebula');
 const saved=shared?undefined:readSession<Partial<ReturnType<typeof state>>>('orion-nebula');
 if(saved){
  if(isQuality(saved.quality))pipeline.setQuality(saved.quality);
  for(const [key,id,min,max] of [['exposure','exposure',.5,2.2],['starBrightness','stars',0,1.5]] as const){
   const value=id==='stars'?saved.stars:saved.exposure;
   if(typeof value==='number'&&Number.isFinite(value)){
    pipeline[key]=Math.max(min,Math.min(max,value));
    (document.getElementById(id) as HTMLInputElement).value=String(pipeline[key]);
    document.getElementById(id+'-value')!.textContent=pipeline[key].toFixed(2);
   }
  }
  (document.getElementById('quality') as HTMLSelectElement).value=pipeline.quality;
  if((saved.version===4||saved.version===5)&&typeof saved.cruiseTime==='number'&&Number.isFinite(saved.cruiseTime)){
   const candidate=saved.view;
   const view=candidate&&[candidate.yaw,candidate.pitch,candidate.zoom,candidate.u,candidate.v].every(Number.isFinite)?candidate:undefined;
   rig.restore(saved.cruiseTime,saved.cruise!==false,view);
   if(typeof saved.infrared==='number'&&Number.isFinite(saved.infrared))band(saved.infrared,saved.split===true);
   if(LANDMARKS.some(entry=>entry.id===saved.landmark)){
    landmark=saved.landmark;ui.showBrief(landmark!);
   }
  }
 }
 if(shared?.state?.kind==='orion-nebula'){
  const settings=shared.state;
  pipeline.exposure=settings.exposure;pipeline.starBrightness=settings.stars;
  for(const [key,value] of [['exposure',settings.exposure],['stars',settings.stars]] as const){
   (document.getElementById(key) as HTMLInputElement).value=String(value);
   document.getElementById(key+'-value')!.textContent=value.toFixed(2);
  }
  band(settings.infrared,settings.split);
  landmark=LANDMARKS.find(entry=>entry.id===settings.landmark)?.id;
  const target=LANDMARKS.find(entry=>entry.id===landmark);
  rig.restore(settings.time,settings.playing,settings.camera??target?.view);
  if(landmark)ui.showBrief(landmark);
 }
 ready=true;document.documentElement.dataset.sceneReady='true';
 detachSession=rememberScene('orion-nebula',state);
 const signal=events.signal;
 window.addEventListener('pagehide',dispose,{once:true});
 window.addEventListener('pageshow',event=>{if(event.persisted&&disposed)location.reload();});
 window.addEventListener('resize',resize,{signal});
 document.addEventListener('visibilitychange',visibility,{signal});
 const pointers=new Map<number,{x:number;y:number}>();
 const release=(event:PointerEvent)=>{pointers.delete(event.pointerId);};
 canvas.addEventListener('pointerdown',event=>{
  if(event.button!==0)return;
  canvas.setPointerCapture(event.pointerId);
  pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});
 },{signal});
 canvas.addEventListener('pointermove',event=>{
  const previous=pointers.get(event.pointerId);
  if(!previous)return;
  const x=event.clientX,y=event.clientY;
  if(pointers.size===2){
   const other=Array.from(pointers).find(([id])=>id!==event.pointerId)![1];
   const before=Math.hypot(previous.x-other.x,previous.y-other.y);
   const after=Math.hypot(x-other.x,y-other.y);
   if(before>5)rig.zoom(after/before);
  }else rig.drag(x-previous.x,y-previous.y);
  pointers.set(event.pointerId,{x,y});
  clearLandmark();sync();requestRender();
 },{signal});
 for(const event of ['pointerup','pointercancel','lostpointercapture'] as const)canvas.addEventListener(event,release,{signal});
 canvas.addEventListener('wheel',event=>{
  event.preventDefault();
  const delta=event.deltaY*(event.deltaMode===1?16:event.deltaMode===2?innerHeight:1);
  rig.zoom(Math.exp(-Math.max(-350,Math.min(350,delta))*.0017));
  sync();requestRender();
 },{signal,passive:false});
 canvas.addEventListener('webglcontextlost',event=>{event.preventDefault();contextLost=true;cancelAnimationFrame(raf);raf=0;ui.notice('图形资源暂时中断，正在恢复');},{signal});
 canvas.addEventListener('webglcontextrestored',()=>location.reload(),{signal});
 (window as unknown as {orionAtlas:unknown}).orionAtlas={snapshot:state,band,focus:focusLandmark,restore:(time:number,playing:boolean,view?:FreeView)=>{rig.restore(time,playing,view);sync();requestRender();},transmission:(from:number[],to:number[])=>pipeline.transmission(new Vector3().fromArray(from),new Vector3().fromArray(to))};
 sync();pipeline.render(rig.camera);ui.project(rig.camera);loader.finish();visibility();
 if(shared?.warning)ui.notice(shared.warning);
}
void start().catch(fail);
if(import.meta.hot)import.meta.hot.dispose(dispose);
