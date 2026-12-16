import {
  BufferGeometry, DataTexture, Float32BufferAttribute, FloatType, GLSL3, HalfFloatType, NearestFilter, RedFormat, RGBAFormat,
  LinearFilter, LinearMipmapLinearFilter, Matrix3, Mesh, NoBlending, NoToneMapping, OrthographicCamera,
  PerspectiveCamera, RepeatWrapping, Scene, ShaderMaterial, SRGBColorSpace,
  Texture, TextureLoader, UnsignedByteType, Vector2, Vector3, Vector4, WebGLRenderer, WebGLRenderTarget,
} from 'three';
import vertex from '../shaders/fullscreen.vert.glsl?raw';
import fragment from '../shaders/blackhole.frag.glsl?raw';
import disk from '../shaders/disk.glsl?raw';
import stars from '../shaders/stars.glsl?raw';
import geodesic from '../shaders/geodesic.glsl?raw';
import scoutFinish from '../shaders/scout-material.glsl?raw';
import scoutRay from '../shaders/scout-trace.glsl?raw';
import ehtFragment from '../shaders/eht.frag.glsl?raw';
import { BloomPyramid, hdrTarget } from '../../../platform/bloom';
import { clampSpin, kerrRadii } from '../simulation/kerr';
import { diskProfile, DISK_SAMPLES } from '../simulation/disk-profile';
import { filamentField, FIELD_SIZE } from '../simulation/filaments';
import { blackbodyColors, TEMPERATURE_SAMPLES } from '../simulation/blackbody';
import { type Appearance, timePhases } from '../simulation/model';
import { detectCapabilities, PROFILES, type QualityName } from '../quality/Quality';
import { ProbeOverlay } from './ProbeOverlay';
import { SkyMotion } from '../simulation/SkyMotion';
import type { ProbeFlight } from '../simulation/Probe';
import { DEFAULT_ADVANCED_VIEWS, ehtPsfSigmaUv, type AdvancedViewState } from '../simulation/advanced-views';

const ZERO_BETA = new Vector4(0, 0, 0, 0);

export interface PickResult { structure: 'sky' | 'shadow' | 'disk' | 'lensed-disk'; radius: number; angle: number }

