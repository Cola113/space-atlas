import { createViewer } from './viewer.js';
import { surface } from './graphics.js';
import {
  A0_KM,
  MASS_RATIO_J_TO_E,
  HORSESHOE_CYCLE_DAYS,
  HORSESHOE_SWAP1_DAY,
  HORSESHOE_SWAP2_DAY,
  horseshoeStateAt,
  sampleHorseshoeCycle,
} from './horseshoe-orbit-model.js';
import './horseshoe-orbit.css';

export { observation } from '../observing/horseshoe-orbit.js';

export function openHorseshoeOrbit({ signal, onClose }) {
  const samples = sampleHorseshoeCycle(360).samples;
  const maxStep = 360;
  const stepOfDay = (d) => Math.round((d / HORSESHOE_CYCLE_DAYS) * maxStep);
  const swap1Step = stepOfDay(HORSESHOE_SWAP1_DAY);
  const swap2Step = stepOfDay(HORSESHOE_SWAP2_DAY);

  let frameMode = 'corotating'; // 'corotating' | 'inertial'

  const viewer = createViewer({ signal, onClose }, {
    id: 'horseshoe-orbit',
    eyebrow: 'CO-ORBITAL HORSESHOE // JANUS & EPIMETHEUS',
    title: '土卫十与土卫十一换轨实验台',
    hint: '拖动时间查看约 8 年双次换轨。左侧切换共转马蹄系与土星惯性系，右侧实时绘制半长轴差 Δa 与相对角距。',
    stage: `<div class="ho-stage">
      <div class="ho-panel"><span class="ho-badge" data-ho="left-badge">平均共转参考系（径向 Δa 放大示意）</span><canvas class="ho-orbit"></canvas></div>
      <div class="ho-panel"><span class="ho-badge">半长轴偏移 Δa (km) 与轨道能量交换</span><canvas class="ho-chart"></canvas></div>
    </div>`,
    options: `
      <button type="button" data-ho="frame" aria-pressed="true">共转马蹄系</button>
      <button type="button" data-ho="swap1">跳至第 1 次换轨</button>
      <button type="button" data-ho="swap2">跳至第 2 次换轨</button>
    `,
    max: maxStep,
    initial: Math.max(0, swap1Step - 16),
    duration: 16000,
    ticks: [swap1Step, swap2Step],
    label: '马蹄形共轨交换时间（约 8 年）',
    start: '第 0 年',
    end: `第 ${(HORSESHOE_CYCLE_DAYS / 365.25).toFixed(1)} 年`,
    previous: '前退',
    next: '前进',
    notes: `
      <h3>为什么两颗共享轨道的卫星永远不会相撞？</h3>
      <p>土卫十（Janus，平均半径约 89.5 km）与土卫十一（Epimetheus，约 58.1 km）的平均轨道半径相差仅约 <strong>50 km</strong>——比两星自身半径之和（147.6 km）还要窄！</p>
      <p>内侧轨道的卫星跑得更快，每隔约 <strong>4 年</strong>从后方追上外侧同伴。当两者相距约 15,000 km 时，前方卫星向前拉动追赶者，同时受到追赶者向后的引力：在轨道力学中，被加速的追赶者反而能量升高而<strong>爬升至外轨变慢</strong>，被减速的前方卫星则<strong>跌落至内轨加速</strong>——两者擦肩互换轨道而分离！</p>
      <p>因土卫十质量约是土卫十一的 <strong>${MASS_RATIO_J_TO_E.toFixed(1)} 倍</strong>，土卫十的径向摆幅仅约 ±10 km，而土卫十一高达 ±36 km，构成一对优雅的不对称马蹄形共轨。</p>
    `,
    links: [
      ['https://science.nasa.gov/saturn/moons/janus/', 'NASA · 土卫十 Janus'],
      ['https://science.nasa.gov/saturn/moons/epimetheus/', 'NASA · 土卫十一 Epimetheus'],
    ],
  });

  const orbitCanvas = viewer.$('.ho-orbit');
  const chartCanvas = viewer.$('.ho-chart');
  const frameBtn = viewer.$('[data-ho="frame"]');
  const leftBadge = viewer.$('[data-ho="left-badge"]');

  frameBtn.addEventListener('click', () => {
    frameMode = frameMode === 'corotating' ? 'inertial' : 'corotating';
    frameBtn.textContent = frameMode === 'corotating' ? '共转马蹄系' : '土星惯性系';
    frameBtn.setAttribute('aria-pressed', String(frameMode === 'corotating'));
    leftBadge.textContent = frameMode === 'corotating'
      ? '平均共转参考系（径向 Δa 放大示意）'
      : '土星惯性系俯视（径向 Δa 放大示意）';
    viewer.update();
  });
  viewer.$('[data-ho="swap1"]').addEventListener('click', () => viewer.seek(swap1Step));
  viewer.$('[data-ho="swap2"]').addEventListener('click', () => viewer.seek(swap2Step));

  const handle = viewer.open((step) => {
    const day = (step / maxStep) * HORSESHOE_CYCLE_DAYS;
    const st = horseshoeStateAt(day);

    // 1. Left panel
    const { ctx, w, h } = surface(orbitCanvas);
    ctx.clearRect(0, 0, w, h);
    const cx = w / 2, cy = h * 0.53;
    const baseR = Math.min(w, h) * 0.34;
    const drScale = Math.min(w, h) * 0.0022; // exaggerate +-40 km radial swing clearly

    // Reference mean circle A0
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.arc(cx, cy, baseR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Draw full horseshoe trails in co-rotating mode
    if (frameMode === 'corotating') {
      const drawTrail = (getter, color) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        samples.forEach((pt, idx) => {
          const m = getter(pt);
          const r = baseR + m.daKm * drScale;
          const x = cx + Math.cos(m.thetaRad) * r;
          const y = cy - Math.sin(m.thetaRad) * r;
          if (idx === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.stroke();
      };
      drawTrail((p) => p.epimetheus, 'rgba(116, 200, 255, 0.35)');
      drawTrail((p) => p.janus, 'rgba(255, 208, 107, 0.48)');
    }

    // Saturn at center
    ctx.fillStyle = '#d9be8b';
    ctx.beginPath();
    ctx.arc(cx, cy, Math.max(11, baseR * 0.16), 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(232, 210, 165, 0.45)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(cx, cy, Math.max(20, baseR * 0.30), Math.max(7, baseR * 0.10), -0.25, 0, Math.PI * 2);
    ctx.stroke();

    // Moons
    const drawMoon = (m, radiusPx) => {
      const ang = frameMode === 'corotating' ? m.thetaRad : m.visualInertialRad;
      const r = baseR + m.daKm * drScale;
      const x = cx + Math.cos(ang) * r;
      const y = cy - Math.sin(ang) * r;
      ctx.fillStyle = m.color;
      ctx.beginPath();
      ctx.arc(x, y, radiusPx, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#eef4ff';
      ctx.font = '600 11px system-ui, sans-serif';
      ctx.fillText(m.shortName, x + radiusPx + 5, y + 4);
    };
    drawMoon(st.janus, 6.2);
    drawMoon(st.epimetheus, 4.8);

    // Encounter badge
    ctx.fillStyle = st.isEncounter ? '#fc3d21' : '#94a7c4';
    ctx.font = '600 11px ui-monospace, Consolas, monospace';
    ctx.fillText(
      st.isEncounter ? '⚡ 正在发生引力换轨！' : (st.janusIsOuter ? '状态：土卫十在外轨 · 土卫十一在内轨' : '状态：土卫十在内轨 · 土卫十一在外轨'),
      12, h - 14,
    );

    // 2. Right panel: Δa(km) vs time
    const { ctx: c2, w: w2, h: h2 } = surface(chartCanvas);
    c2.clearRect(0, 0, w2, h2);
    const padL = 44, padR = 16, padT = 52, padB = 34;
    const pw = Math.max(40, w2 - padL - padR);
    const ph = Math.max(40, h2 - padT - padB);
    const xOf = (d) => padL + (d / HORSESHOE_CYCLE_DAYS) * pw;
    const yOf = (da) => padT + ph * 0.5 - (da / 50) * (ph * 0.45);

    // Zero line
    c2.strokeStyle = 'rgba(255,255,255,0.16)';
    c2.beginPath();
    c2.moveTo(padL, yOf(0));
    c2.lineTo(padL + pw, yOf(0));
    c2.stroke();

    for (const [val, lbl] of [[40, '+40'], [0, '0'], [-40, '-40']]) {
      c2.fillStyle = '#8fa3bf';
      c2.font = '10px ui-monospace, Consolas, monospace';
      c2.fillText(lbl, 6, yOf(val) + 3);
    }

    const plotSeries = (fn, color) => {
      c2.strokeStyle = color;
      c2.lineWidth = 2;
      c2.beginPath();
      samples.forEach((pt, idx) => {
        const x = xOf(pt.day), y = yOf(fn(pt));
        if (idx === 0) c2.moveTo(x, y);
        else c2.lineTo(x, y);
      });
      c2.stroke();
    };
    plotSeries((p) => p.epimetheus.daKm, '#74c8ff');
    plotSeries((p) => p.janus.daKm, '#ffd06b');

    // Cursor
    const curX = xOf(day);
    c2.strokeStyle = 'rgba(252, 61, 33, 0.85)';
    c2.lineWidth = 1.5;
    c2.beginPath();
    c2.moveTo(curX, padT);
    c2.lineTo(curX, padT + ph);
    c2.stroke();

    c2.fillStyle = '#e7effa';
    c2.font = '11px ui-monospace, Consolas, monospace';
    c2.fillText(`第 ${st.year.toFixed(2)} 年 · 间距 ${(st.separationKm / 1000).toFixed(1)}×10³ km`, padL, h2 - 12);
    c2.fillStyle = '#ffd06b';
    c2.fillText(`土卫十 Δa ${st.janus.daKm >= 0 ? '+' : ''}${st.janus.daKm.toFixed(1)} km`, 12, padT - 10, w2 / 2 - 16);
    c2.fillStyle = '#74c8ff';
    c2.fillText(`土卫十一 Δa ${st.epimetheus.daKm >= 0 ? '+' : ''}${st.epimetheus.daKm.toFixed(1)} km`, w2 / 2, padT - 10, w2 / 2 - 8);

    return [
      `第 ${st.year.toFixed(2)} 年 · 角距 ${st.sepDeg.toFixed(1)}°`,
      `平均轨道半径 ${(A0_KM / 10000).toFixed(2)} 万 km · 半长轴差 ${Math.abs(st.deltaAKm).toFixed(1)} km`,
    ];
  }, () => ({ frameMode }));

  return handle;
}
