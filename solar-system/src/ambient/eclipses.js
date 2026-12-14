import * as T from 'three';
import { physicalAxes, physicalGeometryRotation, MOON_TRANSIT_GLSL } from '../moon-transits.js';
import { physicalData } from '../physical-scale.js';

// These three events use the shared observation frame, never the widened
// display orbits or a random activity timer. Work in the occluder's frame
// so a ray transformed by the inverse semiaxes sees a unit sphere.
const pairs=[['earth','moon'],['moon','earth'],['phobos','mars']];
const sunRadius=physicalData.sun.radiusKm;

export function diskCovered(s,m,d) {
  if(d>=s+m)return 0;
  if(d<=Math.abs(s-m))return Math.min(1,m*m/(s*s));
  const angle=(x,y)=>Math.acos(T.MathUtils.clamp((d*d+x*x-y*y)/(2*d*x),-1,1));
  const lens=.5*Math.sqrt(Math.max(0,(-d+s+m)*(d+s-m)*(d-s+m)*(d+s+m)));
  return T.MathUtils.clamp((s*s*angle(s,m)+m*m*angle(m,s)-lens)/(Math.PI*s*s),0,1);
}

export function eclipseGeometry(frame,targetId,blockerId) {
  const body=frame.bodies.get(targetId),blocker=frame.bodies.get(blockerId);
  if(!body||!blocker)return null;
  const sun=frame.bodies.get('sun').positionKm.clone().sub(body.positionKm);
  const offset=blocker.positionKm.clone().sub(body.positionKm);
  const targetAxes=physicalAxes(targetId),axes=physicalAxes(blockerId);
  const distance=offset.length(),sunDistance=sun.length();
  if(distance>=sunDistance||sun.dot(offset)<=0)return null;
  const solar=Math.asin(sunRadius/sunDistance);
  const maxRadius=Math.max(...targetAxes);
  if(sun.angleTo(offset)>solar+Math.asin((Math.max(...axes)+maxRadius)/distance))return null;
  const inverse=physicalGeometryRotation(blocker.orientation).invert();
  const transform=new T.Matrix3().setFromMatrix4(new T.Matrix4().makeRotationFromQuaternion(
    inverse.clone().multiply(physicalGeometryRotation(body.orientation))
  )).multiplyScalar(targetAxes[0]);
  const inverseAxes=new T.Vector3(1/axes[0],1/axes[1],1/axes[2]);
  sun.applyQuaternion(inverse);
  offset.applyQuaternion(inverse);
  const apparent=offset.clone().multiply(inverseAxes);
  const angularRadius=Math.asin(1/apparent.length());
  const separation=apparent.angleTo(sun.clone().multiply(inverseAxes));
  const parallax=Math.asin(maxRadius/distance);
  const peak=diskCovered(solar,angularRadius,Math.max(0,separation-parallax));
  if(peak<.0001)return null;
  const centre=diskCovered(solar,angularRadius,separation);
  const full=angularRadius>=separation+solar+parallax;
  return {sun,offset,inverseAxes,transform,centre,peak,full};
}

const vertex=`
  uniform mat3 uSurface;
  varying vec3 vPoint;
  void main() {
    vPoint=uSurface*position;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }
`;
const shadow=MOON_TRANSIT_GLSL+`
  varying vec3 vPoint;
  uniform vec3 uSunKm,uCentre,uInverseAxes;
  uniform float uSolarRadius,uLunar,uPhobos;
  void main(){
    vec3 sun=uSunKm-vPoint;
    vec3 target=(uCentre-vPoint)*uInverseAxes;
    vec3 dir=normalize(sun*uInverseAxes);
    vec3 occ=normalize(target);
    float m=asin(1./length(target));
    float s=asin(uSolarRadius/length(sun));
    float separation=atan(length(cross(occ,dir)),dot(occ,dir));
    float blocked=moonDiskCoverage(s,m,separation);
    if(blocked<.0001)discard;
    float day=smoothstep(-.03,.04,dot(normalize(vPoint),normalize(sun)));
    if(uPhobos>.5)day=1.;
    // Filter all *visible* layers, including the constantly moving cloud deck.
    // Multiplicative attenuation keeps relief and craters in a copper Moon.
    // This tint indicates refracted light; it is not a measured Danjon value.
    float inside=smoothstep(-.0005,.006,m-s-separation);
    vec3 dark=mix(vec3(.12),vec3(.232,.25,.272),uPhobos);
    dark=mix(dark,mix(vec3(.71,.31,.19),vec3(.515,.146,.072),inside),uLunar);
    float strength=1.-pow(max(0.,1.-blocked),.73);
    gl_FragColor=vec4(mix(vec3(1.),dark,strength*day),1.);
  }
`;

function makeLayer(body) {
  const u={uSunKm:{value:new T.Vector3()},uCentre:{value:new T.Vector3()},uInverseAxes:{value:new T.Vector3()},
    uSurface:{value:new T.Matrix3()},uSolarRadius:{value:sunRadius},
    uLunar:{value:body.id==='moon'?1:0},uPhobos:{value:body.id==='phobos'?1:0}};
  const material=new T.ShaderMaterial({
    uniforms:u,vertexShader:vertex,fragmentShader:shadow,transparent:true,
    depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2,
    blending:T.CustomBlending,blendEquation:T.AddEquation,blendSrc:T.DstColorFactor,blendDst:T.ZeroFactor,
  });
  const layer=new T.Mesh(body.mesh.geometry,material);
  layer.name='orbit-eclipse-'+body.id;
  layer.renderOrder=2;
  layer.scale.setScalar(body.id==='earth'?1.003:1.0002);
  body.mesh.add(layer);
  return layer;
}

export function createEclipses(objects) {
  const layers=new Map();
  let active={};
  return {
    update(ctx) {
      active={};
      for(const [id,occluder] of pairs){
        const body=objects.get(id);
        let layer=layers.get(id);
        if(layer)layer.visible=false;
        if(!ctx.enabled||!ctx.seen(body,.75))continue;
        const state=eclipseGeometry(ctx.frame,id,occluder);
        if(!state)continue;
        if(!layer){layer=makeLayer(body);layers.set(id,layer)}
        layer.geometry=body.mesh.geometry;
        layer.visible=true;
        const u=layer.material.uniforms;
        u.uSunKm.value.copy(state.sun);
        u.uCentre.value.copy(state.offset);
        u.uInverseAxes.value.copy(state.inverseAxes);
        u.uSurface.value.copy(state.transform);
        const label=id==='earth'?'日食 · 月影扫过地球':
          id==='moon'?(state.full?'月全食 · 地影中的月亮':'月食 · 地影掠过月面'):
          state.full?'火星挡住了太阳':'火星遮住部分太阳';
        active[id]={label,occluder,centre:state.centre,peak:state.peak,full:state.full};
      }
      if(ctx.selected==='mars'&&active.phobos)return '火卫一进入火星阴影';
      return active[ctx.selected]?.label||'';
    },
    snapshot:()=>active
  };
}
