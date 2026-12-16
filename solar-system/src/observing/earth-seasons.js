import { discs } from './disc.js';
import {
  SEASONS_DAYS,
  OBLIQUITY_DEG,
  seasonStateAt,
  sampleSeasonYear,
} from '../sky-lab/earth-seasons-model.js';

const FONT_UI = '"Microsoft YaHei", "PingFang SC", system-ui, sans-serif';
const FONT_MONO = 'Consolas, ui-monospace, monospace';

export async function observation({ canvas, signal, refresh }) {
  const ctx = canvas.getContext('2d');
  const yearData = sampleSeasonYear('beijing', 182);
  let sphere = null;

  void discs(['earth'], signal).then((loaded) => {
    sphere = loaded;
    refresh();
  }).catch(() => {});

  // value in [0..2] maps across the full 365-day year (0 = Jan 1, 1 = Jul 2, 2 = Dec 31)
  const dayFrom = (value) => (value / 2) * SEASONS_DAYS;

  return {
    kicker: 'EARTH / 23.4° AXIAL TILT & SEASONS',
    tools: '四季日照实验台',
    steps: ['1月近日点 (北冬)', '6月夏至 (远日点前)', '12月冬至'],
    switches: ['地球倾角受光', '公转轨道与近日/远日点'],
    initial: 0.94,
    duration: 18000,
    note: 'Astronomy Engine VSOP87 实历 · 大气顶层日总量 Q 按米氏积分解析求得 · 地球 1 月距太阳最近却是北半球严冬',
    draw(value, choice, width, height, dpr) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const bg = ctx.createRadialGradient(width * 0.5, height * 0.45, 10, width * 0.5, height * 0.45, Math.max(width, height) * 0.72);
      bg.addColorStop(0, '#0c1828');
      bg.addColorStop(1, '#04060b');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, width, height);

      const day = dayFrom(value);
      const s = seasonStateAt(day, 'beijing');
      const orbitMode = choice === 1;

      if (!orbitMode) {
        // Side-on view: sunlight comes from the left (+x towards right) while Earth's spin axis tilts toward/away from Sun by real declination
        const cx = width * 0.52;
        const cy = height * 0.46;
        const r = Math.min(width * 0.25, height * 0.30, 175);
        const tiltRad = s.decDeg * Math.PI / 180; // subsolar latitude tilts North pole toward left (-x) when dec > 0

        // Parallel incoming solar rays from left
        ctx.save();
        for (let i = -3; i <= 3; i++) {
          const ry = cy + i * (r * 0.28);
          const grad = ctx.createLinearGradient(cx - r * 2.35, ry, cx - r * 0.95, ry);
          grad.addColorStop(0, 'rgba(255, 224, 150, 0.04)');
          grad.addColorStop(1, 'rgba(255, 224, 150, 0.34)');
          ctx.strokeStyle = grad;
          ctx.lineWidth = i === 0 ? 2 : 1.2;
          ctx.beginPath();
          ctx.moveTo(cx - r * 2.35, ry);
          ctx.lineTo(cx - r * 1.04, ry);
          ctx.stroke();
        }
        ctx.font = `11px ${FONT_UI}`;
        ctx.fillStyle = '#ffd68a';
        ctx.textAlign = 'left';
        ctx.fillText('平行太阳光 →', Math.max(24, cx - r * 2.3), cy - r * 0.95);
        ctx.restore();

        // Draw full 4K Earth illuminated from the left (-x) using exact 3x3 axial tilt orientation
        // (disc.js renders in untransformed canvas CSS pixel coordinates, so draw BEFORE ctx.translate/rotate).
        if (sphere) {
          const ct = Math.cos(tiltRad);
          const st = Math.sin(tiltRad);
          // Body north pole tilted toward left (-x) by tiltRad when decDeg > 0 (June solstice)
          // Row 2 (north) = [-st, -ct, 0], Row 1 (east) = [ct, -st, 0], Row 0 (prime -> camera) = [0, 0, 1]
          // Rotate prime/east slightly by 115° so East Asia / Beijing faces forward clearly
          const lon = 1.95;
          const cl = Math.cos(lon), sl = Math.sin(lon);
          const ex = ct, ey = -st, ez = 0;
          const px = 0, py = 0, pz = 1;
          const orientation = [
            cl * px - sl * ex, cl * py - sl * ey, cl * pz - sl * ez,
            sl * px + cl * ex, sl * py + cl * ey, sl * pz + cl * ez,
            -st, -ct, 0,
          ];
          sphere.draw(ctx, 'earth', cx, cy, r, [-0.95, 0, 0.30], 0, orientation);
        } else {
          ctx.fillStyle = '#1e5082';
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          ctx.fill();
        }

        // Overlay tilted spin axis & latitude circles cleanly on top
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(-tiltRad);

        // Spin axis line (N–S)
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
        ctx.lineWidth = 1.4;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(0, -r * 1.24);
        ctx.lineTo(0, r * 1.24);
        ctx.stroke();
        ctx.setLineDash([]);

        // Equator + Arctic Circle + Beijing 40°N band
        const drawLatLine = (latDeg, color, dash = [], labelText = '') => {
          const yLat = -Math.sin(latDeg * Math.PI / 180) * r;
          const halfW = Math.cos(latDeg * Math.PI / 180) * r;
          ctx.strokeStyle = color;
          ctx.lineWidth = latDeg === 39.9 ? 2.2 : 1.1;
          ctx.setLineDash(dash);
          ctx.beginPath();
          ctx.moveTo(-halfW, yLat);
          ctx.lineTo(halfW, yLat);
          ctx.stroke();
          ctx.setLineDash([]);
          if (labelText) {
            ctx.font = `11px ${FONT_UI}`;
            ctx.fillStyle = color;
            ctx.textAlign = 'left';
            ctx.fillText(labelText, halfW + 8, yLat + 4);
          }
        };
        drawLatLine(66.6, 'rgba(143, 216, 255, 0.72)', [3, 3], '北极圈 66.6°N');
        drawLatLine(39.9, '#fc553b', [], '北京 39.9°N');
        drawLatLine(0, 'rgba(255, 255, 255, 0.45)', [4, 4], '赤道');

        ctx.font = `600 11px ${FONT_MONO}`;
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.fillText('N', 0, -r * 1.3);
        ctx.fillText('S', 0, r * 1.36);
        ctx.restore();

        // Highlight exact subsolar ray hitting Earth at latitude = decDeg
        const subY = cy - Math.sin(0) * r;
        ctx.fillStyle = '#ffd36b';
        ctx.beginPath();
        ctx.arc(cx - r, subY, 5, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Top-down heliocentric orbit showing Jan 3 Perihelion (0.983 AU) vs Jul 6 Aphelion (1.017 AU)
        const cx = width * 0.5;
        const cy = height * 0.46;
        const rx = Math.min(width * 0.34, height * 0.30, 220);
        const ry = rx * 0.86;
        // Exaggerate eccentricity slightly visually (annotated honestly) so Jan Perihelion vs Jul Aphelion is unmistakable
        const offsetX = rx * 0.16;

        ctx.strokeStyle = 'rgba(143, 216, 255, 0.32)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.ellipse(cx + offsetX, cy, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();

        // Sun at focus (cx, cy)
        const sunGrad = ctx.createRadialGradient(cx, cy, 2, cx, cy, 26);
        sunGrad.addColorStop(0, '#fff5d6');
        sunGrad.addColorStop(0.5, '#ffb84d');
        sunGrad.addColorStop(1, 'rgba(255, 160, 40, 0)');
        ctx.fillStyle = sunGrad;
        ctx.beginPath();
        ctx.arc(cx, cy, 26, 0, Math.PI * 2);
        ctx.fill();

        // Mark Perihelion (Jan 3, left side) & Aphelion (Jul 6, right side)
        const pX = cx + offsetX - rx, aX = cx + offsetX + rx;
        ctx.fillStyle = '#8fd8ff';
        ctx.beginPath(); ctx.arc(pX, cy, 4.5, 0, Math.PI * 2); ctx.fill();
        ctx.font = `11px ${FONT_UI}`;
        ctx.textAlign = 'right';
        ctx.fillText('1月3日 近日点 · 0.983 AU（北半球严冬！）', pX - 10, cy + 4);

        ctx.fillStyle = '#ffd36b';
        ctx.beginPath(); ctx.arc(aX, cy, 4.5, 0, Math.PI * 2); ctx.fill();
        ctx.textAlign = 'left';
        ctx.fillText('7月6日 远日点 · 1.017 AU（北半球盛夏！）', aX + 10, cy + 4);

        // Current Earth position along orbit (phase 0 at Jan 3 perihelion = angle PI)
        const orbitAngle = Math.PI - ((day - yearData.milestones.perihelionDay) / SEASONS_DAYS) * Math.PI * 2;
        const ex = cx + offsetX + Math.cos(orbitAngle) * rx;
        const ey = cy + Math.sin(orbitAngle) * ry;
        ctx.strokeStyle = 'rgba(255, 211, 107, 0.45)';
        ctx.setLineDash([4, 4]);
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(ex, ey); ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = '#4da6ff';
        ctx.beginPath(); ctx.arc(ex, ey, 8, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.6;
        ctx.stroke();

        ctx.font = `11px ${FONT_MONO}`;
        ctx.fillStyle = '#d8e7f7';
        ctx.textAlign = 'center';
        ctx.fillText(`${s.rAu.toFixed(4)} AU（轨道离心率已适度放大以便辨认）`, cx + offsetX, cy + ry + 26);
      }

      // Top-right inset: Beijing annual insolation curve (MJ/m²/day)
      if (width >= 680) {
        const bw = 212, bh = 126;
        const bx = width - bw - 26, by = 82;
        ctx.fillStyle = 'rgba(7, 11, 18, 0.84)';
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(bx, by, bw, bh, 10);
        ctx.fill();
        ctx.stroke();

        ctx.font = `10px ${FONT_MONO}`;
        ctx.fillStyle = '#9db4cc';
        ctx.textAlign = 'left';
        ctx.fillText('北京 (39.9°N) 每日太阳总辐射', bx + 12, by + 18);

        const gx = bx + 12, gy = by + 28, gw = bw - 24, gh = 68;
        ctx.strokeStyle = '#ffd36b';
        ctx.lineWidth = 2;
        ctx.beginPath();
        yearData.samples.forEach((pt, idx) => {
          const px = gx + (pt.day / SEASONS_DAYS) * gw;
          const py = gy + gh - (pt.dailyMJ / 46) * gh;
          if (idx === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        });
        ctx.stroke();

        const curPx = gx + (s.day / SEASONS_DAYS) * gw;
        const curPy = gy + gh - (s.dailyMJ / 46) * gh;
        ctx.fillStyle = '#fc3d21';
        ctx.beginPath(); ctx.arc(curPx, curPy, 4.5, 0, Math.PI * 2); ctx.fill();

        ctx.font = `10px ${FONT_MONO}`;
        ctx.fillStyle = '#d8e7f7';
        ctx.fillText(`Q = ${s.dailyMJ.toFixed(1)} MJ/m² · 昼长 ${s.daylightHours.toFixed(1)}h`, bx + 12, by + 114);
      }

      const nearPeri = Math.abs(day - yearData.milestones.perihelionDay) < 20;
      const nearAph = Math.abs(day - yearData.milestones.aphelionDay) < 20;
      const head = nearPeri
        ? `全年距太阳最近（${s.rAu.toFixed(3)} AU），北半球却最冷`
        : nearAph
          ? `全年距太阳最远（${s.rAu.toFixed(3)} AU），北半球却最热`
          : `太阳直射 ${s.decDeg >= 0 ? '北纬' : '南纬'} ${Math.abs(s.decDeg).toFixed(1)}° · 北京正午太阳高 ${s.noonAltDeg.toFixed(1)}°`;
      const detail = `${s.dateStr} · 23.4° 倾角同时改变了正午入射角与白昼时长（北京今日 ${s.daylightHours.toFixed(1)} 小时，日照能量 ${s.dailyMJ.toFixed(1)} MJ/m²），效应远大于 ±1.7% 的日地距离变化。`;

      return {
        ready: true,
        head,
        detail,
        reading: `${s.dateStr} · ${s.rAu.toFixed(3)} AU · ${s.dailyMJ.toFixed(1)} MJ/m²`,
      };
    },
    dispose() {
      sphere?.dispose();
    },
  };
}
