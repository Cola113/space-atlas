uniform float uFlow;
uniform float uPulse;
uniform float uDiskIntensity;
uniform float uSpin;
uniform float uIsco;
uniform vec3 uRadii;
uniform sampler2D uThermalFlux;
uniform sampler2D uBlackbody;

vec3 lookup(sampler2D table, float x) {
  int last=textureSize(table,0).x-1;
  float t=clamp(x,0.,1.)*float(last);
  int index=int(t);
  return mix(texelFetch(table,ivec2(index,0),0).rgb,
    texelFetch(table,ivec2(min(last,index+1),0),0).rgb,fract(t));
}

float shearStrands(float r, float phi, float age) {
  float rotation = 16. / (pow(2. * r, 1.5) + uSpin);
  float angle = phi - rotation * age;
  float spiral = angle + 2.8 * log(r);
  vec3 q = vec3(cos(spiral), sin(spiral), log(r) * 2.6);
  float warp = noise3(q * 2.8 + vec3(1.2, .6, 0.)) - .5;
  float ripple = noise3(q * 7.) * 2.1;
  float strands = pow(.5 + .5 * cos(10. * (spiral + .39 * warp) + ripple), 6.);
  float wisps = pow(.5 + .5 * sin(19. * spiral - log(r) * 5. + ripple * 1.7 + 5. * warp), 4.);
  float patches = noise3(vec3(cos(angle), sin(angle), r * .12) * 3.);
  return .37 + .75 * patches + strands * (.17 + .58 * patches) + .22 * wisps;
}

vec4 diskEmission(float r, float phi, float cosNormal, float energy, float momentum) {
  if (r < uIsco || r >= 16.) return vec4(0.);
  float edge = smoothstep(uIsco, uIsco + .13, r) * (1. - smoothstep(14., 16., r));
  float m = r * 2., r32 = pow(m, 1.5);
  // E and Lz are photon constants in M=1. The camera normalization is
  // -k.u_obs = 1. Circular equatorial emitters have u^phi = Omega_K u^t.
  float omega = 1. / (r32 + uSpin);
  float ut = (r32 + uSpin) / sqrt(max(.00001, r32 * (r32 - 3. * sqrt(m) + 2. * uSpin)));
  float g = 1. / max(.1, energy * ut * (1. - omega * momentum));
  float flux = lookup(uThermalFlux,sqrt((r - uIsco) / (16. - uIsco))).r;
  float referenceTemperature = mix(8500., 7650., smoothstep(.05, .8, uSpin));
  float observedTemperature = referenceTemperature * pow(max(flux, 0.), .25) * g;
  vec3 chroma = lookup(uBlackbody,(observedTemperature - 1000.) / 29000.);
  float a = uFlow, b = mod(uFlow + 24., 48.);
  float blend = .5 - .5 * cos(a * 6.2831853 / 48.);
  // Staggered lifetimes and a smooth blend make both phase resets continuous.
  float filaments = mix(shearStrands(r, phi, b-24.), shearStrands(r, phi, a-24.), blend);
  filaments *= .96 + .04 * sin(uPulse + 3. * phi + r);
  // Integrate a flared slab's optical depth along the local chord. Thin-disk
  // temperature and shift are evaluated at the midplane; this is a transfer approximation.
  float H = r * mix(.035, .056, smoothstep(uIsco, 16., r));
  float path = min(4. * H, 2. * H / max(.10, abs(cosNormal)));
  if (abs(cosNormal) < .21) {
    // A local quadrature in the flared layer lowers the contrast of filaments
    // seen along a long chord. Emission temperature uses the midplane solution.
    float dr = min(.6 * H, r - uIsco);
    float da = .52 * H / r;
    float left = mix(shearStrands(r - dr, phi - da, b-24.), shearStrands(r - dr, phi - da, a-24.), blend);
    float right = mix(shearStrands(r + dr, phi + da, b-24.), shearStrands(r + dr, phi + da, a-24.), blend);
    filaments = .55 * filaments + .225 * (left + right);
  }
  float alpha = 1. - exp(-edge * (.52 + .18 * filaments) * path / H);
  return vec4(chroma * flux * pow(g, 4.) * filaments * alpha * 1.13 * uDiskIntensity, alpha);
}
