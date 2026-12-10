import {
  BufferGeometry, DataTexture, Float32BufferAttribute, FloatType, GLSL3, HalfFloatType, NearestFilter, RedFormat, RGBAFormat,
  Matrix3, Mesh, NoBlending, NoToneMapping, OrthographicCamera,
  PerspectiveCamera, RepeatWrapping, Scene, ShaderMaterial, SRGBColorSpace,
  Texture, TextureLoader, UnsignedByteType, Vector2, Vector3, WebGLRenderer, WebGLRenderTarget,
} from 'three';
import vertex from '../shaders/fullscreen.vert.glsl?raw';
import fragment from '../shaders/blackhole.frag.glsl?raw';
import noise from '../shaders/noise.glsl?raw';
import disk from '../shaders/disk.glsl?raw';
import stars from '../shaders/stars.glsl?raw';
import geodesic from '../shaders/geodesic.glsl?raw';
import { BloomPyramid, hdrTarget } from '../../../platform/bloom';
import { clampSpin, kerrRadii } from '../simulation/kerr';
import { diskProfile, DISK_SAMPLES } from '../simulation/disk-profile';
import { blackbodyColors, TEMPERATURE_SAMPLES } from '../simulation/blackbody';
import { type Appearance, timePhases } from '../simulation/model';
import { detectCapabilities, PROFILES, type QualityName } from '../quality/Quality';
import { ProbeOverlay } from './ProbeOverlay';
import type { ProbeFlight } from '../simulation/Probe';

export interface PickResult { structure: 'sky' | 'shadow' | 'disk' | 'lensed-disk'; radius: number; angle: number }

export class RenderPipeline {
  readonly renderer: WebGLRenderer;
  readonly capabilities;
  readonly shaderErrors: string[] = [];
  private readonly scene = new Scene();
  private readonly screenCamera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly geometry = new BufferGeometry();
  private readonly mesh: Mesh;
  private readonly hole: ShaderMaterial;
  private readonly bloom: BloomPyramid;
  private readonly sceneTarget: WebGLRenderTarget;
  private readonly thermal = new DataTexture(new Float32Array(DISK_SAMPLES), DISK_SAMPLES, 1, RedFormat, FloatType);
  private readonly blackbody = new DataTexture(blackbodyColors(), TEMPERATURE_SAMPLES, 1, RGBAFormat, FloatType);
  private boundSpin = -1;
  private readonly pickTarget: WebGLRenderTarget;
  private readonly pickBytes = new Uint8Array(4);
  private readonly probeOverlay = new ProbeOverlay();
  private starTexture: Texture | null = null;
  width = 1;
  height = 1;
  renderWidth = 1;
  renderHeight = 1;
  frames = 0;
  quality: QualityName = 'high';
  maxRenderPixels = Infinity;

