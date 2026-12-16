import * as T from 'three';
import { bodies } from '../data.js';
import { buildDust } from '../ambient/dust-arcs.js';
import { physicalDefinitions } from '../physics/definitions.js';
import { meanMotion } from '../physics/mean-motion.js';
import { bodyOrientation } from '../physics/orientation.js';
import { physicalGeometryRotation } from '../moon-transits.js';
import { createRingSystemGeometry, ringSystems } from '../ring-systems.js';

// Draw the measured annuli with a simplified normal-incidence contrast so
// the much fainter dust beyond them is visible in the same comparison.
function mainRings(){
  const mesh=new T.Mesh(createRingSystemGeometry(ringSystems.saturn,144),new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,
    vertexShader:`
      attribute vec4 aRingProfile;
      varying vec2 optics;
      void main(){
        optics=aRingProfile.xy;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 optics;
      void main(){
        gl_FragColor=vec4(vec3(.46,.401,.32)*optics.y,1.-exp(-1.8*optics.x));
        #include <colorspace_fragment>
      }`
  }));
  mesh.material.forceSinglePass=true;
  mesh.rotation.x=-Math.PI/2;
  return mesh;
}

export function buildEncounter(ui){
  const km=physicalDefinitions.bodies.saturn.radius.semiAxesKm[0];
  const saturn=ui.mesh('saturn');
  ui.scene.add(mainRings());
  const basis=physicalGeometryRotation(bodyOrientation('saturn',ui.epoch)).invert();
  const moons=bodies.filter(b=>b.dustDegrees).sort((a,b)=>a.dustDegrees-b.dustDegrees);
  const entries=moons.map(body=>{
    const mesh=ui.mesh(body.id,.085);
    const {cloud,uniforms}=buildDust(body);
    uniforms.width.value=.04;
    ui.scene.add(cloud);
    const tag=ui.tag(mesh,body.name+' · '+body.dustDegrees+'°',17);
    return {mesh,cloud,uniforms,tag};
  });
  ui.duration=40;
  ui.title('一段弧，还是一整圈？');
  ui.note('从当前日期推演 24 小时 · 平均轨道，卫星放大，尘带加宽增亮，照明示意');
  ui.light.position.set(4,6,1);
  const order=[moons.findIndex(b=>b.id===ui.id),...moons.map((_,i)=>i).filter(i=>moons[i].id!==ui.id)];
  const radial=new T.Vector3(),tangent=new T.Vector3(),normal=new T.Vector3(),axes=new T.Matrix4();
  return {
    once:true,
    buttons:order.map(i=>moons[i].name+' · '+moons[i].dustDegrees+'°'),
    select(mode){
      entries.forEach(({uniforms,mesh,tag},i)=>{
        const active=order[mode]===i;
        uniforms.light.value=active ? 2.2 : .18;
        mesh.scale.setScalar(active ? .105 : .056);
        tag.style.display=active?'':'none';
      });
      if(!ui.mode)ui.frame([.03,1,.44],4.4);
    },
    update(t){
      const time={tdbDays:ui.epoch.tdbDays+t,tdbSeconds:ui.epoch.tdbSeconds+t*86400,
        astronomy:ui.epoch.astronomy.AddDays(t)};
      saturn.quaternion.copy(basis).multiply(physicalGeometryRotation(bodyOrientation('saturn',time)));
      entries.forEach(({mesh,cloud,uniforms},i)=>{
        const motion=meanMotion(moons[i].id,time);
        radial.copy(motion.relativeKm).applyQuaternion(basis).divideScalar(km);
        mesh.position.copy(radial);
        mesh.quaternion.copy(basis).multiply(physicalGeometryRotation(motion.orientation));
        uniforms.radius.value=radial.length();
        radial.normalize();
        tangent.copy(motion.relativeVelocityKmS).applyQuaternion(basis);
        normal.crossVectors(radial,tangent).normalize();
        tangent.crossVectors(normal,radial);
        cloud.quaternion.setFromRotationMatrix(axes.makeBasis(radial,tangent,normal));
      });
      ui.result([
        '土卫三十二的尘弧约占轨道的 1/36。',
        '土卫四十九的尘弧约占轨道的 1/18，比土卫三十二的长一倍。',
        '土卫三十三身边的尘埃沿轨道围成一整圈。',
      ][order[ui.mode]],'+'+(t*24).toFixed(1)+' 小时');
    },
  };
}
