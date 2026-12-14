import * as T from 'three';
import passage from './passage.json';
import { bodyOrientation } from '../physics/orientation.js';
import { line, glow } from './scene-kit.js';

const start=Date.parse(passage.start);
const radius=6371, geoRadius=42164, turn=Math.PI*2;
const segments=passage.vectors.length-1;
// J2000 equatorial to a right-handed, north-up world; same transform for globe and path.
const northUp=({x,y,z})=>new T.Vector3(x,z,-y);
const positions=passage.vectors.map(p=>northUp(new T.Vector3(...p)));
const timeAt=t=>start+t*segments*passage.stepMs;
const localClock=ms=>new Date(ms+8*3600000).toISOString().slice(11,16);

export function approachAt(t) {
  const k=T.MathUtils.clamp(t,0,1)*segments, i=Math.min(segments-1,Math.floor(k));
  const km=positions[i].clone().lerp(positions[i+1],k-i);
  return {km, altitude:km.length()-radius, inside:km.length()<geoRadius, ms:timeAt(t)};
}

function relay() {
  const vehicle=new T.Group();
  const metal=new T.MeshStandardMaterial({color:0xe5b875,metalness:.33,roughness:.5});
  const panels=new T.MeshStandardMaterial({color:0x3f6cd4,emissive:0x0a234a,side:T.DoubleSide});
  const add=(geo,mat,x,y,z)=>{
    const m=new T.Mesh(geo,mat);m.position.set(x,y,z);vehicle.add(m);return m;
  };
  add(new T.BoxGeometry(.16,.17,.14),metal,0,0,0);
  for(const sign of [-1,1]){
    add(new T.BoxGeometry(.31,.009,.009),metal,.22*sign,0,0);
    for(let i=0;i<3;i++)add(new T.BoxGeometry(.084,.123,.018),panels,sign*(.152+i*.095),0,0);
  }
  add(new T.CylinderGeometry(.1,.025,.056,20),new T.MeshStandardMaterial({color:0xe9eff4}),0,.12,0);
  return vehicle;
}

