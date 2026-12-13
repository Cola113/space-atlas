import * as THREE from 'three';
import { toView } from './cassini-geometry.js';
import modelURL from './cassini-b.bin?url';

// NASA/JPL/Solar System Simulator, Michael Oberle. See CASSINI_VIEW.md and
// scripts/build-cassini-orbiter.mjs. One packed mesh, no glTF/Draco runtime.
function readShape(buffer) {
  const count=new DataView(buffer).getUint32(0,true);
  if (count!==20449 || buffer.byteLength!==300586) throw Error('Unexpected Cassini mesh');
  const geometry=new THREE.BufferGeometry();
  const xyz=new Int16Array(buffer,4,3*count);
  const normal=new Int8Array(buffer,4+6*count,3*count);
  const rgb=new Uint8Array(buffer,4+9*count,3*count);
  const faces=new Uint16Array(buffer,4+12*count);
  geometry.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(xyz,x=>x/512),3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normal,3,true));
  geometry.setAttribute('colour', new THREE.BufferAttribute(rgb,3,true));
  geometry.setIndex(new THREE.BufferAttribute(faces,1));
  // The dish and engine share this axis. Anchor the bus, not the midpoint
  // of a bounding box containing the much longer magnetometer boom.
  return geometry.translate(.27,-.46,-5);
}

function material() {
  return new THREE.ShaderMaterial({
    side:THREE.DoubleSide,toneMapped:false,
    uniforms:{sun:{value:new THREE.Vector3()},direct:{value:1}},
    vertexShader:`
      attribute vec3 colour;
      varying vec3 n,v,albedo;
      void main() {
        vec4 world=modelMatrix*vec4(position,1.);
        n=mat3(modelMatrix)*normal;
        v=cameraPosition-world.xyz;
        albedo=colour*colour;
        gl_Position=projectionMatrix*viewMatrix*world;
      }`,
    fragmentShader:`
      uniform vec3 sun;
      uniform float direct;
      varying vec3 n,v,albedo;
      void main() {
        vec3 N=normalize(n),V=normalize(v);
        if (dot(N,V)<0.) N=-N;
        // Display lighting: a warm modelling light and a cool rim remain
        // legible against backlit ice. Actual solar light is occultable.
        vec3 key=normalize(vec3(.48,-.87,.14));
        float diffuse=max(dot(N,key),0.);
        float glint=pow(max(dot(N,normalize(V+key)),0.),30.);
        float rim=pow(1.-abs(dot(N,V)),3.);
        float lit=max(dot(N,sun),0.)*direct;
        vec3 light=vec3(.075,.115,.18)+vec3(1.68,1.42,1.15)*diffuse+lit*vec3(.55,.54,.52);
        vec3 colour=albedo*light + glint*vec3(.92,.84,.72) + rim*vec3(.12,.26,.54);
        colour=colour/(.92+.52*colour);
        gl_FragColor=vec4(colour,1.);
        #include <colorspace_fragment>
      }`,
  });
}

export function createOrbiter(group,signal,requestDraw) {
  let disposed=false, failed=false, model=null;
  const pose=new THREE.Matrix4();
  const roll=new THREE.Matrix4().makeRotationZ(.55);
  // +Z points through the dish. This deliberately fixed illustration pose is
  // in the same 3D world as the plume, not a camera-facing billboard or CK.
  const z=new THREE.Vector3(-.44,-.69,.58).normalize();
  const x=new THREE.Vector3(1,0,0).projectOnPlane(z).normalize();
  pose.makeBasis(x,new THREE.Vector3().crossVectors(z,x),z).multiply(roll);
  async function load() {
    failed=false;
    try {
      const response=await fetch(modelURL,{signal});
      if(!response.ok) throw Error('Cassini '+response.status);
      const bytes=await response.arrayBuffer();
      if(disposed || signal.aborted) return;
      model=new THREE.Mesh(readShape(bytes),material());
      model.quaternion.setFromRotationMatrix(pose);
      group.add(model);
      requestDraw();
    } catch(error) {
      if (disposed || signal.aborted)return;
      console.warn('Cassini model unavailable',error);
      failed=true;
      requestDraw();
    }
  }
  void load();
  function place(state,visible,scale,light,sunlit) {
    if(!model)return false;
    model.visible=visible;
    model.position.copy(toView(state.position));
    model.scale.setScalar(scale);
    model.material.uniforms.sun.value.copy(light);
    model.material.uniforms.direct.value=Number(sunlit);
    return true;
  }
  function dispose() {
    disposed=true;
    if(!model)return;
    group.remove(model);
    model.geometry.dispose();
    model.material.dispose();
  }
  return {place,dispose,load,get failed(){return failed;}};
}
