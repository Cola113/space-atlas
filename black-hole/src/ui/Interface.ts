import { createIcons, Aperture, ArrowDownToLine, ArrowLeft, Camera, Check, ChevronDown, CircleHelp, Compass, Expand, Focus, Gauge, Info, Link2, Minus, Orbit, Pause, Play, Plus, RotateCcw, SlidersHorizontal, X } from 'lucide';
import { AU_KM, massUnits, SPIN_PRESETS, type MassScale, type kerrRadii } from '../simulation/kerr';
import type { Appearance } from '../simulation/model';
import type { QualityMode } from '../quality/Quality';
import type { ViewName } from '../camera/CameraRig';
import type { ProbeFlight, ProbePreset } from '../simulation/Probe';
import { ProbePanel, probeContent } from './ProbePanel';

const icons = { Aperture, ArrowDownToLine, ArrowLeft, Camera, Check, ChevronDown, CircleHelp, Compass, Expand, Focus, Gauge, Info, Link2, Minus, Orbit, Pause, Play, Plus, RotateCcw, SlidersHorizontal, X };
const icon = (name: string) => `<i data-lucide="${name}" aria-hidden="true"></i>`;
const button = (id: string, glyph: string, label: string, extra = '') => `<button id="${id}" class="icon-button" aria-label="${label}" ${extra}>${icon(glyph)}<span>${label}</span></button>`;

export interface UIActions {
  view: (view: ViewName) => void;
  pause: () => void;
  cruise: () => void;
  zoom: (factor: number) => void;
  speed: (speed: number) => void;
  quality: (quality: QualityMode) => void;
  appearance: (key: keyof Appearance, value: number) => void;
  capture: (specified: boolean) => void;
  share: () => void;
  mass: (scale: MassScale) => void;
  guides: (enabled: boolean) => void;
  probeEnabled: (enabled: boolean) => void;
  probeRun: () => void;
  probeReset: (preset?: ProbePreset) => void;
}

export interface UIState { paused: boolean; cruise: boolean; speed: number; view: string; fps: number; quality: string; qualityMode: QualityMode; distance: number; time: number; spin: number; mass: MassScale; guides: boolean; radii: ReturnType<typeof kerrRadii> }

export class ObservatoryUI {
  private readonly root = document.querySelector<HTMLDivElement>('#interface')!;
  private readonly events = new AbortController();
  private activePanel: string | null = null;
  private noticeTimer = 0;
  private lastState = '';
  private readonly statusCache = new Map<string,string>();
  private readonly probe: ProbePanel;

