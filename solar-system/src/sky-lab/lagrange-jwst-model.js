// Pure Sun-Earth Circular Restricted Three-Body Problem (CR3BP) & JWST L2 Halo Orbit model.
// Exact mass parameter: mu = M_Earth / (M_Sun + M_Earth) = 3.0034896e-6 (NASA JPL).
// Normalized rotating frame: Sun at (-mu, 0, 0), Earth at (1 - mu, 0, 0), unit length = 1 AU.
// Effective (Roche) potential: Omega(x, y, z) = 0.5*(x^2 + y^2) + (1 - mu)/r1 + mu/r2.
// Model boundary: circular coplanar Sun-Earth CR3BP (neglects Earth eccentricity e = 0.0167 and lunar gravity);
// JWST Halo orbit is a representative 6-month quasi-periodic 3D Lissajous/Halo path around L2 matching NASA/STScI envelope
// (Ax ~ 250,000 km, Ay ~ 832,000 km, Az ~ 350,000 km), not a raw operational JPL Horizons ephemeris.

import { AU_KM } from '../physics/definitions.js';

export const MU_SUN_EARTH = 3.0034896e-6;
export const DISPLAY_MU = 0.020; // Exaggerated mass ratio ONLY for global Roche contour visual readability (well below Routh 0.0385)
export const C_LIGHT_KM_S = 299792.458;
export const R_SUN_KM = 695700;
export const R_EARTH_KM = 6371;
export const EARTH_YEAR_DAYS = 365.25636;
export const JWST_HALO_PERIOD_DAYS = 180; // ~6 months

// Earth shadow geometry along antisunward +x axis from Earth
export const EARTH_UMBRA_LENGTH_KM = (R_EARTH_KM * AU_KM) / (R_SUN_KM - R_EARTH_KM); // ~1,382,600 km (tapers before L2!)

export function earthPenumbraRadiusKm(distFromEarthKm) {
  return R_EARTH_KM + distFromEarthKm * ((R_SUN_KM + R_EARTH_KM) / AU_KM);
}

/**
 * CR3BP effective potential Omega(x, y, z) and its analytical gradient (dOmega/dx, dOmega/dy, dOmega/dz).
 */
export function cr3bpPotential(x, y, z = 0, mu = MU_SUN_EARTH) {
  const dx1 = x + mu;
  const dx2 = x - (1 - mu);
  const r1 = Math.sqrt(dx1 * dx1 + y * y + z * z);
  const r2 = Math.sqrt(dx2 * dx2 + y * y + z * z);
  const r1Safe = Math.max(1e-9, r1);
  const r2Safe = Math.max(1e-9, r2);
  return 0.5 * (x * x + y * y) + (1 - mu) / r1Safe + mu / r2Safe;
}

export function cr3bpGradient(x, y, z = 0, mu = MU_SUN_EARTH) {
  const dx1 = x + mu;
  const dx2 = x - (1 - mu);
  const r1 = Math.max(1e-9, Math.sqrt(dx1 * dx1 + y * y + z * z));
  const r2 = Math.max(1e-9, Math.sqrt(dx2 * dx2 + y * y + z * z));
  const invR1_3 = (1 - mu) / (r1 * r1 * r1);
  const invR2_3 = mu / (r2 * r2 * r2);
  const dOmDx = x - invR1_3 * dx1 - invR2_3 * dx2;
  const dOmDy = y * (1 - invR1_3 - invR2_3);
  const dOmDz = -z * (invR1_3 + invR2_3);
  return { x: dOmDx, y: dOmDy, z: dOmDz, mag: Math.hypot(dOmDx, dOmDy, dOmDz) };
}

function solveCollinearX(initialX, mu) {
  let x = initialX;
  for (let i = 0; i < 30; i++) {
    const dx1 = x + mu;
    const dx2 = x - (1 - mu);
    const r1 = Math.abs(dx1);
    const r2 = Math.abs(dx2);
    const s1 = dx1 >= 0 ? 1 : -1;
    const s2 = dx2 >= 0 ? 1 : -1;
    // f(x) = dOmega/dx = x - (1-mu)*s1/r1^2 - mu*s2/r2^2
    const f = x - (1 - mu) * s1 / (r1 * r1) - mu * s2 / (r2 * r2);
    // f'(x) = 1 + 2*(1-mu)/r1^3 + 2*mu/r2^3
    const fp = 1 + 2 * (1 - mu) / (r1 * r1 * r1) + 2 * mu / (r2 * r2 * r2);
    const dx = f / fp;
    x -= dx;
    if (Math.abs(dx) < 1e-15) break;
  }
  return x;
}

