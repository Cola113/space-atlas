import * as T from 'three';
import { random } from '../frontier/scene-kit.js';
import { fieldGLSL, turbulence } from '../frontier/volumes.js';

// The inner edge overtakes the moon; the outer edge falls behind it. A local
// ribbon bent onto the existing ring, not a second plane or camera backdrop.
// Both the grains and the continuous surface use these same displacements.
// Unit lengths are display radii. The disturbance is anchored to the moon,
// not the orbiting grains. Vary the spacing and attenuate successive crests.
const profile=`
  vec2 wave(float d) {
    float w=smoothstep(-1.6,2.7,d)*exp(-max(0.,d)*.061);
    float phase=.78*d+.38*sin(.49*d);
    return w*vec2(.233*sin(phase)+.036*sin(2.*phase+.64),.102*cos(phase-.35));
  }
`;
const model=profile+`
  uniform vec4 uGap;
  uniform float uSide,uClock,uBands;
  varying vec3 vLocal,vSurface;
  varying float vWeight;
  vec3 positionAt(float x,float f,float jitter) {
    float side=uSide;
    float scale=uGap.w,centre=length(uGap.xy);
    float theta=x*scale/centre;
    vec2 r=uGap.xy/centre;
    vec2 dir=cos(theta)*r+sin(theta)*vec2(-r.y,r.x);
    float mask=1.-smoothstep(24.,42.,abs(x));
    float d=-x*side;
    vec2 ripple=wave(d);
    float amp=uGap.z/scale*.78;
    float ringDepth=f*(1.95+f*uBands);
    float crest=ripple.x*amp*exp(-ringDepth*.35);
    float z=ripple.y*amp*exp(-ringDepth*1.15);
    float width=amp+ringDepth-crest;
    vLocal=vec3(x,ringDepth,z);
    vWeight=mask;
    vec3 p=vec3(dir*(centre+side*scale*width*mask),scale*(z+jitter+.002)*mask);
    vSurface=p;
    return p;
  }
`;
// The closest layer is solid ice, not screen-facing sprites. Instance
// transforms run in the same local ring frame and clock as the wave mesh.
const chipVertex=model+`
  attribute vec4 seed;
  uniform vec3 uCam;
  uniform float uDetail;
  varying vec3 vRock,vNormal;
  varying float vTone;
  void main(){
    float x=mod(seed.x*84.-uClock*uSide*2.,84.)-42.;
    float hash=fract(seed.x*471.7);
    float size=seed.w;
    float scatter=(seed.z-.5)*(.136+size*4.3);
    vec3 centre=positionAt(x,seed.y,scatter);
    float range=length(centre-uCam)/uGap.w;
    float lod=(1.-smoothstep(5.,13.,range))*smoothstep(.09,.35,range);
    float radius=uDetail*lod*size*vWeight;
    if(radius<.0001){
      gl_Position=vec4(2.,2.,2.,1.);
      return;
    }
    vec3 axes=vec3(1.,.48+.44*hash,.56+.42*seed.z);
    float a=hash*6.2831853+uClock*(1.+floor(8.*seed.z))*.074799825;
    float b=seed.x*269.+uClock*(1.+floor(5.*hash))*.074799825;
    mat2 spin=mat2(cos(a),sin(a),-sin(a),cos(a));
    mat2 roll=mat2(cos(b),sin(b),-sin(b),cos(b));
    float facet=dot(position,vec3(hash,seed.z,1.-hash));
    vec3 p=position*axes*(1.+.12*facet+.08*facet*facet);
    vec3 n=mix(normal,normalize(position),.51)/axes;
    p.xy=spin*p.xy; p.yz=roll*p.yz;
    n.xy=spin*n.xy; n.yz=roll*n.yz;
    vNormal=normalize(n);
    vRock=position+seed.xyz*29.;
    vTone=.65+.35*fract(seed.x*503.);
    gl_Position=projectionMatrix*modelViewMatrix*vec4(centre+p*radius*uGap.w,1.);
  }
`;
const eclipseGLSL=`
  uniform float uPolarRatio,uMoonZ;
  uniform vec4 uGap;
  uniform vec3 uSun,uCam;
  float saturnShadow(vec3 p, vec3 lightDirection) {
    vec3 light=vec3(lightDirection.xy,lightDirection.z/uPolarRatio);
    vec3 point=vec3(p.xy,p.z/uPolarRatio);
    float along=dot(point,normalize(light));
    float closest=length(cross(point,normalize(light)));
    float feather=.004+max(-along,0.)*.0006;
    return along<0.?smoothstep(1.-feather,1.+feather,closest):1.;
  }
  float moonLight(vec3 surface){
    vec3 moon=(vec3(uGap.xy,uMoonZ)-surface)/uGap.w;
    float h=dot(moon,uSun);
    float beam=length(moon-h*uSun);
    return 1.-.85*smoothstep(0.,1.,h)*(1.-smoothstep(.67,1.02+.012*h,beam));
  }
`;
const chipFragment=fieldGLSL+eclipseGLSL+`
  varying vec3 vRock,vNormal,vSurface;
  varying float vTone;
  void main(){
    vec3 n=normalize(vNormal);
    vec3 view=normalize(uCam-vSurface);
    vec3 flecks=vec3(fog3(vRock*11.),fog3(vRock.yzx*11.),fog3(vRock.zxy*11.));
    n=normalize(n+.29*(flecks-.5));
    float frost=.51+.64*fbm(vRock*4.4)+.27*fog3(vRock*29.);
    float diffuse=max(0.,dot(n,uSun));
    float sparkle=pow(max(0.,dot(reflect(-uSun,n),view)),24.);
    float rim=pow(1.-max(0.,dot(n,view)),3.);
    float sun=saturnShadow(vSurface,uSun)*moonLight(vSurface);
    vec3 ice=mix(vec3(.55,.47,.38),vec3(.92,.95,1.),vTone);
    vec3 reflected=vec3(.077,.086,.102)+vec3(.062,.047,.028)*max(0.,dot(n,-normalize(vSurface)));
    vec3 c=ice*frost*vTone*(reflected+sun*(.95*diffuse+.18*rim+.55*sparkle));
    gl_FragColor=vec4(c,1.);
    #include <colorspace_fragment>
  }
`;

