import { INNER, OUTER, SPAN, MAX_ZOOM, frame, profile, sampleDomain, clamp } from './rings-experiment.js';

const format = new Intl.NumberFormat('en-US');
export const km = v => format.format(Math.round(v));
export function percent(t) {
  if (t < .001) return '<0.1';
  if (t > .999) return '>99.9';
  return (100*t).toFixed(1);
}

function chartAxis(width) {
  const left = width < 500 ? 34 : 46;
  return { left, length: width-left-4 };
}

export function chartX(state, width) {
  const { left, length } = chartAxis(width);
  return left + (state.radius - state.left) * length * state.zoom / SPAN;
}

export function drawChart(canvas, state, dpr) {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (w < 50 || h < 30) return;
  canvas.width = Math.round(w*dpr);
  canvas.height = Math.round(h*dpr);
  const c = canvas.getContext('2d');
  if (!c) return;
  c.scale(dpr,dpr);
  const { left, length } = chartAxis(w);
  const top = 8, bottom = h-22, range = bottom-top;
  const bins = Math.ceil(length*dpr), curve = profile(state,bins);
  const x = i => left + length * (i+.5) / bins;
  const y = t => bottom - t * range;

  c.font = (w < 500 ? '10px' : '12px') + ' Barlow, Segoe UI, sans-serif';
  c.textAlign = 'right';
  c.fillStyle = '#9cabbc';
  for (const v of range > 50 ? [0,.5,1] : [0,1]) {
    c.fillText(Math.round(v * 100) + '%',left-7,y(v)+3);
    c.fillStyle = 'rgba(176,196,218,.18)';
    c.fillRect(left,y(v),length,1);
    c.fillStyle = '#9cabbc';
  }
  const span = SPAN/state.zoom;
  const ideal = span / Math.max(2,length/88);
  const size = 10**Math.floor(Math.log10(ideal));
  const step = [1,2,2.5,5,10].find(s => s*size >= ideal) * size;
  c.textAlign = 'center';
  for (let r = Math.ceil(state.left/step)*step; r <= state.left+span; r+=step) {
    const tx = left + length*(r-state.left)/span;
    c.fillStyle = 'rgba(170,198,219,.14)';
    c.fillRect(tx,top,1,range+5);
    c.fillStyle = '#9cabbc';
    c.fillText(km(r),clamp(tx,left+10,w-25),h-3);
  }

  const color = c.createLinearGradient(0,top,0,bottom);
  color.addColorStop(0,'rgba(147,219,255,.21)');
  color.addColorStop(1,'rgba(87,154,217,.015)');
  c.beginPath();
  c.moveTo(left,bottom);
  for (let i=0; i<bins; i++) c.lineTo(x(i),y(curve[3*i+1]));
  c.lineTo(left+length,bottom);
  c.closePath();
  c.fillStyle = color;
  c.fill();
  c.beginPath();
  for (let i=0; i<bins; i++) {
    c.moveTo(x(i),y(curve[3*i]));
    c.lineTo(x(i),y(curve[3*i+2]));
  }
  c.lineWidth = 1/dpr;
  c.strokeStyle = 'rgba(143,206,247,.48)';
  c.stroke();
  c.beginPath();
  for (let i=0; i<bins; i++) c.lineTo(x(i),y(curve[3*i+1]));
  c.strokeStyle = '#9dd5ff';
  c.lineWidth = 1.15;
  c.lineJoin = 'round';
  c.stroke();
}

