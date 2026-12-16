// Approximate visible-light emission and extinction. Units are thousands of light years.
// All transfer coefficients and stellar scale heights are display choices.
varying vec3 ray;
uniform vec3 eye;
uniform sampler2D density;
uniform float bar, exposure, fidelity, pixelFootprint;

float grain(vec2 p) {
  vec3 v = fract(p.xyx*vec3(.1031,.1030,.0973));
  v += dot(v,v.yzx+33.33);
  return fract((v.x+v.y)*v.z);
}

// Gaussian ellipsoid integrated along the ray, fading behind the observer.
float spheroid(vec3 o, vec3 d, vec3 radii) {
  vec3 v = d / radii, p = o / radii;
  float l = length(v);
  v /= l;
  float t = -dot(v,p);
  vec3 closest = p+t*v;
  return exp(-dot(closest,closest)) * smoothstep(-1.6,1.6,t) / (l*radii.y);
}

void main() {
  vec3 d = normalize(ray);
  float dy = abs(d.y) < 1.e-6 ? 1.e-6 : d.y;
  float halfHeight = mix(10.,4.,smoothstep(.08,.36,abs(d.y)));
  vec2 heights = (vec2(-halfHeight,halfHeight)-eye.y)/dy;
  float mid = -dot(eye.xz,d.xz)/max(.000001,dot(d.xz,d.xz));
  float reach = 3600.-dot(eye.xz+mid*d.xz,eye.xz+mid*d.xz);
  if (reach < 0.) discard;
  reach = sqrt(reach / max(.000001,dot(d.xz,d.xz)));
  float start = max(max(0.,mid-reach),min(heights.x, heights.y));
  float end = min(mid+reach,max(heights.x, heights.y));
  if (end <= start) discard;

  // Sample more densely at grazing angles. A shared jitter breaks up banding.
  float n = clamp(ceil(fidelity * (13.+(end-start)*.97)), 9., 100.);
  float dt = (end-start)/n;
  float jitter = grain(gl_FragCoord.xy);
  vec3 light = vec3(0.);
  vec3 trans = vec3(1.);
  vec3 front = vec3(1.);
  float toCore = -dot(eye,d);
  float col = abs(d.y);
  float viewGain = sqrt(.085+.915*col);
  for (int i = 0; i < 100; ++i) {
    if (float(i) >= n) break;
    float f = (float(i)+jitter)/n;
    // Squash the sampling intervals near the midplane for narrow dust lanes.
    float k = smoothstep(.18,.55,col)*smoothstep(0.,4.,abs(eye.y))*.76;
    float t = start+(end-start)*(f+k*sin(f*6.2831853)*.15915494);
    float ds = dt*(1.+k*cos(f*6.2831853));
    vec3 p = eye+t*d;
    // Very gentle outer S warp, plus a narrower, corrugated dust layer.
    // Its phase and strength are illustrative. Keep in sync with galaxy-field.js.
    float r = length(p.xz);
    float warp = .028 * p.x * smoothstep(23.,53.,r);
    float h = abs(p.y-warp);
    float lod = max(0.,log2(max(.01,t*pixelFootprint)));
    vec4 field = textureLod(density, .5+p.xz/124., lod);
    // Vary the lane with neighbouring gas clumps to avoid a periodic ribbon.
    vec2 tex = .5+p.xz/124.;
    float corrugation = 0.;
    if (col < .35 && h < .95) {
      corrugation = .16 * (1.-smoothstep(.15,.35,col)) * (textureLod(density,tex+vec2(.012,.0),3.).b
                             - textureLod(density,tex-vec2(.012,.0),3.).b);
    }
    float dh = abs(p.y-warp-corrugation);
    float dust = field.b*exp(-dh*9.4)*ds*9.4;
    vec3 absorb = exp(-dust*vec3(.78,1.,1.34));
    float thick = (1.-smoothstep(.08,.36,col)) * .076 * exp(-h*.45);
    vec3 old = vec3(.427,.374,.355)*field.r*(exp(-h*.95)+thick);
    vec3 young = vec3(.59,.78,1.17)*field.g*exp(-h*3.);
    vec3 gas = vec3(1.33,.24,.54)*field.a*exp(-h*5.6);
    light += trans * sqrt(absorb) * (old + young + gas)*ds;
    trans *= absorb;
    if (t < toCore) front = trans;
    if (trans.r < .004) break;
  }

  // A warm inner bar, broader old stellar population and compact central light.
  mat2 spin = mat2(cos(bar),-sin(bar),sin(bar),cos(bar));
  vec3 o = eye, axis = d;
  o.xz = spin*o.xz;
  axis.xz = spin*d.xz;
  float bulge = .73*spheroid(o,axis,vec3(5.5,2.35,3.65)) +
                .65*spheroid(o,axis,vec3(2.2,1.53,1.65)) +
                .58*spheroid(o,axis,vec3(.76,.46,.55));
  float barLight = .61*spheroid(o,axis,vec3(11.4,1.65,3.35));
  vec3 core = vec3(1.,.79,.56)*barLight + vec3(1.,.848,.682)*bulge;
  // Resolve fine filaments at the layer crossing as well as the thicker dust volume.
  float tPlane = -eye.y/dy;
  vec2 atPlane = eye.xz+d.xz*tPlane;
  tPlane += .028 * atPlane.x * smoothstep(23.,53.,length(atPlane)) / dy;
  vec2 uv = .5+(eye.xz+d.xz*tPlane)/124.;
  float fine = smoothstep(.05,.45,col)*smoothstep(0.,.45,tPlane)*step(tPlane,end);
  vec4 layer = textureLod(density,uv,max(0.,log2(max(.01,tPlane*pixelFootprint))-.85));
  vec3 screen = exp(-layer.b*vec3(.42,.55,.73)*fine);
  vec3 knots = vec3(.95,.28,.48)*layer.a + vec3(.085,.15,.24)*layer.g;
  float edge = 1.-smoothstep(.04,.39,col);
  vec3 halo = vec3(.68,.42,.225)*spheroid(o,axis,vec3(8.2,4.6,5.8));
  vec3 radiance = (light * viewGain + core * front * sqrt(viewGain)
                 + halo * front * edge + .63*knots*fine) * screen;
  vec3 rgb = 1.-exp(-radiance * vec3(1.07,1.06,1.10));
  rgb *= 1.+(jitter-.5)*.105;
  gl_FragColor = vec4(rgb*exposure,1.);
}
