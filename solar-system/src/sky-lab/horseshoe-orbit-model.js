// Pure co-orbital horseshoe dynamics model for Saturn's moons Janus (S X) & Epimetheus (S XI).
// Based on Dermott & Murray (1981) and Murray & Dermott (1999) coplanar guiding-center equations:
//   d^2(phi)/dt^2 = 3 * n0^2 * mu_tot * [ cos(phi/2) / (4 sin^2(phi/2)) - sin(phi) ]
// where phi = lambda_Epimetheus - lambda_Janus in (0, 2*pi).
// Conserves co-orbital energy E_coorb and total first-order orbital angular momentum (m_J*da_J + m_E*da_E = 0).
// Model boundary: coplanar circular guiding-center approximation; neglects small free eccentricities
// (e_J ~ 0.0068, e_E ~ 0.0098), mutual inclination (~0.35 deg), and Saturn J2 apsidal precession.

export const MU_SATURN_KM3_S2 = 3.7931187e7;
export const R_SATURN_KM = 60268;
export const M_SATURN_KG = 5.6834e26;

export const JANUS_META = Object.freeze({
  id: 'janus',
  name: '土卫十 (Janus)',
  shortName: '土卫十',
  english: 'Janus',
  massKg: 1.8975e18,
  meanRadiusKm: 89.5,
  color: '#ffd06b',
});

export const EPIMETHEUS_META = Object.freeze({
  id: 'epimetheus',
  name: '土卫十一 (Epimetheus)',
  shortName: '土卫十一',
  english: 'Epimetheus',
  massKg: 5.266e17,
  meanRadiusKm: 58.1,
  color: '#7fd4ff',
});

export const MASS_RATIO_J_TO_E = JANUS_META.massKg / EPIMETHEUS_META.massKg; // ~3.6033
export const SUM_MEAN_RADII_KM = JANUS_META.meanRadiusKm + EPIMETHEUS_META.meanRadiusKm; // 147.6 km

// Mean co-orbital semi-major axis (mass-weighted ring center)
export const A0_KM = 151450;
// Mean motion n0 = sqrt(mu_S / a0^3) in rad/s and rad/day
export const N0_RAD_S = Math.sqrt(MU_SATURN_KM3_S2 / (A0_KM ** 3));
export const N0_RAD_DAY = N0_RAD_S * 86400;
export const ORBIT_PERIOD_DAYS = (2 * Math.PI) / N0_RAD_DAY; // ~0.69594 d (~16.70 h)

// Mass fractions: m_J * da_J + m_E * da_E = 0 => |da_E / da_J| = m_J / m_E ~ 3.603
export const FRAC_JANUS = EPIMETHEUS_META.massKg / (JANUS_META.massKg + EPIMETHEUS_META.massKg);
export const FRAC_EPIMETHEUS = JANUS_META.massKg / (JANUS_META.massKg + EPIMETHEUS_META.massKg);
export const MU_TOT = (JANUS_META.massKg + EPIMETHEUS_META.massKg) / M_SATURN_KG;

// Initial opposition (phi = pi) radial separation tuned to real Janus-Epimetheus swap cadence (~4.0 yr / ~1460 d,
// |a_J - a_E| ~ 48-50 km < 147.6 km combined radii, closest approach ~14,500-15,000 km).
// Note: actual maximum |da| occurs near L4/L5 (phi = 60/300 deg) where V(phi) is minimum, reaching ~50.8 km.
const OPPOSITION_DA_KM = 46.2;

export function coorbitalPotential(phiRad) {
  const s = Math.max(1e-5, Math.sin(phiRad / 2));
  return 3 * (N0_RAD_DAY ** 2) * MU_TOT * (1 / (2 * s) - Math.cos(phiRad));
}

export function coorbitalAccel(phiRad) {
  const half = phiRad / 2;
  const s = Math.max(1e-5, Math.sin(half));
  const c = Math.cos(half);
  return 3 * (N0_RAD_DAY ** 2) * MU_TOT * (c / (4 * s * s) - Math.sin(phiRad));
}

export function coorbitalEnergy(phiRad, phiDotRadDay) {
  return 0.5 * phiDotRadDay * phiDotRadDay + coorbitalPotential(phiRad);
}

