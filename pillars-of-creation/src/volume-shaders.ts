// All distances are in the print model's coordinates, never astronomical units.
// Baked signed distance is positive inside the clouds. Outside the narrow band
// it saturates at ~10.7 model units. Keep empty-space steps below that bound.
const field = `
precision highp sampler3D;
uniform sampler3D volume;
uniform sampler3D grain;
uniform float infrared;
uniform int selectedPart;
uniform bool isolated;
uniform float densityScale;
uniform bool clipEnabled;
uniform bool clipHeight;
uniform float cutPosition;
const vec3 extent = vec3(48.,48.,80.);
int partAt(vec3 p) { return p.z < -43. ? 0 : p.z < -13. ? 1 : p.z < 35. ? 2 : 3; }
bool excluded(vec3 p) {
  return (isolated && selectedPart >= 0 && partAt(p) != selectedPart)
    || (clipEnabled && (clipHeight ? p.y : p.z) > cutPosition);
}
vec2 rayBounds(vec3 origin,vec3 direction) {
  vec3 lower=-extent, upper=extent;
  if(isolated && selectedPart>=0) {
    lower.z=selectedPart==0 ? -80. : selectedPart==1 ? -43. : selectedPart==2 ? -13. : 35.;
    upper.z=selectedPart==0 ? -43. : selectedPart==1 ? -13. : selectedPart==2 ? 35. : 80.;
  }
  if(clipEnabled) {
    if(clipHeight) upper.y=min(upper.y,cutPosition);
    else upper.z=min(upper.z,cutPosition);
  }
  if(any(lessThanEqual(upper,lower))) return vec2(1.,0.);
  vec3 safe=mix(vec3(1.e-6),direction,step(vec3(1.e-6),abs(direction)));
  vec3 a=(lower-origin)/safe,b=(upper-origin)/safe;
  vec3 lo=min(a,b),hi=max(a,b);
  return vec2(max(0.,max(lo.x,max(lo.y,lo.z))),min(hi.x,min(hi.y,hi.z)));
}
vec3 noise3(vec3 p) { return textureLod(grain, p/64., 0.).rgb - .5; }
float sdf(vec3 p) {
  vec3 q = p / extent * .5 + .5;
  float d = (textureLod(volume, clamp(q,0.,1.), 0.).r * 255. - 128.) / 12.;
  // An irregular diffuse foot obscures the print model's flat cuts.
  float root = -p.y-37. + 5.*sin(p.z*.12 + p.x*.16) + 3.*sin(p.z*.21-p.x*.11);
  if(p.z>40.) {
    // Erode the reconstructed support under the nearest spire.
    vec3 curl = noise3(p*.14);
    d = min(d, p.x-30.-p.y*.46+curl.r*6.);
    d = min(d, 41.-p.x - p.y*.19 + curl.g*5.);
    d = min(d, 64.-p.z - p.y*.3 + curl.b*5.);
  }
  return min(max(d,root), min(46.-abs(p.x),79.-abs(p.z)));
}
`;

export const skyVertex = `
varying vec2 plane;
void main() {
  plane = position.xy;
  gl_Position = vec4(plane,0.,1.);
}`;

