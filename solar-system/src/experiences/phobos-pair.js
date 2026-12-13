// Two synchronised tangent-plane views of Mars eclipsing the Sun, as
// seen from different places on Phobos. The sky model supplies both
// silhouettes; none of the diagram's visual effects feed the ephemeris.
import { projectedLimb, ECLIPSE_EPOCH, ECLIPSE_INTERVAL } from './phobos-geometry.js';

function background(ctx, w, h, y, r, strength) {
  const grad = ctx.createLinearGradient(0,y-Math.max(h,5*r),0,y);
  grad.addColorStop(0,'#01040b');
  grad.addColorStop(.62,'#080e1c');
  grad.addColorStop(.91,'#193456');
  grad.addColorStop(.988,'#627ba2');
  grad.addColorStop(1,'#b27052');
  ctx.fillStyle = grad;
  ctx.fillRect(-w,-2*h,2*w,4*h);
  if (strength>0) {
    const glow=ctx.createRadialGradient(0,0,.65*r,0,0,2.9*r);
    glow.addColorStop(0,'#ffcf78a8');glow.addColorStop(.36,'#e7803459');glow.addColorStop(1,'#ea682500');
    ctx.save();ctx.globalAlpha=strength;ctx.globalCompositeOperation='lighter';
    ctx.fillStyle=glow;ctx.fillRect(-3*r,-3*r,6*r,6*r);ctx.restore();
  }
}

function photosphere(ctx,r,texture) {
  ctx.save();
  ctx.beginPath();ctx.arc(0,0,r,0,2*Math.PI);ctx.clip();
  const bloom=ctx.createRadialGradient(0,0,0,0,0,r);
  bloom.addColorStop(0,'#fffef1');bloom.addColorStop(.68,'#fff29b');
  bloom.addColorStop(.94,'#ffc045');bloom.addColorStop(1,'#ff8131');
  ctx.fillStyle=bloom;ctx.fillRect(-r,-r,r*2,r*2);
  if (texture.complete && texture.naturalWidth) {
    ctx.globalCompositeOperation='multiply';ctx.globalAlpha=.61;
    const m=texture.naturalHeight;
    ctx.drawImage(texture,m*.5,0,m,m,-r,-r,r*2,r*2);
  }
  ctx.restore();
}

function paint(canvas,texture,limb,index,fraction,field) {
  const h=canvas.clientHeight,w=canvas.clientWidth;
  if (!h || !w) return;
  const dpr=Math.min(2,devicePixelRatio,Math.sqrt(1250000/(w*h)));
  const width=Math.round(w*dpr),height=Math.round(h*dpr);
  if (canvas.width!==width || canvas.height!==height) {
    canvas.width=width;canvas.height=height;
  }
  const ctx=canvas.getContext('2d');
  if(!ctx) return;
  const sign=index? -1:1;
  const r=Math.min(.207*w,.248*h,.40*h/(1+.5*field));
  const y=limb.edge(0)*r;
  // Hold the midpoint between the Sun and nearest limb. Widen BOTH
  // windows together when either Sun would leave the field. Top and
  // bottom limbs are deliberately not aligned to a shared local horizon.
  ctx.setTransform(dpr,0,0,dpr,width/2,height/2);
  ctx.rotate(index?-.07:.07);
  ctx.scale(1,sign);
  ctx.translate(0,-y/2);
  const strength=Math.sqrt(fraction);
  background(ctx,w,h,y,r,strength);
  photosphere(ctx,r,texture);
  const outline=new Path2D();
  for(let k=0;k<=120;k++){
    const x=w*(k/120-.5)*1.3;
    const v=limb.edge(x/r)*r;
    if(k===0) outline.moveTo(x,v); else outline.lineTo(x,v);
  }
  const disk=new Path2D(outline);
  disk.lineTo(w,h*2);disk.lineTo(-w,h*2);disk.closePath();
  // The entire lower side belongs to Mars. Keep its nightside distinct
  // from the fictitious dotted outline denoting the hidden photosphere.
  const night=ctx.createLinearGradient(0,y,0,y+h*.34);
  night.addColorStop(0,'#3b1e1b');night.addColorStop(.2,'#1d1215');
  night.addColorStop(1,'#09090f');
  ctx.fillStyle=night;ctx.fill(disk);
  ctx.save();ctx.clip(disk);
  if(fraction<.999) {
    ctx.setLineDash([3,5]);ctx.strokeStyle='#eac29f73';ctx.lineWidth=1.4;
    ctx.beginPath();ctx.arc(0,0,r,0,Math.PI*2);ctx.stroke();
  }
  ctx.restore();
  const edge=ctx.createLinearGradient(-w*.6,0,w*.6,0);
  edge.addColorStop(0,'#a5644b80');edge.addColorStop(.5,'#ffc071');edge.addColorStop(1,'#a5644b80');
  ctx.save();ctx.strokeStyle=edge;ctx.lineWidth=1.6;ctx.shadowBlur=8*dpr;ctx.shadowColor='#ff6b29';
  ctx.stroke(outline);ctx.restore();
  if(fraction>0 && fraction<1) {
    const flash=Math.sin(Math.PI*fraction)**.55;
    const ray=ctx.createRadialGradient(0,0,0,0,0,1);
    ray.addColorStop(0,'#fffbea');ray.addColorStop(.2,'#ffe7a6ad');ray.addColorStop(1,'#ff962000');
    ctx.save();ctx.translate(0,y);ctx.scale(r*2.45,Math.max(5,r*.16));
    ctx.globalCompositeOperation='lighter';ctx.globalAlpha=flash*.76;
    ctx.fillStyle=ray;ctx.fillRect(-1,-1,2,2);ctx.restore();
  }
}

