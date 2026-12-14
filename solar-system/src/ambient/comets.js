import * as T from 'three';
import { AU_KM } from '../physics/definitions.js';
import { glow } from '../frontier/scene-kit.js';
import { comaField } from '../frontier/comet-coma.js';

export const cometNames=['halley','comet-67p','atlas3i'];
// A continuous display envelope, not a fit to production rates or magnitude.
// Far from the Sun the nucleus remains a normal inactive world.
export function cometActivity(id,au){
  const width=id==='atlas3i'?3.22:id==='comet-67p'?2.06:2.43;
  return 1-T.MathUtils.smoothstep(au,.81,width*2.19);
}
export function cometAxes(antiSolar,velocity){
  const x=antiSolar.clone().normalize();
  const y=velocity.clone().projectOnPlane(x);
  if(y.lengthSq()<1e-12)y.set(0,1,0).projectOnPlane(x);
  if(y.lengthSq()<1e-12)y.set(1,0,0).projectOnPlane(x);
  y.normalize();
  const z=new T.Vector3().crossVectors(x,y);
  return new T.Matrix4().makeBasis(x,y,z);
}

// A narrow ion spine and broader, arcing dust sheet. Only the cross-section
// faces the observer; both centrelines stay in the 3-D comet orbital plane.
const v=`
  uniform float uTime,uDust,uPower;
  uniform vec3 uEye;
  varying vec2 vStrip;
  void main(){
    float t=uv.x,side=uv.y*2.-1.;
    float reach=(.53+.47*uPower)*mix(6.4,4.5,uDust);
    float arc=-uDust*t*t*2.31;
    float kink=.023*sin(17.*t-uTime*.72)*t;
    vec3 p=vec3(.22+t*reach,kink+arc,.014*cos(uTime-.7+t*12.)*t);
    vec3 heading=normalize(vec3(reach,-4.62*t*uDust,0.));
    vec3 across=cross(normalize(uEye-p),heading);
    if(dot(across,across)<.0001)across=vec3(0.,0.,1.);
    float spread=mix(.068+.19*t,.135+.85*t,uDust);
    p+=side*spread*normalize(across);
    gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
    vStrip=vec2(t,side);
  }
`;
const f=`
  varying vec2 vStrip;
  uniform float uTime,uDust,uPower;
  void main(){
    float t=vStrip.x,s=vStrip.y;
    float wind=uTime*1.66-t*21.;
    s+=.086*sin(6.*t+wind*.26)+.043*sin(wind*1.2+1.1);
    float wisps=.52+.15*sin(s*39.+wind*.38+sin(s*9.+wind*.25))+.16*cos(s*17.+wind*.12);
    wisps+=.09*sin(s*70.+sin(t*27.-uTime*.52)+wind*1.7);
    float strand=exp(-pow(abs(s-.08*sin(wind))/.084,2.));
    float bed=exp(-s*s*mix(5.3,3.7,uDust));
    float fade=(1.-smoothstep(.06,1.,t))*smoothstep(0.,.10,t);
    float alpha=(bed*(.125+.28*wisps)+strand*.22*(1.-uDust))*fade*uPower;
    vec3 tint=mix(vec3(.29,.62,1.),vec3(.92,.75,.49),uDust);
    gl_FragColor=vec4(tint,alpha);
    #include <colorspace_fragment>
  }
`;
function comet(body,mobile) {
  const group=new T.Group();
  group.name=body.id+'-native-coma';
  body.root.add(group);
  const field=comaField(group,mobile?10000:18000);
  field.uniforms.uWide.value=1;
  const ice=glow(group,body.id==='atlas3i'?0x7ee7fb:0x99e1d6,1.7,.3);
  const fan=glow(group,0xffe2bf,.91,.12);
  const uEye={value:new T.Vector3()},uTime={value:0},uPower={value:0};
  for(let kind=0;kind<2;kind++){
    const strip=new T.Mesh(new T.PlaneGeometry(1,1,70,1),new T.ShaderMaterial({
      uniforms:{uEye,uTime,uPower,uDust:{value:kind}},
      vertexShader:v,fragmentShader:f,transparent:true,depthWrite:false,side:T.DoubleSide,
      blending:T.AdditiveBlending,
    }));
    strip.material.forceSinglePass=true;
    strip.frustumCulled=false;
    group.add(strip);
  }
  const velocity=new T.Vector3(),anti=new T.Vector3();
  function update(ctx,power,radius) {
    const far=T.MathUtils.clamp(Math.sqrt(5.5/Math.max(.08,radius)),1,5.5);
    group.visible=true;
    group.scale.setScalar(body.radius*2.43*far);
    anti.copy(body.sunDirection).negate();
    velocity.copy(body.physical.relativeVelocityKmS).applyMatrix3(ctx.rotation);
    group.quaternion.setFromRotationMatrix(cometAxes(anti,velocity));
    uEye.value.copy(ctx.camera.position);
    group.worldToLocal(uEye.value);
    uTime.value=ctx.time;
    uPower.value=power;
    field.uniforms.uTime.value=ctx.time*.147;
    field.uniforms.uActivity.value=power;
    field.uniforms.uKind.value=body.id==='atlas3i'?0:1;
    field.particles.visible=radius>2.1;
    ice.material.opacity=(.21+.17*power)*power;
    fan.material.opacity=.18*power;
  }
  return {group,update};
}

export function createComets(objects){
  const entries=new Map();
  let shown={};
  return {
    update(ctx){
      shown={};
      for(const id of cometNames){
        const body=objects.get(id);
        let entry=entries.get(id);
        if(entry)entry.group.visible=false;
        if(!ctx.enabled||!ctx.seen(body,.07))continue;
        const au=body.physical.relativeKm.length()/AU_KM;
        const power=cometActivity(id,au);
        if(power<.012)continue;
        if(!entry){entry=comet(body,ctx.mobile);entries.set(id,entry)}
        entry.update(ctx,power,ctx.bounds(body).radius);
        shown[id]={au,power,antiSolar:body.sunDirection.clone().negate().toArray()};
      }
      return shown[ctx.selected]?'彗发和双尾 · 示意':'';
    },snapshot:()=>shown
  };
}
