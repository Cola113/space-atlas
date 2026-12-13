import * as THREE from 'three';
import { bodyModels } from '../body-models.js';
import { firstScreenTextures, textureRoot } from '../texture-resources.js';
import { RING_TAU_PROFILE, SATURN_EQUATORIAL_KM, RING_PHASE_G, RING_SURGE_SCALE_RAD } from '../ring-optical-depth.js';
import { ringSystemFor } from '../ring-systems.js';
import { RING_PHOTOMETRY_GLSL, RING_DISPLAY_LEVEL } from '../ring-photometry.js';
import { createRingScatteringTexture, SCATTERING_ROW_BASE } from '../ring-multiple-scattering.js';
import { INNER, OUTER, sine, profile } from './rings-experiment.js';

const LEVELS = 13, ROW = 1024;
const saturn = firstScreenTextures.find(s => s.id === 'saturn');

// Linear radial mip pyramid packed into a 2-D texture. Level 0 is every 1 km
// sample, not the coarse scene mesh. The mip levels are display-only: the
// photometer, the graph and cursor always use the original 1 km profile.
function opticalTexture() {
  const regions = ringSystemFor('saturn').regions;
  const { tau, scale, samples } = RING_TAU_PROFILE;
  const offsets = [], values = new Float32Array(Math.ceil((samples * 2 + LEVELS) / ROW) * ROW * 4);
  let cursor = 0;
  for (let level = 0; level < LEVELS; level++) {
    offsets.push(cursor);
    const width = 1 << level;
    let region = 0;
    for (let k = 0; k < samples; k += width) {
      const r = INNER + k + .5 * (width - 1);
      while (region + 1 < regions.length && regions[region][2] <= r) region++;
      const a = level ? 4 * (offsets[level - 1] + (k >> (level - 1))) : 0;
      const depth = level === 0 ? tau[k] / scale :
        k + width / 2 >= samples ? values[a] : .5 * (values[a] + values[a + 4]);
      const j = cursor++ * 4;
      values[j] = depth;
      values[j + 1] = regions[region][4];
      values[j + 2] = regions[region][6];
      values[j + 3] = region;
    }
  }
  const map = new THREE.DataTexture(values, ROW, values.length / (4 * ROW), THREE.RGBAFormat, THREE.FloatType);
  map.needsUpdate = true;
  return { map, offsets };
}

