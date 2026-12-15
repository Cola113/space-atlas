import * as T from 'three';
import { glow, random } from './scene-kit.js';
import { ejectaFan } from './impact-fan.js';
import { volumeGLSL, volume, granular } from './volumes.js';

// Local +X points south (back along the incoming direction), +Y is up.
// Distances are in equatorial Jupiter radii. This atmospheric reconstruction
// is deliberately not a fluid solver or an inference of the fragment's mass.
const ejecta=volumeGLSL+`
uniform float uSeconds, uHeight, uSpread, uHeat, uDay, uAmbient;
uniform vec3 uSun;
void main(){
  vec3 rd=normalize(vPoint-uEye);
  float run=rayExit(vPoint,rd,vec3(-.129,-.012,-.126),vec3(.175,.078,.126));
  if(run<.0001)discard;
  float ds=run/42.;
  vec3 p=vPoint+rd*ds*dither(gl_FragCoord.xy);
  vec4 sum=vec4(0.);
  float phase=clamp(uSeconds/910.,0.,1.);
  float heat=clamp(uSeconds/240.,0.,1.);
  float fallback=smoothstep(470.,895.,uSeconds);
  float daylight=clamp(uHeight/.024,0.,1.);
  float breadth=uSpread;
  float height=.003+uHeight;
  for(int i=0;i<42;i++){
    if(sum.a>.989)break;
    if(p.y<-.52*dot(p.xz,p.xz))break;
    vec3 a=p;
    p+=rd*ds;
    if(a.y>height+.017)continue;
    float f=clamp(a.y/height,0.,1.35);
    vec2 h=a.xz-vec2(.52*a.y+.021*phase,.003*phase);
    float r=length(h*vec2(.84,1.));
    if(r>breadth*1.85+.016)continue;
    vec3 flow=vec3(h.x,a.y,h.y);
    float t=uSeconds*.001;
    float roll=fbm(flow*vec3(126.,96.,126.)+vec3(-1.4*t,-t*5.,.64*t));
    float eddy=fbm(flow*vec3(352.,181.,352.)+vec3(roll*3.,-5.*t,roll)-t*2.7);
    float detail=fog3(flow*1040.-t*2.7);
    float muck=roll*.53+eddy*.39+detail*.08;
    float irregular=(muck-.5);
    float base=bell(length(a.xz),.005+.006*heat)*bell(a.y,height*.66);
    float width=breadth*(.069+.68*pow(min(f,1.),1.33))+.0027;
    float radius=r+irregular*(.001+.7*width);
    float shaft=bell(radius,width)*(1.-smoothstep(.67,1.18,f+.22*irregular));
    float top=height*(1.-.37*sq(r/max(breadth,.001)));
    float cap=bell(a.y-top+height*.8*irregular,.003+height*.196);
    cap*=bell(radius,breadth*.73+.0015);
    float wisps=fbm(vec3(a.x*62.,a.z*62.,1.6)/(f+.33)+vec3(.6*t,.0,.84*t));
    float blocks=.037+1.18*smoothstep(.35,.72,muck);
    blocks*=.27+.97*smoothstep(.24,.59,wisps);
    float flare=(shaft*.82+base*.75)*(1.-fallback);
    float cloud=(cap*1.31+shaft*.51)*blocks;
    float opacity=(flare+cloud)*(1.-smoothstep(755.,1090.,uSeconds));
    float speed=length(vec2(a.x-.011,a.z));
    float veil=bell(a.y+.5*speed*speed,.006)*bell(speed-breadth*.89,.019)*fallback;
    opacity+=.77*veil*(1.-smoothstep(930.,1520.,uSeconds))*blocks;
    float alpha=1.-exp(-ds*opacity*(126.+195.*uHeat));
    float surface=smoothstep(.36,.73,muck+.22*f-.17+.14*wisps);
    vec3 archiveShade=mix(vec3(.041,.032,.049),vec3(.84,.62,.406),surface);
    archiveShade+=vec3(.59,.61,.60)*smoothstep(.52,1.02,f)*(.32+surface)*daylight;
    archiveShade*=.53+.47*daylight;
    vec3 pNorm=normalize(vec3(h.x,max(a.y*1.4,.003),h.y));
    float sunLit=smoothstep(-.25,.68,dot(pNorm,uSun));
    float solar=mix(.06,1.,uDay)*(.26+.74*sunLit);
    vec3 ambShade=mix(vec3(.048,.032,.026),vec3(.66,.52,.39),surface);
    ambShade+=vec3(.24,.21,.18)*smoothstep(.54,1.0,f)*(.25+surface)*sunLit*daylight;
    ambShade*=solar*(.58+.42*daylight);
    vec3 shade=mix(archiveShade,ambShade,uAmbient);
    vec3 scatter=mix(vec3(.68,.13,.014),vec3(2.7,1.09,.30),surface);
    vec3 light=shade+scatter*uHeat*(.15+flare*1.69+cloud*.47);
    light+=vec3(3.,2.3,1.4)*pow(uHeat,1.9)*base;
    light+=vec3(.98,.33,.08)*veil*bell(uSeconds-640.,215.)*mix(1.,.48,uAmbient);
    sum.rgb+=(1.-sum.a)*light*alpha;
    sum.a+=(1.-sum.a)*alpha;
  }
  if(sum.a<.003)discard;
  vec3 radiance=sum.rgb/sum.a;
  gl_FragColor=vec4(radiance/(1.+.59*radiance),sum.a);
  #include <colorspace_fragment>
}
`;

