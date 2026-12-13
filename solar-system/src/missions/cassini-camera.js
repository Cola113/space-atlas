import { Vector3, MathUtils } from 'three';
import { cassiniStateAt } from './cassini-e21.js';
import { toView } from './cassini-geometry.js';

const span = 2*Math.tan(19*Math.PI/180);
const home = {
  pole: {az:-2.36,el:-.41},
  crossing: {az:.34,el:-.16},
  follow: {az:.62,el:-.19},
  wide: {az:-.31,el:-.60},
};

// Free orbit with a movable target. "Follow" translates the pivot, never
// follows a guessed attitude or a pre-recorded camera movement.
export function missionCamera(ends,closest) {
  let mode='pole', az, el, distance, zoom=1, pixelHeight=1;
  const pan=new Vector3();
  const pivot=closest ? toView(closest) : new Vector3();
  let travel=1;
  let wideHome=home.wide, saturnHome={az:-1.72,el:-.095};
  const base={pole:1100,wide:4600,follow:280,crossing:300};
  function resize(width,height,safeHeight,horizontalMargin=58){
    pixelHeight=height;
    const available=Math.max(120,Math.min(width*.90,safeHeight*.91));
    base.pole = 610*height/(span*available);
    base.saturn=base.pole;
    // Preserve the crescent rather than cropping it on a tall viewport.
    // This changes the camera only; the planet remains at its SPICE position.
    const crescent={az:-1.644+Math.max(-.08,.269-.39*span*width/height),el:-.095};
    if(mode==='saturn' && az===saturnHome.az && el===saturnHome.el) ({az,el}=crescent);
    saturnHome=crescent;
    // Frame both ends in perspective. Recompose lengthwise on a phone so the
    // arc uses the free vertical space and the handles do not cover the craft.
    const next=width<safeHeight?{az:-.95,el:-.82}:home.wide;
    if(mode==='wide' && az===wideHome.az && el===wideHome.el) ({az,el}=next);
    wideHome=next;
    const axes=basis(next.az,next.el,false);
    const roomX=width*.5-horizontalMargin, roomY=safeHeight*.5-23;
    const focal=height/span;
    base.wide = Math.max(1100, ...ends.map(position=>{
      const delta=toView(position).add(new Vector3(0,110,0));
      return axes.outward.dot(delta) + focal*Math.max(
        Math.abs(axes.right.dot(delta))/Math.max(60,roomX),
        Math.abs(axes.up.dot(delta))/Math.max(45,roomY));
    }));
    base.crossing=135*height/(span*available);
    base.follow=84*height/(span*available);
    travel=Math.min(.84,(width<safeHeight ? .00225 : .00268)*width*span*base.crossing/height);
    distance=base[mode]/zoom;
  }
  function reset(next=mode) {
    mode=next;
    ({az,el}=next==='wide'?wideHome:next==='saturn'?saturnHome:home[next]);
    zoom=1;
    distance=base[mode];
    pan.set(0,0,0);
  }
  reset();
  const southUp=()=>mode==='crossing'||mode==='follow';
  function orbit(dx,dy) {
    const sign=southUp()?-1:1;
    az-=sign*dx*.00535;
    el=MathUtils.clamp(el+sign*dy*.00535,-1.56,1.56);
  }
  function dolly(multiplier) {
    distance=MathUtils.clamp(distance/multiplier,mode==='follow'?16:48,Math.max(18000,base[mode]*2));
    zoom=base[mode]/distance;
  }
  function basis(a=az,e=el,flipped=southUp()) {
    const outward=new Vector3(Math.sin(a)*Math.cos(e),Math.sin(e),Math.cos(a)*Math.cos(e));
    const right=new Vector3(Math.cos(a),0,-Math.sin(a));
    if(flipped)right.negate();
    return {outward,right,up:outward.clone().cross(right)};
  }
  function shift(dx,dy) {
    const {right,up}=basis();
    const scale=distance*span/pixelHeight;
    pan.addScaledVector(right,-dx*scale).addScaledVector(up,dy*scale);
    pan.clampLength(0,mode==='wide'?2000:mode==='follow'?800:550);
  }
  function view(position) {
    const craft=toView(position);
    const center=mode==='follow'?craft.clone():new Vector3(0,mode==='wide'?-110:-65,0);
    let reach=distance;
    if(mode==='crossing') {
      // A soft tracking camera lets the ship move through the frame. Follow
      // distant parts of the six-minute path too, without a sudden cut.
      const delta=craft.clone().sub(pivot);
      const near=1-MathUtils.smoothstep(delta.length(),12,123);
      reach*=1.16-.39*near;
      center.copy(craft).addScaledVector(delta.clampLength(0,124),-travel);
      center.y+=3;
    }
    center.add(pan);
    const {outward,up}=basis();
    const eye=center.clone().addScaledVector(outward,reach);
    // Protect the camera near plane. Keep the geometric position and data
    // of the craft intact even when the user orbits to its far side.
    if (eye.length()<262) {
      const dot=center.dot(outward);
      const excess=center.lengthSq()-262*262;
      const reach=Math.sqrt(Math.max(0,dot*dot-excess));
      // A follow pivot above the surface can meet the near side first.
      // Do not jump the eye through the ice to the opposite intersection.
      const stop=excess>0 ? -dot-reach : -dot+reach;
      eye.copy(center).addScaledVector(outward,Math.max(.001,stop));
    }
    return {center,eye,up,mode,detail:southUp() || zoom>=1.24};
  }
  // Project against the camera that would exist at that instant. Using the
  // current camera for every point makes the ship slip out from under a finger
  // as the tracking camera pans and dollies.
  function onScreen(position) {
    const {center,eye,up}=view(position);
    const forward=center.sub(eye).normalize();
    const right=forward.clone().cross(up);
    const fromEye=toView(position).sub(eye);
    const factor=pixelHeight/(span*Math.max(1,forward.dot(fromEye)));
    return {x:right.dot(fromEye)*factor,y:-up.dot(fromEye)*factor};
  }
  function snapshot() { return {mode,az,el,zoom,distance,pan:pan.toArray()}; }
  return {resize,reset,orbit,dolly,shift,view,onScreen,snapshot,get mode(){return mode;}};
}

