import * as T from 'three';
import { SATURN_EQUATORIAL_KM, RING_INNER_KM, RING_OUTER_KM } from '../ring-optics.js';

// Camera and unit catalogue direction in the ring's XYZ frame. Only a real
// intersection ahead of the viewer counts; Saturn itself can hide the star.
// Use the physical profile even near the visually widened Daphnis gap.
export function ringRay(eye,dir,depth){
  if(Math.abs(dir.z)<1e-7)return null;
  const t=-eye.z/dir.z;
  if(t<=0)return null;
  const radiusKm=SATURN_EQUATORIAL_KM*Math.hypot(eye.x+t*dir.x,eye.y+t*dir.y);
  const pad=5300;
  if(radiusKm<RING_INNER_KM-pad||radiusKm>RING_OUTER_KM+pad)return null;
  const b=1/.902;
  const projection=eye.x*dir.x+eye.y*dir.y+eye.z*dir.z*b*b;
  if(projection<0 && eye.x**2+eye.y**2+(eye.z*b)**2-
    projection**2/(dir.x**2+dir.y**2+(dir.z*b)**2)<1)return null;
  const transmission=Math.exp(-depth(radiusKm)/Math.max(.0001,Math.abs(dir.z)));
  const edge=T.MathUtils.smoothstep(radiusKm,RING_INNER_KM-pad,RING_INNER_KM)*
    (1-T.MathUtils.smoothstep(radiusKm,RING_OUTER_KM,RING_OUTER_KM+pad));
  return {radiusKm,transmission,edge};
}

const vertex=`
  uniform mat3 uSky;
  uniform float uPixelRatio;
  attribute vec3 aTint;
  attribute float aFlux;
  attribute float aSize;
  varying vec3 vTint;
  varying float vLight;
  varying float vRadius;
  void main(){
    vec3 direction=mat3(viewMatrix)*uSky*position;
    gl_Position=projectionMatrix*vec4(direction,1.);
    gl_Position.z=gl_Position.w*.999999;
    float extent=mix(3.4,7.4,aSize);
    gl_PointSize=extent*uPixelRatio;
    vRadius=extent/mix(.48,.78,aSize);
    vLight=aFlux;
    vTint=aTint;
  }
`;
const fragment=`
  varying vec3 vTint;
  varying float vLight;
  varying float vRadius;
  void main(){
    vec2 offset=(gl_PointCoord-.5)*vRadius;
    float r2=dot(offset,offset);
    float core=exp(-.58*r2)+.08*exp(-.09*r2);
    float alpha=clamp(vLight*core,0.,1.);
    if(alpha<.003)discard;
    gl_FragColor=vec4(vTint,alpha);
    #include <colorspace_fragment>
  }
`;

// Gently recover natural starlight for bright HYG stars seen directly through
// Saturn's visible ring bands (C ring through A ring) without synthetic spikes
// or blowing up faint stars in the empty gaps around the planet.
const VISIBLE_RING_INNER_KM=74491;
const VISIBLE_RING_OUTER_KM=136770;
const maxStars=64;
function glints(ring,rotation){
  const positions=new T.BufferAttribute(new Float32Array(3*maxStars),3);
  const colours=new T.BufferAttribute(new Float32Array(3*maxStars),3);
  const flux=new T.BufferAttribute(new Float32Array(maxStars),1);
  const sizes=new T.BufferAttribute(new Float32Array(maxStars),1);
  const geometry=new T.BufferGeometry().setAttribute('position',positions)
    .setAttribute('aTint',colours).setAttribute('aFlux',flux).setAttribute('aSize',sizes);
  const points=new T.Points(geometry,new T.ShaderMaterial({
    uniforms:{uSky:{value:rotation},uPixelRatio:{value:typeof window!=='undefined'?Math.min(window.devicePixelRatio||1,2):1}},
    vertexShader:vertex,fragmentShader:fragment,
    transparent:true,depthWrite:false,blending:T.AdditiveBlending
  }));
  points.name='Ring occultation · catalogue contrast';
  points.renderOrder=6;
  points.frustumCulled=false;
  ring.add(points);
  return {points,positions,colours,flux,sizes,geometry};
}