export class RenderPipeline {
  readonly renderer: WebGLRenderer;
  readonly sky = new SkyMotion();
  readonly capabilities;
  readonly shaderErrors: string[] = [];
  private readonly scene = new Scene();
  private readonly screenCamera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly geometry = new BufferGeometry();
  private readonly mesh: Mesh;
  private readonly holes: [ShaderMaterial, ShaderMaterial];
  private hole: ShaderMaterial;
  private readonly bloom: BloomPyramid;
  private readonly ehtMaterial: ShaderMaterial;
  private readonly ehtTarget: WebGLRenderTarget;
  private readonly sceneTarget: WebGLRenderTarget;
  private readonly thermal = new DataTexture(new Float32Array(DISK_SAMPLES), DISK_SAMPLES, 1, RedFormat, FloatType);
  private readonly blackbody = new DataTexture(blackbodyColors(), TEMPERATURE_SAMPLES, 1, RGBAFormat, FloatType);
  private readonly eddies = new DataTexture(filamentField(), FIELD_SIZE, FIELD_SIZE, RGBAFormat, UnsignedByteType);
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
    this.ehtTarget = hdrTarget(targetType);
    this.pickTarget = hdrTarget(UnsignedByteType);
    this.bloom = new BloomPyramid(targetType, 6);
    this.bloom.filter.defines.DISK_SCATTER = 1;
    this.eddies.wrapS = this.eddies.wrapT = RepeatWrapping;
    this.eddies.minFilter = LinearMipmapLinearFilter;
    this.eddies.magFilter = LinearFilter;
    this.eddies.generateMipmaps = true;
    this.eddies.needsUpdate = true;
    for (const lookup of [this.thermal, this.blackbody]) {
      lookup.minFilter = lookup.magFilter = NearestFilter;
      lookup.needsUpdate = true;
    }
    this.geometry.setAttribute('position', new Float32BufferAttribute([-1,-1,0, 3,-1,0, -1,3,0], 3));
    this.geometry.setAttribute('uv', new Float32BufferAttribute([0,0, 2,0, 0,2], 2));
    const options = { vertexShader: vertex, glslVersion: GLSL3, depthTest: false, depthWrite: false, blending: NoBlending, toneMapped: false };
    const shared = { ...options,
      fragmentShader: fragment.replace('/*__DISK__*/', disk).replace('/*__STARS__*/', stars).replace('/*__GEODESIC__*/', geodesic)
        .replace('/*__SCOUT_FINISH__*/', scoutFinish).replace('/*__SCOUT_RAY__*/', scoutRay),
      uniforms: {
        uEye: { value: new Vector3() }, uCameraBasis: { value: new Matrix3() },
        uAspect: { value: 1 }, uFilmShift: { value: new Vector2() }, uTanHalfFov: { value: Math.tan(Math.PI / 8) },
        uSteps: { value: 320 }, uStepSize: { value: 0.03 }, uPick: { value: 0 }, uPickNdc: { value: new Vector2() },
        uThermalFlux: { value: this.thermal }, uBlackbody: { value: this.blackbody },
        uEddies: { value: this.eddies }, uFieldLod: { value: 0 }, uSector: { value: new Vector2() }, uEcho: { value: new Vector2() },
        uSpin: { value: 0 }, uIsco: { value: 3 }, uRadii: { value: new Vector3(1, 1.5, 1.5) },
        uDiskFill: { value: 0 },
        uScout: { value: this.probeOverlay.scout }, uScoutTree: { value: null },
        uScoutCentre: { value: this.probeOverlay.centre }, uScoutBand: { value: this.probeOverlay.band },
        uProbeCount: { value: 0 }, uProbe: { value: this.probeOverlay.buffer },
        uPixelNdc: { value: new Vector2() },
        uFlow: { value: 0 }, uPulse: { value: 0 }, uDiskIntensity: { value: 1 },
        uStars: { value: null }, uStarIntensity: { value: 1 }, uStarLod: { value: 0 },
        uSkyOffset: { value: new Vector3() },
        uObsMode: { value: 0 }, uDiskThick: { value: 0 },
        uObserverBeta: { value: new Vector4(0, 0, 0, 0) },
        uProbeRedshift: { value: new Vector2(0, 1) },
      },
    };
    this.ehtMaterial = new ShaderMaterial({
      ...options,
      fragmentShader: ehtFragment,
      uniforms: {
        uScene: { value: null },
        uEddies: { value: this.eddies },
        uPsfSigma: { value: new Vector2(0, 0) },
        uExposure: { value: 1.15 },
        uEhtPol: { value: 0 },
        uAspect: { value: 1 },
        uPass: { value: 0 },
      },
    });
    this.holes = [
      new ShaderMaterial({ ...shared, defines: { KERR_RAY: 0, RING_AA: 0 } }),
      new ShaderMaterial({ ...shared, defines: { KERR_RAY: 1, RING_AA: 0 } }),
    ];
    this.hole = this.holes[0];
    this.mesh = new Mesh(this.geometry, this.hole);
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
  }

  private compile(material: ShaderMaterial, target: WebGLRenderTarget | null, wait: boolean) {
    // The renderer's program cache key depends on the target color space.
    // Compile the geodesics for their linear HDR target, not the sRGB screen.
    const previous = this.renderer.getRenderTarget(), meshMaterial = this.mesh.material;
    try {
      this.mesh.material = material;
      this.renderer.setRenderTarget(target);
      if (wait) return this.renderer.compileAsync(this.scene, this.screenCamera);
      this.renderer.compile(this.scene, this.screenCamera);
    } finally {
      this.mesh.material = meshMaterial;
      this.renderer.setRenderTarget(previous);
    }
  }

  async initialize(spin: number) {
    this.starTexture?.dispose();
    this.hole = this.holes[spin > 0 ? 1 : 0];
    const [sky] = await Promise.all([
      new TextureLoader().loadAsync('/black-hole/galactic-sky.webp'),
      this.compile(this.hole, this.sceneTarget, true),
      this.compile(this.bloom.filter, this.sceneTarget, true),
      this.compile(this.bloom.output, null, true),
      this.compile(this.ehtMaterial, this.ehtTarget, true),
      this.compile(this.ehtMaterial, null, true),
    ]);
    this.starTexture = sky;
    this.starTexture.colorSpace = SRGBColorSpace;
    this.starTexture.wrapS = RepeatWrapping;
    this.starTexture.anisotropy = 1;
    this.hole.uniforms.uStars.value = this.starTexture;
    if (this.shaderErrors.length) throw new Error(this.shaderErrors.join('\n'));
  }

  prewarmSpin() {
    if (!this.renderer.extensions.has('KHR_parallel_shader_compile')) return;
    this.compile(this.holes[this.hole === this.holes[0] ? 1 : 0], this.sceneTarget, false);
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
    this.ehtTarget.setSize(this.renderWidth, this.renderHeight);
    this.bloom.resize(this.renderWidth, this.renderHeight);
    this.hole.uniforms.uPixelNdc.value.set(2 / this.renderWidth, 2 / this.renderHeight);
    const antialias = quality !== 'low' ? 1 : 0;
    for (const material of this.holes) {
      if (antialias !== material.defines.RING_AA) {
        material.defines.RING_AA = antialias;
        material.needsUpdate = true;
      }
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
    const projection = camera.projectionMatrix.elements;
    u.uFilmShift.value.set(projection[8], projection[9]);
    u.uTanHalfFov.value = Math.tan(camera.fov * Math.PI / 360);
    u.uFieldLod.value = Math.log2(camera.position.length() * 345 / this.renderHeight);
    const phases = timePhases(time);
    u.uFlow.value = phases.flow;
    u.uPulse.value = phases.pulse;
    // A closed illustrative path relative to the synthetic sky shells.
    // Do not move the actual observer, disk, or pick rays.
    this.sky.offset(time,u.uSkyOffset.value);
    const spin = clampSpin(appearance.spin);
    if (spin !== this.boundSpin) {
      this.boundSpin = spin;
      this.hole = this.holes[spin > 0 ? 1 : 0];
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

  render(
    camera: PerspectiveCamera,
    time: number,
    appearance: Appearance,
    destination: WebGLRenderTarget | null = null,
    probe?: ProbeFlight,
    sector?: PickResult,
    echo = false,
    views: AdvancedViewState = DEFAULT_ADVANCED_VIEWS,
    observerBeta: Vector4 = ZERO_BETA,
  ) {
    this.bind(camera, time, appearance);
    const u = this.hole.uniforms;
    u.uObsMode.value = views.observationMode === 'eht230' ? 1 : 0;
    u.uDiskThick.value = views.diskStructure === 'thick' ? 1 : 0;
    u.uObserverBeta.value.copy(observerBeta);
    u.uSector.value.set(sector?.radius ?? 0, sector?.angle ?? 0);
    // Advance relativistic light-echo clock smoothly in R_s/c units (period 14 R_s/c)
    u.uEcho.value.set(sector && echo ? 1 : 0, (time * 3.8) % 1400);
    const showProbeBody = views.probeView !== 'first-person' ? probe : undefined;
    const probeCount = this.probeOverlay.update(showProbeBody);
    u.uProbeCount.value = probeCount;
    u.uProbeRedshift.value.set(
      showProbeBody && showProbeBody.clockMode === 'retarded' ? 1 : 0,
      showProbeBody ? showProbeBody.current.redshift : 1,
    );
    if (probeCount) u.uScoutTree.value = this.probeOverlay.geometryData;
    this.pass(this.hole, this.sceneTarget);
    if (views.observationMode === 'eht230') {
      const eu = this.ehtMaterial.uniforms;
      const sigma = views.ehtPsf ? ehtPsfSigmaUv(camera.position.length(), camera.fov) : 0;
      eu.uPsfSigma.value.set(sigma / Math.max(0.2, camera.aspect), sigma);
      eu.uExposure.value = appearance.exposure;
      eu.uEhtPol.value = views.ehtPolarization ? 1 : 0;
      eu.uAspect.value = camera.aspect;
      eu.uScene.value = this.sceneTarget.texture;
      eu.uPass.value = 0;
      this.pass(this.ehtMaterial, this.ehtTarget);
      eu.uScene.value = this.ehtTarget.texture;
      eu.uPass.value = 1;
      this.pass(this.ehtMaterial, destination);
    } else {
      const amount = PROFILES[this.quality].bloom ? appearance.bloom : 0;
      this.bloom.render(this.sceneTarget, appearance.exposure, amount, .12, this.pass.bind(this), destination);
    }
    this.renderer.setRenderTarget(null);
    this.frames++;
  }

  pick(ndcX: number, ndcY: number, camera: PerspectiveCamera, time: number, appearance: Appearance, vacuum = false): PickResult {
    this.bind(camera, time, appearance);
    this.hole.uniforms.uObsMode.value = 0;
    this.hole.uniforms.uDiskThick.value = 0;
    this.hole.uniforms.uObserverBeta.value.copy(ZERO_BETA);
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
    this.probeOverlay.dispose();
    this.hole.uniforms.uScoutTree.value = null;
    this.geometry.dispose();
    this.holes.forEach(material => material.dispose()); this.ehtMaterial.dispose(); this.bloom.dispose(); this.eddies.dispose();
    this.thermal.dispose(); this.blackbody.dispose();
    this.sceneTarget.dispose(); this.ehtTarget.dispose(); this.pickTarget.dispose();
  }

  dispose() {
    this.probeOverlay.dispose();
    this.hole.uniforms.uScoutTree.value = null;
    this.geometry.dispose();
    this.holes.forEach(material => material.dispose()); this.ehtMaterial.dispose(); this.bloom.dispose(); this.eddies.dispose();
    this.thermal.dispose(); this.blackbody.dispose();
    this.sceneTarget.dispose(); this.ehtTarget.dispose(); this.pickTarget.dispose();
    this.starTexture?.dispose(); this.renderer.dispose();
  }
}
