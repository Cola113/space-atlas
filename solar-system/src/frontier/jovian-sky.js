import * as T from 'three';
import { fieldGLSL } from './volumes.js';

const vertex=`
varying vec2 vUV;
varying vec3 vSphere, vEye;
void main(){
  vUV=uv;
  vSphere=position;
  vec4 p=modelViewMatrix*vec4(position,1.);
  vEye=normalize(normalMatrix*normal);
  vEye.z=dot(normalize(-p.xyz),vEye);
  gl_Position=projectionMatrix*p;
}
`;

// The thick G ring has an observed inner diameter of ~12,000 km.
// Its broken southern crescent, fine texture and time evolution are
// qualitative. They live in the rotating cloud field, not in a planar decal.
const clouds=fieldGLSL+`
varying vec2 vUV;
varying vec3 vSphere, vEye;
uniform sampler2D uMap;
uniform vec3 uSun,uFocus,uSouth;
uniform float uLocal,uAge[20];
uniform vec4 uSites[20];
uniform float uFlash,uRise;

void main() {
  vec3 n=normalize(vSphere);
  float mu=clamp(vEye.z,0.,1.);
  vec2 uv=vec2(fract(vUV.x+.424),vUV.y);
  vec3 coord=vec3(n.x,n.y*2.35,n.z);
  float wind=fbm(coord*61.);
  vec3 eddy=coord*123.+vec3(wind*4.,.7*sin(wind*6.28),1.6*wind);
  float curl=fbm(eddy);
  float grains=fog3(eddy*6.);
  vec2 bend=vec2(wind-.5,curl-.5)*vec2(.0023,.0018);
  vec3 day=texture2D(uMap,uv+bend).rgb;
  vec3 blurred=texture2D(uMap,uv+bend+vec2(.0003,.0012)).rgb;
  day=clamp(day+(day-blurred)*.39,vec3(.006),vec3(.99));
  day*=1.+(.47*(curl-.5)+.20*(grains-.5))*(.31+.69*uLocal);
  float l=dot(n,uSun);
  float lit=smoothstep(-.18,.39,l);
  vec3 light=mix(vec3(.044,.054,.083),vec3(.23,.26,.345),uLocal);
  light+=mix(vec3(.05,.045,.043),vec3(1.01,.955,.87),lit)*(.53+.47*sqrt(max(0.,l)));
  light+=vec3(.28,.106,.018)*bell(l+.08,.24);
  vec3 color=day*light;
  float density=0.;
  if(n.y<-.4&&n.y>-.94){
    for(int j=0;j<20;j++){
      float age=uAge[j];
      if(age<30.) continue;
      vec4 site=uSites[j];
      vec3 delta=n-site.xyz;
      if(dot(delta,delta)>sq(site.w*1.83)) continue;
      vec3 east=normalize(vec3(site.z,0.,-site.x));
      vec3 south=cross(east,site.xyz);
      vec2 xy=vec2(dot(delta,east),dot(delta,south))/site.w;
      float clock=smoothstep(45.,1050.,age);
      xy.x+=.18*xy.y*smoothstep(10000.,300000.,age);
      xy.x+=.16*(wind-.5);
      xy.y+=.11*(curl-.5);
      float scatter=.8+.36*grains+.41*(curl-.5);
      float r=length(xy*vec2(1.,1.018));
      float core=bell(length(xy*vec2(.89,1.03)),.285)*1.74;
      float spray=bell(length((xy-vec2(.025,.20))*vec2(.88,1.08)),.78);
      float radius=.29+.71*clock;
      float crescent=bell(r-radius,.117+.062*clock);
      float outer=bell(r-1.15*radius,.25)*.52;
      float fine=bell(r-.424*radius,.035)*.27 + bell(r-.55*radius,.023)*.12;
      float fan=smoothstep(-.75,.56,xy.y-.31*xy.x);
      float broad=smoothstep(.044,.091,site.w);
      float stain=core+spray*(.53+.35*broad)+clock*broad*((crescent+.53*outer)*(.25+1.41*fan)+fine);
      float settle=smoothstep(80.,650.,age);
      density+=stain*scatter*settle*exp(-age/960000.);
    }
  }
  color*=exp(-density*vec3(1.39,1.70,1.5));
  // Warm incandescent return light on nearby clouds; it fades long before
  // the scar, which is opacity in the atmosphere rather than topography.
  vec3 loc=n-uFocus;
  float radius=length(loc);

  float scatter=bell(radius,.061)+bell(radius,.019)*2.9;
  float returnWave=bell(radius-.084*uRise,.006)*uRise*.51;
  color+=vec3(.16,.073,.027)*bell(radius-.093*uRise,.0023)*uRise*uFlash;
  color+=vec3(1.,.37,.075)*(scatter+returnWave)*uFlash*(.57+curl);
  color+=vec3(1.,.83,.55)*bell(radius,.009)*uFlash;
  color*=1.-uRise*.58*bell(length(loc-uSouth*.033),.028);
  float rim=pow(1.-mu,3.);
  vec3 haze=mix(vec3(.12,.16,.26),vec3(.89,.75,.54),lit);
  color=mix(color,haze,rim*(.34+uLocal*.36));
  color*=.59+.41*pow(mu,.36);
  color+=vec3(.058,.13,.22)*pow(1.-mu,14.);
  gl_FragColor=vec4(color,1.);
  #include <colorspace_fragment>
}
`;

const halo=`
varying vec3 vSphere,vEye;
uniform vec3 uSun;
uniform float uLocal;
void main(){
  float edge=max(0.,-vEye.z);
  float lit=smoothstep(-.28,.29,dot(normalize(vSphere),uSun));
  vec3 c=mix(vec3(.095,.21,.4),vec3(1.,.62,.31),lit);
  float a=smoothstep(0.,.23,edge)*(.32+.33*uLocal);
  gl_FragColor=vec4(c,a);
  #include <colorspace_fragment>
}
`;

export function jovianSky(ui,noise,frame,flatten,sites) {
  const ages=new Float32Array(20);
  const common={
    uMap:{value:ui.map('jupiter')},uNoise:{value:noise},
    uSun:{value:new T.Vector3()},uFocus:{value:new T.Vector3()},uSouth:{value:new T.Vector3()},
    uSites:{value:sites},uAge:{value:ages},uFlash:{value:0},uRise:{value:0},uLocal:{value:1}
  };
  const globe=new T.Mesh(new T.SphereGeometry(1,320,192),
    new T.ShaderMaterial({vertexShader:vertex,fragmentShader:clouds,uniforms:common}));
  globe.material.userData.ownedMap=noise;
  globe.scale.y=flatten;
  const sky=new T.Mesh(new T.SphereGeometry(1.009,256,160),new T.ShaderMaterial({
    vertexShader:vertex,fragmentShader:halo,uniforms:common,transparent:true,depthWrite:false,
    blending:T.AdditiveBlending,side:T.BackSide
  }));
  sky.scale.y=flatten;
  frame.add(globe,sky);
  return {
    ages,
    update(local,angle,index,bright,rise) {
      const s=sites[index];
      common.uFocus.value.set(s.x,s.y,s.z);
      common.uSouth.value.set(-s.x,s.y,-s.z).normalize();
      common.uFlash.value=bright;
      common.uRise.value=rise;
      common.uLocal.value=local?1:0;
      // All times are Earth-received. The site moves into dawn some
      // 25 minutes after impact; the close camera lifts shadow contrast.
      common.uSun.value.set(Math.sin(.145-angle),0,Math.cos(.145-angle));
    }
  };
}
