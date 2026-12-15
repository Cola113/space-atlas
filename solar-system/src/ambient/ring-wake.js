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
  uniform vec3 uSun,uCam;
  uniform vec4 uGap;
  uniform float uMoonZ,uPolarRatio,uFade;
  uniform float uClock,uSide,uBands;
  float saturnShadow(vec3 p, vec3 lightDirection) {
    vec3 light=vec3(lightDirection.x,lightDirection.y,lightDirection.z/uPolarRatio);
    vec3 point=vec3(p.x,p.y,p.z/uPolarRatio);
    float lightLength=length(light);
    float along=dot(point,light)/lightLength;
    float closest=length(cross(point,light))/lightLength;
    float feather=.004+max(-along,0.)*.0006;
    return along<0.?smoothstep(1.-feather,1.+feather,closest):1.;
  }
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
    float lit=.32+.88*smoothstep(-.16,.39,light);
    float fold=smoothstep(.02,.31,-light)*(1.-smoothstep(.0,.27,abs(uSun.z)));
    float shadow=1.-.78*fold;
    float glint=pow(grain,9.)*.16;
    float facing=uSun.z*(uCam.z-vSurface.z);
    float faceTone=mix(.34,1.,smoothstep(-.02,.04,facing));
    float sunLift=.55+.45*sqrt(clamp(abs(uSun.z),0.,1.));
    vec3 c=vec3(.25,.218,.182)*(.44+streak+lanes+glint)*lit*shadow*faceTone*sunLift;
    float edge=1.-smoothstep(.12,.95,y);
    c+=vec3(.078,.070,.060)*edge*streak*lit*shadow*faceTone;
    float width=1.95+uBands;
    vec3 moon=(vec3(uGap.xy,uMoonZ)-vSurface)/uGap.w;
    float h=dot(moon,uSun);
    float beam=length(moon-h*uSun);
    c*=1.-.85*smoothstep(0.,1.,h)*(1.-smoothstep(.67,1.02+.012*h,beam));
    float planetOcc=mix(.14,1.,saturnShadow(vSurface,uSun));
    float a=vWeight*(1.-smoothstep(width*.59,width,y))*uFade;
    gl_FragColor=vec4(c*planetOcc,a);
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
    gl_PointSize=clamp((.38+.79*position.z)*uSize,.6,3.4);
    vGlow=position.z;
  }
`;
const grainFragment=`
  varying float vGlow,vWeight;
  varying vec3 vLocal,vSurface;
  uniform vec3 uSun,uCam;
  uniform float uPolarRatio,uFade;
  float saturnShadow(vec3 p, vec3 lightDirection) {
    vec3 light=vec3(lightDirection.x,lightDirection.y,lightDirection.z/uPolarRatio);
    vec3 point=vec3(p.x,p.y,p.z/uPolarRatio);
    float lightLength=length(light);
    float along=dot(point,light)/lightLength;
    float closest=length(cross(point,light))/lightLength;
    float feather=.004+max(-along,0.)*.0006;
    return along<0.?smoothstep(1.-feather,1.+feather,closest):1.;
  }
  void main(){
    float r=length(gl_PointCoord-.5);
    float a=(1.-smoothstep(.09,.50,r))*vWeight*(1.-smoothstep(.8,1.94,vLocal.y))*uFade;
    float facing=uSun.z*(uCam.z-vSurface.z);
    float faceTone=mix(.30,1.,smoothstep(-.02,.04,facing));
    float planetOcc=mix(.12,1.,saturnShadow(vSurface,uSun));
    vec3 ice=vec3(.66,.61,.53)*(.28+.62*vGlow)*faceTone*planetOcc;
    gl_FragColor=vec4(ice,.64*a);
    #include <colorspace_fragment>
  }
`;

function build(ring,mobile){
  const group=new T.Group();group.name='Keeler Gap · local ice waves';
  ring.add(group);
  const noise=turbulence(21056);
  const uniform={uGap:{value:ring.userData.ambientGap},uSun:{value:new T.Vector3()},
    uCam:{value:new T.Vector3(0,0,10)},uClock:{value:0},uSize:{value:1},uMoonZ:{value:0},
    uBands:{value:0},uNoise:{value:noise},uPolarRatio:{value:54364/60268},uFade:{value:1}};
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
  const invQuat=new T.Quaternion();
  let wake=null,shown=false,extent=0;
  return {
    update(ctx) {
      shown=false;
      if(wake)wake.group.visible=false;
      const ring=saturn.ring;
      const gap=ring?.userData.ambientGap;
      // Keep Saturn's global rings continuous from afar; only open the local
      // display-scaled Keeler Gap and 3D ice waves on close approach to Daphnis.
      const focused=ctx.selected==='daphnis'||ctx.selected==null;
      const minPx=focused?7:26;
      if(!ctx.enabled||!gap||!ctx.seen(moon,minPx))return '';
      const size=ctx.bounds(moon).radius;
      const fade=T.MathUtils.smoothstep(size,minPx,minPx+10);
      if(fade<=.001)return '';
      if(!wake)wake=build(ring,ctx.mobile);
      ring.updateWorldMatrix(true,false);
      point.copy(moon.root.position);
      ring.worldToLocal(point);
      const unit=moon.radius/saturn.radius;
      // The existing moon and gap use a greatly enlarged display scale. Only
      // the immediate neighbourhood of the moon is widened; the rest of the
      // ring and all star-transmission calculations keep physical radii.
      const detail=T.MathUtils.smoothstep(size,minPx,minPx+17);
      extent=unit*(2.25+2.3*detail)*fade;
      gap.set(point.x,point.y,extent,unit);
      const u=wake.uniform;
      ring.getWorldQuaternion(invQuat).invert();
      u.uSun.value.copy(saturn.sunDirection).applyQuaternion(invQuat);
      if(ctx.camera){
        u.uCam.value.copy(ctx.camera.position);
        ring.worldToLocal(u.uCam.value);
      }else{
        u.uCam.value.set(0,0,10);
      }
      u.uPolarRatio.value=saturn.shape?.[1]||54364/60268;
      u.uFade.value=fade;
      u.uSize.value=T.MathUtils.clamp(size*.048,.65,3.4);
      u.uBands.value=15*detail;
      u.uMoonZ.value=point.z;
      u.uClock.value=ctx.time%168;
      shown=wake.group.visible=true;
      return ctx.selected==='daphnis'?'冰环波浪 · 放大示意':'';
    },
    snapshot:()=>({shown,extent:shown?extent:0,ringCentre:shown?point.toArray():null})
  };
}
