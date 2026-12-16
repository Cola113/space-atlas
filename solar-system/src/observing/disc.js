import { Matrix3, Mesh, OrthographicCamera, PlaneGeometry, RepeatWrapping,
  ShaderMaterial, Texture, Vector2, Vector3, WebGLRenderer } from 'three';
import { image } from './optics.js';

// Render the visible hemisphere analytically at the final pixel scale. The
// sky is transparent for compositing with an independently projected star
// field. Coordinates are west, south, towards the camera, as in venusAt().
const fragmentShader=`
  varying vec2 uvScreen;
  uniform vec2 frameSize, centre;
  uniform float radius;
  uniform int kind;
  uniform mat3 basis;
  uniform vec3 light;
  uniform sampler2D albedo, cloud, nights;
  void main() {
    vec2 q=(uvScreen*frameSize-centre)/radius;
    float d=length(q);
    float pixel=max(fwidth(d),0.0001);
    float outline=1.-smoothstep(1.-pixel*.55,1.+pixel*.55,d);
    if(d>1.16+pixel) discard;
    vec3 n=normalize(vec3(q,sqrt(max(0.,1.-d*d))));
    float mu=dot(light,n);
    vec3 local=basis*n;
    vec2 st=vec2(.5+atan(local.y,local.x)/6.2831853,.5+asin(clamp(local.z,-1.,1.))/3.14159265);
    vec3 raw=texture2D(albedo,st).rgb;
    float gloss=pow(1.-n.z,3.);
    float day=max(0.,mu), horizon=max(0.,d-1.);
    float scatter=smoothstep(-.06,.48,mu);
    vec3 rgb, atmosphere=vec3(0.);
    if(kind==0) {
      // Venus. The cloud photograph affects reflectance only, never
      // the lit fraction or direction of the terminator.
      float bands=clamp(1.+(raw.g-.73)*.96,.66,1.17);
      float scattering=day/(day+n.z+.06);
      rgb=mix(vec3(1.,.84,.62),vec3(1.,.95,.84),day)*bands
          *(1.02*sqrt(day)+.43*scattering)*smoothstep(0.,.024,mu);
      atmosphere=vec3(1.,.87,.68)*scatter*(.21*exp(-horizon*175.)+.037*exp(-horizon*28.));
    } else if(kind==1) {
      // Earth. Clouds and night lights sample the same rotated coordinates.
      float clouds=texture2D(cloud,st).r;
      vec3 terrain=pow(raw,vec3(.83))*vec3(.94,1.,1.07);
      vec3 base=mix(terrain,vec3(1.),pow(clouds,.81));
      vec3 dusk=mix(vec3(1.08,.55,.26),vec3(1.),smoothstep(-.08,.24,mu));
      rgb=base*(.036+1.28*sqrt(day))*dusk;
      rgb+=texture2D(nights,st).rgb*(1.-smoothstep(-.23,.08,mu))*(1.-clouds*.7)*1.12;
      rgb+=vec3(.06,.24,.53)*scatter*pow(1.-n.z,1.75);
      atmosphere=vec3(.39,.72,1.)*scatter*(.64*exp(-horizon*224.)+.079*exp(-horizon*43.));
    } else if(kind==2) {
      rgb=pow(raw,vec3(1.13))*(.036+1.5*pow(day,.52));
    } else if(kind==4) {
      // Jupiter. Subtle limb darkening over the real cloud bands.
      rgb=pow(raw,vec3(1.06))*(.06+1.18*pow(day,.42))*(.65+.35*pow(n.z,.4));
      atmosphere=vec3(.92,.82,.68)*scatter*(.14*exp(-horizon*220.)+.025*exp(-horizon*40.));
    } else {
      rgb=pow(raw,vec3(1.08))*(.022+1.28*sqrt(day));
      rgb+=vec3(.23,.14,.093)*gloss*scatter;
      atmosphere=vec3(.99,.53,.22)*scatter*(.28*exp(-horizon*320.)+.055*exp(-horizon*57.));
    }
    vec3 color=rgb*outline+atmosphere*mix(1.,gloss,outline);
    float a=max(outline,max(color.r,max(color.g,color.b)));
    gl_FragColor=vec4(color,min(a,1.));
  }
`;
const files={earth:'optimized/earth_daymap-4096',moon:'4k_moon',mars:'2k_mars',venus:'2k_venus_atmosphere',
  jupiter:'2k_jupiter',cloud:'2k_earth_clouds',nights:'earth_night_2016'};

export async function discs(bodies,signal) {
  const ids=bodies.includes('earth')?[...bodies,'cloud','nights']:bodies;
  const plates=await Promise.all(ids.map(id=>image('/solar-system/textures/'+files[id]+(id==='earth'?'.webp':'.jpg'),signal)));
  signal.throwIfAborted();
  const renderer=new WebGLRenderer({alpha:true,antialias:false});
  const maps={};
  ids.forEach((id,i)=>{
    const texture=maps[id]=new Texture(plates[i]);
    texture.wrapS=RepeatWrapping;
    texture.needsUpdate=true;
  });
  const camera=new OrthographicCamera(-1,1,1,-1,0,2);
  const fields={basis:new Matrix3(),light:new Vector3(),frameSize:new Vector2(),centre:new Vector2(),
    albedo:null,cloud:maps.cloud??null,nights:maps.nights??null,radius:1,kind:0};
  const u=Object.fromEntries(Object.entries(fields).map(([name,value])=>[name,{value}]));
  const material=new ShaderMaterial({uniforms:u,fragmentShader,depthTest:false,depthWrite:false,
    vertexShader:`varying vec2 uvScreen;
      void main(){uvScreen=vec2(uv.x,1.-uv.y);gl_Position=vec4(position.xy,0.,1.);}`});
  const mesh=new Mesh(new PlaneGeometry(2,2),material);
  mesh.frustumCulled=false;
  const output=renderer.domElement;
  function draw(ctx,id,x,y,r,light,longitude=0,orientation) {
    const {width,height}=ctx.canvas;
    const ratio=ctx.getTransform().a;
    if(width!==output.width||height!==output.height) renderer.setSize(width,height,false);
    u.albedo.value=maps[id];u.kind.value=['venus','earth','moon','mars','jupiter'].indexOf(id);
    fields.frameSize.set(width/ratio,height/ratio);
    fields.centre.set(x,y);u.radius.value=r;
    fields.light.fromArray(light).normalize();
    const cs=Math.cos(longitude),sn=Math.sin(longitude);
    fields.basis.set(...(orientation??[-sn,0,cs,cs,0,sn,0,-1,0]));
    renderer.render(mesh,camera);
    ctx.drawImage(output,0,0,width/ratio,height/ratio);
  }
  function dispose() {
    for(const map of Object.values(maps)) map.dispose();
    mesh.geometry.dispose();material.dispose();renderer.dispose();renderer.forceContextLoss();
  }
  return {draw,dispose};
}
