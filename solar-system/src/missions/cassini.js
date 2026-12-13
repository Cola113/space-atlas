import { createIcons, X, Info, Sun, Plus, Minus, RotateCcw, Play, Pause, MoveHorizontal, Rewind, Focus, Satellite, Orbit, Waves, Crosshair, Eclipse } from 'lucide';
import { loadCassiniE21, cassiniStateAt } from './cassini-e21.js';
import { nearestReading, windowAt, utcLabel } from './cassini-geometry.js';
import { attachGestures, grabFlight, missionCamera } from './cassini-camera.js';
import { createEncounter } from './cassini-scene.js';
import './cassini.css';

const icons={X,Info,Sun,Plus,Minus,RotateCcw,Play,Pause,MoveHorizontal,Rewind,Focus,Satellite,Orbit,Waves,Crosshair,Eclipse};
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const mark = `
  <canvas class="e21-sky" aria-hidden="true"></canvas>
  <div class="e21-pad" tabindex="0" role="application" aria-label="拖动卡西尼号控制飞越，空格播放或暂停。方向键旋转，按住 Shift 平移，加减号变焦，Home 重置"></div>
  <header class="e21-head">
    <div class="e21-title">
      <div class="e21-micro"><b></b> CASSINI <em>/</em> E-21 <em>/</em> 2015.10.28</div>
      <h1 id="e21-title">飞过土卫二的冰泉</h1>
      <p>卡西尼号放大示意 <span>·</span> 模拟镜头</p>
    </div>
    <div class="e21-options">
      <button class="e21-tools lab-more-toggle" aria-expanded="false">更多</button>
      <button class="e21-aid" aria-label="暗面提亮" title="暗面提亮" aria-pressed="true"><i data-lucide="sun"></i><span>暗面提亮</span></button>
      <button class="e21-plume" aria-label="喷流示意" title="喷流示意" aria-pressed="true"><i data-lucide="waves"></i><span>喷流示意</span></button>
      <button class="e21-info" aria-label="操作与数据来源" title="操作与数据来源"><i data-lucide="info"></i></button>
      <button class="e21-exit" aria-label="退出飞越" title="退出飞越"><i data-lucide="x"></i></button>
    </div>
  </header>
  <div class="e21-marker" hidden>
    <i></i>
    <span class="e21-handle" aria-hidden="true"><i data-lucide="move-horizontal"></i>拖动飞船</span>
  </div>
  <button class="e21-alert" hidden></button>
  <div class="e21-view-tools">
    <button class="e21-plus" aria-label="放大" title="放大"><i data-lucide="plus"></i></button>
    <button class="e21-reset" aria-label="重置镜头" title="重置镜头"><i data-lucide="rotate-ccw"></i></button>
    <button class="e21-minus" aria-label="缩小" title="缩小"><i data-lucide="minus"></i></button>
  </div>
  <button class="e21-locate" hidden><i data-lucide="crosshair"></i><span></span></button>
  <aside class="e21-error" role="status"><strong>还原飞越轨迹…</strong><span></span></aside>
  <footer class="e21-desk">
    <p class="e21-caption"></p>
    <div class="e21-stats">
      <div class="e21-time"><small>飞越时刻 · UTC</small><time></time></div>
      <div class="e21-alt"><small>参考面高度</small><strong></strong> <em>km</em></div>
      <div class="e21-speed"><small>相对速度</small><strong></strong> <em>km/s</em></div>
      <button class="e21-reading" title="跳到最近一笔采样，可用左右键逐笔查看">
        <span><small>INMS · C2 计数</small><output></output></span><strong></strong>
      </button>
    </div>
    <div class="e21-strip" tabindex="0" role="slider" aria-label="飞越时间，左右键移动，点选仪器采样">
      <svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true"></svg>
      <div class="e21-cursor"><i></i></div>
      <span class="e21-start"></span><span class="e21-hint" aria-hidden="true"></span><span class="e21-end"></span>
    </div>
    <div class="e21-actions">
      <div class="e21-playback">
        <button class="e21-play" aria-label="播放"><i data-lucide="play"></i><i data-lucide="pause"></i></button>
        <select class="e21-rate" aria-label="播放倍率"><option value="-4">−4×</option><option value=".25">¼×</option><option value="1" selected>1×</option><option value="4">4×</option><option value="5">5×</option><option value="15">15×</option></select>
        <button class="e21-near" title="回到最近点"><i data-lucide="focus"></i>最近点</button>
      </div>
      <div class="e21-encounter" role="group" aria-label="卡西尼号飞越">
        <button class="e21-back lab-play-target" data-fly="0"><i data-lucide="rewind"></i><i data-lucide="pause"></i><span>倒放</span></button>
        <button class="e21-forward lab-play-target" data-fly="1"><i data-lucide="play"></i><i data-lucide="pause"></i><span>穿过冰泉</span></button>
        <button class="e21-probe" aria-pressed="false"><i data-lucide="satellite"></i><span>跟着飞</span></button>
      </div>
      <div class="e21-cameras" role="group" aria-label="镜头">
        <button data-view="crossing"><i data-lucide="waves"></i>冰泉</button>
        <button data-view="pole"><i data-lucide="orbit"></i>南极</button>
        <button data-view="follow"><i data-lucide="satellite"></i>跟随</button>
        <button data-view="saturn" title="土星同框"><i data-lucide="eclipse"></i>土星</button>
        <button data-view="wide"><i data-lucide="focus"></i>全程</button>
      </div>
      <button class="e21-detail" aria-pressed="false">放大近掠 40 秒</button>
    </div>
  </footer>
  <dialog class="e21-guide" aria-labelledby="e21-info-title">
    <header><h2 id="e21-info-title">怎样看这次飞越</h2><button aria-label="关闭说明" autofocus><i data-lucide="x"></i></button></header>
    <div class="e21-notes">
      <p>2015 年 10 月 28 日，卡西尼号穿过土卫二南极的冰粒与水汽。此时南极正值冬夜，打开「暗面提亮」可辨认冰壳，不会改变太阳照射方向。</p>
      <h3>拖动飞船，来回穿过冰泉</h3>
      <p>点飞船或「穿过冰泉」向前飞，点「倒放」沿原路回看。近掠片段以四倍速度播放。也能直接拖动飞船，或点「跟着飞」换个角度。</p>
      <p>在「更多」里拖动时间尺，或在非跟随镜头中沿轨迹拖动。金线是已飞过的路段，虚线是后续轨迹。点「跟随」以探测器为中心转动，点「全程」看六分钟的完整路线。「土星」让你从模拟视角看土星与冰羽同框；从土卫二附近看，土星环几乎只有细细一线。单指或左键旋转，双指或右键平移，捏合或滚轮缩放。空格播放，时间尺上用方向键微调。</p>
      <h3>飞船为什么要穿过冰泉？</h3>
      <p>这样就能直接采样，不必钻进冰壳。科学家在这次飞越采集的气体里发现了氢气。这是任务团队后来的分析结果，不是从下面这组读数推断出来的。</p>
      <h3>蓝点是独立采样，不连成线</h3>
      <p>蓝圈标出时间最接近的采样，金色菱形表示当前时刻。点右侧读数可跳到蓝圈，也可以用左右键逐笔查看。</p>
      <p>每一点是质谱仪 INMS 在 CSN 模式下、质荷比 18 的一笔 C2 原始计数。样点间没有数据，不能从读数直接认定成分、气体浓度或喷发强度。</p>
      <h3>轨迹与示意的边界</h3>
      <p>位置、太阳和土星方向取自任务后重建的 SPICE 轨迹，未加光行时修正。高度是到任务三轴参考椭球的最短距离，不是离山峰的高度；速度取相对土卫二的惯性速率。飞船模型取自 NASA 的卡西尼号 B 版，已与惠更斯号分离，未绘制隔热毯。机身和冰粒均放大显示，飞船姿态、配色、补光与镜头均为示意，并非实拍或姿态测量。</p>
      <p>冰羽参照八处历史喷口的位置和方向，颗粒、扩散、速度和亮度为演示，不反映当天哪一处正在喷发。冰壳沿用卡西尼号多波段彩色拼接图，局部阴影随图保留。星点取自 HYG 星表，银河底色为图鉴绘制。</p>
      <nav aria-label="原始资料"></nav>
    </div>
  </dialog>`;