// The approach is a single extended fragment and its associated dust.
// The next named fragment is many hours away, not a train of rocks that
// would fall into the very same cloud at one instant.
function brokenIce(root,noise,ambient) {
  const seed=random(1994);
  const geo=new T.IcosahedronGeometry(1,14);
  const xyz=geo.attributes.position;
  for(let i=0;i<xyz.count;i++){
    const x=xyz.getX(i),y=xyz.getY(i),z=xyz.getZ(i);
    const lumps=.073*Math.sin(5*x-4*y+z)+.056*Math.sin(8*z+5*y+1);
    const facets=.029*Math.cos(19*x+9*y)*Math.cos(17*y-8*z);
    const chisel=.98+lumps+facets-.22*Math.exp(-Math.pow((x+.07)*4,2));
    xyz.setXYZ(i,x*chisel*1.18,y*chisel*.72,z*chisel*.85);
  }
  geo.computeVertexNormals();
  const stone=granular(new T.Mesh(geo,new T.MeshStandardMaterial({
    color:0x938880,roughness:1,emissive:0xff650c,emissiveIntensity:0
  })),noise,.33);
  root.add(stone);
  const leading=glow(root,0xffad55,.095,0);
  const thin=glow(root,0xe8f5ff,.132,.24);
  const coma=ambient?glow(root,0xccebff,.082,.64):null;
  const grit=new T.InstancedMesh(new T.IcosahedronGeometry(1,0),
    new T.MeshStandardMaterial({color:0xa89c8d,roughness:1}),220);
  grit.frustumCulled=false;
  root.add(grit);
  const temp=new T.Object3D();
  const debris=Array.from({length:grit.count},()=>({
    f:seed(),r:seed()*.5+.5,dir:seed()*Math.PI*2,spin:seed()*Math.PI,
    size:.00012+Math.pow(seed(),4)*.00105,
  }));
  return (seconds,heat)=>{
    const approach=T.MathUtils.clamp(-seconds/165,0,1);
    const size=.006+.009*approach;
    // A full-globe view uses an extended flight path and an enlarged nucleus.
    // Keep the original close-up's scale and timing for the 1994 reconstruction.
    const r=ambient?ambient.reach*approach*(1.17-.17*approach):.112*approach;
    root.position.set(r,r*1.025-.004,0);
    root.visible=seconds<.8 && seconds>-195;
    if(!root.visible)return;
    const scale=ambient?ambient.scale*1.38:1;
    root.scale.setScalar(scale*T.MathUtils.smoothstep(-seconds,.0,5.));
    if(coma){
      coma.material.opacity=(.62+.14*approach)*(1.-heat);
      // A billboard centred on the rock intersects its front hemisphere;
      // suppress self-occlusion only when safely in front of the cloud deck.
      for(const glow of [leading,thin,coma]){
        glow.material.depthTest=ambient.face<.08;
        glow.renderOrder=5;
      }
      coma.scale.setScalar(.074*ambient.bloom);
      thin.material.color.setRGB(.58+.42*heat,.84-.22*heat,1.-.78*heat);
      leading.scale.setScalar(.076+.052*heat);
    }
    stone.scale.setScalar(size);
    stone.rotation.set(seconds*.006,.55+seconds*.015,.45+seconds*.008);
    stone.material.emissiveIntensity=heat*1.4;
    leading.position.set(-size*.64,-size*.65,0);
    leading.material.opacity=heat*.92;
    thin.material.opacity=(ambient ? .25 : .24)+.42*heat;
    for(const [i,b] of debris.entries()){
      const dis=(b.f+1+seconds*.0007)%1;
      const along=.009+.134*dis*dis;
      const circle=(.008+.026*dis)*b.r;
      const side=circle*Math.cos(b.dir);
      temp.position.set(along-side,along+side,circle*Math.sin(b.dir));
      temp.scale.setScalar(b.size*(1-.8*dis));
      temp.rotation.set(b.spin+.04*seconds,b.dir,b.dir*.2);
      temp.updateMatrix();
      grit.setMatrixAt(i,temp.matrix);
    }
    grit.instanceMatrix.needsUpdate=true;
  };
}

