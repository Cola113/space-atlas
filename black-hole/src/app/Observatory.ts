import { CameraRig, presetPose, type ViewName } from '../camera/CameraRig';
import { CaptureController, type CaptureOptions } from '../capture/Capture';
import { RenderPipeline, type PickResult } from '../rendering/Pipeline';
import { PROFILES, QualityController, type QualityMode } from '../quality/Quality';
import { SimulationClock } from '../simulation/Clock';
import { DEFAULT_APPEARANCE } from '../simulation/model';
import { clampSpin, kerrRadii, MASS_SOLAR, type MassScale } from '../simulation/kerr';
import { formatRelativisticDelay, secondaryImageDelayRs } from '../simulation/light-echo';
import { ScienceOverlay } from '../rendering/ScienceOverlay';
import { ProbeFlight } from '../simulation/Probe';
import {
  DEFAULT_ADVANCED_VIEWS,
  freefallAberratedShadowHalfAngle,
  isDiskStructure,
  isObservationMode,
  isProbeClockMode,
  isProbeViewMode,
  probeLocalVelocity,
  type AdvancedViewState,
  type DiskStructure,
  type ObservationMode,
  type ProbeClockMode,
  type ProbeViewMode,
} from '../simulation/advanced-views';
import { ObservatoryUI } from '../ui/Interface';
import { mountNavigation } from '../../../platform/navigation';
import { readSession, rememberScene } from '../../../platform/session';
import { mountSceneLoader, type LoaderController } from '../../../platform/loader';
import { copyObservationLink, observationURL, readObservationShare } from '../../../platform/share-state';
import type { CameraPose } from '../camera/CameraRig';
import { PerspectiveCamera, Quaternion, Vector3, Vector4 } from 'three';

const ZERO_BETA = new Vector4(0, 0, 0, 0);

export class Observatory {
  private readonly canvas = document.querySelector<HTMLCanvasElement>('#universe')!;
  private readonly events = new AbortController();
  private readonly clock = new SimulationClock();
  private readonly probe = new ProbeFlight();
  private readonly appearance = { ...DEFAULT_APPEARANCE };
  private readonly views: AdvancedViewState = { ...DEFAULT_ADVANCED_VIEWS };
  private readonly cockpitCamera = new PerspectiveCamera(64, 1, 0.01, 1000);
  private readonly observerBeta = new Vector4(0, 0, 0, 0);
  private cockpitYaw = 0;
  private cockpitPitch = 0;
  private cockpitDrag: { id: number; x: number; y: number } | null = null;
  private readonly science = new ScienceOverlay();
  private mass: MassScale = 'geometric';
  private guides = false;
  private comparing = false;
  private inspecting = false;
  private sector?: { hit: PickResult; origin: CameraPose; fromAbove: boolean; reversed: boolean; echo: boolean };
  private pipeline!: RenderPipeline;
  private camera!: CameraRig;
  private quality!: QualityController;
  private ui!: ObservatoryUI;
  private capture!: CaptureController;
  private raf = 0;
  private previousFrame = 0;
  private previousUI = 0;
  private previousProbeUI = 0;
  private ready = false;
  private disposed = false;
  private contextLost = false;
  private capturing = false;
  private pendingResize = false;
  private dirty = true;
  private readonly paintedPosition = new Vector3();
  private readonly paintedRotation = new Quaternion();
  private detachNavigation?: () => void;
  private detachSession?: () => void;
  private loader?: LoaderController;
  private readonly pointers = new Set<number>();
  private press: { x: number; y: number; time: number; multi: boolean } | null = null;
  private readonly resizeObserver = new ResizeObserver(() => { this.pendingResize = true; this.wake(); });

