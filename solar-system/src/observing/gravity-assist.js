import {
  VOYAGER_START_MS,
  VOYAGER_END_MS,
  VOYAGER_ENCOUNTERS,
  GRAND_TOUR_BODIES,
  voyagerStateAt,
  sampleVoyagerTour,
  solarEscapeSpeedKmS,
} from '../sky-lab/gravity-assist-model.js';
import { arc, center, date, surface } from './optics.js';

export async function observation({ canvas }) {
  const tour = sampleVoyagerTour(260);
  const jupT = VOYAGER_ENCOUNTERS[1].timeMs;

  // Map heliocentric AU radius with sqrt scaling so inner Earth & outer 30 AU Neptune are both crisp
  const mapRadius = (rAu, maxPx) => maxPx * Math.sqrt(Math.max(0, rAu) / 33.5);

  return {
    kicker: 'VOYAGER 2  /  1977–1989 世纪大巡游',
    tools: '弹弓实验台',
    initial: 0.92,
    duration: 20000,
    steps: ['地球发射', '木土加速', '冲出太阳系'],
    switches: ['日心大巡游', '引力弹弓原理'],
    note: '行星位置取自 Astronomy Engine 实历 · 飞掠速度与节点依据 NASA/JPL 旅行者 2 号档案 · 径向采用平方根标尺以便同屏对比 1–33 AU',
    draw(p, mode, w, h, dpr) {
      const timeMs = arc(p, VOYAGER_START_MS, VOYAGER_ENCOUNTERS[2].timeMs, VOYAGER_END_MS);
      const s = voyagerStateAt(timeMs);
      const ctx = surface(canvas, w, h, dpr);

      if (mode === 1) {
        // Mode 1: Planet-frame vs Sun-frame Gravity Assist vector diagram synced to Jupiter/Saturn flyby!
        const cx = w * 0.5;
        const cy = center(w, h);
        const R = Math.min(w, h) * 0.25;
        const phase = Math.max(0, Math.min(1, p / 2));

        // Planet moving right (+X) along its orbit
        const px = cx + (phase - 0.5) * R * 0.9;
        const py = cy;

        // Draw planet orbital path
        ctx.save();
        ctx.strokeStyle = 'rgba(230, 184, 136, 0.25)';
        ctx.setLineDash([6, 6]);
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(cx - R * 1.6, py); ctx.lineTo(cx + R * 1.6, py); ctx.stroke();
        ctx.setLineDash([]);

        // Jupiter sphere & gravity well rings
        for (const mult of [1.9, 1.35]) {
          ctx.strokeStyle = 'rgba(230, 184, 136, 0.14)';
          ctx.beginPath(); ctx.arc(px, py, R * 0.26 * mult, 0, Math.PI * 2); ctx.stroke();
        }
        const grad = ctx.createRadialGradient(px - 8, py - 8, 4, px, py, R * 0.22);
        grad.addColorStop(0, '#f3d7b3');
        grad.addColorStop(0.6, '#c88d55');
        grad.addColorStop(1, '#5e3d21');
        ctx.fillStyle = grad;
        ctx.beginPath(); ctx.arc(px, py, R * 0.22, 0, Math.PI * 2); ctx.fill();

        // Planet velocity vector v_planet (13.1 km/s)
        ctx.strokeStyle = '#91ceff';
        ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.moveTo(px + R * 0.26, py); ctx.lineTo(px + R * 0.78, py); ctx.stroke();
        ctx.fillStyle = '#91ceff';
        ctx.font = '600 12px system-ui, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText('木星公转 v = 13.1 km/s →', px + R * 0.30, py - 10);

        // Hyperbolic slingshot curve sweeping behind the moving planet
        const pts = [];
        for (let k = 0; k <= 80; k++) {
          const u = k / 80;
          const ang = -2.25 + u * 2.45;
          const dist = R * (0.42 + 1.15 * Math.pow(Math.abs(u - 0.5) * 2, 1.65));
          const sx = px + Math.cos(ang) * dist * 0.9 - (1 - u) * R * 0.25;
          const sy = py + Math.sin(ang) * dist;
          pts.push([sx, sy]);
        }
        ctx.strokeStyle = 'rgba(255, 211, 140, 0.4)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
        ctx.stroke();

        const idx = Math.min(pts.length - 1, Math.round(phase * (pts.length - 1)));
        const [vx, vy] = pts[idx];
        ctx.strokeStyle = '#ffd38c';
        ctx.lineWidth = 3;
        ctx.beginPath();
        for (let i = 0; i <= idx; i++) {
          if (i === 0) ctx.moveTo(pts[i][0], pts[i][1]);
          else ctx.lineTo(pts[i][0], pts[i][1]);
        }
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.arc(vx, vy, 5.5, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#fc3d21';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(vx, vy, 11, 0, Math.PI * 2); ctx.stroke();

        const vSim = phase < 0.45 ? 10.1 : phase > 0.58 ? 20.2 : 10.1 + 10.1 * ((phase - 0.45) / 0.13);
        ctx.fillStyle = '#ffe5b4';
        ctx.font = '600 13px ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`旅行者 2 号 · 日心速率 ${vSim.toFixed(1)} km/s`, vx, vy - 18);
        ctx.restore();

        return {
          reading: `${vSim.toFixed(1)} km/s`,
          head: phase < 0.5 ? '从行星公转尾侧切入引力阱' : '顺着行星公转方向被「甩」出加速',
          detail: '在木星参考系里进出速率不变，但航向被掰向木星前进方向，从而窃取极微量木星轨道动量，日心速度暴涨约 10 km/s。',
        };
      }

      // Mode 0: Full-screen heliocentric Grand Tour orbital map + live Speed vs Escape chart
      const cx = w >= 720 ? w * 0.40 : w * 0.5;
      const cy = center(w, h);
      const maxR = Math.min(w >= 720 ? w * 0.34 : w * 0.43, h * 0.34);

      ctx.save();
      // Orbit guide rings
      for (const b of GRAND_TOUR_BODIES) {
        const rr = mapRadius(b.radiusAu, maxR);
        ctx.strokeStyle = 'rgba(180, 206, 236, 0.14)';
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(cx, cy, rr, 0, Math.PI * 2); ctx.stroke();
      }

      // Counterfactual "No Gravity Assist" closed ellipse (dashed cool gray)
      ctx.strokeStyle = 'rgba(155, 178, 204, 0.42)';
      ctx.setLineDash([4, 5]);
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      tour.forEach((pt, idx) => {
        const rr = mapRadius(pt.noAssist.rAu, maxR);
        const x = cx + Math.cos(pt.noAssist.lon) * rr;
        const y = cy - Math.sin(pt.noAssist.lon) * rr;
        if (idx === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      });
      ctx.stroke();
      ctx.setLineDash([]);

      // Draw no-assist ghost spacecraft dot
      const noR = mapRadius(s.noAssist.rAu, maxR);
      const noX = cx + Math.cos(s.noAssist.lon) * noR;
      const noY = cy - Math.sin(s.noAssist.lon) * noR;
      ctx.fillStyle = 'rgba(176, 198, 222, 0.85)';
      ctx.beginPath(); ctx.arc(noX, noY, 3.8, 0, Math.PI * 2); ctx.fill();
      ctx.font = '11px system-ui, sans-serif';
      ctx.fillStyle = 'rgba(176, 198, 222, 0.85)';
      ctx.textAlign = 'left';
      ctx.fillText('无借力对照组', noX + 8, noY + 4);

      // Full Voyager 2 trajectory (dim ahead, bright golden-white behind)
      ctx.strokeStyle = 'rgba(255, 211, 140, 0.24)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      tour.forEach((pt, idx) => {
        const rr = mapRadius(pt.rAu, maxR);
        const x = cx + Math.cos(pt.lon) * rr;
        const y = cy - Math.sin(pt.lon) * rr;
        if (idx === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      });
      ctx.stroke();

      ctx.strokeStyle = '#ffd38c';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      let started = false;
      for (const pt of tour) {
        if (pt.timeMs > timeMs) break;
        const rr = mapRadius(pt.rAu, maxR);
        const x = cx + Math.cos(pt.lon) * rr;
        const y = cy - Math.sin(pt.lon) * rr;
        if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
      }
      const curR = mapRadius(s.rAu, maxR);
      const vx = cx + Math.cos(s.lon) * curR;
      const vy = cy - Math.sin(s.lon) * curR;
      if (started) ctx.lineTo(vx, vy);
      ctx.stroke();

      // Sun at center
      const sunGrad = ctx.createRadialGradient(cx, cy, 1, cx, cy, 14);
      sunGrad.addColorStop(0, '#fff7dc');
      sunGrad.addColorStop(0.45, '#ffbb55');
      sunGrad.addColorStop(1, 'rgba(255, 160, 40, 0)');
      ctx.fillStyle = sunGrad;
      ctx.beginPath(); ctx.arc(cx, cy, 14, 0, Math.PI * 2); ctx.fill();

      // Real planet positions at current timestamp
      for (const pl of s.planets) {
        const rr = mapRadius(pl.r, maxR);
        const px = cx + Math.cos(pl.lon) * rr;
        const py = cy - Math.sin(pl.lon) * rr;
        ctx.fillStyle = pl.color;
        ctx.beginPath(); ctx.arc(px, py, pl.id === 'Jupiter' ? 5.6 : pl.id === 'Saturn' ? 5.0 : 4.0, 0, Math.PI * 2); ctx.fill();
        ctx.font = '11px system-ui, sans-serif';
        ctx.fillStyle = 'rgba(236, 243, 252, 0.84)';
        ctx.textAlign = 'left';
        ctx.fillText(pl.name, px + 8, py + 4);
      }

      // Active Voyager 2 spacecraft beacon
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(vx, vy, 4.6, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = s.escaped ? '#4ee39c' : '#fc3d21';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(vx, vy, 10, 0, Math.PI * 2); ctx.stroke();

      // Live Speed vs Solar Escape Velocity chart on the right (wide screens)
      if (w >= 640 && h >= 360) {
        const cw = Math.min(276, w * 0.30);
        const ch = Math.min(180, h * 0.31);
        const gx = w - Math.max(24, w * 0.04) - cw;
        const gy = Math.max(82, h * 0.17);
        ctx.fillStyle = 'rgba(6, 10, 18, 0.78)';
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.roundRect(gx, gy, cw, ch, 12); ctx.fill(); ctx.stroke();

        const padL = 34, padR = 14, padT = 28, padB = 24;
        const plotW = cw - padL - padR;
        const plotH = ch - padT - padB;
        const mapX = (rAu) => gx + padL + (Math.min(33, rAu) / 33) * plotW;
        const mapY = (v) => gy + padT + plotH - (Math.min(45, v) / 45) * plotH;

        // Escape speed curve v_esc(r)
        ctx.strokeStyle = 'rgba(252, 61, 33, 0.75)';
        ctx.setLineDash([4, 4]);
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        for (let rAu = 1; rAu <= 33; rAu += 0.5) {
          const x = mapX(rAu), y = mapY(solarEscapeSpeedKmS(rAu));
          if (rAu === 1) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.setLineDash([]);

        // Voyager speed profile
        ctx.strokeStyle = '#ffd38c';
        ctx.lineWidth = 2;
        ctx.beginPath();
        tour.forEach((pt, idx) => {
          const x = mapX(pt.rAu), y = mapY(pt.speedKmS);
          if (idx === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        });
        ctx.stroke();

        // Current point marker
        const mx = mapX(s.rAu), my = mapY(s.speedKmS);
        ctx.fillStyle = s.escaped ? '#4ee39c' : '#fc3d21';
        ctx.beginPath(); ctx.arc(mx, my, 4.5, 0, Math.PI * 2); ctx.fill();

        ctx.font = '10px ui-monospace, monospace';
        ctx.fillStyle = '#dce8f6';
        ctx.textAlign = 'left';
        ctx.fillText('日心速率 vs 太阳逃逸速度 (km/s)', gx + 12, gy + 17);
        ctx.fillStyle = '#fc7863';
        ctx.fillText('虚线: 逃逸速度', gx + padL + 4, gy + ch - 8);
        ctx.fillStyle = '#ffd38c';
        ctx.textAlign = 'right';
        ctx.fillText('实线: 旅行者 2 号', gx + cw - 10, gy + ch - 8);
      }
      ctx.restore();

      const status = s.escaped ? '已超太阳逃逸速度' : '尚被太阳引力束缚';
      const detail = timeMs < jupT
        ? `${date(timeMs)} · 无木星借力最高只到 ~5.5 AU 就会被太阳拉回。`
        : `${date(timeMs)} · ${s.nearestDays < 240 ? s.nearestEncounter.name + '：' : ''}${s.nearestEncounter.note}`;

      return {
        reading: `${s.rAu.toFixed(1)} AU · ${s.speedKmS.toFixed(1)} km/s`,
        head: `${status}（逃逸门槛 ${s.escapeSpeedKmS.toFixed(1)} km/s）`,
        detail,
      };
    },
    dispose() {},
  };
}
