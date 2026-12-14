import * as T from 'three';
import { createHorizon } from './horizon.js';
import { buildTiangong } from './station-model.js';
import { createWindow } from './porthole.js';
import { classifyHull } from './director.js';

const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const rad=T.MathUtils.degToRad,clamp=T.MathUtils.clamp;
const sunrise=new T.Color(0xff7c35),solar=new T.Color(0xfff5df);
const zenith=new T.Color(0x60799d),blueEarth=new T.Color(0x9ecbff);

export function createStage({canvas,invalidate,onError,earthImages}){
  const compact=Math.min(innerWidth,innerHeight)<640;
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'});
  renderer.autoClear=false;
  renderer.outputColorSpace=T.SRGBColorSpace;
  renderer.toneMapping=T.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.10;
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFShadowMap;
  renderer.shadowMap.autoUpdate=false;
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(42,1,.1,1200);
  const craft=buildTiangong();
  const horizon=createHorizon({scene,renderer,invalidate,onError,earthImages,compact:compact||renderer.capabilities.maxTextureSize<8192});
  const port=createWindow();
  const key=new T.DirectionalLight(0xfff1d8,3.55);
  const bounce=new T.HemisphereLight(0xb1c3d3,0x84c1ff,.86);
  const edge=new T.DirectionalLight(0x94b7fa,.42);
  const fill=new T.DirectionalLight(0xadcbf6,.36);
  const reflected=new T.DirectionalLight(0xff924d,0);
  reflected.position.set(-.73,.37,.56);
  key.castShadow=true;
  const res=compact?1024:2048;
  key.shadow.mapSize.set(res,res);
  Object.assign(key.shadow.camera,{left:-36,right:36,top:36,bottom:-36,near:10,far:145});
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.bias=-.00012;key.shadow.normalBias=.016;key.shadow.radius=1.55;
  edge.position.set(-.64,.34,-.82);
  scene.add(key,key.target,bounce,edge,fill,reflected,craft.model);
  const pointer=new T.Vector2(),raycaster=new T.Raycaster();
  const lastSun=V(),equipmentTarget=new T.Sphere(),slot=V();
  let equipment=null;
  let lastArm=-1,lastCargo=-1,inside=0;
  let aspect=1,windowView=false;
  function resize(){
    aspect=innerWidth/innerHeight;
    const cap=Math.min(compact?1.75:1.65,Math.sqrt(2750000/(innerWidth*innerHeight)));
    renderer.setPixelRatio(Math.min(devicePixelRatio,cap));
    renderer.setSize(innerWidth,innerHeight,false);
    camera.aspect=aspect;
  }
  resize();
  function draw(f,pose){
    inside=pose.mix??(pose.port?1:0);
    windowView=inside>=.999;
    const a=rad(pose.yaw),b=rad(pose.pitch);
    const dir=V(Math.sin(a)*Math.cos(b),Math.sin(b),Math.cos(a)*Math.cos(b));
    const target=V(...(pose.target??[0,0,0]));
    // Leave space below the lower wing for the timeline on narrow displays.
    const stacked=innerWidth<530||(innerWidth<710&&aspect<=.8);
    const padding=stacked?727:innerHeight<480?485:568;
    const fit=Math.max(1,.943/aspect,Math.min(1.47,padding/innerHeight));
    const base=pose.range*fit;
    const floor=39-33*(pose.focus||0);
    const distance=clamp(base/Math.sqrt(pose.zoom),floor,510);
    camera.fov=pose.fov??(windowView?(aspect<.7?80:67):41);
    camera.zoom=pose.zoom*distance/base;
    camera.position.copy(dir).multiplyScalar(distance).add(target);
    camera.lookAt(target);
    camera.rotateZ(rad(pose.bank||0));
    // Shift the observer transversely, not the sky texture. Every ground
    // pixel stays fixed through the matched two-view city transition.
    const halfHeight=distance*Math.tan(rad(camera.fov*.5))/camera.zoom;
    camera.translateX(-(pose.offsetX||0)*halfHeight*aspect);
    camera.translateY((inside*2.35-(pose.offsetY||0))*halfHeight);
    camera.updateProjectionMatrix();camera.updateMatrixWorld();
    // Reflected blue light fades near the ground terminator. In darkness a
    // deliberately low exhibition fill preserves the silhouette for viewing.
    const light=T.MathUtils.smoothstep(f.sun.y,-.19,.41);
    const clear=T.MathUtils.smoothstep(f.altitude,-.12,4.15);
    key.color.copy(sunrise).lerp(solar,clear);
    key.position.copy(f.sun).multiplyScalar(76);
    key.intensity=f.visible*(2.75+clear*.97);
    bounce.color.copy(zenith);bounce.groundColor.copy(blueEarth);
    bounce.intensity=.47+light*.76;
    edge.intensity=.53-.12*f.visible;
    fill.position.copy(dir);fill.intensity=.31+(pose.focus||0)*.62;
    // Artistic visibility fill: light scattered by the sunlit limb, not
    // another Sun. Varies continuously over the actual photosphere crossing.
    const grazing=f.visible*(1-T.MathUtils.smoothstep(f.altitude,1.2,8));
    reflected.intensity=grazing*.61;
    edge.intensity+=.19*grazing;
    if(f.sun.z>.67&&f.sun.y<0)fill.intensity+=.62*f.visible;
    craft.model.visible=!windowView;
    craft.follow(f.sun);
    // An open mechanism has a real gap. Treat that gap as part of the
    // exhibit, not as a click on a distant solar wing seen through it.
    equipment=pose.focus===1?pose.equipment:null;
    if(equipment)equipmentTarget.set(target,equipment==='wentian'?1.91:1.52);
    const arm=pose.arm||0,cargo=pose.cargo||0;
    craft.present(arm,cargo);
    if(!windowView&&(lastSun.distanceToSquared(f.sun)>1.7e-6||arm!==lastArm||cargo!==lastCargo)){
      renderer.shadowMap.needsUpdate=true;lastSun.copy(f.sun);
      lastArm=arm;lastCargo=cargo;
    }
    horizon.update(camera,f);
    renderer.clear(true,true,true);renderer.render(scene,camera);
    if(inside>.25)port.draw(renderer,f,aspect,Math.sin(a),Math.cos(b),(inside-.25)/.75);
  }
  function pick(x,y){
    if(inside>.02)return null;
    pointer.set(x/innerWidth*2-1,1-y/innerHeight*2);
    raycaster.setFromCamera(pointer,camera);
    const [hit]=raycaster.intersectObject(craft.model,true);
    if(equipment&&raycaster.ray.intersectSphere(equipmentTarget,slot)&&
        (!hit||slot.distanceTo(camera.position)<hit.distance))return equipment;
    if(!hit)return null;
    let group=hit.object;
    while(group.parent&&group.parent!==craft.model)group=group.parent;
    const index=craft.wings.indexOf(group);
    if(index!==-1)return 'wing-'+index;
    if(group.name.startsWith('Wentian'))return 'wentian';
    if(group.name.startsWith('Mengtian'))return 'mengtian';
    return classifyHull(hit.point);
  }
  function hit(x,y,touch=false){
    const direct=pick(x,y);
    if(!touch||direct)return direct;
    for(const [dx,dy] of [[0,9],[0,-9],[10,0],[-10,0],[8,-8],[-8,8],[8,8],[-8,-8]]){
      const part=pick(x+dx,y+dy);
      if(part)return part;
    }
    return null;
  }
  let closed=false;
  function dispose(lost=false){
    if(closed)return;
    closed=true;
    key.shadow.dispose();craft.dispose();horizon.dispose();port.dispose();
    renderer.dispose();
    if(!lost)renderer.forceContextLoss();
  }
  const snapshot=()=>({
    triangles:craft.triangles,meshes:craft.draws,maps:horizon.status(),stars:horizon.starCount(),
    panelAngles:craft.wings.map(w=>w.rotation.x),panelRoll:craft.wings.map(w=>w.rotation.z),
    inside,arm:lastArm,cargo:lastCargo,
    cameraWorld:camera.matrixWorld.toArray(),fov:camera.getEffectiveFOV(),
  });
  return {draw,hit,snapshot,resize,dispose,readyToPlay:horizon.readyToPlay};
}
