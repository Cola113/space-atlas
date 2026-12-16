// TRAPPIST-1 seven-planet resonant system grounded in Agol et al. (2021) PSJ 2, 1
// (Refining the Transit-timing and Photometric Analysis of TRAPPIST-1: Masses, Radii, Densities, Dynamics, and Ephemerides).

const AU_KM = 149_597_870.7;
const EARTH_RADIUS_KM = 6_371.0;
const SOLAR_RADIUS_KM = 695_700.0;
const MOON_RADIUS_KM = 1_737.4;

export interface TrappistPlanet {
  id: 'b' | 'c' | 'd' | 'e' | 'f' | 'g' | 'h';
  name: string;
  periodDays: number;
  semiMajorAu: number;
  radiusEarth: number;
  massEarth: number;
  densityGcm3: number;
  insolationEarth: number;
  eqTempK: number;
  habitableZone: 'inner' | 'optimistic' | 'conservative' | 'outer';
  color: string;
  accent: string;
  phaseRad: number;
  summary: string;
}

export const TRAPPIST1_STAR = Object.freeze({
  name: 'TRAPPIST-1',
  spectralType: 'M8V 超冷红矮星',
  distanceLy: 40.66,
  massSolar: 0.0898,
  radiusSolar: 0.1192,
  radiusKm: 0.1192 * SOLAR_RADIUS_KM,
  teffK: 2566,
  luminositySolar: 0.000553,
  hzInnerAu: 0.024, // Optimistic HZ inner edge (Kopparapu et al.)
  hzConservativeInnerAu: 0.028,
  hzConservativeOuterAu: 0.049,
  hzOuterAu: 0.056,
  citation: 'Agol 等 (2021) PSJ 2, 1 · NASA 系外行星档案（距离 40.66 光年）',
});

export const TRAPPIST1_PLANETS: readonly TrappistPlanet[] = Object.freeze([
  {
    id: 'b',
    name: 'TRAPPIST-1b',
    periodDays: 1.51087,
    semiMajorAu: 0.01154,
    radiusEarth: 1.116,
    massEarth: 1.374,
    densityGcm3: 5.45,
    insolationEarth: 4.15,
    eqTempK: 400,
    habitableZone: 'inner',
    color: '#c97b58',
    accent: '#f0b08a',
    phaseRad: 0.35,
    summary: '最内侧行星，JWST MIRI 2023 热发射观测显示其昼面温度接近约 500 K，几乎无厚重大气层，更似灼热裸露玄武岩世界。',
  },
  {
    id: 'c',
    name: 'TRAPPIST-1c',
    periodDays: 2.42193,
    semiMajorAu: 0.01580,
    radiusEarth: 1.097,
    massEarth: 1.308,
    densityGcm3: 5.45,
    insolationEarth: 2.21,
    eqTempK: 342,
    habitableZone: 'inner',
    color: '#d49a6a',
    accent: '#f3cfa4',
    phaseRad: 1.62,
    summary: '与 b 呈近似 8:5 轨道共振，JWST 15 μm 测光排除金星式稠密 CO₂ 大气，可能仅存稀薄氧气/二氧化碳大气或裸岩地表。',
  },
  {
    id: 'd',
    name: 'TRAPPIST-1d',
    periodDays: 4.04922,
    semiMajorAu: 0.02227,
    radiusEarth: 0.788,
    massEarth: 0.388,
    densityGcm3: 4.35,
    insolationEarth: 1.11,
    eqTempK: 288,
    habitableZone: 'optimistic',
    color: '#b78a7c',
    accent: '#e2beb2',
    phaseRad: 2.95,
    summary: '质量仅 0.39 地球质量的轻质岩质行星，位于乐观宜居带内缘，从 TRAPPIST-1e 眺望最近时视直径超过地球满月。',
  },
  {
    id: 'e',
    name: 'TRAPPIST-1e',
    periodDays: 6.10101,
    semiMajorAu: 0.02925,
    radiusEarth: 0.920,
    massEarth: 0.692,
    densityGcm3: 4.90,
    insolationEarth: 0.646,
    eqTempK: 251,
    habitableZone: 'conservative',
    color: '#5fa3c7',
    accent: '#9bd8f5',
    phaseRad: 4.25,
    summary: '保守宜居带核心候选者！半径 0.92 R⊕、辐照约地球 65%，若具适度温室大气，潮汐锁定晨昏带或存在持久液态海洋。',
  },
  {
    id: 'f',
    name: 'TRAPPIST-1f',
    periodDays: 9.20754,
    semiMajorAu: 0.03849,
    radiusEarth: 1.045,
    massEarth: 1.039,
    densityGcm3: 5.02,
    insolationEarth: 0.373,
    eqTempK: 219,
    habitableZone: 'conservative',
    color: '#7da5b8',
    accent: '#bbd9e8',
    phaseRad: 5.15,
    summary: '尺寸几乎与地球相同（1.05 R⊕、1.04 M⊕），处于宜居带中部，在富含 CO₂ 或水冰外壳模型中具冰下海洋潜力。',
  },
  {
    id: 'g',
    name: 'TRAPPIST-1g',
    periodDays: 12.35245,
    semiMajorAu: 0.04683,
    radiusEarth: 1.129,
    massEarth: 1.321,
    densityGcm3: 5.06,
    insolationEarth: 0.252,
    eqTempK: 199,
    habitableZone: 'conservative',
    color: '#8e9eb8',
    accent: '#c5d4ec',
    phaseRad: 0.95,
    summary: '系统内体积最大的岩质行星（1.13 R⊕），位于保守宜居带外缘，与 e、f 构成精妙的 3:2 / 4:3 潮汐拉普拉斯共振链。',
  },
  {
    id: 'h',
    name: 'TRAPPIST-1h',
    periodDays: 18.76795,
    semiMajorAu: 0.06189,
    radiusEarth: 0.755,
    massEarth: 0.326,
    densityGcm3: 4.16,
    insolationEarth: 0.144,
    eqTempK: 173,
    habitableZone: 'outer',
    color: '#9ea8be',
    accent: '#d5deef',
    phaseRad: 2.25,
    summary: '最外侧冰岩世界（半径 0.76 R⊕），公转周期 18.77 天，仍远在水星轨道（0.387 AU）内侧，表面可能覆盖厚水冰壳。',
  },
]);

