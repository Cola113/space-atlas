import { createViewer } from './viewer.js';
import { surface } from './graphics.js';
import { discs } from '../observing/disc.js';
import {
  LIBRATION_START_MS,
  LIBRATION_SPAN_DAYS,
  librationAt,
  sampleLunation,
} from './lunar-libration-model.js';
import './lunar-libration.css';

export { observation } from '../observing/lunar-libration.js';

export function openLunarLibration({ signal, onClose }) {
  const lunation = sampleLunation(112);
  const perigeeStep = Math.round((lunation.perigee.timeMs - LIBRATION_START_MS) / (86400_000 / 4));
  const apogeeStep = Math.round((lunation.apogee.timeMs - LIBRATION_START_MS) / (86400_000 / 4));
  const maxStep = LIBRATION_SPAN_DAYS * 4; // 6-hour steps over 28 days

  let sphere = null;
  let fullLit = true;
  let showGrid = true;

  const viewer = createViewer({ signal, onClose }, {
    id: 'lunar-libration',
    eyebrow: 'LUNAR LIBRATION // 28 DAYS',
    title: '月球天平动实验台',
    hint: '拖动滑块看一个月内月球如何「摇头点头」与胀缩。右侧同步展示椭圆轨道与天平动曲线。',
    stage: `<div class="ll-stage">
      <div class="ll-panel"><span class="ll-badge">望远镜实景 · 固定角比例</span><canvas class="ll-moon"></canvas></div>
      <div class="ll-panel"><span class="ll-badge">地月椭圆轨道与天平动轨迹</span><canvas class="ll-orbit"></canvas></div>
    </div>`,
    options: `
      <button type="button" data-ll="lit" aria-pressed="true">全照明看边缘</button>
      <button type="button" data-ll="grid" aria-pressed="true">地标与参考圈</button>
      <button type="button" data-ll="perigee">近地点</button>
      <button type="button" data-ll="apogee">远地点</button>
    `,
    max: maxStep,
    initial: Math.min(maxStep, perigeeStep),
    duration: 14000,
    ticks: [perigeeStep, apogeeStep],
    label: '月球天平动时间（6 小时步进）',
    start: '2026.09.01',
    end: '2026.09.29',
    previous: '前 6 小时',
    next: '后 6 小时',
    notes: `
      <h3>为什么潮汐锁定的月球还能看到 59% 表面？</h3>
      <p>月球自转角速度几乎恒定，但公转轨道是偏心率约 0.055 的椭圆——近地点跑得快、远地点跑得慢，导致自转与公转瞬时不同步，产生约 ±7° 的<strong>经度天平动（左右摇头）</strong>。</p>
      <p>同时，月球自转轴相对白道面倾斜约 6.68°，使我们在一个月里交替多看一点北极与南极，形成约 ±6.7° 的<strong>纬度天平动（上下点头）</strong>。叠加日出日落周期，地球观测者累计可见约 59% 的月面。</p>
      <p>位置与朝向采用 Astronomy Engine 2.1.19 地心月球星历与 NAIF IAU PCK00011 月球自转模型，未计约 0.02° 量级的微小物理天平动和地面观测站视差（周日天平动）。</p>
    `,
    links: [
      ['https://science.nasa.gov/moon/tidal-locking/', 'NASA · 同步潮汐锁定与天平动'],
      ['https://naif.jpl.nasa.gov/pub/naif/generic_kernels/pck/pck00011.tpc', 'NAIF PCK00011 月球姿态系数'],
    ],
  });

  const moonCanvas = viewer.$('.ll-moon');
  const orbitCanvas = viewer.$('.ll-orbit');
  const litBtn = viewer.$('[data-ll="lit"]');
  const gridBtn = viewer.$('[data-ll="grid"]');

  litBtn.addEventListener('click', () => {
    fullLit = !fullLit;
    litBtn.setAttribute('aria-pressed', String(fullLit));
    litBtn.textContent = fullLit ? '全照明看边缘' : '真实月相';
    viewer.update();
  });
  gridBtn.addEventListener('click', () => {
    showGrid = !showGrid;
    gridBtn.setAttribute('aria-pressed', String(showGrid));
    viewer.update();
  });
  viewer.$('[data-ll="perigee"]').addEventListener('click', () => viewer.seek(perigeeStep));
  viewer.$('[data-ll="apogee"]').addEventListener('click', () => viewer.seek(apogeeStep));

  void discs(['moon'], viewer.signal).then((d) => {
    sphere = d;
    viewer.update();
  }).catch(() => {});

  const handle = viewer.open((step) => {
    const timeMs = LIBRATION_START_MS + step * 6 * 3600_000;
    const s = librationAt(timeMs);

    // 1. Left panel: live 4K Moon disc
    const { ctx: mctx, w: mw, h: mh } = surface(moonCanvas);
    mctx.clearRect(0, 0, mw, mh);
    const cx = mw / 2, cy = mh / 2;
    const maxR = Math.min(mw, mh) * 0.39;
    const r = maxR * (s.angularDiameterArcmin / lunation.perigee.angularDiameterArcmin);
    const rMin = maxR * (lunation.apogee.angularDiameterArcmin / lunation.perigee.angularDiameterArcmin);

    if (showGrid) {
      mctx.save();
      mctx.setLineDash([4, 5]);
      mctx.strokeStyle = 'rgba(157, 195, 234, 0.34)';
      mctx.beginPath(); mctx.arc(cx, cy, maxR, 0, Math.PI * 2); mctx.stroke();
      mctx.strokeStyle = 'rgba(255, 211, 140, 0.25)';
      mctx.beginPath(); mctx.arc(cx, cy, rMin, 0, Math.PI * 2); mctx.stroke();
      mctx.restore();
    }

    if (sphere) {
      sphere.draw(mctx, 'moon', cx, cy, r, fullLit ? [0.12, -0.1, 0.988] : s.light, 0, s.matrix);
    } else {
      mctx.fillStyle = '#333b48';
      mctx.beginPath(); mctx.arc(cx, cy, r, 0, Math.PI * 2); mctx.fill();
    }

    if (showGrid) {
      for (const f of s.features) {
        if (f.z <= 0.05) continue;
        const fx = cx + f.x * r, fy = cy + f.y * r;
        mctx.fillStyle = f.id === 'crisium' || f.id === 'grimaldi' ? '#fc3d21' : '#8fd3ff';
        mctx.beginPath(); mctx.arc(fx, fy, 3.5, 0, Math.PI * 2); mctx.fill();
        mctx.font = '11px system-ui, sans-serif';
        mctx.textAlign = f.x >= 0 ? 'left' : 'right';
        mctx.fillStyle = '#f0f5fc';
        mctx.fillText(f.name, fx + (f.x >= 0 ? 8 : -8), fy + 4);
      }
    }

    // 2. Right panel: Lissajous libration curve + orbital speed cue
    const { ctx: octx, w: ow, h: oh } = surface(orbitCanvas);
    octx.clearRect(0, 0, ow, oh);
    const ox = ow / 2, oy = oh * 0.54;
    const scale = Math.min(ow, oh * 0.8) * 0.044;

    octx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    octx.lineWidth = 1;
    octx.beginPath();
    octx.moveTo(ox - 9 * scale, oy); octx.lineTo(ox + 9 * scale, oy);
    octx.moveTo(ox, oy - 9 * scale); octx.lineTo(ox, oy + 9 * scale);
    octx.stroke();

    octx.strokeStyle = 'rgba(145, 206, 255, 0.65)';
    octx.lineWidth = 1.6;
    octx.beginPath();
    lunation.samples.forEach((pt, idx) => {
      const px = ox + pt.librationLonDeg * scale;
      const py = oy - pt.librationLatDeg * scale;
      if (idx === 0) octx.moveTo(px, py); else octx.lineTo(px, py);
    });
    octx.stroke();

    const curX = ox + s.librationLonDeg * scale;
    const curY = oy - s.librationLatDeg * scale;
    octx.fillStyle = '#fc3d21';
    octx.beginPath(); octx.arc(curX, curY, 5.5, 0, Math.PI * 2); octx.fill();

    octx.font = '11px ui-monospace, monospace';
    octx.fillStyle = '#9db4cc';
    octx.textAlign = 'center';
    octx.fillText('北 +8°', ox, oy - 8.4 * scale - 4);
    octx.fillText('南 −8°', ox, oy + 8.4 * scale + 13);
    octx.textAlign = 'left';
    octx.fillText('东 +8°', ox + 7.2 * scale, oy - 6);
    octx.textAlign = 'right';
    octx.fillText('西 −8°', ox - 7.2 * scale, oy - 6);

    const dateStr = new Date(timeMs).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
    return [
      `经 ${s.librationLonDeg >= 0 ? '+' : ''}${s.librationLonDeg.toFixed(1)}° · 纬 ${s.librationLatDeg >= 0 ? '+' : ''}${s.librationLatDeg.toFixed(1)}°`,
      `${dateStr} · 距地 ${Math.round(s.distanceKm).toLocaleString('en-US')} km · 视直径 ${s.angularDiameterArcmin.toFixed(2)}′`,
    ];
  }, (step) => {
    const s = librationAt(LIBRATION_START_MS + step * 6 * 3600_000);
    return { librationLonDeg: s.librationLonDeg, librationLatDeg: s.librationLatDeg, fullLit, showGrid };
  });

  return {
    snapshot: handle.snapshot,
    dispose() {
      sphere?.dispose();
      handle.dispose();
    },
  };
}