const fragmentShader = /* glsl */ `
uniform sampler2D uOptical, uPlanet, uRingScattering;
uniform float uRingScatteringRow, uRingScatteringRows, uRingPhaseG, uRingSurgeScale, uRingDisplayLevel;
uniform float uMu, uPolar, uKm, uLeft, uTilt;
uniform float uOffsets[${LEVELS}];
uniform vec2 uSize, uEdge;
uniform bool uHasMap;
varying vec2 vUv;
${RING_PHOTOMETRY_GLSL}

vec4 cell(int i) {
  return texelFetch(uOptical, ivec2(i % ${ROW}, i / ${ROW}), 0);
}
vec4 atLevel(float radius, int level) {
  float w = exp2(float(level));
  float index = clamp((radius - ${INNER}. + .5) / w - .5, 0., floor(${OUTER-INNER}. / w));
  int i = int(uOffsets[level]) + int(floor(index));
  vec4 a = cell(i), b = cell(i + 1);
  // Only the radiometric depth blends; a region number is a categorical lookup.
  vec4 m = fract(index) < .5 ? a : b;
  m.x = mix(a.x, b.x, fract(index));
  return m;
}
vec4 materialAt(float radius, float footprint) {
  float lod = clamp(log2(max(1., footprint)),0.,12.);
  int level = int(floor(lod));
  vec4 m = atLevel(radius,level);
  if (level < 12 && fract(lod)>0.) m.x = mix(m.x,atLevel(radius,level+1).x,fract(lod));
  return m;
}
float seed(vec2 p) {
  vec3 f = fract(vec3(p.xyx) * vec3(.1031,.1030,.0973));
  f += dot(f, f.yzx + 33.33);
  return fract((f.x + f.y) * f.z);
}
float stars(vec2 p, float scale) {
  vec2 id = floor(p / scale);
  vec2 q = p - (id + .14 + .72 * vec2(seed(id+2.7),seed(id+7.1))) * scale;
  float h = seed(id+62.);
  return smoothstep(.63,1.,h) * (.007 + .12 * pow(h,13.)) * exp(-dot(q,q)/(scale*.024));
}
vec3 sky(vec2 p) {
  float s = stars(p,26.) + stars(p,49.);
  return vec3(.0014,.0025,.005) + s * vec3(.64,.8,1.);
}
float mu0;
uniform float uFlux;
vec3 sun;
vec4 ring(vec2 plane, float radius, float footprint, vec3 view) {
  if (radius < ${INNER}. || radius > ${OUTER}.) return vec4(0.);
  vec4 m = materialAt(radius, footprint);
  float cosAlpha = dot(view,sun);
  float radiance = ringSlabReflectance(m.x,m.y,uMu,mu0,cosAlpha,m.w,uRingPhaseG);
  float alpha = 1. - exp(-m.x / uMu);
  vec3 p = vec3(plane / ${SATURN_EQUATORIAL_KM}., 0.);
  vec3 l = normalize(vec3(sun.xy, sun.z/uPolar));
  float shadow = dot(p,l) < 0. ? smoothstep(.998,1.002,length(cross(p,l))) : 1.;
  // Local contrast from the same radial data reveals the sub-bands of the
  // otherwise saturated B ring. No noise layers or changes to the photometer.
  float broader = materialAt(radius, max(64.,footprint*16.)).x;
  float detail = clamp((m.x - broader) / (.35 + broader),-.5,.5);
  float exposure = 1.48 * (1. + .53*detail);
  vec3 rgb = ringParticleColour(m.z) * max(0.,radiance) * shadow * uRingDisplayLevel * exposure;
  return vec4(rgb * smoothstep(0.,.10,alpha),alpha);
}
vec3 globe(vec3 p, vec3 view) {
  vec3 n = normalize(vec3(p.xy,p.z/(uPolar*uPolar)));
  vec2 uv = vec2(.5 + atan(p.x,p.y) / 6.283185, .5 + asin(clamp(p.z/uPolar,-1.,1.)) / 3.141593);
  vec3 base = uHasMap ? texture2D(uPlanet,uv).rgb : vec3(.59,.48,.33);
  vec2 intercept = p.xy - p.z / sun.z * sun.xy;
  float r = length(intercept) * ${SATURN_EQUATORIAL_KM}.;
  float pix = fwidth(r);
  float t = p.z < 0. && r >= ${INNER}. && r <= ${OUTER}. ? exp(-materialAt(r,pix).x / mu0) : 1.;
  float lit = max(dot(n,sun),0.) * t;
  float rim = pow(clamp(1.-dot(n,view),0.,1.),3.);
  return base * (.014 + 1.02 * lit) + vec3(.16,.135,.089) * rim * lit;
}
void main() {
  float co = sqrt(1.-uMu*uMu);
  vec3 view = vec3(0.,co,uMu);
  sun = normalize(vec3(-.20,.90,.39));
  mu0 = sun.z;
  vec2 px = vec2(vUv.x,1.-vUv.y) * uSize;
  vec2 q = px - uEdge;
  vec2 p = vec2(uLeft,0.) + uKm * vec2(q.x + q.y*uTilt, q.y - q.x*uTilt) / (1.+uTilt*uTilt);
  vec2 plane = vec2(p.x,p.y/uMu);
  float r = length(plane);
  float footprint = length(vec2(dFdx(r),dFdy(r)));
  vec4 layer = ring(plane,r,footprint,view);

  // Orthographic intersection with Saturn's shared oblate 1-bar figure.
  vec2 xy = p / ${SATURN_EQUATORIAL_KM}.;
  vec3 point = vec3(xy.x,xy.y*uMu,-xy.y*co);
  vec3 h = vec3(1.,1.,1./uPolar);
  vec3 a = view*h, b = point*h;
  float ad = dot(a,a), bd = dot(a,b);
  float disc = bd*bd - ad*(dot(b,b)-1.);
  float t = (-bd + sqrt(max(0.,disc))) / ad;
  vec3 bg = sky(px);
  float edge = max(fwidth(disc)*.65,1.0e-7);
  if (disc > -edge) {
    float coverage = smoothstep(-edge,edge,disc);
    bg = mix(bg,globe(point+view*t,view),coverage);
    if (xy.y * co / uMu < t) layer *= 1.-coverage;
  }
  vec3 color = bg*(1.-layer.a) + layer.rgb;
  if (uFlux > 0.) {
    float d = length(q);
    float psf = 5.0*exp(-.14*d*d) + .68*exp(-.24*d) + .061*exp(-.047*d);
    color += vec3(.82,.93,1.) * uFlux * psf;
  }
  gl_FragColor = vec4(color,1.);
  #include <colorspace_fragment>
}
`;

