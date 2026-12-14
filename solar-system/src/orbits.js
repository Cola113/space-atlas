import { Vector3, Matrix4, Quaternion } from 'three';
import { MassProduct } from 'astronomy-engine';
import { skyRotation } from './sky-coordinates.js';
import { physicalData } from './physical-scale.js';
import { displayRadiusKm, magnifyEncounter } from './overview-scale.js';
import { AU_KM, physicalNames } from './physics/state.js';
import { orbitalElements } from './physics/kepler.js';
import { openElements, atHyperbolicAnomaly } from './physics/open-conic.js';
import anchors from './physics/kepler-anchors.json';

// Display scales never feed back into the evaluated physical frame.
const TWO_PI = Math.PI * 2;
const gmSun = MassProduct('Sun') * AU_KM ** 3 / 86400 ** 2;
const ECLIPTIC_NORTH = Object.freeze(new Vector3(0, 1, 0));
const _zero = new Vector3(0, 0, 0);
const _p = new Vector3();
const _q = new Vector3();
const _planeNormal = new Vector3();

function projectOrbit(body, vector) {
  return vector.setLength(displayRadiusKm(body, vector.length()));
}

function clearanceRadiusFor(body) {
  const baseRadius = body.renderRadius || body.radius || 0;
  const factor = body.id === 'saturn' ? 2.45 : body.id === 'haumea' ? 2.15 : 1.7;
  const clearance = Math.min(baseRadius * factor, (body.orbit || 0) * 0.16);
  // Fade the instantaneous conic where the local magnifier separates a small
  // body from its heliocentric guide. Do not draw a fictitious detour.
  const shift = body.guidePosition?.distanceTo(body.root.position) || 0;
  return Math.max(clearance, shift * 1.15);
}

function phaseOnEllipse(r, elements) {
  _p.fromArray(elements.p);
  _q.fromArray(elements.q);
  const a = elements.aKm;
  const e = elements.e;
  const denom = Math.max(1e-10, a * Math.sqrt(Math.max(1e-12, 1 - e * e)));
  const E = Math.atan2(r.dot(_q) / denom, r.dot(_p) / a + e);
  return ((E % TWO_PI) + TWO_PI) % TWO_PI;
}

function referencePlaneNormal(body, parent) {
  if (!body.parent || !parent) return _planeNormal.copy(ECLIPTIC_NORTH);
  return _planeNormal.copy(ECLIPTIC_NORTH).applyQuaternion(parent.tilted.quaternion).normalize();
}

export function updateDisplayState(objects, frame, { guides = true, visibleOnly = false } = {}) {
  const rotation = skyRotation(frame.time.astronomy);
  const barycenter = frame.barycenters.get('pluto');
  const pluto = objects.get('pluto'), charon = objects.get('charon');
  const binaryScale = charon ? charon.orbit / physicalData.charon.orbitKm : 1;
  const displayedBarycenter = barycenter && pluto ? projectOrbit(pluto, barycenter.clone().applyMatrix3(rotation)) : null;
  for (const body of objects.values()) {
    const physical = frame.bodies.get(body.id);
    body.physicalAvailable = Boolean(physical);
    if (!physical) { body.root.visible = false; if(body.orbitLine)body.orbitLine.visible=false; continue; }
    body.physical = physical;
    const parent = objects.get(physical.parent);
    if (body.id === 'sun') body.root.position.set(0,0,0);
    else if (body.id === 'pluto' && displayedBarycenter) {
      body.root.position.copy(physical.positionKm).sub(barycenter).applyMatrix3(rotation).multiplyScalar(binaryScale).add(displayedBarycenter);
    } else if (body.parent && parent) {
      const center = physical.orbitFrame === 'barycenter' ? parent.orbitCenter : parent.root.position;
      projectOrbit(body, body.root.position.copy(physical.relativeKm).applyMatrix3(rotation)).add(center);
    } else {
      body.guidePosition ??= new Vector3();
      projectOrbit(body, body.guidePosition.copy(physical.positionKm).applyMatrix3(rotation));
      body.root.position.copy(body.guidePosition);
      magnifyEncounter(body, objects, frame, rotation);
    }
    body.orbitCenter.copy(body.id === 'pluto' && displayedBarycenter ? displayedBarycenter : body.root.position);
    const north=physical.orientation.north.clone().applyMatrix3(rotation);
    const prime=physical.orientation.prime.clone().applyMatrix3(rotation);
    const minusEast=physical.orientation.east.clone().applyMatrix3(rotation).negate();
    // Three sphere axes: +X zero longitude, +Y north, -Z east. The pole parent
    // stays unspun so rings do not inherit the prime-meridian rotation.
    const node=new Vector3(0,1,0).cross(north).normalize();
    if(node.lengthSq()<.5)node.set(1,0,0);
    body.tilted.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(node,north,node.clone().cross(north)));
    const attitude=new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(prime,north,minusEast));
    body.mesh.quaternion.copy(body.tilted.quaternion).invert().multiply(attitude);
    body.displayOrientation ??= new Quaternion(); body.displayOrientation.copy(attitude);
    if(body.clouds)body.clouds.quaternion.copy(body.mesh.quaternion);
    body.sunDirection ??= new Vector3();
    body.sunDirection.copy(physical.positionKm).negate().normalize().applyMatrix3(rotation);
    body.sunAngularRadius = body.id === 'sun' ? 0 : Math.asin(physicalData.sun.radiusKm / physical.positionKm.length());
    if(guides && body.orbit && body.orbitLine) updateGuide(body, parent, physical, frame, rotation, { visibleOnly });
  }
  return frame;
}

