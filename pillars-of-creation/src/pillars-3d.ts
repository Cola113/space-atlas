import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Mesh,
  PerspectiveCamera,
  PlaneGeometry,
  Points,
  PointsMaterial,
  Scene,
  ShaderMaterial,
  SRGBColorSpace,
  Texture,
  TextureLoader,
  WebGLRenderer,
} from 'three';

const PILLARS_VERT = `
  uniform sampler2D uDust;
  uniform float uDepthScale;
  varying vec2 vUv;
  varying float vRelief;
  void main() {
    vUv = uv;
    vec4 dust = texture2D(uDust, uv);
    // R = optical extinction pillar thickness, G = bright ionization rims, B = NIR revealed protostars
    float relief = dust.r * 0.95 + dust.g * 0.35;
    vRelief = relief;
    vec3 displaced = position + vec3(0.0, 0.0, relief * uDepthScale);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
  }
`;

const PILLARS_FRAG = `
  uniform sampler2D uHubble;
  uniform sampler2D uWebb;
  uniform sampler2D uDust;
  uniform float uBlend;
  uniform float uTime;
  varying vec2 vUv;
  varying float vRelief;
  void main() {
    vec3 vis = texture2D(uHubble, vUv).rgb;
    vec3 nir = texture2D(uWebb, vUv).rgb;
    vec4 dust = texture2D(uDust, vUv);
    vec3 base = mix(vis, nir, uBlend);
    // Subtle volumetric edge glow on ionization ridges + gentle NIR protostar pulse
    float pulse = 0.5 + 0.5 * sin(uTime * 1.4 + vUv.x * 9.0 + vUv.y * 7.0);
    vec3 rimGlow = mix(vec3(0.22, 0.72, 0.84), vec3(1.0, 0.36, 0.16), uBlend) * dust.g * (0.08 + 0.04 * pulse);
    vec3 color = base + rimGlow * (0.4 + 0.6 * vRelief);
    // Soft vignette toward plate borders for floating 3D diorama feel
    vec2 edge = smoothstep(vec2(0.0), vec2(0.06), vUv) * smoothstep(vec2(0.0), vec2(0.06), 1.0 - vUv);
    float fade = edge.x * edge.y;
    gl_FragColor = vec4(color * (0.35 + 0.65 * fade), 1.0);
  }
`;

/**
 * WebGL2 3D Volumetric Dust Pillar Parallax Viewer.
 * Uses optical/NIR dust extinction contrast (`dust-field.webp`) as an illustrative relief
 * field so observers can gently orbit around the Pillars while morphing Hubble <-> JWST.
 */
