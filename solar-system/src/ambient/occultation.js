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
  attribute vec3 aTint;
  attribute float aFlux;
  varying vec3 vTint;
  varying float vLight;
  void main(){
    vec3 direction=mat3(viewMatrix)*uSky*position;
    gl_Position=projectionMatrix*vec4(direction,1.);
    gl_Position.z=gl_Position.w*.999999;
    gl_PointSize=29.;
    vLight=aFlux;
    vTint=aTint;
  }
`;
const fragment=`
  varying vec3 vTint;
  varying float vLight;
  void main(){
    vec2 p=(gl_PointCoord-.5)*2.;
    float r=dot(p,p);
    float diffraction=exp(-min(abs(p.x),abs(p.y))*52.)*exp(-r*8.);
    float flux=exp(-r*95.)+.18*exp(-r*8.)+.19*diffraction;
    gl_FragColor=vec4(vTint,clamp(vLight*flux,0.,1.));
    #include <colorspace_fragment>
  }
`;

// Enhance a small subset of exactly the same HYG stars the orbit renderer
// draws. Never introduce a test star, move the sky or alter apparent dates.
const maxStars=64;
function glints(ring,rotation){
  const positions=new T.BufferAttribute(new Float32Array(3*maxStars),3);
  const colours=new T.BufferAttribute(new Float32Array(3*maxStars),3);
  const flux=new T.BufferAttribute(new Float32Array(maxStars),1);
  const geometry=new T.BufferGeometry().setAttribute('position',positions)
    .setAttribute('aTint',colours).setAttribute('aFlux',flux);
  const points=new T.Points(geometry,new T.ShaderMaterial({
    uniforms:{uSky:{value:rotation}},vertexShader:vertex,fragmentShader:fragment,
    transparent:true,depthWrite:false,blending:T.AdditiveBlending
  }));
  points.name='Ring occultation · catalogue contrast';
  points.renderOrder=6;
  points.frustumCulled=false;
  ring.add(points);
  return {points,positions,colours,flux,geometry};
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
        for(let i=0;i<source.position.count;i++)if(source.starSize.getX(i)>1.301)bright.push(i);
        bright.sort((a,b)=>source.starSize.getX(b)-source.starSize.getX(a));
      }
      ring.updateWorldMatrix(true,false);
      ring.worldToLocal(eye.copy(ctx.camera.position));
      local.setFromMatrix4(m.makeRotationFromQuaternion(ring.getWorldQuaternion(rot).invert())).multiply(ctx.rotation);
      view.setFromMatrix4(ctx.camera.matrixWorldInverse).multiply(ctx.rotation);
      // In a narrow portrait view the rings cover much less sky. Admit
      // some fainter catalogue members there instead of adding a fake star.
      const aperture=ctx.selected==='saturn'?T.MathUtils.smoothstep(ctx.bounds(saturn).radius/ctx.height,.08,.156):1;
      const minimum=1.301+aperture*.079;
      for(const i of bright){
        if(source.starSize.getX(i)<=minimum)break;
        dir.fromBufferAttribute(source.position,i).applyMatrix3(view);
        if(dir.z>=0)continue;
        dir.applyMatrix4(ctx.camera.projectionMatrix);
        if(Math.abs(dir.x)>1.02||Math.abs(dir.y)>1.02)continue;
        const x=(dir.x+1)*ctx.width*.5,y=(1-dir.y)*ctx.height*.5;
        dir.fromBufferAttribute(source.position,i).applyMatrix3(local);
        const hit=ringRay(eye,dir,saturn.opticalDepthAt);
        if(!hit)continue;
        const n=stars.length;
        const brightness=T.MathUtils.smoothstep(source.starSize.getX(i),minimum,minimum+.216);
        marks.positions.copyAt(n,source.position,i);
        tint.fromBufferAttribute(source.starColour,i);
        tint.multiplyScalar(1/Math.max(tint.x,tint.y,tint.z));
        marks.colours.setXYZ(n,tint.x,tint.y,tint.z);
        marks.flux.setX(n,hit.transmission*brightness*hit.edge*2.68);
        stars.push({index:i,x,y,...hit});
        if(stars.length===maxStars)break;
      }
      if(!stars.length)return '';
      marks.positions.needsUpdate=marks.colours.needsUpdate=marks.flux.needsUpdate=true;
      marks.geometry.setDrawRange(0,stars.length);
      marks.points.visible=true;
      return ctx.selected==='saturn'&&stars.some(s=>s.edge===1)?'星环掩星 · 对比增强':'';
    },
    snapshot:()=>stars
  };
}