function chips(uniforms,rand,mobile,large){
  const base=new T.IcosahedronGeometry(1,large?2:0);
  // A continuous displacement keeps adjacent triangular facets joined.
  const p=base.attributes.position;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    const scale=.94+.16*Math.sin(4*x+3*y)*Math.cos(5*z-2*x)+.062*Math.sin(10*y-7*z);
    p.setXYZ(i,x*scale,y*scale,z*scale);
  }
  base.computeVertexNormals();
  const geometry=new T.InstancedBufferGeometry();
  geometry.setAttribute('position',p);
  geometry.setAttribute('normal',base.attributes.normal);
  const count=large?(mobile?900:1300):(mobile?6200:10600);
  const seeds=new Float32Array(4*count);
  for(let i=0;i<seeds.length;i+=4){
    seeds[i]=rand();
    seeds[i+1]=rand()**1.21*(large ? .28 : .34);
    seeds[i+2]=rand();
    seeds[i+3]=large ? .022+.039*rand()**3 : .005+.016*rand()**2;
  }
  geometry.setAttribute('seed',new T.InstancedBufferAttribute(seeds,4));
  geometry.instanceCount=count;
  const mesh=new T.Mesh(geometry,new T.ShaderMaterial({
    uniforms,vertexShader:chipVertex,fragmentShader:chipFragment,
  }));
  mesh.frustumCulled=false;
  return mesh;
}