/**
 * Compute exact positions, Jacobi constants C_J = 2*Omega, distances from Earth, and stability properties
 * for all five Lagrange points L1–L5 for any mass ratio mu.
 */
export function computeLagrangePoints(mu = MU_SUN_EARTH) {
  const hill = Math.cbrt(mu / 3);
  const xL1 = solveCollinearX(1 - mu - hill * (1 - hill / 3), mu);
  const xL2 = solveCollinearX(1 - mu + hill * (1 + hill / 3), mu);
  const xL3 = solveCollinearX(-1 - (5 / 12) * mu, mu);
  const xTri = 0.5 - mu;
  const yTri = Math.sqrt(3) / 2;

  const raw = [
    {
      id: 'L1', name: 'L1 日地之间', x: xL1, y: 0, stable: false, color: '#8fd8ff',
      missions: 'SOHO / DSCOVR / 太阳风监测',
      note: '位于太阳与地球之间约 150 万公里处，鞍点不稳定，可 24 小时无遮挡凝视太阳并提前 ~1 小时预警地磁暴。',
    },
    {
      id: 'L2', name: 'L2 地球背日侧', x: xL2, y: 0, stable: false, color: '#ffd06b',
      missions: 'JWST 韦布 / Gaia / Euclid',
      note: '位于地球背日侧约 150 万公里处，鞍点不稳定（需每 ~21 天微推维持）；太阳、地球、月球始终在同一侧，一块遮阳罩即可同时挡住全部热源。',
    },
    {
      id: 'L3', name: 'L3 太阳背面', x: xL3, y: 0, stable: false, color: '#a8b8cc',
      missions: '目前无驻留探测器',
      note: '位于地球轨道正对面、太阳另一侧，长期被太阳遮挡无法直接通信，且为不稳定鞍点。',
    },
    {
      id: 'L4', name: 'L4 超前 60° 三角点', x: xTri, y: yTri, stable: mu < 0.0385208965, color: '#6ee7b7',
      missions: '地球特洛伊小行星 2010 TK₇ / 2020 XL₅',
      note: '与太阳、地球构成等边三角形。虽处势能极大值，但在旋转参考系科里奥利力偏转下呈线性稳定，可长期捕获小行星！',
    },
    {
      id: 'L5', name: 'L5 滞后 60° 三角点', x: xTri, y: -yTri, stable: mu < 0.0385208965, color: '#6ee7b7',
      missions: '科尔德莱夫斯基尘埃云 / 规划太阳观测站',
      note: '与 L4 对称的等边三角形稳定点，受科里奥利力保护，微扰粒子会围绕平衡点做稳定的蝌蚪形摆动。',
    },
  ];

  return raw.map((pt) => {
    const omega = cr3bpPotential(pt.x, pt.y, 0, mu);
    const grad = cr3bpGradient(pt.x, pt.y, 0, mu);
    const distEarthAu = Math.hypot(pt.x - (1 - mu), pt.y);
    const distEarthKm = distEarthAu * AU_KM;
    return {
      ...pt,
      omega,
      jacobiC: 2 * omega,
      gradMag: grad.mag,
      distEarthAu,
      distEarthKm,
      lightTimeSec: distEarthKm / C_LIGHT_KM_S,
    };
  });
}

export const SUN_EARTH_LAGRANGE = Object.freeze(computeLagrangePoints(MU_SUN_EARTH));
export const DISPLAY_LAGRANGE = Object.freeze(computeLagrangePoints(DISPLAY_MU));

/**
 * Integrate a 2D test particle released with a tiny perturbation near a Lagrange point
 * using exact CR3BP rotating-frame equations (RK4):
 *   x'' =  2*y' + dOmega/dx
 *   y'' = -2*x' + dOmega/dy
 * Demonstrates instability (exponential escape) at L1/L2/L3 vs Coriolis-stabilized bounded libration at L4/L5.
 */
