import {
  A0_KM,
  HORSESHOE_CYCLE_DAYS,
  HORSESHOE_SWAP1_DAY,
  HORSESHOE_SWAP2_DAY,
  MASS_RATIO_J_TO_E,
  SUM_MEAN_RADII_KM,
  horseshoeStateAt,
  sampleHorseshoeCycle,
} from '../sky-lab/horseshoe-orbit-model.js';

const FONT_UI = '"Microsoft YaHei", "PingFang SC", system-ui, sans-serif';
const FONT_MONO = 'Consolas, ui-monospace, monospace';

function drawSaturn(ctx, cx, cy, r) {
  // Subtle translucent ring system tilted slightly for iconic Saturn identity
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.22);

  // Back half of rings
  ctx.strokeStyle = 'rgba(226, 206, 170, 0.36)';
  ctx.lineWidth = Math.max(2, r * 0.24);
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 1.95, r * 0.56, 0, Math.PI, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(180, 160, 128, 0.22)';
  ctx.lineWidth = Math.max(1.2, r * 0.12);
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 1.52, r * 0.44, 0, Math.PI, Math.PI * 2);
  ctx.stroke();

  // Saturn globe
  const g = ctx.createRadialGradient(-r * 0.32, -r * 0.28, r * 0.08, 0, 0, r);
  g.addColorStop(0, '#f7e5c2');
  g.addColorStop(0.55, '#cfa977');
  g.addColorStop(1, '#6f5133');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();

  // Equatorial cloud band hint
  ctx.strokeStyle = 'rgba(255, 240, 210, 0.28)';
  ctx.lineWidth = Math.max(1, r * 0.14);
  ctx.beginPath();
  ctx.moveTo(-r * 0.92, 0);
  ctx.lineTo(r * 0.92, 0);
  ctx.stroke();

  // Front half of rings
  ctx.strokeStyle = 'rgba(235, 216, 178, 0.52)';
  ctx.lineWidth = Math.max(2, r * 0.24);
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 1.95, r * 0.56, 0, 0, Math.PI);
  ctx.stroke();

  ctx.restore();
}