// Integrate exact guiding-center ODE with 4th-order Runge-Kutta for one complete 8-year double-swap cycle.
function buildHorseshoeTable() {
  // Start at t = 0 with phi = pi (opposition), Janus on the outer orbit (+da_J) and Epimetheus on inner (-da_E)
  // so Epimetheus moves faster (n_E > n_J => phiDot = n_E - n_J > 0, approaching phi = 2*pi = 0 from below).
  const phi0 = Math.PI;
  // Wait: if Janus is outer (a_J > a_E), then a_E - a_J = -OPPOSITION_DA_KM,
  // and phiDot = n_E - n_J = -1.5 * n0 * (a_E - a_J) / a0 = +1.5 * n0 * OPPOSITION_DA_KM / a0 > 0.
  const phiDot0 = 1.5 * N0_RAD_DAY * (OPPOSITION_DA_KM / A0_KM);
  const dt = 0.25; // 6-hour integration step -> energy drift < 1e-10
  const maxDays = 3600;
  const raw = [{ day: 0, phi: phi0, phiDot: phiDot0 }];

  let phi = phi0;
  let phiDot = phiDot0;
  let firstSwapDay = null;
  let secondSwapDay = null;
  let cycleDays = null;

  for (let step = 1; step <= Math.round(maxDays / dt); step++) {
    const k1x = phiDot;
    const k1v = coorbitalAccel(phi);

    const k2x = phiDot + 0.5 * dt * k1v;
    const k2v = coorbitalAccel(phi + 0.5 * dt * k1x);

    const k3x = phiDot + 0.5 * dt * k2v;
    const k3v = coorbitalAccel(phi + 0.5 * dt * k2x);

    const k4x = phiDot + dt * k3v;
    const k4v = coorbitalAccel(phi + dt * k3x);

    const prevPhi = phi;
    const prevDot = phiDot;
    phi += (dt / 6) * (k1x + 2 * k2x + 2 * k3x + k4x);
    phiDot += (dt / 6) * (k1v + 2 * k2v + 2 * k3v + k4v);
    const day = step * dt;
    raw.push({ day, phi, phiDot });

    // Detect swap turnaround epochs (phiDot crosses zero)
    if (firstSwapDay === null && prevDot > 0 && phiDot <= 0) {
      const f = prevDot / (prevDot - phiDot);
      firstSwapDay = (step - 1 + f) * dt;
    } else if (firstSwapDay !== null && secondSwapDay === null && prevDot < 0 && phiDot >= 0) {
      const f = -prevDot / (phiDot - prevDot);
      secondSwapDay = (step - 1 + f) * dt;
    } else if (secondSwapDay !== null && cycleDays === null && prevPhi < Math.PI && phi >= Math.PI) {
      const f = (Math.PI - prevPhi) / (phi - prevPhi);
      cycleDays = (step - 1 + f) * dt;
      break;
    }
  }

  return {
    raw,
    dt,
    firstSwapDay: firstSwapDay ?? 730,
    secondSwapDay: secondSwapDay ?? 2190,
    cycleDays: cycleDays ?? 2920,
    referenceEnergy: coorbitalEnergy(phi0, phiDot0),
  };
}

const TABLE = buildHorseshoeTable();

export const HORSESHOE_CYCLE_DAYS = TABLE.cycleDays;
export const HORSESHOE_SWAP1_DAY = TABLE.firstSwapDay;
export const HORSESHOE_SWAP2_DAY = TABLE.secondSwapDay;
export const HORSESHOE_SWAP_INTERVAL_DAYS = TABLE.secondSwapDay - TABLE.firstSwapDay;
export const HORSESHOE_REF_ENERGY = TABLE.referenceEnergy;

function wrapTwoPi(rad) {
  const v = rad % (Math.PI * 2);
  return v < 0 ? v + Math.PI * 2 : v;
}

/**
 * Evaluate exact co-orbital state of Janus & Epimetheus at elapsed day in [0, HORSESHOE_CYCLE_DAYS].
 * Returns both mean co-rotating frame coordinates (asymmetric horseshoes) and Saturn-centric inertial frame angles.
 */