  async start() {
    this.loader = mountSceneLoader(document.getElementById('loading'), {
      theme: 'black-hole',
      eyebrow: 'HORIZON // KERR METRIC',
      title: '正在建立黑洞观测场',
      initialStatus: '编译光线追踪与引力透镜着色器',
      indeterminate: true,
    });
    this.pipeline = new RenderPipeline(this.canvas);
    this.quality = new QualityController(this.pipeline.capabilities, () => { this.resize(); this.syncUI(); this.wake(); });
    this.camera = new CameraRig(this.canvas, () => { if (this.ready) this.syncUI(); this.wake(); });
    this.clock.paused = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.ui = new ObservatoryUI({
      view: view => { this.clearSector(); this.camera.goTo(view); }, pause: () => this.togglePause(), cruise: () => this.camera.toggleCruise(),
      compareSpin: active => this.compareSpin(active),
      clearSector: () => this.clearSector(),
      revealSector: () => this.revealSector(),
      toggleEcho: () => this.toggleEcho(),
      zoom: factor => this.camera.zoom(factor),
      speed: speed => { this.clock.speed = speed; this.syncUI(); },
      quality: mode => this.quality.setMode(mode),
      appearance: (key,value) => {
        if (key === 'spin') this.setSpin(value);
        else { this.appearance[key] = value; this.invalidate(); }
      },
      mass: value => { this.mass = value; this.refreshSectorDelay(); this.syncUI(); },
      guides: value => { this.guides = value; this.invalidate(); },
      skyMotion: moving => { this.pipeline.sky.set(moving,this.clock.time); this.invalidate(); },
      observationMode: mode => this.setAdvancedViews({ observationMode: mode }),
      ehtPsf: enabled => this.setAdvancedViews({ ehtPsf: enabled }),
      ehtPolarization: enabled => this.setAdvancedViews({ ehtPolarization: enabled }),
      diskStructure: mode => this.setAdvancedViews({ diskStructure: mode }),
      probeView: mode => this.setAdvancedViews({ probeView: mode }),
      probeClock: mode => this.setAdvancedViews({ probeClock: mode }),
      capture: specified => this.download(specified),
      share: () => void this.shareObservation(),
      probeEnabled: (enabled, userOpened) => {
        const firstOpen = !this.probe.enabled;
        this.probe.enabled = enabled;
        if (!enabled && this.views.probeView === 'first-person') {
          this.setAdvancedViews({ probeView: 'distant' });
        }
        // A direct tap launches the flight. Never resume a paused clock or
        // replace the exact camera from a shared link on passive navigation.
        if (enabled && firstOpen && userOpened && !this.clock.paused &&
            !matchMedia('(prefers-reduced-motion: reduce)').matches) {
          if (this.probe.phase === 'ready' || this.probe.phase === 'arrived') this.probe.toggle();
          if (this.probe.phase === 'running') this.camera.frameProbe();
        }
        if (!enabled) this.camera.releaseProbe(this.clock.paused);
        else if (!firstOpen && this.views.probeView !== 'first-person') this.camera.showProbeFrame(true);
        this.syncProbe();
        this.invalidate();
      },
      probeRefresh: () => this.syncProbe(),
      inspectScout: open => {
        // Inspecting never consumes flight time or overrides pause settings.
        this.inspecting = open;
        cancelAnimationFrame(this.raf); this.raf = 0; this.previousFrame = 0;
        this.clock.resetDelta(); this.quality.resetSampling();
        if (!open) this.invalidate();
      },
      probeCollapsed: () => { this.camera.showProbeFrame(false); this.invalidate(); },
      probeRun: () => {
        if (this.views.probeView !== 'first-person' && (this.probe.phase === 'ready' || this.probe.phase === 'arrived' || !this.camera.framingProbe)) {
          this.camera.frameProbe();
        }
        if (this.probe.phase !== 'running' || !this.clock.paused) this.probe.toggle();
        if (this.probe.phase === 'running' && this.clock.paused) this.togglePause();
        this.syncProbe();
        this.invalidate();
      },
      probeReset: preset => { this.probe.reset(preset); this.cockpitYaw = 0; this.cockpitPitch = 0; this.syncProbe(); this.invalidate(); },
    });
    this.science.mount();
    this.detachNavigation = mountNavigation('black-hole');
    this.capture = new CaptureController(this.pipeline, this.appearance, () => this.render());
    this.resize();
    this.loader.setProgress(0.35, '编译相对论测地线着色器');
    const shared = readObservationShare(location.search, 'black-hole');
    if (!shared) this.restoreObservation();
    else if (shared.state?.kind === 'black-hole') {
      const state = shared.state;
      this.clock.setTime(state.time);
      this.clock.paused = !state.playing;
      this.clock.speed = state.speed;
      this.setSpin(state.spin ?? 0);
      this.mass = state.mass ?? 'geometric';
      if (state.camera) {
        const { zoom, ...pose } = state.camera;
        this.camera.applyPose({ ...pose, radius: zoom * presetPose('overview', this.camera.camera.aspect).radius });
        this.camera.view = 'free';
      }
      if (state.cruise) this.camera.toggleCruise();
      this.probe.reset(state.probe);
      if (state.probeEnabled) this.ui.togglePanel('probe', false);
    }
    await this.pipeline.initialize(this.appearance.spin);
    if (this.disposed) return;
    this.loader.setProgress(0.9, '准备吸积盘与背景星野');
    this.ready = true;
    document.documentElement.dataset.sceneReady = 'true';
    this.detachSession = rememberScene('black-hole', () => ({ ...this.getState(), portrait: innerWidth < innerHeight }));
    window.addEventListener('pagehide', () => this.dispose(), { once: true });
    window.addEventListener('pageshow', event => { if (event.persisted && this.disposed) location.reload(); });
    this.installEvents();
    this.installAPI();
    this.resizeObserver.observe(document.getElementById('app')!);
    this.clock.setSuspended(document.hidden);
    this.syncUI();
    this.render();
    this.loader.finish();
    const prewarm = () => {
      if (!this.contextLost && !this.disposed && !document.hidden) this.pipeline.prewarmSpin();
    };
    if ('requestIdleCallback' in window) window.requestIdleCallback(prewarm, { timeout: 1800 });
    else setTimeout(prewarm, 700);
    if (shared?.warning) this.ui.notice(shared.warning);
    this.wake();
  }

