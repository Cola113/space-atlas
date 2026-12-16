import {
  KEPLER_PRESETS,
  keplerStateAt,
  orbitSummary,
  sampleOrbitEllipse,
  sampleSweptSector,
} from '../sky-lab/kepler-area-model.js';

const FONT_UI = '"Microsoft YaHei", "PingFang SC", system-ui, sans-serif';
const FONT_MONO = 'Consolas, ui-monospace, monospace';

export async function observation({ canvas }) {
  const ctx = canvas.getContext('2d');
  const mars = KEPLER_PRESETS[1];
  const halley = KEPLER_PRESETS[2];
  const earth = KEPLER_PRESETS[0];

  const marsOrbit = sampleOrbitEllipse(mars.aAu, mars.e, 200);
  const halleyOrbit = sampleOrbitEllipse(halley.aAu, halley.e, 280);

  return {
    kicker: 'KEPLER SECOND LAW // EQUAL AREAS IN EQUAL TIMES',
    tools: '面积定律实验台',
    steps: ['火星等面积双扇形', '哈雷彗星狂飙 vs 漫步', '活力公式速率对照'],
    switches: ['双扇形面积对比', '速度矢量与角动量'],
    initial: 1.0,
    duration: 21000,
    note: '精确开普勒方程与活力公式 v(r) = √[μ(2/r − 1/a)] · 任意相等时间窗 Δt 扫掠面积 dA/dt = ½ h 严格守恒（数值核验误差 < 10⁻⁴）',
    draw(value, choice, width, height, dpr) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const bg = ctx.createRadialGradient(width * 0.5, height * 0.45, 10, width * 0.5, height * 0.45, Math.max(width, height) * 0.74);
      bg.addColorStop(0, '#0c1626');
      bg.addColorStop(1, '#04060b');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, width, height);

      const showVectors = choice === 1;
      const shotMode = value < 0.68 ? 'mars' : value < 1.38 ? 'halley' : 'visviva';
      const cx = width * 0.5;
      const cy = height * 0.47;

      if (shotMode === 'mars' || shotMode === 'halley') {
        const preset = shotMode === 'mars' ? mars : halley;
        const ellipsePts = shotMode === 'mars' ? marsOrbit : halleyOrbit;
        const sum = orbitSummary(preset.aAu, preset.e);

        // Equal-time window: 10% of orbital period for Mars (~68.7 d), 8% for Halley (~6.03 yr)
        const deltaPhase = shotMode === 'mars' ? 0.10 : 0.08;
        const localU = shotMode === 'mars' ? value / 0.68 : (value - 0.68) / 0.70;
        const livePhase = (0.94 + localU * 0.68) % 1;
        const live = keplerStateAt(preset.aAu, preset.e, livePhase);

        // Two equal-time sectors: Sector A centered on perihelion, Sector B centered on aphelion!
        const secPeri = sampleSweptSector(preset.aAu, preset.e, 1 - deltaPhase / 2, deltaPhase, 280);
        const secAph = sampleSweptSector(preset.aAu, preset.e, 0.5 - deltaPhase / 2, deltaPhase, 280);

        // Fit ellipse cleanly inside viewport (sun at focus: x in [-Q, +q], center at -a*e)
        const availW = Math.min(width * 0.76, 740);
        const availH = Math.min(height * 0.50, 340);
        const scale = Math.min(availW / (2 * sum.aAu), availH / (2 * sum.bAu));
        // Place ellipse geometric center at (cx, cy) => Sun focus is at cx + a*e*scale!
        const sunX = cx + sum.aAu * sum.e * scale;
        const sunY = cy;
        const toXY = (xAu, yAu) => [sunX + xAu * scale, sunY - yAu * scale];

        // Fill Sector A (Perihelion: blazing warm gold-coral, short radius & huge swept angle!)
        const fillSector = (sec, fillCol, strokeCol) => {
          ctx.fillStyle = fillCol;
          ctx.strokeStyle = strokeCol;
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.moveTo(sunX, sunY);
          for (const p of sec.boundary) {
            const [px, py] = toXY(p.xAu, p.yAu);
            ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        };

        fillSector(secPeri, 'rgba(255, 186, 86, 0.34)', '#ffd06b');
        fillSector(secAph, 'rgba(110, 206, 255, 0.28)', '#7fd4ff');

        // Full orbit ellipse stroke
        ctx.strokeStyle = 'rgba(205, 224, 245, 0.38)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ellipsePts.forEach((p, idx) => {
          const [px, py] = toXY(p.xAu, p.yAu);
          if (idx === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        });
        ctx.closePath();
        ctx.stroke();

        // Sun at right focus
        const sunGrad = ctx.createRadialGradient(sunX, sunY, 1.5, sunX, sunY, 16);
        sunGrad.addColorStop(0, '#fff8df');
        sunGrad.addColorStop(0.45, '#ffc055');
        sunGrad.addColorStop(1, 'rgba(255, 160, 40, 0)');
        ctx.fillStyle = sunGrad;
        ctx.beginPath(); ctx.arc(sunX, sunY, 16, 0, Math.PI * 2); ctx.fill();

        // Live orbiting body + radius vector
        const [bx, by] = toXY(live.xAu, live.yAu);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
        ctx.setLineDash([4, 4]);
        ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(sunX, sunY); ctx.lineTo(bx, by); ctx.stroke();
        ctx.setLineDash([]);

        // Optional instantaneous velocity vector (scales with speed!)
        if (showVectors) {
          const vNorm = live.speedKmS / sum.vPeriKmS;
          const vLen = 22 + vNorm * 66;
          const vAng = Math.atan2(-live.vyKmS, live.vxKmS);
          const vx2 = bx + Math.cos(vAng) * vLen;
          const vy2 = by + Math.sin(vAng) * vLen;
          ctx.strokeStyle = '#fc553b';
          ctx.lineWidth = 2.6;
          ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(vx2, vy2); ctx.stroke();
          ctx.fillStyle = '#fc553b';
          ctx.beginPath(); ctx.arc(vx2, vy2, 3.8, 0, Math.PI * 2); ctx.fill();
        }

        ctx.fillStyle = preset.color;
        ctx.beginPath(); ctx.arc(bx, by, 6.2, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.4; ctx.stroke();

        // Sector labels (carefully positioned cleanly above/below ellipse!)
        const [pEdgeX, pEdgeY] = toXY(sum.qAu, 0);
        const [aEdgeX, aEdgeY] = toXY(-sum.QAu, 0);
        ctx.font = `600 12px ${FONT_UI}`;
        ctx.fillStyle = '#ffd06b';
        ctx.textAlign = 'right';
        ctx.fillText(
          `近日扇形 · Δt = ${secPeri.dtYears >= 1 ? secPeri.dtYears.toFixed(1) + '年' : secPeri.dtDays.toFixed(0) + '天'}`,
          Math.min(width - 28, pEdgeX + 20),
          Math.max(104, cy - sum.bAu * scale - 24),
        );
        ctx.font = `11px ${FONT_MONO}`;
        ctx.fillText(
          `面积 ${secPeri.numericalAreaAu2.toFixed(3)} AU² · 均速 ${secPeri.meanSpeedKmS.toFixed(1)} km/s`,
          Math.min(width - 28, pEdgeX + 20),
          Math.max(120, cy - sum.bAu * scale - 8),
        );

        ctx.font = `600 12px ${FONT_UI}`;
        ctx.fillStyle = '#7fd4ff';
        ctx.textAlign = 'left';
        ctx.fillText(
          `远日扇形 · 相同 Δt = ${secAph.dtYears >= 1 ? secAph.dtYears.toFixed(1) + '年' : secAph.dtDays.toFixed(0) + '天'}`,
          Math.max(28, aEdgeX),
          Math.max(104, cy - sum.bAu * scale - 24),
        );
        ctx.font = `11px ${FONT_MONO}`;
        ctx.fillText(
          `面积 ${secAph.numericalAreaAu2.toFixed(3)} AU² · 均速 ${secAph.meanSpeedKmS.toFixed(2)} km/s`,
          Math.max(28, aEdgeX),
          Math.max(120, cy - sum.bAu * scale - 8),
        );

        // Equality proof banner below ellipse
        ctx.font = `600 12px ${FONT_MONO}`;
        ctx.fillStyle = '#6ee7b7';
        ctx.textAlign = 'center';
        ctx.fillText(
          `S₁ = ${secPeri.numericalAreaAu2.toFixed(4)} AU²  ≡  S₂ = ${secAph.numericalAreaAu2.toFixed(4)} AU²  （比角动量 h = r·v⊥ 严格守恒）`,
          cx,
          Math.min(height - 138, cy + sum.bAu * scale + 32),
        );

        // Top-right inset telemetry
        if (width >= 680 && height >= 420) {
          const bw = 210, bh = 104;
          const bxCard = width - bw - 26, byCard = 82;
          ctx.fillStyle = 'rgba(7, 11, 18, 0.84)';
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
          ctx.beginPath(); ctx.roundRect(bxCard, byCard, bw, bh, 10); ctx.fill(); ctx.stroke();

          ctx.font = `10px ${FONT_MONO}`;
          ctx.fillStyle = '#9db4cc';
          ctx.textAlign = 'left';
          ctx.fillText(`${preset.english.toUpperCase()} // e = ${preset.e.toFixed(4)}`, bxCard + 12, byCard + 18);
          ctx.font = `600 20px ${FONT_MONO}`;
          ctx.fillStyle = preset.color;
          ctx.fillText(`${live.speedKmS.toFixed(2)} km/s`, bxCard + 12, byCard + 46);
          ctx.font = `10px ${FONT_MONO}`;
          ctx.fillStyle = '#d8e7f7';
          ctx.fillText(`距日 r = ${live.rAu.toFixed(3)} AU`, bxCard + 12, byCard + 68);
          ctx.fillText(`近日/远日速比 = ${sum.speedRatio.toFixed(1)}×`, bxCard + 12, byCard + 86);
        }

        return {
          ready: true,
          head: shotMode === 'mars'
            ? `火星等面积双扇形：S₁ = S₂ = ${secPeri.exactAreaAu2.toFixed(3)} AU²`
            : `哈雷彗星（e = 0.967）：近日 54.6 km/s 飞驰 vs 远日 0.91 km/s 漫步`,
          detail: shotMode === 'mars'
            ? `相等时间 ${secPeri.dtDays.toFixed(0)} 天内，近日短臂需扫过更大夹角，远日长臂只需扫过窄角——两片扇形面积严格相等。`
            : `同样 6 年时间，哈雷彗星在近日点附近狂飙绕日近大半圈，在海王星外远日点却几乎原地挪步，但扫掠面积分毫不差！`,
          reading: `${preset.name} · r = ${live.rAu.toFixed(2)} AU · v = ${live.speedKmS.toFixed(1)} km/s`,
        };
      } else {
        // SHOT 2: Vis-Viva Speed vs Heliocentric Distance (log r vs linear v) comparing Earth, Mars & Halley!
        const u = (value - 1.38) / 0.62;
        const phase = u % 1;

        const padL = Math.max(54, width * 0.11);
        const padR = Math.max(36, width * 0.08);
        const padT = Math.max(106, height * 0.17);
        const padB = Math.max(152, height * 0.25);
        const gw = Math.max(200, width - padL - padR);
        const gh = Math.max(150, height - padT - padB);

        // Log-r X axis from 0.5 AU to 40 AU; linear v Y axis from 0 to 60 km/s
        const logMin = Math.log10(0.5);
        const logMax = Math.log10(40);
        const mx = (rAu) => padL + ((Math.log10(Math.max(0.5, rAu)) - logMin) / (logMax - logMin)) * gw;
        const my = (v) => padT + gh - (Math.min(60, v) / 60) * gh;

        // Grid
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.10)';
        ctx.lineWidth = 1;
        for (const v of [0, 10, 20, 30, 40, 50, 60]) {
          const y = my(v);
          ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(padL + gw, y); ctx.stroke();
          ctx.font = `10px ${FONT_MONO}`;
          ctx.fillStyle = '#8fa9c4';
          ctx.textAlign = 'right';
          ctx.fillText(`${v} km/s`, padL - 8, y + 3);
        }
        for (const r of [0.5, 1, 2, 5, 10, 20, 35]) {
          const x = mx(r);
          ctx.beginPath(); ctx.moveTo(x, padT); ctx.lineTo(x, padT + gh); ctx.stroke();
          ctx.font = `10px ${FONT_MONO}`;
          ctx.fillStyle = '#8fa9c4';
          ctx.textAlign = 'center';
          ctx.fillText(`${r} AU`, x, padT + gh + 16);
        }

        // Plot Vis-Viva curve for Earth, Mars, Halley
        for (const preset of [halley, mars, earth]) {
          const pts = sampleOrbitEllipse(preset.aAu, preset.e, 160);
          ctx.strokeStyle = preset.color;
          ctx.lineWidth = preset.id === 'halley' ? 3 : 2.6;
          ctx.beginPath();
          // Half-orbit from perihelion to aphelion is single-valued in r
          for (let i = 0; i <= 80; i++) {
            const p = pts[i];
            const x = mx(p.rAu), y = my(p.speedKmS);
            if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
          }
          ctx.stroke();

          const st = keplerStateAt(preset.aAu, preset.e, phase);
          const cxDot = mx(st.rAu), cyDot = my(st.speedKmS);
          ctx.fillStyle = preset.color;
          ctx.beginPath(); ctx.arc(cxDot, cyDot, 6, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.4; ctx.stroke();

          ctx.font = `600 11px ${FONT_UI}`;
          ctx.fillStyle = preset.color;
          ctx.textAlign = 'left';
          ctx.fillText(`${preset.name}: ${st.speedKmS.toFixed(1)} km/s @ ${st.rAu.toFixed(2)} AU`, Math.min(padL + gw - 160, cxDot + 10), cyDot - 8);
        }

        const stH = keplerStateAt(halley.aAu, halley.e, phase);
        ctx.font = `12px ${FONT_MONO}`;
        ctx.fillStyle = '#dce8f6';
        ctx.textAlign = 'left';
        ctx.fillText('VIS-VIVA 活力公式：v(r) = √[ μ☉ (2/r − 1/a) ]', padL + 8, padT - 14);

        return {
          ready: true,
          head: '引力势能转动能：越靠近太阳，轨道速度飙升越剧烈',
          detail: `活力公式精确给出任意日心距下的瞬时速率：哈雷彗星速度跨度高达 60 倍（0.91–54.6 km/s），火星 1.21 倍，地球仅 1.03 倍。`,
          reading: `哈雷 ${stH.speedKmS.toFixed(1)} km/s @ ${stH.rAu.toFixed(2)} AU`,
        };
      }
    },
    dispose() {},
  };
}
