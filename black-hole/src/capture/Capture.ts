import { PerspectiveCamera, Spherical, UnsignedByteType, Vector3, WebGLRenderTarget } from 'three';
import { MAX_POLAR, MIN_RADIUS, presetPose, type CameraPose, type ViewName } from '../camera/CameraRig';
import { RenderPipeline, type PickResult } from '../rendering/Pipeline';
import type { Appearance } from '../simulation/model';
import type { ProbeFlight } from '../simulation/Probe';
import { DEFAULT_ADVANCED_VIEWS, type AdvancedViewState } from '../simulation/advanced-views';
import { isSoftwareRenderer, PROFILES, type QualityName } from '../quality/Quality';
import { clampSpin } from '../simulation/kerr';

export interface CaptureOptions {
  time: number;
  width?: number;
  height?: number;
  preset?: ViewName;
  camera?: CameraPose;
  quality?: QualityName;
  spin?: number;
}

export class CaptureController {
  constructor(private readonly pipeline: RenderPipeline, private readonly appearance: Appearance, private readonly restore: () => void) {}

  renderAt(options: CaptureOptions, probe?: ProbeFlight, sector?: PickResult, views: AdvancedViewState = DEFAULT_ADVANCED_VIEWS) {
    const { time, width = 1920, height = 1080, preset = 'overview', quality = 'high' } = options;
    if (!Number.isFinite(time) || time < 0 || time > 1e12) throw new RangeError('Time outside supported range: 0–1e12 seconds.');
    if (![width, height].every(n => Number.isInteger(n) && n >= 64 && n <= 4096)) throw new RangeError('Capture dimensions must be integers between 64 and 4096.');
    if (!(quality in PROFILES)) throw new RangeError('Unknown quality profile.');
    const camera = new PerspectiveCamera(45, width / height, 0.1, 1000);
    const pose = options.camera ?? presetPose(preset, width / height);
    if (![pose.radius,pose.polar,pose.azimuth,...pose.target].every(Number.isFinite) || pose.radius < MIN_RADIUS || pose.radius > 140 || Math.hypot(...pose.target) > 2.5) throw new RangeError('Capture camera is outside the observation boundary.');
    camera.position.setFromSpherical(new Spherical(pose.radius, Math.max(0.08, Math.min(MAX_POLAR, pose.polar)), pose.azimuth)).add(new Vector3(...pose.target));
    if (camera.position.length() < MIN_RADIUS) camera.position.setLength(MIN_RADIUS);
    camera.lookAt(new Vector3(...pose.target));
    camera.updateMatrixWorld();
    const destination = new WebGLRenderTarget(width, height, { type: UnsignedByteType, depthBuffer: false, stencilBuffer: false });
    const pixels = new Uint8Array(width * height * 4);
    const old = { width: this.pipeline.width, height: this.pipeline.height, quality: this.pipeline.quality, pixelRatio: this.pipeline.renderer.getPixelRatio(), maxRenderPixels: this.pipeline.maxRenderPixels };
    try {
      const software = isSoftwareRenderer(this.pipeline.capabilities.gpu);
      this.pipeline.resize(width, height, quality, 1, software ? 320000 : this.pipeline.capabilities.mobile ? 960000 : 8_000_000);
      const appearance = { ...this.appearance, spin: clampSpin(options.spin ?? this.appearance.spin) };
      // Warm newly allocated HDR and postprocess attachments at this exact timestamp.
      // Read only the settled frame, independent of the preceding live viewport/quality.
      const captureViews = { ...views, probeView: 'distant' as const };
      this.pipeline.render(camera, time, appearance, destination, probe, sector, false, captureViews);
      this.pipeline.render(camera, time, appearance, destination, probe, sector, false, captureViews);
      this.pipeline.renderer.readRenderTargetPixels(destination, 0, 0, width, height, pixels);
    } finally {
      destination.dispose();
      this.pipeline.resize(old.width, old.height, old.quality, old.pixelRatio, old.maxRenderPixels);
      this.restore();
    }
    const imageData = new ImageData(width, height);
    let hash = 2166136261, nonBlack = 0, total = 0, clipped = 0;
    for (let y = 0; y < height; y++) {
      const source = (height - y - 1) * width * 4;
      imageData.data.set(pixels.subarray(source, source + width * 4), y * width * 4);
    }
    for (let i = 0; i < pixels.length; i += 4) {
      for (let c = 0; c < 3; c++) { hash = Math.imul(hash ^ pixels[i + c], 16777619); total += pixels[i + c]; }
      if (Math.max(pixels[i],pixels[i+1],pixels[i+2]) > 8) nonBlack++;
      if (Math.min(pixels[i],pixels[i+1],pixels[i+2]) > 250) clipped++;
    }
    const canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    canvas.getContext('2d')!.putImageData(imageData, 0, 0);
    return { time, width, height, quality, spin: clampSpin(options.spin ?? this.appearance.spin), camera: pose, hash: (hash >>> 0).toString(16).padStart(8,'0'),
      nonBlackFraction: nonBlack / (width * height), mean: total / (width * height * 3), clippedFraction: clipped / (width * height),
      dataUrl: canvas.toDataURL('image/png') };
  }

  download(options: CaptureOptions, probe?: ProbeFlight, sector?: PickResult, views?: AdvancedViewState) {
    const result = this.renderAt(options, probe, sector, views);
    const a = document.createElement('a');
    a.href = result.dataUrl;
    a.download = `liminal-${options.time.toFixed(2)}s-${result.width}x${result.height}.png`;
    a.click();
    return result;
  }
}