export const skyFragment = field + `
varying vec2 plane;
uniform vec2 lens;
uniform mat3 basis;
uniform float stepSize;
uniform vec3 eye;

float fbm(vec3 q) {
  return noise3(q).r + .54*noise3(q*2.08).g + .29*noise3(q*4.31).b
    + .16*noise3(q*8.8).r + .085*noise3(q*17.9).g + .045*noise3(q*38.).b;
}
vec3 sky(vec3 v) {
  vec3 q = v * vec3(4.,6.,4.);
  float n = fbm(q + noise3(q*.7)*1.3);
  float veil = fbm(q*2. + n);
  float band = exp(-abs(v.y + v.x*.22 - .1 + .29*n)*3.7);
  vec3 blue = mix(vec3(.065,.27,.28),vec3(.049,.13,.30),infrared);
  vec3 gas = mix(vec3(.62,.34,.14),vec3(.44,.19,.17),infrared);
  return vec3(.006,.012,.036) + blue*(.44+band)*max(.15, .88+n+veil*.34)
    + gas*(.36+band)*pow(max(.0,.15+veil*.5+n*.63-v.y*.43),1.6);
}
void main() {
  vec3 v = normalize(basis * vec3(plane * lens, -1.));
  vec2 bounds=rayBounds(eye,v);
  float start=bounds.x,end=bounds.y;
  float jitter = fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
  float t = start + stepSize*jitter;
  vec3 emitted = vec3(0.);
  float through = 1.;
  vec3 light = normalize(vec3(.7,1.,-.35));
  for(int i=0;i<224;i++) {
    if(t>=end || through < .008) break;
    vec3 p = eye + t*v;
    if(excluded(p)) { t += stepSize; continue; }
    float dist = sdf(p);
    if(dist < -6.) { t += max(stepSize, -dist-5.5); continue; }
    vec3 w = p*vec3(1.,.72,1.);
    vec3 warp = noise3(w*.19)*2.7 + noise3(w*.61)*1.35;
    vec3 q = p+warp;
    float d = sdf(q);
    float fog = fbm(w*.37+warp*.45);
    float detail = noise3(q*8.).g*.19+noise3(q*19.).b*.09;
    float depth = d + 2.85*fog + 2.8*detail;
    float vapor = smoothstep(-5.,-.65,depth)*.064;
    float cloud = smoothstep(-1.25,1.4,depth);
    float weight = smoothstep(-48.,-32.,p.y)*smoothstep(0.,8.,79.-abs(p.z))*smoothstep(0.,10.,48.-abs(p.x));
    float selection = selectedPart < 0 || partAt(p) == selectedPart ? 1. : .19;
    float density = (vapor + cloud)*max(.08,1.+fog*1.25+detail)*weight*densityScale*selection;
    if (density > .0001) {
      float slope = (d - sdf(q+light*1.55))/1.55;
      float exposure = clamp(.44+.50*slope - .068*depth + .41*fog,0.,1.);
      float sheath = exp(-abs(depth+.72)*1.52)*max(.0,slope+.22);
      vec3 dark = mix(vec3(.043,.015,.032),vec3(.099,.032,.016),infrared);
      vec3 warm = mix(vec3(.79,.40,.20),vec3(1.23,.67,.27),infrared);
      vec3 rim = mix(vec3(.27,.99,1.15),vec3(1.27,.66,.29),infrared);
      vec3 lightAt = dark + warm*exposure*exposure*(.58+.74*fog)
                     + rim*sheath*1.85 + vec3(.16,.076,.055)*(1.-smoothstep(-3.,0.,depth));
      if(selectedPart >= 0 && partAt(p) == selectedPart) lightAt *= vec3(1.11,1.15,1.13);
      float alpha = 1.-exp(-density*stepSize*mix(.68,.31,infrared));
      emitted += through*alpha*lightAt;
      through *= 1.-alpha;
    }
    t += stepSize;
  }
  vec3 c = emitted + through*sky(v);
  gl_FragColor = vec4(c/(1.+.25*c),1.);
}`;

// Each emitter has its own distance. Integrate only the dust in front of it.
export const starVertex = field + `
attribute float power;
attribute vec3 tint;
varying vec3 color;
varying float intensity;
uniform float pointScale;
void main() {
  vec3 delta = position-cameraPosition;
  float distanceToStar = length(delta);
  vec3 v = delta / max(.01,distanceToStar);
  vec4 clip = projectionMatrix*modelViewMatrix*vec4(position,1.);
  gl_Position = clip;
  float opacity = 0.;
  if(clip.w>0. && all(lessThan(abs(clip.xy),clip.ww*1.1))) {
    vec2 bounds=rayBounds(cameraPosition,v);
    float t=max(.1,bounds.x);
    float end=min(distanceToStar,bounds.y);
    for(int i=0;i<80;i++) {
      if(t>=end || opacity>25.) break;
      vec3 p=cameraPosition+v*t;
      float d=sdf(p);
      float selection=selectedPart < 0 || partAt(p) == selectedPart ? 1. : .19;
      if(!excluded(p)) opacity+=2.*smoothstep(-1.6,1.6,d)*densityScale*selection;
      t+=max(2.,-d-1.);
    }
  }
  float apparent = clamp(245./distanceToStar,.42,4.);
  intensity = (.16+.78*power)*mix(.58,1.21,infrared)*exp(-opacity*mix(.55,.21,infrared));
  color = tint;
  gl_PointSize = clamp(pointScale*(4.+pow(power,5.)*48.)*apparent,2.,104.);
}`;

export const starFragment = `
varying vec3 color;
varying float intensity;
void main(){
  vec2 p=abs(gl_PointCoord-.5)*2.;
  float r=length(p);
  float spikes = exp(-min(p.x,p.y)*45.) * exp(-3.2*r);
  float luminance = exp(-r*r*126.) + .38*exp(-r*4.) + .67*spikes;
  gl_FragColor=vec4(color*luminance*intensity*(1.-smoothstep(.70,1.,r)),1.);
}`;
