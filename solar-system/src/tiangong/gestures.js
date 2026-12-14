// PointerEvents share one path for mouse/pen, single finger and pinch.
// Click-through requires a clean tap on the actual geometry. In particular,
// lifting the second finger must never accidentally jump into the cabin.
export function bindGestures(canvas,{listen,rotate,magnify,tap,hand,hover}){
  const points=new Map();
  const separation=()=>{
    const [a,b]=points.values();
    return Math.hypot(a.x-b.x,a.y-b.y);
  };
  let origin=null,slide=null;
  const reset=()=>{points.clear();origin=null;slide=null;hover(null);};
  listen(canvas,'pointerdown',e=>{
    if(e.button!==0)return;
    canvas.focus({preventScroll:true});
    const p={x:e.clientX,y:e.clientY};
    hover(null);slide=null;
    origin=points.size?null:p;
    points.set(e.pointerId,p);
    canvas.setPointerCapture(e.pointerId);
  });
  listen(canvas,'pointermove',e=>{
    const start=points.get(e.pointerId);
    if(!start){if(e.pointerType==='mouse'&&points.size===0)hover(e);return;}
    const p={x:e.clientX,y:e.clientY};
    if(points.size>1){
      const before=separation();
      points.set(e.pointerId,p);
      const after=separation();
      if(before>4&&after>4)magnify(after/before);
      return;
    }
    if(origin){
      if(Math.hypot(p.x-origin.x,p.y-origin.y)<=5)return;
      if(Math.abs(p.x-origin.x)>Math.abs(p.y-origin.y))slide=hand(origin.x);
      origin=null;
    }
    const scale=158/Math.max(310,Math.min(innerWidth,innerHeight));
    if(slide)slide(p.x);
    else rotate((p.x-start.x)*scale,(p.y-start.y)*scale);
    points.set(e.pointerId,p);
  });
  listen(canvas,'pointerup',e=>{
    if(!points.has(e.pointerId))return;
    if(origin&&Math.hypot(e.clientX-origin.x,e.clientY-origin.y)<=5)tap(e.clientX,e.clientY,e.pointerType!=='mouse');
    origin=null;slide=null;points.delete(e.pointerId);
  });
  for(const name of ['pointercancel','lostpointercapture'])listen(canvas,name,e=>{
    if(points.delete(e.pointerId)){origin=null;slide=null;}
  });
  listen(canvas,'wheel',e=>{
    e.preventDefault();
    const units=e.deltaMode===1?16:e.deltaMode===2?innerHeight:1;
    const gain=e.ctrlKey ? .008 : .0015;
    magnify(Math.exp(Math.min(.67,Math.max(-.67,-e.deltaY*units*gain))));
  },{passive:false});
  listen(canvas,'pointerleave',()=>hover(null));
  listen(window,'blur',reset);
  return reset;
}