  constructor(private readonly actions: UIActions) {
    this.root.innerHTML = `
      <header class="topbar">
        <div id="scene-navigation"></div>
        <div class="top-actions">
          ${button('probe-button','orbit','自由落体探针','aria-expanded="false" aria-controls="probe-panel"')}
          ${button('settings-button','sliders-horizontal','观测设置','aria-expanded="false" aria-controls="settings-panel"')}
        </div>
      </header>
      <div class="observation-index"><span class="live-dot"></span><span>OBSERVATION 001</span></div>
      <div class="gesture-hint" id="gesture-hint"><span class="desktop-hint">拖动环绕 · 滚轮靠近 · 点击亮弧探索</span><span class="mobile-hint">单指环绕 · 双指靠近 · 轻触亮弧</span></div>
      <nav class="dock" aria-label="观测工具栏">
        ${button('home-button','rotate-ccw','返回全景')}
        <button id="views-button" class="view-button" aria-label="观察视角：整体" aria-expanded="false" aria-controls="views-panel">${icon('aperture')}<span id="view-name">视角 · 整体</span>${icon('chevron-down')}</button>
        ${button('cruise-button','orbit','巡游 · 关','aria-pressed="false"')}
        ${button('pause-button','pause','暂停时间','aria-pressed="false"')}
        <button id="speed-button" class="speed-button" aria-label="时间倍速，当前 1 倍">1×</button>
        ${button('capture-button','camera','保存画面')}
      </nav>
      <div class="zoom-control" role="group" aria-label="缩放控制">${button('zoom-in','plus','靠近')}${button('zoom-out','minus','远离')}</div>
      <footer class="readout"><div><span id="metric-name" class="readout-title">SCHWARZSCHILD</span><span id="spin-readout" class="readout-sub">a* = 0</span></div><div class="live-status"><span class="live-dot"></span><span id="live-text">观测进行中</span></div></footer>
      <section id="views-panel" class="views-popover" role="dialog" aria-labelledby="views-title" hidden>
        <div class="panel-header"><h1 id="views-title">观察视角</h1>${button('close-views','x','关闭视角')}</div>
        <div class="view-options">
        <button data-view="overview"><span class="view-number">01</span><div>整体<span>阴影与引力透镜</span></div>${icon('focus')}</button>
        <button data-view="edge"><span class="view-number">02</span><div>侧面<span>光线绕过黑洞</span></div>${icon('aperture')}</button>
        <button data-view="disk"><span class="view-number">03</span><div>吸积盘细节<span>靠近流动的物质</span></div>${icon('orbit')}</button>
        <button data-view="top"><span class="view-number">04</span><div>俯瞰<span>旋转中的盘面</span></div>${icon('compass')}</button>
        </div>
      </section>
      <aside id="probe-panel" class="side-panel" role="dialog" aria-labelledby="probe-title" hidden>
        <div class="panel-header"><h1 id="probe-title">自由落体探针</h1>${button('close-probe','x','关闭探针')}</div>
        <div class="panel-content">${probeContent}</div>
      </aside>
      <aside id="settings-panel" class="side-panel" role="dialog" aria-labelledby="settings-title" hidden>
        <div class="panel-header"><div><span class="eyebrow">OBSERVATION CONTROLS</span><h1 id="settings-title">调节观测</h1></div>${button('close-settings','x','关闭观测设置')}</div>
        <div class="panel-content">
          ${button('share-button','link-2','复制观测链接')}
          <div class="section-label">时空与标尺</div>
          <label class="select-row" for="spin-preset">自旋预设<select id="spin-preset">${SPIN_PRESETS.map(([a, label]) => `<option value="${a}">${label} · ${a}</option>`).join('')}<option value="custom" disabled>自定义</option></select></label>
          <label class="slider-label" for="spin">无量纲自旋 a* <output id="spin-value">0.000</output></label>
          <input id="spin" type="range" min="0" max="0.998" step="0.001" value="0" />
          <label class="select-row" for="mass-scale">质量标尺<select id="mass-scale"><option value="geometric">无量纲</option><option value="stellar">恒星级 · 10 M☉</option><option value="sgr">人马座 A* · 430 万 M☉</option><option value="m87">M87* · 65 亿 M☉</option></select></label>
          <p id="mass-readout" class="field-note mass-readout"></p>
          <button id="science-guides" class="icon-button" type="button" aria-pressed="false">科学参考标尺</button>
          <div class="section-label">画面</div>
          <label class="slider-label" for="exposure">曝光 <output id="exposure-value">1.15</output></label><input id="exposure" data-appearance="exposure" type="range" min="0.4" max="2.4" step="0.05" value="1.15" />
          <label class="slider-label" for="bloom">辉光 <output id="bloom-value">0.28</output></label><input id="bloom" data-appearance="bloom" type="range" min="0" max="0.7" step="0.01" value="0.28" />
          <label class="slider-label" for="diskIntensity">盘面亮度 <output id="diskIntensity-value">1.00</output></label><input id="diskIntensity" data-appearance="diskIntensity" type="range" min="0.3" max="2" step="0.05" value="1" />
          <label class="slider-label" for="stars">星光 <output id="stars-value">1.00</output></label><input id="stars" data-appearance="stars" type="range" min="0" max="2" step="0.05" value="1" />
          <p class="field-note">这些控制调节显示效果，不改变黑洞的物理结构。</p>
          <div class="section-label">画质与运行</div>
          <label class="select-row" for="quality">画质<select id="quality"><option value="auto">自动适配</option><option value="low">节能</option><option value="medium">均衡</option><option value="high">精细</option><option value="ultra">极致</option></select></label>
          <div class="metrics"><div><span id="fps-value">—</span><small>帧 / 秒</small></div><div><span id="distance-value">27.0</span><small>距离 / Rₛ</small></div><div><span id="quality-value">精细</span><small>当前画质</small></div></div>
          <div class="section-label">影像记录</div>
          <label class="select-row" for="capture-format">画幅<select id="capture-format"><option value="1920x1080">横屏 · 1920 × 1080</option><option value="1080x1920">竖屏 · 1080 × 1920</option></select></label>
          <label class="select-row" for="capture-time">指定时刻 / 秒<input id="capture-time" type="number" min="0" max="1000000000000" step="0.1" value="24" /></label>
          <button id="render-frame" class="primary-button">${icon('arrow-down-to-line')}导出该时刻的全景</button>
          <p id="settings-notice" role="status" aria-live="polite" hidden></p>
          <p class="field-note">使用固定全景与精细画质。相同时刻可重复生成，适合逐帧制作影片。</p>
          <div class="section-label">操作</div>
          <p class="shortcut-note"><kbd>空格</kbd> 暂停 / 恢复　<kbd>1–4</kbd> 视角<br><kbd>C</kbd> 巡游　<kbd>R</kbd> 全景　<kbd>＋ / −</kbd> 缩放</p>
          <div class="settings-actions">
            ${button('fullscreen-button','expand','全屏 · 关','aria-pressed="false"')}
            ${button('science-button','info','科学说明','aria-expanded="false" aria-controls="science-panel"')}
          </div>
        </div>
      </aside>
      <aside id="science-panel" class="side-panel science-panel" role="dialog" aria-labelledby="science-title" hidden>
        <div class="panel-header"><div><span class="eyebrow">BEYOND THE VISIBLE</span><h1 id="science-title">看见不可见</h1></div>${button('close-science','x','关闭科学说明')}</div>
        <div class="panel-content">
          <p class="science-lead">你看见的黑暗，<br>比事件视界更大。</p>
          <p>自旋为零时是 Schwarzschild 度规，自旋非零时是 Kerr 度规。高自旋预设用来演示旋转造成的不对称与参考系拖拽。</p>
          <div class="science-values"><div><b id="science-horizon">1</b><span>事件视界 / Rₛ</span></div><div><b id="science-prograde">1.5</b><span>顺行光子轨道 / Rₛ</span></div><div><b id="science-isco">3</b><span>顺行 ISCO / Rₛ</span></div></div>
          <h2>阴影与观察者</h2><p>Rₛ = 2GM/c²。光线在观察者局部正交标架中发出，Kerr 采用零角动量观察者 ZAMO。该观察者相对于远方坐标随局部时空旋转。细临界轮廓是真空捕获边界，发光盘可覆盖部分阴影。</p>
          <h2>吸积盘与光子环</h2><p>四阶 Runge–Kutta 沿弯曲光线寻找盘面交点。圆轨道频移来自光子与局部四速度的内积，亮度按 g⁴ 变换。零扭矩温度曲线采用 Page–Thorne 辐射通量，色度由 Planck 光谱经 CIE 近似计算。</p>
          <h2>显示与物理标尺</h2><p>有限厚度采用局部半透层近似。温度归一化、丝状流、亮度和合成银河编码用于展示。探针未计盘面阻力和光行时差，高阶信标取有限交点。质量预设只换算单位，画面为理想度规模拟。</p>
          <div class="source-links"><span class="section-label">科学参考</span><a href="https://www.nasa.gov/universe/nasa-visualization-shows-a-black-holes-warped-world/" target="_blank" rel="noopener noreferrer">NASA · 黑洞的扭曲世界 ↗</a><a href="https://arxiv.org/abs/2010.08735" target="_blank" rel="noopener noreferrer">Bruneton (2020) · 非旋转黑洞实时渲染 ↗</a><a href="https://arxiv.org/abs/1910.02957" target="_blank" rel="noopener noreferrer">Narayan 等 (2019) · 黑洞阴影 ↗</a></div>
        </div>
      </aside>`;
    createIcons({ icons, attrs: { 'stroke-width': 1.55 } });
    this.probe = new ProbePanel(document.getElementById('probe-panel')!);
    const on = (id: string, callback: () => void) => document.getElementById(id)!.addEventListener('click', callback, { signal: this.events.signal });
    on('settings-button', () => this.togglePanel('settings'));
    on('science-button', () => this.togglePanel('science'));
    on('views-button', () => this.togglePanel('views'));
    on('probe-button', () => this.togglePanel('probe'));
    on('close-probe', () => this.closePanel());
    on('probe-run', actions.probeRun);
    on('probe-reset', () => actions.probeReset());
    on('share-button', actions.share);
    const spin = document.querySelector<HTMLInputElement>('#spin')!;
    spin.addEventListener('input', () => actions.appearance('spin', spin.valueAsNumber), { signal: this.events.signal });
    const preset = document.querySelector<HTMLSelectElement>('#spin-preset')!;
    preset.addEventListener('change', () => actions.appearance('spin', Number(preset.value)), { signal: this.events.signal });
    const scale = document.querySelector<HTMLSelectElement>('#mass-scale')!;
    scale.addEventListener('change', () => actions.mass(scale.value as MassScale), { signal: this.events.signal });
    on('science-guides', () => {
      const button = document.getElementById('science-guides')!;
      const enabled = button.getAttribute('aria-pressed') !== 'true';
      button.setAttribute('aria-pressed', String(enabled));
      actions.guides(enabled);
    });
    document.querySelector<HTMLSelectElement>('#probe-preset')!.addEventListener('change', event => {
      actions.probeReset((event.target as HTMLSelectElement).value as ProbePreset);
    }, { signal: this.events.signal });
    on('close-settings', () => this.closePanel()); on('close-science', () => this.closePanel()); on('close-views', () => this.closePanel());
    on('home-button', () => actions.view('overview'));
    on('cruise-button', actions.cruise); on('pause-button', actions.pause);
    on('zoom-in', () => actions.zoom(0.82)); on('zoom-out', () => actions.zoom(1.22));
    on('capture-button', () => actions.capture(false)); on('render-frame', () => actions.capture(true));
    const nextSpeed = () => {
      const button = document.getElementById('speed-button')!;
      const current = Number(button.dataset.speed);
      const speeds = [0.25,0.5,1,2,4];
      actions.speed(speeds[(speeds.indexOf(current)+1)%speeds.length]);
    };
    on('speed-button', nextSpeed);
    on('probe-speed', nextSpeed);
    on('fullscreen-button', () => {
      const promise = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.();
      if (promise) promise.catch(() => this.notice('此浏览器不支持切换全屏。'));
      else this.notice('此浏览器可通过“添加到主屏幕”获得全屏体验。');
    });
    const syncFullscreen = () => {
      const element = document.getElementById('fullscreen-button')!, active = Boolean(document.fullscreenElement);
      element.setAttribute('aria-pressed', String(active));
      element.setAttribute('aria-label', active ? '退出全屏' : '进入全屏');
      element.querySelector('span')!.textContent = `全屏 · ${active ? '开' : '关'}`;
    };
    document.addEventListener('fullscreenchange', syncFullscreen, { signal: this.events.signal });
    syncFullscreen();
    this.root.querySelectorAll<HTMLButtonElement>('[data-view]').forEach(button => button.addEventListener('click', () => { actions.view(button.dataset.view as ViewName); this.closePanel(); }, { signal: this.events.signal }));
    this.root.querySelectorAll<HTMLInputElement>('[data-appearance]').forEach(input => input.addEventListener('input', () => {
      const key = input.dataset.appearance as keyof Appearance;
      actions.appearance(key, Number(input.value));
      document.getElementById(`${key}-value`)!.textContent = Number(input.value).toFixed(2);
    }, { signal: this.events.signal }));
    document.querySelector<HTMLSelectElement>('#quality')!.addEventListener('change', event => actions.quality((event.target as HTMLSelectElement).value as QualityMode), { signal: this.events.signal });
    document.addEventListener('keydown', this.keyDown, { signal: this.events.signal });
    document.addEventListener('pointerdown', event => {
      if (this.activePanel === 'views' && !(event.target as Element).closest('#views-panel,#views-button')) this.closePanel(false);
    }, { signal: this.events.signal });
    document.querySelector('#universe')!.addEventListener('pointerdown', () => document.getElementById('gesture-hint')!.classList.add('dismissed'), { signal: this.events.signal });
  }