  private installEvents() {
    const signal = this.events.signal;
    document.addEventListener('visibilitychange', this.visibilityChanged, { signal });
    document.addEventListener('freeze', () => { cancelAnimationFrame(this.raf); this.raf = 0; this.clock.setSuspended(true); }, { signal });
    document.addEventListener('resume', this.visibilityChanged, { signal });
    window.addEventListener('pageshow', this.visibilityChanged, { signal });
    this.canvas.addEventListener('webglcontextlost', event => {
      event.preventDefault(); this.contextLost = true;
      cancelAnimationFrame(this.raf); this.raf = 0; this.clock.setSuspended(true);
      this.pipeline.invalidateLostResources();
      this.ui.notice('图形上下文已暂停，正在等待浏览器恢复。');
    }, { signal });
    this.canvas.addEventListener('webglcontextrestored', async () => {
      try {
        this.contextLost = false;
        await this.pipeline.initialize(this.appearance.spin);
        this.resize(); this.visibilityChanged(); this.ui.notice('观测画面已恢复。');
      } catch (error) { this.fail(error); }
    }, { signal });
    this.canvas.addEventListener('pointerdown', event => {
      if (this.views.probeView === 'first-person' && event.isPrimary && event.button === 0) {
        this.cockpitDrag = { id: event.pointerId, x: event.clientX, y: event.clientY };
        return;
      }
      this.pointers.add(event.pointerId);
      if (this.pointers.size > 1 && this.press) this.press.multi = true;
      else this.press = { x: event.clientX, y: event.clientY, time: performance.now(), multi: false };
    }, { signal });
    this.canvas.addEventListener('pointermove', event => {
      if (!this.cockpitDrag || event.pointerId !== this.cockpitDrag.id) return;
      const dx = event.clientX - this.cockpitDrag.x;
      const dy = event.clientY - this.cockpitDrag.y;
      this.cockpitDrag.x = event.clientX;
      this.cockpitDrag.y = event.clientY;
      this.cockpitYaw = ((this.cockpitYaw - dx * 0.005 + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      this.cockpitPitch = Math.max(-1.25, Math.min(1.25, this.cockpitPitch - dy * 0.005));
      this.invalidate();
    }, { signal });
    this.canvas.addEventListener('dblclick', () => {
      if (this.views.probeView === 'first-person') {
        this.cockpitYaw = 0;
        this.cockpitPitch = 0;
        this.invalidate();
      }
    }, { signal });
    this.canvas.addEventListener('pointerup', event => {
      if (this.cockpitDrag?.id === event.pointerId) { this.cockpitDrag = null; return; }
      this.pointers.delete(event.pointerId);
      if (this.views.probeView === 'first-person') { if (!this.pointers.size) this.press = null; return; }
      if (event.button === 0 && this.ui.canSelect && this.press && !this.press.multi && performance.now() - this.press.time < 450 && Math.hypot(event.clientX-this.press.x,event.clientY-this.press.y) < 6) {
        const rect = this.canvas.getBoundingClientRect();
        const pick = this.pipeline.pick((event.clientX-rect.left)/rect.width*2-1,1-(event.clientY-rect.top)/rect.height*2,this.camera.camera,this.clock.time,this.appearance);
        if (pick.structure === 'disk' || pick.structure === 'lensed-disk') {
          const origin = this.camera.pose();
          const fromAbove = Math.abs(Math.cos(origin.polar)) > .84;
          const eye = this.camera.camera.position;
          const far = eye.x * Math.cos(pick.angle) + eye.z * Math.sin(pick.angle) < 0;
          this.sector = { hit: pick, origin, fromAbove, reversed: false, echo: false };
          this.ui.markSector(fromAbove, far, pick.structure === 'lensed-disk', this.sectorDelayText(pick.radius), false);
          this.invalidate();
        } else {
          this.clearSector();
          if (pick.structure === 'shadow') { this.camera.goTo('overview'); this.ui.notice('黑洞阴影 · 它大于事件视界'); }
        }
      }
      if (!this.pointers.size) this.press = null;
    }, { signal });
    this.canvas.addEventListener('pointercancel', event => {
      if (this.cockpitDrag?.id === event.pointerId) this.cockpitDrag = null;
      this.pointers.delete(event.pointerId);
      this.press = null;
    }, { signal });
  }

  private sectorDelayText(radiusRs: number) {
    const delay = secondaryImageDelayRs(radiusRs, this.displaySpin);
    return `次级像约滞后 ${formatRelativisticDelay(delay, this.mass)}`;
  }

  private refreshSectorDelay() {
    if (!this.sector) return;
    this.ui.updateSectorEcho(this.sectorDelayText(this.sector.hit.radius), this.sector.echo);
  }

  private toggleEcho() {
    if (!this.sector) return;
    this.sector.echo = !this.sector.echo;
    if (this.sector.echo && this.clock.paused) this.togglePause();
    this.refreshSectorDelay();
    this.invalidate();
  }

  private clearSector() {
    if (!this.sector) return;
    this.sector = undefined;
    this.ui.hideSector();
    this.invalidate();
  }

  private revealSector() {
    const s = this.sector;
    if (!s) return;
    s.reversed = !s.reversed;
    if (s.reversed) this.camera.revealSector(s.hit.radius, s.hit.angle, s.origin, s.fromAbove);
    else this.camera.flyTo(s.origin);
    this.ui.sectorView(s.fromAbove, s.reversed);
  }

  private compareSpin(active: boolean) {
    if (this.comparing === active) return;
    this.comparing = active;
    this.clock.resetDelta();
    this.quality.resetSampling();
    this.previousFrame = 0;
    this.invalidate();
  }

  private get displaySpin() {
    return this.comparing ? (this.appearance.spin > 0 ? 0 : .94) : this.appearance.spin;
  }

  private visibilityChanged = () => {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.clock.setSuspended(document.hidden || this.contextLost);
    this.previousFrame = 0;
    this.quality.resetSampling();
    this.wake();
  };

  private wake() {
    if (this.ready && !this.raf && !this.inspecting && !this.disposed && !this.contextLost && !document.hidden) {
      this.raf = requestAnimationFrame(this.frame);
    }
  }

  private invalidate() { this.dirty = true; this.wake(); }

  private resize() {
    this.dirty = true;
    this.pendingResize = false;
    this.previousFrame = 0;
    this.quality.resetSampling();
    const width = Math.max(1,this.canvas.clientWidth), height = Math.max(1,this.canvas.clientHeight);
    this.camera.resize(width,height);
    this.pipeline.resize(width,height,this.quality.current,undefined,this.quality.renderPixelLimit);
  }

  private frame = (now: number) => {
    this.raf = 0;
    if (this.disposed || this.contextLost || document.hidden) return;
    if (this.pendingResize) this.resize();
    // Compare at exactly the same instant and pose, without resetting the
    // probe or overwriting the user's spin, paused state or saved session.
    if (this.comparing) { this.render(); return; }
    const dt = this.clock.tick(now);
    this.probe.tick(this.clock.paused ? 0 : dt * this.clock.speed);
    this.camera.update(dt,this.clock.paused);
    if (this.previousFrame && !this.clock.paused) this.quality.sample(now-this.previousFrame,now);
    const { position, quaternion } = this.camera.camera;
    const cameraChanged = this.paintedPosition.distanceToSquared(position) > 1e-12 ||
      1 - Math.abs(this.paintedRotation.dot(quaternion)) > 1e-12;
    if (!this.clock.paused || this.dirty || cameraChanged) this.render();
    this.previousFrame = now;
    if (now-this.previousUI >= 500) { this.syncUI(); this.previousUI=now; }
    if (this.probe.enabled && now - this.previousProbeUI >= this.ui.probeInterval) {
      this.syncProbe();
      this.previousProbeUI = now;
    }
    if (!this.clock.paused || this.camera.transitioning) this.wake();
    if (!this.raf) { this.previousFrame = 0; this.clock.resetDelta(); }
  };

  private render() {
    if (this.ready && !this.contextLost) {
      this.dirty = false;
      this.paintedPosition.copy(this.camera.camera.position);
      this.paintedRotation.copy(this.camera.camera.quaternion);
      const appearance = this.comparing ? { ...this.appearance, spin: this.displaySpin } : this.appearance;
      const inCockpit = this.views.probeView === 'first-person' && this.probe.enabled && !this.comparing;
      if (inCockpit) {
        const reading = this.probe.current;
        const r = Math.max(this.probe.radii.horizon + 0.035, reading.radius);
        const phi = reading.angle;
        const c = Math.cos(phi), s = Math.sin(phi);
        this.cockpitCamera.aspect = this.camera.camera.aspect;
        this.cockpitCamera.updateProjectionMatrix();
        this.cockpitCamera.position.set(r * c, 0.045, r * s);
        // Forward inward toward the black hole: (-c, 0, -s); right: (s, 0, -c)
        const cosP = Math.cos(this.cockpitPitch), sinP = Math.sin(this.cockpitPitch);
        const cosY = Math.cos(this.cockpitYaw), sinY = Math.sin(this.cockpitYaw);
        const lx = (-c * cosY + s * sinY) * cosP;
        const ly = sinP;
        const lz = (-s * cosY - c * sinY) * cosP;
        this.cockpitCamera.lookAt(
          this.cockpitCamera.position.x + lx,
          this.cockpitCamera.position.y + ly,
          this.cockpitCamera.position.z + lz,
        );
        this.cockpitCamera.updateMatrixWorld();
        const vel = probeLocalVelocity(reading, this.probe.energy, this.probe.angularMomentum, this.displaySpin);
        this.observerBeta.set(
          vel.betaRadial * c - vel.betaAzimuthal * s,
          0,
          vel.betaRadial * s + vel.betaAzimuthal * c,
          1,
        );
        this.pipeline.render(this.cockpitCamera, this.clock.time, appearance, null,
          this.probe, this.sector?.hit, Boolean(this.sector?.echo), this.views, this.observerBeta);
        this.science.update(this.cockpitCamera, this.probe.radii, this.displaySpin, false);
        const shadowDeg = freefallAberratedShadowHalfAngle(r, Math.max(0, -vel.betaRadial)) * 180 / Math.PI;
        this.ui.syncCockpitHud(true, {
          radiusRs: reading.radius,
          beta: vel.beta,
          shadowHalfDeg: shadowDeg,
          arrived: this.probe.phase === 'arrived',
          clockMode: this.probe.clockMode,
        });
      } else {
        this.pipeline.render(this.camera.camera, this.clock.time, appearance, null,
          this.comparing ? undefined : this.probe, this.sector?.hit, Boolean(this.sector?.echo), this.views, ZERO_BETA);
        this.science.update(this.camera.camera, this.comparing ? kerrRadii(this.displaySpin) : this.probe.radii,
          this.displaySpin, this.guides);
        this.ui.syncCockpitHud(false);
      }
    }
  }

  private setAdvancedViews(partial: Partial<AdvancedViewState>) {
    if (partial.observationMode !== undefined && isObservationMode(partial.observationMode)) {
      this.views.observationMode = partial.observationMode;
    }
    if (typeof partial.ehtPsf === 'boolean') this.views.ehtPsf = partial.ehtPsf;
    if (typeof partial.ehtPolarization === 'boolean') this.views.ehtPolarization = partial.ehtPolarization;
    if (partial.diskStructure !== undefined && isDiskStructure(partial.diskStructure)) {
      this.views.diskStructure = partial.diskStructure;
    }
    if (partial.probeClock !== undefined && isProbeClockMode(partial.probeClock)) {
      this.views.probeClock = partial.probeClock;
      this.probe.setClockMode(partial.probeClock);
    }
    if (partial.probeView !== undefined && isProbeViewMode(partial.probeView)) {
      const entering = partial.probeView === 'first-person' && this.views.probeView !== 'first-person';
      const leaving = partial.probeView === 'distant' && this.views.probeView === 'first-person';
      this.views.probeView = partial.probeView;
      if (entering) {
        if (!this.probe.enabled) this.probe.enabled = true;
        this.cockpitYaw = 0;
        this.cockpitPitch = 0;
        this.camera.controls.enabled = false;
        this.camera.showProbeFrame(false);
        this.clearSector();
      } else if (leaving) {
        this.cockpitDrag = null;
        this.camera.controls.enabled = true;
        if (this.probe.enabled && !document.getElementById('probe-panel')?.hidden) {
          this.camera.showProbeFrame(true);
        }
      }
    }
    this.syncProbe();
    this.syncUI();
    this.invalidate();
  }

  private setSpin(value: number) {
    const spin = clampSpin(value);
    if (this.appearance.spin !== spin) this.probe.reset(this.probe.preset, spin);
    this.appearance.spin = spin;
    this.refreshSectorDelay();
    this.syncUI();
    this.invalidate();
  }

  private syncProbe() { this.ui.syncProbe(this.probe, this.clock.paused, this.clock.speed, this.mass); }

  private async shareObservation() {
    const { radius, ...pose } = this.camera.pose();
    const link = observationURL(location.origin, {
      kind: 'black-hole', time: this.clock.time, playing: !this.clock.paused, speed: this.clock.speed,
      camera: { ...pose, zoom: radius / presetPose('overview', this.camera.camera.aspect).radius },
      cruise: this.camera.cruising, probe: this.probe.preset, probeEnabled: this.probe.enabled,
      spin: this.appearance.spin, mass: this.mass,
    });
    this.ui.closePanel();
    if (await copyObservationLink(link)) this.ui.notice('已复制观测链接 · 包含自旋、标尺、镜头与飞船预设。');
  }

  private togglePause() { this.clock.paused=!this.clock.paused; this.clock.resetDelta(); this.syncUI(); this.wake(); }

  private syncUI() {
    this.syncProbe();
    this.ui?.sync({ paused: this.clock.paused, cruise: this.camera.cruising, speed: this.clock.speed, view: this.camera.view,
      fps: this.quality.fps, quality: PROFILES[this.quality.current].label, qualityMode: this.quality.mode, distance: this.camera.camera.position.length(), time: this.clock.time,
      spin: this.appearance.spin, mass: this.mass, guides: this.guides, radii: this.probe.radii, views: { ...this.views } });
  }

  private async download(specified: boolean) {
    if (this.capturing) return;
    try {
      const captureScale = Math.min(1,4096/Math.max(this.canvas.width,this.canvas.height));
      const options: CaptureOptions = specified ? { ...this.ui.captureSettings(), quality: 'high', preset: 'overview' } : {
        time: this.clock.time, width: Math.round(this.canvas.width*captureScale), height: Math.round(this.canvas.height*captureScale), camera: this.camera.pose(), quality: this.quality.current,
      };
      this.capturing = true; this.ui.capturing(true); this.ui.notice('正在生成 PNG…');
      // Let the busy state paint before synchronous GPU readback and encoding.
      await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      if (this.disposed) return;
      this.capture.download(options, specified ? undefined : this.probe, specified ? undefined : this.sector?.hit, this.views);
      this.clock.resetDelta(); this.quality.resetSampling();
      this.ui.notice('画面已保存为 PNG。');
    } catch(error) { this.ui.notice(error instanceof Error ? error.message : '画面导出失败。'); }
    finally { this.capturing = false; if (!this.disposed) this.ui.capturing(false); }
  }

  private getState() {
    return { ready: this.ready, time: this.clock.time, paused: this.clock.paused, speed: this.clock.speed, suspended: this.clock.suspended,
      cruise: this.camera.cruising, view: this.camera.view, transitioning: this.camera.transitioning, camera: this.camera.pose(),
      idle: this.clock.paused && !this.raf && !this.dirty && !this.pendingResize && !this.camera.transitioning,
      position: this.camera.camera.position.toArray(), target: this.camera.controls.target.toArray(),
      quality: this.quality.current, qualityMode: this.quality.mode, fps: this.quality.fps, frameMs: this.quality.frameMs,
      qualityHistory: [...this.quality.history], appearance: { ...this.appearance }, mass: this.mass, guides: this.guides,
      views: { ...this.views },
      sector: this.sector ? { ...this.sector.hit, reversed: this.sector.reversed, echo: this.sector.echo } : null,
      displaySpin: this.displaySpin, comparing: this.comparing,
      sky: this.pipeline.sky.state(this.clock.time),
      probe: {
        ...this.probe.current,
        enabled: this.probe.enabled,
        preset: this.probe.preset,
        phase: this.probe.phase,
        clockMode: this.probe.clockMode,
        observerTime: this.probe.observerTime,
        apparentRadialVelocity: this.probe.apparentRadialVelocity,
      }, ...this.pipeline.info() };
  }

  private restoreObservation() {
    const saved = readSession<Record<string, unknown>>('black-hole');
    if (!saved) {
      this.camera.toggleCruise();
      return;
    }
    if (typeof saved.paused === 'boolean') this.clock.paused = saved.paused;
    if (typeof saved.time === 'number' && Number.isFinite(saved.time) && saved.time >= 0 && saved.time <= 1e12) this.clock.setTime(saved.time);
    if (typeof saved.speed === 'number' && [0.25,0.5,1,2,4].includes(saved.speed)) this.clock.speed = saved.speed;
    if (typeof saved.qualityMode === 'string' && ['auto','low','medium','high','ultra'].includes(saved.qualityMode)) {
      this.quality.setMode(saved.qualityMode as QualityMode);
      document.querySelector<HTMLSelectElement>('#quality')!.value = saved.qualityMode;
    }
    const appearance = saved.appearance as Record<string, unknown> | undefined;
    if (typeof appearance?.spin === 'number') this.setSpin(appearance.spin);
    if (typeof saved.mass === 'string' && Object.hasOwn(MASS_SOLAR, saved.mass)) this.mass = saved.mass as MassScale;
    this.guides = saved.guides === true;
    for (const key of ['exposure','bloom','diskIntensity','stars'] as const) {
      const input = document.getElementById(key) as HTMLInputElement;
      const value = appearance?.[key];
      if (typeof value === 'number' && Number.isFinite(value)) {
        this.appearance[key] = Math.max(Number(input.min), Math.min(Number(input.max), value));
        input.value = String(this.appearance[key]);
        document.getElementById(`${key}-value`)!.textContent = this.appearance[key].toFixed(2);
      }
    }
    const sky = saved.sky as { moving?: unknown; seconds?: unknown } | undefined;
    if (typeof sky?.moving === 'boolean' && typeof sky.seconds === 'number' && Number.isFinite(sky.seconds)) {
      this.pipeline.sky.set(sky.moving,this.clock.time,sky.seconds);
      document.querySelector<HTMLSelectElement>('#sky-motion')!.value = sky.moving ? 'drift' : 'fixed';
    }
    const pose = saved.camera as CameraPose | undefined;
    if (pose && [pose.radius,pose.polar,pose.azimuth].every(Number.isFinite) && Array.isArray(pose.target) && pose.target.length === 3 && pose.target.every(n => Number.isFinite(n) && Math.abs(n) < 10)) {
      const restored = { ...pose };
      if (saved.portrait !== (innerWidth < innerHeight)) restored.radius *= innerWidth < innerHeight ? 50/27 : 27/50;
      this.camera.applyPose(restored);
      this.camera.view = ['overview','edge','disk','top','free'].includes(String(saved.view)) ? saved.view as ViewName | 'free' : 'free';
      if (saved.cruise === true) this.camera.toggleCruise();
    }
    this.syncUI();
  }

  private installAPI() {
    window.observatory = {
      version: '1.0.0', getState: () => this.getState(),
      setTime: (time: number) => { this.clock.setTime(time); this.render(); },
      setPaused: (paused: boolean) => { this.clock.paused=paused; this.clock.resetDelta(); this.syncUI(); this.wake(); },
      setSpin: (spin: number) => this.setSpin(spin),
      setQuality: (mode: QualityMode) => this.quality.setMode(mode),
      setView: (view: ViewName, immediate = false) => this.camera.goTo(view,immediate),
      setAdvancedViews: (partial: Partial<AdvancedViewState>) => this.setAdvancedViews(partial),
      toggleCruise: () => this.camera.toggleCruise(),
      renderAt: (options: CaptureOptions) => {
        const result=this.capture.renderAt(options, undefined, undefined, this.views);
        this.clock.resetDelta(); this.quality.resetSampling();
        return result;
      },
      pick: (x: number,y: number) => this.pipeline.pick(x*2-1,1-y*2,this.camera.camera,this.clock.time,this.appearance),
      pickVacuum: (x: number,y: number) => this.pipeline.pick(x*2-1,1-y*2,this.camera.camera,this.clock.time,this.appearance,true),
      dispose: () => this.dispose(),
    };
  }

  fail(error: unknown) {
    console.error(error);
    if (this.loader) this.loader.hideImmediate();
    else document.getElementById('loading')!.hidden=true;
    const fatal=document.getElementById('fatal')!;
    fatal.hidden=false;
    const message = document.createElement('p');
    message.textContent=error instanceof Error ? error.message : '无法启动观测站。请重新加载页面重试。';
    const retry = document.createElement('button');
    retry.className='primary-button'; retry.textContent='重新加载';
    retry.addEventListener('click', () => location.reload(), { once:true });
    fatal.replaceChildren(message,retry);
    cancelAnimationFrame(this.raf);
  }

  dispose() {
    if (this.disposed) return;
    this.disposed=true; this.ready=false;
    cancelAnimationFrame(this.raf);
    this.events.abort(); this.resizeObserver.disconnect();
    this.loader?.dispose();
    this.ui?.dispose(); this.camera?.dispose(); this.pipeline?.dispose();
    this.detachNavigation?.(); this.detachSession?.();
    delete window.observatory;
  }
}

declare global {
  interface Window {
    observatory?: {
      version: string;
      getState: () => ReturnType<Observatory['getState']>;
      setTime: (time: number) => void;
      setPaused: (paused: boolean) => void;
      setSpin: (spin: number) => void;
      setQuality: (mode: QualityMode) => void;
      setView: (view: ViewName, immediate?: boolean) => void;
      setAdvancedViews: (partial: Partial<AdvancedViewState>) => void;
      toggleCruise: () => void;
      renderAt: (options: CaptureOptions) => ReturnType<CaptureController['renderAt']>;
      pick: (x: number,y: number) => ReturnType<RenderPipeline['pick']>;
      pickVacuum: (x: number,y: number) => ReturnType<RenderPipeline['pick']>;
      dispose: () => void;
    };
  }
}