export function syncVisibleOrbitGuides(objects, frame) {
  if (!frame) return;
  let rotation = null;
  for (const body of objects.values()) {
    const line = body.orbitLine;
    if (!body.orbit || !line || !line.visible || !body.physicalAvailable || !body.physical) continue;
    const track = body.orbitTrack;
    if (!body.guideDirty && (!track || track.hasGeometry) && body.guidePhaseEpoch === frame.time.tdbSeconds) continue;
    rotation ??= skyRotation(frame.time.astronomy);
    const parent = objects.get(body.physical.parent);
    updateGuide(body, parent, body.physical, frame, rotation, { visibleOnly: false });
  }
}

function updateGuide(body, parent, physical, frame, rotation, { visibleOnly = false } = {}) {
  const line = body.orbitLine;
  const center = body.parent
    ? (physical.orbitFrame === 'barycenter' ? parent.orbitCenter : parent.root.position)
    : _zero;
  line.position.copy(center);
  line.quaternion.identity();
  line.scale.setScalar(1);

  if (visibleOnly && !line.visible) {
    body.guideDirty = true;
    return;
  }

  if (body.openOrbit) {
    const age = Math.abs(frame.time.tdbSeconds - (body.guideEpoch ?? -Infinity));
    if (age > 21600 || body.guideScale !== body.orbit) {
      const conic = openElements(physical.relativeKm.toArray(), physical.relativeVelocityKmS.toArray(), gmSun, frame.time.tdbSeconds);
      const limit = Math.max(2000 * AU_KM, 1.3 * physical.relativeKm.length());
      const span = Math.acosh((limit / conic.A + 1) / conic.e);
      const arc = Array.from({ length: 301 }, (_, i) => {
        const r = atHyperbolicAnomaly(conic, (i - 150) * span / 150);
        return projectOrbit(body, r.applyMatrix3(rotation));
      });
      line.geometry.setFromPoints(arc);
      line.geometry.computeBoundingSphere();
      body.guideEpoch = frame.time.tdbSeconds;
      body.guideScale = body.orbit;
    }
    body.guidePhaseEpoch = frame.time.tdbSeconds;
    body.guideDirty = false;
    return;
  }
  // Instantaneous osculating ellipse: a guide, not a future ephemeris.
  const r = body.id === 'pluto' ? frame.barycenters.get('pluto') : physical.relativeKm;
  const v = body.id === 'pluto' ? frame.barycenterVelocities.get('pluto') : physical.relativeVelocityKmS;
  const period = TWO_PI * r.length() / Math.max(1e-10, v.length());
  const age = Math.abs(frame.time.tdbSeconds - (body.guideEpoch ?? -Infinity));
  const track = body.orbitTrack;
  const needsRebuild = (!track ? true : !track.hasGeometry) || age >= Math.min(86400, period / 128) || body.guideScale !== body.orbit || !body.guideElements;

  let elements = body.guideElements;
  if (needsRebuild) {
    if (physical.orbitGuide) {
      elements = physical.orbitGuide;
    } else {
      const gm = anchors.anchors.first.elements[body.id]?.gmKm3S2 ?? (body.parent
        ? MassProduct(physicalNames[body.parent]) * AU_KM ** 3 / 86400 ** 2 + (body.id === 'moon' ? MassProduct('Moon') * AU_KM ** 3 / 86400 ** 2 : 0)
        : gmSun);
      elements = orbitalElements(r.toArray(), v.toArray(), gm, frame.time.tdbSeconds);
    }

    if (track) {
      track.updateEllipse(elements, rotation, referencePlaneNormal(body, parent));
    } else {
      const p = _p.fromArray(elements.p), q = _q.fromArray(elements.q);
      const points = Array.from({ length: 256 }, (_, i) => {
        const e = i / 256 * TWO_PI;
        const point = p.clone().multiplyScalar(elements.aKm * (Math.cos(e) - elements.e))
          .addScaledVector(q, elements.aKm * Math.sqrt(1 - elements.e ** 2) * Math.sin(e))
          .applyMatrix3(rotation);
        return projectOrbit(body, point);
      });
      line.geometry.setFromPoints(points);
      line.geometry.computeBoundingSphere();
    }
    body.guideElements = elements;
    body.guideEpoch = frame.time.tdbSeconds;
    body.guideScale = body.orbit;
  }

  if (track && elements) {
    track.updateBodyState(phaseOnEllipse(r, elements), body.root.position, clearanceRadiusFor(body));
  }
  body.guidePhaseEpoch = frame.time.tdbSeconds;
  body.guideDirty = false;
}
