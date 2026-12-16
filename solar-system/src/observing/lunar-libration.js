import {
  LIBRATION_START_MS,
  LIBRATION_END_MS,
  librationAt,
  sampleLunation,
} from '../sky-lab/lunar-libration-model.js';
import { arc, center, date, surface } from './optics.js';
import { discs } from './disc.js';

export async function observation({ canvas, signal }) {
  const sphere = await discs(['moon'], signal);
  const lunation = sampleLunation(112);
  const perigeeT = lunation.perigee.timeMs;
  const apogeeT = lunation.apogee.timeMs;
  const midT = (LIBRATION_START_MS + LIBRATION_END_MS) / 2;

  return {
    kicker: 'MOON  /  光学天平动',
    tools: '天平动实验台',
    initial: 0.55,
    duration: 18000,
    steps: ['起始月面', '半月摆动', '整月回归'],
    switches: ['全照明看边缘', '真实月相'],
    note: 'Astronomy Engine + IAU PCK00011 月球自转 · 固定角比例显示近/远地点视大小变化 · 未计微小物理天平动',
    draw(p, mode, w, h, dpr) {
      const timeMs = arc(p, LIBRATION_START_MS, midT, LIBRATION_END_MS);
      const s = librationAt(timeMs);
      const ctx = surface(canvas, w, h, dpr);

      const cx = w * 0.5;
      const cy = center(w, h);
      const maxR = Math.min(w * 0.34, h * 0.285);
      // Scale Moon radius linearly with real angular diameter (perigee ~33.4' vs apogee ~29.5')
      const r = maxR * (s.angularDiameterArcmin / lunation.perigee.angularDiameterArcmin);
      const rMin = maxR * (lunation.apogee.angularDiameterArcmin / lunation.perigee.angularDiameterArcmin);

      // Subtle reference rings for perigee (outer) & apogee (inner) angular sizes
      ctx.save();
      ctx.setLineDash([4, 6]);
      ctx.strokeStyle = 'rgba(157, 195, 234, 0.28)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(cx, cy, maxR, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = 'rgba(255, 211, 140, 0.22)';
      ctx.beginPath(); ctx.arc(cx, cy, rMin, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);

      // Draw real 4K textured Moon rotated by exact IAU orientation matrix
      const lightVec = mode === 0 ? [0.12, -0.1, 0.988] : s.light;
      sphere.draw(ctx, 'moon', cx, cy, r, lightVec, 0, s.matrix);

      // Subtle selenographic center reticle showing optical center vs lunar mean center
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx - 12, cy); ctx.lineTo(cx + 12, cy);
      ctx.moveTo(cx, cy - 12); ctx.lineTo(cx, cy + 12);
      ctx.stroke();

      // Overlay 4 tracked lunar limb features so the user clearly sees them rock toward/away from the edge
      for (const f of s.features) {
        if (f.z <= 0.05) continue;
        const fx = cx + f.x * r;
        const fy = cy + f.y * r;
        const isLimb = f.id === 'crisium' || f.id === 'grimaldi';
        ctx.fillStyle = isLimb ? '#fc3d21' : '#8fd3ff';
        ctx.beginPath(); ctx.arc(fx, fy, 3.8, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.85)';
        ctx.lineWidth = 1.1;
        ctx.beginPath(); ctx.arc(fx, fy, 7.2, 0, Math.PI * 2); ctx.stroke();

        const tx = f.x >= 0 ? fx + 12 : fx - 12;
        ctx.textAlign = f.x >= 0 ? 'left' : 'right';
        ctx.font = '500 12px system-ui, sans-serif';
        ctx.fillStyle = 'rgba(5, 8, 14, 0.82)';
        ctx.fillText(f.name, tx + 1, fy + 5);
        ctx.fillStyle = isLimb ? '#ffd2c8' : '#d6eeff';
        ctx.fillText(f.name, tx, fy + 4);
      }

      // Corner Lissajous libration trace (desktop / landscape)
      if (w >= 540 && h >= 380) {
        const box = Math.min(138, w * 0.19, h * 0.24);
        const bx = w - Math.max(24, w * 0.04) - box;
        const by = Math.max(82, h * 0.14);
        ctx.fillStyle = 'rgba(6, 10, 18, 0.72)';
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(bx, by, box, box, 10);
        ctx.fill(); ctx.stroke();

        const ox = bx + box / 2, oy = by + box / 2;
        const sc = (box * 0.39) / 9;
        ctx.strokeStyle = 'rgba(255,255,255,0.12)';
        ctx.beginPath();
        ctx.moveTo(bx + 12, oy); ctx.lineTo(bx + box - 12, oy);
        ctx.moveTo(ox, by + 18); ctx.lineTo(ox, by + box - 12);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(145, 206, 255, 0.55)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        lunation.samples.forEach((pt, idx) => {
          const px = ox + pt.librationLonDeg * sc;
          const py = oy - pt.librationLatDeg * sc;
          if (idx === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        });
        ctx.stroke();

        const dotX = ox + s.librationLonDeg * sc;
        const dotY = oy - s.librationLatDeg * sc;
        ctx.fillStyle = '#fc3d21';
        ctx.beginPath(); ctx.arc(dotX, dotY, 4.2, 0, Math.PI * 2); ctx.fill();

        ctx.textAlign = 'left';
        ctx.font = '10px ui-monospace, monospace';
        ctx.fillStyle = '#9dc3ea';
        ctx.fillText('天平动轨迹 (±9°)', bx + 10, by + 15);
      }
      ctx.restore();

      const lonSign = s.librationLonDeg >= 0 ? '东 +' : '西 ';
      const latSign = s.librationLatDeg >= 0 ? '北 +' : '南 ';
      const nearPerigee = Math.abs(timeMs - perigeeT) < 2.2 * 86400_000;
      const nearApogee = Math.abs(timeMs - apogeeT) < 2.2 * 86400_000;
      const statusTag = nearPerigee ? '近地点附近 · 视面更大' : nearApogee ? '远地点附近 · 视面更小' : '椭圆变速与 6.68° 倾角共同造成月面摇摆';

      return {
        reading: `${s.angularDiameterArcmin.toFixed(1)}′ · ${(s.distanceKm / 1000).toFixed(1)} 千 km`,
        head: `经度 ${lonSign}${s.librationLonDeg.toFixed(1)}° · 纬度 ${latSign}${s.librationLatDeg.toFixed(1)}°`,
        detail: `${date(timeMs)}　${statusTag}；整月累计可见约 59% 月面。`,
      };
    },
    dispose: sphere.dispose,
  };
}
