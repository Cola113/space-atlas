import * as T from 'three';
import { random } from './scene-kit.js';

// One repeatable, trilinearly filtered 3-D field per lens. There is no
// wall-clock seed, so a paused frame and a scrubbed frame are identical.
export function turbulence(seed) {
  const rand=random(seed), n=64;
  const field=new Uint8Array(n**3);
  for(let i=0;i<field.length;i++) field[i]=(rand()*256)|0;
  const tex=new T.Data3DTexture(field,n,n,n);
  tex.format=T.RedFormat;
  tex.type=T.UnsignedByteType;
  tex.wrapS=tex.wrapT=tex.wrapR=T.RepeatWrapping;
  tex.minFilter=tex.magFilter=T.LinearFilter;
  tex.unpackAlignment=1;
  tex.needsUpdate=true;
  return tex;
}

export const fieldGLSL=`
precision highp sampler3D;
uniform sampler3D uNoise;
float fog3(vec3 p){return textureLod(uNoise,p/64.0,0.).r;}
float fbm(vec3 p){
  float a=fog3(p);
  p=p.yzx*2.07+vec3(5.73,3.81,2.11); a+=.53*fog3(p);
  p=p.yzx*2.13+vec3(5.73,3.81,2.11); a+=.28*fog3(p);
  p=p.yzx*2.09+vec3(5.73,3.81,2.11); a+=.15*fog3(p);
  return a*.5102;
}
float sq(float a){return a*a;}
float bell(float p,float w){return exp(-sq(p/w));}
`;

export const pointVertex=`
varying vec3 vPoint;
void main(){
  vPoint=position;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}
`;

// A ray exits the axis-aligned box at the nearest forward plane.
// Each shader uses its own physical units and integrates optical depth.
export const volumeGLSL=fieldGLSL+`
uniform vec3 uEye;
varying vec3 vPoint;
float rayExit(vec3 ro,vec3 rd,vec3 lo,vec3 hi) {
  vec3 t=(mix(lo,hi,step(0.,rd))-ro)/(rd+vec3(1.e-8));
  return min(min(t.x,t.y),t.z);
}
float dither(vec2 p){return fract(52.982*fract(dot(p,vec2(.06711056,.00583715))));}
`;

export function volume(parent,halfSize,center,uniforms,fragmentShader) {
  const geo=new T.BoxGeometry(...halfSize.map(d=>d*2));
  geo.translate(...center);
  const eye=new T.Vector3();
  const material=new T.ShaderMaterial({
    uniforms:{...uniforms,uEye:{value:eye}},vertexShader:pointVertex,fragmentShader,
    transparent:true,depthWrite:false
  });
  const mesh=new T.Mesh(geo,material);
  mesh.frustumCulled=false;
  mesh.onBeforeRender=(_renderer,_scene,camera)=>{
    eye.copy(camera.position);mesh.worldToLocal(eye);
  };
  parent.add(mesh);
  return mesh;
}

// Fine broken-scale shading stays attached to the surface in 3-D rather
// than sliding across it with the camera. The long-wavelength silhouette
// still comes from the registered geometry.
export function granular(mesh, noise, roughness=.2, lobes=null) {
  const material=mesh.material;
  material.onBeforeCompile=s=>{
    s.uniforms.uNoise={value:noise};
    s.uniforms.uRockDepth={value:roughness};
    if(lobes)s.uniforms.uBinaryLight={value:lobes};
    s.vertexShader='varying vec3 vRock;\n'+s.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n vRock=position;');
    s.fragmentShader=fieldGLSL+(lobes?'uniform vec3 uBinaryLight;\n':'')+'\nuniform float uRockDepth; varying vec3 vRock;\n'+s.fragmentShader
      .replace('#include <color_fragment>',`
        #include <color_fragment>
        float relief=fbm(vRock*38.)*.76+fbm(vRock*201.)*.24;
        float flecks=smoothstep(.68,.87,fog3(vRock*172.))*smoothstep(.49,.77,relief);
        diffuseColor.rgb*=.44+1.07*relief+flecks*.73;
        ${lobes?`
          // Approximate the other lobe's occlusion; never paint a fixed
          // shadow onto the neck as the viewing angle changes.
          vec3 other=vec3(vRock.x<0.?.486:-.449,0.,0.)-vRock;
          float towardLight=dot(other,uBinaryLight);
          float clearance=length(other-uBinaryLight*max(0.,towardLight));
          float shade=smoothstep(.0,.21,towardLight)*(1.-smoothstep(.394,.526,clearance));
          diffuseColor.rgb*=1.-.81*shade;
          diffuseColor.rgb*=.51+.49*smoothstep(.03,.25,abs(vRock.x));
        `:''}
      `)
      .replace('#include <normal_fragment_maps>',`
        #include <normal_fragment_maps>
        vec3 vx=dFdx(-vViewPosition),vy=dFdy(-vViewPosition);
        vec3 sx=cross(vy,normal),sy=cross(normal,vx);
        vec3 grad=dFdx(relief)*sx+dFdy(relief)*sy;
        normal=normalize(normal-uRockDepth*grad/max(length(vx)+length(vy),.0000002)*20.);
      `);
  };
  material.customProgramCacheKey=()=> lobes?'frontier-selam-sun':'frontier-stone-fine-v2';
  return mesh;
}
