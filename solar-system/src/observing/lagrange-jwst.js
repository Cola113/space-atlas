import { discs } from './disc.js';
import {
  DISPLAY_LAGRANGE,
  DISPLAY_MU,
  EARTH_UMBRA_LENGTH_KM,
  JWST_HALO_PERIOD_DAYS,
  SUN_EARTH_LAGRANGE,
  earthPenumbraRadiusKm,
  jwstHaloStateAt,
  sampleJwstHalo,
  samplePotentialGrid,
} from '../sky-lab/lagrange-jwst-model.js';

const FONT_UI = '"Microsoft YaHei", "PingFang SC", system-ui, sans-serif';
const FONT_MONO = 'Consolas, ui-monospace, monospace';

// Marching-squares isoline helper for crisp Roche effective potential contours
function drawContours(ctx, grid, levels, toScreen) {
  const { nx, ny, extent, values } = grid;
  const val = (i, j) => values[j * nx + i];
  const worldX = (i) => -extent + (i / (nx - 1)) * (2 * extent);
  const worldY = (j) => extent - (j / (ny - 1)) * (2 * extent);

  for (const [level, color, width] of levels) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    for (let j = 0; j < ny - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        const v0 = val(i, j);
        const v1 = val(i + 1, j);
        const v2 = val(i + 1, j + 1);
        const v3 = val(i, j + 1);
        const pts = [];
        const interp = (a, b, va, vb) => (level - va) / (vb - va || 1e-12);
        if ((v0 < level) !== (v1 < level)) {
          const t = interp(0, 1, v0, v1);
          pts.push([worldX(i + t), worldY(j)]);
        }
        if ((v1 < level) !== (v2 < level)) {
          const t = interp(0, 1, v1, v2);
          pts.push([worldX(i + 1), worldY(j + t)]);
        }
        if ((v2 < level) !== (v3 < level)) {
          const t = interp(0, 1, v2, v3);
          pts.push([worldX(i + 1 - t), worldY(j + 1)]);
        }
        if ((v3 < level) !== (v0 < level)) {
          const t = interp(0, 1, v3, v0);
          pts.push([worldX(i), worldY(j + 1 - t)]);
        }
        if (pts.length >= 2) {
          const [ax, ay] = toScreen(pts[0][0], pts[0][1]);
          const [bx, by] = toScreen(pts[1][0], pts[1][1]);
          ctx.moveTo(ax, ay);
          ctx.lineTo(bx, by);
        }
      }
    }
    ctx.stroke();
  }
}

