import { PhysicalState } from '../physics/state.js';
import { resolveLandingSite, surfaceFrame } from '../surface/geometry.js';
import { ECLIPSE_EPOCH, ECLIPSE_SITES, projectedLimb, exposedSun } from '../experiences/phobos-geometry.js';
import { arc, center, halo, image, lens, stamp, surface } from './optics.js';

export async function observation({canvas,signal}) {
  const provider=new PhysicalState();
  signal.addEventListener('abort',()=>provider.dispose(),{once:true});
  const [photo]=await Promise.all([
    image('/solar-system/eclipse/photosphere.webp',signal),
    provider.ensure(new Date(ECLIPSE_EPOCH),['phobos','mars'],{signal}),
  ]);
  const sites=ECLIPSE_SITES.map(resolveLandingSite);
  const labels=['东经 311°','东经 60°'];
  return {
    kicker:'PHOBOS  /  2026.09.27  UTC',tools:'双站对照',
    steps:['背光','破晓','重现'],switches:labels,
    note:'火卫一站心模拟 · 画面沿火星边缘取景 · 大气与曝光示意',
    draw(p,i,w,h,dpr) {
      const time=ECLIPSE_EPOCH+Math.round(arc(p,-9500,7400,22600));
      const frame=surfaceFrame(sites[i],new Date(time),provider);
      const { edge }=projectedLimb(frame);
      const fraction=exposedSun(frame);
      const r=Math.min(w,h)*lens(p,.017,.236,.338);
      const c=surface(canvas,w,h,dpr), span=Math.hypot(w,h);
      c.save();
      c.translate(w*.5,center(w,h)-Math.min(.08*h,edge(0)*r*.51));
      c.rotate(-.226);
      const layer=new Path2D();
      for(let x=-span;x<=span+2;x+=2) {
        const y=edge(x/r)*r;
        if(Number.isFinite(y)) layer.lineTo(x,y);
      }
      layer.lineTo(span,span);layer.lineTo(-span,span);layer.closePath();
      // Radiance above the limb is illustrative. Both occlusion and the
      // numeric fraction use the same oblate-ellipsoid tangent, in solar radii.
      const solarY=edge(0)*r;
      halo(c,0,0,h*.85,'#c9481c',.32);
      halo(c,0,0,Math.max(h*.46,r*2.7),'#ffb363',.64);
      c.save();
      c.beginPath(); c.arc(0,0,r,0,Math.PI*2); c.clip();
      c.drawImage(photo,-r,-r,2*r,2*r);
      c.fillStyle='#ffefd699'; c.fillRect(-r,-r,2*r,2*r);
      c.restore();
      c.save();
      c.fillStyle='#030407';
      for(const [blur,tint] of [[.069,'#cd4014'],[.018,'#ff7737'],[.006,'#ffb36f']]) {
        c.shadowBlur=Math.max(1,h*blur*dpr);
        c.shadowColor=tint;
        c.fill(layer);
      }
      c.restore();
      c.save();
      c.clip(layer);
      const darkness=c.createLinearGradient(0,edge(0)*r,0,edge(0)*r+h*.47);
      darkness.addColorStop(0,'#180d0c'); darkness.addColorStop(.18,'#0a0809'); darkness.addColorStop(1,'#010204');
      c.fillStyle=darkness; c.fillRect(-span,-span,2*span,2*span);
      c.restore();
      // The dusk aureole follows the curved edge and broadens towards
      // the subsolar point. No change to the geometric occulting mask.
      c.save();
      c.globalCompositeOperation='screen';
      const extent=Math.min(span,Math.max(h*.47,r*2.2));
      const haze=c.createLinearGradient(-extent,0,extent,0);
      for(const [at,tint] of [[0,'#e2440000'],[.24,'#fc62161c'],[.5,'#ffbe766b'],[.76,'#fc62161c'],[1,'#e2440000']]) haze.addColorStop(at,tint);
      c.strokeStyle=haze;
      for(let k=1;k<=14;k++) {
        c.globalAlpha=.19*Math.exp(-k*.26);
        c.lineWidth=h*.00069*k*k;c.stroke(layer);
      }
      c.restore();
      const arcX=r*Math.sqrt(Math.max(0,1-(solarY/r)**2));
      for(const side of [-1,1]) {
        const x=side*arcX;
        halo(c,x,edge(x/r)*r,h*.235,'#ff6720',.33);
        if(fraction>0&&fraction<1) halo(c,x,edge(x/r)*r,h*.058,'#ffdb93',.65);
      }
      if(fraction>0)halo(c,0,-r*.67,r*1.54,'#ffefca',.26*Math.sqrt(fraction));
      c.restore();
      return {reading:stamp(time),head:labels[i]+' · 日面露出 '+(fraction*100).toFixed(0)+'%',
        detail:fraction===0?'火星挡住了太阳。换到另一座观测站，留意第一缕光。':
          '切换观测站，看同一秒钟能露出多少太阳。'};
    },
  };
}
