import * as T from 'three';
import { turbulence } from './volumes.js';
import { jovianSky } from './jovian-sky.js';
import { jovianPlume } from './jovian-plume.js';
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

// Non-linear playback makes the few minutes of the plume as easy to
// inspect as the following hour. The displayed clock is always UTC.
const closeKeys=[[0,-165],[.22,-14],[.28,0],[.342,32],[.53,360],[.701,675],[.86,1130],[1,6420]];
const earthKeys=[[0,-135],[.26,360],[.42,720],[.62,1550],[1,6420]];
const weekKeys=[[0,from],...impacts.flatMap((h,i)=>{
  const x=(i+.5)/impacts.length;
  return [[x-.010,h.ms-180000],[x,h.ms],[x+.017,h.ms+735000]];
}),[1,end]];
function interpolate(keys,t){
  const i=keys.findIndex(([e])=>e>=t);
  if(i===0)return keys[0][1];
  if(i<0)return keys.at(-1)[1];
  const [x,a]=keys[i-1],[y,b]=keys[i];
  return T.MathUtils.lerp(a,b,(t-x)/(y-x));
}

export function historyAt(mode,t){
  if(mode===1)return interpolate(weekKeys,t);
  return gTime+1000*interpolate(mode===0?closeKeys:earthKeys,t);
}

const sites=impacts.map(({name,ms},i)=>{
  const angle=hitAngle-turn*(ms-gTime)/(rotation*hr);
  const scale=['G','K','L'].includes(name)?.096:name==='D'?.024:.025+(i%4)*.008;
  return new T.Vector4(Math.sin(angle)*Math.SQRT1_2,-Math.SQRT1_2,Math.cos(angle)*Math.SQRT1_2,scale);
});

// An orthonormal tangent frame on an oblate globe. The plume root and
// cloud scar stay glued to the same point even when rotating and scrubbing.
function placeSite(anchor,index) {
  const {x,y,z}=sites[index];
  const up=new T.Vector3(x,y/flattening,z).normalize();
  const south=new T.Vector3(-x,y*flattening,-z).normalize();
  const side=south.clone().cross(up).normalize();
  anchor.position.set(x,y*flattening,z);
  anchor.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(south,up,side));
}

const markers=[
  [['飞近',.04],['入云',.322],['升腾',.53],['落回',.701],['暗斑',1]],
  [['A',.037],['G',.337],['K',.437],['Q₁',.687],['W',1]],
  [['背面',.015],['云顶',.26],['转出',.47],['天亮',.65],['痕迹',1]],
];

export function buildEncounter(ui) {
  const world=new T.Group(),anchor=new T.Group();
  world.add(anchor);ui.scene.add(world);
  const noise=turbulence(19940718);
  const sky=jovianSky(ui,noise,world,flattening,sites);
  const plume=jovianPlume(anchor,noise);
  const fill=new T.DirectionalLight(0x91bbff,1.18);
  fill.position.set(-2,-1,2);ui.scene.add(fill);
  ui.light.position.set(1.35,1.78,-.6);
  ui.fullBleed(true);
  ui.title('彗星撞木星 · 1994');
  ui.photos('看哈勃实拍',[
    ['fragments.jpg','5 月 17 日 · 排成串的彗星碎片','NASA / ESA / H. Weaver & E. Smith (STScI)'],
    ['g-hst.jpg','从右下向左上看，羽流落回，暗斑留下。','R. Evans, J. Trauger, H. Hammel, HST Comet Science Team / NASA'],
    ['jupiter-dg.jpg','7 月 18 日 · D 和 G 留在云层里的暗斑','H. Hammel, MIT and NASA'],
  ]);
  let first=true;
  return {
    once:true,
    buttons:['云顶近看','这一周','从地球看'],
    select(i){
      ui.duration=[23,54,21][i];
      ui.time=i===0?.025:i===1?.021:.26;
      if(!first)ui.play(!matchMedia('(prefers-reduced-motion: reduce)').matches);
      first=false;
      ui.camera.fov=i===2?3.6:38;
      ui.camera.updateProjectionMatrix();
      ui.controls.maxPolarAngle=i===0?1.536:Math.PI;
      ui.minimumDistance=i===0?.232:.3;
      ui.checkpoints(markers[i]);
      if(i===0){
        // Keep the camera in G's own frame. No scripted orbit overrides
        // a drag, even during time jumps or playback.
        placeSite(anchor,6);
        world.quaternion.copy(anchor.quaternion).invert();
        world.position.copy(anchor.position).applyQuaternion(world.quaternion).negate();
        ui.frame([.15,.355,1],.153,[.011,.016,0],false);
      }else{
        world.position.set(0,0,0);world.quaternion.identity();
        if(i===1)ui.frame([-.52,-.58,1],ui.aspect<1?1.14:1.58,[0,-.23,0],false);
        else ui.frame([0,0,1],ui.aspect<1?.49:.64,[-.55,-.735,0],false);
      }
      ui.note(i===0?'G 碎片 · 7 月 18 日 · 地球接收时间 UTC（估计）。碎片放大，暗部提亮，云层和羽流为模拟。':
        i===1?'苏梅克–列维 9 号 · 20 次有记录的估计时刻，地球接收时间 UTC。撞击前后放慢。':
        '7 月 18 日 · 地球接收时间 UTC（估计）。可对照哈勃影像，云层和暗斑为重建。');
    },
    update(t){
      const ms=historyAt(ui.mode,t);
      const latest=impacts.findLastIndex(h=>h.ms<=ms);
      const next=impacts[latest+1];
      const index=ui.mode!==1?6:latest>=0 && ms-impacts[latest].ms<1520000?
        latest:Math.min(latest+1,impacts.length-1);
      const age=(ms-impacts[index].ms)*.001;
      const angle=turn*(ms-gTime)/(hr*rotation);
      if(ui.mode!==0){
        world.rotation.set(0,angle,0);
        placeSite(anchor,index);
      }
      for(const [i,h] of impacts.entries())sky.ages[i]=(ms-h.ms)*.001;
      const {rise,bright}=plume(age,ui.mode===0);
      sky.update(ui.mode===0,angle,index,bright,rise);
      let message;
      if(ui.mode===1){
        message=latest>=0?impacts[latest].name+' 已落入云层。'+(next?'下一个是 '+next.name+'。':'南半球留下了一串暗斑。'):
          '碎片先后抵达，木星一直在自转。';
      }else if(ui.mode===2){
        message=age<55?'撞击点藏在木星背面。':age<670?'地球上先看见越过边缘的羽流。':
          age<1450?'撞击点转过边缘，还没有天亮。':'天亮了。暗斑和弯弯的外环露了出来。';
      }else{
        message=age<0?'G 碎片正斜着冲向木星南半球。':age<90?'碎片没入云层，高温气体向上喷出。':
          age<470?'羽流越升越高，顶端被阳光照亮。':age<1080?'物质落回云顶，向南铺开。':'暗斑留在大气里，外环内径约等于地球直径。';
      }
      const stamp=new Date(ms).toISOString();
      ui.result(message,ui.mode===1?stamp.slice(5,16).replace('T',' '):stamp.slice(11,19));
    }
  };
}