export function simulateLagrangeRelease(pointId, { mu = MU_SUN_EARTH, perturbScale = null, durationRad = 6.2, steps = 260 } = {}) {
  const pts = computeLagrangePoints(mu);
  const pt = pts.find((p) => p.id === pointId) || pts[1];
  // Scale perturbation to each equilibrium's physical stability neighborhood:
  // - Collinear L1/L2: Hill radius ~ (mu/3)^(1/3); even a tiny offset escapes exponentially.
  // - Collinear L3: small tangential/radial offset escapes slowly along the co-orbital manifold.
  // - Triangular L4/L5: tadpole half-width scales as sqrt(mu); release along the tangent of the r=1 circle
  //   stays tightly librating in a Coriolis-stabilized Trojan tadpole orbit forever!
  const hill = Math.cbrt(mu / 3);
  const tadpoleScale = Math.sqrt(mu) * 0.25;
  const eps = perturbScale ?? (
    pt.id === 'L1' || pt.id === 'L2' ? hill * 0.06
      : pt.id === 'L3' ? Math.max(0.008, hill * 0.15)
        : Math.max(1e-4, tadpoleScale)
  );

  let x, y;
  if (pt.id === 'L4' || pt.id === 'L5') {
    // Displace primarily along the r=1 co-orbital tangent so particle sits well inside the Trojan tadpole well
    const ang = Math.atan2(pt.y, pt.x + mu);
    const tx = -Math.sin(ang);
    const ty = Math.cos(ang);
    x = pt.x + tx * eps * 2.2 + Math.cos(ang) * eps * 0.18;
    y = pt.y + ty * eps * 2.2 + Math.sin(ang) * eps * 0.18;
  } else {
    x = pt.x + eps;
    y = pt.y + eps * 0.2;
  }
  let vx = 0;
  let vy = 0;
  const dt = durationRad / steps;
  const minEarthApproach = Math.max(2e-4, Math.cbrt(mu / 3) * 0.22);

  const deriv = (sx, sy, svx, svy) => {
    const g = cr3bpGradient(sx, sy, 0, mu);
    return { dx: svx, dy: svy, dvx: 2 * svy + g.x, dvy: -2 * svx + g.y };
  };

  const initialJacobi = 2 * cr3bpPotential(x, y, 0, mu) - (vx * vx + vy * vy);
  const trail = [{ t: 0, x, y, offset: Math.hypot(x - pt.x, y - pt.y), jacobi: initialJacobi }];
  let maxOffset = trail[0].offset;

  for (let i = 1; i <= steps; i++) {
    const k1 = deriv(x, y, vx, vy);
    const k2 = deriv(x + 0.5 * dt * k1.dx, y + 0.5 * dt * k1.dy, vx + 0.5 * dt * k1.dvx, vy + 0.5 * dt * k1.dvy);
    const k3 = deriv(x + 0.5 * dt * k2.dx, y + 0.5 * dt * k2.dy, vx + 0.5 * dt * k2.dvx, vy + 0.5 * dt * k2.dvy);
    const k4 = deriv(x + dt * k3.dx, y + dt * k3.dy, vx + dt * k3.dvx, vy + dt * k3.dvy);

    x += (dt / 6) * (k1.dx + 2 * k2.dx + 2 * k3.dx + k4.dx);
    y += (dt / 6) * (k1.dy + 2 * k2.dy + 2 * k3.dy + k4.dy);
    vx += (dt / 6) * (k1.dvx + 2 * k2.dvx + 2 * k3.dvx + k4.dvx);
    vy += (dt / 6) * (k1.dvy + 2 * k2.dvy + 2 * k3.dvy + k4.dvy);

    // Clamp extreme singularity ejection near Earth/Sun for safe visual plotting
    const rEarth = Math.hypot(x - (1 - mu), y);
    if (rEarth < minEarthApproach || Math.hypot(x, y) > 3.2) break;

    const off = Math.hypot(x - pt.x, y - pt.y);
    if (off > maxOffset) maxOffset = off;
    const jac = 2 * cr3bpPotential(x, y, 0, mu) - (vx * vx + vy * vy);
    trail.push({ t: i * dt, x, y, offset: off, jacobi: jac });
  }

  return {
    point: pt,
    mu,
    initialOffset: trail[0].offset,
    finalOffset: trail[trail.length - 1].offset,
    maxOffset,
    initialJacobi,
    finalJacobi: trail[trail.length - 1].jacobi,
    escaped: maxOffset > trail[0].offset * 6,
    trail,
  };
}

/**
 * Evaluate representative JWST 3D Halo orbit state around real Sun-Earth L2 at `day` in [0, 180].
 * Coordinates (xKm, yKm, zKm) are Earth-centered rotating frame (+x antisunward toward L2, +y Earth prograde, +z ecliptic north).
 */
