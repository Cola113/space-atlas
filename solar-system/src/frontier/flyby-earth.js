import * as T from 'three';
import { HelioState } from 'astronomy-engine';

const vertex=`
varying vec2 vUV;
varying vec3 vN,vView;
void main(){
  vUV=uv;
  vec4 w=modelMatrix*vec4(position,1.);
  vN=normalize(mat3(modelMatrix)*normal);
  vView=cameraPosition-w.xyz;
  gl_Position=projectionMatrix*viewMatrix*w;
}
`;

const surface=`
uniform sampler2D uDay,uLights,uClouds;
uniform vec3 uSun;
varying vec2 vUV;
varying vec3 vN,vView;
void main() {
  vec3 n=normalize(vN), v=normalize(vView);
  float illumination=dot(n,uSun), facing=max(0.,dot(v,n));
  float sheen=pow(1.-facing,3.5);
  float lit=smoothstep(-.092,.145,illumination);
  vec3 day=texture2D(uDay,vUV).rgb;
  vec3 lamps=texture2D(uLights,vUV).rgb;
  float cloud=texture2D(uClouds,vUV).g;
  float shadow=texture2D(uClouds,vUV+vec2(.001,-.0006)).g;
  float water=smoothstep(.004,.025,day.b-day.r)*smoothstep(.0,.024,day.b-day.g);
  vec3 albedo=day*(1.-shadow*.34);
  vec3 soft=mix(vec3(.12,.20,.35),vec3(1.32,1.22,1.12),lit);
  vec3 gleam=vec3(1.,.87,.61)*water*pow(max(0.,dot(reflect(-uSun,n),v)),74.);
  vec3 blue=vec3(.038,.22,.48);
  vec3 sunlit=mix(albedo+gleam,vec3(.95,.98,1.),smoothstep(.035,.94,cloud)*.91);
  sunlit*=soft*(.17+.93*pow(max(0.,illumination),.56));
  float artificial=smoothstep(.044,.206,lamps.r);
  vec3 night=vec3(.001,.003,.012)+day*.018+lamps*(1.-cloud*.76)*(.095+artificial*1.83);
  vec3 c=mix(night,sunlit,smoothstep(-.125,.09,illumination));
  c+=blue*sheen*(.14+1.42*lit);
  c+=vec3(.008,.036,.083)*lit*(1.-facing);
  c+=vec3(.93,.25,.04)*sheen*exp(-pow(abs(illumination/.13),2.));
  gl_FragColor=vec4(c,1.);
  #include <colorspace_fragment>
}
`;

const air=`
uniform vec3 uSun;
varying vec3 vN,vView;
void main(){
  vec3 n=normalize(vN);
  float limb=abs(dot(n,normalize(vView)));
  float sun=smoothstep(-.22,.25,dot(n,uSun));
  float rim=pow(smoothstep(0.,.248,limb),3.3);
  gl_FragColor=vec4(mix(vec3(.023,.086,.26),vec3(.15,.48,1.),sun),rim*(.16+.74*sun));
  #include <colorspace_fragment>
}
`;

export function lightEarth(ui,globe,start,stop) {
  const layers=ui.earthLayers();
  const owned=[];
  function texture(existing,name,colorSpace) {
    if(existing)return existing;
    const map=new T.TextureLoader().load('/solar-system/textures/'+name,ui.refresh);
    map.colorSpace=colorSpace;
    owned.push(map);
    return map;
  }
  const sun=new T.Vector3();
  const uniforms={
    uDay:{value:globe.material.map},uSun:{value:sun},
    uClouds:{value:texture(layers.clouds,'2k_earth_clouds.jpg',T.NoColorSpace)},
    uLights:{value:texture(layers.night,'earth_night_2016.jpg',T.SRGBColorSpace)}
  };
  globe.material.dispose();
  globe.material=new T.ShaderMaterial({vertexShader:vertex,fragmentShader:surface,uniforms});
  globe.material.addEventListener('dispose',()=>owned.forEach(m=>m.dispose()));
  const halo=new T.Mesh(new T.SphereGeometry(1.032,144,88),new T.ShaderMaterial({
    vertexShader:vertex,fragmentShader:air,uniforms,side:T.BackSide,
    transparent:true,depthWrite:false,blending:T.AdditiveBlending
  }));
  globe.add(halo);
  // HelioState and the flyby vectors use the same J2000 frame. Convert
  // to north-up before applying the optional rotating camera reference.
  const dirs=Array.from({length:13},(_,i)=>{
    const {x,y,z}=HelioState('Earth',new Date(T.MathUtils.lerp(start,stop,i/12)));
    return new T.Vector3(-x,-z,y).normalize();
  });
  return (t,frame,direction)=>{
    const k=t*12,i=Math.min(11,Math.floor(k));
    if(direction)sun.copy(direction).normalize();
    else sun.copy(dirs[i]).lerp(dirs[i+1],k-i).normalize().applyQuaternion(frame);
    ui.light.position.copy(sun).multiplyScalar(3);
  };
}
