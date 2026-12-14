import { Vector3, MathUtils } from 'three';
import { physicalData } from './physical-scale.js';
import { AU_KM } from './physics/definitions.js';

// Reference scene radii before expansion. Anchor only the main systems: adding
// a new moon or a crossing asteroid must not move every orbit beyond it.
const anchors = {
  sun: 0, mercury: 18, venus: 26, earth: 35.54, mars: 50.35, jupiter: 87.8,
  saturn: 160.595, uranus: 221.7, neptune: 256.44, pluto: 290.415, eris: 337.61,
};
const au = Object.keys(anchors).map(id => physicalData[id].orbitAU);
const radii = Object.values(anchors);
const intervals = au.slice(1).map((x, i) => x - au[i]);
const slopes = intervals.map((h, i) => (radii[i + 1] - radii[i]) / h);

// Monotone cubic Hermite interpolation. Weighted harmonic slopes avoid both
// kinks and overshoot where the outer Solar System becomes more compressed.
const tangents = au.map((_, i) => {
  if (!i) return slopes[0];
  if (i === intervals.length) return slopes.at(-1);
  const left = 2 * intervals[i] + intervals[i - 1];
  const right = intervals[i] + 2 * intervals[i - 1];
  return (left + right) / (left / slopes[i - 1] + right / slopes[i]);
});

function referenceRadius(distanceAU) {
  let i = 0;
  while (i < intervals.length && distanceAU > au[i + 1]) i++;
  if (i === intervals.length) {
    // Continue into interstellar space with the same slope at the last knot.
    return radii[i] + tangents[i] * au[i] * Math.log(distanceAU / au[i]);
  }
  const t = (distanceAU - au[i]) / intervals[i];
  const u = 1 - t;
  return (1 + 2 * t) * u * u * radii[i] + (1 + 2 * u) * t * t * radii[i + 1]
    + t * u * intervals[i] * (u * tangents[i] - t * tangents[i + 1]);
}

const ramp = x => x <= -2 ? 0 : x >= 2 ? x : (x + 2) ** 2 / 8;

export function overviewRadius(distanceAU) {
  const r = referenceRadius(distanceAU);
  // +35% through Uranus. Allow extra room for Nereid near apoapsis, then
  // taper back to unit slope so the distant population stays within reach.
  return 1.35 * r + 0.30 * ramp(r - 224) - 0.65 * ramp(r - 257);
}

// One map for bodies and orbit guides, including the non-closing 3I track.
// A per-body multiplier is only for explicit display-scale overrides.
const nominal = Object.fromEntries(Object.entries(physicalData)
  .filter(([, spec]) => spec.orbitAU > 0)
  .map(([id, spec]) => [id, overviewRadius(spec.orbitAU)]));

export function overviewOrbit(body, spacing) {
  // Moon systems keep their independent local scale. An open conic has no
  // positive semi-major axis; retain its nonzero catalogue guide flag.
  return nominal[body.id] ?? body.orbit * spacing;
}

export function displayRadiusKm(body, km) {
  // Standalone landing views may supply just an id and a scale, without
  // loading the parent mesh. The physical registry still identifies moons.
  const { orbitKm } = physicalData[body.id];
  if (orbitKm) return body.orbit * (km / orbitKm);
  const gain = body.openOrbit ? 1 : body.orbit / nominal[body.id];
  return gain * overviewRadius(km / AU_KM);
}

const primaries = new Set(['sun', 'mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune']);
const localDirection = new Vector3(), globalDirection = new Vector3();

// A passing binary needs room for its companion as well. Reserve its full
// extent only where it approaches a host satellite's orbital plane, not at
// every conjunction. The smooth floor moves the pair as a unit; it does not
// depend on the rapidly changing phase of either moon.
function separateBinary(body, host, objects, frame, rotation, distanceSq) {
  const companion = objects.get(body.outerMoonId);
  const moon = objects.get(host.outerMoonId);
  if (!companion || !moon) return;
  const margin = companion.orbit + companion.radius + moon.radius + 0.08;
  const floor = moon.orbit + margin;
  const feather = 0.5;
  if (distanceSq >= (floor + feather) ** 2) return;
  const orbit = frame.bodies.get(moon.id);
  if (!orbit) return;
  const separationKm = body.physical.positionKm.distanceTo(frame.bodies.get(host.id).positionKm);
  if (separationKm <= orbit.relativeKm.length() + physicalData[companion.id].orbitKm) return;
  const normal = localDirection.crossVectors(orbit.relativeKm, orbit.relativeVelocityKmS).normalize().applyMatrix3(rotation);
  const delta = globalDirection.subVectors(body.root.position, host.root.position);
  const elevation = Math.abs(delta.dot(normal));
  const blend = MathUtils.smoothstep(elevation, margin, margin + feather);
  const distance = Math.sqrt(distanceSq);
  const separated = floor + feather * Math.exp((distance - floor) / feather - 1);
  body.root.position.copy(host.root.position).add(delta.setLength(MathUtils.lerp(separated, distance, blend)));
}

// Magnify the last part of a close passage in the host's own frame. We never
// change the ephemeris, phase, lighting or a moon's displacement from its host.
// At Earth, pin the local scale to the displayed Earth and lunar orbit.
export function magnifyEncounter(body, objects, frame, rotation) {
  if (primaries.has(body.id) || body.id === 'pluto' || physicalData[body.id].orbitKm) return;
  const position = body.root.position;
  for (const id of primaries) {
    const host = objects.get(id);
    const physicalHost = frame.bodies.get(id);
    if (!host || !physicalHost) continue;
    const contact = host.radius + body.radius;
    const earth = id === 'earth';
    const outer = earth ? 13 : 3.5 * contact;
    const distanceSq = position.distanceToSquared(host.root.position);
    if (body.crossingOrbit && body.outerMoonId && host.outerMoonId) {
      separateBinary(body, host, objects, frame, rotation, distanceSq);
      continue;
    }
    if (distanceSq >= outer * outer) continue;
    localDirection.subVectors(body.physical.positionKm, physicalHost.positionKm);
    const km = localDirection.length();
    const contactKm = physicalData[id].radiusKm + physicalData[body.id].radiusKm;
    if (km <= contactKm) continue;

    let separated;
    if (earth) {
      const surfaceKm = physicalData.earth.radiusKm;
      const lunarKm = physicalData.moon.orbitKm;
      const lunar = objects.get('moon')?.orbit ?? 7.2;
      separated = km < lunarKm
        ? MathUtils.lerp(host.radius, lunar, Math.log(km / surfaceKm) / Math.log(lunarKm / surfaceKm))
        : lunar + 0.58 * Math.log(km / lunarKm);
    } else {
      separated = contact * (1 + 0.95 * Math.min(1, Math.log(km / contactKm) / Math.log(1e5)));
    }
    const distance = Math.sqrt(distanceSq);
    const blend = MathUtils.smoothstep(distance, earth ? 10.4 : 2 * contact, outer);
    globalDirection.subVectors(position, host.root.position).normalize();
    localDirection.applyMatrix3(rotation).normalize().lerp(globalDirection, blend);
    position.copy(host.root.position).add(localDirection.setLength(MathUtils.lerp(separated, distance, blend)));
  }
}