export class Pillars3DViewer {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(42, 1, 0.1, 100);
  private material: ShaderMaterial | null = null;
  private mesh: Mesh | null = null;
  private stars: Points | null = null;
  private textures: Texture[] = [];
  private yaw = 0;
  private pitch = 0.04;
  private zoom = 1.0;
  private blend = 0.55;
  private autoOrbit = true;
  private elapsed = 0;
  private ready = false;
  private disposed = false;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, alpha: false, antialias: true, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.setClearColor(0x04060c, 1);
    this.buildStarfield();
  }

  private buildStarfield() {
    const count = 900;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const rx = ((Math.sin(i * 12.9898 + 1.1) * 43758.5453) % 1 + 1) % 1;
      const ry = ((Math.sin(i * 78.233 + 2.3) * 29481.2317) % 1 + 1) % 1;
      const rz = ((Math.sin(i * 45.164 + 3.7) * 18341.9123) % 1 + 1) % 1;
      pos[i * 3] = (rx - 0.5) * 16;
      pos[i * 3 + 1] = (ry - 0.5) * 14;
      pos[i * 3 + 2] = -2.2 - rz * 8.5;
    }
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(pos, 3));
    const mat = new PointsMaterial({
      color: 0xdce8ff,
      size: 0.045,
      transparent: true,
      opacity: 0.65,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    this.stars = new Points(geo, mat);
    this.scene.add(this.stars);
  }

  async init() {
    if (this.ready || this.disposed) return;
    const loader = new TextureLoader();
    const [hubble, webb, dust] = await Promise.all([
      loader.loadAsync('/pillars-of-creation/hubble-vis.webp'),
      loader.loadAsync('/pillars-of-creation/webb-nircam.webp'),
      loader.loadAsync('/pillars-of-creation/dust-field.webp'),
    ]);
    if (this.disposed) {
      hubble.dispose(); webb.dispose(); dust.dispose();
      return;
    }
    hubble.colorSpace = SRGBColorSpace;
    webb.colorSpace = SRGBColorSpace;
    this.textures = [hubble, webb, dust];

    const geo = new PlaneGeometry(4.4, 4.4, 160, 160);
    this.material = new ShaderMaterial({
      vertexShader: PILLARS_VERT,
      fragmentShader: PILLARS_FRAG,
      uniforms: {
        uHubble: { value: hubble },
        uWebb: { value: webb },
        uDust: { value: dust },
        uDepthScale: { value: 0.72 },
        uBlend: { value: this.blend },
        uTime: { value: 0 },
      },
    });
    this.mesh = new Mesh(geo, this.material);
    this.scene.add(this.mesh);
    this.ready = true;
  }

  setBlend(value: number) {
    this.blend = Math.max(0, Math.min(1, value));
    if (this.material) this.material.uniforms.uBlend.value = this.blend;
  }

  setAutoOrbit(enabled: boolean) {
    this.autoOrbit = enabled;
  }

  drag(dx: number, dy: number) {
    this.autoOrbit = false;
    this.yaw = Math.max(-0.46, Math.min(0.46, this.yaw - dx * 0.0032));
    this.pitch = Math.max(-0.32, Math.min(0.32, this.pitch + dy * 0.0032));
  }

  zoomBy(factor: number) {
    this.zoom = Math.max(0.85, Math.min(2.4, this.zoom * factor));
  }

  pose() {
    return [this.yaw, this.pitch, this.zoom, this.elapsed, Number(this.autoOrbit)];
  }

  restore([yaw, pitch, zoom, elapsed, auto]: number[]) {
    if (![yaw, pitch, zoom, elapsed, auto].every(Number.isFinite)) return;
    this.yaw = Math.max(-0.46, Math.min(0.46, yaw));
    this.pitch = Math.max(-0.32, Math.min(0.32, pitch));
    this.zoom = Math.max(.85, Math.min(2.4, zoom));
    this.elapsed = Math.max(0, Math.min(elapsed, 1e8));
    this.autoOrbit = auto === 1;
  }

  reset() {
    this.yaw = 0;
    this.pitch = 0.04;
    this.zoom = 1.0;
    this.autoOrbit = true;
  }

  resize(width: number, height: number) {
    const w = Math.max(1, width);
    const h = Math.max(1, height);
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  render(dtSec: number) {
    if (!this.ready || this.disposed) return;
    this.elapsed += Math.min(0.07, Math.max(0, dtSec));
    if (this.material) this.material.uniforms.uTime.value = this.elapsed;
    const yaw = this.autoOrbit ? Math.sin(this.elapsed * 0.24) * 0.30 : this.yaw;
    const pitch = this.autoOrbit ? Math.cos(this.elapsed * 0.17) * 0.12 : this.pitch;
    const baseDist = (this.camera.aspect < 0.85 ? 7.6 : 5.6) / this.zoom;
    this.camera.position.set(
      Math.sin(yaw) * Math.cos(pitch) * baseDist,
      Math.sin(pitch) * baseDist,
      Math.cos(yaw) * Math.cos(pitch) * baseDist,
    );
    this.camera.lookAt(0, 0, 0.22);
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.mesh?.geometry.dispose();
    this.material?.dispose();
    this.stars?.geometry.dispose();
    (this.stars?.material as PointsMaterial | undefined)?.dispose();
    this.textures.forEach((t) => t.dispose());
    this.renderer.dispose();
  }
}
