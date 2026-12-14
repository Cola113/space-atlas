import * as T from 'three';
import { random, glow } from './scene-kit.js';
import { granular, turbulence } from './volumes.js';

// An illustrative comet-centred view. Pressure bends released grains away
// from sunlight; a broader, curved dust component separates from the thinner
// straight stream. These are not retrieved gas abundances or a nucleus map.
const vertex=`
attribute vec3 seed;
uniform float uTime,uActivity,uHeight,uKind,uWide;
varying vec4 vLight;
void main(){
  float age=fract(position.x+uTime*(.75+.44*seed.z));
  float dist=age*age;
  float band=position.y;
  float az=position.z;
  float roll=6.28318*az;
  float jitter=seed.x;
  float swing=seed.y;
  float turn=uTime*1.7;
  float v=seed.z;
  float shape=.59+.41*uActivity;
  vec3 blue=mix(vec3(.31,.81,1.),vec3(.37,.61,1.),uKind);
  vec3 warm=mix(vec3(.64,.84,.95),vec3(1.,.76,.44),uKind);
  vec3 tint;
  vec3 p;
  float alpha,diameter;
  if(band<.32){
    // Diffuse spherical coma with a stronger sunward fan. As the dust
    // moves out of the day side it is swept back around the nucleus.
    float phase=roll+.24*sin(turn+8.*az);
    float radius=.27+age*(.26+v*.63)*shape;
    float x=2.*swing-1.;
    float circle=sqrt(max(0.,1.-x*x));
    p=radius*vec3(x,circle*sin(phase),circle*cos(phase));
    p.x+=shape*(1.43*dist-.21*age);
    alpha=.039*(1.-age)*(.42+.6*v);
    diameter=.017+.03*v;
    tint=mix(blue,warm,.55);
  }else if(band<.61){
    // A few distinct fans follow active patches as the body tumbles.
    float jet=floor(az*6.);
    float phi=jet*2.39996+.63*turn-.49*age;
        float bend=.21*dist+1.13*age*dist;
    vec3 dir=normalize(vec3(-.68+.48*sin(phi*1.4),sin(phi),cos(phi)));
    vec3 width=vec3(jitter-.5,swing-.5,v-.5);
    p=dir*(.198+.79*age*shape)+width*(.014+.118*age);
    p.x+=bend*shape;
    alpha=(.044+.124*pow(v,4.))*(1.-age)*(.33+.67*sin(jet+turn)*sin(jet+turn));
    diameter=.013+.022*v;
    tint=mix(vec3(.81,.91,1.),warm,.4);
  }else{
    bool dust=band>.748;
    float axis=.26+(dust?3.35:4.85)*age*shape;
    float width=(dust?.24:.075)+(dust?.63:.18)*age;
    float radial=width*sqrt(max(.0,jitter));
    float pitch=sin(roll);
    float bend=(dust?-1.61:.03)*dist;
    float filament=.069*sin(28.*az+age*7.-turn);
    p=vec3(axis,(pitch+filament)*radial+bend,cos(roll)*radial);
    alpha=.035*pow(1.-age,1.46)*(.42+v)*(dust?1.:.84);
    diameter=.031+.053*v;
    tint=dust?warm:blue;
  }
  if(uWide>.5){
    // Large fields need softer, shorter jets: live comets share the scene
    // exposure with planets and their light can otherwise saturate the head.
    if(band<.32)alpha*=.45;
    else if(band<.61){
      p*=.82;
      alpha*=.13;
      diameter*=.67;
    }else alpha*=.64;
  }
  if(v>.992){
    diameter=.0045;
    alpha*=9.;
  }
  vec4 eye=modelViewMatrix*vec4(p,1.);
  gl_Position=projectionMatrix*eye;
  gl_PointSize=clamp(diameter*uHeight*projectionMatrix[1][1]*.5/max(-eye.z,.05),1.4,38.);
  vLight=vec4(tint,alpha*pow(uActivity,.79));
}
`;

const fragment=`
varying vec4 vLight;
void main(){
  float r=length(gl_PointCoord-.5);
  gl_FragColor=vec4(vLight.rgb,vLight.a*(1.-smoothstep(.04,.5,r)));
}
`;

export function comaField(parent,count){
  const rng=random(124153);
  const geometry=new T.BufferGeometry();
  for(const key of ['position','seed']){
    const buffer=new Float32Array(count*3);
    for(let i=0;i<buffer.length;i++)buffer[i]=rng();
    geometry.setAttribute(key,new T.BufferAttribute(buffer,3));
  }
  const uniforms={uWide:{value:0},uTime:{value:0},uHeight:{value:720},uKind:{value:0},uActivity:{value:0}};
  const particles=new T.Points(geometry,new T.ShaderMaterial({
    vertexShader:vertex,fragmentShader:fragment,uniforms,
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
  }));
  particles.frustumCulled=false;
  particles.onBeforeRender=renderer=>{uniforms.uHeight.value=renderer.domElement.height};
  parent.add(particles);
  return {particles,uniforms};
}

export function cometMagnifier(ui){
  const ice=new T.Group();ui.scene.add(ice);
  const noise=turbulence(31003);
  const atlas=ui.id==='halley'?null:granular(ui.mesh('atlas3i',.33),noise,.28);
  const halley=granular(ui.mesh('halley',.419),noise,.26);
  halley.material.userData.ownedMap=noise;
  if(atlas)ice.add(atlas);
  ice.add(halley);
  const coma=glow(ice,0x87e5ff,2.75,.45);
  const light=glow(ice,0xd1f3ff,1.66,.22);
  light.position.set(-.13,0,0);
  const {uniforms}=comaField(ice,49800);
  ice.rotation.z=.30;
  const rim=new T.DirectionalLight(0x8cabfc,.55);
  rim.position.set(1.3,-.1,-2);ui.scene.add(rim);
  return (kind,t,distance)=>{
    const active=kind!==0;
    ice.visible=rim.visible=active;
    if(!active)return;
    if(atlas)atlas.visible=kind===1;
    halley.visible=kind===2;
    const stone=kind===1?atlas:halley;
    stone.rotation.set(.29+t*5.31,t*11.31,1.1-t*5.22);
    const strength=.14+.86/(1+Math.pow(distance/(kind===1?2.82:1.73),2.15));
    uniforms.uActivity.value=strength;
    uniforms.uTime.value=t*8.;
    uniforms.uKind.value=kind-1;
    coma.material.color.setHex(kind===1?0x7ad7ff:0xffce98);
    coma.material.opacity=.93*strength;
    light.material.opacity=.42*strength;
    ui.light.position.set(-2.9,-.87,1.53);
    ui.light.intensity=4.5;
    ice.rotation.z=.33+.18*Math.sin(t*2.6);
  };
}
