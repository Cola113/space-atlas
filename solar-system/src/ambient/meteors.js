import * as T from 'three';
import { SunPosition } from 'astronomy-engine';
import { equatorialDirection } from '../sky-coordinates.js';
import { random } from '../frontier/scene-kit.js';
import { showerAt } from './showers.js';

const vertex=`
  attribute vec3 aStart,aIncoming;
  attribute vec4 aClock;
  uniform float uNow;
  uniform vec2 uPixel;
  uniform vec3 uSun;
  varying vec4 vTail;
  varying float vLife;
  vec3 place(float t) {
    // Compress the projected path onto a thin atmospheric band, maintaining
    // the radiant bearing along the Earth's curvature. Not a measured trail.
    vec3 p=normalize(aStart+aIncoming*t);
    p*=mix(1.033,1.012,t);
    p.y*=.99665;
    return p;
  }
  void main(){
    float age=(uNow-aClock.x)/max(.01,aClock.y);
    float f=uv.x;
    float t=age-f*.55+.073;
    vec3 p=place(t);
    vec4 eye=projectionMatrix*modelViewMatrix*vec4(p,1.);
    vec4 next=projectionMatrix*modelViewMatrix*vec4(place(t+.015),1.);
    vec2 dir=(next.xy*eye.w-eye.xy*next.w)/uPixel;
    float side=2.*uv.y-1.;
    vec2 transverse=vec2(-dir.y,dir.x)/max(.000001,length(dir));
    eye.xy+=side*transverse*uPixel*(4.9+3.7*aClock.z)*eye.w;
    gl_Position=eye;
    float shade=1.-smoothstep(-.085,.08,dot(normalize(p),uSun));
    vLife=shade*smoothstep(0.,.09,t)*(1.-smoothstep(.87,1.,t))*
      smoothstep(.0,.14,age)*(1.-smoothstep(.99,1.49,age));
    vTail=vec4(side,f,aClock.z,aClock.w);
  }
`;
const fragment=`
  varying vec4 vTail;
  varying float vLife;
  void main(){
    float x=vTail.x,t=vTail.y-.1327;
    float light=smoothstep(-.07,.0,t)*pow(max(0.,1.-max(0.,t)*1.16),2.);
    float head=exp(-x*x*8.-t*t*404.);
    float blade=exp(-x*x*117.)+.24*exp(-x*x*5.7);
    float alpha=vLife*(light*blade+1.21*head)*vTail.z;
    if(alpha<.002)discard;
    vec3 blue=mix(vec3(.34,.64,1.),vec3(.38,.96,.82),vTail.w);
    vec3 c=mix(blue,vec3(1.,.83,.55),head*.91);
    c+=vec3(.55,.6,.59)*light*exp(-x*x*65.);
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
  const uniforms={uNow:{value:0},uPixel:{value:new T.Vector2()},uSun:{value:earth.sunDirection}};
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
  let field,now=0,next=.23,day=null,stream=null,shown=0;
  const rand=random(3200);
  const eye=new T.Vector3(),normal=new T.Vector3(),radiant=new T.Vector3();
  const across=new T.Vector3(),up=new T.Vector3(),delta=new T.Vector3(),end=new T.Vector3();
  function launch(ctx) {
    eye.copy(ctx.camera.position).sub(earth.root.position);
    const minCos=earth.radius/eye.length();
    eye.normalize();
    across.set(1,0,0).applyQuaternion(ctx.camera.quaternion).projectOnPlane(eye).normalize();
    up.crossVectors(eye,across);
    const shower=stream&&rand()<.91;
    if(shower)equatorialDirection(stream.ra*Math.PI/180,stream.dec*Math.PI/180,radiant).applyMatrix3(ctx.rotation);
    for(let k=0;k<104;k++){
      const az=rand()*Math.PI*2,cosine=Math.min(.99,minCos+rand()*(1-minCos)-.13);
      const sine=Math.sqrt(1-cosine*cosine);
      normal.copy(eye).multiplyScalar(cosine).addScaledVector(across,sine*Math.cos(az)).addScaledVector(up,sine*Math.sin(az));
      if(normal.dot(earth.sunDirection)>.012)continue;
      if(!shower)radiant.copy(across).multiplyScalar(rand()-.5).addScaledVector(up,rand()-.5).addScaledVector(eye,rand()-.5).normalize();
      const incidence=normal.dot(radiant);
      if(incidence<.028||incidence>.88)continue;
      delta.copy(radiant).multiplyScalar(-(.156+.29*rand()));
      end.copy(normal).add(delta).normalize();
      if(end.dot(earth.sunDirection)>.025 || end.dot(eye)<minCos-.105)continue;
      field.launch(normal,delta,now,.56+.64*rand(),.64+.45*rand()+.66*rand()**5,rand());
      return true;
    }
    return false;
  }
  return {
    update(ctx){
      if(field)field.ribbons.visible=false;
      shown=0;
      if(!ctx.enabled||ctx.observed||!ctx.seen(earth,7))return '';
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
          next=now+(good?(.63+.77*rand())/(.36+5.34*(stream?.strength||0)):.15);
        }
      }
      shown=field.active(now);
      field.ribbons.visible=shown>0;
      field.uniforms.uNow.value=now;
      field.uniforms.uPixel.value.set(2/ctx.width,2/ctx.height);
      return shown&&ctx.selected==='earth'?(stream?stream.name+'流星雨 · 示意':'偶发流星 · 示意'):'';
    },
    snapshot:()=>({shower:stream?.name??null,shown,now})
  };
}
