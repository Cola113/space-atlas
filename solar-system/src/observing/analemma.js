import { sunPath } from '../sky-lab/sun-path.js';
import { center, halo, image, lens, surface } from './optics.js';

// Each print is made at a single mean local time. Zoom is applied to the
// entire photographic plate, never to a single solar position.
export async function observation({canvas,signal}) {
  const [clouds,earth,mars]=await Promise.all(['earth-cloud-sea','earth','mars-4k'].map(id=>image('/surface/'+id+'.webp',signal)));
  const cirrus=await image('/solar-system/textures/2k_earth_clouds.jpg',signal);
  // Feather the cloud layer into the sky independently of the exposures.
  const veil=document.createElement('canvas');
  veil.width=1536;veil.height=768;
  const air=veil.getContext('2d');
  air.drawImage(cirrus,86,140,1504,570,0,0,1536,768);
  const fade=air.createLinearGradient(0,0,0,768);
  fade.addColorStop(0,'#fff2');fade.addColorStop(.64,'#fff');fade.addColorStop(.98,'#fff0');
  air.globalCompositeOperation='destination-in';air.fillStyle=fade;air.fillRect(0,0,1536,768);
  const paths=['earth','mars'].map(id=>sunPath(id,480));
  return {
    kicker:'ANALEMMA  /  地方平太阳时 08:00',tools:'双星对照',
    steps:['初照','全年','轨迹'],switches:['地球','火星'],duration:23000,
    note:'固定机位叠曝模拟 · 日面放大 · 天色与地景为艺术拼景',
    draw(p,i,w,h,dpr) {
      const path=paths[i], c=surface(canvas,w,h,dpr);
      const scale=Math.min(w*(i ? .84 : 1.01),h*1.11)*lens(p,.63,1,i ? 1.33 : 1.48);
      const cy=center(w,h)-h*lens(p,.03,.015,.03),cx=w*.5;
      const horizon=cy+path.horizon*scale;
      const ground=Math.max(cy+scale*(i ? .22 : .20),Math.min(.70*h,horizon));
      const dusk=ground+h*.015;
      const colors=i?['#110d12','#422827','#975135','#d39967','#ffe8c3']:['#030c19','#0d2441','#375775','#c98968','#ffdfb3'];
      const sky=c.createLinearGradient(0,0,0,ground+h*.04);
      [0,.36,.73,.94,1].forEach((x,j)=>sky.addColorStop(x,colors[j]));
      c.fillStyle=sky;c.fillRect(0,0,w,h);
      c.save();
      c.globalCompositeOperation='screen';
      c.globalAlpha=i ? .05 : .156;
      const vw=Math.max(w,dusk*1.58);
      c.drawImage(veil,(w-vw)/2,0,vw,dusk);
      c.restore();
      function terrain(photo,u,v,span,dy) {
        const sw=photo.width*span, zoom=Math.max(w/sw,(h-ground)/(photo.height*(1-v)));
        c.drawImage(photo,photo.width*u,photo.height*v,sw,photo.height*(1-v),
          cx-sw*zoom*.5,ground+dy,sw*zoom,photo.height*(1-v)*zoom);
      }
      if(i) terrain(mars,.218,.41,.37,0);
      else {
        terrain(clouds,.14,.479,.4,0);
        terrain(earth,.555,.489,.33,0);
      }
      const mist=c.createLinearGradient(0,ground-h*.18,0,ground+h*.06);
      mist.addColorStop(0,'#f09e5c00');mist.addColorStop(.78,'#ffbb7091');mist.addColorStop(1,'#ffeeab00');
      c.fillStyle=mist;c.fillRect(0,ground-h*.18,w,h*.24);
      const grade=c.createLinearGradient(0,ground,0,h);
      grade.addColorStop(0,'#ffb57400');grade.addColorStop(.42,'#18152652');grade.addColorStop(1,'#0107179c');
      c.fillStyle=grade;c.fillRect(0,ground,w,h-ground);
      const frames=48, progress=Math.min(1,p);
      const last=Math.round((path.samples.length-1)*progress);
      const current=path.samples[last];
      const r=Math.max(1.17,scale*(i?.0046:.0055));
      const spot=(s,active)=>{
        if(!s.above) return;
        const x=cx+s.x*scale,y=cy+s.y*scale;
        if(active) {
          halo(c,x,y,h*.57,i?'#95ceff':'#ffc060',.4);
          halo(c,x,y,r*10,'#ffeeab',.8);
        }
        halo(c,x,y,6.8*r,'#ffc071',active?.88:.51);
        halo(c,x,y,2.65*r,'#ffbf67',.58);
        c.fillStyle=active?'#fffff7':'#ffedbb';
        c.beginPath(); c.arc(x,y,r,0,2*Math.PI); c.fill();
      };
      for(let k=0;k<frames;k++) {
        const day=Math.round(k*path.samples.length/frames);
        if(day<last) spot(path.samples[day],false);
      }
      spot(current,true);
      return {head:(i?'火星':'地球')+' · 每天早上八点',
        detail:p<.8?'相机固定朝向，每隔几天，在同一钟点留下一张底片。':
          i?'火星轨道更扁，太阳在这一年画出的两头大小很不一样。':'自转轴倾斜，公转速度也有快慢，日迹连成了 8 字。',
        reading:(last+1)+(i?' SOL':' 天')};
    },
  };
}
