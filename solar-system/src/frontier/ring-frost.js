import * as T from 'three';
import { fieldGLSL } from './volumes.js';

// The particle and surface paths share the same wave equation. Advection
// happens entirely in the vertex shader so scrubbing does not upload two
// clouds of 39,000 positions on every pointer movement.
export function icyBand(scene,geometry,seeds,colors,side,noise,light) {
  const time={value:0};
  const uniforms={uClock:time,uSide:{value:side},uNoise:{value:noise},uSun:{value:light}};
  const motion=`
    uniform float uClock,uSide;
    vec3 advect(vec3 seed){
      float x=mod(seed.x+84.*(1.+uClock*uSide),84.)-42.;
      float r=seed.y,d=x*uSide;
      float k=smoothstep(-1.8,2.4,d)*exp(-max(0.,d)*.035);
      float phase=d*.81+.32*sin(d*.39);
      float z=uSide*(21./4.6-1.17*k*sin(phase)+r);
      float y=.31*k*sin(phase+.7)*exp(-r/2.)+seed.z;
      return vec3(x,y,z);
    }`;
  const ice=new T.Mesh(geometry,new T.ShaderMaterial({
    vertexColors:true,side:T.DoubleSide,uniforms,
    vertexShader:`
      varying vec3 vPoint,vColor,vNormal;
      void main(){
        vPoint=position;vColor=color;vNormal=normal;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:fieldGLSL+`
      varying vec3 vPoint,vColor,vNormal;
      uniform float uClock,uSide;
      uniform vec3 uSun;
      void main(){
        float r=abs(vPoint.z);
        float x=vPoint.x-84.*uClock*uSide;
        vec3 p=vec3(x*.36,r*13.,vPoint.y*7.);
        float footprint=fwidth(r);
        float lanes=.23*sin(r*27.)*(1.-smoothstep(.035,.12,footprint))
          +.13*cos(82.*r)*(1.-smoothstep(.012,.04,footprint))
          +.18*sin(43.*r+.75*cos(11.*r))*(1.-smoothstep(.02,.07,footprint));
        float soft=.76+.21*fog3(p)+.23*fog3(p*5.6);
        float grain=mix(fog3(p*21.),.5,smoothstep(.005,.045,footprint));
        float density=mix(soft+.086*grain+.27*lanes,.96,smoothstep(.09,.48,footprint));
        float slit=bell(r-7.81,.046)+bell(r-11.13,.12)*.82+bell(r-13.4,.077);
        vec3 normal=normalize(vNormal)*sign(vNormal.y+.0001);
        vec3 sun=normalize(uSun);
        float k=dot(normal,sun);
        float glint=.75+.49*clamp(k*3.,-.98,1.);
        vec3 c=vec3(.294,.284,.269)*density*glint;
        c*=.6+vColor*.89;
        c*=1.-.46*slit;
        float h=dot(-vPoint,sun);
        vec3 ray=vPoint+sun*h;
        c*=1.-.83*step(.0,h)*(1.-smoothstep(.83,.99+.009*h,length(ray*vec3(1.,1.55,1.))));
        if(sun.y<.1){
          for(int i=0;i<2;i++){
            float side=i==0?-1.:1.;
            float l=(side*21./4.6-vPoint.z)/sun.z;
            float d=side*(vPoint.x+l*sun.x);
            float crest=.31*smoothstep(-1.8,2.4,d)*exp(-max(0.,d)*.035)*sin(.81*d+.32*sin(.39*d)+.7);
            float rise=crest-vPoint.y-l*sun.y;
            if(l>.1)c*=1.-.86*smoothstep(-.01,.012+l*.003,rise);
          }
        }
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`
  }));
  scene.add(ice);
  const grains=new T.BufferGeometry();
  grains.setAttribute('position',new T.Float32BufferAttribute(seeds,3));
  grains.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  const cloud=new T.Points(grains,new T.ShaderMaterial({
    uniforms,transparent:true,vertexColors:true,depthWrite:false,
    vertexShader:motion+`
      varying vec3 vIce;
      void main(){
        vec3 p=advect(position);
        vec4 eye=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*eye;
        gl_PointSize=clamp(34.*color.r/max(.03,-eye.z),.8,6.);
        vIce=color*(.73+.36*abs(p.y));
      }`,
    fragmentShader:`
      varying vec3 vIce;
      void main(){
        float a=1.-smoothstep(.04,.5,length(gl_PointCoord-.5));
        gl_FragColor=vec4(vIce,.76*a);
        #include <colorspace_fragment>
      }`
  }));
  cloud.frustumCulled=false;
  scene.add(cloud);
  // Only the narrow near-edge strip needs solid pieces. Instance the same
  // seeded, scrub-safe trajectories used by the point layer in one draw.
  const shard=new T.IcosahedronGeometry(1,0);
  const instances=new T.InstancedBufferGeometry();
  instances.setAttribute('position',shard.attributes.position);
  instances.setAttribute('normal',shard.attributes.normal);
  const near=[];
  for(let i=0;i<seeds.length && near.length<3*1800;i+=3){
    if(seeds[i+1]<.95)near.push(seeds[i],seeds[i+1],seeds[i+2]);
  }
  instances.instanceCount=near.length/3;
  instances.setAttribute('seed',new T.InstancedBufferAttribute(new Float32Array(near),3));
  const rocks=new T.Mesh(instances,new T.ShaderMaterial({
    uniforms,
    vertexShader:motion+`
      attribute vec3 seed;
      uniform vec3 uSun;
      varying vec3 tint;
      void main(){
        float scale=.009+.037*pow(fract(seed.x*19.),3.);
        float angle=seed.x+6.2831853*uClock*(1.+floor(seed.y*5.));
        mat2 rot=mat2(cos(angle),sin(angle),-sin(angle),cos(angle));
        vec3 axes=vec3(1.,.49+seed.y*.46,.76+seed.z);
        vec3 p=position*scale*axes;
        vec3 n=normal/axes;
        p.xy=rot*p.xy;
        n.xy=rot*n.xy;
        float brightness=.10+.93*max(0.,dot(normalize(n),normalize(uSun)));
        tint=vec3(.94,.91,.84)*brightness;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(advect(seed)+p,1.);
      }`,
    fragmentShader:`
      varying vec3 tint;
      void main(){
        gl_FragColor=vec4(tint,1.);
        #include <colorspace_fragment>
      }`
  }));
  rocks.frustumCulled=false;
  scene.add(rocks);
  return t=>{time.value=t;};
}
