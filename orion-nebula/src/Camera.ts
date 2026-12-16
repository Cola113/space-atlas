import { CatmullRomCurve3, MathUtils, PerspectiveCamera, Vector3 } from 'three';
import { ORION_VIEW_CONE, type OrionShare } from '../../platform/share-state';

export interface Pose { position:number[];target:number[] }
export const CRUISE_DURATION=96;
const positions=[
 [0,0,46],[2,1,39],[1.5,1.4,34],[-2,2.4,39],
 [-4,2,46],[0,-1,41],[3,-.5,48],[1,.8,53],
];
// Keep the closing wide shot near the opening composition so the cloud stays
// prominent on phones as well as desktop; the closed curves preserve velocity.
const targets=[
 [0,0,0],[-1.4,1.5,-3],[-1.7,1.6,-4],[-4,4,-1],
 [-4.8,5,0],[4,-2,0],[1,0,0],[0,0,0],
];
const curve=(points:number[][])=>new CatmullRomCurve3(points.map(p=>new Vector3().fromArray(p)),true,'catmullrom',.25);
const positionCurve=curve(positions),targetCurve=curve(targets);
export function cruiseTime(seconds:number){
 return Number.isFinite(seconds)?((seconds%CRUISE_DURATION)+CRUISE_DURATION)%CRUISE_DURATION:0;
}
export function sampleCruisePose(seconds:number,aspect:number):Pose{
 const t=cruiseTime(seconds)/CRUISE_DURATION;
 const position=positionCurve.getPoint(t),target=targetCurve.getPoint(t);
 const factor=Math.max(1,.85/Math.max(.2,aspect));
 position.sub(target).multiplyScalar(factor).add(target);
 return {position:position.toArray(),target:target.toArray()};
}
export const cruiseCaptions=[
 ['01 / 全景','恒星诞生的云海'],
 ['02 / 中央恒星群','年轻恒星照亮云内空腔'],
 ['02 / 中央恒星群','年轻恒星照亮云内空腔'],
 ['03 / 暗尘埃带','光与暗交汇的边缘'],
 ['03 / 暗尘埃带','光与暗交汇的边缘'],
 ['04 / 发光云壁','温暖光芒中的细丝'],
 ['05 / 外围云带','星光与云气的延伸'],
 ['06 / 全景回望','回望恒星诞生的云海'],
] as const;
export type FreeView = NonNullable<OrionShare['camera']>;
export const wideView: FreeView = {yaw:0,pitch:0,zoom:1,u:.5,v:.5};
export function constrainView(view:FreeView):FreeView{
 const norm=Math.hypot(view.yaw,view.pitch),factor=norm>ORION_VIEW_CONE?ORION_VIEW_CONE/norm:1;
 return {yaw:view.yaw*factor,pitch:view.pitch*factor,zoom:MathUtils.clamp(view.zoom,1,3.5),
  u:MathUtils.clamp(view.u,.12,.88),v:MathUtils.clamp(view.v,.12,.88)};
}

