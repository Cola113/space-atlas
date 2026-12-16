import { discs } from './disc.js';
import {
  LAPLACE_START_MS,
  LAPLACE_SPAN_DAYS,
  GALILEAN_META,
  laplaceStateAt,
  sampleLaplaceCycle,
} from '../sky-lab/laplace-resonance-model.js';

const FONT_UI = '"Microsoft YaHei", "PingFang SC", system-ui, sans-serif';
const FONT_MONO = 'Consolas, ui-monospace, monospace';

export async function observation({ canvas, signal, refresh }) {
  const ctx = canvas.getContext('2d');
  const cycle = sampleLaplaceCycle(284);
  let sphere = null;

  void discs(['jupiter'], signal).then((loaded) => {
    sphere = loaded;
    refresh();
  }).catch(() => {});

  const mapTime = (value) => LAPLACE_START_MS + (value / 2) * LAPLACE_SPAN_DAYS * 86400_000;

  return {
    kicker: 'JOVIAN SYSTEM / 1:2:4 LAPLACE RESONANCE',
    tools: '共振实验台',
    steps: ['起始相位', '木卫一/二交会', '8:4:2 整拍'],
    switches: ['真实 1:2:4 轨道', '潮汐加热与连珠禁律'],
    initial: 0.52,
    duration: 20000,
    note: 'Astronomy Engine IMCCE L1.2 实历 · 拉普拉斯相位角 Φ = λ₁ − 3λ₂ + 2λ₃ 恒定锁定在 180°',
    draw(value, choice, width, height, dpr) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Deep space backdrop
      const bg = ctx.createRadialGradient(width * 0.5, height * 0.45, 10, width * 0.5, height * 0.45, Math.max(width, height) * 0.72);
      bg.addColorStop(0, '#0c1524');
      bg.addColorStop(1, '#04060b');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, width, height);

      const timeMs = mapTime(value);
      const s = laplaceStateAt(timeMs);
      const cx = width * 0.5;
      const cy = height * 0.46;
      const maxR = Math.min(width * 0.41, height * 0.36);
      const rScale = (rj) => maxR * Math.pow(rj / 27.5, 0.78);

      // Orbit rings
      for (const m of GALILEAN_META) {
        const rr = rScale(m.aRj);
        ctx.strokeStyle = m.resonant ? 'rgba(155, 200, 245, 0.24)' : 'rgba(155, 175, 205, 0.10)';
        ctx.lineWidth = m.resonant ? 1.2 : 1;
        ctx.setLineDash(m.resonant ? [] : [4, 5]);
        ctx.beginPath();
        ctx.arc(cx, cy, rr, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.setLineDash([]);

      // Tidal heating mode highlights eccentric tug vectors on Io & Europa
      const showPhysics = choice === 1;
      const posOf = (id) => {
        const m = s.moons[id];
        const rr = rScale(m.rRj);
        return { x: cx + Math.cos(m.lonRad) * rr, y: cy - Math.sin(m.lonRad) * rr, rr, m };
      };
      const pIo = posOf('io');
      const pEu = posOf('europa');
      const pGa = posOf('ganymede');
      const pCa = posOf('callisto');

      // Conjunction alignment rays (glow brightly when Io-Europa or Europa-Ganymede align)
      const ioEuGlow = Math.max(0, 1 - s.ioEuropaSep / 22);
      const euGaGlow = Math.max(0, 1 - s.europaGanymedeSep / 22);
      if (ioEuGlow > 0.05) {
        ctx.save();
        ctx.strokeStyle = `rgba(255, 208, 107, ${(0.15 + 0.75 * ioEuGlow).toFixed(3)})`;
        ctx.lineWidth = 1.5 + 2.5 * ioEuGlow;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(pEu.x, pEu.y);
        ctx.stroke();
        ctx.restore();
      }
      if (euGaGlow > 0.05) {
        ctx.save();
        ctx.strokeStyle = `rgba(143, 216, 255, ${(0.15 + 0.75 * euGaGlow).toFixed(3)})`;
        ctx.lineWidth = 1.5 + 2.5 * euGaGlow;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(pGa.x, pGa.y);
        ctx.stroke();
        ctx.restore();
      }

      if (showPhysics) {
        // Draw triangular phase web proving Io, Europa, Ganymede never collapse to 0 deg together
        ctx.save();
        ctx.strokeStyle = 'rgba(252, 61, 33, 0.42)';
        ctx.setLineDash([4, 4]);
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(pIo.x, pIo.y);
        ctx.lineTo(pEu.x, pEu.y);
        ctx.lineTo(pGa.x, pGa.y);
        ctx.closePath();
        ctx.stroke();
        ctx.restore();

        // Tidal flexing halo around Io (strongest volcanism in Solar System)
        const pulse = 0.5 + 0.5 * Math.sin(s.orbits.io * Math.PI * 2);
        const halo = ctx.createRadialGradient(pIo.x, pIo.y, 4, pIo.x, pIo.y, 24 + 12 * pulse);
        halo.addColorStop(0, 'rgba(255, 120, 50, 0.52)');
        halo.addColorStop(1, 'rgba(255, 120, 50, 0)');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(pIo.x, pIo.y, 24 + 12 * pulse, 0, Math.PI * 2);
        ctx.fill();
      }

      // Central Jupiter disc
      const jupR = Math.max(18, maxR * 0.14);
      if (sphere) {
        sphere.draw(ctx, 'jupiter', cx, cy, jupR, [0.42, -0.22, 0.88], 0);
      } else {
        const g = ctx.createRadialGradient(cx - jupR * 0.3, cy - jupR * 0.3, jupR * 0.1, cx, cy, jupR);
        g.addColorStop(0, '#f3d7b0');
        g.addColorStop(1, '#9b6d47');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(cx, cy, jupR, 0, Math.PI * 2);
        ctx.fill();
      }

      // Draw each moon + short trailing arc
      for (const item of [pIo, pEu, pGa, pCa]) {
        const { x, y, rr, m } = item;
        ctx.strokeStyle = m.color + '55';
        ctx.lineWidth = m.resonant ? 2.4 : 1.3;
        ctx.beginPath();
        // Canvas Y is downward so prograde CCW in sky = decreasing canvas angle
        const canvasAng = -m.lonRad;
        ctx.arc(cx, cy, rr, canvasAng, canvasAng + (m.id === 'io' ? 0.65 : m.id === 'europa' ? 0.42 : 0.25));
        ctx.stroke();

        const dotR = m.id === 'ganymede' ? 6.2 : m.id === 'callisto' ? 5.2 : m.id === 'io' ? 5.6 : 5.0;
        ctx.fillStyle = m.color;
        ctx.beginPath();
        ctx.arc(x, y, dotR, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.65)';
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.font = `12px ${FONT_UI}`;
        ctx.fillStyle = '#edf4fc';
        ctx.textAlign = x >= cx ? 'left' : 'right';
        const tag = m.resonant ? `${m.name} (${m.ratio})` : `${m.name} · 非共振`;
        ctx.fillText(tag, x + (x >= cx ? 11 : -11), y + 4);
      }

      // Top-right inset: live Laplace phase gauge & 4:2:1 beat counters
      if (width >= 680) {
        const bw = 204, bh = 128;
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
        ctx.fillText('LAPLACE PHASE Φ_L = λ₁−3λ₂+2λ₃', bx + 12, by + 18);

        ctx.font = `600 22px ${FONT_MONO}`;
        ctx.fillStyle = '#ffd06b';
        ctx.fillText(`${s.phiLaplaceDeg.toFixed(1)}°`, bx + 12, by + 46);
        ctx.font = `10px ${FONT_UI}`;
        ctx.fillStyle = '#8fa9c4';
        ctx.fillText('恒定锁定 180°', bx + 102, by + 44);

        // Mini horizontal strip showing rock-steady 180° line across 14.2 days
        const gx = bx + 12, gy = by + 64, gw = bw - 24, gh = 26;
        ctx.strokeStyle = 'rgba(252, 61, 33, 0.45)';
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(gx, gy + gh / 2);
        ctx.lineTo(gx + gw, gy + gh / 2);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.strokeStyle = '#8fd8ff';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        cycle.samples.forEach((pt, idx) => {
          const px = gx + (idx / (cycle.samples.length - 1)) * gw;
          const py = gy + gh / 2 - ((pt.phiLaplaceDeg - 180) / 18) * (gh / 2);
          if (idx === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        });
        ctx.stroke();
        const curPx = gx + (value / 2) * gw;
        const curPy = gy + gh / 2 - ((s.phiLaplaceDeg - 180) / 18) * (gh / 2);
        ctx.fillStyle = '#fc3d21';
        ctx.beginPath();
        ctx.arc(curPx, curPy, 3.8, 0, Math.PI * 2);
        ctx.fill();

        ctx.font = `10px ${FONT_MONO}`;
        ctx.fillStyle = '#bfd2e6';
        ctx.fillText(
          `圈数  木卫一 ${s.orbits.io.toFixed(1)} : 二 ${s.orbits.europa.toFixed(1)} : 三 ${s.orbits.ganymede.toFixed(1)}`,
          bx + 12,
          by + 112,
        );
      }

      const dateStr = new Date(timeMs).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
      const head = s.ioEuropaConjunction
        ? '木卫一与木卫二同侧交会（木卫三必在异侧）'
        : s.europaGanymedeConjunction
          ? '木卫二与木卫三同侧交会（木卫一必在异侧）'
          : showPhysics
            ? '周期潮汐揉搓驱动木卫一火山与木卫二冰下海'
            : `拉普拉斯相位锁定 ${s.phiLaplaceDeg.toFixed(1)}°`;
      const detail = showPhysics
        ? `当前三星最小张角跨度 ${s.maxTripleGap.toFixed(0)}° · Φ = 180° 数学上禁止三颗内卫星同侧连珠。`
        : `${dateStr} · 木卫一每转 4 圈，木卫二恰好转 2 圈、木卫三恰好转 1 圈；外侧木卫四不在共振内。`;

      return {
        ready: true,
        head,
        detail,
        reading: `Φ = ${s.phiLaplaceDeg.toFixed(1)}° · 第 ${s.elapsedDays.toFixed(1)} 天`,
      };
    },
    dispose() {
      sphere?.dispose();
    },
  };
}