function initTimeline(strip,data,signal,seek) {
  const svg=strip.querySelector('svg');
  const maxCount=Math.max(1,...data.samples.map(p=>p.c2));
  let left, right, width, height, ring, pointer=null, dots=[];
  function refresh(detail) {
    [left,right]=windowAt(data,detail);
    width=strip.clientWidth;
    if (!width) return;
    height=svg.clientHeight;
    const base=height-7, fraction=t=>(t-left)/(right-left);
    const x=t=>fraction(t)*width;
    const y=n=>base-(base-6)*n/maxCount;
    const n=detail?40:72;
    const ticks=Array.from({length:n+1},(_,i)=>{
      const v=i*width/n;
      const long=i%(detail?5:6)===0;
      return `<path d="M${v} ${base+2} v${long?6:2}" stroke="${long?'#aabcca':'#617387'}" opacity=".62"/>`;
    });
    const ca=x(data.closestMs);
    svg.setAttribute('viewBox',`0 0 ${width} ${height}`);
    const entries=data.samples.filter(s=>s.utcMs>=left&&s.utcMs<=right);
    dots=entries.map(s=>({...s,x:x(s.utcMs),y:y(s.c2)}));
    svg.innerHTML=`
      <path d="M0 ${base} H${width}" stroke="#567089" stroke-opacity=".48"/>
      <path d="M${ca} 1 V${base}" stroke="#f7b566" stroke-opacity=".74" stroke-dasharray="3 3"/>
      ${ticks.join('')}
      ${dots.map(p=>`<circle cx="${p.x}" cy="${p.y}" r="${p.c2>0||detail?2.15:1.35}" fill="#87c9eb" opacity="${p.c2>0?1:.57}"/>`).join('')}
      <circle class="e21-sample" stroke="#a9e6ff" stroke-width="1.3" fill="none" r="5" />`;
    ring=svg.querySelector('.e21-sample');
    strip.querySelector('.e21-start').textContent=utcLabel(left);
    strip.querySelector('.e21-end').textContent=utcLabel(right);
    strip.setAttribute('aria-valuemin',String((left-data.startMs)/1000));
    strip.setAttribute('aria-valuemax',String((right-data.startMs)/1000));
  }
  function update(utcMs,reading) {
    if (!width) return;
    const p=dots.find(sample=>sample.utcMs===reading.utcMs);
    if(ring){
      ring.setAttribute('opacity',p?1:0);
      if(p){ring.setAttribute('cx',p.x);ring.setAttribute('cy',p.y);}
    }
    const ratio=(utcMs-left)/(right-left);
    strip.querySelector('.e21-cursor').style.left=clamp(100*ratio,0,100)+'%';
    strip.setAttribute('aria-valuenow',String((utcMs-data.startMs)/1000));
    strip.setAttribute('aria-valuetext',utcLabel(utcMs,3)+' UTC');
  }
  function read(e,snap) {
    const r=svg.getBoundingClientRect();
    const x=clamp(e.clientX-r.left,0,width),y=e.clientY-r.top;
    if(snap){
      let best, distance=10;
      for(const point of dots) {
        const d=Math.hypot(point.x-x,point.y-y);
        if(d<distance){distance=d;best=point;}
      }
      if(best){seek(best.utcMs);return;}
    }
    seek(Math.round(left+x/width*(right-left)));
  }
  strip.addEventListener('pointerdown',e=>{
    if(e.button!==0 || pointer!==null)return;
    pointer=e.pointerId;
    strip.setPointerCapture(pointer);
    read(e,true);
  },{signal});
  strip.addEventListener('pointermove',e=>{if(e.pointerId===pointer) read(e,false);},{signal});
  strip.addEventListener('lostpointercapture',e=>{if(e.pointerId===pointer) pointer=null;},{signal});
  strip.addEventListener('keydown',e=>{
    const step=e.shiftKey?1000:100;
    const t=+strip.getAttribute('aria-valuenow')*1000+data.startMs;
    const to=({ArrowLeft:t-step,ArrowRight:t+step,ArrowUp:t+step,ArrowDown:t-step,
      PageUp:t+5000,PageDown:t-5000,Home:left,End:right})[e.key];
    if(to===undefined)return;
    e.preventDefault();seek(clamp(to,left,right));
  },{signal});
  return {refresh,update};
}