export function jwstHaloStateAt(dayInput) {
  const l2 = SUN_EARTH_LAGRANGE[1];
  const l2DistKm = l2.distEarthKm; // ~1,501,530 km
  const day = ((dayInput % JWST_HALO_PERIOD_DAYS) + JWST_HALO_PERIOD_DAYS) % JWST_HALO_PERIOD_DAYS;
  const phase = (day / JWST_HALO_PERIOD_DAYS) * Math.PI * 2;

  // Northern Halo orbit amplitudes matching NASA/STScI JWST envelope:
  // Always keeps sqrt(y^2 + z^2) >= 350,000 km >> Earth penumbra (~13,400 km) -> NEVER eclipsed!
  const Ax = 250000;
  const Ay = 832000;
  const Az = 350000;

  const dxL2Km = -Ax * Math.cos(phase);
  const yKm = Ay * Math.sin(phase);
  const zKm = Az * Math.cos(phase);
  const xEarthKm = l2DistKm + dxL2Km;

  const distEarthKm = Math.hypot(xEarthKm, yKm, zKm);
  const distL2Km = Math.hypot(dxL2Km, yKm, zKm);
  const offAxisKm = Math.hypot(yKm, zKm);
  const penumbraKm = earthPenumbraRadiusKm(xEarthKm);
  const inShadow = offAxisKm <= penumbraKm;
  const lightTimeSec = distEarthKm / C_LIGHT_KM_S;

  // Vectors from JWST to Sun (-x direction from JWST) and to Earth
  const sunVec = [-(AU_KM + xEarthKm), -yKm, -zKm];
  const sunLen = Math.hypot(...sunVec);
  const sunDir = sunVec.map((v) => v / sunLen);

  const earthVec = [-xEarthKm, -yKm, -zKm];
  const earthLen = Math.hypot(...earthVec);
  const earthDir = earthVec.map((v) => v / earthLen);

  // Sunshield hot-side normal points straight at the Sun (-x-ish); verify Earth also lies inside the hot-side hemisphere!
  const shieldDotSun = 1.0;
  const shieldDotEarth = sunDir[0] * earthDir[0] + sunDir[1] * earthDir[1] + sunDir[2] * earthDir[2];
  const sunEarthAngleDeg = Math.acos(Math.max(-1, Math.min(1, shieldDotEarth))) * (180 / Math.PI);

  return {
    day,
    phase,
    l2DistKm,
    xEarthKm,
    dxL2Km,
    yKm,
    zKm,
    distEarthKm,
    distL2Km,
    offAxisKm,
    penumbraKm,
    inShadow,
    lightTimeSec,
    sunDir,
    earthDir,
    shieldDotSun,
    shieldDotEarth,
    sunEarthAngleDeg, // ~13–34 deg: Sun & Earth always sit together behind the 5-layer Kapton sunshield!
    hotTempK: 383,
    coldTempK: 40,
  };
}

export function sampleJwstHalo(steps = 180) {
  const points = [];
  let minOffAxisKm = Infinity;
  let minDistEarthKm = Infinity;
  let maxDistEarthKm = 0;
  let maxSunEarthAngleDeg = 0;

  for (let i = 0; i <= steps; i++) {
    const s = jwstHaloStateAt((i / steps) * JWST_HALO_PERIOD_DAYS);
    points.push(s);
    if (s.offAxisKm < minOffAxisKm) minOffAxisKm = s.offAxisKm;
    if (s.distEarthKm < minDistEarthKm) minDistEarthKm = s.distEarthKm;
    if (s.distEarthKm > maxDistEarthKm) maxDistEarthKm = s.distEarthKm;
    if (s.sunEarthAngleDeg > maxSunEarthAngleDeg) maxSunEarthAngleDeg = s.sunEarthAngleDeg;
  }

  return { points, minOffAxisKm, minDistEarthKm, maxDistEarthKm, maxSunEarthAngleDeg };
}

/**
 * Generate a 2D grid of Roche effective potential values Omega(x, y) for contour rendering.
 */
export function samplePotentialGrid(nx = 96, ny = 96, extent = 1.45, mu = DISPLAY_MU) {
  const values = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++) {
    const y = extent - (j / (ny - 1)) * (2 * extent);
    for (let i = 0; i < nx; i++) {
      const x = -extent + (i / (nx - 1)) * (2 * extent);
      values[j * nx + i] = Math.min(4.2, cr3bpPotential(x, y, 0, mu));
    }
  }
  return { nx, ny, extent, mu, values };
}
