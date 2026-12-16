import { ScoutView } from './ScoutView';
import { drawFlight } from './FlightDiagram';
import { massUnits, type MassScale } from '../simulation/kerr';
import { formatRelativisticDelay, probeRetardedLightDelayRs } from '../simulation/light-echo';
import { MODEL } from '../simulation/model';
import { PROBE_PRESETS, type ProbeFlight, type ProbeReading, type ProbeZone } from '../simulation/Probe';

const radiusY = (radius: number, horizon = MODEL.horizon as number) => 140 - (radius - horizon) * 116 / (7.25 - horizon);
const dilationY = (dilation: number) => 140 - Math.min(7, Math.log10(dilation)) * 16.5;
const zones: Record<ProbeZone, string> = {
  outer: '外盘区域', isco: '已穿越 ISCO', photon: '已进入顺行光子轨道以内',
  freeze: '远方视角 · 信号近乎冻结', horizon: '探针固有时 · 已抵达视界', circular: '维持 ISCO 圆轨',
};

export const probeContent = `
  <section id="probe-story">
    <button type="button" id="probe-inspect" class="probe-window" aria-haspopup="dialog" aria-controls="scout-view" aria-label="放大查看飞船三维模型">
      <canvas id="probe-diagram" width="680" height="272" aria-hidden="true"></canvas>
      <span id="probe-caption">飞船放大示意</span><span id="probe-boundary">黑洞边界</span>
      <span class="probe-enlarge"><i data-lucide="expand" aria-hidden="true"></i>看模型</span>
    </button>
    <div class="probe-answer">
      <div class="probe-receiver" aria-hidden="true"><i id="probe-lamp"></i>远处看</div>
      <p id="probe-result" role="status"></p>
    </div>
  </section>
  <div class="probe-actions">
    <button id="probe-run" class="primary-button">让飞船出发</button>
    <button id="probe-alternate" class="icon-button">换成绕着飞</button>
    <button id="probe-reset" class="icon-button" aria-label="重置探针">重置</button>
    <button id="probe-data" class="icon-button" aria-controls="probe-inspector" aria-expanded="false">看数据</button>
  </div>
  <div class="probe-mode-rows">
    <div class="probe-mode-group" role="group" aria-label="观察视角">
      <span class="probe-mode-label">视角</span>
      <button type="button" id="probe-view-distant" class="probe-pill" aria-pressed="true">远方观测</button>
      <button type="button" id="probe-view-fp" class="probe-pill" aria-pressed="false">第一人称</button>
    </div>
    <div class="probe-mode-group" role="group" aria-label="主视图时间基准">
      <span class="probe-mode-label">时钟</span>
      <button type="button" id="probe-clock-proper" class="probe-pill" aria-pressed="true">固有时 τ</button>
      <button type="button" id="probe-clock-retarded" class="probe-pill" aria-pressed="false">远方迟滞时</button>
    </div>
  </div>
  <p class="probe-guide">视角决定从哪里看，时钟决定按哪一方的时间演示。巡游只移动镜头。</p>
  <section id="probe-inspector" hidden>
  <div class="probe-controls">
    <select aria-label="轨道预设" id="probe-preset">${Object.entries(PROBE_PRESETS).map(([id, preset]) => `<option value="${id}">${preset.label}</option>`).join('')}</select>
    <button id="probe-speed" class="speed-button" aria-label="时间倍速，当前 1 倍">1×</button>
  </div>
  <p class="probe-status"><span class="live-dot" aria-hidden="true"></span><span id="probe-zone" role="status">等待释放</span></p>
  <dl class="probe-readings">
    <div><dt>探针固有时 τ</dt><dd id="probe-tau">0.000</dd></div>
    <div><dt>远方坐标时 t</dt><dd id="probe-time">0.000</dd></div>
    <div><dt>径向距离 r/Rₛ</dt><dd id="probe-radius">6.800</dd></div>
    <div><dt>时间膨胀 dt/dτ</dt><dd id="probe-dilation">1.083</dd></div>
    <div><dt>径向光线红移 1+z</dt><dd id="probe-redshift">1.083</dd></div>
    <div><dt>相对信号亮度 g⁴</dt><dd id="probe-brightness">0.728</dd></div>
    <div><dt>相对潮汐张力</dt><dd id="probe-tide">0.00318</dd></div>
    <div><dt>径向光行时迟滞</dt><dd id="probe-retarded">20.66</dd></div>
  </dl>
  <p class="probe-units">双钟单位 Rₛ/c · 潮汐张力按 (Rₛ/r)³ 归一化</p>
  <figure class="probe-figure">
    <figcaption><span class="probe-radius-key">半径 r/Rₛ</span><span class="probe-dilation-key">dt/dτ · 对数</span></figcaption>
    <svg class="probe-chart" viewBox="0 0 320 164" role="img" aria-label="半径与时间膨胀随探针固有时变化。水平参考线标示 ISCO、光子球及事件视界。">
      <path class="probe-axis" d="M28 18V140H280V18"/>
      ${[[MODEL.diskInner, 'ISCO 3'], [MODEL.photonSphere, '光子球 1.5'], [MODEL.horizon, '视界 1']].map(([radius, label], i) =>
        `<path id="probe-ref-${i}" class="probe-reference" d="M28 ${radiusY(Number(radius))}H280"/><text id="probe-ref-label-${i}" x="${[32, 99, 197][i]}" y="${radiusY(Number(radius)) - 3}">${label}</text>`).join('')}
      <text x="285" y="29">10⁷</text><text x="285" y="95">10³</text><text x="285" y="143">1</text>
      <text id="probe-axis-start" x="28" y="156">0</text><text id="probe-axis-end" x="280" y="156" text-anchor="end">12</text>
      <text x="154" y="156" text-anchor="middle">固有时 τ</text>
      <polyline class="probe-radius-key" id="probe-radius-line"/>
      <polyline class="probe-dilation-key" id="probe-dilation-line"/>
      <circle class="probe-radius-key" id="probe-radius-dot" r="2.5"/>
      <circle class="probe-dilation-key" id="probe-dilation-dot" r="2.5"/>
    </svg>
  </figure>
  <p class="probe-note">真空类时测地线，忽略盘面阻力与画面渲染光行时差；径向光行时迟滞按主零测地线乌龟坐标 r* 解析求得（相对 26 Rₛ 处远方接收者），随探针逼近视界呈对数发散。红移采用向外零角动量光线远场值，弯曲光线分段求交三维船体并同时采样信标和尾迹。飞船已放大，小窗与圆轨模式均为示意，不是实拍。</p>
  </section>
`;

