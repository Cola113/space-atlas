import { createViewer } from './viewer.js';
import { surface } from './graphics.js';
import { discs } from '../observing/disc.js';
import {
  LAPLACE_START_MS,
  LAPLACE_SPAN_DAYS,
  GALILEAN_META,
  laplaceStateAt,
  sampleLaplaceCycle,
} from './laplace-resonance-model.js';
import './laplace-resonance.css';

export { observation } from '../observing/laplace-resonance.js';

export function openLaplaceResonance({ signal, onClose }) {
  const cycle = sampleLaplaceCycle(284);
  const maxStep = 284; // 1.2-hour steps over 14.2 days
  const stepOf = (ms) => Math.round(((ms - LAPLACE_START_MS) / (LAPLACE_SPAN_DAYS * 86400_000)) * maxStep);
  const firstIoEu = cycle.ioEuropaHits[0] ? stepOf(cycle.ioEuropaHits[0].timeMs) : 35;
  const firstEuGa = cycle.europaGanymedeHits[0] ? stepOf(cycle.europaGanymedeHits[0].timeMs) : 90;
  const ticks = [
    ...cycle.ioEuropaHits.slice(0, 4).map((h) => stepOf(h.timeMs)),
    ...cycle.europaGanymedeHits.slice(0, 2).map((h) => stepOf(h.timeMs)),
  ];

  let sphere = null;
  let showCallisto = true;

  const viewer = createViewer({ signal, onClose }, {
    id: 'laplace-resonance',
    eyebrow: 'GALILEAN 1:2:4 RESONANCE // IMCCE L1.2',
    title: '木卫拉普拉斯共振实验台',
    hint: '拖动时间观察木卫一、二、三的 4:2:1 公转节拍。右侧实时检验拉普拉斯相位角 Φ = λ₁ − 3λ₂ + 2λ₃ 是否始终锁在 180°。',
    stage: `<div class="lr-stage">
      <div class="lr-panel"><span class="lr-badge">木星赤道北极俯视（IMCCE L1.2 实历）</span><canvas class="lr-orbit"></canvas></div>
      <div class="lr-panel"><span class="lr-badge">轨道黄经与拉普拉斯相位角 Φ_L</span><canvas class="lr-phase"></canvas></div>
    </div>`,
    options: `
      <button type="button" data-lr="callisto" aria-pressed="true">含木卫四对照</button>
      <button type="button" data-lr="ioeu">跳至一/二交会</button>
      <button type="button" data-lr="euga">跳至二/三交会</button>
    `,
    max: maxStep,
    initial: firstIoEu,
    duration: 16000,
    ticks,
    label: '木卫拉普拉斯共振时间（14.2 天）',
    start: '第 0 天',
    end: '第 14.2 天',
    previous: '前 1.2 小时',
    next: '后 1.2 小时',
    notes: `
      <h3>什么是拉普拉斯 1:2:4 轨道共振？</h3>
      <p>木卫三（Ganymede）每绕木星公转 <strong>1 圈</strong>（7.155 天），木卫二（Europa）恰好公转 <strong>2 圈</strong>（3.551 天），木卫一（Io）恰好公转 <strong>4 圈</strong>（1.769 天）。三者的平均运动满足精确的拉普拉斯关系：<code>n₁ − 3n₂ + 2n₃ = 0</code>。</p>
      <p>更奇妙的是它们的经度相位恒定锁定在 <code>Φ_L = λ₁ − 3λ₂ + 2λ₃ ≈ 180°</code>。因此每当木卫一与木卫二在同侧交会时，木卫三必然位于另一侧——三颗卫星<strong>永远不可能在木星同侧连成一线</strong>。</p>
      <p>这种周期性的定点引力拉扯使三颗卫星保持微小偏心率，不断揉搓其内部岩石与冰壳：它直接造就了木卫一太阳系最剧烈的火山活动，也维持了木卫二冰壳下方全球液态海洋的温暖。最外侧的木卫四未参与此共振。</p>
      <p>全部卫星位置由 Astronomy Engine 2.1.19 的 IMCCE L1.2 理论实时解算，投影至 IAU 木星北极赤道面。</p>
    `,
    links: [
      ['https://science.nasa.gov/jupiter/jupiter-moons/', 'NASA · 木星伽利略卫星系统'],
      ['https://ssd.jpl.nasa.gov/sats/elem/', 'JPL · 卫星平均轨道根数与周期'],
    ],
  });

  const orbitCanvas = viewer.$('.lr-orbit');
  const phaseCanvas = viewer.$('.lr-phase');
  const callistoBtn = viewer.$('[data-lr="callisto"]');

  callistoBtn.addEventListener('click', () => {
    showCallisto = !showCallisto;
    callistoBtn.setAttribute('aria-pressed', String(showCallisto));
    viewer.update();
  });
  viewer.$('[data-lr="ioeu"]').addEventListener('click', () => viewer.seek(firstIoEu));
  viewer.$('[data-lr="euga"]').addEventListener('click', () => viewer.seek(firstEuGa));

  void discs(['jupiter'], viewer.signal).then((d) => {
    sphere = d;
    viewer.update();
  }).catch(() => {});

  const handle = viewer.open((step) => {
    const timeMs = LAPLACE_START_MS + (step / maxStep) * LAPLACE_SPAN_DAYS * 86400_000;
    const s = laplaceStateAt(timeMs);

    // 1. Left panel: top-down Jovian orbital plane
    const { ctx: octx, w: ow, h: oh } = surface(orbitCanvas);
    octx.clearRect(0, 0, ow, oh);
    const cx = ow / 2, cy = oh * 0.53;
    const maxR = Math.min(ow, oh) * 0.41;
    const maxRj = showCallisto ? 27.5 : 16.2;
    const mapR = (rj) => maxR * Math.pow(rj / maxRj, 0.82);

    const visibleMeta = showCallisto ? GALILEAN_META : GALILEAN_META.slice(0, 3);
    for (const m of visibleMeta) {
      octx.strokeStyle = m.resonant ? 'rgba(155, 200, 245, 0.24)' : 'rgba(155, 175, 205, 0.12)';
      octx.setLineDash(m.resonant ? [] : [4, 4]);
      octx.beginPath();
      octx.arc(cx, cy, mapR(m.aRj), 0, Math.PI * 2);
      octx.stroke();
    }
    octx.setLineDash([]);

    const jupR = Math.max(12, maxR * 0.14);
    if (sphere) {
      sphere.draw(octx, 'jupiter', cx, cy, jupR, [0.42, -0.22, 0.88], 0);
    } else {
      octx.fillStyle = '#c89b6e';
      octx.beginPath();
      octx.arc(cx, cy, jupR, 0, Math.PI * 2);
      octx.fill();
    }

    for (const meta of visibleMeta) {
      const m = s.moons[meta.id];
      const rr = mapR(m.rRj);
      const x = cx + Math.cos(m.lonRad) * rr;
      const y = cy - Math.sin(m.lonRad) * rr;
      if (meta.resonant) {
        octx.strokeStyle = meta.color + '44';
        octx.lineWidth = 1.2;
        octx.beginPath();
        octx.moveTo(cx, cy);
        octx.lineTo(x, y);
        octx.stroke();
      }
      octx.fillStyle = meta.color;
      octx.beginPath();
      octx.arc(x, y, meta.id === 'ganymede' ? 5.2 : 4.5, 0, Math.PI * 2);
      octx.fill();
      octx.font = '11px system-ui, sans-serif';
      octx.fillStyle = '#e8f1fb';
      octx.textAlign = x >= cx ? 'left' : 'right';
      octx.fillText(`${meta.name}`, x + (x >= cx ? 7 : -7), y + 4);
    }

    // 2. Right panel: Laplace phase Phi_L vs 180 deg + pairwise separation curves
    const { ctx: pctx, w: pw, h: ph } = surface(phaseCanvas);
    pctx.clearRect(0, 0, pw, ph);
    const padL = 42, padR = 14, padT = 36, padB = 34;
    const gw = Math.max(40, pw - padL - padR);
    const gh = Math.max(40, ph - padT - padB);
    const mx = (day) => padL + (day / LAPLACE_SPAN_DAYS) * gw;
    const my = (deg) => padT + gh - (deg / 360) * gh;

    pctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    pctx.beginPath();
    pctx.moveTo(padL, padT);
    pctx.lineTo(padL, padT + gh);
    pctx.lineTo(padL + gw, padT + gh);
    pctx.stroke();

    pctx.font = '10px ui-monospace, monospace';
    pctx.fillStyle = '#8fa6be';
    pctx.textAlign = 'right';
    for (const deg of [0, 90, 180, 270, 360]) {
      pctx.fillText(`${deg}°`, padL - 6, my(deg) + 3);
    }
    pctx.textAlign = 'center';
    for (const day of [0, 3.55, 7.15, 10.7, 14.2]) {
      pctx.fillText(`${day.toFixed(1)}d`, mx(day), padT + gh + 16);
    }

    // 180 deg theoretical lock line
    pctx.save();
    pctx.strokeStyle = 'rgba(252, 61, 33, 0.55)';
    pctx.setLineDash([5, 4]);
    pctx.beginPath();
    pctx.moveTo(padL, my(180));
    pctx.lineTo(padL + gw, my(180));
    pctx.stroke();
    pctx.restore();

    // Io-Europa separation curve (shows 4:2 beat)
    pctx.strokeStyle = 'rgba(255, 208, 107, 0.45)';
    pctx.lineWidth = 1.4;
    pctx.beginPath();
    cycle.samples.forEach((pt, i) => {
      const x = mx(pt.elapsedDays), y = my(pt.ioEuropaSep);
      if (i === 0) pctx.moveTo(x, y); else pctx.lineTo(x, y);
    });
    pctx.stroke();

    // Actual Phi_L curve locked cleanly to 180 deg
    pctx.strokeStyle = '#8fd8ff';
    pctx.lineWidth = 2.4;
    pctx.beginPath();
    cycle.samples.forEach((pt, i) => {
      const x = mx(pt.elapsedDays), y = my(pt.phiLaplaceDeg);
      if (i === 0) pctx.moveTo(x, y); else pctx.lineTo(x, y);
    });
    pctx.stroke();

    // Current time cursor
    const cxPos = mx(s.elapsedDays);
    pctx.strokeStyle = 'rgba(255, 255, 255, 0.32)';
    pctx.lineWidth = 1;
    pctx.beginPath();
    pctx.moveTo(cxPos, padT);
    pctx.lineTo(cxPos, padT + gh);
    pctx.stroke();

    pctx.fillStyle = '#fc3d21';
    pctx.beginPath();
    pctx.arc(cxPos, my(s.phiLaplaceDeg), 5, 0, Math.PI * 2);
    pctx.fill();

    // Legend
    pctx.textAlign = 'left';
    pctx.font = '10px system-ui, sans-serif';
    pctx.fillStyle = '#8fd8ff';
    pctx.fillText('— Φ_L (锁定 180°)', padL + 8, padT + 14);
    pctx.fillStyle = '#ffd06b';
    pctx.fillText('— 木卫一/二夹角 (每次归零即交会)', padL + 116, padT + 14);

    const dateStr = new Date(timeMs).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
    return [
      `Φ_L = ${s.phiLaplaceDeg.toFixed(1)}° · 一/二夹角 ${s.ioEuropaSep.toFixed(0)}°`,
      `${dateStr} · 圈数比 ${s.orbits.io.toFixed(1)} : ${s.orbits.europa.toFixed(1)} : ${s.orbits.ganymede.toFixed(1)}`,
    ];
  }, (step) => {
    const s = laplaceStateAt(LAPLACE_START_MS + (step / maxStep) * LAPLACE_SPAN_DAYS * 86400_000);
    return { phiLaplaceDeg: s.phiLaplaceDeg, ioEuropaSep: s.ioEuropaSep, showCallisto };
  });

  return {
    snapshot: handle.snapshot,
    dispose() {
      sphere?.dispose();
      handle.dispose();
    },
  };
}
