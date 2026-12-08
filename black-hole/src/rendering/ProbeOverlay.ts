import {
  AdditiveBlending, BufferAttribute, BufferGeometry, DynamicDrawUsage, Line,
  PerspectiveCamera, Points, Scene, ShaderMaterial, WebGLRenderer,
} from 'three';
import { MODEL } from '../simulation/model';
import type { ProbeFlight, ProbeReading } from '../simulation/Probe';

const vertex = `
attribute vec4 signal;
uniform float uSize;
varying vec4 vSignal;
varying vec3 vPosition;
void main() {
  vSignal = signal;
  vPosition = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = uSize;
}
`;

const fragment = `
uniform bool uBeacon;
uniform float uCritical;
varying vec4 vSignal;
varying vec3 vPosition;
void main() {
  vec3 direction = normalize(vPosition - cameraPosition);
  float observerRadius = length(cameraPosition);
  float impact = length(cross(cameraPosition, direction)) / sqrt(1.0 - 1.0 / observerRadius);
  // In the direct image, a far-side point may not shine through a captured ray.
  // A foreground emitter still has a direct outward sight line.
  float nearSide = dot(vPosition, -direction);
  if (nearSide < 0.0 && impact < uCritical) discard;
  float alpha = vSignal.a;
  if (uBeacon) {
    vec2 xy = abs(gl_PointCoord * 2.0 - 1.0);
    float r2 = dot(xy, xy);
    float glow = exp(-7.5 * r2) * (1.0 - smoothstep(0.33, 1.0, r2));
    float core = exp(-62.0 * r2) * 0.75;
    float crosshair = exp(-24.0 * min(xy.x, xy.y)) * exp(-4.0 * max(xy.x, xy.y)) * 0.22;
    alpha *= glow + core + crosshair;
  }
  gl_FragColor = vec4(vSignal.rgb, alpha);
}
`;

function paintSignal(geometry: BufferGeometry, i: number, reading: ProbeReading, strength: number) {
  const incline = 0.57;
  const angle = reading.angle;
  const across = reading.radius * Math.sin(angle);
  (geometry.getAttribute('position') as BufferAttribute).setXYZ(i, reading.radius * Math.cos(angle), across * Math.sin(incline), across * Math.cos(incline));
  const shift = Math.min(1, Math.max(0, (Math.log10(reading.redshift) - 0.05) / 0.50));
  const contrast = Math.sqrt(Math.sqrt(reading.brightness));
  (geometry.getAttribute('signal') as BufferAttribute).setXYZW(i,
    0.19 + 0.81 * shift, 0.82 - 0.78 * shift, 1 - 0.99 * shift, contrast * strength);
}

function geometryFor(count: number) {
  return new BufferGeometry()
    .setAttribute('position', new BufferAttribute(new Float32Array(count * 3), 3).setUsage(DynamicDrawUsage))
    .setAttribute('signal', new BufferAttribute(new Float32Array(count * 4), 4).setUsage(DynamicDrawUsage));
}

function materialFor(beacon: boolean) {
  return new ShaderMaterial({
    vertexShader: vertex, fragmentShader: fragment,
    uniforms: { uSize: { value: 16 }, uCritical: { value: MODEL.criticalImpact }, uBeacon: { value: beacon } },
    blending: AdditiveBlending, transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
  });
}

export class ProbeOverlay {
  private readonly scene = new Scene();
  private readonly trail = new Line(geometryFor(361), materialFor(false));
  private readonly beacon = new Points(geometryFor(1), materialFor(true));

  constructor() {
    this.trail.frustumCulled = this.beacon.frustumCulled = false;
    this.beacon.renderOrder = 1;
    this.scene.add(this.trail, this.beacon);
  }

  render(renderer: WebGLRenderer, camera: PerspectiveCamera, height: number, flight: ProbeFlight) {
    if (!flight.enabled || flight.fade === 0) return;
    const samples = flight.samples;
    const reading = flight.current;
    const current = samples.at(-1) === reading ? 0 : 1;
    for (let i = 0; i < samples.length; i++) {
      paintSignal(this.trail.geometry, i, samples[i], (0.18 + 0.38 * i / samples.length) * flight.fade);
    }
    if (current) paintSignal(this.trail.geometry, samples.length, reading, 0.56 * flight.fade);
    this.trail.geometry.setDrawRange(0, samples.length + current);
    paintSignal(this.beacon.geometry, 0, reading, 1.26 * flight.fade);
    this.beacon.material.uniforms.uSize.value = Math.max(10, Math.min(36, height * 0.043));
    for (const geometry of [this.trail.geometry, this.beacon.geometry]) {
      geometry.attributes.position.needsUpdate = true;
      geometry.attributes.signal.needsUpdate = true;
    }
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    try { renderer.render(this.scene, camera); }
    finally { renderer.autoClear = autoClear; }
  }

  dispose() {
    this.beacon.geometry.dispose();
    this.beacon.material.dispose();
    this.trail.geometry.dispose();
    this.trail.material.dispose();
  }
}