function drawArrow(ctx, x1, y1, x2, y2, color, width = 2) {
  const ang = Math.atan2(y2 - y1, x2 - x1);
  const head = 7;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - head * Math.cos(ang - 0.45), y2 - head * Math.sin(ang - 0.45));
  ctx.lineTo(x2 - head * Math.cos(ang + 0.45), y2 - head * Math.sin(ang + 0.45));
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export async function observation({ canvas }) {
  const ctx = canvas.getContext('2d');
  const cycle = sampleHorseshoeCycle(360);

  // Map seek value [0..2] onto the 8-year double-swap cycle:
  //   Shot 0 (0.00..0.65): Inertial top-down chase (day 0 -> ~580 d, approaching first encounter)
  //   Shot 1 (0.65..1.45): Co-rotating asymmetric horseshoe panorama (full swap sweep across day ~580 -> ~2150 d)
  //   Shot 2 (1.45..2.00): Close-up 4-year swap encounter right around Swap #1 / Swap #2
  const mapDay = (value, forceFullCorot) => {
    if (forceFullCorot) return (value / 2) * HORSESHOE_CYCLE_DAYS;
    if (value <= 0.65) {
      return (value / 0.65) * (HORSESHOE_SWAP1_DAY - 140);
    }
    if (value <= 1.45) {
      const u = (value - 0.65) / 0.80;
      return (HORSESHOE_SWAP1_DAY - 140) + u * (HORSESHOE_SWAP2_DAY - HORSESHOE_SWAP1_DAY);
    }
    // Shot 2: slow-motion close-up sweeping smoothly across the exact swap turnaround (±110 days around Swap #2)
    const u = (value - 1.45) / 0.55;
    return (HORSESHOE_SWAP2_DAY - 110) + u * 220;
  };

  return {
    kicker: 'SATURN CO-ORBITAL // JANUS & EPIMETHEUS',
    tools: '换轨实验台',
    steps: ['惯性系追逐', '共转马蹄轨全景', '近距换轨特写'],
    switches: ['三镜头导览', '全程共转马蹄系'],
    initial: 1.0,
    duration: 22000,
    note: '导心共轨方程 RK4 积分（质量比 3.6:1，半长轴 ~151,450 km）· 径向偏移 Δa 经视觉放大以便辨认，读数为真实公里数',
    draw(value, choice, width, height, dpr) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const bg = ctx.createRadialGradient(width * 0.5, height * 0.45, 10, width * 0.5, height * 0.45, Math.max(width, height) * 0.72);
      bg.addColorStop(0, '#0d1626');
      bg.addColorStop(1, '#04060b');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, width, height);

      const forceFullCorot = choice === 1;
      const day = mapDay(value, forceFullCorot);
      const s = horseshoeStateAt(day);

      const shotMode = forceFullCorot
        ? 'corot'
        : value < 0.65 ? 'inertial' : value < 1.45 ? 'corot' : 'closeup';

      const cx = width * 0.5;
      const cy = height * 0.47;
      const baseR = Math.min(width * 0.34, height * 0.31, 215);
      // Visual radial magnification: ±40 km real shift maps to ±(0.14 * baseR)
      const radialGain = (baseR * 0.14) / 40;

      if (shotMode === 'inertial') {
        // SHOT 0: Top-down Saturn-centric inertial chase view
        // Draw mean co-orbital reference circle & faint inner/outer lanes
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.10)';
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 5]);
        ctx.beginPath();
        ctx.arc(cx, cy, baseR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        const rJ = baseR + s.janus.daKm * radialGain;
        const rE = baseR + s.epimetheus.daKm * radialGain;

        ctx.strokeStyle = 'rgba(255, 208, 107, 0.25)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(cx, cy, rJ, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(127, 212, 255, 0.25)';
        ctx.beginPath();
        ctx.arc(cx, cy, rE, 0, Math.PI * 2);
        ctx.stroke();

        drawSaturn(ctx, cx, cy, Math.max(20, baseR * 0.2));

        // Prograde motion arcs (CCW -> decreasing canvas angle)
        const angJ = -s.janus.visualInertialRad;
        const angE = -s.epimetheus.visualInertialRad;
        const jx = cx + Math.cos(angJ) * rJ;
        const jy = cy + Math.sin(angJ) * rJ;
        const ex = cx + Math.cos(angE) * rE;
        const ey = cy + Math.sin(angE) * rE;

        // Trailing arcs
        ctx.strokeStyle = 'rgba(255, 208, 107, 0.65)';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(cx, cy, rJ, angJ, angJ + 0.72);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(127, 212, 255, 0.65)';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(cx, cy, rE, angE, angE + 0.92);
        ctx.stroke();

        // Angular separation arc between moons
        ctx.strokeStyle = 'rgba(252, 85, 59, 0.45)';
        ctx.lineWidth = 1.2;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(jx, jy);
        ctx.moveTo(cx, cy);
        ctx.lineTo(ex, ey);
        ctx.stroke();
        ctx.setLineDash([]);

        // Moons
        ctx.fillStyle = s.janus.color;
        ctx.beginPath();
        ctx.arc(jx, jy, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.2;
        ctx.stroke();

        ctx.fillStyle = s.epimetheus.color;
        ctx.beginPath();
        ctx.arc(ex, ey, 5.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.font = `12px ${FONT_UI}`;
        ctx.fillStyle = '#ffd06b';
        ctx.textAlign = jx >= cx ? 'left' : 'right';
        ctx.fillText(`土卫十 (${s.janusIsOuter ? '外轨 · 稍慢' : '内轨 · 稍快'})`, jx + (jx >= cx ? 12 : -12), jy - 4);
        ctx.fillStyle = '#7fd4ff';
        ctx.textAlign = ex >= cx ? 'left' : 'right';
        ctx.fillText(`土卫十一 (${s.janusIsOuter ? '内轨 · 追赶中' : '外轨 · 稍慢'})`, ex + (ex >= cx ? 12 : -12), ey + 12);

        // Collision paradox callout at bottom-center of arena
        ctx.font = `11px ${FONT_MONO}`;
        ctx.fillStyle = '#9db4cc';
        ctx.textAlign = 'center';
        ctx.fillText(
          `轨道半径差 |Δa| = ${Math.abs(s.deltaAKm).toFixed(1)} km  <  两星半径之和 ${SUM_MEAN_RADII_KM.toFixed(0)} km（直接擦过必相撞！）`,
          cx,
          Math.min(height - 142, cy + baseR + 42),
        );
      } else if (shotMode === 'corot') {
        // SHOT 1: Mean Co-Rotating Frame showing FULL Asymmetric Horseshoe Tracks!
        // Reference co-orbital circle a0
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.11)';
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 5]);
        ctx.beginPath();
        ctx.arc(cx, cy, baseR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        // Full Epimetheus horseshoe ribbon (huge ~273 deg sweeping horseshoe, 3.6x wider!)
        ctx.strokeStyle = 'rgba(127, 212, 255, 0.58)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        cycle.samples.forEach((pt, idx) => {
          const r = baseR + pt.epimetheus.daKm * radialGain;
          const a = -pt.epimetheus.thetaRad;
          const x = cx + Math.cos(a) * r;
          const y = cy + Math.sin(a) * r;
          if (idx === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        });
        ctx.closePath();
        ctx.stroke();

        // Full Janus horseshoe ribbon (compact ~76 deg golden arc, 3.6x narrower!)
        ctx.strokeStyle = 'rgba(255, 208, 107, 0.72)';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        cycle.samples.forEach((pt, idx) => {
          const r = baseR + pt.janus.daKm * radialGain;
          const a = -pt.janus.thetaRad;
          const x = cx + Math.cos(a) * r;
          const y = cy + Math.sin(a) * r;
          if (idx === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        });
        ctx.closePath();
        ctx.stroke();

        drawSaturn(ctx, cx, cy, Math.max(20, baseR * 0.2));

        // Mark both swap turnarounds (glowing rings near ±40 deg)
        for (const swapDay of [HORSESHOE_SWAP1_DAY, HORSESHOE_SWAP2_DAY]) {
          const sw = horseshoeStateAt(swapDay);
          const midAng = -(sw.janus.thetaRad + sw.epimetheus.thetaRad) / 2;
          const sx = cx + Math.cos(midAng) * baseR;
          const sy = cy + Math.sin(midAng) * baseR;
          ctx.strokeStyle = 'rgba(252, 61, 33, 0.45)';
          ctx.lineWidth = 1.2;
          ctx.setLineDash([2, 3]);
          ctx.beginPath();
          ctx.arc(sx, sy, 15, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
        }

        // Current moon positions in co-rotating frame
        const rJ = baseR + s.janus.daKm * radialGain;
        const rE = baseR + s.epimetheus.daKm * radialGain;
        const aJ = -s.janus.thetaRad;
        const aE = -s.epimetheus.thetaRad;
        const jx = cx + Math.cos(aJ) * rJ;
        const jy = cy + Math.sin(aJ) * rJ;
        const ex = cx + Math.cos(aE) * rE;
        const ey = cy + Math.sin(aE) * rE;

        // Encounter glow if close
        if (s.isEncounter) {
          ctx.strokeStyle = 'rgba(252, 85, 59, 0.85)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(jx, jy);
          ctx.lineTo(ex, ey);
          ctx.stroke();
        }

        ctx.fillStyle = s.janus.color;
        ctx.beginPath();
        ctx.arc(jx, jy, 7.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.4;
        ctx.stroke();

        ctx.fillStyle = s.epimetheus.color;
        ctx.beginPath();
        ctx.arc(ex, ey, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Annotations
        ctx.font = `12px ${FONT_UI}`;
        ctx.fillStyle = '#ffd06b';
        ctx.textAlign = 'left';
        ctx.fillText(`土卫十 · 窄马蹄 (±10.6 km)`, cx + baseR + 26 > width - 160 ? jx - 10 : cx + baseR * 0.72, cy - baseR * 0.62);
        ctx.fillStyle = '#7fd4ff';
        ctx.textAlign = 'right';
        ctx.fillText(`土卫十一 · 宽马蹄 (±38.3 km · ${MASS_RATIO_J_TO_E.toFixed(1)}× 振幅)`, Math.max(210, cx - baseR * 0.58), cy - baseR * 0.78);
      } else {
        // SHOT 2: Close-Up 4-Year Gravitational Swap Encounter (local co-rotating patch!)
        // Linearize local frame around encounter mean longitude: horizontal = radial offset da (km), vertical = azimuthal offset (deg)
        const sw = horseshoeStateAt(HORSESHOE_SWAP2_DAY);
        const refTheta = (sw.janus.thetaRad + sw.epimetheus.thetaRad) / 2;

        const padX = Math.max(44, width * 0.14);
        const boxW = Math.min(width - padX * 2, 620);
        const boxH = Math.min(height * 0.50, 320);
        const left = cx - boxW * 0.5;
        const top = cy - boxH * 0.5;

        // Subtle Saturn-inward vs outward shading
        const bgPatch = ctx.createLinearGradient(left, top, left + boxW, top);
        bgPatch.addColorStop(0, 'rgba(235, 198, 134, 0.08)');
        bgPatch.addColorStop(0.5, 'rgba(10, 18, 30, 0.25)');
        bgPatch.addColorStop(1, 'rgba(127, 212, 255, 0.05)');
        ctx.fillStyle = bgPatch;
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(left, top, boxW, boxH, 12);
        ctx.fill();
        ctx.stroke();

        // Axis mapping: x = daKm in [-52, +52], y = (theta - refTheta) in [-28 deg, +28 deg]
        const mapX = (daKm) => left + boxW * 0.5 + (daKm / 52) * (boxW * 0.44);
        const mapY = (dThetaDeg) => top + boxH * 0.5 - (dThetaDeg / 28) * (boxH * 0.42);

        // Reference line a0
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(mapX(0), top + 16);
        ctx.lineTo(mapX(0), top + boxH - 16);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.font = `10px ${FONT_MONO}`;
        ctx.fillStyle = '#8fa9c4';
        ctx.textAlign = 'left';
        ctx.fillText('← 朝向土星（内轨更快）', left + 12, top + 20);
        ctx.textAlign = 'right';
        ctx.fillText('背离土星（外轨更慢）→', left + boxW - 12, top + 20);
        ctx.textAlign = 'center';
        ctx.fillText('平均共轨半径 a₀ = 151,450 km', mapX(0), top + boxH - 10);

        // Draw U-turn trajectories around Swap #2 (±130 days)
        const drawTurn = (isJanus, color) => {
          ctx.strokeStyle = color;
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          let started = false;
          for (let d = HORSESHOE_SWAP2_DAY - 130; d <= HORSESHOE_SWAP2_DAY + 130; d += 4) {
            const pt = horseshoeStateAt(d);
            const m = isJanus ? pt.janus : pt.epimetheus;
            let dAng = (m.thetaRad - refTheta) * (180 / Math.PI);
            while (dAng > 180) dAng -= 360;
            while (dAng < -180) dAng += 360;
            if (Math.abs(dAng) > 29) continue;
            const px = mapX(m.daKm);
            const py = mapY(dAng);
            if (!started) { ctx.moveTo(px, py); started = true; } else ctx.lineTo(px, py);
          }
          ctx.stroke();
        };
        drawTurn(true, 'rgba(255, 208, 107, 0.72)');
        drawTurn(false, 'rgba(127, 212, 255, 0.72)');

        // Current moon positions inside encounter box
        const wrapRelDeg = (rad) => {
          let d = (rad - refTheta) * (180 / Math.PI);
          while (d > 180) d -= 360;
          while (d < -180) d += 360;
          return d;
        };
        const jDeg = wrapRelDeg(s.janus.thetaRad);
        const eDeg = wrapRelDeg(s.epimetheus.thetaRad);
        const jx = mapX(s.janus.daKm), jy = mapY(jDeg);
        const ex = mapX(s.epimetheus.daKm), ey = mapY(eDeg);

        // Mutual gravitational tug arrows (Newton's 3rd Law -> energy & orbit swap!)
        const pullStrength = Math.max(0.25, Math.min(1, 22000 / Math.max(12000, s.separationKm)));
        const dySign = ey > jy ? 1 : -1;
        drawArrow(ctx, jx, jy, jx, jy + dySign * 36 * pullStrength, '#fc553b', 2.2);
        drawArrow(ctx, ex, ey, ex, ey - dySign * 48 * pullStrength, '#fc553b', 2.2);

        // Separation chord line
        ctx.strokeStyle = 'rgba(252, 85, 59, 0.45)';
        ctx.setLineDash([3, 3]);
        ctx.beginPath(); ctx.moveTo(jx, jy); ctx.lineTo(ex, ey); ctx.stroke();
        ctx.setLineDash([]);

        // Moon discs
        ctx.fillStyle = s.janus.color;
        ctx.beginPath(); ctx.arc(jx, jy, 9, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke();

        ctx.fillStyle = s.epimetheus.color;
        ctx.beginPath(); ctx.arc(ex, ey, 6.5, 0, Math.PI * 2); ctx.fill();
        ctx.stroke();

        ctx.font = `12px ${FONT_UI}`;
        ctx.fillStyle = '#ffd06b';
        ctx.textAlign = jx > ex ? 'left' : 'right';
        ctx.fillText(`土卫十 Δa = ${s.janus.daKm >= 0 ? '+' : ''}${s.janus.daKm.toFixed(1)} km`, jx + (jx > ex ? 14 : -14), jy + 4);
        ctx.fillStyle = '#7fd4ff';
        ctx.textAlign = ex >= jx ? 'left' : 'right';
        ctx.fillText(`土卫十一 Δa = ${s.epimetheus.daKm >= 0 ? '+' : ''}${s.epimetheus.daKm.toFixed(1)} km`, ex + (ex >= jx ? 14 : -14), ey + 4);

        ctx.font = `11px ${FONT_MONO}`;
        ctx.fillStyle = '#fc8d78';
        ctx.textAlign = 'center';
        ctx.fillText(
          `最近距离仅 ~14,200 km · 彼此拉扯互换角动量：失能者跌入内轨提速，获能者升入外轨减速！`,
          cx,
          top + boxH + 22,
        );
      }

      // Top-right telemetry inset (desktop)
      if (width >= 680 && height >= 420) {
        const bw = 218, bh = 128;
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
        ctx.fillText('ORBIT SWAP Δa(t) // 8-YR CYCLE', bx + 12, by + 18);

        const gx = bx + 12, gy = by + 28, gw = bw - 24, gh = 64;
        ctx.strokeStyle = 'rgba(255,255,255,0.14)';
        ctx.beginPath();
        ctx.moveTo(gx, gy + gh / 2);
        ctx.lineTo(gx + gw, gy + gh / 2);
        ctx.stroke();

        // Epimetheus da(t) curve
        ctx.strokeStyle = '#7fd4ff';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        cycle.samples.forEach((pt, idx) => {
          const px = gx + (pt.day / HORSESHOE_CYCLE_DAYS) * gw;
          const py = gy + gh / 2 - (pt.epimetheus.daKm / 46) * (gh / 2);
          if (idx === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        });
        ctx.stroke();

        // Janus da(t) curve
        ctx.strokeStyle = '#ffd06b';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        cycle.samples.forEach((pt, idx) => {
          const px = gx + (pt.day / HORSESHOE_CYCLE_DAYS) * gw;
          const py = gy + gh / 2 - (pt.janus.daKm / 46) * (gh / 2);
          if (idx === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        });
        ctx.stroke();

        const curPx = gx + (s.day / HORSESHOE_CYCLE_DAYS) * gw;
        ctx.strokeStyle = 'rgba(252, 61, 33, 0.75)';
        ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(curPx, gy); ctx.lineTo(curPx, gy + gh); ctx.stroke();

        ctx.font = `10px ${FONT_MONO}`;
        ctx.fillStyle = '#dce8f6';
        ctx.fillText(`Δa = ${s.deltaAKm >= 0 ? '+' : ''}${s.deltaAKm.toFixed(1)} km · 相距 ${(s.separationKm / 1000).toFixed(1)}k km`, bx + 12, by + 112);
      }

      const head = shotMode === 'closeup' || s.isEncounter
        ? `近距引力换轨中（相距 ${(s.separationKm / 1000).toFixed(1)} 万公里）`
        : shotMode === 'inertial'
          ? `内轨追赶外轨：半径差仅 ${Math.abs(s.deltaAKm).toFixed(1)} km`
          : `共转系走出 3.6:1 不对称双马蹄轨`;
      const detail = shotMode === 'closeup' || s.isEncounter
        ? `内轨卫星被前方外轨卫星拉着提速反而升入外轨变慢；外轨卫星被向后拉扯反而跌入内轨加速——擦肩掉头永不相撞！`
        : `第 ${s.year.toFixed(2)} 年 · 土卫十 ${s.janus.aKm.toFixed(0)} km / 土卫十一 ${s.epimetheus.aKm.toFixed(0)} km · 夹角 ${s.sepDeg.toFixed(1)}°（两星半径和 148 km > 50 km 轨道间距）。`;

      return {
        ready: true,
        head,
        detail,
        reading: `第 ${s.year.toFixed(2)} 年 · Δa ${s.deltaAKm >= 0 ? '+' : ''}${s.deltaAKm.toFixed(1)} km · ${(s.separationKm / 1000).toFixed(1)}k km`,
      };
    },
    dispose() {},
  };
}