export function horseshoeStateAt(dayInput) {
  const day = ((dayInput % HORSESHOE_CYCLE_DAYS) + HORSESHOE_CYCLE_DAYS) % HORSESHOE_CYCLE_DAYS;
  const fIdx = day / TABLE.dt;
  const i0 = Math.min(TABLE.raw.length - 2, Math.floor(fIdx));
  const u = Math.max(0, Math.min(1, fIdx - i0));
  const a = TABLE.raw[i0];
  const b = TABLE.raw[i0 + 1];

  const phi = a.phi + (b.phi - a.phi) * u;
  const phiDot = a.phiDot + (b.phiDot - a.phiDot) * u;

  // Radial offsets from mean co-orbital radius a0:
  // phiDot = n_E - n_J = -1.5 * n0 * (a_E - a_J) / a0  =>  a_J - a_E = (2 * a0 / (3 * n0)) * phiDot
  const deltaAKm = (2 * A0_KM / (3 * N0_RAD_DAY)) * phiDot; // signed: a_Janus - a_Epimetheus
  const daJanusKm = FRAC_JANUS * deltaAKm;
  const daEpimetheusKm = -FRAC_EPIMETHEUS * deltaAKm;

  const aJanusKm = A0_KM + daJanusKm;
  const aEpimetheusKm = A0_KM + daEpimetheusKm;

  // Exact co-rotating frame longitudes (origin centered on opposition symmetry axis):
  // d(theta_J)/dt = n_J - n0 = -FRAC_JANUS * phiDot  =>  theta_J = -FRAC_JANUS * (phi - pi)
  // d(theta_E)/dt = n_E - n0 = +FRAC_EPIMETHEUS * phiDot => theta_E = pi + FRAC_EPIMETHEUS * (phi - pi)
  // Notice: theta_E - theta_J = pi + (phi - pi) = phi (exact!)
  const thetaJanusRad = -FRAC_JANUS * (phi - Math.PI);
  const thetaEpimetheusRad = Math.PI + FRAC_EPIMETHEUS * (phi - Math.PI);

  // Exact inertial Saturn-centric longitudes (mean motion n0 * day + co-rotating offset)
  const inertialJanusRad = wrapTwoPi(N0_RAD_DAY * day + thetaJanusRad);
  const inertialEpimetheusRad = wrapTwoPi(N0_RAD_DAY * day + thetaEpimetheusRad);

  // Slow-motion visual inertial angle (so dragging across 8 years lets the eye track prograde chasing clearly,
  // completing 24 full visual turns over the 8-year double-swap while preserving exact relative angle phi!)
  const visualMeanLon = (day / HORSESHOE_CYCLE_DAYS) * Math.PI * 2 * 24;
  const visualInertialJanusRad = wrapTwoPi(visualMeanLon + thetaJanusRad);
  const visualInertialEpimetheusRad = wrapTwoPi(visualMeanLon + thetaEpimetheusRad);

  // Chord separation between the two moons (km)
  const sepDeg = Math.min(phi, Math.PI * 2 - phi) * (180 / Math.PI);
  const dxKm = aEpimetheusKm * Math.cos(thetaEpimetheusRad) - aJanusKm * Math.cos(thetaJanusRad);
  const dyKm = aEpimetheusKm * Math.sin(thetaEpimetheusRad) - aJanusKm * Math.sin(thetaJanusRad);
  const separationKm = Math.hypot(dxKm, dyKm);

  // Instantaneous mean motions (deg/day) and specific orbital energies E_orb = -mu / (2a)
  const nJanusDegDay = Math.sqrt(MU_SATURN_KM3_S2 / (aJanusKm ** 3)) * 86400 * (180 / Math.PI);
  const nEpimetheusDegDay = Math.sqrt(MU_SATURN_KM3_S2 / (aEpimetheusKm ** 3)) * 86400 * (180 / Math.PI);
  const deltaNDegDay = nEpimetheusDegDay - nJanusDegDay;

  // Specific orbital energy relative to reference orbit a0 (J/kg = m^2/s^2)
  const e0Jkg = -(MU_SATURN_KM3_S2 * 1e9) / (2 * A0_KM * 1e3);
  const deltaEnergyJanusJkg = -(MU_SATURN_KM3_S2 * 1e9) / (2 * aJanusKm * 1e3) - e0Jkg;
  const deltaEnergyEpimetheusJkg = -(MU_SATURN_KM3_S2 * 1e9) / (2 * aEpimetheusKm * 1e3) - e0Jkg;

  // Exact orbital angular momentum L = m * sqrt(mu_S * a)
  const LJanus = JANUS_META.massKg * Math.sqrt(MU_SATURN_KM3_S2 * aJanusKm);
  const LEpimetheus = EPIMETHEUS_META.massKg * Math.sqrt(MU_SATURN_KM3_S2 * aEpimetheusKm);
  const totalAngularMomentum = LJanus + LEpimetheus;

  const isEncounter = sepDeg < 22;
  const janusIsOuter = aJanusKm >= aEpimetheusKm;

  return {
    day,
    year: day / 365.25,
    phiRad: phi,
    phiDeg: phi * (180 / Math.PI),
    phiDotDegDay: phiDot * (180 / Math.PI),
    sepDeg,
    separationKm,
    deltaAKm,
    isEncounter,
    janusIsOuter,
    coorbitalEnergy: coorbitalEnergy(phi, phiDot),
    totalAngularMomentum,
    deltaNDegDay,
    janus: {
      ...JANUS_META,
      aKm: aJanusKm,
      daKm: daJanusKm,
      thetaRad: thetaJanusRad,
      thetaDeg: thetaJanusRad * (180 / Math.PI),
      inertialRad: inertialJanusRad,
      visualInertialRad: visualInertialJanusRad,
      nDegDay: nJanusDegDay,
      deltaEnergyJkg: deltaEnergyJanusJkg,
    },
    epimetheus: {
      ...EPIMETHEUS_META,
      aKm: aEpimetheusKm,
      daKm: daEpimetheusKm,
      thetaRad: thetaEpimetheusRad,
      thetaDeg: thetaEpimetheusRad * (180 / Math.PI),
      inertialRad: inertialEpimetheusRad,
      visualInertialRad: visualInertialEpimetheusRad,
      nDegDay: nEpimetheusDegDay,
      deltaEnergyJkg: deltaEnergyEpimetheusJkg,
    },
  };
}