const stream=volumeGLSL+`
uniform float uHeat,uSeconds,uAmbient;
void main(){
  vec3 rd=normalize(vPoint-uEye);
  float run=rayExit(vPoint,rd,vec3(-.022,-.022,-.063),vec3(.196,.196,.063));
  if(run<.0001)discard;
  float ds=run/(19.+21.*uAmbient), a=0., ember=0., ice=0.;
  vec3 p=vPoint+rd*ds*dither(gl_FragCoord.xy);
  for(int i=0;i<40;i++){
    if(i>=19&&uAmbient<.5)break;
    float reach=(p.x+p.y)*.5;
    vec2 side=vec2((p.x-p.y)*.707,p.z);
    float t=uAmbient*uSeconds;
    side.x+=uAmbient*reach*reach*.61;
    float r=length(side);
    float plume=mix(.006+max(0.,reach)*.131,.003+max(0.,reach)*.068,uAmbient);
    float n=fbm(p*123.5-vec3(t*.053,t*.053,0.));
    float boxFade=1.-uAmbient*smoothstep(.125,.185,reach);
    float d=bell(r,plume*(.55+n))*bell(reach,mix(.107,.092,uAmbient))*smoothstep(-.012,.022,reach)*boxFade;
    // Tapering filaments of entrained dust in the wider field.
    float strand=bell(side.x+.017*reach*sin(t*.052+reach*33.),plume*.25);
    float filaments=fog3(vec3(side*vec2(995.,352.)/(1.+reach*6.),reach*21.-t*.003));
    d*=1.+uAmbient*(strand*.69+filaments*1.09-.47);
    float ribbon=length(side-vec2(reach*reach*.84,reach*.016));
    ice+=ds*bell(ribbon,.002+.016*max(reach,0.))*bell(reach,.125)*boxFade
       *smoothstep(-.003,.008,reach)*(.25+1.15*filaments);
    a+=ds*d*(.19+1.53*n);
    // Concentrate atmospheric entry incandescence near the leading tip instead
    // of turning the entire trailing comet tail brown on impact.
    float tipWeight=mix(1.,exp(-max(0.,reach)*19.),uAmbient);
    ember+=ds*d*bell(r,plume*.45)*tipWeight;
    p+=ds*rd;
  }
  ice=(1.-exp(-ice*105.))*uAmbient;
  a=1.-exp(-a*(19.+uAmbient*21.));
  a=mix(a,1.,.65*ice);
  a*=1.-uAmbient*smoothstep(-3.,42.,uSeconds);
  if(a<.003)discard;
  vec3 cold=mix(vec3(.6,.69,.79),vec3(.46,.66,.86)+vec3(.32,.66,.88)*ice,uAmbient);
  float hotMix=mix(uHeat,clamp(ember*18.*uHeat,0.,1.),uAmbient);
  gl_FragColor=vec4(mix(cold,vec3(1.,.58,.24),hotMix)+ember*mix(24.,16.,uAmbient)*uHeat,a);
  #include <colorspace_fragment>
}
`;

