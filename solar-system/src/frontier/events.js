// Pure geometry for the lens views. All inputs are UTC milliseconds; the shared
// clock converts to TDB before evaluating exactly the files used in the atlas.
import { Vector3 } from 'three';
import { HelioState } from 'astronomy-engine';
import { physicalTime } from '../physics/time.js';
import { evaluateEphemeris } from '../physics/ephemeris.js';
import { neptuneTargets, visitorTargets } from '../physics/frontier.js';
import { AU_KM } from '../physics/definitions.js';

export const day = 86400000;
const eclipticNorth = new Vector3(0, -.3977771559, .9174820621).normalize();
export const atUTC = date => Date.parse(date + 'T00:00:00Z');

export async function eventTracks(store, id) {
  const neptune = id === 'naiad' || id === 'thalassa';
  const system = neptune ? 'inner-neptune' : 'visitors';
  const years = id === 'halley' ? [1985, 1986, 2061] : neptune ? [2026] : [2026, 2027];
  // Capture only these bundles: the overview cache may evict them while another
  // observation is open. No changes to the shared clock or selected body.
  const tracks = new Map(await Promise.all(years.map(async year => [year, await store.load(system, year)])));
  function vector(body, ms, offset = 0) {
    const date = new Date(ms), time = physicalTime(date);
    if (body === 'earth') {
      const {x, y, z} = HelioState('Earth', time.astronomy);
      return new Vector3(x, y, z).multiplyScalar(AU_KM);
    }
    const target = neptune ? neptuneTargets[body] : visitorTargets[body];
    return new Vector3().fromArray(evaluateEphemeris(tracks.get(date.getUTCFullYear()), target, neptune ? 899 : 10, time.tdbSeconds + offset));
  }
  return vector;
}

export function eclipticView(v) {
  const { y, z } = eclipticNorth;
  return new Vector3(v.x, v.dot(eclipticNorth), -(v.y * z - v.z * y));
}

export function relativeToEarth(v, earth) {
  const outward = earth.clone().normalize();
  const transverse = eclipticNorth.clone().cross(outward).normalize();
  const up = outward.clone().cross(transverse);
  const r = v.clone().sub(earth);
  return new Vector3(r.dot(outward), r.dot(up), -r.dot(transverse));
}

export function moonPair(vector, ms) {
  const outer = vector('thalassa', ms), inner = vector('naiad', ms);
  const n = outer.clone().cross(vector('thalassa', ms, 1).sub(vector('thalassa', ms, -1))).normalize();
  const away = outer.clone().normalize();
  const along = n.clone().cross(away);
  const difference = inner.clone().sub(outer);
  return {
    above: difference.dot(n), distance: difference.length(),
    ahead: difference.dot(along), sameSide: inner.dot(outer) > 0,
    local: new Vector3(difference.dot(along), difference.dot(n), difference.dot(away)),
  };
}

export function conjunctions(vector) {
  const encounters = [];
  const stride = day / 24;
  const lower = atUTC('2026-12-10'), upper = atUTC('2026-12-31');
  let prev = moonPair(vector, lower);
  for (let t = lower + stride; t < upper; t += stride) {
    const next = moonPair(vector, t);
    if (prev.ahead <= 0 && next.ahead > 0 && next.sameSide) {
      let lo = t - stride, hi = t;
      while (hi - lo > 1) {
        const mid = Math.floor((lo + hi) / 2);
        if (moonPair(vector, mid).ahead < 0) lo = mid; else hi = mid;
      }
      encounters.push({ ms: hi, ...moonPair(vector, hi) });
    }
    prev = next;
  }
  if (encounters.length !== 4) throw new Error('Unexpected conjunction count');
  return encounters;
}

export function cometGeometry(vector, ms) {
  const r = vector('halley', ms);
  const outbound = r.clone().normalize();
  const v = vector('halley', ms, 180).sub(vector('halley', ms, -180));
  const backwards = v.clone().negate().projectOnPlane(outbound).normalize();
  return { r, outbound, backwards, distanceAU: r.length() / AU_KM, departing: v.dot(r) > 0 };
}
