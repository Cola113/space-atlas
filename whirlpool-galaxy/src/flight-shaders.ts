import { COMPANION, ORIGIN, WORLD_HEIGHT, WORLD_WIDTH } from './flight-field';

// Scalar guides modulate 3D density distributions; no photograph is sampled
// as colour. Every ray and every emitter sees the same participating medium.
const common = `#version 300 es
precision highp float;
precision highp sampler3D;
uniform vec3 uEye, uForward, uUp, uRight;
uniform vec2 uLens;
uniform sampler2D uGuide;
uniform sampler3D uNoise;
uniform int uSteps;
const vec2 origin = vec2(${ORIGIN.join(',')});
const vec2 extent = vec2(${WORLD_WIDTH},${WORLD_HEIGHT});
const vec3 companion = vec3(${COMPANION.join(',')});

// Relative extinction for the display bands. The three values are a
// colour approximation, not a calibrated wavelength or reddening law.
const vec3 extinction = vec3(.48, .94, 1.15);
float sq(float x) { return x * x; }
vec2 clipSegment(vec3 dir, float halfHeight) {
  vec3 safe = mix(vec3(.000001), dir, greaterThan(abs(dir), vec3(.000001)));
  vec3 a = (vec3(-5.6, -halfHeight, -4.8) - uEye) / safe;
  vec3 b = (vec3(8.4, halfHeight, 5.1) - uEye) / safe;
  vec3 nearT = min(a, b), farT = max(a, b);
  return vec2(max(.01, max(nearT.x, max(nearT.y,nearT.z))), min(farT.x, min(farT.y,farT.z)));
}

vec4 cloud(vec3 p, out float opacity, out float grain, out float h) {
  vec3 flow = p * vec3(1., 1.64, 1.);
  vec3 n = textureLod(uNoise, flow * .078, 0.).rgb - .5;
  vec3 fine = textureLod(uNoise, flow * .243 + n * .029, 0.).rgb - .5;
  vec3 lace = textureLod(uNoise, flow * .816 + fine * .021, 0.).rgb - .5;
  vec2 q = p.xz + .042 * n.xy + .015 * fine.xy + .006 * lace.xy;
  vec3 wisp = textureLod(uNoise, p * vec3(1.38,.38,1.38) + fine * .036 + lace * .011, 0.).rgb - .5;
  vec4 field = textureLod(uGuide, origin + q / extent, .48);
  field.a = max(0., (field.a - .502) * 2.);
  h = p.y - .092 * n.z - .047 * fine.y - .019 * lace.g;
  grain = exp(1.4 * n.x + 1.57 * fine.z + 1.46 * lace.r + 2. * wisp.g);
  // A thin cold lane above the midplane and a lower, less dense veil.
  float lane = exp(-sq((h - .048 - .06 * n.y) * 24.));
  float veil = exp(-sq((h + .029) * 14.4));
  float thread = exp(-sq(6. * (wisp.r + .46 * fine.x + .22 * n.z)));
  opacity = (field.g * (22.1 * lane + 2.8 * veil) + .23 * field.r * veil) * grain * (.67 + 1.3 * thread);
  opacity += .75 * exp(-.3 * dot(q,q) - sq(h * 6.));
  return field;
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
uniform sampler2D uContinuum;

float compactLight(vec3 ray, vec3 delta, float t) {
  if (t <= 0.) return 0.;
  float r = length(ray * t - delta);
  return 5.8 * exp(-sq(r * 31.)) + 2.3 * exp(-r * 11.7);
}

void main() {
  vec3 ray = normalize(uForward + uRight * vScreen.x * uLens.x + uUp * vScreen.y * uLens.y);
  vec2 clip = clipSegment(ray, .91);
  // Concentrate samples inside the thin disk, while still integrating the
  // thick spheroids and the foreground. For grazing rays use uniform steps.
  vec2 height = uEye.y + clip * ray.y;
  vec2 compressed = height / (1. + 3.8 * abs(height));
  float delta = (compressed.y - compressed.x) / float(uSteps);
  float baseStep = max(0., clip.y - clip.x) / float(uSteps);
  uint code = uint(gl_FragCoord.x) * 1664525u + uint(gl_FragCoord.y) * 1013904223u;
  code = (code ^ (code >> 16u)) * 2246822519u;
  float jitter = float(code ^ (code >> 16u)) / 4294967296.;
  float offsetT = mix(.16, .84, jitter);
  float coreT = dot(-uEye, ray), otherT = dot(companion - uEye, ray);
  vec3 transmission = vec3(1.), coreVisibility = vec3(1.), companionVisibility = vec3(1.);
  vec3 sum = vec3(.00022,.00094,.00113);
  for (int i = 0; i < uSteps; i++) {
    if (baseStep <= 0. || transmission.r < .004) break;
    float index = float(i) + offsetT;
    float ds = baseStep, t = clip.x + index * ds;
    if (abs(ray.y) > .025) {
      float u = compressed.x + index * delta;
      float stretch = 1. / (1. - 3.8 * abs(u));
      t = (u * stretch - uEye.y) / ray.y;
      ds = delta / ray.y * stretch * stretch;
    }
    vec3 p = uEye + ray * t;
    float r = length(p.xz);
    vec3 offset = p - companion;
    float other = dot(offset * vec3(1.2, 1.55, 1.0), offset);
    float grain, opacity, dy;
    vec4 g = cloud(p, opacity, grain, dy);
    // The red/blue populations have different scale heights. The bright
    // nuclei and spheroids are independent 3D components, not disk layers.
    vec4 broad = textureLod(uGuide, origin + p.xz / extent, 4.55);
    float mixBlue = smoothstep(.85, 3.17, r);
    float disk = exp(-sq(dy * 12.6)) * g.r * (.56 + .62 * grain);
    vec3 light = mix(vec3(.81,.69,.59), vec3(.38,.56,.71), mixBlue) * disk;
    light += vec3(.42,.78,1.28) * g.a * exp(-sq(dy * 16.8)) * grain;
    light += (vec3(9.5,1.06,1.46) + vec3(0.,2.46,3.12) * g.b)
           * g.b * exp(-sq((dy - .037) * 21.)) * grain;
    light += vec3(6.2,.77,1.12) * broad.b * exp(-sq((dy - .038) * 10.1));

    // Older stars inhabit a much thicker volume than star-forming knots.
    // Split the broad projected weight between two displaced populations,
    // preserving the asymmetric stellar envelope around the companion.
    float support = 1. - smoothstep(.37,.86,abs(p.y));
    float coarse = textureLod(uContinuum, origin + p.xz / extent, 0.).r;
    // Allow for the fainter, extended old-star light behind the upper lane.
    float upper = smoothstep(2.1,4.2,p.x) * (1. - smoothstep(-.7,.35,p.z));
    float weight = coarse * coarse * support * (1. + .4 * upper * (1. - coarse));
    float companionPart = smoothstep(3.26,5.11,p.x) * (1. - smoothstep(1.6,3.1,length(offset.xz)));
    float diskLight = weight * (1. - companionPart) * exp(-sq((p.y + .015) * 5.32));
    float rolloff = .92 + .41 * broad.r + .16 * exp(-.37 * r*r) - .49 * exp(-6.4 * r*r);
    light += mix(vec3(3.09,2.42,2.05),vec3(1.38,1.59,1.56),mixBlue) * rolloff * diskLight;
    float primary = support * exp(-r*r * .234);
    light += vec3(1.69,1.1,.65) * primary * pow(1. + 8.6 * r*r + 20. * p.y*p.y, -1.53);

    // A compact spheroid inside the companion's wider, offset envelope.
    float secondary = support * exp(-.43 * other);
    light += vec3(1.43,.89,.47) * secondary * pow(1. + other * 3.56, -1.8);
    light += vec3(2.64,1.82,1.13) * weight * companionPart * exp(-sq(offset.y * 4.18));
    light += vec3(.0048,.0016,.0008) * opacity * exp(-.18 * r);
    vec3 dim = exp(-opacity * extinction * ds);
    vec3 integral = opacity > .003 ? (1. - dim) / (opacity * extinction) : vec3(ds);
    sum += light * transmission * integral;
    transmission *= dim;
    if (t < coreT) coreVisibility = transmission;
    if (t < otherT) companionVisibility = transmission;
  }
  sum += vec3(1.,.75,.5) * coreVisibility * compactLight(ray, -uEye, coreT);
  sum += vec3(.93,.68,.355) * companionVisibility * compactLight(ray, companion - uEye, otherT);
  // A fixed soft shoulder reserves highlight headroom for point sources.
  vec3 film = sum / (1. + .128 * max(vec3(0.), sum - 1.05));
  color = vec4(pow(1. - exp(-film * 1.29), vec3(.51)), 1.);
}`;

