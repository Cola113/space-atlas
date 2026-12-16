import { createViewer } from './viewer.js';
import { surface } from './graphics.js';
import {
  KEPLER_PRESETS,
  keplerStateAt,
  orbitSummary,
  sampleOrbitEllipse,
  sampleSweptSector,
} from './kepler-area-model.js';
import './kepler-area.css';

export { observation } from '../observing/kepler-area.js';

export function openKeplerArea({ signal, onClose }) {
  const maxStep = 240;
  const deltaPhase = 0.075; // equal time window (7.5% of orbital period)
  let presetIdx = 2; // Start on Halley for dramatic contrast

  const viewer = createViewer({ signal, onClose }, {
    id: 'kepler-area',
    eyebrow: 'KEPLER SECOND LAW // EQUAL AREAS IN EQUAL TIMES',
    title: '开普勒第二定律实验台',
    hint: '切换地球、火星与哈雷彗星，拖动相位比较近日点短粗扇形与远日点细长扇形在相同时间窗内扫过的面积是否严格相等。',
    stage: `<div class="ka-stage">
      <div class="ka-panel"><span class="ka-badge">等时间窗（7.5% 周期）双扇形面积实测</span><canvas class="ka-orbit"></canvas></div>
      <div class="ka-panel"><span class="ka-badge">活力公式瞬时速率 v(r) 与面积不变量</span><canvas class="ka-chart"></canvas></div>
    </div>`,
    options: `
      <button type="button" data-ka="0" aria-pressed="false">地球 (e=0.017)</button>
      <button type="button" data-ka="1" aria-pressed="false">火星 (e=0.093)</button>
      <button type="button" data-ka="2" aria-pressed="true">哈雷彗星 (e=0.967)</button>
    `,
    max: maxStep,
    initial: 0,
    duration: 14000,
    ticks: [0, 120],
    label: '轨道相位（0 = 近日点，0.5 = 远日点）',
    start: '近日点',
    end: '回到近日点',
    previous: '前退',
    next: '前进',
    notes: `
      <h3>角动量守恒与等面积扫掠</h3>
      <p>开普勒第二定律指出：连接太阳与行星/彗星的矢径在<strong>相等时间 Δt 内扫过的面积严格相等</strong>，即 <code>dA/dt = ½ h = 常数</code>，其物理本质是中心引力场中的角动量守恒。</p>
      <p>以哈雷彗星（<code>e = 0.9671</code>）为例：在 0.586 AU 近日点，它以 <strong>54.6 km/s</strong> 飞掠太阳；而在 35.1 AU 远日点，速率骤降至 <strong>0.91 km/s</strong>——两者在同等时间内划出的“宽短扇形”与“细长针形”面积精确一致！</p>
    `,
    links: [
      ['https://science.nasa.gov/solar-system/comets/1p-halley/', 'NASA · 哈雷彗星轨道参数'],
    ],
  });

  const orbitCanvas = viewer.$('.ka-orbit');
  const chartCanvas = viewer.$('.ka-chart');

  for (let i = 0; i < KEPLER_PRESETS.length; i++) {
    const btn = viewer.$(`[data-ka="${i}"]`);
    btn.addEventListener('click', () => {
      presetIdx = i;
      for (let j = 0; j < KEPLER_PRESETS.length; j++) {
        viewer.$(`[data-ka="${j}"]`).setAttribute('aria-pressed', String(j === i));
      }
      viewer.update();
    });
  }

  const handle = viewer.open((step) => {
    const preset = KEPLER_PRESETS[presetIdx];
    const phase = step / maxStep;
    const sum = orbitSummary(preset.aAu, preset.e);
    const ellipse = sampleOrbitEllipse(preset.aAu, preset.e, 240);
    const curState = keplerStateAt(preset.aAu, preset.e, phase);
    const curSector = sampleSweptSector(preset.aAu, preset.e, phase, deltaPhase, 120);
    const oppSector = sampleSweptSector(preset.aAu, preset.e, (phase + 0.5) % 1, deltaPhase, 120);

    // 1. Left panel: Orbit + live sector vs opposite-phase equal-time sector
    const { ctx, w, h } = surface(orbitCanvas);
    ctx.clearRect(0, 0, w, h);
    const pad = 28;
    const maxX = preset.aAu * (1 + preset.e);
    const minX = -preset.aAu * (1 - preset.e); //Wait: perihelion is +q, aphelion is -Q in model — let's compute actual bounds from ellipse!
    let xMin = Infinity, xMax = -Infinity, yMin = Infinity, yMax = -Infinity;
    for (const pt of ellipse) {
      if (pt.xAu < xMin) xMin = pt.xAu;
      if (pt.xAu > xMax) xMax = pt.xAu;
      if (pt.yAu < yMin) yMin = pt.yAu;
      if (pt.yAu > yMax) yMax = pt.yAu;
    }
    const spanX = Math.max(0.1, xMax - xMin);
    const spanY = Math.max(0.1, yMax - yMin);
    const sc = Math.min((w - pad * 2) / spanX, (h - pad * 2.4) / spanY);
    const cx = w * 0.5 - ((xMin + xMax) * 0.5) * sc;
    const cy = h * 0.52 + ((yMin + yMax) * 0.5) * sc;
    const mapP = (xAu, yAu) => [cx + xAu * sc, cy - yAu * sc];

    const drawSector = (sec, fill, stroke) => {
      const [sx, sy] = mapP(0, 0);
      ctx.fillStyle = fill;
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      for (const pt of sec.boundary) {
        const [px, py] = mapP(pt.xAu, pt.yAu);
        ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    };
    drawSector(oppSector, 'rgba(126, 240, 255, 0.22)', 'rgba(126, 240, 255, 0.72)');
    drawSector(curSector, 'rgba(255, 196, 86, 0.30)', 'rgba(255, 196, 86, 0.92)');

    // Orbit curve
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ellipse.forEach((pt, idx) => {
      const [px, py] = mapP(pt.xAu, pt.yAu);
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.stroke();

    // Sun & Body
    const [sx, sy] = mapP(0, 0);
    ctx.fillStyle = '#ffd06b';
    ctx.beginPath(); ctx.arc(sx, sy, 6.5, 0, Math.PI * 2); ctx.fill();

    const [bx, by] = mapP(curState.xAu, curState.yAu);
    ctx.fillStyle = preset.color;
    ctx.beginPath(); ctx.arc(bx, by, 5.5, 0, Math.PI * 2); ctx.fill();

    ctx.fillStyle = '#d5e4f8';
    ctx.font = '11px ui-monospace, Consolas, monospace';
    ctx.fillText(`当前扇形 ${curSector.numericalAreaAu2.toFixed(4)} AU²  vs  对侧 ${oppSector.numericalAreaAu2.toFixed(4)} AU²`, 12, h - 12);

    // 2. Right panel: Speed v(phase) curve + comparison readout
    const { ctx: c2, w: w2, h: h2 } = surface(chartCanvas);
    c2.clearRect(0, 0, w2, h2);
    const padL = 44, padR = 16, padT = 36, padB = 46;
    const pw = Math.max(40, w2 - padL - padR);
    const ph = Math.max(50, h2 - padT - padB);
    const vMax = sum.perihelionSpeedKmS * 1.1;
    const xOf = (p) => padL + p * pw;
    const yOf = (v) => padT + ph - (v / vMax) * ph;

    c2.strokeStyle = preset.color;
    c2.lineWidth = 2;
    c2.beginPath();
    for (let i = 0; i <= 120; i++) {
      const p = i / 120;
      const st = keplerStateAt(preset.aAu, preset.e, p);
      const x = xOf(p), y = yOf(st.speedKmS);
      if (i === 0) c2.moveTo(x, y);
      else c2.lineTo(x, y);
    }
    c2.stroke();

    // Cursor
    const cxCur = xOf(phase);
    c2.strokeStyle = '#fc3d21';
    c2.beginPath(); c2.moveTo(cxCur, padT); c2.lineTo(cxCur, padT + ph); c2.stroke();
    c2.fillStyle = '#fff';
    c2.beginPath(); c2.arc(cxCur, yOf(curState.speedKmS), 4.5, 0, Math.PI * 2); c2.fill();

    c2.fillStyle = '#9ec6ef';
    c2.font = '10.5px ui-monospace, Consolas, monospace';
    c2.fillText(`v_近日 ${sum.perihelionSpeedKmS.toFixed(2)} km/s · v_远日 ${sum.aphelionSpeedKmS.toFixed(2)} km/s`, padL, padT - 10);
    c2.fillStyle = '#ffe199';
    c2.fillText(`当前：r = ${curState.rAu.toFixed(3)} AU · v = ${curState.speedKmS.toFixed(2)} km/s · 弧长 ${curSector.arcLengthAu.toFixed(3)} AU`, padL, h2 - 26);
    c2.fillStyle = '#8ef5c8';
    c2.fillText(`面积相对误差 ${(curSector.relativeAreaError * 100).toFixed(4)}% · 对侧弧长 ${oppSector.arcLengthAu.toFixed(3)} AU`, padL, h2 - 10);

    viewer.readout(`${preset.name}（e = ${preset.e.toFixed(4)}）· 日距 ${curState.rAu.toFixed(3)} AU · 瞬时速率 ${curState.speedKmS.toFixed(2)} km/s · 等时长面积 ${curSector.exactAreaAu2.toFixed(4)} AU²`);
  });

  return handle;
}
