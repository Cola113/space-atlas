import { Vector3 } from 'three';
import { physicalState } from '../physics/state.js';
import { createMoonTransitSystem, physicalAxes, physicalGeometryRotation, ellipsoidRayDistance } from '../moon-transits.js';
import { observerTransit } from '../moon-transit-discs.js';

// The labels on the two HST frames refer to reception, *not* the epoch
// of Jupiter and the moons in the geometric simulator.
export const HST_START = Date.parse('2015-01-24T06:28:00Z');
export const HST_END = Date.parse('2015-01-24T07:10:00Z');
export const JOVIAN_TARGETS = Object.freeze(['io', 'europa', 'callisto']);
export const JOVIAN_AXES = physicalAxes('jupiter');
const radiusKm = JOVIAN_AXES[0];
const cKmSec = 299792.458;

// g = geocentre at reception; j = Jupiter at emission. Solve
//     emission = reception - |g(reception) - j(emission)| / c
// with integer milliseconds. The moons and illumination share Jupiter's
// emission epoch. This isn't a reconstruction of Hubble's own orbit.
export function jovianFrame(reception, provider = physicalState) {
  reception = Math.round(reception);
  const received = provider.frame(new Date(reception));
  const earth = received.bodies.get('earth').positionKm;
  let frame = received, emission = reception;
  for (let n = 0; n < 4; n++) {
    const distanceKm = earth.distanceTo(frame.bodies.get('jupiter').positionKm);
    const next = reception - Math.round(distanceKm * 1000 / cKmSec);
    if (next === emission) break;
    emission = next;
    frame = provider.frame(new Date(emission));
  }
  const jupiter = frame.bodies.get('jupiter');
  const toEarth = earth.clone().sub(jupiter.positionKm).normalize();
  const toSun = frame.bodies.get('sun').positionKm.clone().sub(jupiter.positionKm).normalize();
  const rotation = physicalGeometryRotation(jupiter.orientation);
  return { reception, emission, frame, jupiter, toEarth, toSun, rotation };
}

// One shared source of satellite locations, shader uniforms and shadow-axis
// hits. The scene uses physical Jupiter radii in J2000, with no overview
// compression or extra moon magnification.
export function createJovianTransit(parent, provider = physicalState) {
  const transit = createMoonTransitSystem(new Map([['jupiter', parent]]));
  return reception => {
    const sample = jovianFrame(reception, provider);
    transit.update(sample.frame);
    const shadows = transit.snapshot().jupiter;
    const members = JOVIAN_TARGETS.map(id => {
      const sat = sample.frame.bodies.get(id);
      const shadow = shadows.find(entry => entry.id === id);
      const shadowCentre = shadow.center ? new Vector3().fromArray(shadow.center).applyQuaternion(sample.rotation) : null;
      return {
        id, sat, shadowCentre, shadow, axes: physicalAxes(id),
        centre: sat.relativeKm.clone().divideScalar(radiusKm),
        orientation: physicalGeometryRotation(sat.orientation),
      };
    });
    return { ...sample, members };
  };
}

function blockedByMoon(position, toward, members, ownBody) {
  return members.some(m => {
    if (m === ownBody) return false;
    const ray = m.centre.clone().sub(position);
    const distance = ray.dot(toward);
    return distance > 0 && ray.addScaledVector(toward, -distance).length() < m.sat.radiusKm / radiusKm;
  });
}

// The count describes foreground transits (including partial overlap) and
// visible central shadow axes, not the number of disconnected dark patches.
// Re-evaluate from the actual camera bearing when the user rotates the view.
export function jovianProjection(sample, towards = sample.toEarth) {
  const inverse = sample.rotation.clone().invert();
  const localEye = towards.clone().applyQuaternion(inverse);
  const rows = sample.members.map(m => {
    const localMoon = m.sat.relativeKm.clone().applyQuaternion(inverse);
    const inFront = Boolean(observerTransit(localMoon, localEye, JOVIAN_AXES, Math.max(...m.axes)));
    const visible = ellipsoidRayDistance(localMoon, localEye, JOVIAN_AXES) === null &&
      !blockedByMoon(m.centre, towards, sample.members, m);
    let shadowSeen = false;
    if (m.shadowCentre) {
      const normal = new Vector3(...m.shadow.hitLocalKm.map((x, i) => x / JOVIAN_AXES[i] ** 2)).normalize();
      shadowSeen = normal.dot(localEye) > 0 && !blockedByMoon(m.shadowCentre, towards, sample.members);
    }
    return { ...m, visible, inFront: visible && inFront, shadowSeen };
  });
  return {
    rows, bodies: rows.filter(m => m.inFront).length,
    shadows: rows.filter(m => m.shadowSeen).length,
  };
}
