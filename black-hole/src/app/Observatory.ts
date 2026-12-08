import { CameraRig, presetPose, type ViewName } from '../camera/CameraRig';
import { CaptureController, type CaptureOptions } from '../capture/Capture';
import { RenderPipeline } from '../rendering/Pipeline';
import { PROFILES, QualityController, type QualityMode } from '../quality/Quality';
import { SimulationClock } from '../simulation/Clock';
import { DEFAULT_APPEARANCE } from '../simulation/model';
import { ProbeFlight } from '../simulation/Probe';
import { ObservatoryUI } from '../ui/Interface';
import { mountNavigation } from '../../../platform/navigation';
import { readSession, rememberScene } from '../../../platform/session';
import { mountSceneLoader, type LoaderController } from '../../../platform/loader';
import { copyObservationLink, observationURL, readObservationShare } from '../../../platform/share-state';
import type { CameraPose } from '../camera/CameraRig';

export class Observatory {
  private readonly canvas = document.querySelector<HTMLCanvasElement>('#universe')!;
  private readonly events = new AbortController();
  private readonly clock = new SimulationClock();
  private readonly probe = new ProbeFlight();
  private readonly appearance = { ...DEFAULT_APPEARANCE };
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
  private detachNavigation?: () => void;
  private detachSession?: () => void;
  private loader?: LoaderController;
  private readonly pointers = new Set<number>();
  private press: { x: number; y: number; time: number; multi: boolean } | null = null;
  private readonly resizeObserver = new ResizeObserver(() => { this.pendingResize = true; });

  async start() {
    this.loader = mountSceneLoader(document.getElementById('loading'), {
      theme: 'black-hole',
      eyebrow: 'HORIZON // SCHWARZSCHILD METRIC',
      title: '正在建立黑洞观测场',
      initialStatus: '编译光线追踪与引力透镜着色器',
      indeterminate: true,
    });
    this.pipeline = new RenderPipeline(this.canvas);
    this.quality = new QualityController(this.pipeline.capabilities, () => { this.resize(); this.syncUI(); });
    this.camera = new CameraRig(this.canvas, () => { if (this.ready) this.syncUI(); });
    this.clock.paused = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.ui = new ObservatoryUI({
      view: view => this.camera.goTo(view), pause: () => this.togglePause(), cruise: () => this.camera.toggleCruise(),
      zoom: factor => this.camera.zoom(factor),
      speed: speed => { this.clock.speed = speed; this.syncUI(); },
      quality: mode => this.quality.setMode(mode),
      appearance: (key,value) => { this.appearance[key] = value; },
      capture: specified => this.download(specified),
      share: () => void this.shareObservation(),
      probeEnabled: enabled => { this.probe.enabled = enabled; this.syncProbe(); },
      probeRun: () => {
        if (this.probe.phase !== 'running' || !this.clock.paused) this.probe.toggle();
        if (this.probe.phase === 'running' && this.clock.paused) this.togglePause();
        this.syncProbe();
      },
      probeReset: preset => { this.probe.reset(preset); this.syncProbe(); },
    });
    this.detachNavigation = mountNavigation('black-hole');
    this.capture = new CaptureController(this.pipeline, this.appearance, () => this.render());
    this.resize();
    this.loader.setProgress(0.35, '编译相对论测地线着色器');
    await this.pipeline.initialize();
    if (this.disposed) return;
    this.loader.setProgress(0.9, '准备吸积盘与背景星野');
    this.ready = true;
    const shared = readObservationShare(location.search, 'black-hole');
    if (!shared) this.restoreObservation();
    else if (shared.state?.kind === 'black-hole') {
      const state = shared.state;
      this.clock.setTime(state.time);
      this.clock.paused = !state.playing;
      this.clock.speed = state.speed;
      if (state.camera) {
        const { zoom, ...pose } = state.camera;
        this.camera.applyPose({ ...pose, radius: zoom * presetPose('overview', this.camera.camera.aspect).radius });
        this.camera.view = 'free';
      }
      if (state.cruise) this.camera.toggleCruise();
      this.probe.reset(state.probe);
      if (state.probeEnabled) this.ui.togglePanel('probe', false);
    }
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
    if (shared?.warning) this.ui.notice(shared.warning);
    if (!document.hidden) this.raf = requestAnimationFrame(this.frame);
  }

