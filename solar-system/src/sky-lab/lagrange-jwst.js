import { createViewer } from './viewer.js';
import { surface } from './graphics.js';
import {
  DISPLAY_LAGRANGE,
  SUN_EARTH_LAGRANGE,
  JWST_HALO_PERIOD_DAYS,
  EARTH_UMBRA_LENGTH_KM,
  jwstHaloStateAt,
  sampleJwstHalo,
  samplePotentialGrid,
  DISPLAY_MU,
  simulateLagrangeRelease,
} from './lagrange-jwst-model.js';
import './lagrange-jwst.css';

export { observation } from '../observing/lagrange-jwst.js';

export function openLagrangeJwst({ signal, onClose }) {
  const maxStep = 180; // 1 day per step across 180-day JWST halo orbit
  const haloSamples = sampleJwstHalo(180).points;
  const potGrid = samplePotentialGrid(84, 84, 1.48);

  let selectedPoint = 'L2';
  let releaseTrail = simulateLagrangeRelease('L2', { mu: DISPLAY_MU });

  const viewer = createViewer({ signal, onClose }, {
    id: 'lagrange-jwst',
    eyebrow: 'CR3BP ROCHE POTENTIAL // JWST AT L2',
    title: '拉格朗日点与 JWST 晕轨道实验台',
    hint: '左图放大了地球质量占比，切换平衡点可比较扰动轨迹。拖动时间，在右图查看韦布如何避开地影。',
    stage: `<div class="lj-stage">
      <div class="lj-panel"><span class="lj-badge">限制性三体有效洛希势能与 L1–L5 扰动试验</span><canvas class="lj-pot"></canvas></div>
      <div class="lj-panel"><span class="lj-badge">JWST 绕日地 L2 晕轨道（Y–Z 正面投影与地影）</span><canvas class="lj-halo"></canvas></div>
    </div>`,
    options: `
      <button type="button" data-lj="L1" aria-pressed="false">L1</button>
      <button type="button" data-lj="L2" aria-pressed="true">L2 (JWST)</button>
      <button type="button" data-lj="L4" aria-pressed="false">L4 (稳定)</button>
      <button type="button" data-lj="L5" aria-pressed="false">L5 (稳定)</button>
    `,
    max: maxStep,
    initial: 25,
    duration: 14000,
    ticks: [0, 45, 90, 135],
    label: 'JWST 晕轨道周期（180 天）',
    start: '第 0 天',
    end: '第 180 天',
    previous: '前 1 天',
    next: '后 1 天',
    notes: `
      <h3>为什么 JWST 要绕着 L2 转大圈，而不停在 L2 正中央？</h3>
      <p>在日地圆型限制性三体问题中，<strong>L1、L2、L3</strong> 属于势能鞍点，受微小扰动即会漂离，因此 JWST 需定期微量点火维持轨道；而 <strong>L4、L5</strong>（与日地呈等边三角形）在科里奥利力作用下长期稳定。</p>
      <p>JWST 运行在距地球约 <strong>150 万 km</strong>、半径 25–83 万 km 的三维晕轨道上，本模型中避开了地球半影，有助于持续供电和保持热环境稳定（未模拟月影），同时五层遮阳罩能把太阳、地球和月球全部挡在热侧。</p>
    `,
    links: [
      ['https://webb.nasa.gov/content/about/orbit.html', 'NASA · 詹姆斯·韦布空间望远镜 L2 轨道'],
    ],
  });

  const potCanvas = viewer.$('.lj-pot');
  const haloCanvas = viewer.$('.lj-halo');

  for (const pid of ['L1', 'L2', 'L4', 'L5']) {
    const btn = viewer.$(`[data-lj="${pid}"]`);
    btn.addEventListener('click', () => {
      selectedPoint = pid;
      releaseTrail = simulateLagrangeRelease(pid, { mu: DISPLAY_MU });
      for (const id2 of ['L1', 'L2', 'L4', 'L5']) {
        viewer.$(`[data-lj="${id2}"]`).setAttribute('aria-pressed', String(id2 === pid));
      }
      viewer.update();
    });
  }

  const handle = viewer.open((step) => {
    const day = (step / maxStep) * JWST_HALO_PERIOD_DAYS;
    const jwst = jwstHaloStateAt(day);

    // 1. Left panel: Roche potential field + L1-L5 + perturbed release trajectory
    const { ctx, w, h } = surface(potCanvas);
    ctx.clearRect(0, 0, w, h);
    const cx = w * 0.5, cy = h * 0.53;
    const scale = Math.min(w, h) * 0.31;
    const mapXY = (x, y) => [cx + x * scale, cy - y * scale];

    // Draw subtle potential field cells
    const { nx, ny, extent, values } = potGrid;
    const cellW = (2 * extent * scale) / nx;
    const cellH = (2 * extent * scale) / ny;
    for (let j = 0; j < ny; j++) {
      const yVal = -extent + (j / (ny - 1)) * 2 * extent;
      for (let i = 0; i < nx; i++) {
        const xVal = -extent + (i / (nx - 1)) * 2 * extent;
        const v = values[j * nx + i];
        // Highlight contour bands gently
        const band = Math.abs((v * 5.2) % 1);
        const contour = band < 0.09 ? 0.20 : 0.0;
        const shade = Math.max(0, Math.min(1, (v - 1.45) / 1.4));
        const [px, py] = mapXY(xVal, yVal);
        ctx.fillStyle = `rgba(${Math.round(35 + shade * 65)}, ${Math.round(72 + shade * 95)}, ${Math.round(138 + shade * 100)}, ${(0.06 + shade * 0.16 + contour).toFixed(3)})`;
        ctx.fillRect(px - cellW * 0.5, py - cellH * 0.5, cellW + 0.8, cellH + 0.8);
      }
    }

    // Sun & Earth
    const [sx, sy] = mapXY(-0.02, 0);
    const [ex, ey] = mapXY(0.98, 0);
    ctx.fillStyle = '#ffcc66';
    ctx.beginPath(); ctx.arc(sx, sy, 9, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#5bb3ff';
    ctx.beginPath(); ctx.arc(ex, ey, 5.5, 0, Math.PI * 2); ctx.fill();

    // L1-L5 markers
    for (const pt of DISPLAY_LAGRANGE) {
      const [lx, ly] = mapXY(pt.x, pt.y);
      const isSel = pt.id === selectedPoint;
      ctx.strokeStyle = isSel ? '#fc3d21' : (pt.stable ? '#4ade80' : '#facc15');
      ctx.lineWidth = isSel ? 2.4 : 1.5;
      ctx.beginPath();
      ctx.arc(lx, ly, isSel ? 6.5 : 4.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#eef4ff';
      ctx.font = '600 10.5px ui-monospace, Consolas, monospace';
      ctx.fillText(pt.id, lx + 8, ly + 4);
    }

    // Perturbation test trajectory
    if (releaseTrail?.trail?.length) {
      ctx.strokeStyle = selectedPoint === 'L4' || selectedPoint === 'L5' ? '#4ade80' : '#ff7b66';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      const showN = Math.max(2, Math.round((step / maxStep) * releaseTrail.trail.length));
      for (let i = 0; i < showN; i++) {
        const p = releaseTrail.trail[i];
        const [px, py] = mapXY(p.x, p.y);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }

    const realPt = SUN_EARTH_LAGRANGE.find((p) => p.id === selectedPoint);
    ctx.fillStyle = '#d5e4f8';
    ctx.font = '11px ui-monospace, Consolas, monospace';
    ctx.fillText(`${selectedPoint}: ${realPt?.stable ? '稳定平衡（科里奥利力束缚）' : '鞍点不稳定（需定期微推力维持）'}`, 12, h - 12);

    // 2. Right panel: JWST Halo orbit Y-Z plane viewed from Earth along Sun-Earth line
    const { ctx: c2, w: w2, h: h2 } = surface(haloCanvas);
    c2.clearRect(0, 0, w2, h2);
    const cx2 = w2 * 0.5, cy2 = h2 * 0.52;
    const kmScale = Math.min(w2, h2) * 0.36 / 900000;

    // Earth penumbra circle at L2 (~13,500 km radius, drawn slightly enlarged for clarity with label)
    const penR = Math.max(8, jwst.penumbraKm * kmScale * 4);
    c2.fillStyle = 'rgba(80, 110, 165, 0.22)';
    c2.beginPath();
    c2.arc(cx2, cy2, penR, 0, Math.PI * 2);
    c2.fill();
    c2.strokeStyle = 'rgba(130, 165, 220, 0.45)';
    c2.setLineDash([3, 3]);
    c2.stroke();
    c2.setLineDash([]);
    c2.fillStyle = '#9db5d8';
    c2.font = '10px ui-monospace, Consolas, monospace';
    c2.fillText('L2 / 地影区', cx2 - 28, cy2 + penR + 13);

    // Halo ellipse
    c2.strokeStyle = 'rgba(244, 114, 182, 0.42)';
    c2.lineWidth = 1.8;
    c2.beginPath();
    haloSamples.forEach((pt, idx) => {
      const x = cx2 + pt.yKm * kmScale;
      const y = cy2 - pt.zKm * kmScale;
      if (idx === 0) c2.moveTo(x, y);
      else c2.lineTo(x, y);
    });
    c2.closePath();
    c2.stroke();

    // JWST current marker
    const jx = cx2 + jwst.yKm * kmScale;
    const jy = cy2 - jwst.zKm * kmScale;
    c2.fillStyle = '#f472b6';
    c2.beginPath();
    c2.arc(jx, jy, 6.5, 0, Math.PI * 2);
    c2.fill();
    c2.fillStyle = '#fff';
    c2.font = '600 11px ui-monospace, Consolas, monospace';
    c2.fillText('JWST', jx + 9, jy + 4);

    c2.fillStyle = '#cfe0f5';
    c2.fillText(`距地 ${(jwst.distEarthKm / 10000).toFixed(1)} 万 km · 距轴心 ${(jwst.offAxisKm / 10000).toFixed(1)} 万 km`, 12, h2 - 28);
    c2.fillStyle = '#8ef5c8';
    c2.fillText(`地影本影尽头 ${(EARTH_UMBRA_LENGTH_KM / 10000).toFixed(1)} 万 km · 热侧 ${jwst.hotTempK} K / 冷侧 ${jwst.coldTempK} K`, 12, h2 - 12);

    return [
      `第 ${day.toFixed(0)} 天 · ${selectedPoint}`,
      `韦布距地 ${(jwst.distEarthKm / 10000).toFixed(1)} 万 km · 单程光行时 ${jwst.lightTimeSec.toFixed(2)} 秒`,
    ];
  }, () => ({ selectedPoint }));

  return handle;
}