  constructor(canvas: HTMLCanvasElement) {
    const context = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    if (!context) throw new Error('此浏览器未提供 WebGL2。请启用硬件加速后使用新版 Edge、Chrome 或 Safari。');
    this.capabilities = detectCapabilities(context);
    this.renderer = new WebGLRenderer({ canvas, context, alpha: false, antialias: false });
    this.renderer.toneMapping = NoToneMapping;
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.debug.onShaderError = (gl, program, vs, fs) => {
      const error = [gl.getProgramInfoLog(program), gl.getShaderInfoLog(vs), gl.getShaderInfoLog(fs)].filter(Boolean).join('\n');
      this.shaderErrors.push(error);
      console.error('Black hole shader compilation:', error);
    };
    const targetType = this.capabilities.floatBuffer ? HalfFloatType : UnsignedByteType;
    this.sceneTarget = hdrTarget(targetType);
    this.pickTarget = hdrTarget(UnsignedByteType);
    this.bloom = new BloomPyramid(targetType);
    for (const lookup of [this.thermal, this.blackbody]) {
      lookup.minFilter = lookup.magFilter = NearestFilter;
      lookup.needsUpdate = true;
    }
    this.geometry.setAttribute('position', new Float32BufferAttribute([-1,-1,0, 3,-1,0, -1,3,0], 3));
    this.geometry.setAttribute('uv', new Float32BufferAttribute([0,0, 2,0, 0,2], 2));
    const options = { vertexShader: vertex, glslVersion: GLSL3, depthTest: false, depthWrite: false, blending: NoBlending, toneMapped: false };
    this.hole = new ShaderMaterial({ ...options,
      defines: { KERR_RAY: 0, RING_AA: 0 },
      fragmentShader: fragment.replace('/*__NOISE__*/', noise).replace('/*__DISK__*/', disk).replace('/*__STARS__*/', stars).replace('/*__GEODESIC__*/', geodesic),
      uniforms: {
        uEye: { value: new Vector3() }, uCameraBasis: { value: new Matrix3() },
        uAspect: { value: 1 }, uTanHalfFov: { value: Math.tan(Math.PI / 8) },
        uSteps: { value: 320 }, uStepSize: { value: 0.03 }, uPick: { value: 0 }, uPickNdc: { value: new Vector2() },
        uThermalFlux: { value: this.thermal }, uBlackbody: { value: this.blackbody },
        uSpin: { value: 0 }, uIsco: { value: 3 }, uRadii: { value: new Vector3(1, 1.5, 1.5) },
        uDiskFill: { value: 0 },
        uProbeCount: { value: 0 }, uProbe: { value: this.probeOverlay.buffer },
        uPixelNdc: { value: new Vector2() },
        uFlow: { value: 0 }, uPulse: { value: 0 }, uDiskIntensity: { value: 1 },
        uStars: { value: null }, uStarIntensity: { value: 1 }, uStarLod: { value: 0 },
      },
    });
    this.mesh = new Mesh(this.geometry, this.hole);
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
  }

  async initialize() {
    this.starTexture?.dispose();
    this.starTexture = await new TextureLoader().loadAsync('/black-hole/galactic-sky.webp');
    this.starTexture.colorSpace = SRGBColorSpace;
    this.starTexture.wrapS = RepeatWrapping;
    this.starTexture.anisotropy = 1;
    this.hole.uniforms.uStars.value = this.starTexture;
    for (const material of [this.hole, this.bloom.filter, this.bloom.output]) {
      this.mesh.material = material;
      await this.renderer.compileAsync(this.scene, this.screenCamera);
    }
    if (this.shaderErrors.length) throw new Error(this.shaderErrors.join('\n'));
  }

  resize(width: number, height: number, quality = this.quality, pixelRatio = Math.min(devicePixelRatio, PROFILES[quality].pixelCap), maxRenderPixels = Infinity) {
    this.width = width;
    this.height = height;
    this.quality = quality;
    this.maxRenderPixels = maxRenderPixels;
    const profile = PROFILES[quality];
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(width, height, false);
    const renderScale = Math.min(pixelRatio * profile.scale, Math.sqrt(maxRenderPixels / (width * height)));
    this.renderWidth = Math.max(1, Math.floor(width * renderScale));
    this.renderHeight = Math.max(1, Math.floor(height * renderScale));
    this.sceneTarget.setSize(this.renderWidth, this.renderHeight);
    this.bloom.resize(this.renderWidth, this.renderHeight);
    this.hole.uniforms.uPixelNdc.value.set(2 / this.renderWidth, 2 / this.renderHeight);
    const antialias = quality !== 'low' ? 1 : 0;
    if (antialias !== this.hole.defines.RING_AA) {
      this.hole.defines.RING_AA = antialias;
      this.hole.needsUpdate = true;
    }
    this.hole.uniforms.uSteps.value = profile.steps;
    this.hole.uniforms.uStepSize.value = profile.stepSize;
    this.hole.uniforms.uStarLod.value = Math.log2(6144 / Math.PI * Math.tan(Math.PI / 8) / this.renderHeight);
  }