const display = (value: number, decimals = 3) => value >= 10000 || (value > 0 && value < 10 ** -decimals)
  ? value.toExponential(2) : value.toFixed(decimals);

export class ProbePanel {
  private lastReading?: ProbeReading;
  private lastData?: ProbeReading;
  private readonly diagram: HTMLCanvasElement;
  private readonly inspector: HTMLElement;
  private lastPhase = '';
  private speed = 0;
  private mass: MassScale = 'geometric';

  private readonly viewer: ScoutView;

  constructor(private readonly element: HTMLElement, inspect: (open: boolean) => void, signal: AbortSignal) {
    this.viewer = new ScoutView(inspect, signal);
    this.diagram = element.querySelector('#probe-diagram')!;
    this.inspector = element.querySelector('#probe-inspector')!;
  }

  get showingStory() { return this.inspector.hidden; }

  toggleData(show = this.inspector.hidden) {
    this.inspector.hidden = !show;
    this.element.querySelector<HTMLElement>('#probe-story')!.hidden = show;
    this.element.querySelector('#probe-data')!.setAttribute('aria-expanded', String(show));
    this.set('#probe-data', show ? '看飞行' : '看数据');
    this.element.querySelector('.panel-content')!.scrollTop = 0;
    this.lastReading = undefined;
    this.lastData = undefined;
  }

