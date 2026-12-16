import '../../platform/tokens.css';
import './style.css';
import { NebulaRenderer } from './Renderer';
import { isQuality } from './Quality';
import { NebulaCamera, type FreeView } from './Camera';
import { Vector3 } from 'three';
import { NebulaUI } from './Interface';
import { LANDMARKS, type LandmarkId } from './Landmarks';
import { getCatalogStar, type CatalogStarId } from './CatalogStars';
import { M43, ORION_BAR, TRAPEZIUM, referencePosition, referenceUv } from './Field';
import { ORION_RULER_SPEC, measureDeepSkySpan } from '../../platform/deep-sky-ruler';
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
let selectedStar:CatalogStarId|undefined;
let moonRefActive=false;
let catalogStarsActive=false;
let rulerActive=false;
let rulerA:[number,number]|null=null;
let rulerB:[number,number]|null=null;
const events=new AbortController();
const state=()=>({version:5,ready,disposed,mode:rig.view?'free':'cruise',cruise:rig.cruising,cruiseTime:rig.time,shot:rig.shot,pose:rig.pose(),view:rig.view,landmark,selectedStar,moonRef:moonRefActive,catalogStars:catalogStarsActive,ruler:rulerActive?{a:rulerA,b:rulerB,span:rulerA&&rulerB?measureDeepSkySpan(ORION_RULER_SPEC,rulerA,rulerB):null}:null,infrared:pipeline.band,split:pipeline.split,aspect:rig.camera.aspect,quality:pipeline.quality,currentQuality:pipeline.current,exposure:pipeline.exposure,stars:pipeline.starBrightness,frames:pipeline.frames,fps:pipeline.adaptive.fps,rendering:pipeline.diagnostics(),errors:pipeline.errors});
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
function clearStar(){
 if(!selectedStar)return;
 selectedStar=undefined;ui.closeStarCard(false,true);
}
function focusLandmark(id:LandmarkId,opener?:HTMLElement){
 const entry=LANDMARKS.find(item=>item.id===id);
 if(!entry)return;
 clearStar();
 landmark=id;rig.focus(entry.view);ui.showBrief(id,opener,Boolean(opener));
 sync();requestRender();
}
function toggleMoonRef(force?:boolean){
 moonRefActive=force===undefined?!moonRefActive:force;
 ui.setMoonRef(moonRefActive);
 ui.project(rig.camera,rig.targetPoint);
 sync();requestRender();
}
function toggleCatalogStars(force?:boolean){
 catalogStarsActive=force===undefined?!catalogStarsActive:force;
 if(!catalogStarsActive)selectedStar=undefined;
 ui.setCatalogStars(catalogStarsActive);
 ui.project(rig.camera,rig.targetPoint);
 sync();requestRender();
}
function selectStar(id:CatalogStarId,opener?:HTMLElement){
 const star=getCatalogStar(id);
 if(!star)return;
 clearLandmark();
 if(!catalogStarsActive){catalogStarsActive=true;ui.setCatalogStars(true);}
 selectedStar=id;
 rig.focus(star.view);
 ui.showStarCard(id,opener,Boolean(opener));
 sync();requestRender();
}
async function share(){
 const payload:OrionShare={kind:'orion-nebula',time:rig.time,playing:rig.cruising,camera:rig.view,
  landmark,infrared:pipeline.band,split:pipeline.split,exposure:pipeline.exposure,stars:pipeline.starBrightness};
 if(await copyObservationLink(observationURL(location.origin,payload)))ui.notice('已复制观测链接');
}
function requestRender(){if(ready&&!disposed&&!document.hidden&&!contextLost&&!raf)raf=requestAnimationFrame(frame);}
function resize(){if(!rig)return;rig.resize(innerWidth,innerHeight);pipeline.resize(innerWidth,innerHeight);previous=0;requestRender();}
function syncRulerHud(){
 const hud=document.getElementById('orion-ruler-hud')!;
 const svg=document.getElementById('orion-ruler-svg')!;
 const btn=document.getElementById('measure-button')!;
 btn.setAttribute('aria-pressed',String(rulerActive));
 canvas.classList.toggle('ruler-active',rulerActive);
 hud.hidden=!rulerActive;
 svg.toggleAttribute('hidden',!rulerActive);
 if(!rulerActive)return;
 if(rulerA&&rulerB){
  const m=measureDeepSkySpan(ORION_RULER_SPEC,rulerA,rulerB);
  document.getElementById('orion-ruler-readout')!.textContent=`${m.formattedAngle} · ${m.formattedPhysical}`;
  document.getElementById('orion-ruler-detail')!.textContent=m.formattedContext;
  document.getElementById('orion-ruler-note')!.textContent=m.disclaimer;
 }else if(rulerA){
  document.getElementById('orion-ruler-readout')!.textContent='已定起点 A — 轻点星云定终点 B';
  document.getElementById('orion-ruler-detail')!.textContent='仍可拖动环绕与缩放，轻点任意云区完成测距。';
  document.getElementById('orion-ruler-note')!.textContent=ORION_RULER_SPEC.citation;
 }else{
  document.getElementById('orion-ruler-readout')!.textContent='在星云上轻点两点测量角距与光年';
  document.getElementById('orion-ruler-detail')!.textContent='也可点击下方预设测量梯形星团到猎户座棒或 M43 的投影跨度。';
  document.getElementById('orion-ruler-note')!.textContent=ORION_RULER_SPEC.citation;
 }
}
function projectRuler(){
 const svg=document.getElementById('orion-ruler-svg') as unknown as SVGSVGElement|null;
 if(!svg||!rulerActive||!rig){if(svg)svg.replaceChildren();return;}
 if(!rulerA){svg.replaceChildren();return;}
 const w=innerWidth,h=innerHeight;
 svg.setAttribute('viewBox',`0 0 ${w} ${h}`);
 const NS='http://www.w3.org/2000/svg';
 const mk=(tag:string,attrs:Record<string,string>,text?:string)=>{
  const el=document.createElementNS(NS,tag);
  for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v);
  if(text!==undefined)el.textContent=text;
  return el;
 };
 const proj=(uv:[number,number])=>{
  const p=new Vector3(...referencePosition(uv[0],uv[1],0)).project(rig.camera);
  if(p.z>1)return null;
  return [(.5+.5*p.x)*w,(.5-.5*p.y)*h] as const;
 };
 const pa=proj(rulerA);
 if(!pa){svg.replaceChildren();return;}
 if(!rulerB){
  svg.replaceChildren(mk('circle',{cx:pa[0].toFixed(1),cy:pa[1].toFixed(1),r:'6',fill:'#fc553b',stroke:'#fff','stroke-width':'1.5'}));
  return;
 }
 const pb=proj(rulerB);
 if(!pb){svg.replaceChildren();return;}
 const m=measureDeepSkySpan(ORION_RULER_SPEC,rulerA,rulerB);
 const mx=(pa[0]+pb[0])/2+18,my=(pa[1]+pb[1])/2-14;
 const label=`${m.formattedAngle} · ${m.lightYears.toFixed(2)} 光年`;
 svg.replaceChildren(
  mk('line',{x1:pa[0].toFixed(1),y1:pa[1].toFixed(1),x2:pb[0].toFixed(1),y2:pb[1].toFixed(1),stroke:'#59f6de','stroke-width':'2.2','stroke-dasharray':'6 4'}),
  mk('circle',{cx:pa[0].toFixed(1),cy:pa[1].toFixed(1),r:'7',fill:'#060c14',stroke:'#fc553b','stroke-width':'2'}),
  mk('circle',{cx:pb[0].toFixed(1),cy:pb[1].toFixed(1),r:'7',fill:'#060c14',stroke:'#fc553b','stroke-width':'2'}),
  mk('rect',{x:(mx-74).toFixed(1),y:(my-13).toFixed(1),width:'148',height:'26',rx:'13',fill:'rgba(5,9,16,0.9)',stroke:'rgba(89,246,222,0.75)'}),
  mk('text',{x:mx.toFixed(1),y:(my+4).toFixed(1),fill:'#ecfffc','font-size':'11','font-family':'ui-monospace,Consolas,monospace','text-anchor':'middle'},label),
 );
}
function screenToOrionUv(clientX:number,clientY:number):[number,number]|null{
 const rect=canvas.getBoundingClientRect();
 const ndcX=((clientX-rect.left)/rect.width)*2-1;
 const ndcY=1-((clientY-rect.top)/rect.height)*2;
 const rayPoint=new Vector3(ndcX,ndcY,.5).unproject(rig.camera);
 const origin=rig.camera.position;
 const dir=rayPoint.sub(origin).normalize();
 if(Math.abs(dir.z)<1e-5)return null;
 const t=-origin.z/dir.z;
 if(t<=0)return null;
 const hit=origin.clone().addScaledVector(dir,t);
 const [u,v]=referenceUv(hit.x,hit.y,0);
 if(u<0||u>1||v<0||v>1)return null;
 return [u,v];
}
function toggleRuler(force?:boolean){
 rulerActive=force===undefined?!rulerActive:force;
 if(rulerActive){
  clearLandmark();
  if(rig.cruising){rig.toggleCruise();}
  if(!rulerA||!rulerB){rulerA=[TRAPEZIUM[0],TRAPEZIUM[1]];rulerB=[M43[0],M43[1]];}
 }
 syncRulerHud();sync();projectRuler();requestRender();
}
function frame(now:number){
 raf=0;
 if(disposed||document.hidden||contextLost)return;
 const elapsed=previous?now-previous:1000/60;previous=now;
 if(rig.cruising&&elapsed>0)pipeline.sample(elapsed,now);
 rig.update(Math.min(.07,elapsed/1000));pipeline.render(rig.camera);ui.project(rig.camera,rig.targetPoint);projectRuler();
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
  cruise:()=>{rig.toggleCruise();if(rig.cruising){clearLandmark();clearStar();}previous=0;pipeline.adaptive.exclude(performance.now());sync();requestRender();},capture:()=>{void capture();},
  band, switchBand:()=>band(pipeline.band>=.5?0:1), toggleSplit:()=>band(pipeline.band,!pipeline.split),
  landmark:focusLandmark,zoom:factor=>{rig.zoom(factor);requestRender();},refresh:requestRender,share:()=>{void share();},
  quality:value=>{pipeline.setQuality(value);previous=0;sync();requestRender();},
  exposure:value=>{pipeline.exposure=value;requestRender();},stars:value=>{pipeline.starBrightness=value;requestRender();},
  toggleRuler,
  toggleMoonRef,
  toggleCatalogStars,
  selectStar,
  clearRuler:()=>{rulerA=null;rulerB=null;syncRulerHud();projectRuler();requestRender();},
  rulerPreset:(preset)=>{
   rulerA=[TRAPEZIUM[0],TRAPEZIUM[1]];
   rulerB=preset==='bar'?[ORION_BAR[0],ORION_BAR[1]]:[M43[0],M43[1]];
   syncRulerHud();projectRuler();requestRender();
  },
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
 const pointers=new Map<number,{x:number;y:number;downX:number;downY:number;moved:boolean}>();
 const release=(event:PointerEvent)=>{
  const rec=pointers.get(event.pointerId);
  pointers.delete(event.pointerId);
  if(event.type==='pointerup'&&rec&&!rec.moved&&rulerActive&&pointers.size===0){
   const uv=screenToOrionUv(event.clientX,event.clientY);
   if(uv){
    if(!rulerA||rulerB){rulerA=uv;rulerB=null;}else{rulerB=uv;}
    syncRulerHud();projectRuler();requestRender();
   }
  }
 };
 canvas.addEventListener('pointerdown',event=>{
  if(event.button!==0)return;
  canvas.setPointerCapture(event.pointerId);
  pointers.set(event.pointerId,{x:event.clientX,y:event.clientY,downX:event.clientX,downY:event.clientY,moved:false});
 },{signal});
 canvas.addEventListener('pointermove',event=>{
  const previous=pointers.get(event.pointerId);
  if(!previous)return;
  const x=event.clientX,y=event.clientY;
  const moved=previous.moved||Math.hypot(x-previous.downX,y-previous.downY)>6;
  if(pointers.size===2){
   const other=Array.from(pointers).find(([id])=>id!==event.pointerId)![1];
   const before=Math.hypot(previous.x-other.x,previous.y-other.y);
   const after=Math.hypot(x-other.x,y-other.y);
   if(before>5)rig.zoom(after/before);
  }else if(moved)rig.drag(x-previous.x,y-previous.y);
  pointers.set(event.pointerId,{...previous,x,y,moved});
  if(moved){clearLandmark();clearStar();sync();requestRender();}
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
 (window as unknown as {orionAtlas:unknown}).orionAtlas={snapshot:state,band,focus:focusLandmark,toggleMoonRef,toggleCatalogStars,selectStar,restore:(time:number,playing:boolean,view?:FreeView)=>{rig.restore(time,playing,view);sync();requestRender();},transmission:(from:number[],to:number[])=>pipeline.transmission(new Vector3().fromArray(from),new Vector3().fromArray(to))};
 sync();pipeline.render(rig.camera);ui.project(rig.camera,rig.targetPoint);loader.finish();visibility();
 if(shared?.warning)ui.notice(shared.warning);
}
void start().catch(fail);
if(import.meta.hot)import.meta.hot.dispose(dispose);