export type TrappistViewMode = 'orbit' | 'size' | 'sky';

/** Exact angular diameter (degrees) of a sphere of radiusKm viewed from distanceAu. */
export function trappistAngularDiameterDeg(radiusKm: number, distanceAu: number): number {
  const distKm = Math.max(1e-6, distanceAu) * AU_KM;
  return 2 * Math.asin(Math.min(1, radiusKm / distKm)) * (180 / Math.PI);
}

/** Exact host-star apparent angular diameter (degrees) seen from planet `planetId`. */
export function trappistStarAngularDegFrom(planetId: TrappistPlanet['id']): number {
  const p = TRAPPIST1_PLANETS.find((x) => x.id === planetId) ?? TRAPPIST1_PLANETS[3];
  return trappistAngularDiameterDeg(TRAPPIST1_STAR.radiusKm, p.semiMajorAu);
}

/** Maximum apparent angular diameter (degrees) of target planet seen from observer planet at closest conjunction. */
export function trappistMaxNeighborAngularDeg(observerId: TrappistPlanet['id'], targetId: TrappistPlanet['id']): number {
  const obs = TRAPPIST1_PLANETS.find((x) => x.id === observerId);
  const tgt = TRAPPIST1_PLANETS.find((x) => x.id === targetId);
  if (!obs || !tgt || obs.id === tgt.id) return 0;
  const minDistAu = Math.abs(obs.semiMajorAu - tgt.semiMajorAu);
  return trappistAngularDiameterDeg(tgt.radiusEarth * EARTH_RADIUS_KM, minDistAu);
}

