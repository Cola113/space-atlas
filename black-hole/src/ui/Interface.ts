import { createIcons, Aperture, ArrowDownToLine, ArrowLeft, Camera, Check, ChevronDown, CircleHelp, Compass, Expand, Focus, Gauge, Info, Link2, Minus, Orbit, Pause, Play, Plus, Rocket, RotateCcw, SlidersHorizontal, X } from 'lucide';
import { AU_KM, massUnits, SPIN_PRESETS, type MassScale, type kerrRadii } from '../simulation/kerr';
import type { Appearance } from '../simulation/model';
import type { QualityMode } from '../quality/Quality';
import type { ViewName } from '../camera/CameraRig';
import type { ProbeFlight, ProbePreset } from '../simulation/Probe';
import { EHT_REFERENCES, type AdvancedViewState, type DiskStructure, type ObservationMode, type ProbeClockMode, type ProbeViewMode } from '../simulation/advanced-views';
import { ProbePanel, probeContent } from './ProbePanel';
import { modelDialog } from './ScoutView';

const icons = { Aperture, ArrowDownToLine, ArrowLeft, Camera, Check, ChevronDown, CircleHelp, Compass, Expand, Focus, Gauge, Info, Link2, Minus, Orbit, Pause, Play, Plus, Rocket, RotateCcw, SlidersHorizontal, X };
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
  compareSpin: (active: boolean) => void;
  revealSector: () => void;
  clearSector: () => void;
  toggleEcho: () => void;
  capture: (specified: boolean) => void;
  share: () => void;
  mass: (scale: MassScale) => void;
  guides: (enabled: boolean) => void;
  skyMotion: (enabled: boolean) => void;
  observationMode: (mode: ObservationMode) => void;
  ehtPsf: (enabled: boolean) => void;
  ehtPolarization: (enabled: boolean) => void;
  diskStructure: (mode: DiskStructure) => void;
  probeView: (mode: ProbeViewMode) => void;
  probeClock: (mode: ProbeClockMode) => void;
  probeEnabled: (enabled: boolean, launch?: boolean) => void;
  probeRefresh: () => void;
  probeCollapsed: () => void;
  inspectScout: (open: boolean) => void;
  probeRun: () => void;
  probeReset: (preset?: ProbePreset) => void;
}

export interface UIState { paused: boolean; cruise: boolean; speed: number; view: string; fps: number; quality: string; qualityMode: QualityMode; distance: number; time: number; spin: number; mass: MassScale; guides: boolean; radii: ReturnType<typeof kerrRadii>; views: AdvancedViewState }

export class ObservatoryUI {
  private readonly root = document.querySelector<HTMLDivElement>('#interface')!;
  private readonly events = new AbortController();
  private activePanel: string | null = null;
  private noticeTimer = 0;
  private lastState = '';
  private readonly statusCache = new Map<string,string>();
  private readonly probe: ProbePanel;
  private comparing = false;
  private sourceLabel = '';
  private delayNote = '';