export function createRingView(canvas, notify, signal) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'low-power' });
  if (!gl) return null;
  const renderer = new THREE.WebGLRenderer({ canvas, context: gl, antialias: false });
  const optics = opticalTexture();
  const { texture } = createRingScatteringTexture();
  const planet = new THREE.Texture();
  const uniforms = {
    uRingScattering: { value: texture }, uRingScatteringRow: { value: SCATTERING_ROW_BASE.saturn },
    uRingScatteringRows: { value: texture.image.height }, uRingSurgeScale: { value: RING_SURGE_SCALE_RAD },
    uRingPhaseG: { value: RING_PHASE_G }, uRingDisplayLevel: { value: RING_DISPLAY_LEVEL },
    uOptical: { value: optics.map }, uOffsets: { value: optics.offsets },
    uPlanet: { value: planet }, uHasMap: { value: false }, uPolar: { value: bodyModels.saturn.shape[1] },
    uSize: { value: new THREE.Vector2() }, uEdge: { value: new THREE.Vector2() },
    uFlux: { value: 0 }, uTilt: { value: 0 }, uKm: { value: 0 }, uMu: { value: 0 }, uLeft: { value: 0 },
  };
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2,2), new THREE.ShaderMaterial({
    uniforms, fragmentShader, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec2 vUv; void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}',
  }));
  mesh.frustumCulled = false;
  const camera = new THREE.Camera();
  let failed = false, disposed = false;
  renderer.debug.onShaderError = () => { failed = true; };
  const image = new Image();
  image.onload = () => {
    if (disposed || signal.aborted) return;
    planet.image = image;
    planet.colorSpace = THREE.SRGBColorSpace;
    planet.needsUpdate = true;
    uniforms.uHasMap.value = true;
    notify();
  };
  image.onerror = () => {
    if (disposed || signal.aborted) return;
    image.onerror = null;
    image.src = textureRoot + saturn.file;
  };
  image.src = textureRoot + saturn.key;

  return {
    draw(state, axis, width, height, dpr) {
      if (disposed || gl.isContextLost()) return false;
      const w = Math.round(width*dpr), h = Math.round(height*dpr);
      if (canvas.width !== w || canvas.height !== h) renderer.setSize(w,h,false);
      uniforms.uSize.value.set(width,height);
      uniforms.uEdge.value.set(axis.startX,axis.yAt(axis.startX));
      uniforms.uTilt.value = axis.slope;
      uniforms.uKm.value = 1 / axis.scale;
      uniforms.uLeft.value = state.left;
      uniforms.uFlux.value = state.emitter ?? 0;
      uniforms.uMu.value = sine(state.elevation);
      renderer.render(mesh,camera);
      return !failed;
    },
    hasMap: () => uniforms.uHasMap.value,
    dispose() {
      if (disposed) return;
      disposed = true;
      image.onload = image.onerror = null;
      image.removeAttribute('src');
      texture.dispose();
      optics.map.dispose();
      planet.dispose();
      mesh.geometry.dispose();
      mesh.material.dispose();
      renderer.dispose();
      if (!gl.isContextLost()) renderer.forceContextLoss();
    },
  };
}

// A deliberately *diagrammatic* strip if there is no working WebGL context.
// It encodes opacity, not an unrelated fake view of Saturn's reflected light.
export function drawStrip(canvas, state, axis, width, height, dpr) {
  canvas.width = Math.round(width*dpr);
  canvas.height = Math.round(height*dpr);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.scale(dpr,dpr);
  const bins = Math.ceil((axis.endX-axis.startX)*dpr);
  const curve = profile(state,bins);
  for (let i = 0; i < bins; i++) {
    const x = axis.startX + i / dpr;
    const y = axis.yAt(x);
    ctx.fillStyle = 'rgba(225,191,144,' + (.06 + .75*(1-curve[3*i+1])) + ')';
    ctx.fillRect(x,y-height*.23,1/dpr,height*.46);
  }
}