export function buildEncounter(ui) {
  const parent=new T.Group(); ui.scene.add(parent);
  const globe=ui.mesh('earth'), asteroid=ui.mesh('apophis'), pointer=new T.Group();
  parent.add(globe,asteroid,pointer);
  ui.tag(globe,'地球',32);
  ui.tag(asteroid,'阿波菲斯',-46);
  const arc=positions.map(k=>k.clone().divideScalar(radius));
  const path=line(parent,arc,0xafd6ec,.42);
  const inside=line(parent,arc.filter(v=>v.length()<geoRadius/radius),0x64ffce,.98);
  const trail=glow(asteroid,0x9ffff4,3.1,.31);
  const marker=line(parent,[new T.Vector3(),new T.Vector3(1,0,0)],0x79ffc7,.66);
  marker.frustumCulled=false;
  const label=ui.tag(pointer,'同步轨道',12);
  const geoband=line(parent,Array.from({length:257},(_,i)=>new T.Vector3(
    Math.cos(i*turn/256),0,Math.sin(i*turn/256)).multiplyScalar(geoRadius/radius)),0xffcb86,.8);
  const relays=Array.from({length:6},()=>{const m=relay();parent.add(m);return m;});
  // Limb haze has no opacity in the middle of the daylight disk.
  const haze=new T.Mesh(new T.SphereGeometry(1.043,72,48),new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.BackSide,blending:T.AdditiveBlending,
    vertexShader:'varying float rim;void main(){vec4 p=modelViewMatrix*vec4(position,1.);rim=abs(dot(normalize(normalMatrix*normal),normalize(p.xyz)));gl_Position=projectionMatrix*p;}',
    fragmentShader:'varying float rim;void main(){gl_FragColor=vec4(.18,.55,1.,.73*smoothstep(.0,.29,rim));}',
  }));
  parent.add(haze);
  const fill=new T.DirectionalLight(0x86b9ff,1.1);
  fill.position.set(3,0,1);ui.scene.add(fill);
  ui.light.position.set(3,2,-.1);
  const close=approachAt(.5).km.divideScalar(radius);
  const v=arc[181].clone().sub(arc[179]).normalize();
  const normal=new T.Vector3().crossVectors(v,close).normalize();
  // In the close-up cut the equal-height sphere by the flyby plane.
  // An inclined object's altitude cannot be read off its projection onto the equator.
  const radial=close.clone().normalize();
  const tangent=new T.Vector3().crossVectors(normal,radial).normalize();
  const onGuide=a=>radial.clone().multiplyScalar(Math.cos(a)).addScaledVector(tangent,Math.sin(a)).multiplyScalar(geoRadius/radius);
  const guide=line(parent,Array.from({length:257},(_,i)=>onGuide(i*turn/256)),0xffcb86,.95);
  const pin=glow(pointer,0xffcb86,.33,.92);
  ui.title('它离地球有多近？');
  let init=true;
  return {
    once:true,
    buttons:['看全程','最近一刻','跟着它飞'],
    select(i){
      ui.duration=i===0?22:16; ui.time=i===0?.27:.5;
      if(!init)ui.play(i!==1 && !matchMedia('(prefers-reduced-motion: reduce)').matches);
      init=false;
      const caption=i===1?'金环与同步轨道等高，画在飞越平面里，便于比较。':i===0?'金环是赤道上的同步轨道，卫星位置示意。':'跟着小行星看地球。';
      ui.note('2029 年 4 月 14 日 · 北京时间 · JPL 预测。'+caption+'小行星放大。');
      label.textContent=i===1?'同步轨道高度':'同步轨道';
      guide.visible=pin.visible=i===1;
      if(i===0)ui.frame([.32,.72,.95],9.25,[-1.7,.6,-2.5],false);
      if(i===1)ui.frame(normal.toArray(),4.47,close.clone().multiplyScalar(.51).toArray(),false);
      if(i===2)ui.frame(close.clone().addScaledVector(v,1.55).toArray(),1.48,[0,0,0],false);
    },
    update(t) {
      const state=approachAt(t), follow=ui.mode===2;
      const r=state.km.divideScalar(radius);
      // In follow mode rotate the *whole* scene into a local radial frame.
      // The camera remains under user control even when the trajectory curves.
      parent.quaternion.identity(); parent.position.set(0,0,0);
      if(follow){
        parent.quaternion.setFromUnitVectors(r.clone().normalize(),close.clone().normalize());
        parent.position.copy(r).applyQuaternion(parent.quaternion).negate();
      }
      asteroid.position.copy(r);
      asteroid.scale.setScalar(follow?.26:ui.mode===1?.32:.48);
      asteroid.rotation.set(.36+t*1.1,-.55+t*1.25,.85-t*1.83);
      trail.material.opacity=state.inside?.31:.15;
      const basis=bodyOrientation('earth',new Date(state.ms));
      globe.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(northUp(basis.prime),
        northUp(basis.north),northUp(basis.east).negate()));
      const q=marker.geometry.attributes.position;
      q.setXYZ(1,r.x,r.y,r.z);q.needsUpdate=true;
      marker.visible=!follow;
      path.visible=inside.visible=!follow;
      geoband.visible=ui.mode===0;
      pointer.visible=!follow;
      label.style.color='#ffdaa6';
      if(ui.mode===1)pointer.position.copy(onGuide(.45));
      else pointer.position.set(geoRadius/radius,0,0);
      relays.forEach((m,j)=>{
        const a=j*turn/relays.length-.14+(t-.5)*turn*6/23.934;
        m.position.set(Math.cos(a)*geoRadius/radius,0,-Math.sin(a)*geoRadius/radius);
        m.rotation.set(.55,-.1+a*.1,.14);m.visible=ui.mode===0;
      });
      const height=Math.round(state.altitude/10)*10;
      const where=state.inside?'比同步轨道低，安全飞过。':t<.5?'正在靠近地球。':'正在远离地球。';
      ui.result('离地约 '+height.toLocaleString('en-US')+' 公里，'+where,localClock(state.ms));
    }
  };
}