function drawJwstGlyph(ctx, x, y, sunAngleRad, scale = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(sunAngleRad); // +x in local glyph space points TOWARD the Sun (hot side)

  // 5-layer diamond Kapton sunshield perpendicular to Sun vector
  for (let layer = -2; layer <= 2; layer++) {
    const lx = layer * 2.2 * scale;
    const halfH = (16 - Math.abs(layer) * 1.1) * scale;
    ctx.strokeStyle = layer >= 0 ? 'rgba(255, 198, 128, 0.85)' : 'rgba(143, 216, 255, 0.82)';
    ctx.lineWidth = 1.6 * scale;
    ctx.beginPath();
    ctx.moveTo(lx, -halfH);
    ctx.lineTo(lx, halfH);
    ctx.stroke();
  }

  // Hot-side solar bus (+x)
  ctx.fillStyle = '#ff9854';
  ctx.fillRect(6 * scale, -4 * scale, 5 * scale, 8 * scale);

  // Cold-side 6.5m gold hexagonal primary mirror (-x, facing deep space)
  ctx.fillStyle = '#ffd260';
  ctx.strokeStyle = '#fff2c2';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(-11 * scale, 0, 5.5 * scale, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Secondary mirror tripod
  ctx.strokeStyle = 'rgba(220, 236, 255, 0.72)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-11 * scale, -4 * scale);
  ctx.lineTo(-19 * scale, 0);
  ctx.lineTo(-11 * scale, 4 * scale);
  ctx.stroke();

  ctx.restore();
}

export async function observation({ canvas, signal, refresh }) {
  const ctx = canvas.getContext('2d');
  const grid = samplePotentialGrid(92, 92, 1.42, DISPLAY_MU);
  const halo = sampleJwstHalo(180);
  let sphere = null;

  void discs(['earth'], signal).then((loaded) => {
    sphere = loaded;
    refresh();
  }).catch(() => {});

  const dL = DISPLAY_LAGRANGE;
  const contourLevels = [
    [dL[3].omega + 0.008, 'rgba(110, 231, 183, 0.34)', 1.2],
    [dL[2].omega, 'rgba(143, 216, 255, 0.28)', 1.1],
    [dL[1].omega, 'rgba(255, 208, 107, 0.56)', 1.5],
    [dL[0].omega, 'rgba(255, 208, 107, 0.44)', 1.3],
    [1.62, 'rgba(155, 195, 235, 0.18)', 1.0],
    [1.82, 'rgba(155, 195, 235, 0.15)', 1.0],
    [2.15, 'rgba(155, 195, 235, 0.12)', 1.0],
  ];

  return {
    kicker: 'SUN–EARTH CR3BP // LAGRANGE POINTS & JWST',
    tools: '拉格朗日实验台',
    steps: ['日地洛希势能全景', 'L2 鞍点与地影锥', 'JWST 晕轨与遮阳罩'],
    switches: ['完整势能与遮阳罩', '精简轨道视图'],
    initial: 1.55,
    duration: 21000,
    note: '真实日地质量比 μ = 3.003×10⁻⁶ 精确求根（L1/L2 距地 ~150 万 km）· 全景等势线采用放大质量比 μ=0.02 示意，晕轨为 JWST 典型 6 个月三维包络',
    draw(value, choice, width, height, dpr) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const bg = ctx.createRadialGradient(width * 0.5, height * 0.45, 10, width * 0.5, height * 0.45, Math.max(width, height) * 0.74);
      bg.addColorStop(0, '#0b1524');
      bg.addColorStop(1, '#04060b');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, width, height);

      const showExtras = choice === 0;
      const shotMode = value < 0.68 ? 'roche' : value < 1.34 ? 'l2shadow' : 'jwst';
      // Halo day smoothly advances across all 3 shots (0..180 days)
      const haloDay = ((value / 2) * JWST_HALO_PERIOD_DAYS * 1.5) % JWST_HALO_PERIOD_DAYS;
      const j = jwstHaloStateAt(haloDay);
      const realL2 = SUN_EARTH_LAGRANGE[1];

      const cx = width * 0.5;
      const cy = height * 0.47;

      if (shotMode === 'roche') {
        // SHOT 0: Global Sun-Earth Roche Equipotential Panorama with all 5 Lagrange points L1-L5
        const scale = Math.min(width * 0.34, height * 0.31, 200);
        const toScreen = (wx, wy) => [cx + wx * scale, cy - wy * scale];

        if (showExtras) {
          drawContours(ctx, grid, contourLevels, toScreen);
        }

        // Earth orbit ring
        ctx.strokeStyle = 'rgba(127, 212, 255, 0.24)';
        ctx.setLineDash([4, 5]);
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        const [sx, sy] = toScreen(-DISPLAY_MU, 0);
        ctx.arc(sx, sy, scale, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        // Equilateral triangles connecting Sun, Earth, L4, L5
        const [ex, ey] = toScreen(1 - DISPLAY_MU, 0);
        const [l4x, l4y] = toScreen(dL[3].x, dL[3].y);
        const [l5x, l5y] = toScreen(dL[4].x, dL[4].y);
        ctx.strokeStyle = 'rgba(110, 231, 183, 0.22)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(sx, sy); ctx.lineTo(l4x, l4y); ctx.lineTo(ex, ey);
        ctx.moveTo(sx, sy); ctx.lineTo(l5x, l5y); ctx.lineTo(ex, ey);
        ctx.stroke();

        // Sun
        const sunGrad = ctx.createRadialGradient(sx, sy, 2, sx, sy, 24);
        sunGrad.addColorStop(0, '#fff7dc');
        sunGrad.addColorStop(0.45, '#ffbe55');
        sunGrad.addColorStop(1, 'rgba(255, 160, 40, 0)');
        ctx.fillStyle = sunGrad;
        ctx.beginPath(); ctx.arc(sx, sy, 24, 0, Math.PI * 2); ctx.fill();

        // Earth
        if (sphere) {
          sphere.draw(ctx, 'earth', ex, ey, 11, [-0.95, 0, 0.3], 0);
        } else {
          ctx.fillStyle = '#4da6ff';
          ctx.beginPath(); ctx.arc(ex, ey, 8, 0, Math.PI * 2); ctx.fill();
        }
        ctx.font = `11px ${FONT_UI}`;
        ctx.fillStyle = '#cfe6ff';
        ctx.textAlign = 'center';
        ctx.fillText('地球', ex, ey + 22);

        // Plot L1-L5 points
        for (const pt of dL) {
          const [px, py] = toScreen(pt.x, pt.y);
          ctx.fillStyle = pt.color;
          ctx.beginPath(); ctx.arc(px, py, pt.id === 'L2' ? 6 : 4.6, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.2;
          ctx.stroke();

          if (pt.id === 'L2') {
            ctx.strokeStyle = 'rgba(255, 208, 107, 0.55)';
            ctx.beginPath(); ctx.arc(px, py, 12, 0, Math.PI * 2); ctx.stroke();
          }

          ctx.font = `600 11px ${FONT_MONO}`;
          ctx.fillStyle = pt.color;
          const offY = pt.id === 'L1' ? -15 : pt.id === 'L2' ? -16 : pt.id === 'L4' ? -12 : pt.id === 'L5' ? 18 : -14;
          ctx.fillText(`${pt.id}${pt.stable ? ' (稳定)' : ''}`, px, py + offY);
        }

        ctx.font = `11px ${FONT_UI}`;
        ctx.fillStyle = '#8fa9c4';
        ctx.textAlign = 'center';
        ctx.fillText('等势线采用放大质量比 (μ=0.02) 展示几何拓扑 · 真实日地 L1/L2 距地仅 0.01 AU (~150 万 km)', cx, Math.min(height - 138, cy + scale * 1.12));
      } else if (shotMode === 'l2shadow') {
        // SHOT 1: Earth -> L2 True-Scale Corridor with Umbra, Penumbra, Moon Orbit & Saddle Vector Arrows
        const leftX = Math.max(78, width * 0.16);
        const spanPx = Math.min(width * 0.66, 680);
        // xKm in [-100,000 .. +2,100,000] mapped linearly across spanPx
        const xToPx = (xKm) => leftX + (xKm / 2_100_000) * spanPx;
        const yToPx = (yKm) => cy - (yKm / 2_100_000) * spanPx;

        const earthX = xToPx(0);
        const l2X = xToPx(realL2.distEarthKm);
        const umbraTipX = xToPx(EARTH_UMBRA_LENGTH_KM);

        // Incoming sunlight rays from far left
        ctx.save();
        for (let k = -2; k <= 2; k++) {
          const ry = cy + k * 34;
          const g = ctx.createLinearGradient(10, ry, earthX - 24, ry);
          g.addColorStop(0, 'rgba(255, 224, 148, 0.05)');
          g.addColorStop(1, 'rgba(255, 224, 148, 0.30)');
          ctx.strokeStyle = g;
          ctx.lineWidth = 1.3;
          ctx.beginPath(); ctx.moveTo(10, ry); ctx.lineTo(earthX - 24, ry); ctx.stroke();
        }
        ctx.restore();

        // Penumbra cone (visually clear, radius exaggerated slightly for pixel legibility with label)
        const penPxL2 = Math.max(22, (earthPenumbraRadiusKm(realL2.distEarthKm) / 2_100_000) * spanPx * 2.8);
        if (showExtras) {
          ctx.fillStyle = 'rgba(130, 150, 180, 0.14)';
          ctx.beginPath();
          ctx.moveTo(earthX, cy - 11);
          ctx.lineTo(xToPx(2_050_000), cy - penPxL2 * 1.32);
          ctx.lineTo(xToPx(2_050_000), cy + penPxL2 * 1.32);
          ctx.lineTo(earthX, cy + 11);
          ctx.closePath();
          ctx.fill();

          // Dark Umbra cone tapering to a point at 138.3万 km (JUST BEFORE L2!)
          ctx.fillStyle = 'rgba(2, 5, 12, 0.88)';
          ctx.strokeStyle = 'rgba(252, 85, 59, 0.55)';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(earthX, cy - 11);
          ctx.lineTo(umbraTipX, cy);
          ctx.lineTo(earthX, cy + 11);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          ctx.font = `10px ${FONT_MONO}`;
          ctx.fillStyle = '#ff9885';
          ctx.textAlign = 'center';
          ctx.fillText('本影尖端 138万 km', umbraTipX, cy + 28);
        }

        // Moon orbit circle (384,400 km radius around Earth)
        const moonR = (384_400 / 2_100_000) * spanPx;
        ctx.strokeStyle = 'rgba(180, 200, 224, 0.30)';
        ctx.setLineDash([3, 4]);
        ctx.beginPath(); ctx.arc(earthX, cy, moonR, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#cbd5e1';
        ctx.beginPath(); ctx.arc(earthX + moonR * 0.72, cy - moonR * 0.69, 3.5, 0, Math.PI * 2); ctx.fill();
        ctx.font = `10px ${FONT_UI}`;
        ctx.fillStyle = '#9db4cc';
        ctx.textAlign = 'center';
        ctx.fillText('月球轨道 (38.4万 km)', earthX, cy - moonR - 10);

        // Earth globe
        if (sphere) {
          sphere.draw(ctx, 'earth', earthX, cy, 15, [-0.96, 0, 0.25], 0);
        } else {
          ctx.fillStyle = '#4da6ff';
          ctx.beginPath(); ctx.arc(earthX, cy, 12, 0, Math.PI * 2); ctx.fill();
        }
        ctx.font = `11px ${FONT_UI}`;
        ctx.fillStyle = '#d9ebff';
        ctx.fillText('地球', earthX, cy + 30);

        // JWST Halo orbit projection in (x, y) ecliptic plane around L2!
        ctx.strokeStyle = 'rgba(255, 208, 107, 0.65)';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        halo.points.forEach((pt, idx) => {
          const px = xToPx(pt.xEarthKm);
          const py = yToPx(pt.yKm);
          if (idx === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        });
        ctx.closePath();
        ctx.stroke();

        // L2 saddle point
        ctx.fillStyle = '#ffd06b';
        ctx.beginPath(); ctx.arc(l2X, cy, 5.5, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.2; ctx.stroke();
        ctx.font = `600 11px ${FONT_MONO}`;
        ctx.fillStyle = '#ffd06b';
        ctx.fillText('L2 (150.2万 km · 鞍点)', l2X, cy - 18);

        // Live JWST spacecraft along Halo orbit
        const jx = xToPx(j.xEarthKm);
        const jy = yToPx(j.yKm);
        drawJwstGlyph(ctx, jx, jy, Math.PI, 0.95);
        ctx.font = `11px ${FONT_UI}`;
        ctx.fillStyle = '#ffe5a8';
        ctx.textAlign = 'left';
        ctx.fillText(`JWST 韦布（距地影轴 ${(j.offAxisKm / 10000).toFixed(1)} 万 km）`, jx + 22, jy + 4);

        // Scale bar
        ctx.font = `11px ${FONT_UI}`;
        ctx.fillStyle = '#8fa9c4';
        ctx.textAlign = 'center';
        ctx.fillText('JWST 绕 L2 做宽达 83 万公里的巨幅晕轨——永远远离地球半影，确保太阳能电池永不断电！', cx, Math.min(height - 138, cy + Math.min(height * 0.28, 165)));
      } else {
        // SHOT 2: Oblique 3D Perspective of JWST's Halo Orbit + Detailed 5-Layer Sunshield Attitude!
        const scale = Math.min(width * 0.25, height * 0.24, 175) / 850_000;
        // Oblique projection looking from antisunward-east-north back toward L2, Earth & Sun
        const proj3 = (dxL2, y, z) => {
          const sx = cx + y * scale * 0.95 + dxL2 * scale * 0.42;
          const sy = cy - z * scale * 0.95 + dxL2 * scale * 0.22;
          return [sx, sy];
        };

        // Sun-Earth axis piercing cleanly through center of Halo orbit
        const [sunAxisX, sunAxisY] = proj3(-1_500_000, 0, 0);
        const [farAxisX, farAxisY] = proj3(600_000, 0, 0);
        ctx.strokeStyle = 'rgba(255, 208, 107, 0.30)';
        ctx.setLineDash([5, 5]);
        ctx.lineWidth = 1.3;
        ctx.beginPath(); ctx.moveTo(sunAxisX, sunAxisY); ctx.lineTo(farAxisX, farAxisY); ctx.stroke();
        ctx.setLineDash([]);

        // Earth & Sun direction badge along the axis
        ctx.fillStyle = '#4da6ff';
        ctx.beginPath(); ctx.arc(sunAxisX + 42, sunAxisY + 22, 6.5, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#ffd26b';
        ctx.beginPath(); ctx.arc(sunAxisX, sunAxisY, 10, 0, Math.PI * 2); ctx.fill();
        ctx.font = `11px ${FONT_UI}`;
        ctx.fillStyle = '#ffd996';
        ctx.textAlign = 'right';
        ctx.fillText('太阳 + 地球 + 月球（全部位于热侧同一方向！）', sunAxisX - 14, sunAxisY - 6);

        // Earth shadow zone disc at L2 center (tiny compared to 83万 km Halo!)
        const [l2x, l2y] = proj3(0, 0, 0);
        ctx.fillStyle = 'rgba(252, 85, 59, 0.22)';
        ctx.strokeStyle = 'rgba(252, 85, 59, 0.65)';
        ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.arc(l2x, l2y, 12, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.font = `10px ${FONT_MONO}`;
        ctx.fillStyle = '#ff9885';
        ctx.textAlign = 'center';
        ctx.fillText('L2 与地球半影区', l2x, l2y + 24);

        // Full 3D Halo Orbit loop
        ctx.strokeStyle = 'rgba(143, 216, 255, 0.72)';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        halo.points.forEach((pt, idx) => {
          const [px, py] = proj3(pt.dxL2Km, pt.yKm, pt.zKm);
          if (idx === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        });
        ctx.closePath();
        ctx.stroke();

        // Live JWST spacecraft with prominent sunshield orientation vector toward Sun+Earth
        const [jx, jy] = proj3(j.dxL2Km, j.yKm, j.zKm);
        const sunAngle = Math.atan2(sunAxisY - jy, sunAxisX - jx);

        if (showExtras) {
          // Draw thermal radiation block cone on hot side vs deep-space IR field of view on cold side
          ctx.save();
          ctx.translate(jx, jy);
          ctx.rotate(sunAngle);
          // Warm solar flux arrow hitting the 5-layer Kapton shield
          const hotGrad = ctx.createLinearGradient(8, 0, 62, 0);
          hotGrad.addColorStop(0, 'rgba(255, 152, 84, 0.45)');
          hotGrad.addColorStop(1, 'rgba(255, 152, 84, 0)');
          ctx.fillStyle = hotGrad;
          ctx.beginPath();
          ctx.moveTo(8, -18); ctx.lineTo(62, -32); ctx.lineTo(62, 32); ctx.lineTo(8, 18);
          ctx.closePath();
          ctx.fill();

          // Cold deep-space infrared field of view cone (-x)
          const coldGrad = ctx.createLinearGradient(-16, 0, -96, 0);
          coldGrad.addColorStop(0, 'rgba(127, 212, 255, 0.34)');
          coldGrad.addColorStop(1, 'rgba(127, 212, 255, 0)');
          ctx.fillStyle = coldGrad;
          ctx.beginPath();
          ctx.moveTo(-16, -8); ctx.lineTo(-96, -42); ctx.lineTo(-96, 42); ctx.lineTo(-16, 8);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }

        drawJwstGlyph(ctx, jx, jy, sunAngle, 1.45);

        ctx.font = `11px ${FONT_MONO}`;
        ctx.fillStyle = '#ffb578';
        ctx.textAlign = 'left';
        ctx.fillText('热侧 +110°C (383 K) 朝向日/地/月', jx + 28, jy - 12);
        ctx.fillStyle = '#8fd8ff';
        ctx.fillText('冷侧 -233°C (40 K) 6.5m 镀金镜面望向深空', jx + 28, jy + 10);
      }

      // Top-right telemetry card (desktop)
      if (width >= 680 && height >= 420) {
        const bw = 216, bh = 114;
        const bx = width - bw - 26, by = 82;
        ctx.fillStyle = 'rgba(7, 11, 18, 0.84)';
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 10); ctx.fill(); ctx.stroke();

        ctx.font = `10px ${FONT_MONO}`;
        ctx.fillStyle = '#9db4cc';
        ctx.textAlign = 'left';
        ctx.fillText('JWST L2 TELEMETRY', bx + 12, by + 18);
        ctx.font = `600 18px ${FONT_MONO}`;
        ctx.fillStyle = '#ffd06b';
        ctx.fillText(`${(j.distEarthKm / 10000).toFixed(1)} 万 km`, bx + 12, by + 44);
        ctx.font = `10px ${FONT_MONO}`;
        ctx.fillStyle = '#cfe4f8';
        ctx.fillText(`光行时 ${j.lightTimeSec.toFixed(2)} 秒（单程）`, bx + 12, by + 66);
        ctx.fillText(`日地张角 ${j.sunEarthAngleDeg.toFixed(1)}°（同侧遮挡）`, bx + 12, by + 84);
        ctx.fillStyle = '#6ee7b7';
        ctx.fillText(`地影避让 ${(j.offAxisKm / 10000).toFixed(1)} 万 km · 永无月/地食`, bx + 12, by + 102);
      }

      const head = shotMode === 'roche'
        ? '日地引力与离心力造就 5 个拉格朗日平衡点'
        : shotMode === 'l2shadow'
          ? 'L2 位于地球背日侧 150 万公里（鞍点需微推维持）'
          : '五层遮阳罩同时挡住日、地、月热辐射（冷侧 40 K）';
      const detail = shotMode === 'roche'
        ? 'L1/L2/L3 是不稳定鞍点，L4/L5 在科里奥利力保护下稳定；JWST 选择 L2 而非 L4/L5，只因需要同时背对太阳、地球与月球。'
        : shotMode === 'l2shadow'
          ? `地球本影在 138 万 km 处收尖，L2 处半影半径约 1.3 万 km；JWST 绕 L2 走大晕轨保持 ≥35 万 km 偏心距，全程满电运行。`
          : `晕轨第 ${j.day.toFixed(0)} / 180 天 · 距地球 ${(j.distEarthKm / 10000).toFixed(1)} 万公里（单程光行时 ${j.lightTimeSec.toFixed(2)} 秒），热侧 383 K / 冷侧 40 K。`;

      return {
        ready: true,
        head,
        detail,
        reading: `距地 ${(j.distEarthKm / 10000).toFixed(1)} 万 km · 光行时 ${j.lightTimeSec.toFixed(2)} s · 晕轨第 ${j.day.toFixed(0)} 天`,
      };
    },
    dispose() {
      sphere?.dispose();
    },
  };
}