  constructor(private readonly actions: UIActions) {
    this.root.innerHTML = `
      <header class="topbar">
        <div id="scene-navigation"></div>
        <div class="top-actions">
          <button class="atlas-action" data-atlas-trigger="share-button" aria-label="复制观测链接" title="分享"></button>
          ${button('spin-button','gauge','自旋','aria-expanded="false" aria-controls="spin-panel"')}
          ${button('probe-button','rocket','飞船掉进黑洞会怎样？','aria-expanded="false" aria-controls="probe-panel"')}
          ${button('settings-button','sliders-horizontal','观测设置','aria-expanded="false" aria-controls="settings-panel"')}
        </div>
      </header>
      <div class="gesture-hint" id="gesture-hint"><span class="desktop-hint">拖动环绕 · 滚轮缩放 · </span>点一下亮弧，看光从哪里来</div>
      <section id="cockpit-hud" class="tool-strip cockpit-hud" aria-label="第一人称探针座舱遥测" hidden>
        <div class="cockpit-hud-text">
          <span class="cockpit-hud-tag">FIRST-PERSON PROBE</span>
          <span id="cockpit-hud-stats">r = 6.80 Rₛ · v = 0.00c · 阴影半角 15.0°</span>
        </div>
        <button type="button" id="exit-first-person" class="icon-button">${icon('x')}<span>退出第一人称</span></button>
      </section>
      <section id="sector-strip" class="tool-strip" aria-label="追溯盘面光源" hidden>
        <div id="sector-label" role="status"></div>
        <button id="echo-sector" class="icon-button" aria-pressed="false" title="按相对论光行时发射脉冲，对比主像与绕洞次级像的到达时间差">${icon('orbit')}<span id="sector-echo-text">光行时回声</span></button>
        <button id="reveal-sector" class="icon-button">${icon('aperture')}<span id="sector-action"></span></button>
        <button id="clear-sector" class="icon-button" aria-label="取消标记">${icon('x')}</button>
      </section>
      <section id="spin-panel" class="tool-strip" role="dialog" aria-label="对比黑洞自旋" hidden>
        <label for="quick-spin">自旋 <output id="quick-value">0.000</output></label>
        <input id="quick-spin" aria-label="黑洞自旋" type="range" min="0" max="0.998" step="0.001" value="0" />
        <button id="spin-compare" class="icon-button" aria-pressed="false">按住看高自旋</button>
        <button id="close-spin" class="icon-button" aria-label="结束对比">${icon('x')}</button>
      </section>
      <div id="spin-meter" class="tool-strip" hidden>自旋 <output id="meter-value">0.000</output><meter id="meter-bar" min="0" max=".998" value="0"></meter></div>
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
      ${modelDialog}
      <aside id="probe-panel" class="side-panel" role="dialog" aria-labelledby="probe-title" hidden>
        <div class="panel-header"><h1 id="probe-title">飞船掉进黑洞会怎样？</h1>
          ${button('hide-probe','minus','收起','title="收起面板，保留飞船"')}
          ${button('close-probe','x','关闭飞船实验','title="关闭飞船实验"')}</div>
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
          <div class="section-label">观测波段与盘体结构</div>
          <label class="select-row" for="obs-mode">观测波段<select id="obs-mode"><option value="optical">可见光热辐射（Page–Thorne）</option><option value="eht230">EHT 230 GHz 射电（1.3 mm）</option></select></label>
          <div id="eht-options" class="eht-options" hidden>
            <div class="eht-toggles">
              <button id="eht-psf" class="icon-button" type="button" aria-pressed="false">20 μas 射电模糊</button>
              <button id="eht-pol" class="icon-button" type="button" aria-pressed="false">磁场偏振流线</button>
            </div>
            <p id="eht-note" class="field-note">230 GHz（1.3 mm）同步辐射伪彩亮温标尺（非人眼色）；可叠加地球口径约 20 μas 复原波束与螺旋磁场 EVPA 偏振示意（未含完整 GRMHD 与平行输运）。</p>
          </div>
          <label class="select-row" for="disk-structure">盘体模型<select id="disk-structure"><option value="thin">经典薄盘（中平面近似）</option><option value="thick">体积厚盘与热冕（多层辐射传输）</option></select></label>
          <p class="field-note">厚盘采用解析张开标高 H(r) 与自吸收体积积分示意，并非三维 GRMHD 流体模拟。</p>
          <div class="section-label">画面</div>
          <label class="slider-label" for="exposure">曝光 <output id="exposure-value">1.15</output></label><input id="exposure" data-appearance="exposure" type="range" min="0.4" max="2.4" step="0.05" value="1.15" />
          <label class="slider-label" for="bloom">辉光 <output id="bloom-value">0.36</output></label><input id="bloom" data-appearance="bloom" type="range" min="0" max="0.7" step="0.01" value="0.36" />
          <label class="slider-label" for="diskIntensity">盘面亮度 <output id="diskIntensity-value">1.00</output></label><input id="diskIntensity" data-appearance="diskIntensity" type="range" min="0.3" max="2" step="0.05" value="1" />
          <label class="slider-label" for="stars">星光 <output id="stars-value">1.00</output></label><input id="stars" data-appearance="stars" type="range" min="0" max="2" step="0.05" value="1" />
          <label class="select-row" for="sky-motion">背景星空<select id="sky-motion"><option value="drift">远近漂移</option><option value="fixed">固定星空</option></select></label>
          <p class="field-note">星空漂移是加速示意，不改变黑洞的物理结构。</p>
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
          <h2>亮弧从哪里来？</h2><p>点一下盘面，青色会标出光线经过的区域。引力让我们能看见黑洞背后的盘面，有时同一处会出现多个像。标记固定在盘面坐标上，并不跟着气体转动。</p>
          <h2>为什么星光会变成弧？</h2><p>黑洞会弯曲远方传来的光。关掉巡游，留意蓝紫色星云里的亮星，向黑洞靠近的星像会被拉长。背景是合成星野，远近漂移经过加速，并非实测的恒星运动。</p>
          <h2>显示与物理标尺</h2><p>画面是理想度规模拟，不是实拍。有限厚度用局部半透层近似，亮斑按轨道角速度差拉伸、消散。温标、流动速度、亮度、辉光和合成星野为展示而调整，不是流体模拟。未计盘面阻力和光行时差。质量预设只换算单位。</p>
          <h2>EHT 射电、体积厚盘与第一人称视角</h2><p>EHT 230 GHz 模式使用琥珀色亮温伪彩（afmhot），地球基线约 20 μas 波束模糊用于对照 M87*（42 μas）与 Sgr A*（51.8 μas）实测环径，偏振流线（EVPA）由螺旋磁场投影示意。体积厚盘按解析标高 H(r) 分段积分致密核与热冕自吸收。第一人称视角在探针局部静止/ZAMO 标架内施加狭义相对论光行差与多普勒/引力频移；远方迟滞光行时模式基于乌龟坐标 r* 展现探针在视界外侧减速红移并渐暗冻结的视觉效应。</p>
          <div class="source-links"><span class="section-label">科学参考</span><a href="https://www.nasa.gov/universe/nasa-visualization-shows-a-black-holes-warped-world/" target="_blank" rel="noopener noreferrer">NASA · 黑洞的扭曲世界 ↗</a><a href="https://arxiv.org/abs/2010.08735" target="_blank" rel="noopener noreferrer">Bruneton (2020) · 非旋转黑洞实时渲染 ↗</a><a href="https://arxiv.org/abs/1910.02957" target="_blank" rel="noopener noreferrer">Narayan 等 (2019) · 黑洞阴影 ↗</a></div>
        </div>
      </aside>`;
    createIcons({ icons, attrs: { 'stroke-width': 1.55 } });
    this.probe = new ProbePanel(document.getElementById('probe-panel')!, actions.inspectScout, this.events.signal);
    const on = (id: string, callback: () => void) => document.getElementById(id)!.addEventListener('click', callback, { signal: this.events.signal });
    on('settings-button', () => this.togglePanel('settings'));
    on('science-button', () => this.togglePanel('science'));
    on('views-button', () => this.togglePanel('views'));
    on('probe-button', () => this.togglePanel('probe'));
    on('close-probe', () => this.closePanel());
    on('hide-probe', () => this.closePanel(true, true));
    on('reveal-sector', actions.revealSector);
    on('echo-sector', actions.toggleEcho);
    on('clear-sector', actions.clearSector);
    on('spin-button', () => this.togglePanel('spin'));
    on('close-spin', () => this.closePanel());
    on('probe-run', actions.probeRun);
    on('probe-data', () => { this.probe.toggleData(); actions.probeRefresh(); });
    on('probe-alternate', () => {
      const preset = document.querySelector<HTMLSelectElement>('#probe-preset')!.value;
      this.probe.toggleData(false);
      actions.probeReset(preset === 'isco' ? 'radial' : 'isco');
      actions.probeRun();
    });
    on('probe-reset', () => actions.probeReset());
    on('probe-view-distant', () => actions.probeView('distant'));
    on('probe-view-fp', () => actions.probeView('first-person'));
    on('exit-first-person', () => actions.probeView('distant'));
    on('probe-clock-proper', () => actions.probeClock('proper'));
    on('probe-clock-retarded', () => actions.probeClock('retarded'));
    on('share-button', actions.share);
    const obsMode = document.querySelector<HTMLSelectElement>('#obs-mode')!;
    obsMode.addEventListener('change', () => actions.observationMode(obsMode.value as ObservationMode), { signal: this.events.signal });
    const diskStructure = document.querySelector<HTMLSelectElement>('#disk-structure')!;
    diskStructure.addEventListener('change', () => actions.diskStructure(diskStructure.value as DiskStructure), { signal: this.events.signal });
    on('eht-psf', () => {
      const btn = document.getElementById('eht-psf')!;
      actions.ehtPsf(btn.getAttribute('aria-pressed') !== 'true');
    });
    on('eht-pol', () => {
      const btn = document.getElementById('eht-pol')!;
      actions.ehtPolarization(btn.getAttribute('aria-pressed') !== 'true');
    });
    const spin = document.querySelector<HTMLInputElement>('#spin')!;
    spin.addEventListener('input', () => actions.appearance('spin', spin.valueAsNumber), { signal: this.events.signal });
    this.bindSpinControls(spin);
    const preset = document.querySelector<HTMLSelectElement>('#spin-preset')!;
    preset.addEventListener('change', () => actions.appearance('spin', Number(preset.value)), { signal: this.events.signal });
    const sky = document.querySelector<HTMLSelectElement>('#sky-motion')!;
    sky.addEventListener('change', () => actions.skyMotion(sky.value==='drift'), { signal: this.events.signal });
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

  private bindSpinControls(spin: HTMLInputElement) {
    const options = { signal: this.events.signal };
    const quick = document.querySelector<HTMLInputElement>('#quick-spin')!;
    const compare = document.getElementById('spin-compare')!;
    quick.addEventListener('input', () => this.actions.appearance('spin', quick.valueAsNumber), options);
    compare.addEventListener('pointerdown', event => {
      if (!event.isPrimary || event.button !== 0) return;
      compare.setPointerCapture(event.pointerId);
      this.holdComparison(true);
    }, options);
    const release = () => this.holdComparison(false);
    for (const event of ['pointerup', 'pointercancel', 'lostpointercapture', 'blur']) compare.addEventListener(event, release, options);
    compare.addEventListener('contextmenu', event => event.preventDefault(), options);
    for (const type of ['keydown','keyup'] as const) compare.addEventListener(type, event => {
      if (event.code !== 'Space' && event.key !== 'Enter') return;
      event.preventDefault();
      this.holdComparison(type === 'keydown');
    }, options);
    // Preserve the native range thumb's geometry throughout a touch drag.
    // On a narrow screen temporarily show just the value in the dock area.
    const peek = (active: boolean) => {
      this.root.classList.toggle('spin-peek', active);
      document.getElementById('spin-meter')!.hidden = !active;
    };
    spin.addEventListener('pointerdown', event => {
      if (event.isPrimary && matchMedia('(max-width: 940px), (max-height: 540px)').matches) peek(true);
    }, options);
    const end = () => { peek(false); release(); };
    for (const event of ['pointerup','pointercancel']) window.addEventListener(event, () => peek(false), options);
    window.addEventListener('blur', end, options);
    document.addEventListener('visibilitychange', end, options);
  }

  private holdComparison(active: boolean) {
    if (this.comparing === active) return;
    this.comparing = active;
    document.getElementById('spin-compare')!.setAttribute('aria-pressed', String(active));
    this.actions.compareSpin(active);
    this.syncSpin(Number(document.querySelector<HTMLInputElement>('#quick-spin')!.value));
  }

  private syncSpin(spin: number) {
    const value = this.comparing ? (spin ? 0 : .94) : spin;
    this.setText('quick-value', value.toFixed(3));
    this.setText('meter-value', spin.toFixed(3));
    this.setText('spin-compare', this.comparing ? '松开还原' : spin ? '按住看无自旋' : '按住看高自旋');
    this.setText('metric-name', value ? 'KERR' : 'SCHWARZSCHILD');
    this.setText('spin-readout', `a* = ${value.toFixed(3)}`);
    document.querySelector<HTMLInputElement>('#quick-spin')!.value = String(spin);
    document.querySelector<HTMLMeterElement>('#meter-bar')!.value = spin;
  }

  get canSelect() { return !this.activePanel; }
  get probeInterval() { return this.activePanel === 'probe' && this.probe.showingStory ? 30 : 100; }

  markSector(fromAbove: boolean, far: boolean, secondary: boolean, delayNote = '', echo = false) {
    document.getElementById('sector-strip')!.hidden = false;
    document.getElementById('notice')!.hidden = true;
    this.root.classList.add('has-sector');
    this.sourceLabel = secondary ? '光线绕过了黑洞' : fromAbove ? '已标记这片盘面' :
      far ? '光来自黑洞后方的盘面' : '光来自面前的盘面';
    this.delayNote = delayNote;
    this.updateSectorEcho(delayNote, echo);
    this.sectorView(fromAbove, false);
  }

  updateSectorEcho(delayNote: string, echo: boolean) {
    this.delayNote = delayNote;
    const echoBtn = document.getElementById('echo-sector');
    if (echoBtn) {
      echoBtn.setAttribute('aria-pressed', String(echo));
      echoBtn.classList.toggle('active', echo);
      this.setText('sector-echo-text', echo ? '回声 · 开' : '光行时回声');
    }
    const labelEl = document.getElementById('sector-label');
    if (labelEl && !document.getElementById('sector-strip')!.hidden) {
      const base = labelEl.dataset.base || this.sourceLabel;
      this.setText('sector-label', delayNote ? `${base} · ${delayNote}` : base);
    }
  }

  sectorView(fromAbove: boolean, reversed: boolean) {
    const base = reversed ? '青色是同一片盘面' : this.sourceLabel;
    const labelEl = document.getElementById('sector-label');
    if (labelEl) labelEl.dataset.base = base;
    this.setText('sector-label', this.delayNote ? `${base} · ${this.delayNote}` : base);
    this.setText('sector-action', reversed ? '回到原处' : fromAbove ? '侧看亮弧' : '俯看盘面');
  }

  hideSector() {
    document.getElementById('sector-strip')!.hidden = true;
    this.root.classList.remove('has-sector');
  }

  private keyDown = (event: KeyboardEvent) => {
    if (document.querySelector('dialog[open]')) return;
    const key = event.key.toLowerCase();
    if (key === 'escape' && this.activePanel) { event.preventDefault(); this.closePanel(); return; }
    if (key === 'escape' && this.root.classList.contains('has-sector')) { this.actions.clearSector(); return; }
    // Handle panel navigation before filtering form controls: Escape and Tab
    // must still work while a slider, select, or capture time has focus.
    if (key === 'tab' && this.activePanel) {
      const panel = document.getElementById(`${this.activePanel}-panel`)!;
      const focusable = Array.from(panel.querySelectorAll<HTMLElement>('button:not(:disabled),a,input:not(:disabled),select:not(:disabled)')).filter(el => el.getClientRects().length > 0);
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
      this.actions.clearSector();
      document.getElementById('gesture-hint')!.classList.add('dismissed');
      document.getElementById('notice')!.hidden = true;
      this.activePanel = name;
      const panel = document.getElementById(`${name}-panel`)!;
      panel.hidden = false;
      document.querySelector<HTMLElement>('.zoom-control')!.hidden = true;
      document.getElementById(`${name}-button`)!.setAttribute('aria-expanded','true');
      if (name === 'probe') {
        this.root.classList.add('has-probe');
        this.probe.toggleData(false);
        this.actions.probeEnabled(true, focus);
      }
      if (name === 'spin') this.root.classList.add('has-spin');
      if (focus) panel.querySelector<HTMLElement>(name === 'spin' ? '#quick-spin' : name === 'probe' ? '#close-probe' : 'button')?.focus();
    }
  }

  closePanel(focus = true, keepProbe = false) {
    if (!this.activePanel) return;
    const name = this.activePanel;
    document.getElementById(`${name}-panel`)!.hidden = true;
    const button = document.getElementById(`${name}-button`)!;
    button.setAttribute('aria-expanded', 'false');
    this.activePanel = null;
    if (name === 'spin') { this.holdComparison(false); this.root.classList.remove('has-spin'); }
    if (name === 'settings') {
      this.root.classList.remove('spin-peek');
      document.getElementById('spin-meter')!.hidden = true;
    }
    if (name === 'probe') {
      this.root.classList.remove('has-probe');
      if (keepProbe) this.actions.probeCollapsed();
      else this.actions.probeEnabled(false);
    }
    document.querySelector<HTMLElement>('.zoom-control')!.hidden = false;
    if (focus && name === 'science') {
      this.togglePanel('settings');
      document.getElementById('science-button')!.focus();
    } else if (focus) button.focus();
  }

  syncProbe(probe: ProbeFlight, clockPaused: boolean, speed: number, mass: MassScale) {
    const active = probe.enabled && this.activePanel !== 'probe';
    const button = document.getElementById('probe-button')!;
    button.classList.toggle('probe-visible', active);
    button.setAttribute('aria-label', active ? '飞船已显示，展开控制' : '飞船掉进黑洞会怎样？');
    if (this.activePanel === 'probe') this.probe.sync(probe, clockPaused, speed, mass);
  }

  syncCockpitHud(active: boolean, stats?: { radiusRs: number; beta: number; shadowHalfDeg: number; arrived: boolean; clockMode: ProbeClockMode }) {
    const hud = document.getElementById('cockpit-hud');
    if (!hud) return;
    hud.hidden = !active;
    this.root.classList.toggle('in-cockpit', active);
    if (active && stats) {
      const note = stats.arrived
        ? `探针已抵事件视界 · 定格于外侧临界态 · v = ${(stats.beta * 100).toFixed(1)}%c`
        : `r = ${stats.radiusRs.toFixed(2)} Rₛ · 局域速度 ${(stats.beta * 100).toFixed(1)}%c · 阴影半角 ${stats.shadowHalfDeg.toFixed(1)}° · 拖动环顾`;
      this.setText('cockpit-hud-stats', note);
    }
  }

  sync(state: UIState) {
    const spin = state.spin.toFixed(3);
    this.setText('spin-value', spin);
    this.syncSpin(state.spin);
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
    document.querySelector<HTMLSelectElement>('#obs-mode')!.value = state.views.observationMode;
    document.querySelector<HTMLSelectElement>('#disk-structure')!.value = state.views.diskStructure;
    const isEht = state.views.observationMode === 'eht230';
    document.getElementById('eht-options')!.hidden = !isEht;
    document.getElementById('eht-psf')!.setAttribute('aria-pressed', String(state.views.ehtPsf));
    document.getElementById('eht-pol')!.setAttribute('aria-pressed', String(state.views.ehtPolarization));
    if (isEht) {
      const ref = state.mass === 'sgr' ? EHT_REFERENCES.sgr : EHT_REFERENCES.m87;
      this.setText('eht-note', `230 GHz（1.3 mm）亮温伪彩（非人眼色）· 参考 ${ref.name} 环径 ${ref.ringDiameterUas} μas / 地球基线波束 ${ref.beamFwhmUas} μas（${ref.publication}）。偏振流线为螺旋磁场几何投影示意。`);
    }
    document.getElementById('probe-view-distant')?.setAttribute('aria-pressed', String(state.views.probeView === 'distant'));
    document.getElementById('probe-view-fp')?.setAttribute('aria-pressed', String(state.views.probeView === 'first-person'));
    document.getElementById('probe-clock-proper')?.setAttribute('aria-pressed', String(state.views.probeClock === 'proper'));
    document.getElementById('probe-clock-retarded')?.setAttribute('aria-pressed', String(state.views.probeClock === 'retarded'));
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
