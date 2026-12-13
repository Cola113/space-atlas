import * as THREE from 'three';
import { createBodyGeometry } from '../body-geometry.js';
import { bodyModels } from '../body-models.js';
import { bodyTexturePath } from '../body-textures.js';
import { bodies } from '../data.js';
import { physicalDefinitions } from '../physics/definitions.js';
import { bodyOrientation } from '../physics/orientation.js';
import { createStarfield } from '../starfield.js';
import { createRingSystemGeometry, overviewRingSystemFor } from '../ring-overview.js';
import { createRingSurfaceMaterial } from '../ring-photometry.js';
import { cassiniStateAt } from './cassini-e21.js';
import { toView, behindIce } from './cassini-geometry.js';
import { createIceCurtains } from './cassini-plume.js';
import { createOrbiter } from './cassini-orbiter.js';

const V = THREE.Vector3;

// Use the same catalogue shape construction and maps as the orbital view.
// The mission PCK supplies the ellipsoid axes on which altitude is measured.
function iceMoon(radii, compact) {
  const sphere = new THREE.SphereGeometry(1,compact ? 152 : 240,compact ? 94 : 160);
  const model = bodyModels.enceladus;
  const geometry = createBodyGeometry(model,sphere);
  if (sphere !== geometry) sphere.dispose();
  const material = new THREE.ShaderMaterial({
    uniforms:{ albedo:{value:null}, sun:{value:new V()}, aid:{value:1}, mapped:{value:0} },
    vertexShader:`
      varying vec3 vPoint,vNormal;
      varying vec2 vUv;
      void main(){
        vPoint = (modelMatrix*vec4(position,1.)).xyz;
        vNormal = (vec4(normalMatrix*normal,0.)*viewMatrix).xyz;
        vUv=uv;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      uniform vec3 sun;
      uniform sampler2D albedo;
      uniform float aid, mapped;
      varying vec3 vPoint,vNormal;
      varying vec2 vUv;
      void main(){
        vec3 n=normalize(vNormal);
        vec3 view=normalize(cameraPosition-vPoint);
        float cosine=dot(n,sun);
        float mu=max(dot(n,view),.0001);
        // No atmosphere or invented terrain displacement. The mosaic already
        // carries small-scale relief shading, not a measured height field.
        vec3 base=mix(vec3(.35),texture2D(albedo,vUv).rgb,mapped);
        vec3 broad=texture2D(albedo,vUv,2.0).rgb;
        base=clamp(base+.38*mapped*(base-broad),vec3(.035),vec3(1.3));
        float lit=max(0.,cosine);
        float diffuse=pow(lit,.82)*.84+lit/(mu+lit)*.78;
        vec3 direct=base*diffuse*vec3(1.13,1.21,1.3);
        // An optional cool display lift, independent of the Sun direction.
        float lift=(.004+.155*aid)*(1.-smoothstep(0.,.38,cosine));
        vec3 ambient=base*lift*vec3(.42,.65,1.);
        ambient+=aid*base*vec3(.12,.19,.29)*pow(1.-min(mu,1.),3.);
        vec3 ice=direct+ambient;
        ice=ice/(1.+.58*ice);
        gl_FragColor=vec4(ice,1.);
        #include <colorspace_fragment>
      }`,
    toneMapped:false,
  });
  const moon = new THREE.Mesh(geometry,material);
  const [a,b,c] = radii;
  moon.scale.set(a,c/model.shape[1],b/model.shape[2]);
  return moon;
}

function makeSaturn() {
  const radius = physicalDefinitions.bodies.saturn.radius.semiAxesKm[0];
  const sphere = new THREE.SphereGeometry(1,108,68);
  const geometry = createBodyGeometry(bodyModels.saturn,sphere);
  if (sphere !== geometry) sphere.dispose();
  const globe = new THREE.Mesh(geometry,new THREE.MeshLambertMaterial({color:0xdac49f}));
  globe.scale.setScalar(radius);
  // At the nearly edge-on angle from Enceladus, the existing low-detail
  // single-scattering model is sufficient. Do not pull in the full ring pack.
  const system = overviewRingSystemFor('saturn');
  const ring = new THREE.Mesh(createRingSystemGeometry(system,160),createRingSurfaceMaterial({
    rows:0, scattering:null, phaseG:system.phaseG, lightIntensity:1.8,
  }));
  ring.rotation.x = -Math.PI/2;
  globe.add(ring);
  return { globe, ring };
}