export class NebulaCamera{
 readonly camera=new PerspectiveCamera(48,innerWidth/innerHeight,.03,600);
 private elapsed=0;
 private playing=true;
 private reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
 private free?:FreeView;
 private goal?:FreeView;
 private transition?:{pose:Pose;fov:number;elapsed:number};
 private target=new Vector3();
 constructor(){this.apply(sampleCruisePose(0,this.camera.aspect),48);}
 get cruising(){return this.playing;}
 get time(){return this.elapsed;}
 get shot(){return Math.floor(this.elapsed/CRUISE_DURATION*positions.length);}
 get view(){return this.free?{...this.free}:undefined;}
 get targetPoint(){return this.target;}
 get moving(){return this.playing||Boolean(this.transition||this.goal);}
 pose():Pose{return {position:this.camera.position.toArray(),target:this.target.toArray()};}
 private startTransition(){
  if(!this.reduced)this.transition={pose:this.pose(),fov:this.camera.fov,elapsed:0};
 }
 toggleCruise(){
  this.playing=!this.playing;
  if(this.playing&&this.free){
   this.startTransition();
   this.free=this.goal=undefined;
  }
 }
 restore(seconds:number,playing:boolean,view?:FreeView){
  this.elapsed=cruiseTime(seconds);this.playing=playing;
  this.free=view&&!playing?constrainView(view):undefined;
  this.goal=this.transition=undefined;
  this.update(0);
 }
 resize(width:number,height:number){
  this.camera.aspect=width/height;
  this.camera.updateProjectionMatrix();
  this.update(0);
 }
 private takeOver(){
  this.playing=false;
  if(this.free)return;
  this.startTransition();
  const d=this.camera.position.clone().sub(this.target);
  const baseline=44*Math.max(1,.85/Math.max(.2,this.camera.aspect));
  this.free=constrainView({yaw:Math.atan2(d.x,d.z),pitch:Math.atan2(d.y,Math.hypot(d.x,d.z)),
   zoom:baseline/d.length(),u:.5+this.target.x/32,v:.5+this.target.y/32});
 }
 drag(dx:number,dy:number){
  this.takeOver();
  const view=this.goal??this.free!;
  this.setGoal({...view,yaw:view.yaw-dx*.0036,pitch:view.pitch+dy*.0036});
 }
 zoom(factor:number){
  this.takeOver();
  const view=this.goal??this.free!;
  this.setGoal({...view,zoom:view.zoom*factor});
 }
 focus(view:FreeView){
  this.takeOver();
  this.setGoal(view);
 }
 private setGoal(view:FreeView){
  this.goal=constrainView(view);
  if(this.reduced){this.free=this.goal;this.goal=undefined;this.update(0);}
 }
 update(dt:number){
  if(this.playing)this.elapsed=cruiseTime(this.elapsed+Math.max(0,Math.min(.07,dt))*(this.reduced?.4:1));
  if(this.goal&&this.free){
   const next={...this.free}, blend=1-Math.exp(-dt*9);
   let remaining=0;
   for(const key of Object.keys(next) as (keyof FreeView)[]){
    next[key]=MathUtils.lerp(next[key],this.goal[key],blend);
    remaining=Math.max(remaining,Math.abs(this.goal[key]-next[key]));
   }
   this.free=remaining>.00025?next:this.goal;
   if(remaining<=.00025)this.goal=undefined;
  }
  if(!this.free){
   this.apply(sampleCruisePose(this.elapsed,this.camera.aspect),48,dt);
   return;
  }
  const {yaw,pitch,zoom,u,v}=this.free;
  const depth=44*Math.max(1,.85/Math.max(.2,this.camera.aspect));
  const at=new Vector3((u-.5)*32,(v-.5)*32,0);
  const eye=new Vector3(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch))
   .multiplyScalar(depth).add(at);
  const fov=MathUtils.radToDeg(2*Math.atan(Math.tan(MathUtils.degToRad(24))/zoom));
  this.apply({position:eye.toArray(),target:at.toArray()},fov,dt);
 }
 private apply(pose:Pose,fov:number,dt=0){
  this.camera.position.fromArray(pose.position);this.target.fromArray(pose.target);
  if(this.transition){
   this.transition.elapsed+=dt;
   const t=Math.min(1,this.transition.elapsed/.52),mix=t*t*(3-2*t);
   this.camera.position.lerp(new Vector3().fromArray(this.transition.pose.position),1-mix);
   this.target.lerp(new Vector3().fromArray(this.transition.pose.target),1-mix);
   fov=MathUtils.lerp(this.transition.fov,fov,mix);
   if(t===1)this.transition=undefined;
  }
  this.camera.fov=fov;this.camera.updateProjectionMatrix();
  this.camera.lookAt(this.target);this.camera.updateMatrixWorld();
 }
}
