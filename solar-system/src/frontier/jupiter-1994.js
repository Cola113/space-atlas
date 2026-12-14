import * as T from 'three';
import { glow, random } from './scene-kit.js';
import { rotationPeriodDays } from '../physics/definitions.js';
import { bodies } from '../data.js';

// Chodas & Yeomans post-crash estimates, EARTH-received UTC, not
// simultaneous Jupiter-local timestamps. Missing J/M/P1 have no event.
// https://nssdc.gsfc.nasa.gov/planetary/impact.html
const table=[
  ['A',16,'20:11:00'], ['B',17,'02:50:00'], ['C',17,'07:12:00'], ['D',17,'11:54:00'],
  ['E',17,'15:11:00'], ['F',18,'00:33:00'], ['G',18,'07:32:00'], ['H',18,'19:31:59'],
  ['K',19,'10:21:00'], ['L',19,'22:16:48'], ['N',20,'10:31:00'], ['P2',20,'15:23:00'],
  ['Q2',20,'19:44:00'], ['Q1',20,'20:12:00'], ['R',21,'05:33:00'], ['S',21,'15:15:00'],
  ['T',21,'18:10:00'], ['U',21,'21:55:00'], ['V',22,'04:22:00'], ['W',22,'08:05:30'],
];
export const impacts=table.map(([name,d,time])=>({name,ms:Date.parse('1994-07-'+d+'T'+time+'Z')}));
const hr=3600000, turn=2*Math.PI, rotation=rotationPeriodDays('jupiter')*24;
const hitAngle=-(90+6.5)*Math.PI/180;
const gTime=impacts.find(e=>e.name==='G').ms;
const from=impacts[0].ms-1.1*hr, end=impacts.at(-1).ms+3.2*hr;
const flattening=bodies.find(b=>b.id==='jupiter').shape[1];

export function historyAt(mode,t){
  if(mode===1)return T.MathUtils.lerp(from,end,t);
  if(mode===0)return gTime+hr*(-.32+t*1.43);
  return gTime+hr*(-.22+t*3.21);
}

function stain(seed) {
  // An expanding asymmetric crescent and diffuse fallback debris. This is
  // a display decal on a curved cloud surface; never cut a crater into Jupiter.
  const size=192,c=document.createElement('canvas'),g=c.getContext('2d');
  c.width=c.height=size;
  const rand=random(seed), img=g.createImageData(size,size);
  const gauss=x=>Math.exp(-x*x);
  for(let j=0;j<size;j++)for(let i=0;i<size;i++){
    const x=(i/size-.5)*2, y=(j/size-.5)*2;
    const turbulence=.037*Math.sin(21*x+4*y)+.029*Math.cos(31*y-6*x)+.018*Math.sin(74*x+62*y);
    const a=Math.hypot(x+.14,y+.1);
    const r=Math.hypot(x-.05,y*.93-.02)+turbulence;
    const plume=gauss((a+turbulence)/.31);
    const crescent=gauss((r-.58)/.164)*T.MathUtils.smoothstep(y+x*.51,-.31,.54);
    const diffuse=gauss(r/.675)*.45;
    const strength=Math.min(.98,(plume+crescent+diffuse)*(.82+rand()*.29))*T.MathUtils.smoothstep(1-r,0,.23);
    const k=(i+j*size)*4;
    img.data[k]=22+28*rand()+50*(1-strength);
    img.data[k+1]=17+22*rand()+34*(1-strength);
    img.data[k+2]=19+16*rand()+24*(1-strength);
    img.data[k+3]=255*strength;
  }
  g.putImageData(img,0,0);
  const texture=new T.CanvasTexture(c);texture.colorSpace=T.SRGBColorSpace;
  return texture;
}

function cloudBelt(parent) {
  const scars=[];
  for(const [i,hit] of impacts.entries()){
    const heavy=['G','K','L'].includes(hit.name);
    const width=heavy?.52:.22+(i%4)*.036;
    const height=width*.57;
    const mesh=new T.SphereGeometry(1.0024,34,22,Math.PI/2-width/2,width,3*Math.PI/4-height/2,height);
    const mat=new T.MeshBasicMaterial({map:stain(194+i),transparent:true,depthWrite:false});
    mat.userData.ownedMap=mat.map;
    const patch=new T.Mesh(mesh,mat);
    patch.scale.y=flattening;
    patch.rotation.y=hitAngle-turn*(hit.ms-gTime)/(rotation*hr);
    parent.add(patch);
    scars.push({patch,hit});
  }
  return ms=>{
    for(const {patch,hit} of scars){
      const age=(ms-hit.ms)/hr;
      patch.visible=age>=0;
      patch.material.opacity=(.19+.81*T.MathUtils.smoothstep(age,0,.41))*Math.exp(-Math.max(0,age)/285);
    }
  };
}

function fragmentChain(scene){
  const rng=random(1994), stones=[];
  for(let i=0;i<8;i++){
    const g=new T.IcosahedronGeometry(1,2);
    const a=g.attributes.position;
    for(let n=0;n<a.count;n++){
      const x=a.getX(n),y=a.getY(n),z=a.getZ(n);
      const k=.94+.086*Math.sin(x*7+y*4+i)+.063*Math.cos(z*8-x*3);
      a.setXYZ(n,x*k,y*k*.83,z*k*.75);
    }
    g.computeVertexNormals();
    const piece=new T.Mesh(g,new T.MeshStandardMaterial({color:0xaba097,roughness:1}));
    const size=i===0?.055:.014+rng()*.016;
    piece.scale.setScalar(size);
    piece.rotation.set(rng()*2,rng()*4,rng()*2);
    const halo=glow(piece,0xfec886,4.4,.42);
    scene.add(piece);stones.push({piece,halo,size});
  }
  return (age,normal,north)=>{
    for(const [i,{piece,halo,size}] of stones.entries()){
      const d=-age*1.64+i*.078;
      piece.visible=d>0&&age<0;
      if(!piece.visible)continue;
      piece.position.copy(normal).multiplyScalar(.987+d*.76)
        .addScaledVector(north,-d*.65);
      piece.position.z+=.38*d;
      piece.rotation.y=age*3+i*1.72;
      piece.scale.setScalar(size*(i===0?1:.93));
      halo.material.opacity=.44+.53*Math.exp(-d*4);
    }
  };
}

