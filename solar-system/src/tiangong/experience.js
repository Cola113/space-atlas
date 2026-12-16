import { PASS, locationName, stationFrame } from './orbit.js';
import { createStage } from './stage.js';
import { createStationUI } from './ui.js';
import { stationControls, interval } from './controls.js';
import { marks, presets, parts, partPose, clamp, handTime, interpolatePose } from './director.js';
import { bindGestures } from './gestures.js';
import { copyObservationLink, observationURL } from '../../../platform/share-state.ts';

export function createStation({shot,offset,porthole,onClose,earthImages}){
  const ui=createStationUI();
  const {dialog,viewport,details,timeline}=ui;
  const controls=stationControls(ui);
  const abort=new AbortController();
  const listen=(el,name,fn,options={})=>el.addEventListener(name,fn,{...options,signal:abort.signal});
  const motion=matchMedia('(prefers-reduced-motion: reduce)');
  let playing=!motion.matches,speed=8,disposed=false,lost=false,initialized=false;
  let engine,raf=0,previous=0,timer=0;
  let time=PASS.ocean,frame=null,port=false,views,route='ocean',fine=false,manuallyAimed=false;
  let selected=null,focus=null,tween=null,painted=null,hoverFrame=0,pointer=null;
  const pose=()=>port?views.interior:focus||views.exterior;
  function invalidate(){
    if(!disposed&&!raf&&!lost&&!document.hidden&&!details.open)raf=requestAnimationFrame(draw);
  }
  function report(message,duration=0){
    clearTimeout(timer);
    ui.message.textContent=message;ui.message.hidden=false;
    if(duration)timer=setTimeout(()=>{ui.message.hidden=true;},duration);
  }
  function error(key){
    if(key==='ground')report('地表图未能加载。可返回地球后重试。');
    else report('部分细节未加载，正在使用基础图。',5000);
  }
  function dispose(){
    if(disposed)return;
    disposed=true;abort.abort();cancelAnimationFrame(raf);cancelAnimationFrame(hoverFrame);clearTimeout(timer);
    if(details.open)details.close();
    if(dialog.open)dialog.close();
    dialog.remove();engine?.dispose();
  }
  function back(){
    if(disposed)return;
    dispose();onClose();
  }
  function updatePlayback(){
    controls.playback(time,playing,speed);previous=0;invalidate();
  }
  function draw(now){
    raf=0;
    if(disposed||document.hidden||details.open||lost)return;
    // A view change never advances the time: the two sides of a window
    // really are the same moment. Hidden tabs and stalled decodes do not skip it.
    if(playing&&previous&&initialized&&!tween){
      const elapsed=clamp(now-previous,0,200);
      const end=interval(fine)[1];
      time=Math.min(end,time+Math.round(elapsed*speed));
      if(time===end){playing=false;updatePlayback();}
    }
    previous=now;
    if(!frame||frame.time!==time)frame=stationFrame(time);
    let camera=pose();
    if(tween){
      tween.start??=now;
      const phase=(now-tween.start)/tween.duration;
      if(phase>=1)tween=null;
      else camera=interpolatePose(tween.from,camera,phase,tween.mechanism);
    }
    try{
      engine.draw(frame,camera);
      painted={...camera};
      controls.clock(frame);controls.subject(frame,selected,pose(),route);
      if(!initialized){
        // A georeferenced preview is enough to fly. Full maps can arrive later.
        if(engine.readyToPlay()){
          initialized=true;
          if(ui.message.textContent==='正在准备地球影像…')ui.message.hidden=true;
          dialog.removeAttribute('aria-busy');
        }
      }
    }catch(err){
      playing=false;tween=null;updatePlayback();cancelAnimationFrame(raf);raf=0;
      console.warn('Tiangong frame unavailable',err);
      report('暂时无法显示天宫。请返回地球后重试。');
      return;
    }
    if(tween||(playing&&initialized))invalidate();
  }
  function animate(duration,mechanism=false){
    hover(null);
    tween=duration&&painted&&!motion.matches?{from:painted,duration,mechanism}:null;
    controls.view(port,selected);
    previous=0;invalidate();
  }
  function jump(name){
    selected=focus=null;manuallyAimed=false;route=name;fine=name==='dawn';
    views=presets(name,innerWidth/innerHeight);
    initialized=false;
    time=marks[name];speed=name==='ocean'?8:1;
    port=name==='city';
    controls.range(fine);updatePlayback();animate(0);
  }
  function play(){
    playing=!playing;
    const [from,to]=interval(fine);
    if(playing&&time>=to)time=from;
    updatePlayback();
  }
  function seek(next){
    time=clamp(next,...interval(fine));
    playing=false;updatePlayback();
  }
  function hand(x0){
    if(!fine||selected)return null;
    const at=time;
    return x=>seek(handTime(at,x-x0,innerWidth));
  }
  function rotate(dx,dy){
    const p=pose();
    const factor=(port?1:-1)/Math.sqrt(p.zoom);
    p.yaw=(p.yaw+dx*factor)%360;
    p.pitch=clamp(p.pitch+(port?-1:1)*dy/Math.sqrt(p.zoom),port?-6:-86,87);
    if(!focus)manuallyAimed=true;
    tween=null;invalidate();
  }
  function magnify(ratio){
    const p=pose();
    p.zoom=clamp(p.zoom*ratio,port ? .8 : .55,port?3.6:4.4);
    if(!focus)manuallyAimed=true;
    tween=null;invalidate();
  }
  function toggle(){
    // Yaw, pitch, zoom, bank and lens are identical on both sides of the
    // coast bookmark, including after a user has moved the camera.
    const next=port?views.exterior:views.interior;
    if(route==='city'&&!focus){
      const {yaw,pitch,zoom}=pose();
      Object.assign(next,{yaw,pitch,zoom});
    }else if(!port&&!focus&&manuallyAimed&&!views.interior.visited){
      views.interior.yaw=views.exterior.yaw;
      views.interior.pitch=clamp(views.exterior.pitch,12,84);
    }
    selected=focus=null;
    port=!port;views.interior.visited=true;
    animate(670);
  }
  function overview(){
    selected=focus=null;port=false;animate(620);
  }
  function reset(){
    if(selected)overview();else jump('ocean');
  }
  function study(id){
    if(!parts[id])return;
    if(id===selected){
      if(id==='wentian'){focus.arm=1-focus.arm;animate(960);}
      else if(id==='mengtian'){focus.cargo=1-focus.cargo;animate(1300);}
      else overview();
      return;
    }
    const equipment=id==='wentian'||id==='mengtian';
    selected=id;focus=partPose(id,innerWidth/innerHeight);port=false;
    animate(equipment?1760:720,equipment);
  }
  function tap(x,y,touch){
    if(port||lost)return;
    const part=engine.hit(x,y,touch);
    if(part==='window')toggle();
    else if(part)study(part);
    else if(selected)overview();
  }
  function hover(e){
    if(!e||port||lost||tween){
      pointer=null;cancelAnimationFrame(hoverFrame);hoverFrame=0;controls.hover(null);return;
    }
    pointer={x:e.clientX,y:e.clientY};
    if(!hoverFrame)hoverFrame=requestAnimationFrame(()=>{
      hoverFrame=0;
      const {x,y}=pointer;
      controls.hover(engine.hit(x,y),x,y);
    });
  }
  function handleKeys(e){
    if(details.open||e.altKey||e.metaKey||e.ctrlKey)return;
    if(e.target===timeline&&e.key.startsWith('Arrow'))return;
    if(e.key===' '&&e.target.tagName==='BUTTON')return;
    if(fine&&['ArrowLeft','ArrowRight'].includes(e.key)){seek(time+(e.key==='ArrowLeft'?-500:500));e.preventDefault();return;}
    switch(e.key){
      case 'ArrowLeft':rotate(-8,0);break;
      case 'ArrowRight':rotate(8,0);break;
      case 'ArrowUp':rotate(0,-8);break;
      case 'ArrowDown':rotate(0,8);break;
      case '+':case '=':magnify(1.18);break;
      case '-':magnify(1/1.18);break;
      case ' ':play();break;
      case 'r':case 'R':reset();break;
      case '1':study('wentian');break;
      case '2':study('mengtian');break;
      case '3':study('wing-1');break;
      case 'Enter':if(e.target===viewport)toggle();else return;break;
      default:return;
    }
    e.preventDefault();e.stopPropagation();
  }
  try{
    document.body.append(dialog);dialog.setAttribute('aria-busy','true');dialog.showModal();
    engine=createStage({canvas:viewport,invalidate,onError:error,earthImages});
    timer=setTimeout(()=>{if(!initialized&&ui.message.hidden)report('正在准备地球影像…');},650);
    const resetPointers=bindGestures(viewport,{listen,rotate,magnify,tap,hand,hover});
    listen(ui.back,'click',back);
    listen(dialog,'cancel',e=>{e.preventDefault();back();});
    listen(dialog,'close',back);
    listen(dialog,'keydown',handleKeys);
    listen(ui.play,'click',play);
    listen(ui.speed,'click',()=>{
      if(fine){fine=false;controls.range(false);controls.view(port,selected);speed=1;}
      else speed=speed===1?8:speed===8?30:1;
      updatePlayback();
    });
    listen(ui.view,'click',toggle);
    listen(ui.dawn,'click',()=>jump('dawn'));
    listen(ui.city,'click',()=>jump('city'));
    listen(ui.reset,'click',reset);
    listen(ui.share,'click',async()=>{
      const link = observationURL(location.origin, {
        kind: 'tiangong',
        shot: route === 'dawn' || route === 'city' ? route : 'ocean',
        offset: Math.max(0, Math.round(time - PASS.start)),
        porthole: port,
      });
      if (await copyObservationLink(link) && !disposed) report('已复制天宫观测链接', 2600);
    });
    listen(ui.info,'click',()=>{
      details.showModal();details.scrollTop=0;previous=0;resetPointers();
    });
    listen(ui.dismiss,'click',()=>details.close());
    listen(details,'close',()=>{previous=0;invalidate();});
    listen(details,'click',e=>{
      if(e.target!==details)return;
      const b=details.getBoundingClientRect();
      if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)details.close();
    });
    listen(timeline,'input',()=>seek(interval(fine)[0]+Number(timeline.value)));
    // One arrow press should traverse a useful, visible interval, not 1 ms.
    listen(timeline,'keydown',e=>{
      if(!e.key.startsWith('Arrow'))return;
      e.preventDefault();
      const step=fine?(e.shiftKey?5000:500):(e.shiftKey?60000:5000);
      const direction=e.key==='ArrowLeft'||e.key==='ArrowDown'?-1:1;
      seek(time+direction*step);
    });
    listen(window,'resize',()=>{
      resetPointers();engine.resize();
      if(!manuallyAimed)views=presets(route,innerWidth/innerHeight);
      if(selected&&(selected==='wing-0'||selected==='wing-1'))focus=partPose(selected,innerWidth/innerHeight);
      tween=null;invalidate();
    });
    listen(document,'visibilitychange',()=>{
      previous=0;resetPointers();cancelAnimationFrame(raf);raf=0;invalidate();
    });
    listen(motion,'change',e=>{if(e.matches){playing=false;tween=null;updatePlayback();}});
    listen(viewport,'webglcontextlost',e=>{
      e.preventDefault();lost=true;previous=0;
      cancelAnimationFrame(raf);raf=0;
      // Release the old generation while its context is still lost. Otherwise
      // cached Three.js listeners try to delete old buffers on the new context.
      engine.dispose(true);
      report('图形显示中断，正在恢复。也可以返回地球后重试。');
    });
    listen(viewport,'webglcontextrestored',()=>{
      try{
        engine=createStage({canvas:viewport,invalidate,onError:error,earthImages});
        lost=false;initialized=false;previous=0;
        dialog.setAttribute('aria-busy','true');
        report('正在准备地球影像…');invalidate();
      }catch{
        report('暂时无法恢复画面，请返回地球后重试。');
      }
    });
    jump(shot==='dawn'||shot==='city'?shot:'ocean');
    if (Number.isFinite(offset)) {
      time = clamp(PASS.start + offset, PASS.start, PASS.end);
      if (fine) { fine = false; controls.range(false); }
      updatePlayback();
    }
    if (porthole && !port) {
      port = true;
      controls.view(port, selected);
      invalidate();
    }
  }catch(error){
    dispose();throw error;
  }
  const stationSnapshot=()=>({
    time,playing,speed,initialized,lost,port,pose:{...pose()},info:details.open,
    selected,route,fine,transition:!!tween,shown:{...painted},
    latitude:frame?.latitude,longitude:frame?.longitude,height:frame?.height,
    sun:frame?.sun.toArray(),visible:frame?.visible,location:frame&&locationName(frame),
    ...engine.snapshot(),
  });
  return {dispose,stationSnapshot};
}
