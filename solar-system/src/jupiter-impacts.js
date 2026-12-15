import * as T from 'three';
import { shapeSurfaceNormal, shapeSurfacePoint } from './body-geometry.js';
import { fieldGLSL, turbulence } from './frontier/volumes.js';
import { jovianPlume } from './frontier/jovian-plume.js';

// The same physical *sequence* as the archive lens, but not a dated ephemeris.
// These are illustrative activity seconds. Never schedule on the selected UTC
// date: an artificial impact on a real date would look like a prediction.
const duration=21;
const contact=5;
const beats=[[0,-165],[contact,0],[5.85,20],[6.75,114],[8.4,420],[10.35,850],[12.2,1500],[duration,12000]];
const labels={
  approach:'彗星飞近', flash:'撞入云层', plume:'羽流升起', rain:'碎屑落回', scar:'云顶暗斑'
};

export function impactPhase(age) {
  if(age<0 || age>=duration)return null;
  const stage=age<contact?'approach':age<6.55?'flash':age<8.8?'plume':age<11.4?'rain':'scar';
  let i=1;
  while(age>beats[i][0])i++;
  const [a,u]=beats[i-1], [b,v]=beats[i];
  return {stage, label:labels[stage], seconds:u+(v-u)*(age-a)/(b-a)};
}

// No wall clocks or timers: pause, activity speed, tab suspension, dialogs and
// the main display's ephemeris gate therefore behave like the other phenomena.
export function createImpactClock(random=Math.random) {
  let age=null, count=0, wasFocused=false, nextSoon=false;
  return {
    step({enabled,visible,focused,moving,dt,rate}) {
      if(!enabled){age=null;wasFocused=nextSoon=false;return null}
      if(!focused)wasFocused=false;
      if(!visible || !moving)return age===null?null:impactPhase(age);
      // A settled portrait gets a brief calm beat before its encounter. No camera
      // or time jump when the visitor discovers Jupiter during an overview event.
      if(age===null || (focused&&!wasFocused&&age<0))
        age=focused?-4.2-random()*2.2:-5.5-random()*4.;
      if(focused&&!wasFocused)nextSoon=age>=contact;
      wasFocused=focused;
      const previous=age;
      age+=Math.max(0,dt)*rate;
      if(previous<0&&age>=0)count++;
      if(age>=duration){
        age=nextSoon&&focused?-3.5-random()*2.5:-32-random()*18;
        nextSoon=false;
      }
      return impactPhase(age);
    },
    snapshot() {return {count,age,stage:age===null?null:impactPhase(age)?.stage??null}}
  };
}

// Curved, transparent cloud layer. Soot opacity preserves Jupiter's normal
// weather shader underneath; hot entry glow fades before the dark-brown
// crescent ejecta blanket shears along Jupiter's zonal cloud bands.
// Not a hole in solid terrain. The asymmetric crescent is an illustration.
const stain=fieldGLSL+`
  varying vec2 vSite;
  uniform float uTime,uFall,uFlash,uOpacity,uDay,uSeed;
  uniform vec2 uZonal;
  void main(){
    vec2 q=vSite;
    float shear=smoothstep(420.,11200.,uTime);
    // Shear strictly along Jupiter's east-west zonal jet streams.
    vec2 zAxis=length(uZonal)>.001?normalize(uZonal):vec2(1.,0.);
    vec2 mAxis=vec2(-zAxis.y,zAxis.x);
    float mer=dot(q,mAxis);
    q+=zAxis*(.34*mer+.12*sin(mer*4.4))*shear;
    vec3 axis=vec3(q*5.2,uSeed);
    float wind=fbm(axis+vec3(shear*1.1,.0,0.));
    float curl=fbm(vec3(q*12.5,uSeed+wind*2.6));
    float grit=fog3(axis*9.1);
    q+=(vec2(wind,curl)-.5)*(.13+.22*shear);
    float r=length(q*vec2(.95,1.06));
    float spread=smoothstep(28.,998.,uTime);
    float radius=.14+.74*spread;
    float fan=smoothstep(-.62,.88,q.x-.18*q.y);
    float core=bell(r,.30)*1.55+bell(length(q-vec2(.21,0.)),.68)*.70;
    float crescent=bell(r-radius,.13+.08*spread)+.34*bell(r-1.15*radius,.24);
    float ripples=.11*bell(r-.46*radius,.055);
    float soot=core+spread*(crescent*(.08+1.52*fan)+ripples);
    soot*=smoothstep(65.,560.,uTime)*(.52+.56*wind+.32*curl+.24*grit);
    float shade=soot*1.28+uFall*.58*bell(length(q-vec2(.27,.11)),.36);
    float opacity=1.-exp(-shade);
    // Soft turbulent thermal glow near the impact core without a sharp shock ring.
    float flare=(bell(r,.58)*.75+1.75*bell(r,.20))*uFlash*(.42+1.05*curl);
    float reheat=bell(length(q-vec2(.24,.06)),.42)*bell(uTime-610.,210.)*.18*(.5+curl);
    vec3 ember=mix(vec3(.72,.14,.018),vec3(1.55,1.08,.56),smoothstep(.02,1.35,flare));
    // Hubble SL9-like warm dark sepia core with translucent burnt-umber outer soot.
    float dense=clamp(core*.65,0.,1.);
    vec3 sootCol=mix(vec3(.115,.068,.042),vec3(.042,.024,.018),dense);
    vec3 ash=sootCol*(.06+.94*uDay);
    float light=1.-exp(-flare-reheat);
    float alpha=opacity*(1.-light)+light;
    alpha*=(1.-smoothstep(1.36,1.92,r))*uOpacity;
    if(alpha<.001)discard;
    gl_FragColor=vec4(mix(ash,ember,clamp(light/max(alpha,.001),0.,1.)),alpha);
    #include <colorspace_fragment>
  }
`;