export class TrappistRenderer {
  private ctx: CanvasRenderingContext2D;
  private width = 1;
  private height = 1;
  private simDays = 0;
  private playing = true;
  private mode: TrappistViewMode = 'orbit';
  private selectedId: TrappistPlanet['id'] = 'e';
  private hitTargets: Array<{ id: TrappistPlanet['id']; x: number; y: number; r: number }> = [];

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d', { alpha: false })!;
  }

  get viewMode() { return this.mode; }
  get selectedPlanet() { return TRAPPIST1_PLANETS.find((p) => p.id === this.selectedId) ?? TRAPPIST1_PLANETS[3]; }
  get isPlaying() { return this.playing; }
  setElapsedDays(days: number) { this.simDays = days; }
  get elapsedDays() { return this.simDays; }

  setViewMode(next: TrappistViewMode) { this.mode = next; }
  setSelected(id: TrappistPlanet['id']) { this.selectedId = id; }
  setPlaying(next: boolean) { this.playing = next; }

  resize(width: number, height: number) {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    const dpr = Math.min(devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(this.width * dpr);
    this.canvas.height = Math.round(this.height * dpr);
    this.ctx.setTransform(this.canvas.width / this.width, 0, 0, this.canvas.height / this.height, 0, 0);
  }

  step(dtSec: number) {
    if (this.playing) {
      // 1 real second = 0.65 TRAPPIST-1 days (smooth visual motion of the 1.5–18.8 day resonance)
      this.simDays += Math.min(0.1, Math.max(0, dtSec)) * 0.65;
    }
  }

  hitTest(x: number, y: number): TrappistPlanet['id'] | null {
    let best: { id: TrappistPlanet['id']; dist: number } | null = null;
    for (const h of this.hitTargets) {
      const d = Math.hypot(x - h.x, y - h.y);
      if (d <= Math.max(24, h.r + 10) && (!best || d < best.dist)) {
        best = { id: h.id, dist: d };
      }
    }
    return best ? best.id : null;
  }

  render() {
    this.hitTargets = [];
    if (this.mode === 'orbit') this.drawOrbits();
    else if (this.mode === 'size') this.drawSizeComparison();
    else this.drawSurfaceSkyE();
  }

  private drawOrbits() {
    const { ctx, width: w, height: h } = this;
    const bg = ctx.createRadialGradient(w * 0.5, h * 0.5, 10, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
    bg.addColorStop(0, '#140c10');
    bg.addColorStop(0.45, '#090b12');
    bg.addColorStop(1, '#04060a');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Deterministic faint background starfield
    ctx.fillStyle = 'rgba(210, 226, 250, 0.35)';
    for (let i = 0; i < 95; i++) {
      const sx = ((Math.sin(i * 127.1 + 1.3) * 43758.5453) % 1 + 1) % 1;
      const sy = ((Math.sin(i * 311.7 + 7.9) * 29481.2317) % 1 + 1) % 1;
      const r = (i % 7 === 0) ? 1.4 : 0.85;
      ctx.beginPath();
      ctx.arc(sx * w, sy * h, r, 0, Math.PI * 2);
      ctx.fill();
    }

    const compact = w < 640 || h < 540;
    const cx = w * (w > 980 ? 0.44 : 0.5);
    const cy = h * (compact ? 0.48 : 0.51);
    const maxR = Math.min(w * (w > 980 ? 0.34 : 0.41), h * (compact ? 0.33 : 0.36));
    const scale = maxR / TRAPPIST1_PLANETS[6].semiMajorAu; // px per AU

    // Optimistic & Conservative Habitable Zone annulus
    const rHzIn = TRAPPIST1_STAR.hzInnerAu * scale;
    const rHzOut = TRAPPIST1_STAR.hzOuterAu * scale;
    const rConsIn = TRAPPIST1_STAR.hzConservativeInnerAu * scale;
    const rConsOut = TRAPPIST1_STAR.hzConservativeOuterAu * scale;

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, rHzOut, 0, Math.PI * 2);
    ctx.arc(cx, cy, rHzIn, 0, Math.PI * 2, true);
    ctx.fillStyle = 'rgba(72, 188, 126, 0.08)';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(cx, cy, rConsOut, 0, Math.PI * 2);
    ctx.arc(cx, cy, rConsIn, 0, Math.PI * 2, true);
    ctx.fillStyle = 'rgba(72, 206, 138, 0.13)';
    ctx.fill();

    // HZ label
    ctx.font = '500 11px ui-monospace, Consolas, monospace';
    ctx.fillStyle = 'rgba(134, 234, 180, 0.88)';
    ctx.textAlign = 'center';
    ctx.fillText('保守宜居带（e · f · g）', cx, cy - (rConsIn + rConsOut) * 0.5 + 4);
    ctx.restore();

    // Orbits & resonant planets
    for (const p of TRAPPIST1_PLANETS) {
      const r = p.semiMajorAu * scale;
      const isSel = p.id === this.selectedId;
      ctx.strokeStyle = isSel ? 'rgba(252, 61, 33, 0.72)' : 'rgba(164, 192, 224, 0.24)';
      ctx.lineWidth = isSel ? 1.6 : 1;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();

      const angle = p.phaseRad + (this.simDays / p.periodDays) * Math.PI * 2;
      const px = cx + Math.cos(angle) * r;
      const py = cy + Math.sin(angle) * r;
      const pr = Math.max(5.5, p.radiusEarth * (compact ? 6.2 : 8.2));
      this.hitTargets.push({ id: p.id, x: px, y: py, r: pr });

      // Planet glow + disk
      if (isSel) {
        ctx.strokeStyle = '#fc3d21';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(px, py, pr + 6, 0, Math.PI * 2);
        ctx.stroke();
      }
      const grad = ctx.createRadialGradient(px - pr * 0.3, py - pr * 0.3, 1, px, py, pr);
      grad.addColorStop(0, p.accent);
      grad.addColorStop(1, p.color);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(px, py, pr, 0, Math.PI * 2);
      ctx.fill();

      ctx.font = '600 11px ui-monospace, Consolas, monospace';
      ctx.fillStyle = isSel ? '#ffffff' : 'rgba(225, 236, 248, 0.86)';
      ctx.textAlign = 'left';
      ctx.fillText(p.id, px + pr + 5, py + 4);
    }

    // Ultra-cool M8V red dwarf host star at center
    const starGlow = ctx.createRadialGradient(cx, cy, 2, cx, cy, 34);
    starGlow.addColorStop(0, '#ffd4a3');
    starGlow.addColorStop(0.28, '#ff6d3d');
    starGlow.addColorStop(0.65, 'rgba(224, 52, 28, 0.24)');
    starGlow.addColorStop(1, 'rgba(224, 52, 28, 0)');
    ctx.fillStyle = starGlow;
    ctx.beginPath();
    ctx.arc(cx, cy, 34, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ff9a62';
    ctx.beginPath();
    ctx.arc(cx, cy, compact ? 8 : 10, 0, Math.PI * 2);
    ctx.fill();

    // Scale footnote showing entire system vs Mercury's orbit
    ctx.font = '500 11px ui-monospace, Consolas, monospace';
    ctx.fillStyle = 'rgba(182, 200, 224, 0.8)';
    ctx.textAlign = 'center';
    ctx.fillText(
      compact ? '轨道示意 · 总览半径 0.062 AU' : `总览半径 0.062 AU（水星轨道 0.387 AU 为整套七行星系统的 6.25 倍） · 共振链 8:5 · 5:3 · 3:2 · 3:2 · 4:3 · 3:2`,
      cx,
      Math.min(h - 10, cy + maxR + 26),
    );
  }

  private drawSizeComparison() {
    const { ctx, width: w, height: h } = this;
    ctx.fillStyle = '#060910';
    ctx.fillRect(0, 0, w, h);

    const items: Array<{ id?: TrappistPlanet['id']; label: string; sub: string; radiusEarth: number; color: string; accent: string }> = [
      ...TRAPPIST1_PLANETS.map((p) => ({
        id: p.id,
        label: `1${p.id}`,
        sub: `${p.radiusEarth.toFixed(2)} R⊕`,
        radiusEarth: p.radiusEarth,
        color: p.color,
        accent: p.accent,
      })),
      { label: '地球', sub: '1.00 R⊕', radiusEarth: 1.0, color: '#2b6cb0', accent: '#7ec8f8' },
      { label: '月球', sub: '0.27 R⊕', radiusEarth: MOON_RADIUS_KM / EARTH_RADIUS_KM, color: '#7b828e', accent: '#c9cfd8' },
    ];

    const leftPad = Math.max(24, w * 0.07);
    const rightPad = w > 980 ? 350 : Math.max(24, w * 0.07);
    const usableW = Math.max(240, w - leftPad - rightPad);
    const step = usableW / items.length;
    const maxBallR = Math.min(step * 0.36, h * 0.16, 46);
    const cy = h * 0.5;

    // Backdrop TRAPPIST-1 host star limb curve (radius ≈ 13.0 R⊕, Jupiter-sized star!)
    const starR = maxBallR * (TRAPPIST1_STAR.radiusKm / EARTH_RADIUS_KM);
    const starGrad = ctx.createRadialGradient(leftPad - starR * 0.72, cy, starR * 0.2, leftPad - starR * 0.72, cy, starR);
    starGrad.addColorStop(0, '#ff8e52');
    starGrad.addColorStop(0.85, '#b82d16');
    starGrad.addColorStop(1, 'rgba(184, 45, 22, 0.12)');
    ctx.fillStyle = starGrad;
    ctx.beginPath();
    ctx.arc(leftPad - starR * 0.84, cy, starR, 0, Math.PI * 2);
    ctx.fill();

    // Horizontal baseline
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(leftPad, cy + maxBallR + 18);
    ctx.lineTo(leftPad + usableW, cy + maxBallR + 18);
    ctx.stroke();

    items.forEach((item, idx) => {
      const cx = leftPad + step * (idx + 0.5);
      const r = Math.max(5, item.radiusEarth * maxBallR);
      const isSel = item.id === this.selectedId;
      if (item.id) this.hitTargets.push({ id: item.id, x: cx, y: cy, r });

      if (isSel) {
        ctx.strokeStyle = '#fc3d21';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(cx, cy, r + 7, 0, Math.PI * 2);
        ctx.stroke();
      }
      const grad = ctx.createRadialGradient(cx - r * 0.32, cy - r * 0.32, 1, cx, cy, r);
      grad.addColorStop(0, item.accent);
      grad.addColorStop(1, item.color);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();

      ctx.textAlign = 'center';
      ctx.font = '600 12px ui-monospace, Consolas, monospace';
      ctx.fillStyle = isSel ? '#ffffff' : '#dce8f6';
      ctx.fillText(item.label, cx, cy + maxBallR + 36);
      ctx.font = '400 10.5px ui-monospace, Consolas, monospace';
      ctx.fillStyle = '#90a6c2';
      if (step > 56) ctx.fillText(item.sub, cx, cy + maxBallR + 52);
    });

    ctx.textAlign = 'center';
    ctx.font = '500 12px ui-monospace, Consolas, monospace';
    ctx.fillStyle = '#d5e2f2';
    ctx.fillText(w < 660 ? '行星与地球、月球 · 等比例直径对照' : '1:1 等比例直径对照 · 左侧弧缘为木星尺度的主星 TRAPPIST-1（约 13.0 R⊕）', leftPad + usableW / 2, Math.max(16, cy - maxBallR - 42));
  }

  private drawSurfaceSkyE() {
    const { ctx, width: w, height: h } = this;
    const horizonY = h * 0.72;
    const cx = w * (w > 980 ? 0.44 : 0.5);
    const sunY = h * 0.42;

    // Rosy-amber M8V dusk sky (artistic atmospheric Rayleigh + water-vapor tint under 2566 K starlight)
    const sky = ctx.createLinearGradient(0, 0, 0, horizonY);
    sky.addColorStop(0, '#130b14');
    sky.addColorStop(0.45, '#3b1c22');
    sky.addColorStop(0.82, '#8a3d2b');
    sky.addColorStop(1, '#c86a42');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, horizonY);

    // Subtle upper-sky stars
    ctx.fillStyle = 'rgba(255, 232, 214, 0.42)';
    for (let i = 0; i < 55; i++) {
      const sx = ((Math.sin(i * 91.7 + 4.1) * 41234.12) % 1 + 1) % 1;
      const sy = ((Math.sin(i * 213.3 + 2.7) * 19231.51) % 1 + 1) % 1;
      if (sy > 0.55) continue;
      ctx.beginPath();
      ctx.arc(sx * w, sy * horizonY, 0.9, 0, Math.PI * 2);
      ctx.fill();
    }

    // Fit the angular scale to the usable area above the controls.
    const fovDeg = 22;
    const pxPerDeg = Math.min(w, h * 1.4) / fovDeg;

    // Host star TRAPPIST-1 (~2.17 deg apparent diameter from TRAPPIST-1e, ~4x Earth's Sun!)
    const starDiamDeg = trappistStarAngularDegFrom('e');
    const starR = (starDiamDeg / 2) * pxPerDeg;

    const halo = ctx.createRadialGradient(cx, sunY, starR * 0.6, cx, sunY, starR * 4.2);
    halo.addColorStop(0, 'rgba(255, 194, 134, 0.85)');
    halo.addColorStop(0.35, 'rgba(255, 108, 56, 0.36)');
    halo.addColorStop(1, 'rgba(255, 80, 40, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(cx, sunY, starR * 4.2, 0, Math.PI * 2);
    ctx.fill();

    const sunDisk = ctx.createRadialGradient(cx, sunY, 1, cx, sunY, starR);
    sunDisk.addColorStop(0, '#fff0d4');
    sunDisk.addColorStop(0.75, '#ff9d5c');
    sunDisk.addColorStop(1, '#d84522');
    ctx.fillStyle = sunDisk;
    ctx.beginPath();
    ctx.arc(cx, sunY, starR, 0, Math.PI * 2);
    ctx.fill();

    // Keep the angular reference in its own row above the moving planets.
    const moonR = (0.518 / 2) * pxPerDeg;
    const refX = w - 106 - moonR;
    const refY = 10 + moonR;
    ctx.save();
    ctx.strokeStyle = 'rgba(232, 240, 252, 0.72)';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.arc(refX, refY, moonR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.font = '500 10.5px ui-monospace, Consolas, monospace';
    ctx.fillStyle = '#e2ecf8';
    ctx.textAlign = 'left';
    ctx.fillText('地球满月 0.52°', refX + moonR + 7, refY + 4);
    ctx.restore();

    // Neighboring planets gliding along the coplanar ecliptic plane seen from TRAPPIST-1e
    const labelSlots: {x:number; y:number}[] = [];
    const obsE = TRAPPIST1_PLANETS[3];
    const eAng = obsE.phaseRad + (this.simDays / obsE.periodDays) * Math.PI * 2;
    const ex = Math.cos(eAng) * obsE.semiMajorAu;
    const ey = Math.sin(eAng) * obsE.semiMajorAu;
    // Direction from e toward star: (-cos eAng, -sin eAng); tangent right: (sin eAng, -cos eAng)
    const fx = -Math.cos(eAng), fy = -Math.sin(eAng);
    const rx = Math.sin(eAng), ry = -Math.cos(eAng);

    for (const p of TRAPPIST1_PLANETS) {
      if (p.id === 'e') continue;
      const ang = p.phaseRad + (this.simDays / p.periodDays) * Math.PI * 2;
      const dx = Math.cos(ang) * p.semiMajorAu - ex;
      const dy = Math.sin(ang) * p.semiMajorAu - ey;
      const distAu = Math.hypot(dx, dy);
      const fwd = dx * fx + dy * fy;
      const right = dx * rx + dy * ry;
      const azDeg = Math.atan2(right, fwd) * (180 / Math.PI);
      if (Math.abs(azDeg) > fovDeg * 0.65) continue;

      const diamDeg = trappistAngularDiameterDeg(p.radiusEarth * EARTH_RADIUS_KM, distAu);
      const pr = Math.max(3.2, (diamDeg / 2) * pxPerDeg);
      const px = cx + azDeg * pxPerDeg;
      const py = sunY + (p.id === 'd' ? -6 : p.id === 'c' ? 7 : p.id === 'b' ? -2 : 12);
      if (px + pr < 0 || px - pr > w) continue;
      this.hitTargets.push({ id: p.id, x: px, y: py, r: pr });

      // Phase illumination (inner planets near inferior conjunction show crisp crescent!)
      const isTransit = distAu < obsE.semiMajorAu && fwd > 0;
      ctx.save();
      ctx.beginPath();
      ctx.arc(px, py, pr, 0, Math.PI * 2);
      ctx.fillStyle = isTransit ? '#160b0e' : p.color;
      ctx.fill();
      // Lit crescent limb facing host star
      const toStarSign = px >= cx ? -1 : 1;
      ctx.strokeStyle = p.accent;
      ctx.lineWidth = Math.max(1.4, pr * 0.22);
      ctx.beginPath();
      ctx.arc(px, py, Math.max(1, pr - ctx.lineWidth * 0.5), toStarSign < 0 ? Math.PI * 0.65 : -Math.PI * 0.35, toStarSign < 0 ? Math.PI * 1.35 : Math.PI * 0.35);
      ctx.stroke();
      ctx.restore();

      ctx.font = '600 10.5px ui-monospace, Consolas, monospace';
      ctx.fillStyle = '#f6e7dc';
      ctx.textAlign = 'center';
      const label = `1${p.id} (${diamDeg.toFixed(2)}°)`;
      const margin = ctx.measureText(label).width / 2 + 5;
      const x = Math.max(margin, Math.min(w - margin, px));
      for (let y = Math.min(py - pr - 7, sunY - starR - 6); y >= 13; y -= 15) {
        if (x + margin > refX - moonR && y < refY + moonR + 15) continue;
        if (labelSlots.some(slot => Math.abs(slot.x - x) < margin * 2 && Math.abs(slot.y - y) < 14)) continue;
        labelSlots.push({x, y});
        ctx.fillText(label, x, y);
        break;
      }
    }

    // Artistic rocky-ice horizon & ocean glint on TRAPPIST-1e twilight shore
    const sea = ctx.createLinearGradient(0, horizonY, 0, h);
    sea.addColorStop(0, '#3a1a18');
    sea.addColorStop(0.35, '#190e14');
    sea.addColorStop(1, '#09070c');
    ctx.fillStyle = sea;
    ctx.fillRect(0, horizonY, w, h - horizonY);

    // Sub-stellar shimmer on dark liquid ocean
    for (let row = 0; row < 18; row++) {
      const y = horizonY + 4 + row * ((h - horizonY) / 20);
      const spread = (1.1 + row * 0.22) * starR;
      ctx.fillStyle = `rgba(255, 146, 86, ${(0.28 * (1 - row / 20)).toFixed(3)})`;
      ctx.fillRect(cx - spread * 0.5, y, spread, 2.2);
    }

    // Jagged volcanic-ice coastal ridges
    ctx.fillStyle = '#0c080c';
    ctx.beginPath();
    ctx.moveTo(0, horizonY + 12);
    ctx.lineTo(w * 0.14, horizonY - 26);
    ctx.lineTo(w * 0.27, horizonY - 6);
    ctx.lineTo(w * 0.36, horizonY + 3);
    ctx.lineTo(w * 0.68, horizonY + 4);
    ctx.lineTo(w * 0.81, horizonY - 30);
    ctx.lineTo(w * 0.93, horizonY - 12);
    ctx.lineTo(w, horizonY + 6);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();

    // Honest disclosure caption at bottom of sky view
    ctx.font = '500 11px ui-monospace, Consolas, monospace';
    ctx.fillStyle = 'rgba(240, 212, 196, 0.82)';
    ctx.textAlign = 'center';
    ctx.fillText(
      w < 770 ? `1e 晨昏带 · 艺术模拟 · 主星视径 ${starDiamDeg.toFixed(2)}°` :
      `TRAPPIST-1e 潮汐锁定晨昏带艺术模拟 · 主星视径 ${starDiamDeg.toFixed(2)}°（约 4× 地球太阳）· 邻近行星 1d 最大达 ${trappistMaxNeighborAngularDeg('e', 'd').toFixed(2)}°`,
      cx,
      h - 15,
    );
  }
}