// A tile of sub-mesh-scale fragments. Store slopes rather than lighting:
// grazing sunlight and the dark face must still follow the actual Sun.
function iceGravel(){
  const width=512;
  const field=new Uint8Array(width*width*4);
  const rand=random(8427);
  for(let i=0;i<width*width;i++){
    field[i*4]=field[i*4+1]=128;
    field[i*4+2]=36;
  }
  for(let k=0;k<31000;k++){
    const cx=rand()*width,cy=rand()*width;
    const r=1.25+3.9*(k/31000)**3*rand();
    const stretch=.55+.43*rand(), tone=119+136*rand();
    const turn=rand()*Math.PI,cs=Math.cos(turn),sn=Math.sin(turn);
    for(let y=Math.floor(cy-r);y<=cy+r;y++)for(let x=Math.floor(cx-r);x<=cx+r;x++){
      const u=(x-cx)/r,v=(y-cy)/r;
      const a=cs*u+sn*v,b=(cs*v-sn*u)/stretch;
      const d=a*a+b*b;
      if(d>1)continue;
      const index=4*((y&511)*width+(x&511));
      field[index]=(cs*a-sn*b)*115+128;
      field[index+1]=(sn*a+cs*b)*115+128;
      field[index+2]=tone*(1-.29*d);
      field[index+3]=255;
    }
  }
  const texture=new T.DataTexture(field,width,width);
  texture.wrapS=texture.wrapT=T.RepeatWrapping;
  texture.generateMipmaps=true;
  texture.minFilter=T.LinearMipmapLinearFilter;
  texture.magFilter=T.LinearFilter;
  texture.anisotropy=4;
  texture.needsUpdate=true;
  return texture;
}

const iceVertex=model+`
  void main(){
    vec3 p=positionAt(uv.x*84.-42.,uv.y,0.);
    gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
  }
`;
const iceFragment=fieldGLSL+profile+eclipseGLSL+`
  varying vec3 vLocal,vSurface;
  varying float vWeight;
  uniform float uFade,uClock,uSide,uBands;
  uniform sampler2D uGravel;
  void main(){
    float x=vLocal.x+uSide*2.*uClock;
    // Follow the orbital radius beyond the lip instead of warping the whole A ring.
    float y=(length(vSurface.xy)-length(uGap.xy))*uSide/uGap.w;
    vec3 p=vec3(x*.27,y*9.3,vLocal.z*5.);
    float footprint=fwidth(y);
    float grain=mix(fog3(p*13.),.5,smoothstep(.01,.06,footprint));
    float streak=.63*fbm(p)+.37*grain+.28*fog3(vec3(.033*x,y*4.,4.));
    float lanes=.09*sin(y*32.)*(1.-smoothstep(.035,.10,footprint))
      +(.06*cos(y*72.)+.04*sin(y*113.+streak*1.2))*(1.-smoothstep(.01,.04,footprint));
    vec3 normal=normalize(cross(dFdx(vSurface),dFdy(vSurface)));
    if(normal.z*uSun.z<0.)normal*=-1.;
    float light=dot(normal,uSun);
    // Relief and low-angle shading only: this is not a measured height field.
    float lit=.32+.88*smoothstep(-.16,.39,light);
    float fold=smoothstep(.02,.31,-light)*(1.-smoothstep(.0,.27,abs(uSun.z)));
    float shadow=1.-.78*fold;
    // At grazing incidence project both lips along the solar ray. The
    // narrow ridge is approximated by its height at the unperturbed edge.
    if(abs(uSun.z)<.14){
      vec2 radial=normalize(uGap.xy);
      float along=dot(uSun.xy,vec2(-radial.y,radial.x));
      float across=dot(uSun.xy,radial);
      float amp=.78*uGap.z/uGap.w;
      for(int i=0;i<2;i++){
        float side=i==0?1.:-1.;
        float travel=(side*amp-uSide*y)/(abs(across)<.001 ? .001 : across);
        if(travel>.05 && travel<37.){
          float h=amp*wave(-side*(vLocal.x+travel*along)).y;
          float diff=(h-vLocal.z)*sign(uSun.z)-travel*abs(uSun.z);
          shadow*=1.-.82*smoothstep(-.025,.026+travel*.002,diff)
                    *(1.-smoothstep(.08,.14,abs(uSun.z)))*smoothstep(.015,.15,abs(across));
        }
      }
    }
    float glint=pow(grain,9.)*.16;
    float facing=uSun.z*(uCam.z-vSurface.z);
    float faceTone=mix(.34,1.,smoothstep(-.02,.04,facing));
    float sunLift=.77+.23*sqrt(clamp(abs(uSun.z),0.,1.));
    vec3 c=vec3(.38,.367,.343)*(.37+streak*.84+lanes+glint)*lit*shadow*faceTone*sunLift;
    float edge=1.-smoothstep(.12,.95,vLocal.y);
    c+=vec3(.078,.070,.060)*edge*streak*lit*shadow*faceTone;
    float width=1.95+uBands;
    c*=moonLight(vSurface);
    float planetOcc=mix(.14,1.,saturnShadow(vSurface,uSun));
    float a=vWeight*(1.-smoothstep(width*.59,width,vLocal.y))*uFade;
    float range=length(vSurface-uCam)/uGap.w;
    float close=(1.-smoothstep(1.,6.,range))*(1.-smoothstep(.65,2.5,vLocal.y));
    // The longitudinal tile period divides the 84-radius grain path.
    vec4 grit=texture2D(uGravel,vec2(x,vLocal.y*uSide)/2.1);
    vec2 slope=grit.xy*2.-1.;
    vec2 radial=normalize(vSurface.xy);
    vec2 localSun=vec2(dot(uSun.xy,vec2(-radial.y,radial.x)),dot(uSun.xy,radial));
    float scattered=max(.0,dot(slope,localSun)+abs(uSun.z)*sqrt(max(.0,1.-dot(slope,slope))));
    float pebbles=(.29+1.14*scattered)*grit.z;
    c=mix(c,vec3(.76,.76,.74)*pebbles*shadow*moonLight(vSurface)*faceTone,close);
    a*=mix(1.,.18+.82*grit.a,close);
    gl_FragColor=vec4(c*planetOcc,a);
    #include <colorspace_fragment>
  }
`;

