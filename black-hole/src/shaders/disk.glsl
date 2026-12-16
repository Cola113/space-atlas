uniform float uFlow;
uniform float uPulse;
uniform float uDiskIntensity;
uniform float uSpin;
uniform float uIsco;
uniform vec3 uRadii;
uniform sampler2D uThermalFlux;
uniform sampler2D uBlackbody;
uniform sampler2D uEddies;
uniform float uFieldLod;
uniform vec2 uSector;
uniform vec2 uEcho;
uniform vec3 uEye;

vec3 lookup(sampler2D table, float x) {
  int last=textureSize(table,0).x-1;
  float t=clamp(x,0.,1.)*float(last);
  int index=int(t);
  return mix(texelFetch(table,ivec2(index,0),0).rgb,
    texelFetch(table,ivec2(min(last,index+1),0),0).rgb,fract(t));
}

// A new set of eddies is born just as its predecessor is stretched out.
// Longitude is in turns. Integer repetitions keep the seam invisible even
// for light paths that cross the equator from the opposite direction.
float plume(vec2 q, float age, float speed, float phase, float lod) {
  q.x -= speed * age;
  q += vec2(.074 * sin(phase), .066 * cos(phase));
  vec4 turbulence = textureLod(uEddies, q, lod) - .5;
  vec2 shear = vec2(.051 * turbulence.r + .012 * turbulence.g,
                     .037 * turbulence.r + .011 * turbulence.g + .0025 * turbulence.a);
  vec4 rope = textureLod(uEddies, q + shear + vec2(.23,.43), lod) - .5;
  float thread = textureLod(uEddies, (q + shear * .8) * vec2(2.,1.75), lod+.35).b - .5;
  float heat = 1.25 * turbulence.r + .92 * rope.r + 1.36 * rope.g
             + 1.94 * rope.b + 1.31 * thread + .50 * rope.a;
  // Intermittent hot strands and cooler gaps, not an additive ring glow.
  return exp2(clamp(heat * 1.54 - .5, -3.65, 2.8));
}

float shearStrands(float r, float phi, float chord) {
  float radial = log(r);
  float life = fract(uFlow / 8. + .112 * radial);
  float other = fract(life + .5);
  float fade = .5 - .5 * cos(6.2831853 * life);
  float speed = 12. / (pow(2. * r, 1.5) + uSpin);
  vec2 q = vec2(phi / 6.2831853 + .20 * radial, radial * .74);
  // The far side compresses into the upper arc. Filter radially fine
  // structure more strongly there, without erasing near-side detail.
  float farSide = smoothstep(.0, .98, -dot(normalize(uEye).xz, vec2(cos(phi),sin(phi))));
  float lod = max(0., uFieldLod - log2(r) + chord
                       + (1.86 + 1.49 * smoothstep(6.,14.,r)) * farSide);
  float a = plume(q, life - .5, speed, uPulse, lod);
  float b = plume(q + vec2(.47,.57), other - .5, speed, uPulse + 2.7, lod);
  return mix(b, a, fade);
}

vec4 diskEmission(float r, float phi, float cosNormal, float energy, float momentum, float travelTime) {
  if (r < uIsco || r >= 16.) return vec4(0.);
  float edge = smoothstep(uIsco, uIsco + .13, r) * (1. - smoothstep(14., 16., r));
  float m = r * 2., r32 = pow(m, 1.5);
  // E and Lz are photon constants in M=1. The camera normalization is
  // -k.u_obs = 1. Circular equatorial emitters have u^phi = Omega_K u^t.
  float omega = 1. / (r32 + uSpin);
  float ut = (r32 + uSpin) / sqrt(max(.00001, r32 * (r32 - 3. * sqrt(m) + 2. * uSpin)));
  float g = 1. / max(.1, energy * ut * (1. - omega * momentum));
  float flux = lookup(uThermalFlux,sqrt((r - uIsco) / (16. - uIsco))).r;
  // Integrate a flared slab's optical depth along the local chord. Thin-disk
  // temperature and shift are evaluated at the midplane; this is a transfer approximation.
  float H = r * mix(.035, .056, smoothstep(uIsco, 16., r));
  float path = min(4. * H, 2. * H / max(.10, abs(cosNormal)));
  // A grazing chord samples more of the layer. Use a wider prefiltered
  // footprint there instead of resolving sub-pixel strands as flicker.
  float chord = 1.23 * (1. - smoothstep(.025,.32,abs(cosNormal)));
  float filaments = shearStrands(r, phi, chord);
  float referenceTemperature = mix(3780., 6810., smoothstep(.05, .8, uSpin));
  float observedTemperature = referenceTemperature * pow(max(flux * filaments, 0.), .25) * g;
  vec3 chroma = lookup(uBlackbody,(observedTemperature - 1000.) / 29000.);
  float alpha = 1. - exp(-edge * (.52 + .18 * filaments) * path / H);
  vec3 emission = chroma * flux * pow(g, 4.) * filaments * .95 * uDiskIntensity;
  if (uSector.x > 0.) {
    // Illustrative, stationary disk coordinates; not an orbiting test particle.
    // Only actual geodesic crossings can see it; normal absorption still applies.
    vec2 d = vec2((r - uSector.x) / (.16 + .041 * r), sin(.5 * (phi - uSector.y)) / .095);
    float spot = exp(-dot(d,d));
    float echoBoost = 1.;
    if (uEcho.x > .5) {
      // Evaluate a rhythmic light-echo wave at retarded coordinate time (t_obs - t_travel)
      // so direct (n=0) and lensed (n>=1) images visibly flash out of phase.
      float wave = fract((uEcho.y - travelTime) / 14.);
      float flash = exp(-18. * wave * wave) + exp(-18. * (1. - wave) * (1. - wave));
      echoBoost = .42 + 1.45 * flash;
    }
    emission = mix(emission, vec3(.006,1.,.95) * (.47 + .70*filaments) * echoBoost, smoothstep(.02,.66,spot));
  }
  return vec4(emission * alpha, alpha);
}