  private keyDown = (event: KeyboardEvent) => {
    const key = event.key.toLowerCase();
    if (key === 'escape' && this.activePanel) { event.preventDefault(); this.closePanel(); return; }
    // Handle panel navigation before filtering form controls: Escape and Tab
    // must still work while a slider, select, or capture time has focus.
    if (key === 'tab' && this.activePanel) {
      const panel = document.getElementById(`${this.activePanel}-panel`)!;
      const focusable = Array.from(panel.querySelectorAll<HTMLElement>('button:not(:disabled),a,input:not(:disabled),select:not(:disabled)'));
      const first = focusable[0], last = focusable[focusable.length-1];
      if (event.shiftKey && document.activeElement === first) { last.focus(); event.preventDefault(); }
      else if (!event.shiftKey && document.activeElement === last) { first.focus(); event.preventDefault(); }
      return;
    }
    if (this.activePanel || (event.target as HTMLElement).closest('input,select,textarea,button,a') || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.code === 'Space' && !(event.target as HTMLElement).closest('button')) { event.preventDefault(); this.actions.pause(); }
    if (key === 'c') this.actions.cruise();
    if (key === 'r') this.actions.view('overview');
    if (['1','2','3','4'].includes(key)) this.actions.view((['overview','edge','disk','top'] as const)[Number(key)-1]);
    if (key === '+' || key === '=') this.actions.zoom(0.82);
    if (key === '-') this.actions.zoom(1.22);
  };