const grainVertex=model+`
  uniform float uSize;
  varying float vGlow;
  void main(){
    float x=mod(position.x*84.-uClock*uSide*2.,84.)-42.;
    vec3 p=positionAt(x,position.y*.35,position.z*.044);
    vec4 eye=modelViewMatrix*vec4(p,1.);
    gl_Position=projectionMatrix*eye;
    gl_PointSize=clamp((.38+.79*position.z)*uSize,.6,3.4);
    vGlow=position.z;
  }
`;
const grainFragment=eclipseGLSL+`
  varying float vGlow,vWeight;
  varying vec3 vLocal,vSurface;
  uniform float uFade;
  void main(){
    float r=length(gl_PointCoord-.5);
    float a=(1.-smoothstep(.09,.50,r))*vWeight*(1.-smoothstep(.8,1.94,vLocal.y))*uFade;
    float facing=uSun.z*(uCam.z-vSurface.z);
    float faceTone=mix(.30,1.,smoothstep(-.02,.04,facing));
    float planetOcc=mix(.12,1.,saturnShadow(vSurface,uSun));
    vec3 ice=vec3(.66,.61,.53)*(.28+.62*vGlow)*faceTone*planetOcc;
    gl_FragColor=vec4(ice*moonLight(vSurface),.64*a);
    #include <colorspace_fragment>
  }
`;

function build(ring,mobile){
  const group=new T.Group();group.name='Keeler Gap · local ice waves';
  ring.add(group);
  const noise=turbulence(21056);
  const uniform={uGap:{value:ring.userData.ambientGap},uSun:{value:new T.Vector3()},
    uCam:{value:new T.Vector3(0,0,10)},uClock:{value:0},uSize:{value:1},uMoonZ:{value:0},
    uGravel:{value:iceGravel()},uDetail:{value:0},uBands:{value:0},uNoise:{value:noise},uPolarRatio:{value:54364/60268},uFade:{value:1}};
  const rand=random(21056);
  const solids=[];
  for(const side of [-1,1]){
    const uniforms={...uniform,uSide:{value:side}};
    const ice=new T.Mesh(new T.PlaneGeometry(1,1,mobile?332:530,25),new T.ShaderMaterial({
      transparent:true,depthWrite:false,side:T.DoubleSide,uniforms,
      vertexShader:iceVertex,fragmentShader:iceFragment,
    }));
    ice.material.forceSinglePass=true;
    ice.renderOrder=3;
    ice.frustumCulled=false;
    const geometry=new T.BufferGeometry();
    const data=new Float32Array((mobile?8200:18400)*3);
    for(let i=0;i<data.length;i+=3){
      data[i]=rand();data[i+1]=rand()**.92;data[i+2]=rand();
    }
    geometry.setAttribute('position',new T.BufferAttribute(data,3));
    const grains=new T.Points(geometry,new T.ShaderMaterial({
      transparent:true,depthWrite:false,uniforms,
      vertexShader:grainVertex,fragmentShader:grainFragment,
    }));
    grains.renderOrder=4;
    grains.frustumCulled=false;
    const chunks=[chips(uniforms,rand,mobile,true),chips(uniforms,rand,mobile,false)];
    solids.push(...chunks);
    group.add(ice,grains,...chunks);
  }
  return {group,uniform,solids};
}

