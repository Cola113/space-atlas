import * as T from 'three';
import { random } from '../frontier/scene-kit.js';
import { fieldGLSL, turbulence } from '../frontier/volumes.js';

// The inner edge overtakes the moon; the outer edge falls behind it. A local
// ribbon bent onto the existing ring, not a second plane or camera backdrop.
// Both the grains and the continuous surface use these same displacements.
const model=`
  uniform vec4 uGap;
  uniform float uSide,uClock,uBands;
  varying vec3 vLocal,vSurface;
  varying float vWeight;
  vec3 positionAt(float x,float f,float jitter) {
    float side=uSide;
    float scale=uGap.w,centre=length(uGap.xy);
    float theta=x*scale/centre;
    vec2 r=uGap.xy/centre;
    vec2 dir=cos(theta)*r+sin(theta)*vec2(-r.y,r.x);
    float mask=1.-smoothstep(24.,42.,abs(x));
    float d=-x*side;
    float onset=smoothstep(-2.,2.,d)*exp(-max(0.,d)*.057);
    float phase=d*1.18+.24*sin(d*.61);
    float amp=uGap.z/scale*.78;
    float ringDepth=f*(1.95+f*uBands);
    float crest=onset*amp*(.31*sin(phase)+.063*cos(2.*phase))*exp(-ringDepth*.35);
    float z=onset*amp*.205*cos(phase-.35)*exp(-ringDepth*1.15);
    float width=amp+ringDepth-crest;
    vLocal=vec3(x,ringDepth,z);
    vWeight=mask;
    vec3 p=vec3(dir*(centre+side*scale*width*mask),scale*(z+jitter+.002)*mask);
    vSurface=p;
    return p;
  }
`;
const iceVertex=model+`
  void main(){
    vec3 p=positionAt(uv.x*84.-42.,uv.y,0.);
    gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
  }
`;
const iceFragment=fieldGLSL+`
  varying vec3 vLocal,vSurface;
  varying float vWeight;
  uniform vec3 uSun;
  uniform vec4 uGap;
  uniform float uMoonZ;
  uniform float uClock,uSide,uShade,uBands;
  void main(){
    float x=vLocal.x+uSide*5.*uClock,y=vLocal.y;
    vec3 p=vec3(x*.48,y*7.3,vLocal.z*5.);
    float grain=fog3(p*13.);
    float streak=.63*fbm(p)+.37*grain+.28*fog3(vec3(.033*x,y*4.,4.));
    float lanes=.09*sin(y*32.)+.06*cos(y*72.)+.04*sin(y*113.+streak*1.2);
    vec3 normal=normalize(cross(dFdx(vSurface),dFdy(vSurface)));
    if(normal.z*uSun.z<0.)normal*=-1.;
    float light=dot(normal,uSun);
    // Relief and low-angle shading only: this is not a measured height field.
    float lit=.36+1.09*smoothstep(-.16,.39,light);
    float fold=smoothstep(.02,.31,-light)*(1.-smoothstep(.0,.27,abs(uSun.z)));
    float shadow=1.-.8*fold;
    float glint=pow(grain,9.)*.21;
    vec3 c=vec3(.38,.337,.284)*(.41+streak+lanes+glint)*lit*shadow;
    float edge=1.-smoothstep(.12,.95,y);
    c+=vec3(.18,.169,.155)*edge*streak;
    float width=1.95+uBands;
    vec3 moon=(vec3(uGap.xy,uMoonZ)-vSurface)/uGap.w;
    float h=dot(moon,uSun);
    float beam=length(moon-h*uSun);
    c*=1.-.85*smoothstep(0.,1.,h)*(1.-smoothstep(.67,1.02+.012*h,beam));
    float a=vWeight*(1.-smoothstep(width*.59,width,y));
    gl_FragColor=vec4(c*uShade,a);
    #include <colorspace_fragment>
  }
`;

