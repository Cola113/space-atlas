import * as T from 'three';
import { SunPosition } from 'astronomy-engine';
import { equatorialDirection } from '../sky-coordinates.js';
import { random } from '../frontier/scene-kit.js';
import { showerAt } from './showers.js';

const vertex=`
  attribute vec3 aStart,aIncoming;
  attribute vec4 aClock;
  uniform float uNow;
  uniform float uScale;
  uniform vec2 uPixel;
  uniform vec3 uSun;
  varying vec4 vTail;
  varying float vLife;
  vec3 place(float t) {
    // Keep entries tightly bound to the upper atmosphere (mesopause/thermosphere)
    // along the radiant bearing. Schematic orbital scale, not a measured trail.
    vec3 p=normalize(aStart+aIncoming*t);
    p*=mix(1.0168,1.0124,clamp(t,0.,1.));
    p.y*=.99665;
    return p;
  }
  void main(){
    float age=(uNow-aClock.x)/max(.01,aClock.y);
    float f=uv.x;
    float t=age-f*.66;
    vec3 p=place(t);
    vec4 eye=projectionMatrix*modelViewMatrix*vec4(p,1.);
    vec4 next=projectionMatrix*modelViewMatrix*vec4(place(t+.012),1.);
    vec2 dir=(next.xy*eye.w-eye.xy*next.w)/uPixel;
    float side=2.*uv.y-1.;
    vec2 transverse=vec2(-dir.y,dir.x)/max(.000001,length(dir));
    // Crisp ~1.4px optical needle tapering smoothly into a slender wake.
    float taper=.44+.56*exp(-f*1.65);
    float halfWidth=(1.85+1.15*aClock.z)*taper;
    eye.xy+=side*transverse*uPixel*halfWidth*eye.w;
    gl_Position=eye;
    float night=1.-smoothstep(-.06,.04,dot(normalize(p),uSun));
    // Real meteor light curves brighten into denser air, peak near burnout,
    // and leave a brief delicate ionized afterglow.
    float entryCurve=smoothstep(0.,.12,t)*(.62+.38*smoothstep(.15,.68,t))*(1.-smoothstep(.88,1.,t));
    float windowFade=smoothstep(0.,.07,age)*(1.-smoothstep(.96,1.45,age));
    vLife=night*entryCurve*windowFade*uScale;
    vTail=vec4(side,f,aClock.z,aClock.w);
  }
`;
const fragment=`
  varying vec4 vTail;
  varying float vLife;
  void main(){
    float x=vTail.x,u=vTail.y;
    float lead=smoothstep(0.,.04,u);
    float tail=lead*pow(max(0.,1.-u),1.75);
    float filament=exp(-x*x*6.5)*tail;
    float aura=exp(-x*x*1.8)*tail*.22;
    float tip=exp(-x*x*10.-pow((u-.042)*11.,2.))*.44;
    float intensity=filament*1.08+aura+tip;
    float alpha=vLife*intensity*(.74+.56*vTail.z);
    if(alpha<.002)discard;
    // Natural incandescent ivory-white core with delicate [O I] pale emerald or
    // warm amber atmospheric ionization tint in the slender wake.
    vec3 wakeTint=mix(vec3(.98,.82,.58),vec3(.68,.96,.84),vTail.w);
    vec3 coreTint=vec3(1.,.97,.90);
    float hot=clamp(exp(-u*4.2)*.75+exp(-x*x*8.5)*.55,0.,1.);
    vec3 c=mix(wakeTint,coreTint,hot);
    gl_FragColor=vec4(c,min(1.,alpha));
    #include <colorspace_fragment>
  }
`;
const count=20;
function createRibbons(earth) {
  const geometry=new T.InstancedBufferGeometry();
  const plane=new T.PlaneGeometry(1,1,32,1);
  geometry.index=plane.index;
  geometry.setAttribute('position',plane.attributes.position);
  geometry.setAttribute('uv',plane.attributes.uv);
  const starts=new T.InstancedBufferAttribute(new Float32Array(count*3),3);
  const directions=new T.InstancedBufferAttribute(new Float32Array(count*3),3);
  const times=new T.InstancedBufferAttribute(new Float32Array(count*4),4);
  for(let i=0;i<count;i++)times.setX(i,-100);
  geometry.setAttribute('aStart',starts);
  geometry.setAttribute('aIncoming',directions);
  geometry.setAttribute('aClock',times);
  geometry.instanceCount=count;
  const uniforms={uNow:{value:0},uScale:{value:1},uPixel:{value:new T.Vector2()},uSun:{value:earth.sunDirection}};
  const ribbons=new T.Mesh(geometry,new T.ShaderMaterial({
    vertexShader:vertex,fragmentShader:fragment,uniforms,
    transparent:true,side:T.DoubleSide,depthWrite:false,blending:T.AdditiveBlending,
  }));
  ribbons.scale.setScalar(earth.radius);
  ribbons.frustumCulled=false;
  ribbons.material.forceSinglePass=true;
  ribbons.renderOrder=5;
  ribbons.name='earth-atmospheric-entries';
  earth.root.add(ribbons);
  let index=0;
  return {
    ribbons,uniforms,
    reset(){
      for(let i=0;i<count;i++)times.setX(i,-100);
      times.needsUpdate=true;
    },
    launch(start,delta,now,duration,power,colour){
      starts.setXYZ(index,...start.toArray());
      directions.setXYZ(index,...delta.toArray());
      times.setXYZW(index,now,duration,power,colour);
      starts.needsUpdate=directions.needsUpdate=times.needsUpdate=true;
      index=(index+1)%count;
    },
    active(now){
      let n=0;
      for(let i=0;i<count;i++)if(now-times.getX(i)<times.getY(i)*1.45)n++;
      return n;
    }
  };
}

