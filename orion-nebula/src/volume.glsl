uniform mat4 uCameraMatrix;
uniform vec3 uEye;
uniform vec3 uCluster;
uniform float uAspect;
uniform float uFov;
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
  // A fixed screen-space offset breaks coherent ray-march bands without
  // introducing temporal noise when the observer pauses.
  float jitter=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  for(int i=0;i<192;i++){
   if(i>=uSteps||trans<.006)break;
   float distance=range.x+(float(i)+jitter)*stepSize;
   vec3 p=uEye+ray*distance;
   vec4 cell=field(p);
   if(cell.r+cell.g<.0007)continue;
   vec2 uv=referenceUv(p);
   float ext=extinction(cell,band);
   float alpha=1.-exp(-ext*stepSize);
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
   uvMoment+=contribution*uv;
   emitted+=contribution;
   trans*=1.-alpha;
  }
 }
 // The photograph constrains a reference projection, with no measured colour
 // at every depth. Sample its appearance once at the emission centroid.
 // Repeating the high-resolution photograph at every integration step extrudes
 // residual stars and filaments into dotted trails in oblique views.
 vec2 uv=emitted>.00001?uvMoment/emitted:vec2(.5);
 // Derivatives stay outside divergent control flow, including empty pixels.
 vec2 dx=dFdx(uv)*2048.,dy=dFdy(uv)*2048.;
 float lod=clamp(log2(max(1.,max(length(dx),length(dy)))),0.,6.);
 if(emitted>.00001){
  vec3 observed=band<.001?textureLod(uDetail,uv,lod).rgb:band>.999?textureLod(uInfrared,uv,lod).rgb:
   mix(textureLod(uDetail,uv,lod).rgb,textureLod(uInfrared,uv,lod).rgb,band);
  rgb+=emitted*observed;
 }
 gl_FragColor=vec4(rgb,1.);
}