export async function openCassini({signal:caller,onClose}={}) {
  caller?.throwIfAborted();
  const data=await loadCassiniE21(caller);
  caller?.throwIfAborted();
  const lifetime=new AbortController(), signal=lifetime.signal;
  const oldFocus=document.activeElement;
  const root=document.createElement('dialog');
  root.id='cassini-e21';
  root.autofocus=true;
  root.setAttribute('aria-labelledby','e21-title');
  root.innerHTML=mark;
  createIcons({root,icons,attrs:{'aria-hidden':'true'}});
  const $=s=>root.querySelector('.e21-'+s);
  const rig=missionCamera([data.startMs,data.endMs].map(t=>cassiniStateAt(data,t).position),cassiniStateAt(data,data.closestMs).position);
  const approach=data.closestMs-12000,departure=data.closestMs+14000;
  let utcMs=approach,playing=false,detail=false,aid=true,plume=true;
  let target=null,handled=false;
  let scene=null, rendered=0, last=null, task=0, marker=null, resolution=0;
  let bounds, reading=null, fraction=0;
  const guide=$('guide'), strip=$('strip');
  // Prevent Chromium's native fling recognizer swallowing the next toolbar
  // tap after a swipe, without changing normal page or guide gestures.
  for (const control of [$('pad'),strip]) {
    control.addEventListener('touchstart',e=>{
      if(e.cancelable)e.preventDefault();
    },{signal,passive:false});
  }
  const priorOverflow=document.body.style.overflow;
  function dispose() {
    if(signal.aborted) return;
    lifetime.abort();
    cancelAnimationFrame(task);
    scene?.dispose();
    if(guide.open) guide.close();
    if(root.open) root.close();
    root.remove();
    document.body.style.overflow=priorOverflow;
    if(oldFocus?.isConnected && !oldFocus.closest('[inert]')) oldFocus.focus({preventScroll:true});
  }
  function close() {
    if(signal.aborted)return;
    dispose();
    onClose?.();
  }
  function play(next,stop=null) {
    if(next && stop===null){
      const forward=Number($('rate').value)>0;
      if(forward && utcMs===data.endMs)utcMs=data.startMs;
      if(!forward && utcMs===data.startMs)utcMs=data.endMs;
    }
    playing=next && Boolean(scene);
    target=playing?stop:null;
    fraction=0;
    last=null;
    $('play').classList.toggle('playing',playing);
    $('play').setAttribute('aria-label',playing?'暂停':'播放');
    requestDraw();
  }
  function fly(direction) {
    handled=true;
    if(playing && Math.sign(Number($('rate').value))===direction) {
      play(false);
      return;
    }
    if(!['crossing','follow'].includes(rig.mode) || $('marker').hidden)setView('crossing');
    $('rate').value=String(4*direction);
    play(true,direction>0?departure:approach);
  }
  function toggleFlight() {
    if(playing || root.hasAttribute('data-tools'))play(!playing);
    else fly(utcMs>=departure?-1:1);
  }
  function grab(x,y) {
    if(!marker || $('marker').hidden || !['crossing','follow'].includes(rig.mode))return null;
    const distance=Math.hypot(x-marker.x,y-marker.y);
    const handle=$('handle').getBoundingClientRect();
    const onLabel=handle.width && x>=handle.left && x<=handle.right && y>=handle.top && y<=handle.bottom;
    if(!onLabel && distance>Math.max(32,marker.radius*1.13))return null;
    const wasPlaying=playing;
    handled=true;
    play(false);
    return {
      at:grabFlight(rig,data,utcMs,approach,departure,bounds.width),
      tap:()=>{if(!wasPlaying)toggleFlight();},
    };
  }
  function seek(when) {
    play(false);
    utcMs=clamp(Math.round(when),data.startMs,data.endMs);
    adjustWindow();
    updateClock();
  }
  function adjustWindow(){
    if(detail && Math.abs(utcMs-data.closestMs)>20000) setDetail(false);
  }
  function setDetail(next){
    detail=next;
    $('detail').textContent=detail?'查看 6 分钟':'放大近掠 40 秒';
    $('detail').setAttribute('aria-pressed',String(detail));
    timeline.refresh(detail);
    timeline.update(utcMs,reading);
  }
  function setView(mode){
    rig.reset(mode);
    $('probe').setAttribute('aria-pressed',String(mode==='follow'));
    $('probe').querySelector('span').textContent=mode==='follow'?'看全景':'跟着飞';
    root.dataset.camera=mode;
    $('hint').textContent=mode==='follow'?'拖动画面旋转 · 拖动时间尺调时':'拖动画面旋转 · 拖动轨迹调时';
    for (const button of root.querySelectorAll('[data-view]'))
      button.setAttribute('aria-pressed',String(button.dataset.view===mode));
    requestDraw();
  }
  function updateClock() {
    const state=cassiniStateAt(data,utcMs);
    reading=nearestReading(data.samples,utcMs);
    // Keep the chosen destination stable across expanding/collapsing the
    // instruments while the separate simulation clock is still in motion.
    const choice=String(target??utcMs);
    if(root.dataset.labPlayState!==choice)root.dataset.labPlayState=choice;
    const direction=playing?Math.sign(Number($('rate').value)):0;
    const t=(utcMs-data.closestMs)/1000;
    const height='高度约 '+Math.round(state.altitudeKm)+' 千米';
    const caption=!plume?'喷流已隐藏，可在「更多」里重新打开':
      t< -5?height+' · 接近南极冰泉':
      t<7?height+' · 穿过喷流采集气体':'这次采集的气体里有氢气';
    if($('caption').textContent!==caption)$('caption').textContent=caption;
    const buttons=[['back',-1,utcMs<=approach,'倒放'],['forward',1,utcMs>=departure,'穿过冰泉']];
    for(const [name,dir,atEnd,label] of buttons){
      const button=$(name),active=direction===dir;
      const text=active?'暂停':label;
      const disabled=atEnd && !active;
      if(button.disabled!==disabled)button.disabled=disabled;
      if(button.getAttribute('aria-pressed')!==String(active)){
        button.setAttribute('aria-pressed',String(active));
        button.querySelector('span').textContent=text;
      }
    }
    $('time').querySelector('time').textContent=utcLabel(utcMs,bounds?.width>=880?3:1);
    $('alt').querySelector('strong').textContent=state.altitudeKm.toFixed(1);
    $('speed').querySelector('strong').textContent=state.speedKmS.toFixed(2);
    $('reading').querySelector('strong').textContent=reading.c2;
    $('reading').querySelector('output').textContent=utcLabel(reading.utcMs,3);
    timeline.update(utcMs,reading);
    return state;
  }
  function draw(now) {
    task=0;
    if(signal.aborted || !scene || document.hidden || guide.open)return;
    if(playing && last!==null) {
      const elapsed=Math.max(0,now-last);
      const step=elapsed*Number($('rate').value)+fraction;
      fraction=step-Math.floor(step);
      const forward=Number($('rate').value)>0;
      const end=target??(forward?data.endMs:data.startMs);
      utcMs=(forward?Math.min:Math.max)(end,utcMs+Math.floor(step));
      if(utcMs===end)play(false);
      adjustWindow();
    }
    last=now;
    const state=updateClock();
    marker=scene.draw(state,rig.view(state.position),aid,plume,root.hasAttribute('data-tools'));
    if(root.dataset.orbiter!==String(marker.hasModel))root.dataset.orbiter=String(marker.hasModel);
    refreshAlert();
    const {x,y,visible}=marker;
    const behindTools=x>bounds.toolsLeft-10 && y>bounds.toolsTop-10 && y<bounds.toolsBottom+10;
    const onScreen=visible && !behindTools && x>15 && x<bounds.width-15 &&
      y>bounds.top+9 && y<bounds.bottom-8;
    const symbol=$('marker');
    symbol.hidden=!onScreen;
    if(onScreen){
      symbol.style.transform=`translate3d(${x}px,${y}px,0)`;
      const offset=Math.round(marker.radius*1.1)+10;
      const top=y+offset+31<bounds.bottom?offset:-offset-31;
      const handle=$('handle');
      handle.hidden=handled || playing || root.hasAttribute('data-tools') || !marker.hasModel
        || rig.mode!=='crossing' || y+top<bounds.top;
      symbol.classList.toggle('pin',!marker.hasModel || marker.radius<14);
      if(!handle.hidden) {
        handle.style.top=top+'px';
        handle.style.left=(clamp(x,60,bounds.width-60)-x)+'px';
      }
    }
    $('locate').hidden=onScreen;
    $('locate').querySelector('span').textContent=visible?'探测器在画面外 · 跟随':'探测器不可见 · 跟随';
    rendered++;
    if(playing) requestDraw();
  }
  function requestDraw(){
    if(!task && !signal.aborted && !document.hidden) task=requestAnimationFrame(draw);
  }
  function resize(){
    const width=root.clientWidth,height=root.clientHeight;
    const top=$('head').getBoundingClientRect().bottom;
    const bottom=$('desk').getBoundingClientRect().top;
    const safe=Math.max(80,bottom-top);
    const tools=root.hasAttribute('data-tools') ? $('view-tools').getBoundingClientRect() : {left:width,top:0,bottom:0};
    bounds={width,height,top,bottom,toolsLeft:tools.left,toolsTop:tools.top,toolsBottom:tools.bottom};
    scene?.resize(width,height,width*.5,top+safe*.5);
    rig.resize(width,height,safe,Math.max(58,width-tools.left+10));
    timeline.refresh(detail);
    updateClock();
    requestDraw();
  }
  function refreshAlert() {
    const alert=$('alert');
    const message=scene?.craftFailed?'飞船模型未加载 · 重试':resolution<0?'冰面贴图未加载 · 重试':'';
    if(alert.textContent!==message)alert.textContent=message;
    alert.hidden=!message;
  }
  function textureState(value) {
    resolution=value;
    refreshAlert();
  }
  function snapshot() {
    const {speedKmS,altitudeKm,position}=cassiniStateAt(data,utcMs);
    return {utcMs,playing,aid,plume,detail,reading,rendered,marker,resolution,altitudeKm,
      speedKmS,position,...rig.snapshot(),bounds,saturnMaps:scene?.saturnMaps};
  }
  const timeline=initTimeline(strip,data,signal,seek);
  const click=(name,handler)=>$(name).addEventListener('click',handler,{signal});
  const sources=[...data.sources,
    {label:'这次飞越发现了什么',credit:'NASA/JPL · 2017',
      url:'https://www.jpl.nasa.gov/news/nasa-missions-provide-new-insights-into-ocean-worlds-in-our-solar-system/'},
    {label:'卡西尼号 B 版模型',credit:'Michael Oberle · NASA/JPL/Solar System Simulator',
      url:'https://science.nasa.gov/3d-resources/cassini-huygens-b/'},
    {label:'冰壳拼图 PIA18435',credit:'NASA/JPL-Caltech/Space Science Institute/Lunar and Planetary Institute',
      url:'https://science.nasa.gov/photojournal/color-maps-of-enceladus-2014/'},
    {label:'喷口与方向',credit:'Tenishev 等，2014 · 表 2',url:'https://doi.org/10.1002/2014JE004700'}];
  guide.querySelector('nav').innerHTML=sources.map(s=>
    `<a href="${s.url}" target="_blank" rel="noreferrer">${s.label} · ${s.credit} ↗</a>`).join('');
  root.addEventListener('cancel',e=>{e.preventDefault();close();},{signal});
  root.addEventListener('close',close,{signal});
  caller?.addEventListener('abort',dispose,{once:true,signal});
  click('exit',close);
  click('probe',()=>{handled=true;setView(rig.mode==='follow'?'crossing':'follow');});
  click('forward',()=>fly(1));
  click('back',()=>fly(-1));
  $('rate').addEventListener('change',()=>{target=null;requestDraw();},{signal});
  function showTools(open) {
    root.toggleAttribute('data-tools',open);
    $('tools').setAttribute('aria-expanded',String(open));
    $('tools').textContent=open?'收起':'更多';
    resize();
  }
  click('tools',()=>showTools(!root.hasAttribute('data-tools')));
  click('info',()=>{play(false);guide.showModal();});
  guide.querySelector('button').addEventListener('click',()=>guide.close(),{signal});
  guide.addEventListener('close',resize,{signal});
  click('play',()=>play(!playing));
  click('near',()=>seek(data.closestMs));
  click('reading',()=>seek(reading.utcMs));
  $('reading').addEventListener('keydown',e=>{
    if(!['ArrowLeft','ArrowRight'].includes(e.key)) return;
    e.preventDefault();
    const index=data.samples.indexOf(reading)+(e.key==='ArrowRight'?1:-1);
    if(data.samples[index]) seek(data.samples[index].utcMs);
  },{signal});
  click('locate',()=>setView('follow'));
  click('plus',()=>{rig.dolly(1.28);requestDraw();});
  click('minus',()=>{rig.dolly(1/1.28);requestDraw();});
  click('reset',()=>setView(rig.mode));
  click('detail',()=>{
    play(false); setDetail(!detail);
    if(detail && Math.abs(utcMs-data.closestMs)>20000)seek(data.closestMs);
  });
  click('aid',()=>{aid=!aid;$('aid').setAttribute('aria-pressed',String(aid));requestDraw();});
  click('plume',()=>{plume=!plume;$('plume').setAttribute('aria-pressed',String(plume));requestDraw();});
  click('alert',()=>{
    if(scene?.craftFailed) {
      void scene.loadCraft();
      refreshAlert();
    } else {
      textureState(0);
      void scene?.loadIce();
    }
  });
  for (const button of root.querySelectorAll('[data-view]'))
    button.addEventListener('click',()=>setView(button.dataset.view),{signal});
  root.addEventListener('keydown',e=>{
    if(guide.open)return;
    if(e.key===' ' && !e.repeat && !e.target.closest('button,select')){
      e.preventDefault(); toggleFlight();
    }
  },{signal});
  document.addEventListener('visibilitychange',()=>{last=null;if(!document.hidden)requestDraw();},{signal});
  window.addEventListener('pagehide',e=>{if(!e.persisted)dispose();},{signal});
  function failed() {
    play(false);
    scene?.dispose();scene=null;
    if(!rendered)utcMs=data.closestMs;
    for(const name of ['view-tools','marker','locate','alert','pad','sky']) $(name).hidden=true;
    for(const button of root.querySelectorAll('.e21-aid,.e21-plume,.e21-play,.e21-rate,.e21-cameras button'))
      button.disabled=true;
    $('hint').textContent='拖动时间尺调时';
    $('tools').hidden=true;
    showTools(true);
    $('error').hidden=false;
    $('error').querySelector('strong').textContent='三维画面暂时不可用';
    $('error').querySelector('span').textContent='仍可拖动时间尺查看采样。请检查 WebGL 2。';
  }
  try{
    document.body.style.overflow='hidden';
    document.body.append(root);
    root.showModal();
    root.focus({preventScroll:true});
    setView('crossing');
    updateClock();
    try {
      scene=createEncounter($('sky'),data,requestDraw,textureState,signal);
    }catch(error){
      console.warn('Cassini E-21 renderer unavailable',error);
      failed();
    }
    if(scene){
      attachGestures($('pad'),rig,scene,seek,requestDraw,signal,grab);
      $('sky').addEventListener('webglcontextlost',failed,{signal,once:true});
      $('error').hidden=true;
    }
    const observer=new ResizeObserver(resize);
    observer.observe(root);
    observer.observe($('desk'));
    observer.observe($('head'));
    signal.addEventListener('abort',()=>observer.disconnect(),{once:true});
    resize();
  }catch(error){dispose();throw error;}
  return {dispose,snapshot};
}

export { observation } from '../observing/cassini.js';