const grainVertex=model+`
  uniform float uSize;
  varying float vGlow;
  void main(){
    float x=mod(position.x*84.-uClock*uSide*5.,84.)-42.;
    vec3 p=positionAt(x,position.y*.35,position.z*.044);
    vec4 eye=modelViewMatrix*vec4(p,1.);
    gl_Position=projectionMatrix*eye;
    gl_PointSize=clamp((.38+.79*position.z)*uSize,.6,4.);
    vGlow=position.z;
  }
`;
const grainFragment=`
  varying float vGlow,vWeight;
  varying vec3 vLocal;
  uniform float uShade;
  void main(){
    float r=length(gl_PointCoord-.5);
    float a=(1.-smoothstep(.09,.50,r))*vWeight*(1.-smoothstep(.8,1.94,vLocal.y));
    vec3 ice=vec3(.82,.78,.70)*(.28+.66*vGlow);
    gl_FragColor=vec4(ice*uShade,.79*a);
    #include <colorspace_fragment>
  }
`;

function build(ring,mobile){
  const group=new T.Group();group.name='Keeler Gap · local ice waves';
  ring.add(group);
  const noise=turbulence(21056);
  const uniform={uGap:{value:ring.userData.ambientGap},uSun:{value:new T.Vector3()},uClock:{value:0},
    uSize:{value:1},uMoonZ:{value:0},uBands:{value:0},uNoise:{value:noise},uShade:{value:1}};
  const rand=random(21056);
  for(const side of [-1,1]){
    const uniforms={...uniform,uSide:{value:side}};
    const ice=new T.Mesh(new T.PlaneGeometry(1,1,mobile?332:530,25),new T.ShaderMaterial({
      transparent:true,depthWrite:false,side:T.DoubleSide,uniforms,
      vertexShader:iceVertex,fragmentShader:iceFragment,
    }));
    ice.material.forceSinglePass=true;
    ice.renderOrder=3;
    ice.frustumCulled=false;
    const geometry=new T.BufferGeometry();
    const data=new Float32Array((mobile?8200:18400)*3);
    for(let i=0;i<data.length;i+=3){
      data[i]=rand();data[i+1]=rand()**.92;data[i+2]=rand();
    }
    geometry.setAttribute('position',new T.BufferAttribute(data,3));
    const grains=new T.Points(geometry,new T.ShaderMaterial({
      transparent:true,depthWrite:false,uniforms,
      vertexShader:grainVertex,fragmentShader:grainFragment,
    }));
    grains.renderOrder=4;
    grains.frustumCulled=false;
    group.add(ice,grains);
  }
  return {group,uniform};
}

export function createWake(saturn,moon){
  const point=new T.Vector3();
  let wake=null,shown=false,extent=0;
  return {
    update(ctx) {
      shown=false;
      if(wake)wake.group.visible=false;
      const ring=saturn.ring;
      const gap=ring?.userData.ambientGap;
      if(!ctx.enabled||!gap||!ctx.seen(moon,.62))return '';
      const size=ctx.bounds(moon).radius;
      if(!wake)wake=build(ring,ctx.mobile);
      ring.updateWorldMatrix(true,false);
      point.copy(moon.root.position);
      ring.worldToLocal(point);
      const unit=moon.radius/saturn.radius;
      // The existing moon and gap use a greatly enlarged display scale. Only
      // the immediate neighbourhood of the moon is widened; the rest of the
      // ring and all star-transmission calculations keep physical radii.
      const detail=T.MathUtils.smoothstep(size,2,19);
      extent=unit*(2.25+2.3*detail);
      gap.set(point.x,point.y,extent,unit);
      const u=wake.uniform;
      const inverse=ring.getWorldQuaternion(new T.Quaternion()).invert();
      const sun=u.uSun.value.copy(saturn.sunDirection).applyQuaternion(inverse);
      const behind=point.dot(sun);
      const eclipse=behind<0&&point.lengthSq()-behind*behind<1;
      u.uShade.value=eclipse ? .115 : 1;
      u.uSize.value=T.MathUtils.clamp(size*.051,.65,4.);
      u.uBands.value=15*detail;
      u.uMoonZ.value=point.z;
      u.uClock.value=ctx.time%168;
      shown=wake.group.visible=true;
      return ctx.selected==='daphnis'?'冰环波浪 · 放大示意':'';
    },
    snapshot:()=>({shown,extent:shown?extent:0,ringCentre:shown?point.toArray():null})
  };
}