  private story(flight: ProbeFlight, phase: string) {
    const orbit = flight.preset === 'isco';
    const reading = flight.current;
    const arrived = phase === 'arrived';
    const retarded = flight.clockMode === 'retarded';
    this.set('#probe-title', orbit ? '绕着黑洞飞会怎样？' : flight.preset === 'spiral' ? '飞船会掉进去吗？' : '飞船掉进黑洞会怎样？');
    this.set('#probe-run', phase === 'ready' ? '让飞船出发' : phase === 'running' ? '暂停飞船' :
      arrived ? '再飞一次' : '继续飞');
    this.set('#probe-alternate', orbit ? '让它掉下去' : '换成绕着飞');
    const result = phase === 'ready' ? orbit ? '让飞船沿着圆形轨道出发，看看它会不会落下去。' :
      retarded ? '已切换至远方迟滞光行时：放飞后观察飞船如何在视界边缘变慢、红移并“冻结”。' :
      '飞船上的蓝灯亮着。掉下去后，还看得见吗？' :
      orbit ? '飞船一直绕着黑洞转，没有掉下去。' :
      retarded && (reading.zone === 'freeze' || reading.radius - flight.radii.horizon < 0.08)
        ? `远方视角中飞船已近乎定格在 r = ${reading.radius.toFixed(4)} Rₛ，红移 1+z 飙升至 ${display(reading.redshift, 1)} 并渐暗消失。` :
      arrived ? '飞船到了黑洞边界。我们永远看不到它穿过去。' :
      reading.radialVelocity > .00001 ? '飞船转了个弯，又离黑洞远了。' :
      reading.zone === 'freeze' || reading.zone === 'photon' ? '快到边界了。远处几乎看不见蓝灯了。' :
      reading.radius < 5.4 ? (retarded ? '光行时延迟与引力红移加剧，远方看见飞船减速并泛红。' : '船上的灯还亮着，我们看到的光却越来越暗。') :
      '飞船正靠近黑洞。注意看它的蓝灯。';
    this.set('#probe-result', result);
    this.set('#probe-caption', orbit ? '绕行示意' : retarded ? '远方迟滞像示意 · 红移渐暗' : '距离示意 · 飞船已放大');
    this.element.querySelector<HTMLElement>('#probe-boundary')!.hidden = orbit;
    const signal = arrived ? 0 : Math.min(1, Math.pow(reading.brightness, .25));
    const lamp = this.element.querySelector<HTMLElement>('#probe-lamp')!;
    lamp.style.setProperty('--lamp', signal.toFixed(3));
    lamp.classList.toggle('is-redshifted', retarded && reading.redshift > 1.35);
    if (this.inspector.hidden) drawFlight(this.diagram, flight, this.viewer.stamp);
  }

  private set(selector: string, value: string) {
    const element = this.element.querySelector(selector)!;
    if (element.textContent !== value) element.textContent = value;
  }