function cloudStain(body,frame,noise) {
  const geo=new T.PlaneGeometry(.40,.40,40,40);
  const u={
    uNoise:{value:noise},uTime:{value:0},uFall:{value:0},uFlash:{value:0},
    uOpacity:{value:1},uDay:{value:1},uSeed:{value:0},
    uZonal:{value:new T.Vector2(1,0)},
    uOrigin:{value:frame.position},uTangent:{value:new T.Vector3()},
    uCross:{value:new T.Vector3()},uShape:{value:new T.Vector3(...(body.shape||[1,1,1]))}
  };
  const mat=new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,uniforms:u,
    vertexShader:`
      uniform vec3 uOrigin,uTangent,uCross,uShape;
      varying vec2 vSite;
      void main() {
        vec3 p=uOrigin+uTangent*position.x+uCross*position.y;
        p*=1.0013/length(p/uShape);
        vSite=position.xy/.088;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }
    `,
    fragmentShader:stain
  });
  mat.forceSinglePass=true;
  const cloud=new T.Mesh(geo,mat);
  cloud.frustumCulled=false;
  cloud.renderOrder=2;
  cloud.visible=false;
  body.mesh.add(cloud);
  const east=new T.Vector3(), normal=new T.Vector3();
  return {
    cloud,
    setSite(seed) {
      u.uTangent.value.set(1,0,0).applyQuaternion(frame.quaternion);
      u.uCross.value.set(0,0,1).applyQuaternion(frame.quaternion);
      normal.set(0,1,0).applyQuaternion(frame.quaternion);
      // Local Jupiter spin axis is +Y; cross(up, normal) points eastward along belts.
      east.set(0,1,0).cross(normal);
      if(east.lengthSq()<1e-5)east.copy(u.uTangent.value);
      east.normalize();
      u.uZonal.value.set(east.dot(u.uTangent.value),east.dot(u.uCross.value));
      u.uSeed.value=seed;
    },
    update(seconds,age,day,{rise,bright}) {
      cloud.visible=seconds>-7;
      if(!cloud.visible)return;
      u.uTime.value=seconds;
      u.uFall.value=rise;
      u.uFlash.value=bright;
      u.uDay.value=day;
      u.uOpacity.value=1-T.MathUtils.smoothstep(age,14,duration);
    }
  };
}

// Define a flight direction only once. It is *not* screen-locked on drag.
// Before entry the plume frame is inertial relative to Jupiter's centre;
// after entry it co-rotates with the actual oblate cloud deck.
export function placeImpact(body,frame,attitude,ray,along) {
  const inverse=attitude.clone().invert();
  frame.position.copy(ray).applyQuaternion(inverse);
  shapeSurfacePoint(body,frame.position);
  const normal=shapeSurfaceNormal(body,frame.position.clone());
  const tangent=along.clone().applyQuaternion(inverse).projectOnPlane(normal).normalize();
  const across=new T.Vector3().crossVectors(tangent,normal).normalize();
  frame.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(tangent,normal,across));
}

