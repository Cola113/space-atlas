import {clamp, mapFrames, metersPerPixel, route, samples} from './mission.js';

export const assetRoot = '/solar-system/three-forks/';
// Only the numbered labels move away from the projected positions. The ends
// of the hairlines and the moving gold ring are always on the actual track.
const offsets = [[-30,-20],[-26,26],[-16,32],[-24,-24],[8,32],[-4,-30],[31,11],[0,-25],[30,12],[-27,-11]];

export function mountMap(root, listen, select) {
  const $ = sel=>root.querySelector(sel);
  const viewport = $('.tf-viewport');
  const sheet = $('.tf-sheet');
  const rover = $('.tf-rover');
  const scale = $('.tf-scale');
  const path = d=>d.points.map(pair=>pair.map(v=>v.toFixed(2)).join(',')).join(' ');
  const steps = route.slice(1);
  const lines = steps.map(d=>`<polyline points="${path(d)}" vector-effect="non-scaling-stroke"/>`).join('');
  sheet.querySelector('svg').innerHTML = lines;
  const tracks = [...sheet.querySelectorAll('polyline')];

  const pins = samples.map((s,i)=>{
    const el = document.createElement('button');
    el.className = 'tf-pin';
    const [dx,dy] = offsets[i];
    el.style.cssText = `--dx:${dx}px;--dy:${dy}px;--arm:${Math.hypot(dx,dy)}px;--turn:${Math.atan2(-dy,-dx)}rad`;
    el.innerHTML = `<span>${s.number}</span>`;
    el.title = `${s.number} · ${s.name} · Sol ${s.sol}`;
    viewport.append(el);
    listen(el,'click',()=>select(s.sol));
    listen(el,'focus',()=>{ if (el.matches(':focus-visible')) reveal(point(s),true); });
    return el;
  });

  let mode = 'route', frame = mapFrames.route, day, moved=false;
  let w=0,h=0,cx=0,cy=0,fit=1,k=1;
  let background = null;
  const pointers = new Map();
  const point = s=>mode==='route'?s.point:s.circle;
  const toScreen = ([x,y])=>[(x-cx)*k+w/2,(y-cy)*k+h/2];
  const limits = () => {
    const [left,top,right,bottom] = frame.bounds;
    const compact = h<320;
    const horizontal = mode==='route'? (compact?118:132):46;
    const vertical = mode==='route'? (compact?112:147): (compact?65:104);
    fit = Math.max(0.1,Math.min((w-horizontal)/(right-left),(h-vertical)/(bottom-top)));
    cx = (left+right)/2;
    cy = (top+bottom)/2+(mode==='route'&&compact?13/fit:0);
    k = fit; moved=false;
  };
  function paint() {
    // Keep some of the study area in reach when the user pans past an edge.
    const [left,top,right,bottom] = frame.bounds;
    cx = clamp(cx,left-w*.3/k,right+w*.3/k);
    cy = clamp(cy,top-h*.3/k,bottom+h*.3/k);
    const [tx,ty] = toScreen([0,0]);
    sheet.style.transform = `translate(${tx}px,${ty}px) scale(${k})`;
    viewport.style.setProperty('--pin-size', `${mode==='route'?(h<320?27:32):Math.max(28,k*89)}px`);
    pins.forEach((pin,i)=>{
      const [x,y]=toScreen(point(samples[i]));
      pin.style.left = x+'px'; pin.style.top = y+'px';
    });
    if (day && mode==='route') {
      const [x,y] = toScreen(day.drive.points.at(-1));
      sheet.style.setProperty('--tf-stroke', (2.8/k)+'px');
      sheet.style.setProperty('--tf-dash', (5/k)+'px');
      rover.style.left=x+'px'; rover.style.top=y+'px';
      const meters = [50,20,10,5,2,1,.5].find(m=>m*k/metersPerPixel<=Math.min(95,w*.22)) ?? .5;
      scale.style.width=(meters*k/metersPerPixel)+'px';
      scale.textContent=meters+' m';
    }
    $('.tf-zoom-in').disabled = k>=fit*6;
    $('.tf-zoom-out').disabled = k<=fit*.8;
  }
  function fitMap() {
    w=viewport.clientWidth; h=viewport.clientHeight;
    if (!w || !h) return;
    limits(); paint();
  }
  function reveal([x,y],keyboard=false) {
    const [px,py] = toScreen([x,y]);
    if ((keyboard || moved) && (px<60||px>w-70||py<62||py>h-70)) {cx=x;cy=y;}
    paint();
  }
  function zoom(factor,x=w/2,y=h/2) {
    moved=true;
    const next=clamp(k*factor,fit*.8,fit*6);
    cx+=(x-w/2)*(1/k-1/next);
    cy+=(y-h/2)*(1/k-1/next);
    k=next; paint();
  }
  function update(value,follow=true) {
    day=value;
    const [lon,lat]=day.drive.path.at(-1);
    $('.tf-position b').textContent=`${lat.toFixed(5)}° N　${lon.toFixed(5)}° E`;
    tracks.forEach((el,i)=>el.classList.toggle('is-done',steps[i].sol<=day.sol));
    pins.forEach((pin,i)=>{
      pin.classList.toggle('lab-play-target',day.sample!==samples[i]);
      pin.classList.toggle('is-done',samples[i].sol<=day.sol);
      pin.setAttribute('aria-pressed',String(day.sample===samples[i]));
    });
    if (follow) reveal(mode==='route'?day.drive.points.at(-1):point(day.sample));
    else paint();
  }
  function layer(next) {
    pointers.clear();
    mode=next; frame=mapFrames[mode];
    root.dataset.layer=mode;
    root.querySelectorAll('[data-map]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.map===mode)));
    sheet.style.width=frame.w+'px'; sheet.style.height=frame.h+'px';
    const img = new Image();
    const missing = $('.tf-map-status');
    img.alt=''; img.draggable=false;
    background?.remove();
    background = img;
    sheet.prepend(img);
    missing.hidden=true;
    listen(img,'error',()=>{
      if (background!==img) return;
      img.hidden=true;
      if (mode==='tube') {
        layer('route');
        missing.textContent='管位原图未载入，已切回车辙。';
      } else missing.textContent='轨道底图未载入，仅显示实测车辙。';
      missing.hidden=false;
    },{once:true});
    img.src=assetRoot+frame.asset+'.webp';
    pins.forEach((el,i)=>el.setAttribute('aria-label',`${mode==='route'?'停车站':'管位图'} ${el.title}`));
    fitMap();
  }
  root.querySelectorAll('[data-map]').forEach(b=>listen(b,'click',()=>layer(b.dataset.map)));
  listen($('.tf-zoom-in'),'click',()=>zoom(1.45));
  listen($('.tf-zoom-out'),'click',()=>zoom(1/1.45));
  listen($('.tf-fit'),'click',fitMap);
  listen(viewport,'wheel',e=>{
    e.preventDefault();
    const box=viewport.getBoundingClientRect();
    zoom(Math.exp(-clamp(e.deltaY*(e.deltaMode===1?18:1),-180,180)*.0028),e.clientX-box.left,e.clientY-box.top);
  },{passive:false});
  listen(viewport,'keydown',e=>{
    if (e.altKey||e.metaKey||e.ctrlKey) return;
    const [dx,dy] = ({ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]})[e.key] || [];
    if (dx!=null) { moved=true; cx+=dx*44/k; cy+=dy*44/k; paint(); }
    else if (e.key==='0') fitMap();
    else if (['+','=','-'].includes(e.key)) zoom(e.key==='-'?1/1.45:1.45);
    else return;
    e.preventDefault();
  });
  const gesture=()=>{
    const [a,b] = [...pointers.values()];
    return b?{x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.hypot(a.x-b.x,a.y-b.y)}:a;
  };
  listen(viewport,'pointerdown',e=>{
    if (e.button!==0||pointers.size>=2) return;
    const box=viewport.getBoundingClientRect();
    pointers.set(e.pointerId,{x:e.clientX-box.left,y:e.clientY-box.top});
    // Do not steal a tap from a pin. On motion capture transfers to the map.
    if (!e.target.closest('.tf-pin')) viewport.setPointerCapture(e.pointerId);
  });
  listen(viewport,'pointermove',e=>{
    if (!pointers.has(e.pointerId)) return;
    const box=viewport.getBoundingClientRect();
    const before=gesture(), p=pointers.get(e.pointerId);
    const x=e.clientX-box.left,y=e.clientY-box.top;
    if (!viewport.hasPointerCapture(e.pointerId)) {
      if (pointers.size===1 && Math.hypot(x-p.x,y-p.y)<6) return;
      viewport.setPointerCapture(e.pointerId);
    }
    pointers.set(e.pointerId,{x,y});
    const after=gesture();
    moved=true;
    cx-=(after.x-before.x)/k; cy-=(after.y-before.y)/k;
    if (before.d>3 && after.d>3) zoom(after.d/before.d,after.x,after.y);
    else paint();
  });
  for (const name of ['pointerup','pointercancel','lostpointercapture']) {
    listen(viewport,name,e=>{
      if (name!=='lostpointercapture'||e.target===viewport) pointers.delete(e.pointerId);
    });
  }
  listen(window,'blur',()=>pointers.clear());
  const observer = new ResizeObserver(()=>{
    if (w!==viewport.clientWidth || h!==viewport.clientHeight) fitMap();
  });
  observer.observe(viewport);
  layer('route');
  return {
    update,
    snapshot:()=>({mode,zoom:k/fit,center:[cx,cy]}),
    dispose:()=>{observer.disconnect(); pointers.clear();},
  };
}
