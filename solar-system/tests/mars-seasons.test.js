import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {marsSolarLongitude, marsPolarFrostEdges} from '../src/mars-seasons.js';
import {createMarsPolarUniforms, updateMarsPolarUniforms, patchMarsPolar} from '../src/mars-polar.js';
import {
  MARS_DUST_STORM_DURATION,
  MARS_ATMO_OUTER_RADIUS,
  MARS_DUST_CORRIDORS,
  marsAtmosphereSeason,
  marsDustStormOrigin,
  marsDustStormUv,
  marsDustStormAnchor,
  createMarsAtmosphereUniforms,
  updateMarsAtmosphereSeasonUniforms,
  patchMarsSurfaceAtmosphere,
  createMarsAtmosphereShell,
} from '../src/mars-atmosphere.js';
import { marsAtmosphereGLSL } from '../src/surface/mars-atmosphere.js';
import { surfaceLight } from '../src/surface/SurfaceSky.js';
import { bodyModels } from '../src/body-models.js';
import { landmarks } from '../src/landmarks.js';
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

test('mars-atmosphere tracks L_s cloud/dust/polar-hood seasons, chains after mars-polar, and builds oblate limb shell', () => {
  // Aphelion cloud belt peaks near northern summer (~L_s 95), dust season near perihelion (~L_s 255).
  const aphelion = marsAtmosphereSeason(95);
  const perihelion = marsAtmosphereSeason(255);
  assert.ok(aphelion.aphelionCloud > 0.95 && aphelion.aphelionCloud > perihelion.aphelionCloud);
  assert.ok(perihelion.dustSeason > 0.95 && perihelion.dustSeason > aphelion.dustSeason);
  assert.ok(aphelion.southPolarHood > aphelion.northPolarHood, 'southern winter must enhance south polar hood');
  assert.ok(perihelion.northPolarHood > perihelion.southPolarHood, 'northern winter must enhance north polar hood');

  // Regional dust storm corridors cycle across observed genesis zones and drift smoothly with time.
  assert.equal(MARS_DUST_CORRIDORS.length, 3);
  const origin0 = marsDustStormOrigin(0, 260);
  const origin1 = marsDustStormOrigin(1, 260);
  assert.notEqual(origin0.name, origin1.name);
  const sunlitOrigin = marsDustStormOrigin(0, 260, new THREE.Vector3(-0.3, -0.4, -0.86).normalize());
  assert.ok(sunlitOrigin && sunlitOrigin.uv.length === 2);
  const uv0 = marsDustStormUv(0, origin0);
  const uv1 = marsDustStormUv(MARS_DUST_STORM_DURATION * 0.5, origin0);
  assert.notDeepEqual(uv0, uv1);
  assert.ok(uv1[1] >= 0.14 && uv1[1] <= 0.82);

  // Dynamic dust storm landmark exists and anchors above Mars's measured oblate shape.
  const dustLandmark = landmarks.mars.find((f) => f.id === 'mars-dust-storm');
  assert.ok(dustLandmark && dustLandmark.dynamic === 'mars-dust-storm');
  const anchor = marsDustStormAnchor(uv0, { shape: bodyModels.mars.shape });
  assert.ok(anchor.point.length() > 1.01 && anchor.point.length() < 1.04);
  assert.ok(Math.abs(anchor.viewDirection.length() - 1) < 1e-10);

  // Surface atmosphere patch must chain cleanly AFTER mars-polar on both Standard (overview) and Lambert (Phobos sky).
  const polarUniforms = createMarsPolarUniforms();
  const atmoUniforms = createMarsAtmosphereUniforms();
  const season = updateMarsAtmosphereSeasonUniforms(atmoUniforms, new Date('2026-06-15T06:51:00Z'));
  assert.ok(season && season.solarLongitude > 290 && season.solarLongitude < 315);
  assert.equal(atmoUniforms.uMarsDustSeason.value, season.dustSeason);

  for (const material of [new THREE.MeshStandardMaterial(), new THREE.MeshLambertMaterial()]) {
    patchMarsPolar(material, polarUniforms);
    patchMarsSurfaceAtmosphere(material, atmoUniforms);
    assert.match(material.customProgramCacheKey(), /mars-polar-v1.*mars-surface-atmo-v1/);
    const mockShader = {
      uniforms: {},
      vertexShader: '#include <common>\n#include <begin_vertex>\n#include <project_vertex>',
      fragmentShader: '#include <common>\n#include <map_fragment>\n#include <lights_fragment_end>',
    };
    material.onBeforeCompile(mockShader, null);
    assert.ok(mockShader.fragmentShader.includes('evaluateMarsPolar('));
    assert.ok(mockShader.fragmentShader.includes('evaluateMarsWeather('));
    assert.ok(mockShader.fragmentShader.includes('coolTwilightCol'));
    assert.equal(mockShader.uniforms.uMarsAtmoSunLocal, atmoUniforms.uMarsAtmoSunLocal);
    material.dispose();
  }

  // Oblate limb shell matches Mars PCK00011 flattening, is BackSide/Additive, and is non-raycastable.
  const shell = createMarsAtmosphereShell({ uniforms: atmoUniforms });
  assert.equal(shell.mesh.raycast(), undefined);
  assert.equal(shell.material.side, THREE.BackSide);
  assert.equal(shell.material.blending, THREE.AdditiveBlending);
  shell.mesh.geometry.computeBoundingBox();
  const box = shell.mesh.geometry.boundingBox;
  const rx = (box.max.x - box.min.x) / 2;
  const ry = (box.max.y - box.min.y) / 2;
  assert.ok(Math.abs(rx - MARS_ATMO_OUTER_RADIUS) < 1e-4);
  assert.ok(Math.abs(ry / rx - bodyModels.mars.shape[1]) < 1e-5, `limb shell flattening ${ry / rx} must match Mars ${bodyModels.mars.shape[1]}`);
  shell.mesh.geometry.dispose();
  shell.material.dispose();
});

test('Martian surface atmosphere exports blue-twilight GLSL and sustains smooth twilight brightness below 0 deg', () => {
  for (const symbol of ['marsSkyColour(', 'marsLightTint(', 'marsHorizonHazeFactor(', 'marsCirrusSample(']) {
    assert.ok(marsAtmosphereGLSL.includes(symbol), `missing GLSL symbol ${symbol}`);
  }
  const makeFrame = (altDeg) => {
    const rad = THREE.MathUtils.degToRad(altDeg);
    return {
      targets: {
        Sun: { direction: new THREE.Vector3(Math.cos(rad), Math.sin(rad), 0), distanceKm: 2.28e8 },
      },
    };
  };
  const marsSite = { atmosphere: 'mars', nightFloor: 0.025, parent: 'Sun', parentRadiusKm: 695700 };
  const deepNight = surfaceLight(makeFrame(-18), marsSite, 25);
  const twilight = surfaceLight(makeFrame(-4), marsSite, 25);
  const sunrise = surfaceLight(makeFrame(1.86), marsSite, 25);
  assert.ok(twilight.brightness > deepNight.brightness + 0.02, 'Mars must retain dusty twilight glow at -4 deg');
  assert.ok(sunrise.brightness > twilight.brightness, 'sunrise brightness must exceed twilight');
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
