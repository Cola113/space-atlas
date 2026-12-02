import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {marsSolarLongitude, marsPolarFrostEdges} from '../src/mars-seasons.js';
import {createMarsPolarUniforms, updateMarsPolarUniforms, patchMarsPolar} from '../src/mars-polar.js';
import {
  GANYMEDE_SYSTEM_III_SECONDS,
  ganymedeAuroraState,
  ganymedeDipoleBasis,
  ganymedeAuroraAnchor,
  createGanymedeAurora,
} from '../src/ganymede-aurora.js';

test('the solar longitude runs through the seasons in order', () => {
  // L_s advances by roughly 0.5 degrees per day over a 687-day year.
  const start = marsSolarLongitude(new Date('2026-01-01T00:00:00Z'));
  const later = marsSolarLongitude(new Date('2026-03-01T00:00:00Z'));
  const advance = (later - start + 360) % 360;
  assert.ok(advance > 20 && advance < 40, `59 days should advance L_s by about 31 degrees, got ${advance.toFixed(1)}`);
  for (const iso of ['2026-01-01T00:00:00Z', '2027-06-15T00:00:00Z', '2030-11-30T00:00:00Z']) {
    const value = marsSolarLongitude(new Date(iso));
    assert.ok(value >= 0 && value < 360, `${iso}: ${value}`);
  }
});

test('each cap is widest in its own winter, and the south one disappears', () => {
  const northernWinter = marsPolarFrostEdges(270);
  const northernSummer = marsPolarFrostEdges(90);
  assert.ok(Math.abs(northernWinter.northLatitude - 55) < .01, `north edge in winter ${northernWinter.northLatitude}`);
  assert.ok(Math.abs(northernSummer.northLatitude - 80) < .01, `north edge in summer ${northernSummer.northLatitude}`);
  // The north cap never vanishes; the measured remnant is why the winter edge stops at 55N.
  assert.ok(marsPolarFrostEdges(0).northLatitude < 80 && marsPolarFrostEdges(0).northLatitude > 55);
  assert.ok(Math.abs(northernSummer.southLatitude + 55) < .01, `south edge in southern winter ${northernSummer.southLatitude}`);
  assert.ok(Math.abs(northernWinter.southLatitude + 87) < .01, `south edge in southern summer ${northernWinter.southLatitude}`);
  // In southern summer the south cap's CO2 is gone, so its edge is the residual water-ice cap.
  assert.ok(marsPolarFrostEdges(270).southLatitude < -80);
  // Everywhere in the year the two edges stay inside their hemispheres and do not cross.
  for (let ls = 0; ls < 360; ls += 15) {
    const {northLatitude, southLatitude} = marsPolarFrostEdges(ls);
    assert.ok(northLatitude > 40 && northLatitude <= 80, `L_s ${ls}: north ${northLatitude}`);
    assert.ok(southLatitude < -40 && southLatitude >= -87, `L_s ${ls}: south ${southLatitude}`);
  }
});

test('mars-polar uniforms track seasonal dates and patch both Standard and Lambert materials safely', () => {
  const uniforms = createMarsPolarUniforms();
  const sample = updateMarsPolarUniforms(uniforms, new Date('2026-12-02T04:00:00Z'));
  assert.ok(sample && sample.northLatitude >= 55 && sample.northLatitude <= 80);
  assert.ok(sample.southLatitude <= -55 && sample.southLatitude >= -87);
  assert.equal(uniforms.uMarsFrostNorth.value, sample.northLatitude);
  assert.equal(uniforms.uMarsFrostSouth.value, sample.southLatitude);

  for (const material of [new THREE.MeshStandardMaterial(), new THREE.MeshLambertMaterial()]) {
    patchMarsPolar(material, uniforms);
    assert.equal(material.userData.marsPolarPatched, true);
    assert.match(material.customProgramCacheKey(), /mars-polar-v1/);
    material.dispose();
  }
});

test('ganymede 3D aurora rocks on Jupiter System III period and frames an oblique mid-high latitude arc', () => {
  const t0 = Date.UTC(2026, 11, 2, 0, 0, 0);
  const s0 = ganymedeAuroraState(t0);
  const sQuarter = ganymedeAuroraState(t0 + GANYMEDE_SYSTEM_III_SECONDS * 250);
  const sHalf = ganymedeAuroraState(t0 + GANYMEDE_SYSTEM_III_SECONDS * 500);
  const sFull = ganymedeAuroraState(t0 + GANYMEDE_SYSTEM_III_SECONDS * 1000);
  assert.ok(Math.abs(sFull.rockRad - s0.rockRad) < 1e-6, 'full System III cycle returns to same rock angle');
  const basis0 = ganymedeDipoleBasis(s0);
  const basisQuarter = ganymedeDipoleBasis(sQuarter);
  const basisHalf = ganymedeDipoleBasis(sHalf);
  assert.ok(basis0.axis.angleTo(basisQuarter.axis) > 0.02, 'quarter System III period rocks the tilted dipole');
  assert.ok(basis0.axis.angleTo(basisHalf.axis) > 0.02, 'half System III period rocks to opposite phase');

  const basis = basis0;
  assert.ok(Math.abs(basis.axis.length() - 1) < 1e-10);
  assert.ok(Math.abs(basis.axis.dot(basis.tangentA)) < 1e-10);
  assert.ok(Math.abs(basis.axis.dot(basis.tangentB)) < 1e-10);

  const anchor = ganymedeAuroraAnchor(t0, new THREE.Vector3(1, 0, 0));
  assert.ok(anchor.point.length() > 1.01 && anchor.point.length() < 1.08, 'anchor floats at curtain altitude');
  const latDeg = Math.asin(anchor.point.clone().normalize().dot(basis.axis)) * 180 / Math.PI;
  assert.ok(latDeg > 35 && latDeg < 58, `anchor sits on mid-high latitude oval (${latDeg.toFixed(1)}°)`);
  assert.ok(Math.abs(anchor.viewDirection.length() - 1) < 1e-10);

  const aurora = createGanymedeAurora({ activityTime: { value: 0 }, activityEvent: { value: 0 } });
  assert.equal(aurora.group.children.length, 2);
  aurora.update(t0, true);
  assert.equal(aurora.uniforms.uAuroraEnabled.value, 1);
  aurora.update(t0, false);
  assert.equal(aurora.uniforms.uAuroraEnabled.value, 0);
});
