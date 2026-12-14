import * as T from 'three';
import { fieldGLSL } from './volumes.js';

// The particle and surface paths share the same wave equation. Advection
// happens entirely in the vertex shader so scrubbing does not upload two
// clouds of 39,000 positions on every pointer movement.
export function icyBand(scene,geometry,seeds,colors,side,noise) {
  const time={value:0};
  const uniforms={uClock:time,uSide:{value:side},uNoise:{value:noise}};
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
      void main(){
        float r=abs(vPoint.z);
        float x=vPoint.x-84.*uClock*uSide;
        vec3 p=vec3(x*.36,r*13.,vPoint.y*7.);
        float lanes=.26*sin(r*27.)+.17*cos(82.*r)+.19*sin(43.*r+.75*cos(11.*r));
        float soft=.76+.21*fog3(p)+.23*fog3(p*5.6);
        float grain=fog3(p*21.);
        float density=mix(soft+.086*grain+.27*lanes,1.,smoothstep(15.,46.,r));
        float slit=bell(r-7.81,.046)+bell(r-11.13,.12)*.82+bell(r-13.4,.077);
        vec3 normal=normalize(vNormal)*sign(vNormal.y+.0001);
        float k=dot(normal,normalize(vec3(-.81,.13,.44)));
        float glint=.75+.49*clamp(k*3.,-.98,1.);
        vec3 c=vec3(.25,.232,.208)*density*glint;
        c*=.6+vColor*.89;
        c*=1.-.74*slit;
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
    vertexShader:`
      uniform float uClock,uSide;
      varying vec3 vIce;
      void main(){
        float x=mod(position.x+84.*(1.+uClock*uSide),84.)-42.;
        float r=position.y;
        float d=x*uSide;
        float k=smoothstep(-1.8,2.4,d)*exp(-max(0.,d)*.035);
        float phase=d*1.21+.18*sin(d*.39);
        float z=uSide*(21./4.6-1.17*k*sin(phase)+r);
        float y=.31*k*sin(phase+.7)*exp(-r/2.)+position.z;
        vec4 eye=modelViewMatrix*vec4(x,y,z,1.);
        gl_Position=projectionMatrix*eye;
        gl_PointSize=clamp(34.*color.r/max(.03,-eye.z),.8,6.);
        vIce=color*(.73+.36*abs(y));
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
  return t=>{time.value=t;};
}
