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
uniform float uObsMode;
uniform float uDiskThick;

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

// Helical toroidal + radial spiral magnetic field projected onto the image plane
// for EHT 230 GHz synchrotron intensity I and linear polarization Stokes (Q, U).
// Illustrative geometric projection (omits Walker-Penrose parallel transport).
vec3 ehtSynchrotronStokes(float r, float phi, float g, float filaments, float flux, float pathScale) {
  float synchRadial = pow(max(r / max(uIsco, .6), .85), -1.85) * (.38 + 1.45 * flux);
  float I230 = synchRadial * pow(g, 3.7) * (.44 + .76 * filaments) * pathScale * 1.18 * uDiskIntensity;
  vec3 er = vec3(cos(phi), 0., sin(phi));
  vec3 ephi = vec3(-sin(phi), 0., cos(phi));
  float pitch = mix(.62, .34, uSpin);
  vec3 B = normalize(cos(pitch) * ephi + sin(pitch) * er + vec3(0., .24, 0.));
  vec3 viewDir = normalize(uEye - vec3(r * er.x, 0., r * er.z));
  vec3 evpaWorld = cross(viewDir, B);
  vec2 evpaScreen = vec2(dot(evpaWorld, uCameraBasis[0]), dot(evpaWorld, uCameraBasis[1]));
  float len2 = dot(evpaScreen, evpaScreen);
  vec2 dir = len2 > 1e-6 ? evpaScreen * inversesqrt(len2) : vec2(1., 0.);
  float polFrac = mix(.30, .58, smoothstep(12., uIsco, r)) * (.72 + .28 * clamp(filaments, 0., 1.2));
  return vec3(I230, I230 * polFrac * (dir.x * dir.x - dir.y * dir.y), I230 * polFrac * (2. * dir.x * dir.y));
}

// Flared analytical thick-disk scale height H(r) in R_s (matches advanced-views.ts).
float thickDiskHalfHeight(float r) {
  if (r <= uIsco || r >= 16.) return 0.;
  float inner = smoothstep(uIsco, uIsco + 1.35, r);
  float outer = 1. - smoothstep(13.8, 16., r);
  float aspect = mix(.14, .28, smoothstep(uIsco, 14., r));
  return r * aspect * (.35 + .65 * inner) * (.25 + .75 * outer);
}

// Multi-layer volumetric flared torus + tenuous hot corona radiative transfer sample.
// Uses analytical vertical stratification with self-absorption (not full GRMHD).
vec4 thickDiskSample(float rCyl, float y, float phi, float ds, float energy, float momentum, float boost) {
  float H = thickDiskHalfHeight(rCyl);
  if (H <= 1e-4 || abs(y) > 2.4 * H) return vec4(0.);
  float uCore = y / H;
  float uCorona = y / (1.85 * H);
  float rhoCore = exp(-.5 * uCore * uCore);
  float rhoCorona = .22 * exp(-.5 * uCorona * uCorona);
  float edge = smoothstep(uIsco, uIsco + .22, rCyl) * (1. - smoothstep(13.8, 16., rCyl));
  float rSph = sqrt(rCyl * rCyl + y * y);
  float m = rSph * 2., r32 = pow(m, 1.5);
  float omega = 1. / (r32 + uSpin);
  float ut = (r32 + uSpin) / sqrt(max(.00001, r32 * (r32 - 3. * sqrt(m) + 2. * uSpin)));
  float g = boost / max(.1, energy * ut * (1. - omega * momentum));
  float phi3d = phi + .32 * (y / (H + .25));
  float filaments = shearStrands(rCyl + abs(y) * .12, phi3d, .42 + .58 * min(1., abs(uCore)));
  float flux = lookup(uThermalFlux, sqrt((rCyl - uIsco) / (16. - uIsco))).r;
  float density = rhoCore * (.54 + .42 * filaments) + .16 * rhoCorona;
  float sigmaA = edge * density / max(.28, H * 1.15);
  float alpha = 1. - exp(-sigmaA * ds);
  if (alpha <= .0004) return vec4(0.);
  if (uObsMode > .5) {
    float normWeight = (rhoCore + .30 * rhoCorona) / max(rhoCore + .16 * rhoCorona, .05);
    vec3 iqu = ehtSynchrotronStokes(rCyl, phi, g, filaments, flux, 1.0) * normWeight;
    return vec4(iqu * alpha, alpha);
  }
  float refT = mix(3780., 6810., smoothstep(.05, .8, uSpin));
  float coronaMix = rhoCorona / max(rhoCore + rhoCorona, 1e-4);
  float localT = refT * pow(max(flux * mix(filaments, 1.15, coronaMix * .6), 0.), .25) * mix(1., 1.24, coronaMix) * g;
  vec3 chroma = lookup(uBlackbody, (localT - 1000.) / 29000.);
  float dustDim = mix(1., .68, smoothstep(8.5, 14.5, rCyl) * rhoCore);
  float emitScale = (rhoCore * filaments * 1.05 + .22 * rhoCorona) / max(density, .08);
  vec3 emission = chroma * flux * pow(g, 4.) * emitScale * dustDim * 1.12 * uDiskIntensity;
  return vec4(emission * alpha, alpha);
}

vec4 diskEmission(float r, float phi, float cosNormal, float energy, float momentum, float travelTime, float boost) {
  if (r < uIsco || r >= 16.) return vec4(0.);
  float edge = smoothstep(uIsco, uIsco + .13, r) * (1. - smoothstep(14., 16., r));
  float m = r * 2., r32 = pow(m, 1.5);
  // E and Lz are photon constants in M=1. The camera normalization is
  // -k.u_obs = 1. Circular equatorial emitters have u^phi = Omega_K u^t.
  float omega = 1. / (r32 + uSpin);
  float ut = (r32 + uSpin) / sqrt(max(.00001, r32 * (r32 - 3. * sqrt(m) + 2. * uSpin)));
  float g = boost / max(.1, energy * ut * (1. - omega * momentum));
  float flux = lookup(uThermalFlux,sqrt((r - uIsco) / (16. - uIsco))).r;
  // Integrate a flared slab's optical depth along the local chord. Thin-disk
  // temperature and shift are evaluated at the midplane; this is a transfer approximation.
  float H = r * mix(.035, .056, smoothstep(uIsco, 16., r));
  float path = min(4. * H, 2. * H / max(.10, abs(cosNormal)));
  // A grazing chord samples more of the layer. Use a wider prefiltered
  // footprint there instead of resolving sub-pixel strands as flicker.
  float chord = 1.23 * (1. - smoothstep(.025,.32,abs(cosNormal)));
  float filaments = shearStrands(r, phi, chord);
  if (uObsMode > .5) {
    float alpha230 = 1. - exp(-edge * (.38 + .22 * filaments) * path / H);
    vec3 iqu = ehtSynchrotronStokes(r, phi, g, filaments, flux, path / max(H, .01));
    if (uSector.x > 0.) {
      vec2 d = vec2((r - uSector.x) / (.16 + .041 * r), sin(.5 * (phi - uSector.y)) / .095);
      float spot = exp(-dot(d, d));
      float echoBoost = 1.;
      if (uEcho.x > .5) {
        float wave = fract((uEcho.y - travelTime) / 14.);
        float flash = exp(-18. * wave * wave) + exp(-18. * (1. - wave) * (1. - wave));
        echoBoost = .42 + 1.45 * flash;
      }
      iqu.x = mix(iqu.x, iqu.x * (1.55 * echoBoost) + .35 * echoBoost, smoothstep(.02, .66, spot));
    }
    return vec4(iqu * alpha230, alpha230);
  }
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
