import { createViewer } from './viewer.js';
import { surface } from './graphics.js';
import {
  SEASONS_DAYS,
  SEASON_LOCATIONS,
  seasonStateAt,
  sampleSeasonYear,
} from './earth-seasons-model.js';
import './earth-seasons.css';

export { observation } from '../observing/earth-seasons.js';

export function openEarthSeasons({ signal, onClose }) {
  let locationId = 'beijing';
  let yearData = sampleSeasonYear(locationId, 182);
  const m = yearData.milestones;
  const ticks = [
    Math.round(m.perihelionDay),
    Math.round(m.marEquinoxDay),
    Math.round(m.junSolsticeDay),
    Math.round(m.aphelionDay),
    Math.round(m.sepEquinoxDay),
    Math.round(m.decSolsticeDay),
  ];

  const viewer = createViewer({ signal, onClose }, {
    id: 'earth-seasons',
    eyebrow: 'AXIAL TILT 23.4° // INSOLATION & DISTANCE',
    title: '黄赤交角与四季日照实验台',
    hint: '切换不同纬度城市，拖动全年滑块对比「正午太阳高度 / 单位面积光束摊开程度」与「日地距离」——一眼看清四季真正成因。',
    stage: `<div class="es-stage">
      <div class="es-panel"><span class="es-badge">正午太阳光束入射角与地面受光面积</span><canvas class="es-beam"></canvas></div>
      <div class="es-panel"><span class="es-badge">全年日照总辐射 Q (MJ/m²) 与日地距离对比</span><canvas class="es-chart"></canvas></div>
    </div>`,
    options: `
      ${SEASON_LOCATIONS.map((loc) => `<button type="button" data-es-loc="${loc.id}" aria-pressed="${loc.id === 'beijing'}">${loc.name} ${loc.tag}</button>`).join('')}
      <button type="button" data-es-jump="peri">1月近日点</button>
      <button type="button" data-es-jump="aph">7月远日点</button>
    `,
    max: SEASONS_DAYS,
    initial: Math.round(m.junSolsticeDay),
    duration: 16000,
    ticks,
    label: '地球全年公转日期（2026 年）',
    start: '2026.01.01',
    end: '2026.12.31',
    previous: '前一天',
    next: '后一天',
    notes: `
      <h3>为什么地球 1 月离太阳最近，北半球反而是冬天？</h3>
      <p>地球轨道离心率只有约 <code>0.0167</code>：1 月初过近日点（约 <code>0.983 AU</code>），7 月初过远日点（约 <code>1.017 AU</code>），距离差仅约 500 万公里，对应的太阳总辐射强度差异约 <strong>±3.4%</strong>。</p>
      <p>真正主宰四季的是地球 <strong>23.44° 的黄赤交角</strong>：它同时改变了两个巨幅因子——① 正午太阳高度角越低，同样一束 1 m² 的阳光斜射到地面被摊开的面积按 <code>1 / sin h</code> 放大，单位面积热流锐减；② 高纬夏季白昼大幅拉长（北京夏至约 15 小时、冬至仅约 9.3 小时，北极圈更出现 24 小时极昼与 0 小时极夜）。两者叠加使北京夏至大气顶层日照能量高达冬至的 <strong>2.8 倍以上</strong>，彻底压倒日地距离的微小变化。</p>
      <p>切换到「悉尼 33.9°S」即可看到南半球四季与北半球完全反相。全部赤纬、日地距离与分至点由 Astronomy Engine 2.1.19 实时解算，日总辐射 Q 按大气顶层解析积分计算（未计当地云量、海陆热惯性与大气散射吸收）。</p>
    `,
    links: [
      ['https://spaceplace.nasa.gov/seasons/en/', 'NASA Space Place · 地球四季的成因'],
      ['https://science.nasa.gov/earth/facts/', 'NASA · 地球轨道与黄赤交角参数'],
    ],
  });

  const beamCanvas = viewer.$('.es-beam');
  const chartCanvas = viewer.$('.es-chart');

  viewer.$('.sl-options').querySelectorAll('[data-es-loc]').forEach((btn) => {
    btn.addEventListener('click', () => {
      locationId = btn.dataset.esLoc;
      yearData = sampleSeasonYear(locationId, 182);
      viewer.$('.sl-options').querySelectorAll('[data-es-loc]').forEach((b) => {
        b.setAttribute('aria-pressed', String(b.dataset.esLoc === locationId));
      });
      viewer.update();
    });
  });
  viewer.$('[data-es-jump="peri"]').addEventListener('click', () => viewer.seek(Math.round(m.perihelionDay)));
  viewer.$('[data-es-jump="aph"]').addEventListener('click', () => viewer.seek(Math.round(m.aphelionDay)));

  const handle = viewer.open((day) => {
    const s = seasonStateAt(day, locationId);

    // 1. Left panel: Solar beam incidence angle on a flat ground patch
    const { ctx: bctx, w: bw, h: bh } = surface(beamCanvas);
    bctx.clearRect(0, 0, bw, bh);
    const groundY = bh * 0.76;
    const cx = bw * 0.5;

    // Horizon ground line
    bctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
    bctx.lineWidth = 2;
    bctx.beginPath();
    bctx.moveTo(24, groundY);
    bctx.lineTo(bw - 24, groundY);
    bctx.stroke();

    if (s.noonAltDeg <= 0.1) {
      bctx.font = '14px system-ui, sans-serif';
      bctx.fillStyle = '#8fd8ff';
      bctx.textAlign = 'center';
      bctx.fillText('极夜：太阳全天位于地平线以下', cx, groundY - 64);
    } else {
      const altRad = s.noonAltDeg * Math.PI / 180;
      const beamW = Math.min(54, bw * 0.14);
      const spreadW = Math.min(bw * 0.72, beamW / Math.max(0.18, Math.sin(altRad)));
      const len = Math.min(bw, bh) * 0.54;
      const dx = -Math.cos(altRad) * len;
      const dy = -Math.sin(altRad) * len;

      // Translucent golden sunbeam ribbon
      const grad = bctx.createLinearGradient(cx + dx, groundY + dy, cx, groundY);
      grad.addColorStop(0, 'rgba(255, 218, 128, 0.12)');
      grad.addColorStop(1, 'rgba(255, 198, 92, 0.45)');
      bctx.fillStyle = grad;
      bctx.beginPath();
      bctx.moveTo(cx - spreadW / 2, groundY);
      bctx.lineTo(cx + spreadW / 2, groundY);
      bctx.lineTo(cx + spreadW / 2 + dx, groundY + dy);
      bctx.lineTo(cx - spreadW / 2 + dx, groundY + dy);
      bctx.closePath();
      bctx.fill();

      // Highlighted ground footprint bar
      bctx.strokeStyle = '#fc553b';
      bctx.lineWidth = 4;
      bctx.beginPath();
      bctx.moveTo(cx - spreadW / 2, groundY);
      bctx.lineTo(cx + spreadW / 2, groundY);
      bctx.stroke();

      // Sun disc along incoming direction
      bctx.fillStyle = '#ffe08a';
      bctx.beginPath();
      bctx.arc(cx + dx * 0.92, groundY + dy * 0.92, 10, 0, Math.PI * 2);
      bctx.fill();

      // Altitude arc & readout
      bctx.strokeStyle = 'rgba(143, 216, 255, 0.65)';
      bctx.lineWidth = 1.4;
      bctx.beginPath();
      bctx.arc(cx, groundY, 36, Math.PI, Math.PI + altRad);
      bctx.stroke();

      bctx.font = '12px ui-monospace, monospace';
      bctx.fillStyle = '#f0f5fc';
      bctx.textAlign = 'center';
      const factorText = Number.isFinite(s.beamAreaFactor) ? `${s.beamAreaFactor.toFixed(2)}× 地面摊开面积` : '掠射';
      bctx.fillText(`正午仰角 ${s.noonAltDeg.toFixed(1)}° · ${factorText}`, cx, groundY + 24);
      bctx.fillStyle = '#ffd38c';
      bctx.fillText(`正午直射通量 ${Math.round(s.peakFluxWm2)} W/m² · 昼长 ${s.daylightHours.toFixed(1)} h`, cx, groundY + 42);
    }

    // 2. Right panel: Annual Daily Insolation Q + Earth-Sun Distance r(t)
    const { ctx: cctx, w: cw, h: ch } = surface(chartCanvas);
    cctx.clearRect(0, 0, cw, ch);
    const padL = 38, padR = 16, padT = 36, padB = 34;
    const gw = Math.max(40, cw - padL - padR);
    const gh = Math.max(40, ch - padT - padB);
    const mx = (d) => padL + (d / SEASONS_DAYS) * gw;
    const myQ = (q) => padT + gh - (Math.min(48, q) / 48) * gh;
    const myR = (rAu) => padT + gh - ((rAu - 0.975) / 0.05) * gh;

    cctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    cctx.beginPath();
    cctx.moveTo(padL, padT);
    cctx.lineTo(padL, padT + gh);
    cctx.lineTo(padL + gw, padT + gh);
    cctx.stroke();

    cctx.font = '10px ui-monospace, monospace';
    cctx.fillStyle = '#8fa6be';
    cctx.textAlign = 'right';
    for (const q of [10, 20, 30, 40]) {
      cctx.fillText(`${q}`, padL - 6, myQ(q) + 3);
    }
    cctx.textAlign = 'center';
    for (const [mDay, lbl] of [[15, '1月'], [90, '4月'], [172, '6月'], [265, '9月'], [355, '12月']]) {
      cctx.fillText(lbl, mx(mDay), padT + gh + 16);
    }

    // Dashed Earth-Sun distance curve (inverted insight: lowest in Jan, highest in Jul!)
    cctx.save();
    cctx.strokeStyle = 'rgba(143, 216, 255, 0.65)';
    cctx.setLineDash([4, 4]);
    cctx.lineWidth = 1.6;
    cctx.beginPath();
    yearData.samples.forEach((pt, idx) => {
      const x = mx(pt.day), y = myR(pt.rAu);
      if (idx === 0) cctx.moveTo(x, y); else cctx.lineTo(x, y);
    });
    cctx.stroke();
    cctx.restore();

    // Solid golden Daily Insolation Q curve
    cctx.strokeStyle = '#ffd36b';
    cctx.lineWidth = 2.4;
    cctx.beginPath();
    yearData.samples.forEach((pt, idx) => {
      const x = mx(pt.day), y = myQ(pt.dailyMJ);
      if (idx === 0) cctx.moveTo(x, y); else cctx.lineTo(x, y);
    });
    cctx.stroke();

    // Current day vertical line & dot
    const curX = mx(s.day);
    cctx.strokeStyle = 'rgba(255, 255, 255, 0.32)';
    cctx.beginPath(); cctx.moveTo(curX, padT); cctx.lineTo(curX, padT + gh); cctx.stroke();
    cctx.fillStyle = '#fc3d21';
    cctx.beginPath(); cctx.arc(curX, myQ(s.dailyMJ), 5, 0, Math.PI * 2); cctx.fill();

    // Legend
    cctx.textAlign = 'left';
    cctx.font = '10px system-ui, sans-serif';
    cctx.fillStyle = '#ffd36b';
    cctx.fillText('— 日照能量 Q (MJ/m²)', padL + 6, padT + 14);
    cctx.fillStyle = '#8fd8ff';
    cctx.fillText('--- 日地距离 r (AU)', padL + 132, padT + 14);

    return [
      `${s.location.name} · ${s.dateStr} · 日照 ${s.dailyMJ.toFixed(1)} MJ/m²`,
      `距日 ${s.rAu.toFixed(4)} AU · 太阳赤纬 ${s.decDeg >= 0 ? '+' : ''}${s.decDeg.toFixed(1)}° · 昼长 ${s.daylightHours.toFixed(1)} 小时`,
    ];
  }, (day) => {
    const s = seasonStateAt(day, locationId);
    return { locationId, dailyMJ: s.dailyMJ, rAu: s.rAu, decDeg: s.decDeg };
  });

  return handle;
}
