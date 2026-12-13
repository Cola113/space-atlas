import {clamp,samples} from './mission.js';
import {field,frame,portraits} from './frames.js';
import {assetRoot} from './map.js';

// The overview is 1/8 of the photographed crop, but each loupe shows a
// separate full-resolution crop of this SAME camera / observation. Two
// staggered rows keep even the foreshortened 5+6 and 3+4 pairs tappable.
// Stems, not the enlarged insets, terminate at the measured image pixels.
const upper=new Set(['Malay','Roubion','Coulettes','Bearwallow','Amalik Witness']);
export function mountPanorama(root,listen,select,closeUp) {
  const $=selector=>root.querySelector(selector);
  const scene=$('.tf-scene');
  const image=$('.tf-terrain');
  const plus=$('.tf-closer'), minus=$('.tf-wider');
  const locate=$('.tf-locate');
  const home=$('.tf-home');
  const patch=new Image();
  patch.className='tf-local';
  patch.draggable=false;
  patch.hidden=true;
  const focus=document.createElement('button');
  focus.type='button';
  focus.innerHTML='<span>看机械臂近照</span>';
  listen(focus,'click',e=>{if (!dragging || !e.detail) closeUp();});
  focus.className='tf-reticle';
  focus.hidden=true;
  scene.append(patch,focus);
  let view=frame,detail=false,overview=null;
  const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
  const seen=new Set();
  const pointers=new Map();
  let w=0,h=0,cx=0,cy=0,min=0,k=0,selected=null,animation,dragging=false;
  const lens=s=>portraits[s.name];
  const pins=samples.map(s=>{
    const el=document.createElement('button');
    el.type='button';
    el.className='tf-tube lab-play-target';
    el.dataset.tube=s.number;
    el.innerHTML='<span><img draggable="false" alt=""></span><i aria-hidden="true">✓</i>';
    const thumb=el.querySelector('img');
    listen(thumb,'error',()=>{ thumb.replaceWith('样本'); },{once:true});
    thumb.src=assetRoot+'tube-'+s.number+'.webp';
    listen(el,'click',e=>{
      if (dragging && e.detail) return;
      if (s===selected) reveal();
      else select(s.sol);
    });
    listen(el,'focus',()=>{ if(el.matches(':focus-visible')) ensureVisible(s,false); });
    scene.append(el);
    return el;
  });
  listen(image,'error',()=>{
    image.hidden=true;
    $('.tf-scene-status').hidden=false;
  });
  image.src=assetRoot+'depot.webp';
  listen(patch,'error',()=>{
    if (!detail) return;
    back();
    $('.tf-scene-status').textContent='高清局部暂未载入，已回到全景';
    $('.tf-scene-status').hidden=false;
  });
  listen(locate,'click',()=>detail?back():reveal());

  function limit(x,y) {
    const ax=w/(2*k),ay=h/(2*k);
    return [clamp(x,view.left+ax,view.left+view.width-ax),clamp(y,view.top+ay,view.top+view.height-ay)];
  }
  function paint() {
    if (!w || !h) return;
    [cx,cy]=limit(cx,cy);
    const ox=w/2-cx*k,oy=h/2-cy*k;
    const sprite=detail?patch:image;
    sprite.style.transform='translate('+(ox+view.left*k)+'px,'+(oy+view.top*k)+'px) scale('+(k*(detail?1:8))+')';
    plus.disabled=k>=maxZoom()-.00001;
    minus.disabled=k<=min+.00001;
    if (detail) {
      const {x,y,crop}=lens(selected);
      home.classList.toggle('is-lost',ox+x*k<0||ox+x*k>w||oy+y*k<0||oy+y*k>h);
      focus.style.width=Math.max(72,k*crop)+'px';
      focus.style.height=Math.max(62,k*crop*.54)+'px';
      focus.style.transform='translate('+(ox+x*k)+'px,'+(oy+y*k)+'px) translate(-50%,-50%)';
      return;
    }
    const diameter=clamp(k*1450,46,Math.min(82,w*.133+8));
    scene.style.setProperty('--diameter',diameter+'px');
    let visibleCount=0;
    pins.forEach((el,i)=>{
      const s=samples[i], point=lens(s);
      const x=ox+point.x*k,y=oy+point.y*k;
      const dir=upper.has(s.name)?-1:1;
      const stem=clamp(diameter*.31,14,26);
      const dy=dir*(diameter/2+stem);
      el.style.transform='translate3d('+x+'px,'+(y+dy)+'px,0) translate(-50%,-50%)';
      el.classList.toggle('is-above',dir<0);
      el.style.setProperty('--stem',stem+'px');
      const radius=diameter/2+2;
      const visible=x>=radius && x<=w-radius && y>=0 && y<=h && y+dy>radius && y+dy<h-radius;
      if (visible) visibleCount++;
      el.tabIndex=visible?0:-1;
      el.style.visibility=visible?'':'hidden';
    });
    home.classList.toggle('is-lost',visibleCount===0);
  }
  const maxZoom=()=>detail?Math.max(min*1.5,Math.min(3,min*7)):min*5;

  // One click follows the measured anchor into a native-resolution cutout.
  // Do not scale up the 1/8 overview and pretend it has that information.
  function reveal() {
    stop();
    const {x,y,crop}=lens(selected);
    const {width,height}=field(selected);
    if (!detail) overview={cx,cy,k,min,w,h,sample:selected};
    const sx=(x-cx)*k+w/2,sy=(y-cy)*k+h/2;
    const startK=k;
    const enter=!detail && sx>=0 && sy>=0 && sx<=w && sy<=h;
    view={left:x-width/2,top:y-height/2,width,height};
    detail=true;
    pointers.clear();
    scene.classList.add('is-detail');
    locate.setAttribute('aria-pressed','true');
    locate.querySelector('span').textContent='回到全景';
    $('.tf-cue').textContent='毅力号全景 · 原图局部';
    $('.tf-scene-status').hidden=true;
    patch.alt=selected.name+' 样本管在全景原图里的位置';
    patch.style.width=width+'px'; patch.style.height=height+'px';
    patch.src=assetRoot+'field-'+selected.number+'.webp';
    patch.hidden=focus.hidden=false;
    cx=x; cy=y;
    min=Math.max(w/width,h/height);
    k=clamp(Math.min(2.1,w*.72/crop),min,maxZoom());
    paint();
    if (!motion.matches && enter) {
      patch.animate([
        {transform:'translate('+(sx-width*startK/2)+'px,'+(sy-height*startK/2)+'px) scale('+startK+')'},
        {transform:patch.style.transform}
      ],{duration:480,easing:'cubic-bezier(.2,.7,.16,1)'});
      focus.animate([{opacity:0,offset:0},{opacity:0,offset:.67},{opacity:1}],{duration:480});
    }
  }
  function back() {
    stop();
    detail=false;
    pointers.clear();
    scene.classList.remove('is-detail');
    locate.setAttribute('aria-pressed','false');
    locate.querySelector('span').textContent='拉近看这支';
    $('.tf-cue').textContent='拖动画面，点圆窗找样本';
    patch.hidden=focus.hidden=true;
    view=frame;
    if (w!==overview.w || h!==overview.h) reset();
    else {
      ({cx,cy,k,min}=overview);
      paint(); if(selected!==overview.sample) ensureVisible(selected,false);
    }
  }
  function stop() {cancelAnimationFrame(animation); for(const el of [patch,focus]) el.getAnimations().forEach(a=>a.cancel());}
  function panTo(x,y,animate) {
    stop();
    const [tx,ty]=limit(x,y);
    const x0=cx,y0=cy;
    if (!animate || motion.matches || Math.hypot(tx-cx,ty-cy)*k<3) {
      cx=tx; cy=ty; paint(); return;
    }
    const start=performance.now();
    function tick(time){
      const t=1-(1-clamp((time-start)/420,0,1))**3;
      cx=x0+(tx-x0)*t; cy=y0+(ty-y0)*t; paint();
      if (t<1) animation=requestAnimationFrame(tick);
    }
    animation=requestAnimationFrame(tick);
  }
  function ensureVisible(s,animate) {
    if (!w||!h) return;
    const {x,y}=lens(s);
    const px=(x-cx)*k+w/2,py=(y-cy)*k+h/2;
    if(px<66||px>w-66||py<100||py>h-116) panTo(x,y,animate);
  }
  function reset() {
    stop();
    w=scene.clientWidth; h=scene.clientHeight;
    if (!w||!h) return;
    if (detail) { reveal(); return; }
    // Keep a finger's width between adjacent magnifiers on narrow displays.
    k=min=Math.max(.03,w/frame.width,h/frame.height);
    const p=lens(selected??samples[3]);
    cx=p.x-Math.min(w*.22,Math.max(0,w/2-70))/k;
    cy=h/k/2;
    paint();
    if (p.y*k>h-12) panTo(p.x,p.y,false);
  }
  function update(s) {
    const previous=selected;
    selected=s;
    seen.add(s);
    pins.forEach((el,i)=>{
      const sample=samples[i],visited=seen.has(sample);
      el.classList.toggle('is-seen',visited);
      el.setAttribute('aria-pressed',String(sample===s));
      el.setAttribute('aria-label',sample===s?'拉近看全景中的 '+s.name:
        (visited?'再看':'看看')+sample.name+' 样本管');
    });
    $('.tf-count').textContent=seen.size===samples.length?'十支都找到了！':'看过 '+seen.size+' / '+samples.length;
    if (previous!==s && !root.hasAttribute('data-tools')) { if (detail) reveal(); else ensureVisible(s,true); }
  }
  function zoom(factor,x=w/2,y=h/2) {
    stop();
    const next=clamp(k*factor,min,maxZoom());
    cx+=(x-w/2)*(1/k-1/next); cy+=(y-h/2)*(1/k-1/next);
    k=next; paint();
  }
  const local=e=>{
    const rect=scene.getBoundingClientRect();
    return {x:e.clientX-rect.left,y:e.clientY-rect.top};
  };
  listen(plus,'click',()=>{
    const p=lens(selected);
    const x=(p.x-cx)*k+w/2, y=(p.y-cy)*k+h/2;
    if (x>=0 && x<=w && y>=0 && y<=h) zoom(1.45,x,y);
    else zoom(1.45);
  });
  listen(minus,'click',()=>zoom(1/1.45));
  listen(home,'click',reset);
  listen(scene,'wheel',e=>{
    e.preventDefault();
    const {x,y}=local(e);
    zoom(Math.exp(-clamp(e.deltaY*(e.deltaMode===1?18:1),-180,180)*.0028),x,y);
  },{passive:false});
  listen(scene,'keydown',e=>{
    if (e.altKey||e.metaKey||e.ctrlKey) return;
    const [dx,dy]=({ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]})[e.key] || [];
    if (dx!=null) {stop(); cx+=dx*72/k; cy+=dy*72/k; paint();}
    else if (e.key==='0') reset();
    else if (['+','=','-'].includes(e.key)) zoom(e.key==='-'?1/1.45:1.45);
    else return;
    e.preventDefault();
  });
  const gesture=()=>{
    const [a,b]=[...pointers.values()];
    return b?{x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.hypot(a.x-b.x,a.y-b.y)}:a;
  };
  listen(scene,'pointerdown',e=>{
    if (e.button!==0 || pointers.size>=2) return;
    stop();
    dragging=pointers.size>0;
    pointers.set(e.pointerId,local(e));
    if (!e.target.closest('.tf-tube,.tf-reticle')) scene.setPointerCapture(e.pointerId);
  });
  listen(scene,'pointermove',e=>{
    const p=pointers.get(e.pointerId);
    if (!p) return;
    const point=local(e);
    if (!dragging && Math.hypot(point.x-p.x,point.y-p.y)<6) return;
    dragging=true;
    if (!scene.hasPointerCapture(e.pointerId)) scene.setPointerCapture(e.pointerId);
    const before=gesture();
    pointers.set(e.pointerId,point);
    const after=gesture();
    cx-=(after.x-before.x)/k; cy-=(after.y-before.y)/k;
    if(before.d>3 && after.d>3) zoom(after.d/before.d,after.x,after.y);
    else paint();
  });
  // The small real tube (and the stem tip), not just the bubble above it,
  // also accepts a tap. Use the nearest projected pixel in crowded pairs.
  // Use click rather than pointerup: on touch, inserting the reticle before
  // the compatibility click would let that same tap fall through into it.
  listen(scene,'click',e=>{
    if (detail||dragging||!e.detail||e.target.closest('.tf-tube,.tf-reticle')) return;
    const {x,y}=local(e);
    let nearest=null,radius=24;
    for (const s of samples) {
      const p=lens(s);
      const d=Math.hypot((p.x-cx)*k+w/2-x,(p.y-cy)*k+h/2-y);
      if (d<radius) {nearest=s;radius=d;}
    }
    if (nearest===selected) reveal();
    else if (nearest) select(nearest.sol);
  });
  for (const key of ['pointerup','pointercancel','lostpointercapture']) {
    listen(scene,key,e=>{
      if(key!=='lostpointercapture'||e.target===scene) pointers.delete(e.pointerId);
    });
  }
  listen(window,'blur',()=>pointers.clear());
  const observer=new ResizeObserver(()=>{
    if (scene.clientWidth && scene.clientHeight && (w!==scene.clientWidth||h!==scene.clientHeight)) reset();
  });
  observer.observe(scene);
  reset();
  return {
    update, show:()=>detail?reveal():ensureVisible(selected,false),
    dispose(){stop();observer.disconnect();pointers.clear();},
    snapshot:()=>({mode:detail?'detail':'panorama',zoom:k/min,center:[cx,cy],seen:seen.size}),
  };
}
