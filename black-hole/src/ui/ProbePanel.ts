import { massUnits, type MassScale } from '../simulation/kerr';
import { MODEL } from '../simulation/model';
import { PROBE_PRESETS, type ProbeFlight, type ProbeReading, type ProbeZone } from '../simulation/Probe';

const radiusY = (radius: number, horizon = MODEL.horizon as number) => 140 - (radius - horizon) * 116 / (7.25 - horizon);
const dilationY = (dilation: number) => 140 - Math.min(7, Math.log10(dilation)) * 16.5;
const zones: Record<ProbeZone, string> = {
  outer: '外盘区域', isco: '已穿越 ISCO', photon: '已进入顺行光子轨道以内',
  freeze: '远方视角 · 信号近乎冻结', horizon: '探针固有时 · 已抵达视界', circular: '维持 ISCO 圆轨',
};

export const probeContent = `
  <div class="probe-controls">
    <label for="probe-preset">轨道预设</label>
    <select id="probe-preset">${Object.entries(PROBE_PRESETS).map(([id, preset]) => `<option value="${id}">${preset.label}</option>`).join('')}</select>
    <div class="probe-actions">
      <button id="probe-run" class="primary-button">释放探针</button>
      <button id="probe-reset" class="icon-button">重置轨迹</button>
      <button id="probe-speed" class="speed-button" aria-label="时间倍速，当前 1 倍">1×</button>
    </div>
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
  <p class="probe-note">真空类时测地线。忽略盘面阻力与光行时差。红移采用向外传播的零角动量光线远场值。信标与尾迹沿弯曲光线采样，盘层吸收为近似。</p>
`;

const display = (value: number, decimals = 3) => value >= 10000 || (value > 0 && value < 10 ** -decimals)
  ? value.toExponential(2) : value.toFixed(decimals);

export class ProbePanel {
  private lastReading?: ProbeReading;
  private lastPhase = '';
  private speed = 0;
  private mass: MassScale = 'geometric';

  constructor(private readonly element: HTMLElement) {}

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
    if (this.lastReading === current && this.lastPhase === phase && this.mass === mass) return;
    this.mass = mass;
    this.lastReading = current;
    this.lastPhase = phase;
    const selector = this.element.querySelector<HTMLSelectElement>('#probe-preset')!;
    if (selector.value !== flight.preset) selector.value = flight.preset;
    this.set('#probe-run', ({ ready: '释放探针', paused: '继续探针', running: '暂停探针', arrived: '重新释放', 'clock-paused': '恢复时间' })[phase]);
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
    this.set('#probe-time', arrived ? '趋于无穷' : display(current.time));
    this.set('#probe-radius', display(current.radius));
    this.set('#probe-dilation', arrived ? '趋于无穷' : display(current.dilation));
    this.set('#probe-redshift', arrived ? '趋于无穷' : display(current.redshift));
    this.set('#probe-brightness', arrived ? '趋近 0' : display(current.brightness));
    this.set('#probe-tide', mass === 'geometric' ? display(current.tide, 5) :
      `${display(current.tide * unit.tidePerMeter)} m/s² / m`);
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
