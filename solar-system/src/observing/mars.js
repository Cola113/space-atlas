import { marsAt, marsLoop, starPosition, dayUTC } from '../sky-lab/planets.js';
import { Rotation_ECL_EQJ } from 'astronomy-engine';
import { Matrix3, Vector3 } from 'three';
import { equatorialToGalactic, starAppearance } from '../sky-coordinates.js';
import { center, date, ease, halo, image, lens, mix, surface } from './optics.js';
import { discs } from './disc.js';

// Reproject the atlas's diffuse Milky Way illustration once. Both this
// background and the HYG positions then follow the same J2000 ecliptic crop.
async function backdrop(signal) {
  const sky=await image('/solar-system/sky/milky-way-4k.webp',signal);
  const plate=document.createElement('canvas');
  const ctx=plate.getContext('2d',{willReadFrequently:true});
  const sw=plate.width=sky.width,sh=plate.height=sky.height;
  ctx.drawImage(sky,0,0);
  const data=ctx.getImageData(0,0,sw,sh).data;
  const w=plate.width=1200,h=plate.height=1200;
  const pixels=ctx.createImageData(w,h);
  const axes=equatorialToGalactic.clone().multiply(new Matrix3().fromArray(Rotation_ECL_EQJ().rot.flat()));
  const v=new Vector3(),rad=Math.PI/180;
  const cos=[],sin=[];
  for(let x=0;x<w;x++) {
    const lon=(165-x/12)*rad;
    cos.push(Math.cos(lon)); sin.push(Math.sin(lon));
  }
  for(let y=0;y<h;y++) {
    if(y%128===0) signal.throwIfAborted();
    const lat=(52.5-y/12)*rad, c=Math.cos(lat),s=Math.sin(lat);
    for(let x=0;x<w;x++) {
      v.set(c*cos[x],c*sin[x],s).applyMatrix3(axes);
      const u=Math.floor(sw*(.5-Math.atan2(v.y,v.x)/(2*Math.PI)))%sw;
      const j=Math.floor(sh*(.5-Math.asin(v.z)/Math.PI));
      const a=(j*sw+u)*4,b=(y*w+x)*4;
      for(let k=0;k<3;k++) pixels.data[b+k]=data[a+k];
      pixels.data[b+3]=255;
    }
  }
  ctx.putImageData(pixels,0,0);
  return plate;
}

export async function observation({canvas,signal}) {
  const catalogue=await (await fetch('/solar-system/sky/hyg-v41-mag65.json',{signal})).json();
  const stars=catalogue.stars.map(starPosition).filter(s=>s.lon>25 && s.lon<180 && Math.abs(s.lat)<60)
    .map(s=>({...s,...starAppearance(s.magnitude,s.colourIndex)}));
  const background=await backdrop(signal);
  const sphere=await discs(['mars'],signal);
  const {days,opposition,first,last}=marsLoop();
  return {
    kicker:'MARS  /  2024 — 2025',tools:'俯视对照',
    initial:1.19,steps:['顺行','逆行','望远镜'],duration:22000,
    note:'HYG 星表 · 每 5 天叠曝 · 银河、特写比例与朝向示意',
    draw(p,_,w,h,dpr) {
      const day=p<1?mix(35,opposition.day,p):mix(opposition.day,days.length-1,Math.min(1,(p-1)/.72));
      const current=marsAt(day), close=ease((p-1.72)/.28), c=surface(canvas,w,h,dpr);
      const middle=mix(lens(Math.min(1.7,p),113,116,115.8),current.lon,close);
      const lat=mix(2.35,current.lat,close);
      const scale=Math.min(w/42,h/19)*(lens(Math.min(1.72,p),.91,1.04,.88)+close*3);
      const point=s=>[w/2+(middle-s.lon)*scale,center(w,h)+(lat-s.lat)*scale];
      const sky=c.createLinearGradient(0,0,0,h);
      sky.addColorStop(0,'#010308');sky.addColorStop(.56,'#07101f');sky.addColorStop(1,'#1b3348');
      c.fillStyle=sky;c.fillRect(0,0,w,h);
      c.save();
      c.globalCompositeOperation='screen';
      c.globalAlpha=.59*(1-close*.86);
      c.drawImage(background,...point({lon:165,lat:52.5}),scale*100,scale*100);
      c.restore();
      const disk=(x,y,r,col)=>{c.fillStyle=col;c.beginPath();c.arc(x,y,r,0,2*Math.PI);c.fill();};
      for(const star of stars) {
        const [x,y]=point(star);
        if(x<0||x>w||y<0||y>h) continue;
        const rgb=star.colour.map(v=>Math.round(v*255));
        const lum=star.brightness;
        c.globalAlpha=Math.min(.99,.32+lum*1.67);
        disk(x,y,star.size*(.54+lum*.95),'rgb('+rgb.join(',')+')');
        if(lum>.24) halo(c,x,y,21*lum,'#c3daff',.62);
      }
      const [x,y]=point(current);
      const size=Math.min(w,h);
      c.globalAlpha=1-close;
      for(let n=0;n<day-1;n+=5) {
        const [ax,ay]=point(days[n]);
        const r=Math.max(1.55,size*(.0027+.00165*ease(1-Math.abs(n-opposition.day)/100)));
        halo(c,ax,ay,r*4.3,'#ff6124',.69);
        disk(ax,ay,r,'#ffba7a');
      }
      halo(c,x,y,43,'#ff641b');halo(c,x,y,13,'#fff0bc');
      disk(x,y,Math.max(3,size*.006),'#fff7df');
      c.globalAlpha=1;
      if(close>0) sphere.draw(c,'mars',x,y,size*close*.388,[-.52,-.26,.83],-.63);
      const retro=day>first.day && day<last.day;
      return {reading:date(dayUTC(day)),head:close>.25?'望远镜里的火星':retro?'火星在星空中逆行':day<first.day?'在恒星之间向东走':'火星重新向东走',
        detail:close>.25?'火星公转方向一直没变。打开俯视对照，看地球怎样超过它。':
          retro?'地球从内侧超过火星，火星相对背景恒星向西移动。':'亮点是当天的火星，橙色光点保留了它之前的位置。'};
    },
    dispose:sphere.dispose,
  };
}
