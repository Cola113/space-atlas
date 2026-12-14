import * as T from 'three';
import curves from './comets.json';
import { eclipticView, day } from './events.js';
import { glow, line, random, points, sun } from './scene-kit.js';

const epoch=Date.parse(curves.start);
const date=stamp=>(Date.parse(stamp+'T00:00:00Z')-epoch)/day;
const start1=date('2025-03-01'), stop1=date('2026-05-01');
const start2=date('2060-10-01'), stop2=date('2062-02-01');
const vec=(arr)=>new T.Vector3(arr[1],arr[2],arr[3]);

export function cometDay(mode,t) {
  if(mode===1)return T.MathUtils.lerp(start1,stop1,t);
  if(mode===2)return T.MathUtils.lerp(start2,stop2,t);
  // Spend time at both perihelia, not just in the intervening empty decades.
  if(t<.22)return T.MathUtils.lerp(start1,stop1,t/.22);
  if(t<.77)return T.MathUtils.lerp(stop1,start2,(t-.22)/.55);
  return T.MathUtils.lerp(start2,stop2,(t-.77)/.23);
}

export function atDay(id,d) {
  const table=curves[id].samples;
  let a=0,b=table.length-1;
  while(b-a>1){
    const m=(a+b)>>1;
    if(table[m][0]<=d)a=m;else b=m;
  }
  return vec(table[a]).lerp(vec(table[b]),T.MathUtils.clamp((d-table[a][0])/(table[b][0]-table[a][0]),0,1));
}

const chart=v=>eclipticView(v).setLength(.91*Math.log1p(v.length()));

function visitor(ui,id,color,label) {
  const group=new T.Group(); ui.scene.add(group);
  const nucleus=ui.mesh(id,.058);
  group.add(nucleus);
  const head=glow(group,color,.83,.84);
  const spot=glow(group,0xffffff,.28,.92);
  const tag=ui.tag(group,label,20);
  tag.style.color='#'+new T.Color(color).getHexString();
  const path=line(ui.scene,curves[id].samples.map(row=>chart(vec(row))),color,.34);
  const progress=line(ui.scene,curves[id].samples.map(row=>chart(vec(row))),color,.92);
  const rng=random(id==='halley'?53:1337), count=2700;
  const start=[],rgb=[],swarm=[],c=new T.Color(color);
  for(let i=0;i<count;i++){
    const k=.38+rng()*.62;
    start.push(0,0,0);rgb.push(k*c.r,k*c.g,k*c.b,0);
    swarm.push([rng(),rng()-.5,rng()-.5,rng()*.42+.58]);
  }
  const tail=points(group,start,rgb,1.72,.56);tail.frustumCulled=false;
  const colorData=tail.geometry.attributes.color;
  tail.material.blending=T.AdditiveBlending;
  return (d,phase,mode)=>{
    const p=atDay(id,d),q=chart(p),distance=p.length();
    const fade=1/(1+Math.pow(distance/4.5,2));
    group.position.copy(q);
    // Keep the text clear of the tail and the Sun at both perihelia.
    const projected=q.clone().project(ui.camera);
    const sunScreen=new T.Vector3().project(ui.camera);
    tag.style.translate=(projected.x<sunScreen.x?'-22px':'22px')+' 0';
    const forward=q.clone().normalize(), sideways=chart(atDay(id,d-.3)).sub(q);
    sideways.addScaledVector(forward,-forward.dot(sideways)).normalize();
    const up=new T.Vector3().crossVectors(forward,sideways);
    const scale=mode===0?1.44:.77;
    nucleus.rotation.set(3*phase,6*phase,.32);
    nucleus.scale.setScalar(.064*scale);
    head.scale.setScalar((.44+.6*fade)*scale);
    spot.scale.setScalar(.22*scale);
    path.material.opacity=mode===0?.62:.29;
    progress.material.opacity=mode===0?.89:.62;
    const cut=curves[id].samples.findIndex(row=>row[0]>d);
    progress.geometry.setDrawRange(0,cut<0?curves[id].samples.length:cut);
    const buf=tail.geometry.attributes.position;
    tail.visible=fade>.04;
    if(tail.visible)for(let k=0;k<swarm.length;k++){
      const [seed,splay,lift,intensity]=swarm[k];
      const f=((seed+phase*4)%1)**2;
      const along=f*fade*(mode===0?1.38:1.15);
      const a=along*(.39*splay+.32*f), b=along*.26*lift;
      colorData.setW(k,intensity*(1-f)**1.85);
      buf.setXYZ(k,forward.x*along+sideways.x*a+up.x*b,forward.y*along+sideways.y*a+up.y*b,forward.z*along+sideways.z*a+up.z*b);
    }
    buf.needsUpdate=colorData.needsUpdate=true;
    return distance;
  };
}

export function buildEncounter(ui) {
  const star=sun(ui);
  star.scale.setScalar(1.42);
  ui.tag(star,'太阳',-34);
  const one=visitor(ui,'atlas3i',0x75fbf5,'3I/ATLAS');
  const two=visitor(ui,'halley',0xffc077,'哈雷彗星');
  ui.title('飞远以后，谁会回来？');
  ui.photos('看哈勃实拍',[
    ['atlas3i.jpg','2025 年 7 月 21 日 · 彗核外的尘埃包层','NASA, ESA, David Jewitt (UCLA) · Joseph DePasquale (STScI)'],
  ]);
  let first=true;
  return {
    once:true,
    buttons:['一起快进','3I 近太阳','哈雷回归'],
    select(i) {
      ui.time=i===0?.102:i===1?.47:.515;ui.duration=i===0?26:15;
      if(!first)ui.play(!matchMedia('(prefers-reduced-motion: reduce)').matches);
      first=false;
      ui.note('两颗彗星采用同一天的 JPL 轨迹。径向距离压缩、彗尾放大；快进时，接近太阳的片段放慢。');
      ui.frame([-.08,1,.18],i===0?4.3:i===1?2.1:1.79,
        i===0?[-.35,0,-1.47]:i===1?[-.26,0,.30]:[-.12,0,-.31],false);
    },
    update(t) {
      const d=cometDay(ui.mode,t);
      const atlas=one(d,t,ui.mode),halley=two(d,t,ui.mode);
      const dateLabel=new Date(epoch+d*day).toISOString().slice(0,10);
      let caption;
      if(ui.mode===1)caption=atlas<1.42?'3I 正掠过太阳，哈雷还远在外太阳系。':'青色的 3I 只来这一次。';
      else if(ui.mode===2)caption='哈雷回来了，3I 已离太阳约 '+Math.round(atlas)+' 倍日地距离。';
      else if(d<stop1)caption='3I 匆匆经过，哈雷正从远方折返。';
      else if(halley>5)caption='3I 越飞越远，哈雷还在往太阳这边飞。';
      else caption='哈雷又回到太阳旁边，3I 没有回来。';
      ui.result(caption,dateLabel);
    }
  };
}