  togglePanel(name: string, focus = true) {
    const open = this.activePanel !== name;
    this.closePanel(false, open);
    if (open) {
      document.getElementById('notice')!.hidden = true;
      this.activePanel = name;
      const panel = document.getElementById(`${name}-panel`)!;
      panel.hidden = false;
      document.querySelector<HTMLElement>('.zoom-control')!.hidden = true;
      document.getElementById(`${name}-button`)!.setAttribute('aria-expanded','true');
      if (name === 'probe') this.actions.probeEnabled(true);
      if (focus) panel.querySelector<HTMLElement>('button')?.focus();
    }
  }

  closePanel(focus = true, keepProbe = false) {
    if (!this.activePanel) return;
    const name = this.activePanel;
    document.getElementById(`${name}-panel`)!.hidden = true;
    const button = document.getElementById(`${name}-button`)!;
    button.setAttribute('aria-expanded', 'false');
    this.activePanel = null;
    if (name === 'probe' && !keepProbe) this.actions.probeEnabled(false);
    document.querySelector<HTMLElement>('.zoom-control')!.hidden = false;
    if (focus && name === 'science') {
      this.togglePanel('settings');
      document.getElementById('science-button')!.focus();
    } else if (focus) button.focus();
  }

  syncProbe(probe: ProbeFlight, clockPaused: boolean, speed: number, mass: MassScale) {
    if (this.activePanel === 'probe') this.probe.sync(probe, clockPaused, speed, mass);
  }