export function createOccultation(saturn,sky){
  let marks,catalogue,bright=[],stars=[];
  const eye=new T.Vector3(),dir=new T.Vector3(),tint=new T.Vector3();
  const local=new T.Matrix3(),view=new T.Matrix3(),rot=new T.Quaternion(),m=new T.Matrix4();
  return {
    update(ctx){
      stars=[];
      if(marks)marks.points.visible=false;
      const ring=saturn.ring;
      if(!ctx.enabled||!ring?.visible||!saturn.opticalDepthAt||!ctx.seen(saturn,15))return '';
      if(!marks)marks=glints(ring,ctx.rotation);
      const source=sky.catalogueAttributes;
      if(catalogue!==source){
        catalogue=source;
        bright=[];
        for(let i=0;i<source.position.count;i++)if(source.starSize.getX(i)>1.34)bright.push(i);
        bright.sort((a,b)=>source.starSize.getX(b)-source.starSize.getX(a));
      }
      ring.updateWorldMatrix(true,false);
      ring.worldToLocal(eye.copy(ctx.camera.position));
      local.setFromMatrix4(m.makeRotationFromQuaternion(ring.getWorldQuaternion(rot).invert())).multiply(ctx.rotation);
      view.setFromMatrix4(ctx.camera.matrixWorldInverse).multiply(ctx.rotation);
      let drawn=0,notable=false;
      for(const i of bright){
        const starSize=source.starSize.getX(i);
        dir.fromBufferAttribute(source.position,i).applyMatrix3(view);
        if(dir.z>=0)continue;
        dir.applyMatrix4(ctx.camera.projectionMatrix);
        if(Math.abs(dir.x)>1.02||Math.abs(dir.y)>1.02)continue;
        const x=(dir.x+1)*ctx.width*.5,y=(1-dir.y)*ctx.height*.5;
        dir.fromBufferAttribute(source.position,i).applyMatrix3(local);
        const hit=ringRay(eye,dir,saturn.opticalDepthAt);
        if(!hit)continue;
        stars.push({index:i,x,y,...hit});
        // Only lift stars inside the actual C–A ring span, preserving real
        // magnitude ordering and avoiding glaring halos in empty gaps.
        const band=T.MathUtils.smoothstep(hit.radiusKm,VISIBLE_RING_INNER_KM-1400,VISIBLE_RING_INNER_KM+1200)
          *(1-T.MathUtils.smoothstep(hit.radiusKm,VISIBLE_RING_OUTER_KM-1200,VISIBLE_RING_OUTER_KM+1400));
        const magWeight=T.MathUtils.smoothstep(starSize,1.42,1.72);
        const lift=hit.transmission*band*magWeight*.55;
        if(lift>.015&&drawn<maxStars){
          marks.positions.copyAt(drawn,source.position,i);
          tint.fromBufferAttribute(source.starColour,i);
          marks.colours.setXYZ(drawn,tint.x,tint.y,tint.z);
          marks.flux.setX(drawn,lift);
          marks.sizes.setX(drawn,T.MathUtils.clamp((starSize-1.42)/.4,0,1));
          drawn++;
          if(lift>.14&&band>.5&&hit.transmission>.08&&hit.transmission<.96)notable=true;
        }
        if(stars.length===maxStars)break;
      }
      if(!drawn)return '';
      marks.positions.needsUpdate=marks.colours.needsUpdate=marks.flux.needsUpdate=marks.sizes.needsUpdate=true;
      marks.geometry.setDrawRange(0,drawn);
      marks.points.visible=true;
      return ctx.selected==='saturn'&&notable?'星环掩星 · 对比增强':'';
    },
    snapshot:()=>stars
  };
}
