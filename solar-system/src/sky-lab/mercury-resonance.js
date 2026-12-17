import { createViewer } from './viewer.js';
import { surface } from './graphics.js';
import {
  MERCURY_ORBIT_DAYS,
  MERCURY_SOLAR_DAY,
  MERCURY_ROTATION_RATE_DEG_DAY,
  MERCURY_LONGITUDES,
  mercuryStateAt,
  sampleMercurySolarDay,
} from './mercury-resonance-model.js';
import './mercury-resonance.css';

export { observation } from '../observing/mercury-resonance.js';

export function openMercuryResonance({ signal, onClose }) {
  const maxStep = 352; // 0.5-day steps across 1 full 175.94-day solar day (2 orbits, 3 spins)
  let lonDeg = 90;
  let daySeries = sampleMercurySolarDay(lonDeg, maxStep).samples;

  const peri1Step = 0;
  const peri2Step = Math.round((MERCURY_ORBIT_DAYS / MERCURY_SOLAR_DAY) * maxStep);

  const viewer = createViewer({ signal, onClose }, {
    id: 'mercury-resonance',
    eyebrow: '3:2 SPIN-ORBIT RESONANCE // MERCURY',
    title: '水星 3:2 共振与二次日出实验台',
    hint: '拖动 1 个水星太阳日（175.9 天 = 2 个水星年）。切换 90°E 二次日出经度与 0° 卡洛里热门经度，对比近日点公转角速度反超自转。',
    stage: `<div class="mr-stage">
      <div class="mr-panel"><span class="mr-badge">日心椭圆轨道（e = 0.2056）与观测经线箭头</span><canvas class="mr-orbit"></canvas></div>
      <div class="mr-panel"><span class="mr-badge">公转 ω_orb vs 自转 ω_rot 与太阳高度角</span><canvas class="mr-chart"></canvas></div>
    </div>`,
    options: `
      <button type="button" data-mr="lon90" aria-pressed="true">90°E 二次日出</button>
      <button type="button" data-mr="lon0" aria-pressed="false">0° 热门经度</button>
      <button type="button" data-mr="peri2">跳至近日点二次日出</button>
    `,
    max: maxStep,
    initial: Math.max(0, peri2Step - 8),
    duration: 16000,
    ticks: [peri1Step, peri2Step],
    label: '水星太阳日进度（175.9 天）',
    start: '第 0 天',
    end: '第 175.9 天',
    previous: '前 0.5 天',
    next: '后 0.5 天',
    notes: `
      <h3>为什么水星会出现「两次日出」？</h3>
      <p>水星每公转 <strong>2 圈</strong>（175.94 天）恰好自转 <strong>3 圈</strong>（单次自转 58.65 天），形成 3:2 自转-轨道共振，因此一个完整太阳日等于 2 个水星年。</p>
      <p>由于水星轨道偏心率高达 <strong>e = 0.2056</strong>，它在近日点 0.307 AU 处飞驰的瞬时公转角速度高达 <strong>6.35°/天</strong>，超过了恒定的自转角速度 <strong>6.14°/天</strong>！</p>
      <p>在这约 8 天的窗口里，太阳在天空中的视运动发生<strong>倒退</strong>：在 90°E 经度上，刚刚升出东地平线的太阳会缓缓倒退落回地平线下，待水星离开近日点后再第二次升起。</p>
    `,
    links: [
      ['https://science.nasa.gov/mercury/facts/', 'NASA · 水星轨道与自转数据'],
    ],
  });

  const orbitCanvas = viewer.$('.mr-orbit');
  const chartCanvas = viewer.$('.mr-chart');
  const b90 = viewer.$('[data-mr="lon90"]');
  const b0 = viewer.$('[data-mr="lon0"]');

  const setLon = (next) => {
    lonDeg = next;
    daySeries = sampleMercurySolarDay(lonDeg, maxStep).samples;
    b90.setAttribute('aria-pressed', String(lonDeg === 90));
    b0.setAttribute('aria-pressed', String(lonDeg === 0));
    viewer.update();
  };
  b90.addEventListener('click', () => setLon(90));
  b0.addEventListener('click', () => setLon(0));
  viewer.$('[data-mr="peri2"]').addEventListener('click', () => viewer.seek(peri2Step));

  const handle = viewer.open((step) => {
    const day = (step / maxStep) * MERCURY_SOLAR_DAY;
    const st = mercuryStateAt(day, lonDeg);

    // 1. Left panel: elliptical orbit + observer meridian arrow
    const { ctx, w, h } = surface(orbitCanvas);
    ctx.clearRect(0, 0, w, h);
    const scale = Math.min(w, h) * 0.72;
    const cx = w * 0.54, cy = h * 0.52;
    const mapP = (xAu, yAu) => [cx + xAu * scale, cy - yAu * scale];

    // Draw ellipse
    ctx.strokeStyle = 'rgba(155, 200, 245, 0.32)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    daySeries.forEach((pt, idx) => {
      const [px, py] = mapP(pt.xAu, pt.yAu);
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();

    // Sun at focus (0, 0)
    const [sx, sy] = mapP(0, 0);
    const sunGrad = ctx.createRadialGradient(sx, sy, 2, sx, sy, 20);
    sunGrad.addColorStop(0, '#fff7d6');
    sunGrad.addColorStop(0.5, '#ffb74d');
    sunGrad.addColorStop(1, 'rgba(255, 160, 40, 0)');
    ctx.fillStyle = sunGrad;
    ctx.beginPath();
    ctx.arc(sx, sy, 20, 0, Math.PI * 2);
    ctx.fill();

    // Mercury body + rotating observer arrow
    const [mx, my] = mapP(st.xAu, st.yAu);
    ctx.strokeStyle = 'rgba(255, 210, 120, 0.35)';
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(mx, my);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#b4aba2';
    ctx.beginPath();
    ctx.arc(mx, my, 10, 0, Math.PI * 2);
    ctx.fill();

    const ax = mx + Math.cos(st.observerArrowRad) * 24;
    const ay = my - Math.sin(st.observerArrowRad) * 24;
    ctx.strokeStyle = st.isRetrograde ? '#fc3d21' : '#5ad2ff';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(mx, my);
    ctx.lineTo(ax, ay);
    ctx.stroke();

    const lonMeta = MERCURY_LONGITUDES.find((l) => l.lonDeg === lonDeg);
    ctx.fillStyle = st.isRetrograde ? '#ff7b66' : '#cfe0f5';
    ctx.font = '600 11px ui-monospace, Consolas, monospace';
    ctx.fillText(
      st.isRetrograde ? '⚡ 近日点太阳逆行窗口（ω_orb > ω_rot）' : `${lonMeta?.short || `${lonDeg}°E`} · 日距 ${st.rAu.toFixed(3)} AU`,
      12, h - 14,
    );

    // 2. Right panel: ω_orb vs ω_rot (top) & Solar altitude (bottom)
    const { ctx: c2, w: w2, h: h2 } = surface(chartCanvas);
    c2.clearRect(0, 0, w2, h2);
    const padL = 42, padR = 14, padT = 52, padB = 28;
    const pw = Math.max(40, w2 - padL - padR);
    const ph = Math.max(60, h2 - padT - padB);
    const xOf = (d) => padL + (d / MERCURY_SOLAR_DAY) * pw;
    const yOm = (degD) => padT + ph * 0.42 - ((degD - 2.2) / 4.6) * (ph * 0.40);
    const yAlt = (alt) => padT + ph * 0.78 - (alt / 95) * (ph * 0.24);

    // ω_rot reference line
    const yRot = yOm(MERCURY_ROTATION_RATE_DEG_DAY);
    c2.strokeStyle = 'rgba(252, 61, 33, 0.65)';
    c2.setLineDash([4, 4]);
    c2.beginPath();
    c2.moveTo(padL, yRot);
    c2.lineTo(padL + pw, yRot);
    c2.stroke();
    c2.setLineDash([]);

    // ω_orb curve
    c2.strokeStyle = '#6ec6ff';
    c2.lineWidth = 1.9;
    c2.beginPath();
    daySeries.forEach((pt, idx) => {
      const x = xOf(pt.day), y = yOm(pt.omegaOrbDegDay);
      if (idx === 0) c2.moveTo(x, y);
      else c2.lineTo(x, y);
    });
    c2.stroke();

    // Horizon line (alt = 0)
    const yHor = yAlt(0);
    c2.strokeStyle = 'rgba(255,255,255,0.18)';
    c2.beginPath();
    c2.moveTo(padL, yHor);
    c2.lineTo(padL + pw, yHor);
    c2.stroke();

    // Solar altitude curve
    c2.strokeStyle = '#ffd06b';
    c2.lineWidth = 1.9;
    c2.beginPath();
    daySeries.forEach((pt, idx) => {
      const x = xOf(pt.day), y = yAlt(pt.solarAltDeg);
      if (idx === 0) c2.moveTo(x, y);
      else c2.lineTo(x, y);
    });
    c2.stroke();

    // Cursor
    const curX = xOf(day);
    c2.strokeStyle = 'rgba(255, 255, 255, 0.7)';
    c2.beginPath();
    c2.moveTo(curX, padT);
    c2.lineTo(curX, padT + ph);
    c2.stroke();

    c2.fillStyle = '#9ec6ef';
    c2.font = '10px ui-monospace, Consolas, monospace';
    c2.fillText(`ω_orb ${st.omegaOrbDegDay.toFixed(2)}°/d`, padL, padT - 8);
    c2.fillStyle = '#ff7b66';
    c2.fillText(`ω_rot ${MERCURY_ROTATION_RATE_DEG_DAY.toFixed(2)}°/d`, padL + 108, padT - 8);
    c2.fillStyle = '#ffd06b';
    c2.fillText(`太阳高度 ${st.solarAltDeg >= 0 ? '+' : ''}${st.solarAltDeg.toFixed(1)}° · 视径 ${st.sunDiameterDeg.toFixed(2)}°`, padL, h2 - 10);

    return [
      `第 ${day.toFixed(1)} 天 · 太阳高度 ${st.solarAltDeg.toFixed(1)}°`,
      `公转 ${st.omegaOrbDegDay.toFixed(2)}°/天 · 自转 ${st.omegaRotDegDay.toFixed(2)}°/天`,
    ];
  }, () => ({ lonDeg }));

  return handle;
}
