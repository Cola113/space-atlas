// All bookmarks share the same physical orbit. Only the viewpoint and the
// educational hand-controlled mechanisms are animated in this module.
import { PASS } from './orbit.js';

export const marks=Object.freeze({ocean:PASS.ocean,city:PASS.city,dawn:PASS.firstLight-1800});
const base={yaw:0,pitch:30,range:90,zoom:1,bank:0,fov:41,port:false,mix:0,
  arm:0,cargo:0,focus:0,target:[0,0,0],offsetX:0,offsetY:0};

export function presets(name,aspect){
  const narrow=aspect<1.24;
  const port={...base,mix:1,port:true,fov:aspect<.7?80:67};
  if(name==='dawn')return {
    exterior:narrow ? {...base,yaw:6.9,pitch:25,range:98,bank:-13} :
      {...base,yaw:-10,pitch:21,range:122,bank:-17},
    interior:{...port,yaw:8.4,pitch:29},
  };
  if(name==='city'){
    // Identical sightline and lens. The station moves across this line of
    // sight; the coast does not slide under the window or jump to another time.
    const coast={...base,range:narrow?73:83,fov:aspect<.7?80:67,yaw:narrow?22:-14,pitch:narrow?71:69,offsetX:narrow?-.12:.33,offsetY:narrow ? .39 : .27};
    return {exterior:coast,interior:{...coast,port:true,mix:1}};
  }
  return {
    exterior:narrow ? {...base,yaw:21,pitch:28,range:94,bank:-22} :
      {...base,yaw:28,pitch:26,range:84,bank:-11},
    interior:{...port,yaw:6,pitch:42},
  };
}

const make=(title,caption,target,range,yaw,pitch,extra={})=>({
  title,caption,pose:{...base,target,range,yaw,pitch,focus:1,...extra},
});
export const parts={
  wentian:make('问天 · 小机械臂','抬起手臂，抓取舱外设备',[5.95,2.97,-.83],9.8,193,19,{arm:1,bank:-4,equipment:'wentian'}),
  mengtian:make('梦天 · 货物气闸舱','把实验设备送出舱外',[-11.95,2.55,-.07],8.35,144,20,{cargo:1,bank:2,equipment:'mengtian'}),
  tianhe:make('天和 · 核心舱','航天员在这里生活，也从这里管理空间站',[0,.36,6.3],20.8,66,28,{bank:-11}),
  crew:make('神舟 · 载人飞船','搭载航天员往返地球',[0,0,-6.6],21,-124,25,{bank:11}),
  cargo:make('天舟 · 货运飞船','为天宫运来食物和实验器材',[0,0,19.6],21.8,49,27,{bank:-9}),
  'wing-0':make('梦天 · 柔性太阳翼','跟着太阳转动，给空间站供电',[-18,0,0],63,-46,40,{bank:-19}),
  'wing-1':make('问天 · 柔性太阳翼','跟着太阳转动，给空间站供电',[18,0,0],63,46,40,{bank:19}),
  'wing-2':make('天和 · 太阳翼','跟着太阳转动，给核心舱供电',[0,0,5.31],33,22,43,{bank:-13}),
  'wing-3':make('天舟 · 太阳翼','把阳光转换成电能',[0,0,23.42],21,-16,30,{bank:14}),
  'wing-4':make('神舟 · 太阳翼','把阳光转换成电能',[0,0,-8.56],21,155,33,{bank:12}),
};

export function partPose(id,aspect){
  const p={...parts[id].pose};
  if((id==='wing-0'||id==='wing-1')&&aspect<1.05){
    const side=id==='wing-0'?-1:1;
    Object.assign(p,{target:[side*19.22,0,0],range:53,yaw:side*11,bank:side*10,pitch:52});
  }
  return p;
}

export function classifyHull({x,y,z}){
  if(Math.abs(x)<1.74&&z> -1.79&&z<2.65)return 'window';
  if(Math.abs(x)>1.66&&Math.abs(z)<=2.58)return x>0?'wentian':'mengtian';
  if(z>=14.45)return 'cargo';
  if(z< -1.98)return 'crew';
  if(Math.abs(x)>1.15&&Math.abs(y)<.67&&z>4.35&&z<5.84)return 'window';
  return 'tianhe';
}

export const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const smooth=t=>t*t*(3-2*t);
export function interpolatePose(from,to,raw,partMove=false){
  const t=smooth(clamp(partMove?raw/.58:raw,0,1));
  const mix=(a,b,u=t)=>a+(b-a)*u;
  const phase=smooth(clamp(partMove?(raw-.32)/.68:raw,0,1));
  const yawDelta=((to.yaw-from.yaw)%360+540)%360-180;
  const pose={...to,yaw:from.yaw+yawDelta*t,target:to.target.map((v,i)=>mix(from.target[i],v))};
  for(const k of ['pitch','bank','zoom','range','fov','mix','focus','offsetX','offsetY'])pose[k]=mix(from[k],to[k]);
  for(const k of ['arm','cargo'])pose[k]=mix(from[k],to[k],to[k]>from[k]?phase:t);
  return pose;
}

// Full-width swipes span exactly one minute around first light. A drag is
// continuous in time even on a 320-pixel phone; the rest of the orbit still
// has its own accurate millisecond range, restored by the same speed control.
export function handTime(from,dx,width){
  const distance=Math.abs(dx)*(PASS.dawnEnd-PASS.dawnStart)/Math.min(800,width);
  return clamp(from+Math.sign(dx)*Math.round(distance),PASS.dawnStart,PASS.dawnEnd);
}