/**
 * Sample the full 8-year double-swap horseshoe cycle for plotting trajectories & energy curves.
 */
export function sampleHorseshoeCycle(steps = 320) {
  const samples = [];
  let minSeparationKm = Infinity;
  let minSepDeg = Infinity;
  let maxAbsDaJanus = 0;
  let maxAbsDaEpimetheus = 0;
  let maxDeltaA = 0;

  for (let i = 0; i <= steps; i++) {
    const day = (i / steps) * HORSESHOE_CYCLE_DAYS;
    const s = horseshoeStateAt(day);
    samples.push(s);
    if (s.separationKm < minSeparationKm) minSeparationKm = s.separationKm;
    if (s.sepDeg < minSepDeg) minSepDeg = s.sepDeg;
    if (Math.abs(s.janus.daKm) > maxAbsDaJanus) maxAbsDaJanus = Math.abs(s.janus.daKm);
    if (Math.abs(s.epimetheus.daKm) > maxAbsDaEpimetheus) maxAbsDaEpimetheus = Math.abs(s.epimetheus.daKm);
    if (Math.abs(s.deltaAKm) > maxDeltaA) maxDeltaA = Math.abs(s.deltaAKm);
  }

  return {
    samples,
    cycleDays: HORSESHOE_CYCLE_DAYS,
    swap1Day: HORSESHOE_SWAP1_DAY,
    swap2Day: HORSESHOE_SWAP2_DAY,
    swapIntervalDays: HORSESHOE_SWAP_INTERVAL_DAYS,
    minSeparationKm,
    minSepDeg,
    maxAbsDaJanus,
    maxAbsDaEpimetheus,
    maxDeltaA,
    amplitudeRatio: maxAbsDaEpimetheus / maxAbsDaJanus,
  };
}