  private bind(camera: PerspectiveCamera, time: number, appearance: Appearance) {
    const u = this.hole.uniforms;
    u.uEye.value.copy(camera.position);
    u.uCameraBasis.value.setFromMatrix4(camera.matrixWorld);
    u.uAspect.value = camera.aspect;
    u.uTanHalfFov.value = Math.tan(camera.fov * Math.PI / 360);
    const phases = timePhases(time);
    u.uFlow.value = phases.flow;
    u.uPulse.value = phases.pulse;
    const spin = clampSpin(appearance.spin);
    if (spin !== this.boundSpin) {
      this.boundSpin = spin;
      const variant = spin > 0 ? 1 : 0;
      if (variant !== this.hole.defines.KERR_RAY) {
        this.hole.defines.KERR_RAY = variant;
        this.hole.needsUpdate = true;
      }
      const radii = kerrRadii(spin);
      u.uSpin.value = spin;
      u.uIsco.value = radii.isco;
      u.uRadii.value.set(radii.horizon, radii.prograde, radii.retrograde);
      const profile = diskProfile(spin);
      (this.thermal.image.data as Float32Array).set(profile);
      // Display-only gain uses the normalized mid-disk flux as a reference.
      const middle = Math.round(Math.sqrt((8 - radii.isco) / (16 - radii.isco)) * (DISK_SAMPLES - 1));
      u.uDiskFill.value = Math.min(48, 10 * (.027 / profile[middle]) ** .8);
      this.thermal.needsUpdate = true;
    }
    u.uDiskIntensity.value = appearance.diskIntensity;
    u.uStarIntensity.value = appearance.stars;
  }

  private pass(material: ShaderMaterial, target: WebGLRenderTarget | null) {
    this.mesh.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.scene, this.screenCamera);
  }

  render(camera: PerspectiveCamera, time: number, appearance: Appearance, destination: WebGLRenderTarget | null = null, probe?: ProbeFlight) {
    this.bind(camera, time, appearance);
    this.hole.uniforms.uProbeCount.value = this.probeOverlay.update(probe);
    this.pass(this.hole, this.sceneTarget);
    const amount = PROFILES[this.quality].bloom ? appearance.bloom : 0;
    this.bloom.render(this.sceneTarget, appearance.exposure, amount, .55, this.pass.bind(this), destination);
    this.renderer.setRenderTarget(null);
    this.frames++;
  }

  pick(ndcX: number, ndcY: number, camera: PerspectiveCamera, time: number, appearance: Appearance, vacuum = false): PickResult {
    this.bind(camera, time, appearance);
    this.hole.uniforms.uPick.value = vacuum ? 2 : 1;
    this.hole.uniforms.uPickNdc.value.set(ndcX, ndcY);
    try {
      this.pass(this.hole, this.pickTarget);
      this.renderer.readRenderTargetPixels(this.pickTarget, 0, 0, 1, 1, this.pickBytes);
    } finally { this.hole.uniforms.uPick.value = 0; this.renderer.setRenderTarget(null); }
    return {
      structure: (['sky', 'shadow', 'disk', 'lensed-disk'] as const)[this.pickBytes[0]] ?? 'sky',
      radius: this.pickBytes[1] / 255 * 16,
      angle: (this.pickBytes[2] / 255 - 0.5) * Math.PI * 2,
    };
  }

  info() {
    return { frames: this.frames, resolution: [this.renderWidth, this.renderHeight], canvas: [this.renderer.domElement.width, this.renderer.domElement.height],
      textures: this.renderer.info.memory.textures, geometries: this.renderer.info.memory.geometries, programs: this.renderer.info.programs?.length,
      shaderErrors: [...this.shaderErrors], capabilities: this.capabilities };
  }

  invalidateLostResources() {
    // Dispose while the context is lost: old GL handles cannot be deleted after restoration.
    // Three.js recreates the reusable targets, geometry and materials on the next render.
    this.starTexture?.dispose(); this.starTexture = null;
    this.geometry.dispose();
    this.hole.dispose(); this.bloom.dispose();
    this.thermal.dispose(); this.blackbody.dispose();
    this.sceneTarget.dispose(); this.pickTarget.dispose();
  }

  dispose() {
    this.geometry.dispose();
    this.hole.dispose(); this.bloom.dispose();
    this.thermal.dispose(); this.blackbody.dispose();
    this.sceneTarget.dispose(); this.pickTarget.dispose();
    this.starTexture?.dispose(); this.renderer.dispose();
  }
}