function trackFrom(data) {
  const vertices=[],times=[],directions=[],indices=[],points=[];
  const count=(data.endMs-data.startMs)/1000;
  for (let i=0;i<=count;i++) {
    const state=cassiniStateAt(data,data.startMs+i*1000);
    const point=toView(state.position), delta=toView(state.velocity);
    points.push(point);
    for(const side of [-1,1]) {
      vertices.push(...point.toArray());
      directions.push(...delta.toArray());
      times.push(i,side);
    }
    const a=i*2;
    if(i<count) indices.push(a,a+1,a+2,a+1,a+3,a+2);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geometry.setAttribute('direction',new THREE.Float32BufferAttribute(directions,3));
  geometry.setAttribute('clockSide',new THREE.Float32BufferAttribute(times,2));
  geometry.setIndex(indices);
  const material = new THREE.ShaderMaterial({
    uniforms:{when:{value:0},viewport:{value:new THREE.Vector2()}},
    vertexShader:`
      attribute vec3 direction;
      attribute vec2 clockSide;
      uniform vec2 viewport;
      varying vec2 local;
      void main(){
        vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.);
        vec4 v=projectionMatrix*modelViewMatrix*vec4(direction,0.);
        vec2 slope=(v.xy*p.w-p.xy*v.w)*viewport;
        vec2 side=vec2(-slope.y,slope.x)/max(length(slope),.0001);
        p.xy+=clockSide.y*side*6.2/viewport*p.w;
        gl_Position=p;
        local=clockSide;
      }`,
    fragmentShader:`
      uniform float when;
      varying vec2 local;
      void main(){
        float x=local.x, w=abs(local.y);
        float mark=1.-smoothstep(.0,.15,abs(fract(x/30.+.5)-.5));
        float a=1.-smoothstep(.10,.36,w)+.18*exp(-w*w*3.);
        bool future=x>when;
        if(future) a*=mix(.15,.85,step(.4,fract(x*.35)));
        vec3 line=future ? vec3(.67,.82,.92) : vec3(1.,.68,.30);
        gl_FragColor=vec4(line,min(1.,a*(.79+.15*mark)));
      }`,
    transparent:true,side:THREE.DoubleSide,depthWrite:false,toneMapped:false,
  });
  material.forceSinglePass=true;
  const track=new THREE.Mesh(geometry,material);
  track.renderOrder=4;
  return {track,points};
}

function bodySkyRotation(date) {
  const {prime:x,east:y,north:z}=bodyOrientation('enceladus',date);
  return new THREE.Matrix3().set(x.x,x.y,x.z,z.x,z.y,z.z,-y.x,-y.y,-y.z);
}

export function createEncounter(canvas,data,requestDraw,textureState,signal) {
  const compact=matchMedia('(pointer: coarse)').matches || innerWidth<780 || navigator.deviceMemory<=4;
  const renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'});
  const scene=new THREE.Scene(), skyScene=new THREE.Scene();
  const camera=new THREE.PerspectiveCamera(38,1,.8,75000);
  renderer.autoClear=false;
  const sky=createStarfield(renderer,{surface:true,autoStart:false,onReady:requestDraw});
  const moon=iceMoon(data.radii,compact);
  const {globe,ring}=makeSaturn();
  const {track,points}=trackFrom(data);
  const plumes=createIceCurtains(data.radii,compact);
  const sun=new THREE.DirectionalLight(0xffedd4,3.15);
  skyScene.background=new THREE.Color('#010309');
  skyScene.add(sky.group,globe,sun,new THREE.AmbientLight(0x394969,.08));
  scene.add(moon,track,plumes);
  const orbiter=createOrbiter(scene,signal,requestDraw);
  let disposed=false, lastMap=0, highRequested=false;
  const loader=new THREE.TextureLoader();
  async function iceMap(path,size) {
    try {
      const map=await loader.loadAsync(path);
      if(disposed || signal.aborted || lastMap>=size) {map.dispose();return;}
      map.colorSpace=THREE.SRGBColorSpace;
      map.wrapS=THREE.RepeatWrapping;
      map.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());
      const u=moon.material.uniforms;
      u.albedo.value?.dispose();
      u.albedo.value=map;
      u.mapped.value=1;
      lastMap=size;
      textureState(size);
      requestDraw();
    }catch{
      if(!disposed && !signal.aborted && !lastMap) textureState(-1);
    }
  }
  function loadIce(){
    return iceMap(bodyTexturePath('enceladus'),2);
  }
  void loadIce();
  if (navigator.connection?.saveData) void sky.loadPreview();
  else void sky.loadBackground();
  // Request the planet map and its measured shadow profile only when
  // Saturn enters the frustum. Never mutate the orbit or landing textures.
  let depthMap=null, shadow=null;
  globe.onBeforeRender=()=>{
    globe.onBeforeRender=()=>{};
    void loader.loadAsync(bodyTexturePath('saturn')).then(map=>{
      if(disposed || signal.aborted) {map.dispose();return;}
      map.colorSpace=THREE.SRGBColorSpace;
      globe.material.map=map;
      globe.material.color.setRGB(1,1,1);
      globe.material.needsUpdate=true;
      requestDraw();
    }).catch(()=>{}); // A missing map must not hide the real planetary outline.
    void import('../saturn-ring-shadow.js').then(({createSaturnRingShadowUniforms,patchSaturnRingShadow})=>{
      if(disposed || signal.aborted)return;
      shadow=createSaturnRingShadowUniforms();
      depthMap=shadow.uRingOpticalDepth.value.clone();
      depthMap.needsUpdate=true;
      shadow.uRingOpticalDepth.value=depthMap;
      patchSaturnRingShadow(globe.material,shadow);
      requestDraw();
    }).catch(()=>{}); // The ring geometry still uses the catalogue boundaries.
  };
  let width=1,height=1;
  function resize(w,h,cx,cy){
    width=w; height=h;
    renderer.setPixelRatio(Math.min(devicePixelRatio,compact?1.6:2,Math.sqrt(3600000/(w*h))));
    renderer.setSize(w,h,false);
    camera.aspect=w/h;
    camera.setViewOffset(w,h,w*.5-cx,h*.5-cy,w,h);
    track.material.uniforms.viewport.value.set(w,h);
    plumes.material.uniforms.pixels.value=canvas.height;
  }
  function project(point) {
    const screen=point.clone().project(camera);
    return {x:(screen.x+1)*.5*width,y:(1-screen.y)*.5*height,
      visible:Math.abs(screen.z)<=1 && !behindIce(camera.position,point,data.radii)};
  }
  function pick(x,y) {
    // Hit-test the actual projected, unoccluded trajectory. Work only on
    // pointer interaction, never in the playback loop.
    let result=null, distance=Infinity;
    let a=project(points[0]);
    for (let i=1;i<points.length;i++) {
      const b=project(points[i]);
      if(a.visible && b.visible) {
        const dx=b.x-a.x, dy=b.y-a.y;
        const k=THREE.MathUtils.clamp(((x-a.x)*dx+(y-a.y)*dy)/(dx*dx+dy*dy || 1),0,1);
        const d=Math.hypot(a.x+k*dx-x,a.y+k*dy-y);
        if(d<distance) {
          result={time:data.startMs+Math.round((i-1+k)*1000),distance:d};
          distance=d;
        }
      }
      a=b;
    }
    return result;
  }
  function draw(state,view,aid,showPlume,showPath){
    const date=new Date(state.utcMs);
    const seconds=(state.utcMs-data.startMs)/1000;
    if(view.detail && lastMap===2 && !highRequested && !compact && !navigator.connection?.saveData){
      const high=bodies.find(b=>b.id==='enceladus').high;
      highRequested=true;
      if(high) void iceMap('/solar-system/textures/'+high,4);
    }
    camera.position.copy(view.eye);
    camera.up.copy(view.up);
    camera.lookAt(view.center);
    camera.updateMatrixWorld();
    const atSaturn=toView(state.sun).sub(toView(state.saturn));
    const angularRadius=Math.asin(physicalDefinitions.bodies.sun.radius.value/atSaturn.length());
    ring.material.uniforms.uSunAngularRadius.value=angularRadius;
    if(shadow)shadow.uSunAngularRadius.value=angularRadius;
    sun.position.copy(atSaturn).normalize();
    const light=toView(state.sun).normalize();
    const u=moon.material.uniforms;
    u.sun.value.copy(light);
    u.aid.value=Number(aid);
    const p=plumes.material.uniforms;
    p.sun.value.copy(light);
    p.aid.value=Number(aid);
    p.time.value=seconds;
    const relative=view.mode==='follow' ? 1 : view.mode==='crossing' ? .4 : 0;
    p.motion.value.copy(toView(state.velocity)).multiplyScalar(relative);
    plumes.visible=showPlume;
    track.visible=showPath;
    track.material.uniforms.when.value=seconds;
    const craft=toView(state.position);
    const inView=!behindIce(camera.position,craft,data.radii);
    const pixelsPerKm=height*camera.projectionMatrix.elements[5]*.5/Math.max(1,camera.position.distanceTo(craft));
    const size=view.craftScale ?? Math.min(1.25,Math.min(width,height)*.020/pixelsPerKm);
    const inShadow=behindIce(craft,toView(state.sun),data.radii);
    const hasModel=orbiter.place(state,inView,size,light,!inShadow);
    const rotation=bodySkyRotation(date);
    sky.updateSurface(rotation,.74);
    const saturn=bodyOrientation('saturn',date);
    globe.position.copy(toView(state.saturn));
    globe.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(
      saturn.prime.applyMatrix3(rotation),saturn.north.applyMatrix3(rotation),
      saturn.east.negate().applyMatrix3(rotation)));
    ring.updateWorldMatrix(true,false);
    ring.material.uniforms.uRingCamera.value.copy(ring.worldToLocal(camera.position.clone()));
    ring.material.uniforms.uRingSun.value.copy(sun.position).applyMatrix3(new THREE.Matrix3().setFromMatrix4(ring.matrixWorld).invert()).normalize();
    // Saturn is ~238,000 km away while a close camera can graze the ice.
    // Two nonoverlapping depth ranges keep the nearly edge-on ring from
    // fighting its globe without perturbing any positions or angular sizes.
    camera.near=30000;camera.far=480000;camera.updateProjectionMatrix();
    renderer.render(skyScene,camera);
    renderer.clearDepth();
    camera.near=.8;camera.far=75000;camera.updateProjectionMatrix();
    renderer.render(scene,camera);
    return {...project(craft),hasModel,radius:size*16*pixelsPerKm};
  }
  function dispose(){
    if(disposed)return;
    disposed=true;
    orbiter.dispose();
    sky.dispose();
    moon.material.uniforms.albedo.value?.dispose();
    globe.material.map?.dispose();
    depthMap?.dispose();
    for (const object of [moon,track,globe,ring,plumes,...plumes.children]){
      object.geometry.dispose();
      object.material.dispose();
    }
    renderer.dispose();
    if(!renderer.getContext().isContextLost()) renderer.forceContextLoss();
  }
  return {
    resize,draw,pick,loadIce,dispose,loadCraft:orbiter.load,
    get craftFailed(){return orbiter.failed;},
    get pathVisible(){return track.visible;},
    get saturnMaps(){return Boolean(depthMap && globe.material.map);},
  };
}
