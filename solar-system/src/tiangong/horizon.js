// Earth from ~395 km: ray/sphere intersections in true kilometres. A second
// intersection for cloud altitude supplies motion parallax at oblique angles.
// Colours/exposure/scattering are artistic, never real-time meteo or imagery.
import * as T from 'three';
import andes from './first-frame/andes.webp?inline';
import coast from './first-frame/east-china.webp?inline';
import ocean from './first-frame/mozambique.webp?inline';
import { EARTH_RADIUS } from './orbit.js';
import { brightStars } from '../sky-data/bright-stars.js';
import { equatorialDirection, starAppearance } from '../sky-coordinates.js';

const previews={andes,'east-china':coast,mozambique:ocean};

function noiseMap(){
  const data=new Uint8Array(256*256*4);
  let rnd=42924857;
  for(let i=0;i<data.length;i++){
    rnd=(Math.imul(1664525,rnd)+1013904223)>>>0;data[i]=rnd>>>24;
  }
  const t=new T.DataTexture(data,256,256);
  t.wrapS=t.wrapT=T.RepeatWrapping;
  t.magFilter=T.LinearFilter;t.minFilter=T.LinearMipmapLinearFilter;
  t.generateMipmaps=true;t.needsUpdate=true;return t;
}

const fragment=/* glsl */`
uniform sampler2D ground,night,clouds,localTile,noiseGrid;
uniform float radius,height,solarRadius,sunlit,loaded,mapMode;
uniform vec4 bounds;
uniform vec3 sun;
uniform mat3 earthFrame;
varying vec3 vRay;
const float PI=3.14159265;
vec2 coord(vec3 p) {
  vec3 n=earthFrame*normalize(p);
  return vec2(.5+atan(n.y,n.x)/(2.*PI),.5+asin(clamp(n.z,-1.,1.))/PI);
}
float border(vec2 p) {
  vec2 d=min(p,1.-p);
  return smoothstep(0.,.098,min(d.x,d.y));
}
vec3 sampleSphere(sampler2D channel,vec2 uv) {
  vec2 dx=dFdx(uv),dy=dFdy(uv);
  dx.x-=round(dx.x);dy.x-=round(dy.x);
  return textureGrad(channel,uv,dx,dy).rgb;
}
vec4 patchSample(vec2 uv) {
  vec2 ll=(uv-.5)*vec2(360.,180.);
  vec2 t=(ll-bounds.xy)/bounds.zw;
  vec3 tile=texture2D(localTile,clamp(t,0.,1.)).rgb;
  return vec4(tile,border(t));
}
vec4 noise2(vec2 q){
  vec2 i=floor(q),f=fract(q);
  vec2 p=(i+f*f*(3.-2.*f)+.5)/256.;
  return texture2D(noiseGrid,p);
}
// Periodic detail anchored to longitude rather than the viewport. A coarse
// observed cloud map determines the broad fronts. Finer structure is synthetic.
vec2 density(vec2 uv,float footprint){
  vec2 p=uv*vec2(32768.,16384.);
  vec4 a=noise2(p*.03125);
  vec4 b=noise2(p*.125+a.xy*1.9);
  vec4 c=noise2(p*.5+b.zw*1.85);
  vec4 e=noise2(p*2.+c.zw*1.9);
  float coarse=sampleSphere(clouds,uv+(.5-a.zw)*.0016).r;
  float sea=coarse*.76+.14*(a.r-.4)+.1*b.g;
  float detail=(a.g-.5)*.23+(b.x-.5)*.44+(c.y-.49)*.38+(e.x-.48)*.23;
  float cirrus=coarse*.3*pow(clamp(b.z+c.y*.3,0.,1.),1.35);
  float coverage=smoothstep(.125,.55,sea+detail*.68)*(1.-.34*footprint);
  return vec2(clamp(coverage+cirrus,0.,.998),clamp(.55+.35*detail+.2*b.x+.13*e.y,0.,1.));
}
vec3 atmosphere(float h,float sunDir,float direct){
  float day=smoothstep(-.23,.22,sunDir);
  float dusk=exp(-abs(sunDir+.04)*12.);
  float sunset=pow(max(0.,direct),26.);
  vec3 air=mix(vec3(.015,.081,.17),vec3(.135,.46,.965),day);
  vec3 upper=air*exp(-max(h-27.,0.)*.058);
  vec3 band=mix(vec3(.10,.36,.65),vec3(.68,.9,1.),day)*exp(-max(h,0.)*.078);
  vec3 warm=vec3(1.,.335,.068)*dusk*(.23+2.0*sunset)*exp(-abs(h-8.)*.071);
  vec3 glow=vec3(.12,.24,.22)*exp(-abs(h-90.)*.16)*(1.-day);
  return upper*.68+band*.87+warm+glow*.34;
}
void main(){
  vec3 ray=normalize(vRay);
  vec3 eye=vec3(0.,radius+height,0.);
  float a=dot(ray,eye);
  float bh=max(0.,dot(eye,eye)-a*a);
  float tangentHeight=(a<0.?sqrt(bh)-radius:height);
  vec3 tangent=bh<.001 ? vec3(0.,1.,0.) : normalize(eye-ray*min(a,0.));
  float sunDir=dot(tangent,sun);
  float forward=clamp(dot(ray,sun),-1.,1.);
  vec3 c=vec3(.003,.007,.017);
  vec3 atm=atmosphere(tangentHeight,sunDir,forward);
  if(tangentHeight>0.) {
    c+=atm;
  }else {
    float t=-a-sqrt(max(0.,radius*radius-bh));
    vec3 point=eye+ray*t;
    vec3 n=normalize(point);
    float mu=clamp(dot(n,-ray),0.,1.);
    float dayAngle=dot(n,sun);
    float day=smoothstep(-.126,.064,dayAngle);
    float twilight=exp(-abs(dayAngle+.028)*16.);
    float nightWeight=1.-smoothstep(-.19,-.018,dayAngle);
    float haze=pow(1.-mu,1.65);
    vec2 uv=coord(point);
    vec4 tile=patchSample(uv);
    vec3 diffuse=mix(sampleSphere(ground,uv),tile.rgb,tile.a*max(0.,mapMode));
    float localNight=tile.a*max(0.,-mapMode);
    vec3 city=mix(sampleSphere(night,uv),tile.rgb,localNight);
    float water=smoothstep(.01,.105,diffuse.b-diffuse.r)*smoothstep(-.035,.062,diffuse.b-diffuse.g);
    vec3 ocean=vec3(.035,.135,.235)+vec3(.32,.56,.79)*diffuse;
    diffuse=mix(diffuse*vec3(.96,1.02,1.08),ocean,water);
    vec3 dark=vec3(.008,.019,.047)+.135*diffuse*vec3(.76,.84,1.16);
    float artificial=smoothstep(.066,.405,city.r);
    // Reduce the prominence of coarse global light pixels away from the two
    // detailed VIIRS regions. No new settlements are placed by the shader.
    vec3 lamps=city*vec3(1.03,.94,.85)*artificial*nightWeight*(.50+.50*localNight);
    // The cloud shell intersects the same line of sight, not the surface UV.
    float R=radius+8.6;
    vec3 cloudPoint=eye+ray*(-a-sqrt(max(0.,R*R-bh)));
    vec2 cuv=coord(cloudPoint);
    vec2 cd=density(cuv,haze);
    // Approximate sunlight cast from the 8.6 km cloud shell to the Earth.
    vec2 shadowUV=coord(point+sun*8.6/max(.16,dayAngle));
    float shade=smoothstep(.04,.57,sampleSphere(clouds,shadowUV).r);
    float shine=pow(max(0.,dot(ray,reflect(sun,n))),42.);
    float glint=water*shine*(.93-.6*mu)*smoothstep(0.,.28,dayAngle);
    vec3 surface=diffuse*(.62+.59*sqrt(max(0.,dayAngle)))*(1.-.33*shade);
    surface+=vec3(.79,.86,1.)*glint;
    surface=mix(dark,surface,day)+lamps;
    float cloudDay=smoothstep(-.106,.17,dayAngle+.032);
    vec3 cloudCol=mix(vec3(.065,.093,.133)+lamps*.32,vec3(.87,.93,1.)*(.88+.30*mu),cloudDay)*cd.y;
    cloudCol+=twilight*vec3(.25,.092,.024);
    float alpha=cd.x*mix(.51,1.,cloudDay);
    c=mix(surface,cloudCol,alpha);
    c=mix(c,c*vec3(.93,.72,.7)+vec3(.14,.046,.003),twilight*.7);
    vec3 blue=mix(vec3(.013,.041,.092),vec3(.29,.56,.94),smoothstep(-.2,.18,dayAngle));
    c=mix(c,blue,.72*haze+.1*day);
    float edge=exp(-mu*16.);
    c=mix(c,atm,edge*.83);
    c=mix(vec3(.025,.097,.19),c,max(loaded,abs(mapMode)));
  }
  // Solar disc subtends its angular diameter from the astronomical frame.
  // Bloom is drawn separately from the disc and attenuates through the limb.
  float r=length(ray-sun);
  float disk=1.-smoothstep(solarRadius*.88,solarRadius*1.12,r);
  float scatter=exp(-r*62.)*1.24+exp(-r*12.)*.56+exp(-r*4.)*.125;
  float limb=smoothstep(-1.3,1.3,tangentHeight);
  vec3 sunlight=mix(vec3(1.,.39,.094),vec3(.86,.93,1.),smoothstep(-.344,-.284,sun.y));
  // Clip the solar disc itself at the limb. Do not attenuate it a second
  // time by the visible fraction (that scalar belongs to integrated light).
  c+=sunlight*(scatter*(.23+.77*sunlit)+disk*3.6)*limb;
  c+=sunlight*pow(max(0.,forward),15.)*.12*sunlit;
  gl_FragColor=vec4(max(vec3(0.),c),1.);
}`;

