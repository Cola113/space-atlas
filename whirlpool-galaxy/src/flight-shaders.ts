// Both passes see the same inhomogeneous medium in world space. Extinction
// is cumulative only up to the emitter: foreground stars stay in front.
const common = `#version 300 es
precision highp float;
precision highp sampler3D;
uniform vec3 uEye, uForward, uUp, uRight;
uniform vec2 uLens;
uniform sampler2D uGuide;
uniform sampler3D uNoise;

float sq(float x) { return x * x; }

vec4 cloud(vec3 p, out float opacity, out float grain) {
  vec3 n = textureLod(uNoise, p * .057, 0.).rgb - .5;
  vec3 fine = textureLod(uNoise, p * .181 + n * .016, 0.).rgb - .5;
  vec3 lace = textureLod(uNoise, p * .62 + fine * .026, 0.).xyz - .5;
  vec2 q = p.xz + .26 * n.xy + .086 * fine.xy + .018 * lace.xy;
  vec4 layers = textureLod(uGuide, .5 + q / 14., 0.);
  // Separate wisps above the disk; their profile varies both along the
  // lane and across it. The camera passes behind a gap, not a mask.
  float x = q.x + .38, z = q.y - 1.9;
  float wisp = exp(-sq(x * 1.55) - sq((z + x * .38) * 6.));
  float curl = exp(-sq((x - .25) * 1.1) - sq((z - .16 + x * .12) * 8.));
  float dy = p.y - .19 * n.z - .074 * fine.y - .032 * lace.g;
  grain = exp(1.92 * n.x + 1.66 * fine.z + 1.78 * lace.r);
  float lane = (.17 * layers.r + layers.g + .012) * exp(-sq(dy * 12.));
  lane += wisp * exp(-sq((dy - .126 + .18 * x) * 11.));
  lane += .82 * curl * exp(-sq((dy - .235 + .095 * x) * 13.));
  opacity = 7.1 * grain * lane;
  return layers;
}
`;

export const triangle = `#version 300 es
out vec2 vScreen;
void main() {
  vScreen = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.);
  gl_Position = vec4(vScreen, 0., 1.);
}`;

export const volume = common + `
in vec2 vScreen;
out vec4 color;
uniform int uSteps;
void main() {
  vec3 ray = normalize(uForward + uRight * vScreen.x * uLens.x + uUp * vScreen.y * uLens.y);
  float focus = dot(-uEye, ray);
  float radius = length(uEye + focus * ray);
  float lo = .03, hi = focus + 5.6;
  if (abs(ray.y) > .00001) {
    vec2 limit = (vec2(-1.32, 1.32) - uEye.y) / ray.y;
    lo = max(lo, min(limit.x, limit.y));
    hi = min(hi, max(limit.x, limit.y));
  }
  float ds = max(0., hi - lo) / float(uSteps);
  uint h = uint(gl_FragCoord.x) * 1664525u + uint(gl_FragCoord.y) * 1013904223u;
  h = (h ^ (h >> 16u)) * 2246822519u;
  float jitter = float(h ^ (h >> 16u)) / 4294967296.;
  float start = lo + mix(.06, .94, jitter) * ds;
  float transmission = 1., centerVisibility = 1.;
  vec3 sum = vec3(.00044,.00076,.00172);
  for (int i = 0; i < uSteps; i++) {
    float t = start + ds * float(i);
    vec3 p = uEye + ray * t;
    float h = abs(p.y);
    if (ds <= 0. || transmission < .006) break;
    float r = length(p.xz);
    float grain, opacity;
    vec4 g = cloud(p, opacity, grain);
    float radial = exp(-sq(r * .41));
    vec3 light = vec3(.091,.059,.045) * radial * exp(-h * 4.6);
    float thickness = exp(-sq(h * 4.7));
    light += (vec3(.116,.178,.317) * g.r + vec3(.15,.322,.69) * g.a) *
             thickness * (.16 + grain * .59);
    light += vec3(2.3,.137,.255) * g.b * g.b * exp(-sq(h * 10.)) * grain * grain;
    light += vec3(.021,.010,.006) * opacity * radial;
    light += vec3(.67,.327,.15) * exp(-sq(r * 1.22) - sq(h * 1.75));
    // Front-to-back compositing over a finite segment.
    float dim = exp(-opacity * ds);
    float integral = opacity > .003 ? (1. - dim) / opacity : ds;
    sum += light * transmission * integral;
    transmission *= dim;
    if (t < focus) centerVisibility = transmission;
  }
  // Compact nuclear light is placed at the closest point on the ray;
  // no postprocess glow or automatic exposure can mask its occlusion.
  float nucleus = 7. * exp(-sq(radius * 12.)) + 2.4 * exp(-radius * 5.2);
  sum += centerVisibility * nucleus * vec3(1.,.72,.39);
  color = vec4(pow(1. - exp(-sum * 1.4), vec3(.52)), 1.);
}`;

export const particles = common + `
layout(location=0) in vec3 position;
layout(location=1) in vec4 star;
uniform float uScale;
uniform int uSteps;
out vec3 vColor;
out float vIntensity;
void main() {
  vec3 delta = position - uEye;
  float d = dot(uForward, delta);
  vec2 xy = vec2(dot(uRight, delta), dot(uUp, delta)) / uLens;
  if (d < .16 || any(greaterThan(abs(xy),vec2(1.05*d)))) {
    gl_Position = vec4(-2.,0.,0.,1.); gl_PointSize = 1.; return;
  }
  gl_Position = vec4(xy, 0., d);
  float size = star.a * min(2.2, 4.8 / d) * uScale;
  float opticalDepth = 0.;
  float travel = min(9., length(delta));
  float ds = travel / float(uSteps);
  vec3 ray = normalize(delta);
  for (int i=0; i<uSteps; i++) {
    vec3 p = uEye + ray * ((float(i) + .5) * ds);
    if (abs(p.y) > .69) continue;
    float opacity, grain;
    cloud(p, opacity, grain);
    opticalDepth += opacity * ds;
  }
  gl_PointSize = clamp(3.3 * size, 1., 24.);
  vIntensity = smoothstep(.16, .45, d) * exp(-.81 * opticalDepth) *
               min(1.25, size * (.218 + .215 * star.a));
  vColor = star.rgb;
}`;

export const starlight = `#version 300 es
precision highp float;
in vec3 vColor;
in float vIntensity;
out vec4 color;
void main() {
  vec2 offset = (gl_PointCoord - .5) * 2.;
  float r2 = dot(offset, offset);
  float brightness = exp(-12. * r2) + .146 * exp(-3. * r2);
  color = vec4(vColor * vIntensity * brightness, 1.);
}`;
