import { Vector3 } from 'three';
import { evaluateEphemeris, inEphemerisRange, ephemerisRangeFor } from './ephemeris.js';
import { orbitalElements, keplerPosition } from './kepler.js';
import anchors from './frontier-anchors.json';
import encounterAnchors from './encounter-anchors.json';
import { openElements, openPosition } from './open-conic.js';
import daphnisElements from './daphnis-equinoctial.json';

// JPL SAT393_DAPHNIS.BSP, three type-17 segments relative to Saturn (699).
// Convert the nonsingular equinoctial elements to an inertial triad at t.
// The old solution is marked approximate even inside its formal SPK coverage.
export function daphnisPosition(t) {
  const segment = daphnisElements.findLast(row => t >= row[0]) || daphnisElements[0];
  const [, epoch, a, h, k, longitude, p, q, apsisRate, motion, nodeRate, ra, dec] = segment;
  const dt = t - epoch;
  const omega = Math.atan2(p, q) + nodeRate * dt;
  const peri = Math.atan2(h, k) + apsisRate * dt;
  const tilt = 2 * Math.atan(Math.hypot(p, q));
  const e = Math.hypot(h, k);
  const M = (longitude + motion * dt - peri) % (2 * Math.PI);
  // e < 0.000022 in all segments. Two Newton steps suffice at double precision.
  let E = M;
  for (let i = 0; i < 2; i++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
  const axis = new Vector3(Math.cos(ra) * Math.cos(dec), Math.sin(ra) * Math.cos(dec), Math.sin(dec));
  const node = new Vector3(-Math.sin(ra), Math.cos(ra), 0).applyAxisAngle(axis, omega);
  const pole = axis.applyAxisAngle(node, tilt);
  const major = node.applyAxisAngle(pole, peri - omega);
  const minor = pole.clone().cross(major);
  return major.multiplyScalar(a * (Math.cos(E) - e)).addScaledVector(minor, a * Math.sqrt(1 - e * e) * Math.sin(E));
}

export const visitorTargets = Object.freeze({
  eros: 20000433, arrokoth: 20486958, kamo: 20469219, halley: 1000036, phaethon: 20003200,
});
export const neptuneTargets = Object.freeze({ naiad: 803, thalassa: 804 });
export const encounterTargets = Object.freeze({ apophis: 20099942, dinkinesh: 20152830, atlas3i: 1004083 });
const groups = [
  ['encounters', encounterTargets, 'sun', 10, 'JPL Horizons 日心 SPK'],
  ['visitors', visitorTargets, 'sun', 10, 'JPL Horizons 日心 SPK'],
  ['inner-neptune', neptuneTargets, 'neptune', 899, 'JPL NEP098 内卫星相对海王星'],
];

const boundaryOrbits = Object.fromEntries(Object.entries({...anchors, ...encounterAnchors}).map(([id, edges]) =>
  [id, edges.map(([epoch, x, y, z, vx, vy, vz, gm]) => (id === 'atlas3i' ? openElements : orbitalElements)([x, y, z], [vx, vy, vz], gm, epoch))]));

export function addFrontierStates({ add, states, missing, time, ephemeris }) {
  const t = time.tdbSeconds;
  function include(id, parentId, position, model, approximate) {
    const parent = states.get(parentId);
    const r = position(t);
    const v = position(t + 1).sub(position(t - 1)).multiplyScalar(.5);
    add(id, parent.positionKm.clone().add(r), parentId, r, model,
      { relativeVelocityKmS: v, velocityKmS: parent.velocityKmS.clone().add(v), approximate });
  }
  include('daphnis', 'saturn', daphnisPosition, 'SAT393 旧轨道解（示意，1950—2049 之外为元素外推）', true);
  for (const [system, targets, parent, center, model] of groups) {
    let bundle;
    try { bundle = ephemeris.require(system, time.date); }
    catch (error) { for (const id in targets) missing.set(id, error); continue; }
    const inRange = inEphemerisRange(time.date, system);
    const first = time.date.getUTCFullYear() < ephemerisRangeFor(system).first;
    for (const [id, target] of Object.entries(targets)) {
      const at = inRange
        ? seconds => new Vector3().fromArray(evaluateEphemeris(bundle, target, center, seconds))
        : seconds => (id === 'atlas3i' ? openPosition : keplerPosition)(boundaryOrbits[id][first ? 0 : 1], seconds);
      include(id, parent, at, inRange ? model + ' · 分段多项式' : model + '范围外：边界二体轨道外推，不用于预测交会', !inRange);
    }
  }
}
