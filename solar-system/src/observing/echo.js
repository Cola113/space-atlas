import { sampleEchoes, signalAt } from '../mars-echo/model.js';
import { center, date, ease, halo, image, lens, mix, surface } from './optics.js';
import { discs } from './disc.js';

export async function observation({canvas,signal}) {
  const {presets}=sampleEchoes();
  const sky=await image('/solar-system/sky/milky-way-4k.webp',signal);
  const sphere=await discs(['earth','moon','mars'],signal);
  return {
    kicker:'LIGHT TIME  /  地球发射',tools:'同步计时',initial:1.56,
    steps:['发射','月球回信','火星回信'],switches:presets.map(s=>date(s.timestamp)),
    note:'固定距离往返 · 时间压缩 · 天体大小、间距、光照和光点示意',
    duration:18500,
    draw(p,i,w,h,dpr) {
      const pair=presets[i], mars=p>1.12;
      const c=surface(canvas,w,h,dpr),size=Math.min(w,h);
      const elapsed=p<=1?p*pair.moon.returned:mix(pair.moon.returned,pair.mars.returned,(p-1)**2);
      const path=mars?pair.mars:pair.moon;
      const state=signalAt(path,elapsed);
      const cy=center(w,h),t=mars?(p-1.12)/.88:p;
      const portrait=w<h;
      const k=Math.max(w/sky.width,h/sky.height)*1.65;
      c.globalAlpha=.37;
      c.drawImage(sky,(w-sky.width*k)*.48,(h-sky.height*k)*.5,sky.width*k,sky.height*k);
      c.globalAlpha=1;
      // Show a single round trip at a time. During the handoff to Mars
      // the second signal has already travelled for the lunar round trip.
      const scale=mars?Math.sin(t*Math.PI):ease(t*1.85);
      const earthR=size*(mars?1.14:lens(p,1.36,1.08,1.08));
      const a={x:w*(portrait?.28:.14)+size*(1-scale)*.13,y:cy+size*(portrait?.32:.14)};
      const b={x:w*(portrait?.69:.81)-scale*size*(mars?.26:.11),y:cy-size*(portrait?.33:.11)};
      const dx=b.x-a.x,dy=b.y-a.y,dist=Math.hypot(dx,dy);
      const ux=dx/dist,uy=dy/dist;
      const targetR=size*(mars?.38+.18*scale:.094+.076*scale);
      sphere.draw(c,'earth',a.x-ux*earthR,a.y-uy*earthR,earthR,[.6,-.82,-.32],1.48);
      sphere.draw(c,mars?'mars':'moon',b.x+ux*targetR,b.y+uy*targetR,targetR,[-.83,-.5,.39],mars?-1.48:0);
      const x=a.x+state.position*dx,y=a.y+state.position*dy;
      const returning=elapsed>=path.arrival;
      c.save();c.translate(x,y);c.rotate(Math.atan2(dy,dx)+(returning?Math.PI:0));
      const tail=Math.min(size*.18,dist*state.position,dist*(1-state.position));
      if(tail>0) {
        const fade=c.createLinearGradient(-tail,0,0,0);
        fade.addColorStop(0,'#ffd38f00');fade.addColorStop(1,returning?'#ffe9c1':'#b4e4ff');
        c.fillStyle=fade;c.fillRect(-tail,-.67,tail,1.34);
      }
      halo(c,0,0,size*.093,returning?'#f59832':'#52bfff',.96);halo(c,0,0,13,returning?'#fffbe0':'#e2f7ff');
      c.fillStyle='#fff';c.beginPath();c.arc(0,0,2.5,0,Math.PI*2);c.fill();
      c.restore();
      const fade=.44*(1-ease(Math.abs(p-1.12)/.066));
      if(fade) {c.fillStyle='rgba(0,0,0,'+fade+')'; c.fillRect(0,0,w,h);}
      const dest=mars?'火星':'月球';
      return {head:elapsed===0?'同时发出两束信号':state.phase==='returned'?dest+'的回信到了':returning?dest+'已收到，原路回传':'信号正在飞向'+dest,
        detail:date(pair.timestamp)+'　月球往返 '+pair.moon.returned.toFixed(2)+' 秒，火星往返 '+(pair.mars.returned/60).toFixed(2)+' 分钟。',
        reading:elapsed.toFixed(mars?1:2)+' s'};
    },
    dispose:sphere.dispose,
  };
}