export function createMeteors(earth) {
  let field,now=0,next=.18,day=null,stream=null,shown=0;
  const rand=random(3200);
  const eye=new T.Vector3(),normal=new T.Vector3(),radiant=new T.Vector3();
  const across=new T.Vector3(),up=new T.Vector3(),delta=new T.Vector3(),end=new T.Vector3();
  const tangent=new T.Vector3(),crossView=new T.Vector3();
  function launch(ctx) {
    eye.copy(ctx.camera.position).sub(earth.root.position);
    const minCos=earth.radius/eye.length();
    eye.normalize();
    across.set(1,0,0).applyQuaternion(ctx.camera.quaternion).projectOnPlane(eye).normalize();
    up.crossVectors(eye,across);
    const shower=stream&&rand()<.9;
    if(shower)equatorialDirection(stream.ra*Math.PI/180,stream.dec*Math.PI/180,radiant).applyMatrix3(ctx.rotation);
    for(let k=0;k<120;k++){
      const az=rand()*Math.PI*2,cosine=Math.min(.985,minCos+.06+rand()*(1-minCos-.09));
      const sine=Math.sqrt(Math.max(0,1-cosine*cosine));
      normal.copy(eye).multiplyScalar(cosine).addScaledVector(across,sine*Math.cos(az)).addScaledVector(up,sine*Math.sin(az));
      if(normal.dot(earth.sunDirection)>-.045)continue;
      if(!shower)radiant.copy(across).multiplyScalar(rand()-.5).addScaledVector(up,rand()-.5).addScaledVector(eye,rand()-.5).normalize();
      const incidence=normal.dot(radiant);
      if(incidence<.06||incidence>.82)continue;
      delta.copy(radiant).multiplyScalar(-(.13+.13*rand()));
      end.copy(normal).add(delta).normalize();
      if(end.dot(earth.sunDirection)>-.02 || end.dot(eye)<minCos+.035)continue;
      // Reject strongly foreshortened paths that collapse into hovering dots.
      tangent.copy(end).sub(normal).normalize();
      if(crossView.crossVectors(tangent,eye).length()<.52)continue;
      const power=.42+.38*rand()+.45*rand()**2.8;
      field.launch(normal,delta,now,.50+.38*rand(),power,rand());
      return true;
    }
    return false;
  }
  return {
    update(ctx){
      if(field)field.ribbons.visible=false;
      shown=0;
      if(!ctx.enabled||ctx.observed||!ctx.seen(earth,14))return '';
      if(!field)field=createRibbons(earth);
      const nextDay=Math.floor(ctx.date/86400000);
      if(nextDay!==day){
        stream=showerAt(SunPosition(ctx.frame.time.astronomy).elon);
        if(day!==null&&Math.abs(day-nextDay)>2)field.reset();
        day=nextDay;
      }
      if(ctx.step>0){
        now+=ctx.step;
        if(now>=next){
          const good=launch(ctx);
          next=now+(good?(.58+.66*rand())/(.22+3.4*(stream?.strength||0)):.12);
        }
      }
      shown=field.active(now);
      const scale=T.MathUtils.smoothstep(ctx.bounds(earth).radius,14,56);
      field.ribbons.visible=shown>0&&scale>.01;
      field.uniforms.uNow.value=now;
      field.uniforms.uScale.value=scale;
      field.uniforms.uPixel.value.set(2/ctx.width,2/ctx.height);
      return shown&&scale>.01&&ctx.selected==='earth'?(stream?stream.name+'流星雨 · 示意':'偶发流星 · 示意'):'';
    },
    snapshot:()=>({shower:stream?.name??null,shown,now})
  };
}