  sync(state: UIState) {
    const spin = state.spin.toFixed(3);
    this.setText('spin-value', spin);
    this.setText('metric-name', state.spin ? 'KERR' : 'SCHWARZSCHILD');
    this.setText('spin-readout', `a* = ${spin}`);
    this.setText('science-horizon', state.radii.horizon.toFixed(3));
    this.setText('science-prograde', state.radii.prograde.toFixed(3));
    this.setText('science-isco', state.radii.isco.toFixed(3));
    const unit = massUnits(state.mass);
    const radius = (factor: number) => {
      const km = unit.km * factor;
      return km >= AU_KM / 10 ? `${(km / AU_KM).toPrecision(4)} AU` : `${km.toPrecision(4)} km`;
    };
    this.setText('mass-readout', state.mass === 'geometric' ?
      `视界 ${state.radii.horizon.toFixed(3)} Rₛ · ISCO ${state.radii.isco.toFixed(3)} Rₛ` :
      `Rₛ ${radius(1)} · 视界 ${radius(state.radii.horizon)} · ISCO ${radius(state.radii.isco)}`);
    document.querySelector<HTMLInputElement>('#spin')!.value = String(state.spin);
    document.querySelector<HTMLSelectElement>('#spin-preset')!.value = SPIN_PRESETS.some(([a]) => a === state.spin) ? String(state.spin) : 'custom';
    document.querySelector<HTMLSelectElement>('#mass-scale')!.value = state.mass;
    document.getElementById('science-guides')!.setAttribute('aria-pressed', String(state.guides));
    const signature = `${state.paused}/${state.cruise}/${state.speed}/${state.view}`;
    if (signature !== this.lastState) {
      this.lastState = signature;
      const pause = document.getElementById('pause-button')!;
      pause.innerHTML = icon(state.paused ? 'play' : 'pause') + `<span>${state.paused ? '恢复时间' : '暂停时间'}</span>`;
      pause.setAttribute('aria-label',state.paused ? '恢复时间' : '暂停时间');
      pause.dataset.tip = state.paused ? '恢复时间' : '暂停时间';
      pause.setAttribute('aria-pressed',String(state.paused));
      document.getElementById('cruise-button')!.setAttribute('aria-pressed',String(state.cruise));
      document.getElementById('cruise-button')!.setAttribute('aria-label',`自动巡游：${state.cruise ? '开' : '关'}`);
      document.querySelector('#cruise-button span')!.textContent = `巡游 · ${state.cruise ? '开' : '关'}`;
      document.getElementById('speed-button')!.textContent = `时间 ${state.speed}×`;
      document.getElementById('speed-button')!.dataset.speed = String(state.speed);
      document.getElementById('speed-button')!.setAttribute('aria-label',`时间倍速，当前 ${state.speed} 倍`);
      const view = ({overview:'整体',edge:'侧面',disk:'盘面',top:'俯瞰',free:'自由'} as Record<string,string>)[state.view];
      document.getElementById('view-name')!.textContent = `视角 · ${view}`;
      document.getElementById('views-button')!.setAttribute('aria-label',`观察视角：${view}`);
      this.root.querySelectorAll<HTMLButtonElement>('[data-view]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.view === state.view)));
      document.getElementById('live-text')!.textContent = state.paused ? '时间已暂停' : state.cruise ? '自动巡游中' : '观测进行中';
      document.querySelector('.live-status')!.classList.toggle('paused',state.paused);
      createIcons({ icons, attrs: { 'stroke-width': 1.55 } });
    }
    if (this.activePanel === 'settings') {
      this.setText('fps-value',state.fps.toFixed(0));
      this.setText('distance-value',state.distance.toFixed(1));
      this.setText('quality-value',(state.qualityMode === 'auto' ? '自动 · ' : '') + state.quality);
    }
    document.querySelector<HTMLSelectElement>('#quality')!.value = state.qualityMode;
  }

  private setText(id: string, text: string) {
    if (this.statusCache.get(id) === text) return;
    this.statusCache.set(id,text); document.getElementById(id)!.textContent = text;
  }

  notice(message: string) {
    if (this.activePanel === 'settings') {
      const feedback = document.getElementById('settings-notice')!;
      feedback.textContent = message; feedback.hidden = false;
      document.getElementById('notice')!.hidden = true;
      if (!document.activeElement?.matches('input')) feedback.scrollIntoView({block:'nearest'});
      return;
    }
    const notice = document.getElementById('notice')!;
    notice.textContent = message; notice.hidden = false;
    clearTimeout(this.noticeTimer);
    this.noticeTimer = window.setTimeout(() => { notice.hidden = true; }, 3200);
  }

  captureSettings() {
    const [width,height] = document.querySelector<HTMLSelectElement>('#capture-format')!.value.split('x').map(Number);
    const input = document.querySelector<HTMLInputElement>('#capture-time')!;
    const time = input.valueAsNumber;
    if (!Number.isFinite(time) || time < 0 || time > 1e12) {
      input.focus();
      throw new RangeError('请输入 0 至 1000000000000 秒之间的时刻。');
    }
    return { width,height,time };
  }

  capturing(active: boolean) {
    for (const id of ['capture-button','render-frame']) {
      const button = document.getElementById(id) as HTMLButtonElement;
      button.disabled = active;
      button.setAttribute('aria-busy',String(active));
    }
  }

  dispose() { this.events.abort(); clearTimeout(this.noticeTimer); this.root.innerHTML = ''; }
}
