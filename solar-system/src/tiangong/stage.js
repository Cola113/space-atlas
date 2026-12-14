import * as T from 'three';
import { createHorizon } from './horizon.js';
import { buildTiangong } from './station-model.js';
import { createWindow } from './porthole.js';

const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const rad=T.MathUtils.degToRad,clamp=T.MathUtils.clamp;
const sunrise=new T.Color(0xff7c35),solar=new T.Color(0xfff5df);
const zenith=new T.Color(0x60799d),blueEarth=new T.Color(0x9ecbff);

export function createStage({canvas,invalidate,onError}){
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
  const horizon=createHorizon({scene,renderer,invalidate,onError,compact:compact||renderer.capabilities.maxTextureSize<8192});
  const port=createWindow();
  const key=new T.DirectionalLight(0xfff1d8,3.55);
  const bounce=new T.HemisphereLight(0xb1c3d3,0x84c1ff,.86);
  const edge=new T.DirectionalLight(0x94b7fa,.42);
  const fill=new T.DirectionalLight(0xadcbf6,.36);
  key.castShadow=true;
  const res=compact?1024:2048;
  key.shadow.mapSize.set(res,res);
  Object.assign(key.shadow.camera,{left:-36,right:36,top:36,bottom:-36,near:10,far:145});
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.bias=-.00012;key.shadow.normalBias=.016;key.shadow.radius=1.55;
  edge.position.set(-.64,.34,-.82);
  scene.add(key,key.target,bounce,edge,fill,craft.model);
  const pointer=new T.Vector2(),raycaster=new T.Raycaster();
  const lastSun=V();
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
    windowView=pose.port;
    const a=rad(pose.yaw),b=rad(pose.pitch);
    const dir=V(Math.sin(a)*Math.cos(b),Math.sin(b),Math.cos(a)*Math.cos(b));
    if(windowView){
      camera.position.set(0,0,0);
      camera.fov=aspect<.7?80:67;
      camera.zoom=pose.zoom;
      camera.lookAt(dir.clone().negate());
    }else{
      // Leave room below the lower wing for the timeline, especially when
      // the actions wrap on a short portrait window or a split-screen tablet.
      const stacked=innerWidth<530||(innerWidth<710&&aspect<=.8);
      const padding=stacked?727:innerHeight<480?485:568;
      const fit=Math.max(1,.943/aspect,Math.min(1.47,padding/innerHeight));
      const base=pose.range*fit;
      const distance=clamp(base/Math.sqrt(pose.zoom),39,510);
      camera.fov=41;
      camera.zoom=pose.zoom*distance/base;
      camera.position.copy(dir).multiplyScalar(distance);
      camera.lookAt(0,0,0);
      camera.rotateZ(rad(pose.bank));
    }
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
    fill.position.copy(dir);fill.intensity=.31;
    craft.model.visible=!windowView;
    craft.follow(f.sun);
    if(!windowView){
      if(lastSun.distanceToSquared(f.sun)>1.7e-6) {
        renderer.shadowMap.needsUpdate=true;lastSun.copy(f.sun);
      }
    }
    horizon.update(camera,f);
    renderer.clear(true,true,true);renderer.render(scene,camera);
    if(windowView)port.draw(renderer,f,aspect,Math.sin(a),Math.cos(b));
  }
  function hit(x,y){
    if(windowView)return false;
    pointer.set(x/innerWidth*2-1,1-y/innerHeight*2);
    raycaster.setFromCamera(pointer,camera);
    return raycaster.intersectObject(craft.model,true).length>0;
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
    panelAngles:craft.wings.map(w=>w.rotation.x),
    cameraWorld:camera.matrixWorld.toArray(),fov:camera.getEffectiveFOV(),
  });
  return {draw,hit,snapshot,resize,dispose};
}