export function buildEncounter(ui) {
  const globe=ui.mesh('jupiter');
  const stains=cloudBelt(globe), chain=fragmentChain(ui.scene);
  const radial=new T.Vector3(Math.sin(hitAngle),-1,Math.cos(hitAngle)).normalize();
  const north=new T.Vector3(Math.sin(hitAngle),1,Math.cos(hitAngle)).normalize();
  const plume=new T.Group();ui.scene.add(plume);
  const outer=glow(plume,0xff781e,.42,.92);
  const core=glow(plume,0xffedb8,.16,1);
  const marker=new T.Group();ui.scene.add(marker);
  const badge=ui.tag(marker,'G 的暗斑',42);
  const observer=new T.Vector3();
  // Give the ejecta a volume rather than a flat flare. The globe still
  // hides the far side; no trajectories or radiant flux are inferred.
  const puffs=Array.from({length:11},(_,i)=>{
    const fog=glow(plume,i%3===0?0xffda91:0xf29053,.13,.48);
    const angle=turn*i/11;
    const across=new T.Vector3().crossVectors(radial,north);
    return {fog,axis:across.multiplyScalar(Math.cos(angle)).addScaledVector(north,Math.sin(angle))};
  });
  const fill=new T.DirectionalLight(0xbad3ff,.89);fill.position.set(-1,1,-1);ui.scene.add(fill);
  ui.light.position.set(-1.8,1.5,4.5);
  ui.title('彗星撞木星 · 1994');
  ui.photos('看哈勃实拍',[
    ['fragments.jpg','5 月 17 日 · 排成串的彗星碎片','NASA / ESA / H. Weaver & E. Smith (STScI)'],
    ['jupiter-dg.jpg','7 月 18 日 · D 和 G 留在云层里的暗斑','H. Hammel, MIT and NASA'],
  ]);
  let first=true;
  return {
    once:true,
    buttons:['跟着 G','这一周','从地球看'],
    select(i){
      ui.duration=[15,43,18][i];
      ui.time=i===0?.022:i===1?0:.02;
      if(!first)ui.play(!matchMedia('(prefers-reduced-motion: reduce)').matches);
      first=false;
      ui.camera.fov=i===2?3.6:38;
      ui.camera.updateProjectionMatrix();
      if(i===0)ui.frame([-.95,-.52,.55],1.115,[-.38,-.295,.0],false);
      else if(i===1)ui.frame([-.56,-.51,1],1.26,[-.04,-.1,0],false);
      else ui.frame([0,0,1],1.21,[0,0,0],false);
      ui.note('苏梅克–列维 9 号 · 地球收到信号的 UTC 估计时刻。碎片队列、光亮与云斑为示意，并非当年录像。');
    },
    update(t){
      const ms=historyAt(ui.mode,t);
      const latest=impacts.findLast(h=>h.ms<=ms);
      const next=impacts.find(h=>h.ms>ms);
      const near=ui.mode===1?(latest && ms-latest.ms<hr*.2 ? latest : next||latest):impacts[6];
      const age=(ms-near.ms)/hr,rot=turn*(ms-gTime)/(hr*rotation);
      globe.rotation.y=rot;
      stains(ms);chain(age,radial,north);
      const rise=T.MathUtils.clamp(age/.24,0,1);
      const above=Math.sin(rise*Math.PI)*.065;
      observer.copy(ui.camera.position);
      observer.y/=flattening;
      plume.position.copy(radial).multiplyScalar(.998+above);plume.position.y*=flattening;
      plume.visible=age>=0 && rise<1;
      const brightness=(1-rise)**1.85;
      outer.material.depthTest=core.material.depthTest=radial.dot(observer)<1;
      for(const [i,{fog,axis}] of puffs.entries()){
        fog.position.copy(axis).multiplyScalar((.12+(i%3)*.018)*Math.sqrt(rise));
        fog.scale.setScalar(.072+rise*.1);
        fog.material.opacity=(1-rise)*.5;
        fog.material.depthTest=outer.material.depthTest;
      }
      outer.material.opacity=brightness*.96;core.material.opacity=brightness;
      outer.scale.setScalar(.32+.94*above);
      marker.position.set(.714*Math.sin(hitAngle+rot),-.658,.714*Math.cos(hitAngle+rot));
      marker.visible=ms>gTime+hr*.2&&ui.mode!==1&&marker.position.dot(ui.camera.position)>1.025;
      badge.style.color='#ffd4a5';
      let message;
      if(ui.mode===1){
        message=latest?latest.name+' 已落入云层。'+(next?'下一个是 '+next.name+'。':'南半球留下了一串暗斑。'):'彗星早已碎成一长串，第一块正接近木星。';
      }else if(ui.mode===2){
        message=age<.18?'撞击点藏在木星背面。':'木星一转，南半球的暗斑就露出来了。';
      }else{
        message=age<0?'跟着 G 碎片，看它落进木星的云里。':age<.21?'高温气体冲出云顶。':'暗斑留在云层里，跟着木星一起转。';
      }
      ui.result(message,new Date(ms).toISOString().slice(5,16).replace('T',' '));
    }
  };
}
