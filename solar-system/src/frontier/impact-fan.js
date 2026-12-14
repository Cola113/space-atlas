import * as T from 'three';
import { random } from './scene-kit.js';

// A thin, broken component of the fountain, separate from its dense centre.
// Scatter is reproducible, biased toward the southern (incoming) side.
// These grains are a visual tracer of the model, not tracked fragments.
export function ejectaFan(parent) {
  const seed=random(4321);
  const channels=Array.from({length:130},(_,i)=>({
    angle:i<96?(seed()-.5)*3.15:seed()*Math.PI*2,
    reach:.49+.53*seed(),
    peak:.15+.82*seed()
  }));
  const count=7500;
  const data=new Float32Array(count*3), phases=new Float32Array(count*3);
  for(let i=0;i<count;i++){
    const {angle,reach,peak}=channels[i%channels.length];
    const a=angle+(seed()-.5)*.088;
    const radius=.122*reach*(.55+.45*seed());
    data.set([radius*Math.cos(a),.043*peak*(.65+.38*seed()),radius*Math.sin(a)],i*3);
    phases.set([seed(),seed(),seed()],i*3);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.BufferAttribute(data,3));
  g.setAttribute('vRandom',new T.BufferAttribute(phases,3));
  const seconds={value:0};
  const m=new T.ShaderMaterial({
    uniforms:{uSeconds:seconds},
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`
      attribute vec3 vRandom;
      uniform float uSeconds;
      varying float fade,stage;
      void main(){
        float t=max(0.,uSeconds-25.*vRandom.x)/(690.+290.*vRandom.y);
        float rise=4.*t*(1.-t);
        vec3 p=vec3(position.x*t,position.y*rise,position.z*t);
        p.y-=.5*dot(p.xz,p.xz);
        p.x+=.44*p.y;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
        gl_PointSize=.9+1.4*vRandom.z;
        stage=smoothstep(.03,.37,t);
        fade=smoothstep(0.,.13,t)*(1.-smoothstep(.66,1.,t))*(.092+.38*vRandom.z);
      }`,
    fragmentShader:`
      varying float fade,stage;
      void main(){
        float r=length(gl_PointCoord-.5);
        vec3 tint=mix(vec3(1.,.47,.13),vec3(.99,.82,.62),stage);
        gl_FragColor=vec4(tint,fade*(1.-smoothstep(.08,.5,r)));
      }`
  });
  const field=new T.Points(g,m);
  field.renderOrder=4;
  field.frustumCulled=false;
  parent.add(field);
  return (age,local)=>{
    seconds.value=age;field.visible=local && age>0 && age<1010;
  };
}
