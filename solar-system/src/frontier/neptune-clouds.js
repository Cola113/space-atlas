import * as T from 'three';
import { fieldGLSL,granular,turbulence } from './volumes.js';

// Photographic colour is not implied: the atlas' existing artistic map
// is the broad weather field. Thin clouds, winds and haze are illustrative.
const vertex=`
varying vec2 vUV;
varying vec3 vPoint;
varying float vSun,vFace;
void main(){
  vUV=uv;
  vPoint=position;
  vec4 w=modelMatrix*vec4(position,1.);
  vec3 normalW=normalize(mat3(modelMatrix)*normal);
  vSun=dot(normalW,normalize(vec3(-.63,.37,.41)));
  vFace=dot(normalW,normalize(cameraPosition-w.xyz));
  gl_Position=projectionMatrix*viewMatrix*w;
}
`;
const fragment=fieldGLSL+`
varying vec2 vUV;
varying vec3 vPoint;
varying float vSun,vFace;
uniform sampler2D uMap;
uniform float uTurn;
void main(){
  vec3 n=normalize(vPoint);
  float band=fbm(vec3(n.x*7.+uTurn*1.2,n.y*127.,n.z*9.));
  float stripe=fog3(vec3(n.x*67.+uTurn*2.,n.y*583.,n.z*39.));
  vec2 uv=vec2(fract(vUV.x+.275+uTurn*.063),vUV.y);
  uv.y+=.0027*(band-.5);
  vec3 dark=texture2D(uMap,uv).rgb;
  vec3 sea=vec3(.046,.138,.245)+dark*vec3(.64,.99,.67);
  vec3 color=sea*(.81+.33*band+.06*stripe);
  float cloud=fbm(vec3(n.x*34.-uTurn*2.,n.y*520.+band*3.,n.z*43.));
  float haze=bell(n.y+.58,.064)+bell(n.y-.43,.096)*.61;
  color+=vec3(.52,.70,.94)*smoothstep(.62,.88,cloud+.19*band-.085)*haze;
  float k=max(0.,vSun);
  color*=.055+1.08*pow(k,.72);
  color+=vec3(.21,.52,.96)*pow(max(0.,1.-vFace),4.)*(.22+.91*k);
  gl_FragColor=vec4(color,1.);
  #include <colorspace_fragment>
}
`;

export function blueWorld(ui,inner,outer) {
  const texture=turbulence(898);
  granular(inner,texture,.22);
  granular(outer,texture,.19);
  const globe=ui.mesh('neptune',24.62);
  globe.position.z=-50.1;
  const old=globe.material;
  const map=old.map || new T.TextureLoader().load('/solar-system/textures/2k_neptune.jpg',ui.refresh);
  if(!old.map)map.colorSpace=T.SRGBColorSpace;
  const turn={value:0};
  globe.material=new T.ShaderMaterial({
    vertexShader:vertex,fragmentShader:fragment,
    uniforms:{uMap:{value:map},uNoise:{value:texture},uTurn:turn}
  });
  globe.material.userData.ownedMap=texture;
  if(!old.map)globe.material.addEventListener('dispose',()=>map.dispose());
  old.dispose();
  const halo=new T.Mesh(new T.SphereGeometry(1.028,172,96),new T.ShaderMaterial({
    vertexShader:vertex,
    fragmentShader:`
      varying float vSun,vFace;
      void main(){
        float a=pow(smoothstep(0.,.23,-vFace),3.);
        gl_FragColor=vec4(.17,.57,1.,a*(.28+.52*max(0.,vSun)));
      }`,
    blending:T.AdditiveBlending,depthWrite:false,side:T.BackSide,transparent:true
  }));
  globe.add(halo);
  return t=>{turn.value=t;};
}