  private installEvents() {
    const signal = this.events.signal;
    document.addEventListener('visibilitychange', this.visibilityChanged, { signal });
    document.addEventListener('freeze', () => { cancelAnimationFrame(this.raf); this.clock.setSuspended(true); }, { signal });
    document.addEventListener('resume', this.visibilityChanged, { signal });
    window.addEventListener('pageshow', this.visibilityChanged, { signal });
    this.canvas.addEventListener('webglcontextlost', event => {
      event.preventDefault(); this.contextLost = true;
      cancelAnimationFrame(this.raf); this.clock.setSuspended(true);
      this.pipeline.invalidateLostResources();
      this.ui.notice('图形上下文已暂停，正在等待浏览器恢复。');
    }, { signal });
    this.canvas.addEventListener('webglcontextrestored', async () => {
      try {
        this.contextLost = false;
        await this.pipeline.initialize();
        this.resize(); this.visibilityChanged(); this.ui.notice('观测画面已恢复。');
      } catch (error) { this.fail(error); }
    }, { signal });
    this.canvas.addEventListener('pointerdown', event => {
      this.pointers.add(event.pointerId);
      if (this.pointers.size > 1 && this.press) this.press.multi = true;
      else this.press = { x: event.clientX, y: event.clientY, time: performance.now(), multi: false };
    }, { signal });
    this.canvas.addEventListener('pointerup', event => {
      this.pointers.delete(event.pointerId);
      if (this.press && !this.press.multi && performance.now() - this.press.time < 450 && Math.hypot(event.clientX-this.press.x,event.clientY-this.press.y) < 6) {
        const rect = this.canvas.getBoundingClientRect();
        const pick = this.pipeline.pick((event.clientX-rect.left)/rect.width*2-1,1-(event.clientY-rect.top)/rect.height*2,this.camera.camera,this.clock.time,this.appearance);
        if (pick.structure === 'disk') { this.camera.focusDisk(pick.radius,pick.angle); this.ui.notice('靠近吸积盘 · 拖动即可接管镜头'); }
        else if (pick.structure === 'lensed-disk') { this.camera.goTo('edge'); this.ui.notice('观察盘面的引力透镜影像'); }
        else if (pick.structure === 'shadow') { this.camera.goTo('overview'); this.ui.notice('黑洞阴影 · 它大于事件视界'); }
      }
      if (!this.pointers.size) this.press = null;
    }, { signal });
    this.canvas.addEventListener('pointercancel', event => { this.pointers.delete(event.pointerId); this.press = null; }, { signal });
  }

  private visibilityChanged = () => {
    cancelAnimationFrame(this.raf);
    this.clock.setSuspended(document.hidden || this.contextLost);
    this.previousFrame = 0;
    this.quality.resetSampling();
    if (!document.hidden && !this.contextLost && !this.disposed) this.raf = requestAnimationFrame(this.frame);
  };

  private resize() {
    this.pendingResize = false;
    this.previousFrame = 0;
    this.quality.resetSampling();
    const width = Math.max(1,this.canvas.clientWidth), height = Math.max(1,this.canvas.clientHeight);
    this.camera.resize(width,height);
    this.pipeline.resize(width,height,this.quality.current,undefined,this.quality.renderPixelLimit);
  }

  private frame = (now: number) => {
    if (this.disposed || this.contextLost || document.hidden) return;
    if (this.pendingResize) this.resize();
    const dt = this.clock.tick(now);
    this.probe.tick(this.clock.paused ? 0 : dt * this.clock.speed);
    this.camera.update(dt,this.clock.paused);
    if (this.previousFrame) this.quality.sample(now-this.previousFrame,now);
    this.render();
    this.previousFrame = now;
    if (now-this.previousUI >= 500) { this.syncUI(); this.previousUI=now; }
    if (this.probe.enabled && now - this.previousProbeUI >= 100) {
      this.syncProbe();
      this.previousProbeUI = now;
    }
    this.raf=requestAnimationFrame(this.frame);
  };