export function jovianPlume(frame,noise,ambient=null) {
  const u={
    uNoise:{value:noise},uSeconds:{value:0},uHeight:{value:0},uSpread:{value:0},uHeat:{value:0},
    uDay:{value:1},uSun:{value:new T.Vector3(.4,.75,.4).normalize()},uAmbient:{value:ambient?1:0},
  };
  const fountain=new T.Group();
  frame.add(fountain);
  const fan=ejectaFan(fountain,Boolean(ambient));
  const air=volume(fountain,[.152,.045,.126],[.023,.033,0],u,ejecta);
  air.renderOrder=4;
  const object=new T.Group();frame.add(object);
  const fragment=brokenIce(object,noise,ambient);
  const vapor=volume(ambient?.wake||object,[.109,.109,.063],[.087,.087,0],u,stream);
  vapor.renderOrder=3;
  const bloom=glow(frame,0xff963c,.18,1);
  const core=glow(frame,0xffedb7,.044,1);
  bloom.renderOrder=core.renderOrder=5;
  return (seconds,local)=>{
    const phase=T.MathUtils.clamp(seconds/955,0,1);
    // The observed plume sequence constrains the order of the phases,
    // not their detailed three-dimensional shapes or brightness.
    const rise=4*phase*(1-phase);
    const early=T.MathUtils.smoothstep(seconds,-12,12)*Math.exp(-Math.max(0,seconds-12)/102);
    const fallback=T.MathUtils.smoothstep(seconds,430,640)*(1-T.MathUtils.smoothstep(seconds,640,975));
    const heat=early+.13*fallback;
    const scale=ambient?1.08*Math.sqrt(ambient.scale):1;
    fountain.scale.setScalar(scale);
    core.material.depthTest=bloom.material.depthTest=!local;
    const high=.041*rise;
    u.uSeconds.value=seconds;
    u.uHeight.value=high;
    u.uSpread.value=.004+.061*T.MathUtils.smoothstep(seconds,5,895);
    u.uHeat.value=heat;
    if(ambient){
      u.uDay.value=ambient.day??1;
      if(ambient.sun)u.uSun.value.copy(ambient.sun);
    }
    air.visible=seconds>=-1 && seconds<1520;
    fan(seconds,local,u.uDay.value);
    fragment(seconds,T.MathUtils.smoothstep(seconds,ambient?-42:-21,0));
    object.visible=object.visible&&local;
    if(ambient){
      // The luminous wake persists briefly along the flight path, not on the
      // spinning planet. It decays independently of the shrinking nucleus.
      vapor.visible=seconds<42;
      vapor.position.copy(object.position);
      vapor.scale.setScalar(1.28*ambient.trail*1.42*ambient.scale);
    }
    core.visible=bloom.visible=seconds>=-7&&seconds<1010;
    core.position.set(0,(.004+.18*high)*scale,0);
    bloom.position.copy(core.position);
    core.scale.setScalar((ambient?.030+.028*early:.038+.036*early)*scale);
    bloom.scale.setScalar((ambient?.112+.096*heat:.143+.121*heat)*scale);
    const facing=ambient?T.MathUtils.smoothstep(ambient.face,-.015,.07):1;
    const radius=ambient?ambient.bloom:1;
    core.scale.multiplyScalar(radius);
    bloom.scale.multiplyScalar(radius);
    core.material.opacity=early*facing;
    bloom.material.opacity=((ambient?.58:.68)*early+(ambient?.14:.20)*fallback)*facing;
    return {rise,bright:heat};
  };
}
