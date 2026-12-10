import { WebGLRenderer, ShaderMaterial, Scene, Mesh, PlaneGeometry, OrthographicCamera, PerspectiveCamera, Data3DTexture, Texture, TextureLoader, HalfFloatType, WebGLRenderTarget, RepeatWrapping, LinearFilter, RGBAFormat, UnsignedByteType, SRGBColorSpace, Vector2, Vector3, Matrix4, BufferGeometry, Float32BufferAttribute, Points, AdditiveBlending } from 'three';
import fragment from './volume.glsl?raw';
import fieldSource from './field.glsl?raw';
import { EXTENT, FIELD_SIZE, REFERENCE_EYE_DISTANCE, REFERENCE_WIDTH, TRAPEZIUM, referencePosition } from './Field';
import { AutoQuality, initialQuality, QUALITY_PRESETS, type Quality } from './Quality';
import { detectCapabilities, isSoftwareRenderer } from '../../black-hole/src/quality/Quality';
import { BloomPyramid, hdrTarget } from '../../platform/bloom';
export type { Quality } from './Quality';
// The same reference projection positions landmarks, the exciting source
// and observed stellar centroids on both sides of the rendering pipeline.
const fieldShader=`
const float REFERENCE_WIDTH=${REFERENCE_WIDTH.toFixed(1)};
const float REFERENCE_EYE_DISTANCE=${REFERENCE_EYE_DISTANCE.toFixed(1)};
`+fieldSource;

