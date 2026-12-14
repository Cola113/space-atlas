import { PASS, passTime, locationName, stationFrame } from './orbit.js';
import { createStage } from './stage.js';
import { createStationUI, icon } from './ui.js';
import { bindGestures } from './gestures.js';

const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const compact=()=>innerWidth/innerHeight<1.24;
const startTimes={ocean:PASS.ocean, dawn:PASS.dawn+15800, city:PASS.city};

// Frame presets are only bookmarks. They change neither orbital parameters
// nor the atlas clock. Both views share one ray-sphere Earth and one time.
function poses(name){
  const narrow=compact();
  if(name==='dawn')return {
    exterior:narrow ? {yaw:6.9,pitch:25,range:98,bank:-13} : {yaw:-10,pitch:21,range:122,bank:-17},
    interior:{yaw:8.4,pitch:29},
  };
  if(name==='city')return {
    exterior:{yaw:19,pitch:57,range:narrow?109:112,bank:-17},
    interior:{yaw:0,pitch:79},
  };
  return {
    exterior:narrow ? {yaw:21,pitch:28,range:94,bank:-22} : {yaw:28,pitch:26,range:84,bank:-11},
    interior:{yaw:6,pitch:42},
  };
}

export function createStation({shot,onClose}){
  const ui=createStationUI();
  const {dialog,viewport,details,timeline}=ui;
  const abort=new AbortController();
  const listen=(el,name,fn,options={})=>el.addEventListener(name,fn,{...options,signal:abort.signal});
  const motion=matchMedia('(prefers-reduced-motion: reduce)');
  let playing=!motion.matches,speed=8,disposed=false,lost=false,initialized=false;
  let engine,raf=0,previous=0,shownSecond=null,timer=0;
  let time=PASS.ocean,frame=null,port=false,views,bookmark,wasCompact=compact();
  const pose=()=>port?views.interior:views.exterior;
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
    disposed=true;abort.abort();cancelAnimationFrame(raf);clearTimeout(timer);
    if(details.open)details.close();
    if(dialog.open)dialog.close();
    dialog.remove();engine?.dispose();
  }
  function back(){
    if(disposed)return;
    dispose();onClose();
  }
  function syncButton(button,label,symbol){
    button.title=label;button.setAttribute('aria-label',label);
    button.innerHTML=icon(symbol);
  }
  function updatePlayback(){
    const end=time>=PASS.end;
    const label=end?'重新播放这一圈':playing?'暂停':'播放';
    syncButton(ui.play,label,end?'reset':playing?'pause':'play');
    ui.speed.textContent=speed+'×';
    ui.speed.title='切换速度，当前 '+speed+' 倍';
    ui.speed.setAttribute('aria-label',ui.speed.title);
    previous=0;invalidate();
  }
  function syncClock(){
    timeline.value=String(time-PASS.start);
    const sec=Math.floor(time/1000);
    if(shownSecond===sec)return;
    shownSecond=sec;
    const local=passTime(time),region=locationName(frame);
    ui.clock.textContent=local;
    ui.clock.dateTime='2026-12-14T'+local+'+08:00';
    ui.location.textContent=region;
    ui.height.textContent=Math.round(frame.height)+' km';
    timeline.setAttribute('aria-valuetext',local+' 北京时间，'+region);
  }
  function draw(now){
    raf=0;
    if(disposed||document.hidden||details.open||lost)return;
    // A slow texture decode, hidden tab or focus change must not skip sunrise.
    if(playing&&previous&&initialized){
      const elapsed=Math.max(0,Math.min(200,now-previous));
      time=Math.min(PASS.end,time+Math.round(elapsed*speed));
      if(time===PASS.end){playing=false;updatePlayback();}
    }
    previous=now;
    if(!frame||frame.time!==time)frame=stationFrame(time);
    try{
      engine.draw(frame,pose());
      syncClock();
      if(!initialized){
        const maps=engine.snapshot().maps;
        if(!Object.values(maps).includes('loading')){
          initialized=true;
          if(ui.message.textContent==='正在准备地球影像…')ui.message.hidden=true;
          dialog.removeAttribute('aria-busy');
        }
      }
    }catch(err){
      playing=false;updatePlayback();cancelAnimationFrame(raf);raf=0;
      console.warn('Tiangong frame unavailable',err);
      report('暂时无法显示天宫。请返回地球后重试。');
      return;
    }
    if(playing&&initialized)invalidate();
  }
  function setView(interior){
    port=interior;
    const label=port?'看舱外':'进舷窗';
    ui.title.textContent=port?'天和舷窗':'天宫空间站';
    syncButton(ui.view,label,port?'station':'window');
    const caption=document.createElement('span');caption.textContent=label;ui.view.append(caption);
    viewport.setAttribute('aria-label',port?'天和舷窗视图。拖动视线或缩放地球。':
      '天宫三维视图。拖动旋转，滚轮或双指缩放，点空间站进入舷窗。');
    invalidate();
  }
  function setPoses(name){
    const {interior,exterior}=poses(name);
    bookmark=name;
    views={interior:{...interior,zoom:1,port:true},exterior:{...exterior,zoom:1,port:false}};
  }
  function jump(name){
    setPoses(name);
    time=startTimes[name];speed=name==='ocean'?8:1;
    setView(name==='city');updatePlayback();
  }
  function play(){
    playing=!playing;
    if(playing&&time>=PASS.end)time=PASS.start;
    updatePlayback();
  }
  function rotate(dx,dy){
    const p=pose();
    const factor=(port?1:-1)/Math.sqrt(p.zoom);
    p.yaw=(p.yaw+dx*factor)%360;
    p.pitch=clamp(p.pitch+(port?-1:1)*dy/Math.sqrt(p.zoom),port?-6:-86,87);
    bookmark=null;invalidate();
  }
  function magnify(ratio){
    const p=pose();
    p.zoom=clamp(p.zoom*ratio,port ? .8 : .55,port?3.6:4.4);
    bookmark=null;invalidate();
  }
  function toggle(){
    // Preserve the user's viewing direction the first time they leave a
    // manually framed exterior. Later toggles retain two independent poses.
    if(!port&&!bookmark&&!views.interior.visited){
      views.interior.yaw=views.exterior.yaw;
      views.interior.pitch=clamp(views.exterior.pitch,12,84);
    }
    setView(!port);views.interior.visited=true;
  }
  function handleKeys(e){
    if(details.open||e.altKey||e.metaKey||e.ctrlKey)return;
    if(e.target===timeline&&e.key.startsWith('Arrow'))return;
    if(e.key===' '&&e.target.tagName==='BUTTON')return;
    switch(e.key){
      case 'ArrowLeft':rotate(-8,0);break;
      case 'ArrowRight':rotate(8,0);break;
      case 'ArrowUp':rotate(0,-8);break;
      case 'ArrowDown':rotate(0,8);break;
      case '+':case '=':magnify(1.18);break;
      case '-':magnify(1/1.18);break;
      case ' ':play();break;
      case 'r':case 'R':jump('ocean');break;
      case 'Enter':if(e.target===viewport)toggle();else return;break;
      default:return;
    }
    e.preventDefault();e.stopPropagation();
  }
  try{
    document.body.append(dialog);dialog.setAttribute('aria-busy','true');dialog.showModal();
    engine=createStage({canvas:viewport,invalidate,onError:error});
    timer=setTimeout(()=>{if(!initialized&&ui.message.hidden)report('正在准备地球影像…');},650);
    const resetPointers=bindGestures(viewport,{listen,rotate,magnify,tap:(x,y)=>{
      if(!port&&engine.hit(x,y))toggle();
    }});
    listen(ui.back,'click',back);
    listen(dialog,'cancel',e=>{e.preventDefault();back();});
    listen(dialog,'close',back);
    listen(dialog,'keydown',handleKeys);
    listen(ui.play,'click',play);
    listen(ui.speed,'click',()=>{speed=speed===1?8:speed===8?30:1;updatePlayback();});
    listen(ui.view,'click',toggle);
    listen(ui.dawn,'click',()=>jump('dawn'));
    listen(ui.city,'click',()=>jump('city'));
    listen(ui.reset,'click',()=>jump('ocean'));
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
    listen(timeline,'input',()=>{
      time=PASS.start+Number(timeline.value);
      playing=false;updatePlayback();
    });
    // One arrow press should traverse a useful, visible interval, not 1 ms.
    listen(timeline,'keydown',e=>{
      if(!e.key.startsWith('Arrow'))return;
      e.preventDefault();
      const step=e.shiftKey?60000:5000;
      const direction=e.key==='ArrowLeft'||e.key==='ArrowDown'?-1:1;
      time=clamp(time+direction*step,PASS.start,PASS.end);
      playing=false;updatePlayback();
    });
    listen(window,'resize',()=>{
      resetPointers();engine.resize();
      if(compact()!==wasCompact&&bookmark)setPoses(bookmark);
      wasCompact=compact();invalidate();
    });
    listen(document,'visibilitychange',()=>{
      previous=0;resetPointers();cancelAnimationFrame(raf);raf=0;invalidate();
    });
    listen(motion,'change',e=>{if(e.matches){playing=false;updatePlayback();}});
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
        engine=createStage({canvas:viewport,invalidate,onError:error});
        lost=false;initialized=false;previous=0;
        dialog.setAttribute('aria-busy','true');
        report('正在准备地球影像…');invalidate();
      }catch{
        report('暂时无法恢复画面，请返回地球后重试。');
      }
    });
    jump(shot==='dawn'||shot==='city'?shot:'ocean');
  }catch(error){
    dispose();throw error;
  }
  const stationSnapshot=()=>({
    time,playing,speed,initialized,lost,port,pose:{...pose()},info:details.open,
    latitude:frame?.latitude,longitude:frame?.longitude,height:frame?.height,
    sun:frame?.sun.toArray(),visible:frame?.visible,location:frame&&locationName(frame),
    ...engine.snapshot(),
  });
  return {dispose,stationSnapshot};
}
