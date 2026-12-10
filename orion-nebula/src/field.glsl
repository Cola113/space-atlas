precision highp sampler3D;
uniform sampler3D uField;
uniform sampler3D uNoise;
uniform sampler2D uDetail;
uniform sampler2D uInfrared;
uniform float uBand;
uniform bool uSplit;
uniform int uNoiseLayers;
uniform int uStarSteps;
const vec3 extent=vec3(32.,24.,26.);
vec2 intersectCloud(vec3 origin,vec3 ray){
 vec3 safeRay=mix(vec3(.000001),ray,step(vec3(.000001),abs(ray)));
 vec3 a=(-extent-origin)/safeRay,b=(extent-origin)/safeRay;
 vec3 lo=min(a,b),hi=max(a,b);
 return vec2(max(0.,max(lo.x,max(lo.y,lo.z))),min(hi.x,min(hi.y,hi.z)));
}
vec2 referenceUv(vec3 p){return p.xy/(REFERENCE_WIDTH*(1.-p.z/REFERENCE_EYE_DISTANCE))+.5;}
float bandAt(float x){return uSplit?smoothstep(.492,.508,x):uBand;}
float imageMask(vec2 uv){return smoothstep(0.,.13,min(min(uv.x,uv.y),min(1.-uv.x,1.-uv.y)))*(1.-smoothstep(.38,.71,length((uv-.5)*vec2(.93,1.))));}
vec4 baseField(vec3 p){return texture(uField,clamp(p/(extent*2.)+.5,0.,1.));}
vec4 field(vec3 p){
 vec4 cell=baseField(p);
 if(cell.r+cell.g<.0007)return cell;
 float w=texture(uNoise,p*.026).r;
 if(uNoiseLayers>=2)w=mix(w,texture(uNoise,p*.064).g,.32);
 if(uNoiseLayers>=3)w=mix(w,texture(uNoise,p*.121).b,.15);
 cell.r*=.67+.68*w;
 cell.g*=.79+.46*w;
 return cell;
}
float extinction(vec4 cell,float band){
 return cell.r*mix(.39,.22,band)+cell.g*mix(3.3,.56,band);
}
vec3 cloudColor(vec3 p,float lod,float band){
 vec2 uv=referenceUv(p);
 if(band<=0.)return textureLod(uDetail,uv,lod).rgb;
 if(band>=1.)return textureLod(uInfrared,uv,lod).rgb;
 return mix(textureLod(uDetail,uv,lod).rgb,textureLod(uInfrared,uv,lod).rgb,band);
}
float starTransmission(vec3 eye,vec3 star,float band){
 vec3 offset=star-eye;float distance=length(offset);vec3 ray=offset/max(distance,.0001);
 vec2 range=intersectCloud(eye,ray);range.y=min(range.y,distance);
 if(range.y<=range.x)return 1.;
 float stepSize=(range.y-range.x)/float(uStarSteps),optical=0.;
 for(int i=0;i<48;i++){if(i>=uStarSteps)break;optical+=extinction(baseField(eye+ray*(range.x+(float(i)+.5)*stepSize)),band)*stepSize;}
 return exp(-optical);
}