export class NebulaRenderer {
 readonly renderer:WebGLRenderer;
 private scene=new Scene();
 private screenCamera=new OrthographicCamera(-1,1,1,-1,0,1);
 private geometry=new PlaneGeometry(2,2);
 private stars=new Scene();
 private starGeometry=new BufferGeometry();
 private map:Data3DTexture|null=null;
 private detail:Texture|null=null;
 private infraredGuide:Texture|null=null;
 private readonly sceneTarget:WebGLRenderTarget;
 private readonly bloom:BloomPyramid;
 private readonly quad:Mesh;
 readonly capabilities;
 private readonly software:boolean;
 private noise:Data3DTexture|null=null;
 private data:Uint8Array|null=null;
 private worker:Worker|null=null;
 private cancelWorker=()=>{};
 private abort=new AbortController();
 private starMaterial=new ShaderMaterial({
  transparent:true,depthWrite:false,depthTest:false,blending:AdditiveBlending,
  uniforms:{uField:{value:null},uNoise:{value:null},uDetail:{value:null},uEye:{value:new Vector3()},uScale:{value:1},uRaster:{value:new Vector2()},uBrightness:{value:.7},uBand:{value:0},uSplit:{value:false},uNoiseLayers:{value:3},uStarSteps:{value:48}},
  vertexShader:fieldShader+String.raw
`
attribute vec3 tint; attribute float power; attribute float infrared; attribute float background;
varying vec3 vTint; varying float vPower; varying float vTransmission; varying float vSize;
varying vec2 vCenter; varying float vSoft;
uniform vec3 uEye; uniform float uScale; uniform vec2 uRaster;
void main(){
 vec4 world=modelMatrix*vec4(position,1.);vec4 p=viewMatrix*world;
 gl_Position=projectionMatrix*p;
 vSize=max(2.,clamp(power*157./max(.7,-p.z),3.,24.)*uScale);
 vSoft=background*(1.-smoothstep(.45,.93,uScale))*(1.-smoothstep(2.,3.5,vSize));
 gl_PointSize=vSoft>0.?max(5.,vSize):vSize;
 vCenter=(.5+.5*gl_Position.xy/gl_Position.w)*uRaster;
 vTint=tint;vPower=power;
 float band=bandAt(.5+.5*gl_Position.x/gl_Position.w);
 vTransmission=starTransmission(uEye,world.xyz,band)*mix(1.,smoothstep(.05,.98,band),infrared)
  *smoothstep(.15,.9,length(world.xyz-uEye));
}`,
  fragmentShader:String.raw
`
varying vec3 vTint; varying float vPower; varying float vTransmission;varying float vSize;
varying vec2 vCenter; varying float vSoft;uniform float uBrightness;
void main(){
 float r=length((gl_PointCoord-.5)*vSize);
 if(vSoft>0.)r=length(gl_FragCoord.xy-vCenter);
 float core=exp(-r*r/.48),halo=exp(-r*r/max(1.,vSize*vSize*.052))*.09;
 float profile=(core+halo)*(1.-smoothstep(vSize*.36,vSize*.5,r));
 if(vSoft>0.){
  // Sample at the projected subpixel centre, with a wider energy-scaled
  // radial footprint so weak stars upsample without a raster-square core.
  float soft=(.56*exp(-r*r/.86)+.025*exp(-r*r/1.65))*(1.-smoothstep(1.1,2.,r));
  profile=mix(profile,soft,vSoft);
 }
 float alpha=profile*vTransmission*uBrightness;
 gl_FragColor=vec4(vTint*min(3.,vPower),alpha);
}`,
 });
 private material=new ShaderMaterial({
  vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}',
  fragmentShader:fragment.replace('// FIELD_FUNCTIONS',fieldShader),depthTest:false,depthWrite:false,
  uniforms:{uField:{value:null},uNoise:{value:null},uDetail:{value:null},uInfrared:{value:null},uBand:{value:0},uSplit:{value:false},uCameraMatrix:{value:new Matrix4()},uEye:{value:new Vector3()},uAspect:{value:1},uFov:{value:1},uImageFootprint:{value:1},uSteps:{value:96},uNoiseLayers:{value:3},uStarSteps:{value:48},uShadowSteps:{value:3},uCluster:{value:new Vector3(...referencePosition(...TRAPEZIUM))}},
 });
 readonly errors:string[]=[];
 readonly adaptive:AutoQuality;
 get quality(){return this.adaptive.mode;}
 get current(){return this.adaptive.current;}
 exposure=1.25;
 starBrightness=.7;
 band=0;
 split=false;
 private infraredStars=0;
 frames=0;
 private width=1;
 private height=1;
 private anchorStars=0;
 private disposed=false;
 constructor(canvas:HTMLCanvasElement){
  this.renderer=new WebGLRenderer({canvas,alpha:false,antialias:false,powerPreference:'high-performance'});
  this.renderer.outputColorSpace=SRGBColorSpace;this.renderer.autoClear=false;
  this.capabilities=detectCapabilities(this.renderer.getContext() as WebGL2RenderingContext);
  this.software=isSoftwareRenderer(this.capabilities.gpu);
  this.adaptive=new AutoQuality(initialQuality(this.software,this.capabilities.mobile));
  const targetType=this.capabilities.floatBuffer?HalfFloatType:UnsignedByteType;
  this.sceneTarget=hdrTarget(targetType);this.bloom=new BloomPyramid(targetType);
  this.renderer.debug.onShaderError=(gl,program)=>{const error=gl.getProgramInfoLog(program)||'Shader compilation failed';this.errors.push(error);console.error(error);};
  this.quad=new Mesh(this.geometry,this.material);this.quad.frustumCulled=false;this.scene.add(this.quad);
 }
 async initialize(){
  const build=new Promise<Uint8Array>((resolve,reject)=>{
   this.worker=new Worker(new URL('./field.worker.ts',import.meta.url),{type:'module'});
   this.cancelWorker=()=>reject(new Error('Scene disposed'));
   this.worker.onmessage=event=>{this.worker?.terminate();this.worker=null;event.data.error?reject(new Error(event.data.error)):resolve(event.data.data);};
   this.worker.onerror=()=>{this.worker?.terminate();this.worker=null;reject(new Error('三维云场未能建立'));};
   this.worker.postMessage({});
  });
  type ObservedStar={x:number;y:number;power:number;color:number[]};
  const loadStars=async(name:string):Promise<ObservedStar[]>=>{
   const response=await fetch(`/orion-nebula/${name}.json`,{signal:this.abort.signal});
   if(!response.ok)throw new Error('星点资料未能加载');
   return response.json();
  };
  const loader=new TextureLoader();
  const [volume,stars,image,infrared,catalog]=await Promise.allSettled([
   build,loadStars('stars'),loader.loadAsync('/orion-nebula/cloud-guide.webp'),
   loader.loadAsync('/orion-nebula/infrared-guide.webp'),loadStars('infrared-stars'),
  ]);
  if(this.disposed||volume.status==='rejected'||stars.status==='rejected'||image.status==='rejected'||
   infrared.status==='rejected'||catalog.status==='rejected'){
   if(image.status==='fulfilled')image.value.dispose();
   if(infrared.status==='fulfilled')infrared.value.dispose();
   if(this.disposed)return;
   throw new Error('星云体积或参考素材未能加载');
  }
  this.detail=image.value;this.detail.colorSpace=SRGBColorSpace;
  this.infraredGuide=infrared.value;this.infraredGuide.colorSpace=SRGBColorSpace;
  this.material.uniforms.uDetail.value=this.detail;
  this.material.uniforms.uInfrared.value=this.infraredGuide;
  this.data=volume.value;
  const [nx,ny,nz]=FIELD_SIZE;
  this.map=new Data3DTexture(this.data,nx,ny,nz);this.map.format=RGBAFormat;this.map.type=UnsignedByteType;
  this.map.minFilter=LinearFilter;this.map.magFilter=LinearFilter;this.map.unpackAlignment=1;this.map.needsUpdate=true;
  this.material.uniforms.uField.value=this.map;this.starMaterial.uniforms.uField.value=this.map;
  const noiseData=new Uint8Array(64*64*64*4);let noiseSeed=771;
  for(let i=0;i<noiseData.length;i++){noiseSeed=(Math.imul(noiseSeed,1664525)+1013904223)>>>0;noiseData[i]=noiseSeed>>>24;}
  this.noise=new Data3DTexture(noiseData,64,64,64);this.noise.format=RGBAFormat;
  this.noise.minFilter=LinearFilter;this.noise.magFilter=LinearFilter;this.noise.wrapS=RepeatWrapping;this.noise.wrapT=RepeatWrapping;this.noise.wrapR=RepeatWrapping;this.noise.needsUpdate=true;
  this.material.uniforms.uNoise.value=this.noise;this.starMaterial.uniforms.uNoise.value=this.noise;
  const positions:number[]=[],colors:number[]=[],powers:number[]=[],bands:number[]=[];
  const add=(x:number,y:number,z:number,power:number,tint:number[],nir=0)=>{positions.push(x,y,z);colors.push(...tint);powers.push(power);bands.push(nir);};
  let seed=1926;const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  // Measured centroids keep their image coordinates at the nominal viewpoint.
  // Depth assignments are seeded display positions rather than star distances.
  for(const [catalogue,nir] of [[stars.value,0],[catalog.value,1]] as const){
   for(const star of catalogue){
    const z=nir?-3-random()*8:random()*11-6;
    const color=star.color.map(v=>v<.04045?v/12.92:((v+.055)/1.055)**2.4);
    const margin=Math.min(star.x,star.y,1-star.x,1-star.y);
    const fade=Math.min(1,margin/.15);
    add(...referencePosition(star.x,1-star.y,z),Math.pow(star.power,2.35)*fade*fade*(nir?.83:1.18),color,nir);
   }
  }
  this.infraredStars=catalog.value.length;
  this.anchorStars=powers.length;
  // Additional stars provide all-direction depth; these positions are illustrative.
  for(let i=0;i<6200;i++){
   const theta=random()*Math.PI*2,cy=random()*2-1,radius=70+random()*150,s=Math.sqrt(1-cy*cy);
   const warm=random()>.7;
   add(Math.cos(theta)*s*radius,cy*radius,Math.sin(theta)*s*radius,.014+Math.pow(random(),7)*.48,warm?[1,.82,.65]:[.72,.83,1]);
  }
  for(let i=0;i<1800;i++)add((random()-.5)*100,(random()-.5)*75,random()*55-35,.013+Math.pow(random(),8)*.28,[.8,.88,1]);
  // Shuffle only the background, retaining all depth layers in reduced draw ranges.
  for(let i=powers.length-1;i>this.anchorStars;i--){
   const j=this.anchorStars+Math.floor(random()*(i-this.anchorStars+1));
   [powers[i],powers[j]]=[powers[j],powers[i]];
   for(let k=0;k<3;k++){
    [positions[i*3+k],positions[j*3+k]]=[positions[j*3+k],positions[i*3+k]];
    [colors[i*3+k],colors[j*3+k]]=[colors[j*3+k],colors[i*3+k]];
   }
  }
  this.starGeometry.setAttribute('position',new Float32BufferAttribute(positions,3));
  this.starGeometry.setAttribute('tint',new Float32BufferAttribute(colors,3));
  this.starGeometry.setAttribute('power',new Float32BufferAttribute(powers,1));
  this.starGeometry.setAttribute('infrared',new Float32BufferAttribute(bands,1));
  this.starGeometry.setAttribute('background',new Float32BufferAttribute(new Float32Array(powers.length).fill(1,this.anchorStars),1));
  this.stars.add(new Points(this.starGeometry,this.starMaterial));
  this.resize(this.width,this.height);
  await this.renderer.compileAsync(this.scene,this.screenCamera);
  for(const material of [this.bloom.filter,this.bloom.output]){
   this.quad.material=material;
   await this.renderer.compileAsync(this.scene,this.screenCamera);
  }
  this.quad.material=this.material;
  if(this.errors.length)throw new Error('星云着色器初始化失败');
 }
 resize(width:number,height:number){
  this.width=Math.max(1,width);this.height=Math.max(1,height);
  const preset=QUALITY_PRESETS[this.current];
  const pixels=Math.min(preset.pixels,this.software?(this.current==='high'?320000:160000):
   this.capabilities.mobile?650000:Infinity);
  const ratio=Math.min(devicePixelRatio,preset.ratio,Math.sqrt(pixels/(this.width*this.height)));
  this.renderer.setPixelRatio(ratio);this.renderer.setSize(width,height,false);
  this.sceneTarget.setSize(this.renderer.domElement.width,this.renderer.domElement.height);
  this.bloom.resize(this.sceneTarget.width,this.sceneTarget.height);
  this.material.uniforms.uSteps.value=preset.volumeSteps;this.starMaterial.uniforms.uScale.value=ratio;
  this.starMaterial.uniforms.uRaster.value.set(this.sceneTarget.width,this.sceneTarget.height);
  this.material.uniforms.uNoiseLayers.value=this.starMaterial.uniforms.uNoiseLayers.value=preset.noiseLayers;
  this.starMaterial.uniforms.uStarSteps.value=preset.starSteps;
  this.material.uniforms.uShadowSteps.value=preset.shadowSteps;
  this.starGeometry.setDrawRange(0,this.anchorStars+preset.backgroundStars);
  this.adaptive.exclude(performance.now());
 }
 setQuality(value:Quality){this.adaptive.setMode(value,performance.now());this.resize(this.width,this.height);}
 sample(ms:number,now:number){
  if(this.adaptive.sample(ms,now))this.resize(this.width,this.height);
 }
 diagnostics(){return {preset:QUALITY_PRESETS[this.current],width:this.renderer.domElement.width,height:this.renderer.domElement.height,anchorStars:this.anchorStars,infraredStars:this.infraredStars,capabilities:this.capabilities,drawnStars:this.starGeometry.drawRange.count,qualityChanges:this.adaptive.changes,sampledWindows:this.adaptive.windows,memory:{...this.renderer.info.memory},programs:this.renderer.info.programs?.length};}
 render(camera:PerspectiveCamera){
  if(this.disposed||!this.map)return;
  camera.updateMatrixWorld();
  this.material.uniforms.uCameraMatrix.value.copy(camera.matrixWorld);this.material.uniforms.uEye.value.copy(camera.position);
  this.material.uniforms.uAspect.value=camera.aspect;this.material.uniforms.uFov.value=Math.tan(camera.fov*Math.PI/360);
  const m=this.material.uniforms,s=this.starMaterial.uniforms;
  m.uBand.value=s.uBand.value=this.band;m.uSplit.value=s.uSplit.value=this.split;
  m.uImageFootprint.value=2*m.uFov.value*2048/(REFERENCE_WIDTH*this.sceneTarget.height);
  this.starMaterial.uniforms.uEye.value.copy(camera.position);this.starMaterial.uniforms.uBrightness.value=this.starBrightness;
  this.quad.material=this.material;
  this.renderer.setRenderTarget(this.sceneTarget);
  this.renderer.clear();this.renderer.render(this.scene,this.screenCamera);this.renderer.render(this.stars,camera);
  this.bloom.render(this.sceneTarget,this.exposure,this.current==='minimal'?0:.19,.46,(material,target)=>{
   this.quad.material=material;
   this.renderer.setRenderTarget(target);
   this.renderer.render(this.scene,this.screenCamera);
  });
  this.renderer.setRenderTarget(null);this.frames++;
 }
 // Conservative coarse visibility for labels; stars use the detailed GPU field.
 transmission(from:Vector3,to:Vector3){
  if(!this.data)return 1;
  const [nx,ny,nz]=FIELD_SIZE,delta=to.clone().sub(from),length=delta.length(),steps=Math.max(16,Math.ceil(length*2));
  let optical=0;
  for(let i=0;i<steps;i++){
   const p=from.clone().addScaledVector(delta,(i+.5)/steps);
   if(Math.abs(p.x)>=EXTENT[0]||Math.abs(p.y)>=EXTENT[1]||Math.abs(p.z)>=EXTENT[2])continue;
   const x=Math.round((p.x/(2*EXTENT[0])+.5)*(nx-1)),y=Math.round((p.y/(2*EXTENT[1])+.5)*(ny-1)),z=Math.round((p.z/(2*EXTENT[2])+.5)*(nz-1));
   const index=(x+nx*(y+ny*z))*4;optical+=(this.data[index]*(.39-.17*this.band)+this.data[index+1]*(3.3-2.74*this.band))/255*length/steps;
  }
  return Math.exp(-optical);
 }
 dispose(){
  if(this.disposed)return;this.disposed=true;this.abort.abort();this.worker?.terminate();this.worker=null;this.cancelWorker();
  this.map?.dispose();this.detail?.dispose();this.infraredGuide?.dispose();this.noise?.dispose();this.sceneTarget.dispose();this.bloom.dispose();this.data=null;this.geometry.dispose();this.material.dispose();this.starGeometry.dispose();this.starMaterial.dispose();
  this.renderer.dispose();this.renderer.forceContextLoss();
 }
}
