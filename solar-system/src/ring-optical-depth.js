import tauProfile from './ring-tau-profile.json';
import { RING_TABLE, RING_INNER_KM, RING_OUTER_KM, ringOpticalDepthTexture } from './ring-optics.js';

export * from './ring-optics.js';

// The radial profile the ring opacity, the ring reflectance and the ring shadow all
// read. Inside the measured span it is the kilometre-scale optical depth from the
// Cassini UVIS occultation described in ring-tau-profile.json; the D ring, which no
// occultation resolves, keeps its published anchor.
export const RING_TAU_PROFILE = tauProfile;
export const MEASURED_FROM_KM = tauProfile.startKm;

export function opticalDepthAt(radiusKm) {
  if (radiusKm <= RING_INNER_KM || radiusKm >= RING_OUTER_KM) return 0;
  if (radiusKm < MEASURED_FROM_KM) return RING_TABLE[0][3];
  const index = Math.min(tauProfile.samples - 1, Math.max(0, Math.round(radiusKm - MEASURED_FROM_KM)));
  return tauProfile.tau[index] / tauProfile.scale;
}

export const createRingOpticalDepthTexture = () => ringOpticalDepthTexture(opticalDepthAt);