function starGeometry(rows){
  const positions=[],colors=[],sizes=[];
  for(const [,ra,dec,mag,bv] of rows){
    const direction=equatorialDirection(ra,dec);
    positions.push(direction.x,direction.y,direction.z);
    const star=starAppearance(mag,bv);
    colors.push(...star.colour.map(c=>c*(.24+.82*star.brightness)));
    sizes.push(star.size);
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geo.setAttribute('tint',new T.Float32BufferAttribute(colors,3));
  geo.setAttribute('size',new T.Float32BufferAttribute(sizes,1));
  return geo;
}
function stars(){
  const geo=starGeometry(brightStars);
  const mat=new T.ShaderMaterial({
    depthWrite:false,depthTest:false,transparent:false,blending:T.AdditiveBlending,
    uniforms:{basis:{value:new T.Matrix3()},exposure:{value:0},horizon:{value:0},dpr:{value:1}},
    vertexShader:`attribute vec3 tint;attribute float size;uniform float dpr,exposure,horizon;
      uniform mat3 basis;varying vec3 col;
      void main(){
        vec3 dir=basis*position;
        gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*dir,1.);
        gl_Position.z=gl_Position.w*.999;
        col=tint*exposure*smoothstep(horizon,horizon+.064,dir.y);
        gl_PointSize=size*2.45*dpr;
      }`,
    fragmentShader:`varying vec3 col;void main(){vec2 p=gl_PointCoord-.5;
      gl_FragColor=vec4(col*exp(-dot(p,p)*17.),1.);}`,
  });
  const mesh=new T.Points(geo,mat);mesh.frustumCulled=false;mesh.renderOrder=-90;
  return mesh;
}

export function createHorizon({scene,renderer,invalidate,compact,onError,earthImages}){
  const blank=new T.DataTexture(new Uint8Array([6,12,20,255]),1,1);blank.needsUpdate=true;
  const uniforms={
    radius:{value:EARTH_RADIUS},height:{value:395},sun:{value:new T.Vector3()},
    sunlit:{value:1},solarRadius:{value:.0047},earthFrame:{value:new T.Matrix3()},
    cameraBasis:{value:new T.Matrix3()},lens:{value:new T.Vector2()},bounds:{value:new T.Vector4(0,0,1,1)},
    ground:{value:blank},night:{value:blank},clouds:{value:blank},localTile:{value:blank},
    noiseGrid:{value:noiseMap()},loaded:{value:0},mapMode:{value:0}
  };
  const material=new T.ShaderMaterial({uniforms,depthWrite:false,depthTest:false,
    vertexShader:`varying vec3 vRay;uniform mat3 cameraBasis;uniform vec2 lens;
      void main(){vRay=cameraBasis*vec3(position.xy*lens,-1.);gl_Position=vec4(position.xy,.99999,1.);}`,
    fragmentShader:fragment,
  });
  const backdrop=new T.Mesh(new T.PlaneGeometry(2,2),material);
  backdrop.frustumCulled=false;backdrop.renderOrder=-100;
  const catalogue=stars();
  scene.add(backdrop,catalogue);
  const loader=new T.TextureLoader(),textures=new Set([blank,uniforms.noiseGrid.value]);
  const requests=new Map();
  let disposed=false;
  const abort=new AbortController();
  // Retain the small embedded set if the shared full HYG catalogue is offline.
  fetch('/solar-system/sky/hyg-v41-mag65.json',{signal:abort.signal,cache:'force-cache'})
    .then(r=>r.ok?r.json():null).then(data=>{
      if(disposed||data?.version!==1||data.epoch!=='J2000.0'||!Array.isArray(data.stars)||
        data.stars.length<8000||data.stars.length>12000||
        data.stars.some(row=>!Array.isArray(row)||row.length!==5||!row.slice(0,4).every(Number.isFinite)||
          (row[4]!==null&&!Number.isFinite(row[4]))))return;
      const updated=starGeometry(data.stars);
      catalogue.geometry.dispose();catalogue.geometry=updated;invalidate();
    }).catch(()=>{ /* Bright-star fallback stays visible. */ });
  // This renderer owns the THREE.Texture wrappers; the solar view retains
  // ownership of the underlying decoded images. Never mutate the source GPU
  // objects, and never replace a full map with an out-of-order preview.
  function use(key,texture){
    const old=uniforms[key].value;
    if(old!==blank){textures.delete(old);old.dispose();}
    if(key!=='localTile')texture.wrapS=T.RepeatWrapping;
    texture.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());
    texture.colorSpace=T.NoColorSpace;
    texture.needsUpdate=true;
    textures.add(texture);uniforms[key].value=texture;
    if(key==='ground')uniforms.loaded.value=1;
  }
  const shared=earthImages?.();
  function request(key,path,fallback){
    requests.set(key,'loading');
    const original=shared?.[key];
    const minWidth=key==='ground'?(compact?4096:8192):2048;
    if(original?.width&&original.width<=renderer.capabilities.maxTextureSize){
      use(key,new T.Texture(original));
      if(original.width>=minWidth){requests.set(key,'ready');return;}
    }
    const done=t=>{
      if(disposed){t.dispose();return;}
      use(key,t);requests.set(key,'ready');invalidate();
    };
    const fail=()=>{
      if(disposed)return;
      requests.set(key,'missing');
      onError(uniforms[key].value===blank?key:'detail');invalidate();
    };
    const load=()=>{
      if(disposed)return;
      loader.load('/solar-system/textures/'+path,done,undefined,()=>{
        if(disposed)return;
        if(fallback&&uniforms[key].value===blank)loader.load('/solar-system/textures/'+fallback,done,undefined,fail);
        else fail();
      });
    };
    if(shared?.refine&&key!=='ground'){
      shared.refine(path).then(image=>{
        if(disposed)return;
        if(image?.width)done(new T.Texture(image));else load();
      },load);
    }else load();
  }
  request('ground',compact?'optimized/earth_daymap-4096.webp':'8k_earth_daymap.jpg','2k_earth_daymap.jpg');
  request('night','earth_night_2016.jpg');
  request('clouds','2k_earth_clouds.jpg');
  // These three regions never overlap in the camera footprint. Keep just
  // one 4K atlas resident; stale decodes from fast scrubbing cannot replace it.
  let patchName=null,serial=0;
  function patch(name,x,y,width,height,mode){
    if(patchName===name)return;
    const ticket=++serial;
    if(patchName)requests.delete(patchName);
    patchName=name;
    const old=uniforms.localTile.value;
    if(old!==blank){textures.delete(old);old.dispose();}
    uniforms.localTile.value=blank;uniforms.mapMode.value=0;
    if(!name)return;
    requests.set(name,'loading');
    const reveal=(t,full)=>{
      if(disposed||ticket!==serial||(!full&&requests.get(name)==='ready')){t.dispose();return;}
      use('localTile',t);
      uniforms.bounds.value.set(x,y,width,height);uniforms.mapMode.value=mode;
      if(full)requests.set(name,'ready');
      invalidate();
    };
    loader.load(previews[name],t=>reveal(t,false));
    loader.load('/solar-system/tiangong/'+name+'.webp',t=>reveal(t,true),undefined,()=>{
      if(disposed||ticket!==serial)return;
      requests.set(name,'missing');onError(name);invalidate();
    });
  }
  function readyToPlay(){
    // The inline local tile is particularly important at night: do not fly
    // past the city while the large night mosaic is still on the network.
    const tileReady=!patchName||uniforms.mapMode.value!==0||requests.get(patchName)==='missing';
    return tileReady&&(uniforms.loaded.value!==0||uniforms.mapMode.value!==0||requests.get('ground')!=='loading');
  }
  function update(camera,frame){
    uniforms.cameraBasis.value.setFromMatrix4(camera.matrixWorld);
    uniforms.sun.value.copy(frame.sun);
    uniforms.sunlit.value=frame.visible;
    uniforms.solarRadius.value=frame.solarRadius;
    uniforms.height.value=frame.height;
    uniforms.earthFrame.value.copy(frame.earthFrame);
    const tan=Math.tan(T.MathUtils.degToRad(camera.fov*.5))/camera.zoom;
    uniforms.lens.value.set(camera.aspect*tan,tan);
    const {longitude:lon,latitude:lat}=frame;
    if(lon>4&&lon<81&&lat<0)patch('mozambique',27,-36,36,18,1);
    else if(lon>89&&lon<156&&lat>6)patch('east-china',108,27,18,9,-1);
    else if(lon>-105&&lon< -30&&lat<11&&lat> -41)patch('andes',-85.5,-22.5,36,18,-1);
    else patch(null);
    const u=catalogue.material.uniforms;
    u.basis.value.copy(frame.basis).transpose();
    u.dpr.value=renderer.getPixelRatio();
    u.exposure.value=T.MathUtils.lerp(1.14,.43,frame.visible);
    u.horizon.value=-Math.sqrt(1-(EARTH_RADIUS/(EARTH_RADIUS+frame.height))**2);
  }
  function dispose(){
    disposed=true;abort.abort();
    for(const mesh of [backdrop,catalogue]){mesh.geometry.dispose();mesh.material.dispose();}
    for(const t of textures)t.dispose();
  }
  return {update,dispose,readyToPlay,status:()=>Object.fromEntries(requests),starCount:()=>catalogue.geometry.attributes.position.count};
}