// In a close-up the craft is pinned to the centre; there a horizontal scrub
// moves the ice past it instead. The same fallback works when looking directly
// down the flight path or after scrubbing far outside the close encounter.
export function grabFlight(rig,data,utcMs,start,end,width) {
  const scrub=dx=>MathUtils.clamp(utcMs+dx*(end-start)/(.52*width),Math.min(start,utcMs),Math.max(end,utcMs));
  if (rig.mode!=='crossing' || utcMs<start || utcMs>end)return scrub;
  const point=t=>rig.onScreen(cassiniStateAt(data,t).position);
  const anchor=point(utcMs);
  const path=[];
  for(let t=start;t<=end;t+=250) path.push({...point(t),time:t});
  const first=path[0],last=path.at(-1);
  if(Math.hypot(first.x-last.x,first.y-last.y)<width*.08)return scrub;
  return (dx,dy)=>{
    const x=anchor.x+dx,y=anchor.y+dy;
    let nearest=Infinity,time=utcMs;
    for(let i=1;i<path.length;i++){
      const a=path[i-1],b=path[i];
      const vx=b.x-a.x,vy=b.y-a.y;
      const k=MathUtils.clamp(((x-a.x)*vx+(y-a.y)*vy)/(vx*vx+vy*vy || 1),0,1);
      const dist=(x-a.x-k*vx)**2+(y-a.y-k*vy)**2;
      if(dist<nearest) {
        nearest=dist;
        time=a.time+(b.time-a.time)*k;
      }
    }
    return time;
  };
}

export function attachGestures(pad,rig,scene,seek,invalidate,signal,grab) {
  const pointers=new Map();
  let last=null, drag='',held=null;
  function read(){
    const [a,b]=pointers.values();
    if(!a) return null;
    return b?{x:(a.x+b.x)/2,y:(a.y+b.y)/2,span:Math.hypot(a.x-b.x,a.y-b.y)}:a;
  }
  const locate=e=>({x:e.clientX,y:e.clientY});
  pad.addEventListener('contextmenu',e=>e.preventDefault(),{signal});
  pad.addEventListener('pointerdown',e=>{
    if(pointers.size>=2 || e.button>2) return;
    pad.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId,locate(e));
    last=read();
    held=null;
    if (pointers.size===2 || e.button!==0 || e.shiftKey) drag='pan';
    else {
      const contact=grab(last.x,last.y);
      if(contact){
        held={...last,...contact,moved:false};
        drag='craft';
      } else {
        // The fine orbit track is only drawn inside the expanded panel.
        const hit=rig.mode==='follow' || !scene.pathVisible ? null : scene.pick(last.x,last.y);
        drag=hit && hit.distance<(e.pointerType==='touch'?14:9)?'seek':'orbit';
      }
    }
    pad.dataset.drag=drag;
  },{signal});
  pad.addEventListener('pointermove',e=>{
    if(!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId,locate(e));
    const next=read();
    const dx=next.x-last.x, dy=next.y-last.y;
    if (held) {
      const x=next.x-held.x,y=next.y-held.y;
      if(Math.hypot(x,y)>4)held.moved=true;
      if(held.moved)seek(held.at(x,y));
    } else if (drag==='seek') {
      const hit=scene.pick(next.x,next.y);
      if(hit) seek(hit.time);
    } else if (drag==='pan') {
      if(next.span && last.span) rig.dolly(next.span/last.span);
      rig.shift(dx,dy);
    } else if(drag==='orbit') rig.orbit(dx,dy);
    last=next;
    invalidate();
  },{signal});
  function finish(e) {
    if(!pointers.delete(e.pointerId)) return;
    if(held && e.type==='pointerup') {
      if(held.moved)seek(held.at(e.clientX-held.x,e.clientY-held.y));
      else held.tap();
    }
    held=null;
    if(e.type==='pointerup' && drag==='seek') {
      const hit=scene.pick(e.clientX,e.clientY);
      if(hit) seek(hit.time);
    }
    last=read();
    drag=last?'orbit':'';
    pad.dataset.drag=drag;
  }
  for(const event of ['pointerup','pointercancel','lostpointercapture'])
    pad.addEventListener(event,finish,{signal});
  function clear(){
    pointers.clear();last=null;drag='';held=null;
    pad.dataset.drag='';
  }
  window.addEventListener('blur',clear,{signal});
  window.addEventListener('resize',clear,{signal});
  pad.addEventListener('wheel',e=>{
    e.preventDefault();
    const delta=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?innerHeight:1);
    rig.dolly(Math.exp(-MathUtils.clamp(delta*.0015,-.6,.6)));
    invalidate();
  },{signal,passive:false});
  pad.addEventListener('keydown',e=>{
    const step=({ArrowLeft:[-30,0],ArrowRight:[30,0],ArrowUp:[0,-30],ArrowDown:[0,30]})[e.key];
    if(step) (e.shiftKey ? rig.shift : rig.orbit)(...step);
    else if(['+','=','-'].includes(e.key)) rig.dolly(e.key==='-'?1/1.25:1.25);
    else if(e.key==='Home') rig.reset();
    else return;
    e.preventDefault();
    invalidate();
  },{signal});
}