  sync(flight: ProbeFlight, clockPaused: boolean, speed: number, mass: MassScale) {
    if (this.speed !== speed) {
      this.speed = speed;
      this.set('#probe-speed', `${speed}×`);
      this.element.querySelector('#probe-speed')!.setAttribute('aria-label', `时间倍速，当前 ${speed} 倍`);
    }
    const current = flight.current;
    const phase = clockPaused && flight.phase === 'running' ? 'clock-paused' : flight.phase;
    const clockMode = flight.clockMode;
    this.element.querySelector('#probe-clock-proper')?.setAttribute('aria-pressed', String(clockMode === 'proper'));
    this.element.querySelector('#probe-clock-retarded')?.setAttribute('aria-pressed', String(clockMode === 'retarded'));
    if (this.lastReading === current && this.lastPhase === phase && this.mass === mass) return;
    const updateData = this.lastData !== current || this.mass !== mass || this.lastPhase !== phase;
    this.mass = mass;
    this.lastReading = current;
    this.lastPhase = phase;
    const selector = this.element.querySelector<HTMLSelectElement>('#probe-preset')!;
    if (selector.value !== flight.preset) selector.value = flight.preset;
    this.story(flight, phase);
    if (this.inspector.hidden || !updateData) return;
    this.lastData = current;
    const status = phase === 'ready' ? '等待释放' : zones[current.zone];
    this.set('#probe-zone', phase === 'paused' || phase === 'clock-paused' ? `${status} · 已暂停` : status);
    const unit = massUnits(mass);
    const seconds = current.tau * unit.seconds;
    const physicalTime = seconds >= 3600 ? `${display(seconds / 3600)} h` : seconds < 1 ?
      `${display(seconds * 1000)} ms` : `${display(seconds)} s`;
    this.set('#probe-tau', mass === 'geometric' ? display(current.tau) : physicalTime);
    const { horizon, prograde, isco } = flight.radii;
    for (const [i, [radius, name]] of [[isco, 'ISCO'], [prograde, '光子轨道'], [horizon, '视界']].entries()) {
      const y = radiusY(Number(radius), horizon);
      this.element.querySelector(`#probe-ref-${i}`)!.setAttribute('d', `M28 ${y}H280`);
      const label = this.element.querySelector(`#probe-ref-label-${i}`)!;
      label.setAttribute('y', String(y - 3));
      label.textContent = `${name} ${Number(radius).toFixed(2)}`;
    }
    const arrived = flight.phase === 'arrived';
    this.set('#probe-time', arrived ? '趋于无穷' :
      clockMode === 'retarded' ? `${display(flight.observerTime)} (T_obs)` : display(current.time));
    this.set('#probe-radius', display(current.radius));
    this.set('#probe-dilation', arrived ? '趋于无穷' : display(current.dilation));
    this.set('#probe-redshift', arrived ? '趋于无穷' : display(current.redshift));
    this.set('#probe-brightness', arrived ? '趋近 0' : display(current.brightness));
    this.set('#probe-tide', mass === 'geometric' ? display(current.tide, 5) :
      `${display(current.tide * unit.tidePerMeter)} m/s² / m`);
    const retardedRs = arrived ? Infinity : probeRetardedLightDelayRs(current.radius, flight.spin, 26);
    this.set('#probe-retarded', !Number.isFinite(retardedRs) ? '趋于无穷' :
      mass === 'geometric' ? `${display(retardedRs, 2)} Rₛ/c` : formatRelativisticDelay(retardedRs, mass));
    this.set('.probe-units', mass === 'geometric' ? '双钟单位 Rₛ/c。潮汐按 c²/Rₛ² 归一化。' :
      '固有时使用质量标尺，坐标时与图表仍用 Rₛ/c。潮汐表示径向每米分离的相对加速度。');

    const end = Math.max(12, Math.ceil(current.tau / 6) * 6);
    const start = flight.preset === 'isco' ? Math.max(0, end - 24) : 0;
    const x = (tau: number) => 28 + (tau - start) * 252 / (end - start);
    const samples = flight.samples.filter(sample => sample.tau >= start);
    if (samples.at(-1) !== current) samples.push(current);
    this.set('#probe-axis-start', String(start));
    this.set('#probe-axis-end', String(end));
    for (const [name, y] of [
      ['radius', (reading: ProbeReading) => radiusY(reading.radius, horizon)],
      ['dilation', (reading: ProbeReading) => dilationY(reading.dilation)],
    ] as const) {
      this.element.querySelector(`#probe-${name}-line`)!.setAttribute('points', samples.map(sample => `${x(sample.tau).toFixed(2)},${y(sample).toFixed(2)}`).join(' '));
      const dot = this.element.querySelector(`#probe-${name}-dot`)!;
      dot.setAttribute('cx', x(current.tau).toFixed(2));
      dot.setAttribute('cy', y(current).toFixed(2));
    }
  }
}
