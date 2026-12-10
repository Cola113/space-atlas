uniform mat4 uCameraMatrix;
uniform vec3 uEye;
uniform vec3 uCluster;
uniform float uAspect;
uniform float uFov;
uniform float uImageFootprint;
uniform int uSteps;
uniform int uShadowSteps;
varying vec2 vUv;
// FIELD_FUNCTIONS

void main(){
 vec2 ndc=vUv*2.-1.;
 vec3 ray=normalize(mat3(uCameraMatrix)*vec3(ndc.x*uAspect*uFov,ndc.y*uFov,-1.));
 vec2 range=intersectCloud(uEye,ray);
 float band=bandAt(vUv.x);
 vec3 rgb=vec3(.00016,.00021,.00034);float trans=1.;
 vec2 uvMoment=vec2(0.);
 float emitted=0.;
 if(range.y>range.x){
  float stepSize=(range.y-range.x)/float(uSteps);
  float projection=max(.22,abs(ray.z));
  float obliquity=length(ray.xy);
  for(int i=0;i<192;i++){
   if(i>=uSteps||trans<.006)break;
   float distance=range.x+(float(i)+.5)*stepSize;
   vec3 p=uEye+ray*distance;
   vec4 cell=field(p);
   if(cell.r+cell.g<.0007)continue;
   vec2 uv=referenceUv(p);
   float ext=extinction(cell,band);
   float alpha=1.-exp(-ext*stepSize);
   // Footprint in guide texels, including how far a step travels across the
   // front projection. The dominant image term uses near-pixel native detail.
   float projectedStep=length(p.xy/(REFERENCE_EYE_DISTANCE-p.z)-ray.xy/max(.22,-ray.z));
   float footprint=max(distance*uImageFootprint,projectedStep*stepSize*7.);
   float lod=clamp(log2(max(1.,footprint))+.85*obliquity/projection,0.,3.5);
   vec3 observed=cloudColor(p,lod,band);
   vec3 toLight=uCluster-p;
   float lightDistance=length(toLight);
   vec3 lightDirection=toLight/max(.001,lightDistance);
   float depth=0.;
   for(int j=0;j<4;j++){
    if(j>=uShadowSteps)break;
    float h=lightDistance/float(uShadowSteps);
    depth+=extinction(baseField(p+lightDirection*(float(j)+.5)*h),band)*h;
   }
   float shadow=exp(-depth);
   // Henyey–Greenstein, with cos(scatter angle) = ray · toLight.
   float g=.47,cosine=dot(ray,lightDirection);
   float phase=(1.-g*g)/pow(max(.12,1.+g*g-2.*g*cosine),1.5);
   float light=shadow*phase/(1.+.018*lightDistance*lightDistance);
   float emission=cell.r*mix(.94,.34,band)*(1.+.38*light+.27*cell.b+.24*cell.a)*imageMask(uv);
   float contribution=trans*alpha*emission/max(ext,.0001);
   rgb+=contribution*observed;
   uvMoment+=contribution*uv;
   emitted+=contribution;
   trans*=1.-alpha;
  }
 }
 // Preserve small filaments in the integrated image footprint instead of
 // increasing the density or brightness of the entire reconstructed stratum.
 if(emitted>.006){
  vec2 uv=uvMoment/emitted;
  vec3 fine=band<.001?textureLod(uDetail,uv,.4).rgb:band>.999?textureLod(uInfrared,uv,.4).rgb:
   mix(textureLod(uDetail,uv,.4).rgb,textureLod(uInfrared,uv,.4).rgb,band);
  vec3 soft=band<.001?textureLod(uDetail,uv,3.6).rgb:band>.999?textureLod(uInfrared,uv,3.6).rgb:
   mix(textureLod(uDetail,uv,3.6).rgb,textureLod(uInfrared,uv,3.6).rgb,band);
  rgb*=mix(vec3(1.),clamp((fine+.025)/(soft+.025),.4,1.65),.58*smoothstep(.006,.15,emitted));
 }
 gl_FragColor=vec4(rgb,1.);
}
