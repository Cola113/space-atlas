import { PhysicalState } from '../physics/state.js';
import { inEphemerisRange } from '../physics/ephemeris.js';

// Exact SI value in km/s. https://physics.nist.gov/cuu/Constants/Value/c.html
export const LIGHT_KM_S = 299792.458;
export const DEPARTURES = [Date.UTC(2026, 11, 12), Date.UTC(2027, 1, 20)];

// Use the same geometric km frame as the atlas, but don't replace its active
// frame or request any planet-specific year bundles to sample the other dates.
export function sampleEchoes(simulationTime) {
  const provider = new PhysicalState();
  function at(timestamp) {
    const { bodies } = provider.frame(new Date(timestamp));
    const origin = bodies.get('earth').positionKm;
    function path(id) {
      const km = origin.distanceTo(bodies.get(id).positionKm);
      return { km, arrival: km / LIGHT_KM_S, returned: 2 * km / LIGHT_KM_S };
    }
    return { timestamp, moon: path('moon'), mars: path('mars') };
  }
  try {
    const available = Number.isFinite(simulationTime) && inEphemerisRange(new Date(simulationTime));
    return { presets: DEPARTURES.map(at), simulation: available ? at(simulationTime) : null };
  } finally {
    provider.dispose();
  }
}

// This is a straight, frozen-distance thought experiment, not a tracking
// solution. Both legs use exactly the same length and turn around instantly.
export function signalAt(path, elapsed) {
  const seconds = Math.max(0, Math.min(path.returned, elapsed));
  const phase = seconds === 0 ? 'start' : seconds < path.arrival ? 'outbound'
    : seconds === path.arrival ? 'arrived' : seconds < path.returned ? 'returning' : 'returned';
  return {
    phase,
    position: Math.min(seconds, path.returned - seconds) / path.arrival,
    remaining: (seconds < path.arrival ? path.arrival : path.returned) - seconds,
  };
}