export function createWake(saturn,moon){
  const point=new T.Vector3();
  const invQuat=new T.Quaternion();
  let wake=null,shown=false,extent=0;
  return {
    update(ctx) {
      shown=false;
      if(wake)wake.group.visible=false;
      const ring=saturn.ring;
      const gap=ring?.userData.ambientGap;
      const blend=ring?.userData.keelerBlend;
      gap?.set(0,0,0,0);
      if(blend)blend.value=0;
      // Projected pixels alone kept the enlarged cut visible in high-DPI
      // system views. Bound the entire effect by camera distance as well.
      if(!ctx.enabled||ctx.selected!=='daphnis'||!gap||!ctx.seen(moon,7))return '';
      const size=ctx.bounds(moon).radius;
      const range=ctx.camera.position.distanceTo(moon.root.position)/moon.radius;
      // Small screens need a longer initial camera offset to clear the UI.
      // Start closing immediately outside the portrait, before the full
      // outer edge of the A ring becomes recognisable.
      const start=ctx.width<ctx.height ? 39 : ctx.height<500 ? 32 : 21;
      const fade=(1-T.MathUtils.smoothstep(range,start,start+12))*T.MathUtils.smoothstep(size,7,17);
      if(fade<=.001)return '';
      if(!wake)wake=build(ring,ctx.mobile);
      ring.updateWorldMatrix(true,false);
      point.copy(moon.root.position);
      ring.worldToLocal(point);
      const unit=moon.radius/saturn.radius;
      // The existing moon and gap use a greatly enlarged display scale. Only
      // the immediate neighbourhood of the moon is widened; the rest of the
      // ring and all star-transmission calculations keep physical radii.
      const detail=T.MathUtils.smoothstep(size,7,24);
      if(blend)blend.value=fade;
      extent=unit*(2.25+2.3*detail)*fade;
      gap.set(point.x,point.y,extent,unit);
      const u=wake.uniform;
      ring.getWorldQuaternion(invQuat).invert();
      u.uSun.value.copy(saturn.sunDirection).applyQuaternion(invQuat);
      u.uCam.value.copy(ctx.camera.position);
      ring.worldToLocal(u.uCam.value);
      u.uPolarRatio.value=saturn.shape?.[1]||54364/60268;
      u.uFade.value=fade;
      u.uSize.value=T.MathUtils.clamp(size*.048,.65,3.4);
      u.uBands.value=15*detail*fade;
      u.uMoonZ.value=point.z;
      u.uDetail.value=1-T.MathUtils.smoothstep(range,14,20);
      for(const mesh of wake.solids)mesh.visible=u.uDetail.value>.001;
      u.uClock.value=(ctx.ringTime ?? ctx.time)%1344;
      shown=wake.group.visible=true;
      return u.uDetail.value>.5 ? '环缘冰粒 · 放大示意' : '冰环波浪 · 放大示意';
    },
    snapshot:()=>({shown,cut:saturn.ring?.userData.ambientGap?.z??0,iceDetail:shown?wake.uniform.uDetail.value:0,extent:shown?extent:0,ringCentre:shown?point.toArray():null})
  };
}
