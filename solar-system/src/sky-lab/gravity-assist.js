import { createViewer } from './viewer.js';
import { surface } from './graphics.js';
import {
  VOYAGER_START_MS,
  VOYAGER_END_MS,
  VOYAGER_ENCOUNTERS,
  GRAND_TOUR_BODIES,
  voyagerStateAt,
  sampleVoyagerTour,
  solarEscapeSpeedKmS,
} from './gravity-assist-model.js';
import './gravity-assist.css';

export { observation } from '../observing/gravity-assist.js';

export function openGravityAssist({ signal, onClose }) {
  const tour = sampleVoyagerTour(260);
  const totalDays = Math.round((VOYAGER_END_MS - VOYAGER_START_MS) / 86400_000);
  const stepOf = (ms) => Math.round((ms - VOYAGER_START_MS) / 86400_000);
  const ticks = VOYAGER_ENCOUNTERS.slice(1).map(e => stepOf(e.timeMs));
  let showNoAssist = true;

  const viewer = createViewer({ signal, onClose }, {
    id: 'gravity-assist',
    eyebrow: 'VOYAGER 2 GRAND TOUR // 1977–1990',
    title: '引力弹弓实验台',
    hint: '拖动时间对比「借助四大行星引力弹弓」与「无借力对照组」。观察每次飞掠如何把速度抬过逃逸曲线。',
    stage: `<div class="ga-stage">
      <div class="ga-panel"><span class="ga-badge">日心黄道俯视图（平方根径向标尺）</span><canvas class="ga-map"></canvas></div>
      <div class="ga-panel"><span class="ga-badge">日心速率 vs 太阳逃逸速度</span><canvas class="ga-chart"></canvas></div>
    </div>`,
    options: `
      <button type="button" data-ga="counter" aria-pressed="true">无借力对照</button>
      <button type="button" data-ga="enc" data-idx="1">木星 1979</button>
      <button type="button" data-ga="enc" data-idx="2">土星 1981</button>
      <button type="button" data-ga="enc" data-idx="3">天王星 1986</button>
      <button type="button" data-ga="enc" data-idx="4">海王星 1989</button>
    `,
    max: totalDays,
    initial: stepOf(VOYAGER_ENCOUNTERS[1].timeMs),
    duration: 16000,
    ticks,
    label: '旅行者 2 号任务天数（1977–1990）',
    start: '1977.08',
    end: '1990.07',
    previous: '前 1 天',
    next: '后 1 天',
    notes: `
      <h3>为什么火箭不直接把探测器推到海王星？</h3>
      <p>1977 年泰坦三号 E 火箭已接近当时推力上限，但旅行者 2 号离地后的日心初速（约 39.0 km/s）仍低于地球轨道处的太阳逃逸速度（约 41.9 km/s）。如果不借力，它会沿着偏心椭圆在约 6.7 AU 处折返，永远够不到土星（9.6 AU）。</p>
      <p>利用 176 年一遇的四颗外行星连珠几何，旅行者 2 号依次从木星、土星与天王星的公转尾侧高速掠过，在太阳参考系里不断窃取巨行星极微小的公转能量实现剧烈提速与变轨；最后在海王星北极俯冲观测海卫一，开启星际航程。</p>
      <p>行星位置由 Astronomy Engine 2.1.19 真实历元解算，飞掠节点与速度依据 NASA/JPL Voyager 档案；连续曲线用于直观对比逃逸门槛，非精密深空测轨积分。</p>
    `,
    links: [
      ['https://science.nasa.gov/mission/voyager/voyager-2/', 'NASA · Voyager 2 任务档案'],
      ['https://science.nasa.gov/learn/basics-of-space-flight/chapter4-1/', 'NASA JPL · 引力弹弓轨道力学基础'],
    ],
  });

  const mapCanvas = viewer.$('.ga-map');
  const chartCanvas = viewer.$('.ga-chart');
  const counterBtn = viewer.$('[data-ga="counter"]');
  counterBtn.addEventListener('click', () => {
    showNoAssist = !showNoAssist;
    counterBtn.setAttribute('aria-pressed', String(showNoAssist));
    viewer.update();
  });
  viewer.$('.sl-options').querySelectorAll('[data-ga="enc"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.idx);
      viewer.seek(stepOf(VOYAGER_ENCOUNTERS[idx].timeMs));
    });
  });

  const handle = viewer.open((day) => {
    const timeMs = VOYAGER_START_MS + day * 86400_000;
    const s = voyagerStateAt(timeMs);

    // 1. Orbital map
    const { ctx: mctx, w: mw, h: mh } = surface(mapCanvas);
    mctx.clearRect(0, 0, mw, mh);
    const cx = mw / 2, cy = mh * 0.54;
    const maxR = Math.min(mw, mh) * 0.42;
    const mapR = (rAu) => maxR * Math.sqrt(Math.max(0, rAu) / 33.5);

    for (const b of GRAND_TOUR_BODIES) {
      mctx.strokeStyle = 'rgba(180, 206, 236, 0.14)';
      mctx.beginPath(); mctx.arc(cx, cy, mapR(b.radiusAu), 0, Math.PI * 2); mctx.stroke();
    }

    if (showNoAssist) {
      mctx.save();
      mctx.strokeStyle = 'rgba(162, 186, 212, 0.46)';
      mctx.setLineDash([4, 4]);
      mctx.beginPath();
      tour.forEach((pt, idx) => {
        const rr = mapR(pt.noAssist.rAu);
        const x = cx + Math.cos(pt.noAssist.lon) * rr;
        const y = cy - Math.sin(pt.noAssist.lon) * rr;
        if (idx === 0) mctx.moveTo(x, y); else mctx.lineTo(x, y);
      });
      mctx.stroke();
      mctx.restore();
      const nr = mapR(s.noAssist.rAu);
      const nx = cx + Math.cos(s.noAssist.lon) * nr;
      const ny = cy - Math.sin(s.noAssist.lon) * nr;
      mctx.fillStyle = '#9fb6cf';
      mctx.beginPath(); mctx.arc(nx, ny, 4, 0, Math.PI * 2); mctx.fill();
    }

    mctx.strokeStyle = 'rgba(255, 211, 140, 0.25)';
    mctx.lineWidth = 1.6;
    mctx.beginPath();
    tour.forEach((pt, idx) => {
      const rr = mapR(pt.rAu);
      const x = cx + Math.cos(pt.lon) * rr;
      const y = cy - Math.sin(pt.lon) * rr;
      if (idx === 0) mctx.moveTo(x, y); else mctx.lineTo(x, y);
    });
    mctx.stroke();

    mctx.strokeStyle = '#ffd38c';
    mctx.lineWidth = 2.4;
    mctx.beginPath();
    let started = false;
    for (const pt of tour) {
      if (pt.timeMs > timeMs) break;
      const rr = mapR(pt.rAu);
      const x = cx + Math.cos(pt.lon) * rr;
      const y = cy - Math.sin(pt.lon) * rr;
      if (!started) { mctx.moveTo(x, y); started = true; } else mctx.lineTo(x, y);
    }
    const vr = mapR(s.rAu);
    const vx = cx + Math.cos(s.lon) * vr;
    const vy = cy - Math.sin(s.lon) * vr;
    if (started) mctx.lineTo(vx, vy);
    mctx.stroke();

    mctx.fillStyle = '#ffd27a';
    mctx.beginPath(); mctx.arc(cx, cy, 5, 0, Math.PI * 2); mctx.fill();

    for (const pl of s.planets) {
      const rr = mapR(pl.r);
      const px = cx + Math.cos(pl.lon) * rr;
      const py = cy - Math.sin(pl.lon) * rr;
      mctx.fillStyle = pl.color;
      mctx.beginPath(); mctx.arc(px, py, 4.5, 0, Math.PI * 2); mctx.fill();
      mctx.font = '11px system-ui, sans-serif';
      mctx.fillStyle = '#dbe7f5';
      mctx.fillText(pl.name, px + 7, py + 4);
    }

    mctx.fillStyle = '#ffffff';
    mctx.beginPath(); mctx.arc(vx, vy, 4.2, 0, Math.PI * 2); mctx.fill();
    mctx.strokeStyle = s.escaped ? '#4ee39c' : '#fc3d21';
    mctx.lineWidth = 2;
    mctx.beginPath(); mctx.arc(vx, vy, 9, 0, Math.PI * 2); mctx.stroke();

    // 2. Speed vs Escape chart
    const { ctx: cctx, w: cw, h: ch } = surface(chartCanvas);
    cctx.clearRect(0, 0, cw, ch);
    const padL = 38, padR = 16, padT = 36, padB = 30;
    const pw = cw - padL - padR, ph = ch - padT - padB;
    const mx = (rAu) => padL + (Math.min(33, rAu) / 33) * pw;
    const my = (v) => padT + ph - (Math.min(45, v) / 45) * ph;

    // Axes & ticks
    cctx.strokeStyle = 'rgba(255,255,255,0.14)';
    cctx.beginPath();
    cctx.moveTo(padL, padT); cctx.lineTo(padL, padT + ph); cctx.lineTo(padL + pw, padT + ph);
    cctx.stroke();
    cctx.font = '10px ui-monospace, monospace';
    cctx.fillStyle = '#8fa6be';
    for (const v of [10, 20, 30, 40]) {
      cctx.fillText(`${v}`, 8, my(v) + 3);
    }
    for (const r of [5, 10, 20, 30]) {
      cctx.fillText(`${r} AU`, mx(r) - 12, padT + ph + 16);
    }

    // Escape speed curve
    cctx.save();
    cctx.strokeStyle = '#fc553b';
    cctx.setLineDash([5, 4]);
    cctx.lineWidth = 1.6;
    cctx.beginPath();
    for (let r = 1; r <= 33; r += 0.5) {
      if (r === 1) cctx.moveTo(mx(r), my(solarEscapeSpeedKmS(r)));
      else cctx.lineTo(mx(r), my(solarEscapeSpeedKmS(r)));
    }
    cctx.stroke();
    cctx.restore();

    // Voyager 2 speed curve
    cctx.strokeStyle = '#ffd38c';
    cctx.lineWidth = 2.2;
    cctx.beginPath();
    tour.forEach((pt, idx) => {
      if (idx === 0) cctx.moveTo(mx(pt.rAu), my(pt.speedKmS));
      else cctx.lineTo(mx(pt.rAu), my(pt.speedKmS));
    });
    cctx.stroke();

    // Current marker
    cctx.fillStyle = s.escaped ? '#4ee39c' : '#fc3d21';
    cctx.beginPath(); cctx.arc(mx(s.rAu), my(s.speedKmS), 5.5, 0, Math.PI * 2); cctx.fill();

    return [
      `${s.year} · 日心距 ${s.rAu.toFixed(2)} AU`,
      `速率 ${s.speedKmS.toFixed(1)} km/s（逃逸速度 ${s.escapeSpeedKmS.toFixed(1)} km/s · ${s.escaped ? '已达逃逸' : '尚被束缚'}）`,
    ];
  }, (day) => {
    const s = voyagerStateAt(VOYAGER_START_MS + day * 86400_000);
    return { rAu: s.rAu, speedKmS: s.speedKmS, escaped: s.escaped, showNoAssist };
  });

  return handle;
}
