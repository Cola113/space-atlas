import {
  MERCURY_A_AU,
  MERCURY_E,
  MERCURY_ORBIT_DAYS,
  MERCURY_ROTATION_RATE_DEG_DAY,
  MERCURY_SOLAR_DAY,
  mercuryStateAt,
  sampleDoubleSunriseWindow,
  sampleMercurySolarDay,
} from '../sky-lab/mercury-resonance-model.js';

const FONT_UI = '"Microsoft YaHei", "PingFang SC", system-ui, sans-serif';
const FONT_MONO = 'Consolas, ui-monospace, monospace';

export async function observation({ canvas }) {
  const ctx = canvas.getContext('2d');
  const full90 = sampleMercurySolarDay(90, 352);
  const full0 = sampleMercurySolarDay(0, 352);
  const win90 = sampleDoubleSunriseWindow(90, 220);
  // For 0° Caloris hot pole, zenith retrograde hover occurs around Perihelion #1 (day = 0 / 175.94 d)
  const win0 = (() => {
    const pts = [];
    for (let i = 0; i <= 220; i++) {
      const rel = -11 + (i / 220) * 22;
      const d = rel < 0 ? MERCURY_SOLAR_DAY + rel : rel;
      pts.push({ ...mercuryStateAt(d, 0), relDay: rel });
    }
    return { points: pts };
  })();

  // Map value [0..2] across the 3 shots:
  //   Shot 0 (0.00..0.70): Full eccentric orbit overview (0 -> 76 d)
  //   Shot 1 (0.70..1.35): Perihelion angular velocity overtake closeup
  //   Shot 2 (1.35..2.00): Equatorial horizon panorama (90°E double sunrise around day 88, or 0° zenith hover around day 0)
  const mapState = (value, choice) => {
    const lonDeg = choice === 1 ? 0 : 90;
    if (value <= 0.70) {
      const day = (value / 0.70) * 76;
      return { day, relDay: day - MERCURY_ORBIT_DAYS, s: mercuryStateAt(day, lonDeg) };
    }
    if (value <= 1.35) {
      const u = (value - 0.70) / 0.65;
      const rel = -12 + u * 24;
      const day = choice === 1
        ? (rel < 0 ? MERCURY_SOLAR_DAY + rel : rel)
        : MERCURY_ORBIT_DAYS + rel;
      return { day, relDay: rel, s: mercuryStateAt(day, lonDeg) };
    }
    const u = (value - 1.35) / 0.65;
    const rel = -10 + u * 20;
    const day = choice === 1
      ? (rel < 0 ? MERCURY_SOLAR_DAY + rel : rel)
      : MERCURY_ORBIT_DAYS + rel;
    return { day, relDay: rel, s: mercuryStateAt(day, lonDeg) };
  };

  return {
    kicker: 'MERCURY // 3:2 SPIN-ORBIT RESONANCE',
    tools: '水星日出实验台',
    steps: ['3:2 椭圆俯视', '近日点角速反超', '东地平线二次日出'],
    switches: ['90°E 二次日出经度', '0° 卡洛里热门经度'],
    initial: 1.66,
    duration: 21000,
    note: '精确开普勒方程（e = 0.20563，公转 87.97 天，自转 58.65 天，严格 3:2 共振）· 赤道零倾角近似',
    draw(value, choice, width, height, dpr) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const lonDeg = choice === 1 ? 0 : 90;
      const { relDay, s } = mapState(value, choice);
      const fullData = choice === 1 ? full0 : full90;
      const winData = choice === 1 ? win0 : win90;

      const shotMode = value < 0.70 ? 'orbit' : value < 1.35 ? 'perihelion' : 'horizon';

      if (shotMode !== 'horizon') {
        const bg = ctx.createRadialGradient(width * 0.5, height * 0.45, 10, width * 0.5, height * 0.45, Math.max(width, height) * 0.74);
        bg.addColorStop(0, '#101826');
        bg.addColorStop(1, '#04060b');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, width, height);

        const cx = width * 0.5;
        const cy = height * 0.47;
        const zoomed = shotMode === 'perihelion';
        const scale = zoomed
          ? Math.min(width * 0.72, height * 0.68) / (MERCURY_A_AU * 1.15)
          : Math.min(width * 0.37, height * 0.33) / MERCURY_A_AU;

        // Shift sun slightly left in perihelion zoom so the perihelion (+x) arc fills center stage
        const sunX = zoomed ? cx - MERCURY_A_AU * 0.45 * scale : cx + MERCURY_A_AU * MERCURY_E * scale * 0.55;
        const sunY = cy;
        const toXY = (xAu, yAu) => [sunX + xAu * scale, sunY - yAu * scale];

        // Draw Mercury's eccentric ellipse
        ctx.strokeStyle = 'rgba(155, 195, 235, 0.30)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        for (let i = 0; i <= 180; i++) {
          const E = (i / 180) * Math.PI * 2;
          const xAu = MERCURY_A_AU * (Math.cos(E) - MERCURY_E);
          const yAu = MERCURY_A_AU * Math.sqrt(1 - MERCURY_E * MERCURY_E) * Math.sin(E);
          const [px, py] = toXY(xAu, yAu);
          if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.stroke();

        // Highlight retrograde perihelion arc (where omega_orb > omega_rot, ±4.05 d around perihelion!)
        ctx.strokeStyle = '#fc553b';
        ctx.lineWidth = zoomed ? 4.2 : 3.2;
        ctx.beginPath();
        let started = false;
        for (let d = MERCURY_ORBIT_DAYS - 4.05; d <= MERCURY_ORBIT_DAYS + 4.05; d += 0.25) {
          const pt = mercuryStateAt(d, lonDeg);
          const [px, py] = toXY(pt.xAu, pt.yAu);
          if (!started) { ctx.moveTo(px, py); started = true; } else ctx.lineTo(px, py);
        }
        ctx.stroke();

        // Perihelion & Aphelion markers
        const [pX, pY] = toXY(MERCURY_A_AU * (1 - MERCURY_E), 0);
        ctx.fillStyle = '#fc553b';
        ctx.beginPath(); ctx.arc(pX, pY, 4, 0, Math.PI * 2); ctx.fill();
        ctx.font = `11px ${FONT_UI}`;
        ctx.fillStyle = '#ff9a88';
        ctx.textAlign = 'left';
        ctx.fillText('近日点 0.307 AU（ω_orb > ω_rot 逆行区）', pX + 10, pY + 4);

        if (!zoomed) {
          const [aX, aY] = toXY(-MERCURY_A_AU * (1 + MERCURY_E), 0);
          ctx.fillStyle = '#8fd8ff';
          ctx.beginPath(); ctx.arc(aX, aY, 3.8, 0, Math.PI * 2); ctx.fill();
          ctx.textAlign = 'right';
          ctx.fillText('远日点 0.467 AU', aX - 10, aY + 4);
        }

        // Sun at focus
        const sunR = zoomed ? 26 : 20;
        const sunGrad = ctx.createRadialGradient(sunX, sunY, 2, sunX, sunY, sunR * 1.9);
        sunGrad.addColorStop(0, '#fff7dc');
        sunGrad.addColorStop(0.45, '#ffc157');
        sunGrad.addColorStop(1, 'rgba(255, 160, 40, 0)');
        ctx.fillStyle = sunGrad;
        ctx.beginPath(); ctx.arc(sunX, sunY, sunR * 1.9, 0, Math.PI * 2); ctx.fill();

        // Mercury position & sunline
        const [mx, my] = toXY(s.xAu, s.yAu);
        ctx.strokeStyle = 'rgba(255, 211, 107, 0.38)';
        ctx.setLineDash([4, 4]);
        ctx.lineWidth = 1.3;
        ctx.beginPath(); ctx.moveTo(sunX, sunY); ctx.lineTo(mx, my); ctx.stroke();
        ctx.setLineDash([]);

        // Mercury sphere illuminated toward Sun
        const mercR = zoomed ? 26 : 16;
        const sunAng = Math.atan2(sunY - my, sunX - mx);
        const mg = ctx.createRadialGradient(
          mx + Math.cos(sunAng) * mercR * 0.45,
          my + Math.sin(sunAng) * mercR * 0.45,
          mercR * 0.1,
          mx,
          my,
          mercR,
        );
        mg.addColorStop(0, '#dfd4c6');
        mg.addColorStop(0.6, '#8b837b');
        mg.addColorStop(1, '#262426');
        ctx.fillStyle = mg;
        ctx.beginPath(); ctx.arc(mx, my, mercR, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.45)';
        ctx.lineWidth = 1.2;
        ctx.stroke();

        // Surface observer zenith arrow (tracks exact 3:2 spin!)
        const arrowAng = -s.observerArrowRad; // canvas Y downward
        const arrowLen = mercR + (zoomed ? 26 : 18);
        const ax = mx + Math.cos(arrowAng) * arrowLen;
        const ay = my + Math.sin(arrowAng) * arrowLen;
        ctx.strokeStyle = s.isRetrograde ? '#fc553b' : '#7fd4ff';
        ctx.lineWidth = 2.6;
        ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(ax, ay); ctx.stroke();
        ctx.fillStyle = s.isRetrograde ? '#fc553b' : '#7fd4ff';
        ctx.beginPath(); ctx.arc(ax, ay, 4.2, 0, Math.PI * 2); ctx.fill();

        ctx.font = `11px ${FONT_UI}`;
        ctx.fillStyle = '#edf5ff';
        ctx.textAlign = ax >= mx ? 'left' : 'right';
        ctx.fillText(`观测者天顶 (${lonDeg}°E)`, ax + (ax >= mx ? 8 : -8), ay + 4);

        // In perihelion shot, show side-by-side angular speed comparison bars near bottom-left
        if (zoomed && height >= 420) {
          const px = 28, py = height - 210;
          ctx.fillStyle = 'rgba(7, 11, 18, 0.84)';
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
          ctx.beginPath(); ctx.roundRect(px, py, 232, 74, 10); ctx.fill(); ctx.stroke();
          ctx.font = `10px ${FONT_MONO}`;
          ctx.fillStyle = '#9db4cc';
          ctx.textAlign = 'left';
          ctx.fillText('ANGULAR VELOCITY RACE (°/DAY)', px + 12, py + 16);

          const barMax = 7.0;
          const barW = 140;
          // Rotation bar
          ctx.fillStyle = '#7fd4ff';
          ctx.fillRect(px + 68, py + 28, (s.omegaRotDegDay / barMax) * barW, 10);
          ctx.fillStyle = '#cfe4f8';
          ctx.fillText(`自转 ω_r`, px + 12, py + 37);
          ctx.fillText(`${s.omegaRotDegDay.toFixed(2)}°`, px + 74 + (s.omegaRotDegDay / barMax) * barW, py + 37);

          // Orbit bar
          ctx.fillStyle = s.isRetrograde ? '#fc553b' : '#ffd06b';
          ctx.fillRect(px + 68, py + 48, (s.omegaOrbDegDay / barMax) * barW, 10);
          ctx.fillStyle = '#cfe4f8';
          ctx.fillText(`公转 ω_o`, px + 12, py + 57);
          ctx.fillText(`${s.omegaOrbDegDay.toFixed(2)}°`, px + 74 + (s.omegaOrbDegDay / barMax) * barW, py + 57);
        }
      } else {
        // SHOT 2: Mercury Equatorial Horizon Panorama (90°E Double Sunrise OR 0° Caloris Zenith Hover!)
        // Pitch-black airless Mercury sky with crisp stars + warm zodiacal sun glow near horizon
        const horizonY = choice === 1 ? height * 0.74 : height * 0.60;
        const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY);
        skyGrad.addColorStop(0, '#020408');
        skyGrad.addColorStop(0.7, '#060a13');
        skyGrad.addColorStop(1, s.sunVisible ? '#1e1612' : '#080c14');
        ctx.fillStyle = skyGrad;
        ctx.fillRect(0, 0, width, height);

        // Deterministic crisp starfield (airless sky: stars visible even in blazing daylight!)
        for (let i = 0; i < 90; i++) {
          const sx = ((i * 7919) % 1000) / 1000 * width;
          const sy = ((i * 3571) % 1000) / 1000 * (horizonY - 24);
          const alpha = 0.25 + ((i * 17) % 10) * 0.065;
          ctx.fillStyle = `rgba(220, 236, 255, ${alpha.toFixed(2)})`;
          ctx.fillRect(sx, sy, i % 5 === 0 ? 1.8 : 1.1, i % 5 === 0 ? 1.8 : 1.1);
        }

        const cx = width * 0.5;
        if (choice === 0) {
          // 90°E DOUBLE SUNRISE: magnified vertical altitude view (-2.5° .. +5.0°) centered on East horizon!
          const pxPerDeg = Math.min(width * 0.12, height * 0.068, 52);
          const altToY = (altDeg) => horizonY - altDeg * pxPerDeg;
          // Horizontal drift across day 78..98 mapped smoothly so the S-curve retrograde dip is unmistakable!
          const dayToX = (d) => cx + ((d - MERCURY_ORBIT_DAYS) / 11) * Math.min(width * 0.34, 280);

          // Degree grid lines above & below horizon
          ctx.font = `10px ${FONT_MONO}`;
          ctx.textAlign = 'left';
          for (const deg of [-2, -1, 0, 1, 2, 3, 4]) {
            const gy = altToY(deg);
            if (gy < 84 || gy > height - 125) continue;
            ctx.strokeStyle = deg === 0 ? 'rgba(255, 208, 107, 0.52)' : 'rgba(255, 255, 255, 0.08)';
            ctx.lineWidth = deg === 0 ? 1.5 : 1;
            ctx.beginPath(); ctx.moveTo(28, gy); ctx.lineTo(width - 28, gy); ctx.stroke();
            ctx.fillStyle = deg === 0 ? '#ffd06b' : '#7389a3';
            ctx.fillText(deg === 0 ? '0° 东地平线' : `${deg > 0 ? '+' : ''}${deg}°`, 32, gy - 4);
          }

          // Plot full double-sunrise altitude trajectory (showing rise -> reverse dip below 0° -> second rise!)
          ctx.lineWidth = 2.4;
          for (let i = 1; i < winData.points.length; i++) {
            const p0 = winData.points[i - 1];
            const p1 = winData.points[i];
            const x0 = dayToX(p0.day), y0 = altToY(p0.solarAltDeg);
            const x1 = dayToX(p1.day), y1 = altToY(p1.solarAltDeg);
            ctx.strokeStyle = p1.isRetrograde ? '#fc553b' : 'rgba(255, 211, 118, 0.72)';
            ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
          }

          // Current Sun disc (drawn at EXACT relative angular scale: 1.73° diameter -> huge blazing orb!)
          const sunX = dayToX(s.day);
          const sunY = altToY(s.solarAltDeg);
          const sunRadPx = (s.sunDiameterDeg / 2) * pxPerDeg;

          // Corona glow
          const corona = ctx.createRadialGradient(sunX, sunY, sunRadPx * 0.4, sunX, sunY, sunRadPx * 3.2);
          corona.addColorStop(0, 'rgba(255, 245, 214, 0.95)');
          corona.addColorStop(0.32, 'rgba(255, 194, 92, 0.52)');
          corona.addColorStop(1, 'rgba(255, 140, 40, 0)');
          ctx.fillStyle = corona;
          ctx.beginPath(); ctx.arc(sunX, sunY, sunRadPx * 3.2, 0, Math.PI * 2); ctx.fill();

          // Crisp solar photosphere disc
          ctx.fillStyle = '#fff6dc';
          ctx.beginPath(); ctx.arc(sunX, sunY, sunRadPx, 0, Math.PI * 2); ctx.fill();

          // Annotate the three horizon events
          ctx.font = `11px ${FONT_UI}`;
          ctx.textAlign = 'center';
          ctx.fillStyle = '#ffd06b';
          ctx.fillText('① 首次日出 (~第81天)', dayToX(80.8), altToY(0.95) - 18);
          ctx.fillStyle = '#fc7863';
          ctx.fillText('② 倒退日落 (近日点第88天)', dayToX(87.97), altToY(-1.25));
          ctx.fillStyle = '#8fd8ff';
          ctx.fillText('③ 再次日出 (~第95天)', dayToX(95.1), altToY(1.35) - 14);
        } else {
          // 0° CALORIS HOT POLE: Huge 1.73° Sun hovering overhead & reversing across zenith!
          const zenithY = height * 0.34;
          const pxPerDeg = Math.min(width * 0.14, 65);
          const xForH = (hDeg) => cx + hDeg * pxPerDeg;

          ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
          ctx.setLineDash([4, 4]);
          ctx.beginPath(); ctx.moveTo(cx, 88); ctx.lineTo(cx, horizonY); ctx.stroke();
          ctx.setLineDash([]);
          ctx.font = `11px ${FONT_MONO}`;
          ctx.fillStyle = '#8fa9c4';
          ctx.textAlign = 'center';
          ctx.fillText('天顶子午线 (0° 卡洛里盆地正午)', cx, 102);

          // Plot retrograde S-loop horizontally around zenith (H ~ 0 deg, vertical axis = relative days around Perihelion #1)
          for (let i = 1; i < winData.points.length; i++) {
            const p0 = winData.points[i - 1], p1 = winData.points[i];
            const y0 = zenithY + p0.relDay * 7.2;
            const y1 = zenithY + p1.relDay * 7.2;
            ctx.strokeStyle = p1.isRetrograde ? '#fc553b' : 'rgba(255, 208, 107, 0.65)';
            ctx.lineWidth = 2.4;
            ctx.beginPath(); ctx.moveTo(xForH(p0.hourAngleDeg), y0); ctx.lineTo(xForH(p1.hourAngleDeg), y1); ctx.stroke();
          }

          const sunX = xForH(s.hourAngleDeg);
          const sunY = zenithY + relDay * 7.2;
          const sunRadPx = Math.min(46, (s.sunDiameterDeg / 2) * pxPerDeg * 0.72);
          const corona = ctx.createRadialGradient(sunX, sunY, sunRadPx * 0.3, sunX, sunY, sunRadPx * 2.6);
          corona.addColorStop(0, '#fff7dc');
          corona.addColorStop(0.4, 'rgba(255, 190, 80, 0.45)');
          corona.addColorStop(1, 'rgba(255, 140, 40, 0)');
          ctx.fillStyle = corona;
          ctx.beginPath(); ctx.arc(sunX, sunY, sunRadPx * 2.6, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#fff8e2';
          ctx.beginPath(); ctx.arc(sunX, sunY, sunRadPx, 0, Math.PI * 2); ctx.fill();
        }

        // Foreground cratered Mercurian regolith horizon mask (occludes Sun cleanly when below 0°!)
        ctx.fillStyle = '#141315';
        ctx.beginPath();
        ctx.moveTo(0, horizonY);
        for (let x = 0; x <= width; x += 24) {
          const ridge = Math.sin(x * 0.017) * 5 + Math.cos(x * 0.043) * 2.5;
          ctx.lineTo(x, horizonY + Math.max(0, ridge));
        }
        ctx.lineTo(width, height);
        ctx.lineTo(0, height);
        ctx.closePath();
        ctx.fill();

        // Warm sunlit rim highlight along horizon when Sun is near/above horizon
        if (s.sunVisible) {
          ctx.strokeStyle = 'rgba(255, 206, 130, 0.34)';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(0, horizonY);
          for (let x = 0; x <= width; x += 24) {
            const ridge = Math.sin(x * 0.017) * 5 + Math.cos(x * 0.043) * 2.5;
            ctx.lineTo(x, horizonY + Math.max(0, ridge));
          }
          ctx.stroke();
        }
      }

      // Top-right inset: omega_orb vs omega_rot real-time chart
      if (width >= 680 && height >= 420) {
        const bw = 216, bh = 124;
        const bx = width - bw - 26, by = 82;
        ctx.fillStyle = 'rgba(7, 11, 18, 0.84)';
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 10); ctx.fill(); ctx.stroke();

        ctx.font = `10px ${FONT_MONO}`;
        ctx.fillStyle = '#9db4cc';
        ctx.textAlign = 'left';
        ctx.fillText('ω_orb vs ω_rot (°/DAY)', bx + 12, by + 18);

        const gx = bx + 12, gy = by + 28, gw = bw - 24, gh = 62;
        const my = (wVal) => gy + gh - ((wVal - 2.4) / 4.4) * gh;

        // Constant spin rate line (6.14 deg/day)
        const yRot = my(MERCURY_ROTATION_RATE_DEG_DAY);
        ctx.strokeStyle = 'rgba(127, 212, 255, 0.75)';
        ctx.setLineDash([4, 3]);
        ctx.beginPath(); ctx.moveTo(gx, yRot); ctx.lineTo(gx + gw, yRot); ctx.stroke();
        ctx.setLineDash([]);

        // Orbital angular velocity curve
        ctx.strokeStyle = '#ffd06b';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        fullData.samples.forEach((pt, idx) => {
          const px = gx + (pt.day / MERCURY_SOLAR_DAY) * gw;
          const py = my(pt.omegaOrbDegDay);
          if (idx === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        });
        ctx.stroke();

        const curPx = gx + (s.day / MERCURY_SOLAR_DAY) * gw;
        ctx.fillStyle = s.isRetrograde ? '#fc3d21' : '#ffd06b';
        ctx.beginPath(); ctx.arc(curPx, my(s.omegaOrbDegDay), 4.2, 0, Math.PI * 2); ctx.fill();

        ctx.font = `10px ${FONT_MONO}`;
        ctx.fillStyle = s.isRetrograde ? '#ff8b78' : '#d8e7f7';
        ctx.fillText(`ω_orb ${s.omegaOrbDegDay.toFixed(2)}° ${s.isRetrograde ? '>' : '<'} ω_rot 6.14° · 太阳 ${s.sunDiameterDeg.toFixed(2)}°`, bx + 12, by + 109);
      }

      const head = s.isRetrograde
        ? (lonDeg === 90 ? '近日点反超！太阳正在东地平线倒退落下' : '近日点反超！1.73° 巨日正在天空逆行')
        : shotMode === 'orbit'
          ? '3:2 共振：公转 2 圈，恒星自转恰好 3 圈'
          : `太阳视直径 ${s.sunDiameterDeg.toFixed(2)}° · 高度角 ${s.solarAltDeg.toFixed(1)}°`;
      const detail = s.isRetrograde
        ? `第 ${s.day.toFixed(1)} 天 · 瞬时公转角速度 ${s.omegaOrbDegDay.toFixed(2)}°/天 超过恒定自转 ${s.omegaRotDegDay.toFixed(2)}°/天，太阳在空中短暂倒行约 8.1 天。`
        : `第 ${s.day.toFixed(1)} 天（${lonDeg}°E）· 水星一个太阳日长达 175.94 天（2 个水星年），距日 ${s.rAu.toFixed(3)} AU。`;

      return {
        ready: true,
        head,
        detail,
        reading: `第 ${s.day.toFixed(1)} 天 · ω_orb ${s.omegaOrbDegDay.toFixed(2)}°/d · 太阳 ${s.sunDiameterDeg.toFixed(2)}°`,
      };
    },
    dispose() {},
  };
}
