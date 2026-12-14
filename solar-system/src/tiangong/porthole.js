// Only the observation window and adjacent trim are modelled; this is not a
// surveyed model of the cabin. A displaced eye gives the two flanges parallax.
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export function createWindow(){
  const scene=new T.Scene();
  const camera=new T.PerspectiveCamera(28.07,1,.1,20);
  const ring=new T.Group();scene.add(ring);
  const pieces=[],origin=new T.Vector3();
  function add(g,c){
    const color=new T.Color(c),n=g.attributes.position.count;
    const cols=new Float32Array(n*3);
    for(let i=0;i<n;i++)color.toArray(cols,i*3);
    g.setAttribute('color',new T.BufferAttribute(cols,3));
    pieces.push(g);
  }
  // Rounded, machined profile for the viewport. Build the interior of each
  // chamfer rather than drawing an opaque screen mask.
  function profile(points,c){
    add(new T.LatheGeometry(points.map(p=>new T.Vector2(...p)),160).rotateX(Math.PI/2),c);
  }
  function flange(r,w,z,c){
    add(new T.TorusGeometry(r,w,8,156).translate(0,0,z),c);
  }
  profile([[.827,-.12],[.83,-.07],[.903,.155],[.926,.17]],0x747985);
  flange(.84,.018,-.119,0x1e2732);
  flange(.86,.012,.013,0x343b42);
  flange(.887,.017,.104,0xb2b3ac);
  flange(.913,.012,.158,0x4c535d);
  profile([[.913,.143],[.937,.175],[1.031,.175],[1.048,.15],[1.1,.166]],0xc0c3c1);
  profile([[1.03,.144],[1.145,.13],[1.17,.155],[1.74,.055],[4.,.055]],0x5a626c);
  flange(1.055,.031,.15,0x202632);
  flange(1.101,.01,.16,0xa49e88);
  flange(1.158,.018,.143,0xb2b6b8);
  for(let j=0;j<40;j++){
    const a=Math.PI*2*(j+.5)/40;
    const x=.978*Math.cos(a),y=.978*Math.sin(a);
    add(new T.CylinderGeometry(.0235,.0235,.009,10).rotateX(Math.PI/2).translate(x,y,.176),0x303a49);
    add(new T.CylinderGeometry(.016,.017,.018,6).rotateX(Math.PI/2).rotateZ(a).translate(x,y,.183),0x858b91);
    add(new T.BoxGeometry(.018,.004,.002).rotateZ(a+.27).translate(x,y,.193),0x1b232c);
    if(j%10===0){
      const plate=new T.BoxGeometry(.17,.075,.03).translate(0,1.103,.18).rotateZ(a);
      add(plate,0x555e68);
      for(let i=-2;i<=2;i++)add(new T.BoxGeometry(.021,.047,.005).rotateZ(.36).translate(i*.029,1.103,.199).rotateZ(a),
        i%2?0xeaa848:0x202534);
    }
  }
  const geometry=mergeGeometries(pieces,false);
  for(const p of pieces)p.dispose();
  const mat=new T.MeshStandardMaterial({vertexColors:true,metalness:.39,roughness:.45,side:T.DoubleSide});
  const mesh=new T.Mesh(geometry,mat);ring.add(mesh);
  const fill=new T.HemisphereLight(0x94acc8,0x3a4c68,.66);
  const reflected=new T.DirectionalLight(0xc1e4ff,1.05);
  const cabin=new T.DirectionalLight(0xffeac7,.6);
  cabin.position.set(-.81,1,.6);
  scene.add(fill,reflected,cabin);
  function draw(renderer,frame,aspect,x,y,amount=1){
    camera.aspect=aspect;camera.updateProjectionMatrix();
    camera.position.set(x*.35,y*.31,4);
    camera.lookAt(origin);camera.updateMatrixWorld();
    const scale=Math.max(1.05,Math.min(1.7,aspect*.925));
    if(aspect<1)ring.scale.set(aspect*1.24,1.006,1);
    else ring.scale.set(scale,Math.max(1.04,scale*.84),1);
    ring.scale.multiplyScalar(1+2.9*(1-amount)**2);
    reflected.position.set(-1+2*frame.sun.x,.15,1);
    reflected.intensity=.27+1.3*T.MathUtils.smoothstep(frame.sun.y,-.16,.42);
    renderer.clearDepth();renderer.render(scene,camera);
  }
  return {draw,dispose(){mesh.geometry.dispose();mat.dispose();}};
}