const label=value=>value===0?'太阳藏在火星后面':value<.25?'太阳刚露头':value<.67?'太阳露出来了':value<1?'快出来了':'太阳全出来了';

export function mountPair(root,contacts,clock,seek,redraw,listen) {
  const pair=document.createElement('section');
  pair.className='pe-pair';pair.setAttribute('aria-label','火卫一两地，同一时刻');
  pair.innerHTML=[0,1].map(i=>`
    <div class="pe-window">
      <canvas role="img" aria-label="从火卫一 ${i+1} 号站看火星遮挡太阳"></canvas>
      <span class="pe-site-label">${i+1} 号站</span><strong></strong>
    </div>`).join('');
  root.querySelector('.surface-header').before(pair);
  const controls=document.createElement('div');
  controls.className='pe-jumps';controls.setAttribute('role','group');controls.setAttribute('aria-label','看两地的日食变化');
  const moments=[Math.max(ECLIPSE_INTERVAL.start,contacts[0][0]-2400),ECLIPSE_EPOCH,Math.min(ECLIPSE_INTERVAL.end,Math.max(contacts[0][1],contacts[1][1])+1000)];
  const names=['全遮住','先露头','都亮了'];
  controls.innerHTML=names.map((name,i)=>`<button type="button"><i aria-hidden="true"></i>${name}</button>`).join('');
  root.querySelector('.pe-time').before(controls);
  const buttons=[...controls.children];
  buttons.forEach((button,i)=>listen(button,'click',()=>seek(moments[i])));
  let pointer=null;
  const {start,end}=ECLIPSE_INTERVAL;
  const paintTime=t=>seek(Math.max(start,Math.min(end,t)));
  listen(pair,'pointerdown',e=>{
    if(e.button!==0 || pointer) return;
    pair.setPointerCapture(e.pointerId);
    pointer={id:e.pointerId,x:e.clientX,y:e.clientY,time:clock.time,first:e.target.closest('.pe-window')===pair.firstElementChild,drag:false};
  });
  listen(pair,'pointermove',e=>{
    if(e.pointerId!==pointer?.id) return;
    const dx=e.clientX-pointer.x, dy=e.clientY-pointer.y;
    if (!pointer.drag && Math.hypot(dx,dy)<5) return;
    pointer.drag=true;
    const span=Math.min(500,pair.clientWidth);
    const delta=Math.abs(dx)>=Math.abs(dy)?dx:dy*(pointer.first?-1:1);
    paintTime(pointer.time+Math.round(delta*60000/span));
  });
  listen(pair,'pointerup',e=>{
    if(e.pointerId!==pointer?.id) return;
    if(!pointer.drag)seek(moments.find(t=>t>clock.time+250)??moments[0]);
    pointer=null;
  });
  for (const key of ['pointercancel','lostpointercapture']) listen(pair,key,()=>{pointer=null;});
  const texture = new Image();
  listen(texture,'load',redraw);
  texture.src='/solar-system/textures/previews/sun.webp';
  const windows=[...pair.children];
  let lastTime,lastSize;
  return (frames,fractions,time)=>{
    if(root.hasAttribute('data-tools'))return;
    const size=[pair.clientWidth,pair.clientHeight,devicePixelRatio,texture.naturalWidth].join(':');
    if(time===lastTime && size===lastSize) return;
    lastTime=time;lastSize=size;
    const limbs=frames.map(projectedLimb);
    const field=Math.max(...limbs.map(limb=>Math.abs(limb.edge(0))));
    windows.forEach((panel,i)=>{
      const caption=label(fractions[i]);
      const badge=panel.querySelector('strong');
      if (badge.textContent!==caption) badge.textContent=caption;
      paint(panel.querySelector('canvas'),texture,limbs[i],i,fractions[i],field);
    });
    buttons.forEach((b,i)=>{
      const active=Math.abs(moments[i]-time)<250;
      b.classList.toggle('lab-play-target',!active);
      b.setAttribute('aria-pressed',String(active));
    });
  };
}