  private render() {
    if (this.ready && !this.contextLost) this.pipeline.render(this.camera.camera, this.clock.time, this.appearance, null, this.probe);
  }

  private syncProbe() { this.ui.syncProbe(this.probe, this.clock.paused, this.clock.speed); }

  private async shareObservation() {
    const { radius, ...pose } = this.camera.pose();
    const link = observationURL(location.origin, {
      kind: 'black-hole', time: this.clock.time, playing: !this.clock.paused, speed: this.clock.speed,
      camera: { ...pose, zoom: radius / presetPose('overview', this.camera.camera.aspect).radius },
      cruise: this.camera.cruising, probe: this.probe.preset, probeEnabled: this.probe.enabled,
    });
    this.ui.closePanel();
    if (await copyObservationLink(link)) this.ui.notice('已复制观测链接 · 包含镜头、时间与探针预设。');
  }

  private togglePause() { this.clock.paused=!this.clock.paused; this.clock.resetDelta(); this.syncUI(); }

  private syncUI() {
    this.syncProbe();
    this.ui?.sync({ paused: this.clock.paused, cruise: this.camera.cruising, speed: this.clock.speed, view: this.camera.view,
      fps: this.quality.fps, quality: PROFILES[this.quality.current].label, qualityMode: this.quality.mode, distance: this.camera.camera.position.length(), time: this.clock.time });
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
      this.capture.download(options, specified ? undefined : this.probe);
      this.clock.resetDelta(); this.quality.resetSampling();
      this.ui.notice('画面已保存为 PNG。');
    } catch(error) { this.ui.notice(error instanceof Error ? error.message : '画面导出失败。'); }
    finally { this.capturing = false; if (!this.disposed) this.ui.capturing(false); }
  }

  private getState() {
    return { ready: this.ready, time: this.clock.time, paused: this.clock.paused, speed: this.clock.speed, suspended: this.clock.suspended,
      cruise: this.camera.cruising, view: this.camera.view, transitioning: this.camera.transitioning, camera: this.camera.pose(),
      position: this.camera.camera.position.toArray(), target: this.camera.controls.target.toArray(),
      quality: this.quality.current, qualityMode: this.quality.mode, fps: this.quality.fps, frameMs: this.quality.frameMs,
      qualityHistory: [...this.quality.history], appearance: { ...this.appearance },
      probe: { ...this.probe.current, enabled: this.probe.enabled, preset: this.probe.preset, phase: this.probe.phase }, ...this.pipeline.info() };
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
    for (const key of ['exposure','bloom','diskIntensity','stars'] as const) {
      const input = document.getElementById(key) as HTMLInputElement;
      const value = appearance?.[key];
      if (typeof value === 'number' && Number.isFinite(value)) {
        this.appearance[key] = Math.max(Number(input.min), Math.min(Number(input.max), value));
        input.value = String(this.appearance[key]);
        document.getElementById(`${key}-value`)!.textContent = this.appearance[key].toFixed(2);
      }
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
      setPaused: (paused: boolean) => { this.clock.paused=paused; this.clock.resetDelta(); this.syncUI(); },
      setQuality: (mode: QualityMode) => this.quality.setMode(mode),
      setView: (view: ViewName, immediate = false) => this.camera.goTo(view,immediate),
      toggleCruise: () => this.camera.toggleCruise(),
      renderAt: (options: CaptureOptions) => {
        const result=this.capture.renderAt(options);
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
      setQuality: (mode: QualityMode) => void;
      setView: (view: ViewName, immediate?: boolean) => void;
      toggleCruise: () => void;
      renderAt: (options: CaptureOptions) => ReturnType<CaptureController['renderAt']>;
      pick: (x: number,y: number) => ReturnType<RenderPipeline['pick']>;
      pickVacuum: (x: number,y: number) => ReturnType<RenderPipeline['pick']>;
      dispose: () => void;
    };
  }
}