// Pointer math and the renderer use the same projection. On a finger count
// change, take a fresh baseline before moving anything (pinch → drag included).
export function wirePlot(el, isSky, get, set, signal) {
  const pointers = new Map();
  let base;
  const on = (event,fn) => el.addEventListener(event,fn,{signal});
  const domain = (s=get()) => {
    const {width:w, height:h} = el.getBoundingClientRect();
    if (!isSky) return chartAxis(w);
    const {startX,endX} = frame(s,w,h);
    return { left: startX, length: endX-startX };
  };
  const fraction = (x,s=get()) => {
    const d = domain(s);
    return clamp((x-el.getBoundingClientRect().left-d.left)/d.length,0,1);
  };
  const at = (s,x) => s.left + fraction(x,s)*SPAN/s.zoom;
  const info = () => {
    const [a,b] = pointers.values();
    return b ? { x: .5*(a.x+b.x), y: .5*(a.y+b.y), distance: Math.max(12,Math.hypot(a.x-b.x,a.y-b.y)) } : a;
  };
  const start = (tap=false) => {
    const p = info();
    if (p) {
      const s = get();
      const anchor=at(s,p.x);
      const grabbed=isSky && Math.abs(anchor-s.radius)*s.zoom*domain(s).length/SPAN < 26;
      base = { ...p, state:s, anchor, axis:'', tap, grabbed };
    }
  };
  on('pointerdown',e=>{
    if (e.button !== 0 || pointers.size >= 2) return;
    el.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId,{ x:e.clientX, y:e.clientY });
    start(pointers.size===1);
  });
  on('pointermove',e=>{
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId,{ x:e.clientX, y:e.clientY });
    const p=info(), dx=p.x-base.x, dy=p.y-base.y;
    const s=base.state;
    if (pointers.size===2) {
      const zoom = clamp(s.zoom*p.distance/base.distance,1,MAX_ZOOM);
      set(sampleDomain({ ...s, radius:base.anchor },zoom,base.anchor,fraction(p.x,{...s,zoom})));
      return;
    }
    if (!base.axis) {
      if (Math.hypot(dx,dy)<3) return;
      base.axis = isSky && Math.abs(dy)>Math.abs(dx)*1.2 ? 'elevation' : 'radius';
    }
    if (base.axis==='elevation') {
      set({ ...s,elevation:clamp(Math.round((s.elevation-dy*108/el.clientHeight)*10)/10,5,90) });
    } else {
      const offset = base.tap && !base.grabbed ? 0 : s.radius-base.anchor;
      set({ ...s,radius:at(s,p.x)+offset });
    }
  });
  function end(e) {
    if (!pointers.delete(e.pointerId)) return;
    if (e.type==='pointerup' && !pointers.size && base.tap && !base.axis && !base.grabbed) {
      set({ ...base.state,radius:at(base.state,e.clientX) });
    }
    start();
  }
  for (const ev of ['pointerup','pointercancel','lostpointercapture']) on(ev,end);
  el.addEventListener('wheel',e=>{
    e.preventDefault();
    const s=get(), radius=at(s,e.clientX);
    const delta = clamp(e.deltaY*(e.deltaMode ? 18 : 1),-200,200);
    const zoom=clamp(s.zoom*Math.exp(-delta*.005),1,MAX_ZOOM);
    set(sampleDomain({ ...s, radius },zoom,radius,fraction(e.clientX,{...s,zoom})));
  },{signal,passive:false});
  on('keydown',e=>{
    const s=get();
    const step = e.shiftKey ? Math.max(10,Math.round(SPAN/s.zoom/50)) : 1;
    switch (e.key) {
      case 'ArrowLeft': case 'ArrowRight': {
        const radius = clamp(s.radius + (e.key==='ArrowRight' ? step : -step),INNER,OUTER);
        set({ ...s, radius, left: clamp(s.left,radius-SPAN/s.zoom,radius) }); break;
      }
      case 'Home': set({ ...s,radius:INNER,left:INNER }); break;
      case 'End': set({ ...s,radius:OUTER,left:OUTER-SPAN/s.zoom }); break;
      case 'ArrowUp': case 'ArrowDown':
        set({ ...s, elevation:clamp(s.elevation + (e.key==='ArrowUp'?1:-1),5,90) }); break;
      case '+': case '=': case '-': set(sampleDomain(s,s.zoom*(e.key==='-' ? .5 : 2))); break;
      case '0': set(sampleDomain(s,1)); break;
      default: return;
    }
    e.preventDefault();
  });
}