function choosePath(body,camera,bounds,random) {
  const view=camera.position.clone().sub(body.root.position);
  const distance=view.length()/body.radius;
  view.normalize();
  // Prefer the sunlit approaching (morning) limb so Jupiter's prograde spin
  // carries the plume and brown cloud scar across the lit disc instead of
  // diving immediately across the evening terminator into darkness.
  const east=new T.Vector3(0,1,0).applyQuaternion(body.displayOrientation).cross(view);
  if(east.lengthSq()<.001)east.set(1,0,0).applyQuaternion(camera.quaternion).projectOnPlane(view);
  east.normalize();
  const north=new T.Vector3().crossVectors(view,east).normalize();
  const sunPlane=body.sunDirection.clone().projectOnPlane(view);
  const sunWest=sunPlane.lengthSq()>.001 && sunPlane.dot(east)<=.2;
  const latSign=random()<.72?-1:1;
  const angle=latSign*(bounds.focused?.22+.36*random():.30+.54*random());
  const horiz=sunWest?-1:Math.sign(sunPlane.dot(east))||-1;
  const along=east.clone().multiplyScalar(horiz*Math.cos(angle)).addScaledVector(north,Math.sin(angle));
  // The portrait overview's introduction occupies the left of the stage.
  // Enter through the open sky above the right, never under those buttons.
  if(bounds.narrowOverview)
    along.set(.44+random()*.29,1,0).normalize().applyQuaternion(camera.quaternion).projectOnPlane(view).normalize();
  const beta=(bounds.focused?.48+.20*random():.34+.20*random())*Math.acos(Math.min(1,1/distance));
  const ray=view.clone().multiplyScalar(Math.cos(beta)).addScaledVector(along,Math.sin(beta)).normalize();
  // Solve the perspective projection of the start point. Keep overview travel
  // restrained around Jupiter rather than spanning across inner planet orbits.
  const {x,y,radius}=bounds;
  const {left,right,top,bottom}=bounds.safeArea();
  const across=along.clone().applyQuaternion(camera.quaternion.clone().invert());
  const roomX=across.x<0?x-left:right-x;
  const roomY=across.y>0?y-top:bottom-y;
  const room=Math.min(roomX/Math.max(.001,Math.abs(across.x)),roomY/Math.max(.001,Math.abs(across.y)));
  const maxQ=bounds.focused?2.58+24/radius:Math.min(6.0,2.1+14/radius);
  const q=Math.max(1.14,Math.min(maxQ,room/radius));
  const s=Math.sin(beta), c=Math.cos(beta);
  const travel=(q*(1-c/distance)-s)/(c+1.025*s+(1.025*c-s)*q/distance);
  const reach=Math.min(Math.max(.075,travel),Math.max(.075,(distance-1)*.94));
  return {ray,along,reach,side:bounds.narrowOverview?2:across.x<0?1:-1,seed:random()*61};
}

export function createJovianImpact(body,random=Math.random) {
  const clock=createImpactClock(random);
  const frame=new T.Group();
  frame.name='jupiter-ambient-impact';
  frame.visible=false;
  body.mesh.add(frame);
  const noise=turbulence(1994);
  const cloud=cloudStain(body,frame,noise);
  const wake=new T.Group();
  wake.visible=false;
  body.mesh.add(wake);
  const motion={reach:1,scale:1,trail:1,bloom:1,face:1,day:1,sun:new T.Vector3(0,1,0),wake};
  const plume=jovianPlume(frame,noise,motion);
  let path=null,attached=false,serial=0,label='',stage=null;
  const normal=new T.Vector3(),sight=new T.Vector3(),invFrame=new T.Quaternion();
  return {
    update(options,camera,bounds) {
      const phase=clock.step(options);
      const {count,age}=clock.snapshot();
      label='';
      stage=null;
      frame.visible=wake.visible=cloud.cloud.visible=false;
      if(!phase||!options.visible)return;
      if(serial!==count){
        serial=count;
        path=choosePath(body,camera,{...bounds,focused:options.focused},random);
        motion.reach=path.reach;
        attached=false;
      }
      if(!attached) {
        placeImpact(body,frame,body.displayOrientation,path.ray,path.along);
        if(phase.seconds>=-7)cloud.setSite(path.seed);
        attached=phase.seconds>=0;
      }
      if(phase.seconds<48){
        wake.visible=true;
        if(attached)placeImpact(body,wake,body.displayOrientation,path.ray,path.along);
        else {
          wake.position.copy(frame.position);
          wake.quaternion.copy(frame.quaternion);
        }
      }
      normal.set(0,1,0).applyQuaternion(frame.quaternion).applyQuaternion(body.displayOrientation);
      sight.copy(camera.position).sub(body.root.position);
      const face=normal.dot(sight)/sight.length()-body.radius/sight.length();
      if(attached&&face<-.29){wake.visible=false;return}
      const radius=Math.max(bounds.radius,1);
      motion.scale=T.MathUtils.clamp(Math.sqrt(26/radius),1,1.85);
      motion.trail=T.MathUtils.clamp(Math.sqrt(12/radius),.72,1.42);
      motion.bloom=T.MathUtils.clamp(Math.sqrt(24/radius),1,2.2);
      motion.face=face;
      const day=T.MathUtils.smoothstep(normal.dot(body.sunDirection),-.14,.32);
      motion.day=day;
      invFrame.copy(body.displayOrientation).multiply(frame.quaternion).invert();
      motion.sun.copy(body.sunDirection).applyQuaternion(invFrame).normalize();
      label=attached&&phase.seconds>1520&&face<0?'':phase.label;
      stage=label?phase.stage:null;
      frame.visible=phase.seconds<1520;
      const energy=plume(phase.seconds,true);
      cloud.update(phase.seconds,age,day,energy);
    },
    get label(){return label},
    get stage(){return stage},
    get labelSide(){return path?.side||0},
    snapshot:()=>({...clock.snapshot(),label,attached:attached&&!!label,
      shown:!!label&&(frame.visible||cloud.cloud.visible),
      site:label?frame.position.toArray():null})
  };
}
