uniform sampler2D uStars;
uniform float uStarIntensity;
uniform float uStarLod;
uniform vec3 uSkyOffset;

// Intersect an escaping direction with one of three distant synthetic
// shells. The accelerated parallax belongs to the backdrop, not the metric.
vec3 skyShell(vec3 ray, float inverseDistance) {
  vec3 origin = uSkyOffset * inverseDistance;
  float along = dot(ray,origin);
  return origin + ray * (sqrt(1. - dot(origin,origin) + along*along) - along);
}

vec2 skyUV(vec3 p) {
  return vec2(atan(p.z,p.x) * .159154943 + .5, asin(clamp(p.y,-1.,1.)) * .318309886 + .5);
}

float square(float x) { return x*x; }

// A sparse layer of brighter suns. The seed is stable on the sphere, not
// in a pixel grid. Their lensed shapes and motion arise from the ray field.
vec4 starSeed(vec2 tiles, uint cols) {
  uvec2 cell = uvec2(floor(tiles));
  uint seed = (cell.x % cols) + cols*cell.y + 6331u;
  seed ^= seed >> 16u; seed *= 0x7feb352du;
  seed ^= seed >> 15u; seed *= 0x846ca68bu;
  seed ^= seed >> 16u;
  return vec4(uvec4(seed,seed>>8u,seed>>16u,seed>>24u) & 255u) / 255.;
}

vec3 nearbySuns(vec3 p, float lod) {
  vec2 tiles = skyUV(p) * vec2(126.,63.);
  vec4 key = starSeed(tiles,126u);
  if (key.z<.54) return vec3(0.);
  float latitude = max(.0,1.-p.y*p.y);
  vec2 delta = fract(tiles)-(.22+.56*key.xy);
  float radial = square(delta.x)*latitude + square(delta.y);
  float flux = square((key.z-.54)/.46);
  float size = square(.010+.012*flux);
  float width = size + square(min(.13,.010*exp2(lod)));
  float core = exp2(-radial/width) * size/width;
  float glow = .051*exp2(-radial/(width+.0038)) + .0045*exp2(-radial/(width+.019));
  vec3 color = mix(vec3(.38,.69,1.),vec3(1.,.94,.81),smoothstep(.12,.75,key.w));
  color = mix(color,vec3(1.,.49,.23),smoothstep(.76,1.,key.w));
  float fade = smoothstep(.09,.26,latitude)*(1.-smoothstep(2.8,5.,lod));
  return (core+.83*glow)*color*(.078+1.60*flux)*fade;
}

// Flecks of unresolved starlight in the dusty band. The latitude mask
// bounds this patch away from the poles of its own spherical frame.
vec3 embeddedStars(float az, float lat, float lod) {
  vec2 tiles = vec2(az+.5,asin(lat)*.318309886+.5)*vec2(602.,301.);
  vec4 key = starSeed(tiles,602u);
  vec2 delta = fract(tiles)-(.17+.66*key.xy);
  float r2 = dot(delta,delta);
  float width = .00096 + square(.041*exp2(lod));
  float beam = exp2(-r2/width)*(.00096/width);
  float flux = square(key.z)*square(key.z);
  return mix(vec3(.52,.78,1.),vec3(1.,.66,.59),key.w)*beam*(.019+.46*flux)
       * (1.-smoothstep(1.2,2.6,lod));
}

// A tilted ribbon of illuminated dust. Large folds, dark extinction lanes
// and fine knots share spherical coordinates so even secondary images match.
vec3 stellarCloud(vec3 p, float lod) {
  vec3 normal = normalize(vec3(-.54,.84,.046));
  vec3 along = normalize(vec3(.84,.54,0.));
  float lat = dot(p,normal);
  if (abs(lat)>.54) return vec3(0.);
  float az = atan(dot(p,along),dot(p,cross(normal,along))) * .159154943;
  vec2 uv = vec2(az*3.+.304,lat*.59+.425);
  vec4 fold = textureLod(uEddies,uv,max(0.,lod-2.))-.5;
  vec4 gas = textureLod(uEddies,2.*uv+.071*fold.rg+.185,max(0.,lod-1.))-.5;
  vec2 warp = .043*fold.rg+.012*gas.rg;
  vec4 detail = textureLod(uEddies,4.*(uv+warp),max(0.,lod-.45))-.5;
  // Suppress fine structure below the bent beam footprint. The last
  // octave uses a softer warp to keep tiny dust grains from crawling.
  vec4 knots = textureLod(uEddies,uv*9.+.056*gas.gr+.044*detail.rb,lod+.82)-.5;
  vec4 grit = textureLod(uEddies,uv*23.+.041*knots.rg,lod+2.13)-.5;
  float y = lat + .140*fold.r+.064*gas.r+.020*detail.g+.012*knots.r+.009*grit.g;
  float band = exp2(-77.*y*y);
  float filaments = exp2(clamp(3.4*fold.r+2.1*gas.r+1.57*detail.g+.86*detail.a
    +1.43*knots.r+.77*knots.g+.84*grit.r+1.03*grit.a,-3.8,3.12));
  float edge = y + .037 + .052*gas.g+.018*detail.r+.017*knots.g+.010*grit.r;
  float veil = (1.-.92*exp2(-1650.*square(edge))) * (1.-.62*exp2(-2700.*square(y-.043+.03*gas.b)));
  float ridge = exp2(-560.*square(edge-.039));
  float blue = smoothstep(-.27,.22,gas.r+fold.g+.42*detail.r);
  vec3 color = mix(vec3(.026,.008,.027),vec3(.0045,.021,.049),blue);
  float shell = smoothstep(.25,.61,.94*fold.g+knots.r+.5*gas.g+grit.r*.5);
  color += vec3(.052,.017,.015)*shell;
  float poles = 1.-smoothstep(.30,.50,abs(lat));
  vec3 gasLight = filaments*veil*(color*band + vec3(.014,.023,.043)*ridge);
  vec3 clusters = embeddedStars(az,lat,lod)*band*veil*(.63+.70*filaments);
  return poles*(gasLight/(1.+2.1*gasLight)+clusters);
}

vec3 starBackground(vec3 direction, float beamLod) {
  if (uStarIntensity<=0.) return vec3(0.);
  vec3 ray = normalize(direction);
  vec3 farSky = skyShell(ray,.128);
  vec2 uv = skyUV(farSky) + vec2(.221,0.);
  // Explicit angular footprints preserve filtering across framebuffer sizes.
  float pole = -.5*log2(max(.04,1.-farSky.y*farSky.y));
  float lod = clamp(max(uStarLod,beamLod),0.,7.);
  vec3 sky = textureLod(uStars,uv,min(7.,lod+pole)).rgb;
  vec3 faint = min(sky,vec3(.021));
  vec4 grain = textureLod(uEddies,uv*vec2(7.,3.5),lod)-.5;
  float wisps = clamp(.96+grain.r+grain.a+.42*grain.b,.23,1.8);
  vec3 light = (sky-faint)*1.81 + faint*vec3(.97,1.42,1.87)*mix(1.,wisps,smoothstep(.001,.006,sky.g));
  light += stellarCloud(skyShell(ray,.211),lod);
  light += nearbySuns(skyShell(ray,.392),lod);
  return light*uStarIntensity;
}
