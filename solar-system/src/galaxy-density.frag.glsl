// Schematic face-on density channels, not an image of the sky. Coordinates in kly.
// Generated once on the GPU; all viewing directions use the same arm/dust field.
varying vec2 plane;
uniform float bar, winding, sunRadius;

float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * .1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float noise2(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),u.x),
             mix(hash(i+vec2(0,1)),hash(i+1.),u.x),u.y) - .5;
}

float cloud(vec2 p) {
  float sum = 0., amp = 1.;
  for (int i = 0; i < 6; ++i) {
    sum += amp * noise2(p);
    p = mat2(1.64,1.23,-1.23,1.64) * p + vec2(11.,3.);
    amp *= .66;
  }
  return sum;
}

float bell(float x) { return exp(-x*x); }

void main() {
  vec2 p = plane * 62.;
  float r = length(p);
  if (r > 59.) { gl_FragColor = vec4(0.); return; }
  // Broad, broken arms with shear and local forks rather than equal-brightness rings.
  vec2 warp = vec2(cloud(p*.24),cloud(p*.24+78.));
  vec2 q = p + 1.68*warp + .45*vec2(noise2(p*2.),noise2(p*2.+8.));
  float rq = max(.01,length(q));
  float a = atan(q.y,q.x);
  float phase = a - bar + winding * log(rq / 12.);
  float spiral = phase + .1*sin(3.*a + rq*.26) + .17*noise2(p*.15);
  float radial = smoothstep(8.,15.,r) * (1.-smoothstep(31.,54.,r));
  float armWeight = radial * (.77 + .23*cos(2.*phase));
  float arm = armWeight * bell(1.65*sin(2.*spiral));
  float lane = armWeight * bell(3.8*sin(2.*(spiral+.105)));
  float fork = armWeight * bell(4.*sin(2.*(phase-.23+.22*sin(.38*r+a)))) * .36;
  float spur = bell((a - sign(a)*3.14159265 + winding*log(rq/sunRadius)) * 4.)
             * bell((r-sunRadius)/2.9);
  arm += .66*spur + fork;

  // Stretched filaments on the inside of each arm, and along both edges of the bar.
  vec2 u = q / rq;
  vec2 curl = mat2(u.x,-u.y,u.y,u.x) * warp;
  float twist = 1.65*log(max(r,1.)) + .04*curl.y;
  vec2 flow = mat2(cos(twist),sin(twist),-sin(twist),cos(twist)) * p;
  float clouds = cloud(flow*.86 + warp*.38);
  float silk = cloud(flow*2.8 + .53*warp + 24.);
  float birth = cloud(flow*1.6 - warp*.3 + 120.);
  float knots = noise2(p*15.) + .6*noise2(p*22.);
  vec2 b = mat2(cos(bar),-sin(bar),sin(bar),cos(bar))*q;
  float barLane = bell((b.y + sign(b.x)*1.6 + .043*b.x)/.54)
                * smoothstep(1.,4.,abs(b.x)) * (1.-smoothstep(10.,15.,abs(b.x)));
  float outer = 1.-smoothstep(27.,58.,r+warp.x*5.);
  float gas = (.085*outer + .68*lane + .16*arm + .325*barLane + .16*spur)
            * exp(1.93*clouds + 1.58*silk + .56*knots);
  float blue = arm * (.42+.38*warp.y) * exp(1.42*birth+.68*silk+.52*knots);
  float hii = smoothstep(.49,1.04,birth+.38*knots+.24*silk) * arm;
  float old = outer * exp(-r/21.) * (.87+.31*clouds+.14*knots+.17*warp.x);
  gl_FragColor = vec4(old, blue, min(1.,gas)*smoothstep(.6,4.,r), hii);
}
