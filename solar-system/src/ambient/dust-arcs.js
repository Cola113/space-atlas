import * as T from 'three';
import { random } from '../frontier/scene-kit.js';

// Cassini arc spans, with exaggerated width and contrast. Attach to the
// satellite's display orbit only. This dust is not an occultation profile.
export function buildDust(moon) {
  const span=T.MathUtils.degToRad(moon.dustDegrees);
  const full=moon.dustDegrees===360;
  const rand=random(620+moon.dustDegrees);
  const cloud=new T.Group();
  const uniforms={radius:{value:1},width:{value:moon.radius},span:{value:span},light:{value:1}};
  const project=`
    uniform float radius,width,span,light;
    varying float weight;
    vec4 projectDust(float u,float r,float h){
      float angle=u*span;
      float d=radius+r*width;
      weight=light*(span>6.?1.:1.-smoothstep(.24,.50,abs(u)));
      return projectionMatrix*modelViewMatrix*vec4(d*cos(angle),d*sin(angle),h*width,1.);
    }`;
  const ribbon=new T.Mesh(new T.PlaneGeometry(1,1,full?640:96),new T.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,side:T.DoubleSide,
    vertexShader:project+`
      varying float v;
      void main(){
        v=position.y*2.;
        gl_Position=projectDust(position.x,v*2.8,0.);
      }`,
    fragmentShader:`
      varying float weight,v;
      void main(){
        vec3 ice=mix(vec3(.71,.82,1.),vec3(.39,.85,1.),smoothstep(1.,1.7,weight));
        gl_FragColor=vec4(ice,weight*(.17*exp(-5.*v*v)+.21*exp(-73.*v*v)));
      }`
  }));
  ribbon.material.forceSinglePass=true;
  const data=new Float32Array((full?26000:7500)*3);
  for(let i=0;i<data.length;i+=3){
    data[i]=rand()-.5;
    data[i+1]=(rand()-rand())*(.22+rand()**2*2);
    data[i+2]=(rand()-rand())*.28;
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.BufferAttribute(data,3));
  const grains=new T.Points(geo,new T.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms,
    vertexShader:project+`
      void main(){
        gl_Position=projectDust(position.x,position.y,position.z);
        gl_PointSize=clamp(25.*width/max(.001,gl_Position.w),1.,2.7);
      }`,
    fragmentShader:`
      varying float weight;
      void main(){
        vec3 ice=mix(vec3(.83,.87,1.),vec3(.44,.85,1.),smoothstep(1.,1.7,weight));
        gl_FragColor=vec4(ice,min(1.,.65*weight)*(1.-smoothstep(.05,.5,length(gl_PointCoord-.5))));
      }`
  }));
  grains.frustumCulled=ribbon.frustumCulled=false;
  cloud.add(ribbon,grains);
  return {cloud,uniforms};
}

export function createDustArcs(objects){
  const cache=new Map(), radial=new T.Vector3(), tangent=new T.Vector3(), normal=new T.Vector3();
  const axes=new T.Matrix4();
  return ctx=>{
    for(const {cloud} of cache.values())cloud.visible=false;
    const moon=objects.get(ctx.selected);
    if(!ctx.enabled || !moon?.dustDegrees || !moon.physicalAvailable)return '';
    const saturn=objects.get('saturn');
    if(!cache.has(moon.id)){
      const dust=buildDust(moon);
      cache.set(moon.id,dust);
      saturn.root.add(dust.cloud);
    }
    const {cloud,uniforms}=cache.get(moon.id);
    radial.subVectors(moon.root.position,saturn.root.position);
    uniforms.radius.value=radial.length();
    radial.normalize();
    normal.set(0,1,0).applyQuaternion(saturn.tilted.quaternion);
    tangent.crossVectors(normal,radial).normalize();
    normal.crossVectors(radial,tangent);
    cloud.quaternion.setFromRotationMatrix(axes.makeBasis(radial,tangent,normal));
    cloud.visible=true;
    return (moon.dustDegrees===360?'完整尘环':moon.dustDegrees+'° 尘弧')+' · 增亮示意';
  };
}