export const particles = common + `
layout(location=0) in vec3 position;
layout(location=1) in vec4 star;
uniform float uScale;
out vec3 vColor;
out float vIntensity;
void main() {
  vec3 delta = position - uEye;
  float d = dot(uForward, delta);
  vec2 xy = vec2(dot(uRight, delta), dot(uUp, delta)) / uLens;
  if (d < .09 || any(greaterThan(abs(xy), vec2(1.04*d)))) {
    gl_Position = vec4(-2.,0.,0.,1.);
    gl_PointSize = 1.;
    return;
  }
  gl_Position = vec4(xy, 0., d);
  float size = star.a * clamp(8.34 / d, .68, 1.92) * uScale;
  vec3 ray = normalize(delta);
  // Shared integration grid along a line of sight. A star in front of the
  // disk accumulates zero optical depth, one inside it only a partial chord.
  vec2 clip = clipSegment(ray, .42);
  float end = min(length(delta), clip.y), ds = (clip.y - clip.x) / float(uSteps);
  float opticalDepth = 0.;
  for (int i=0; i<uSteps; i++) {
    float t = clip.x + float(i) * ds;
    float span = min(ds, end - t);
    if (span <= 0. || opticalDepth > 7.) break;
    float opacity, grain, dy;
    cloud(uEye + ray * (t + span * .5), opacity, grain, dy);
    opticalDepth += opacity * span;
  }
  gl_PointSize = clamp(3.7 * size, 1., 26.);
  vIntensity = smoothstep(.09, .46, d)
             * min(1.5, size * (.161 + .18 * star.a) * (1.6 - .6 * smoothstep(.67,2.6,d)));
  vColor = star.rgb * exp(-extinction * opticalDepth) * (.43 + .57 * smoothstep(.06,.77,length(position.xz)));
}`;

export const starlight = `#version 300 es
precision highp float;
in vec3 vColor;
in float vIntensity;
out vec4 color;
void main() {
  vec2 offset = (gl_PointCoord - .5) * 2.;
  float r2 = dot(offset, offset);
  float brightness = exp(-14. * r2) + .107 * exp(-3.8 * r2);
  color = vec4(vColor * vIntensity * brightness, 1.);
}`;
