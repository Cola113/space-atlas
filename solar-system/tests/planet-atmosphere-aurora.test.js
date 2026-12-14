import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { localPhysics } from './physical-fixture.js';
import { uvDirection } from '../src/feature-anchors.js';
import { landmarks, landmarkFrame } from '../src/landmarks.js';
import { bodyModels } from '../src/body-models.js';
import { existsSync, statSync } from 'node:fs';
import { JUPITER_POLES } from '../src/jupiter-poles.js';
import {
  JUPITER_GRS_UV,
  JUPITER_NORTH_CYCLONE_COUNT,
  JUPITER_SOUTH_CYCLONE_COUNT,
  JUPITER_POLAR_MAP_URLS,
  createJupiterWeatherUniforms,
  patchJupiterWeather,
} from '../src/jupiter-weather.js';
import {
  EARTH_MAG_POLE_LAT_DEG,
  EARTH_MAG_POLE_LON_DEG,
  earthGeomagneticBasis,
  earthMagneticMidnightAzimuth,
  earthAuroraAnchor,
  createEarthAurora,
} from '../src/earth-aurora.js';
import {
  SATURN_POLAR_MAP_URLS,
  saturnNorthSeasonMix,
  createSaturnWeatherUniforms,
  patchSaturnWeather,
} from '../src/saturn-weather.js';
import {
  URANUS_STORM_DURATION,
  uranusStormOrigin,
  uranusStormUv,
  uranusPolarHoodSeason,
  createUranusWeatherUniforms,
  patchUranusWeather,
} from '../src/uranus-weather.js';

test('Jupiter weather module patches Standard and Lambert materials and preserves moon-transit lighting hook', () => {
  const uniforms = createJupiterWeatherUniforms();
  assert.equal(JUPITER_NORTH_CYCLONE_COUNT, 8);
  assert.equal(JUPITER_SOUTH_CYCLONE_COUNT, 5);
  assert.deepEqual(JUPITER_GRS_UV, [0.366, 0.383]);
  assert.equal(uniforms.uJupiterLightningEnabled.value, 1);
  assert.equal(uniforms.uJupiterNorthPoleReady.value, 0);
  assert.equal(uniforms.uJupiterSouthPoleReady.value, 0);
  for (const rel of Object.values(JUPITER_POLAR_MAP_URLS)) {
    const fileUrl = new URL(`../../public${rel}`, import.meta.url);
    assert.ok(existsSync(fileUrl), `missing Jupiter polar map asset ${rel}`);
    assert.ok(statSync(fileUrl).size > 20000, `Jupiter polar map ${rel} is unexpectedly tiny`);
  }

  for (const material of [new THREE.MeshStandardMaterial(), new THREE.MeshLambertMaterial()]) {
    patchJupiterWeather(material, uniforms);
    assert.match(material.customProgramCacheKey(), /jupiter-weather-v2/);
    const mockShader = {
      uniforms: {},
      vertexShader: '#include <common>\n#include <begin_vertex>',
      fragmentShader: '#include <common>\n#include <map_fragment>\n#include <lights_fragment_begin>\n#include <emissivemap_fragment>',
    };
    material.onBeforeCompile(mockShader, null);
    assert.ok(mockShader.fragmentShader.includes('jupiterAtmosphere(map, vMapUv)'));
    assert.ok(mockShader.fragmentShader.includes('jupiterNightLightning(vJupiterLocalPos)'));
    // One sharp sample per core. A second ambient sample is confined to
    // the shoulder, never two displaced copies of the entire polar disc.
    const glsl = mockShader.fragmentShader;
    assert.equal(glsl.match(/jupCloudDeck\(uJupiterNorthPoleMap/g)?.length, 1);
    assert.equal(glsl.match(/jupCloudDeck\(uJupiterSouthPoleMap/g)?.length, 1);
    assert.equal(glsl.match(/jupCell\(field, p,/g)?.length, 15);
    assert.doesNotMatch(glsl, /polarSpin/);
    assert.match(glsl, /if \(weight > 0\.0 && weight < 1\.0\) \{\s*vec3 outside = textureGrad\(photo, ambient/);
    // Must leave lights_fragment_begin intact so moonTransitDirectLighting composes cleanly.
    assert.ok(mockShader.fragmentShader.includes('#include <lights_fragment_begin>'));
    assert.equal(mockShader.uniforms.uJupiterSunLocal, uniforms.uJupiterSunLocal);
    material.dispose();
  }

  // Verify Jupiter polar cyclone landmarks exist and anchor directly to the measured oblate poles.
  const north = landmarks.jupiter.find((f) => f.id === 'north-polar-cyclones');
  const south = landmarks.jupiter.find((f) => f.id === 'south-polar-cyclones');
  assert.ok(north && south, 'Jupiter must declare north and south polar cyclone landmarks');

  const root = new THREE.Object3D();
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(), new THREE.MeshBasicMaterial());
  root.add(mesh);
  const body = { id: 'jupiter', root, mesh, shape: bodyModels.jupiter.shape };
  const fN = landmarkFrame(north, body);
  const fS = landmarkFrame(south, body);
  assert.ok(fN.direction.y > 0.999, 'north polar cyclone landmark must aim straight along +Y pole');
  assert.ok(fS.direction.y < -0.999, 'south polar cyclone landmark must aim straight along -Y pole');
});

test('JunoCam eye fits stay separate, in the cap, and in the correct hemisphere', () => {
  for (const [side, {size, cells, extentDeg, innerDeg}] of Object.entries(JUPITER_POLES)) {
    const scale = extentDeg * 2 / size;
    assert.equal(new Set(cells.map(cell=>cell[3])).size, cells.length);
    const [cx,cy] = cells[0];
    const polarOffset = Math.hypot(cx-size/2,cy-size/2)*scale;
    if (side === 'south') assert.ok(polarOffset > 1 && polarOffset < 2.5);
    else assert.ok(polarOffset < .2);
    for (const [i,[x,y,r,rate,aspect,density]] of cells.entries()) {
      const d = Math.hypot(x-size/2,y-size/2)*scale;
      assert.ok(d < innerDeg && d + 1.1*r*scale < extentDeg);
      assert.ok(rate > 0 && aspect > 0 && density > 0);
      for (const [xx,yy,rr] of cells.slice(i+1)) {
        assert.ok(Math.hypot(x-xx,y-yy) > .70*(r+rr), side+' cores overlap');
      }
    }
  }
});

test('Earth 3D aurora aligns strictly to IGRF-14 geomagnetic dipole and shifts toward magnetic midnight', () => {
  const basis = earthGeomagneticBasis();
  assert.ok(Math.abs(basis.axis.length() - 1) < 1e-12);
  assert.ok(Math.abs(basis.axis.dot(basis.tangentA)) < 1e-12);
  assert.ok(Math.abs(basis.axis.dot(basis.tangentB)) < 1e-12);

  // Confirm dipole axis matches Earth's geographic(lat, lon) -> uvDirection convention exactly.
  const u = THREE.MathUtils.euclideanModulo(EARTH_MAG_POLE_LON_DEG + 180, 360) / 360;
  const v = (EARTH_MAG_POLE_LAT_DEG + 90) / 180;
  const expectedDir = uvDirection([u, v]).normalize();
  assert.ok(
    basis.axis.distanceTo(expectedDir) < 1e-10,
    `IGRF dipole axis ${basis.axis.toArray()} must match uvDirection ${expectedDir.toArray()}`,
  );

  // Opposite Sun vectors must flip magnetic midnight azimuth by PI radians.
  const sunA = new THREE.Vector3(1, 0.1, 0.2).normalize();
  const sunB = sunA.clone().negate();
  const azA = earthMagneticMidnightAzimuth(sunA);
  const azB = earthMagneticMidnightAzimuth(sunB);
  const delta = Math.abs(Math.atan2(Math.sin(azB - azA), Math.cos(azB - azA)));
  assert.ok(Math.abs(delta - Math.PI) < 1e-10, 'opposite Sun vectors must invert magnetic midnight by PI');

  // Anchor must land on Earth's dark night hemisphere at auroral oval magnetic latitude (~63-72 deg).
  const anchor = earthAuroraAnchor(sunA, 0.4);
  const anchorDir = anchor.point.clone().normalize();
  assert.ok(anchorDir.dot(sunA) < 0.05, 'Earth aurora landmark anchor must frame the dark/twilight night arc');
  const magLatDeg = Math.abs(Math.asin(anchorDir.dot(basis.axis)) * 180 / Math.PI);
  assert.ok(magLatDeg >= 61 && magLatDeg <= 72, `aurora anchor magnetic latitude (${magLatDeg.toFixed(1)}°) out of range`);
  assert.ok(anchor.point.length() > 1.015 && anchor.point.length() < 1.08);

  const aurora = createEarthAurora({ activityTime: { value: 0 }, activityEvent: { value: 0 } });
  assert.equal(aurora.group.children.length, 2);
  for (const child of aurora.group.children) {
    assert.equal(child.raycast(), undefined, 'aurora meshes must be non-raycastable');
  }
  aurora.update({ sunLocal: sunA, enabled: true });
  assert.equal(aurora.uniforms.uAuroraEnabled.value, 1);
  assert.ok(Math.abs(aurora.uniforms.uMidnightAz.value - azA) < 1e-10);
  aurora.update({ enabled: false });
  assert.equal(aurora.uniforms.uAuroraEnabled.value, 0);
});

test('Uranus seasonal polar hood tracks real physical subsolar latitude across Voyager 2, equinox, and 2026-2030 epochs', () => {
  const physics = localPhysics();
  try {
    const subsolarSinFor = (iso) => {
      const f = physics.frame(new Date(iso));
      const u = f.bodies.get('uranus');
      const toSun = u.positionKm.clone().negate().normalize();
      return toSun.dot(u.orientation.north);
    };

    // 1986 Voyager 2 southern summer solstice -> South polar hood dominant.
    const voyagerSeason = uranusPolarHoodSeason(subsolarSinFor('1986-01-24T18:00:00Z'));
    assert.ok(voyagerSeason.southStrength > 0.95 && voyagerSeason.northStrength === 0);
    assert.equal(voyagerSeason.dominantHemisphere, -1);

    // 2007 equinox -> neither summer hood active.
    const equinoxSeason = uranusPolarHoodSeason(subsolarSinFor('2007-12-07T00:00:00Z'));
    assert.equal(equinoxSeason.northStrength, 0);
    assert.equal(equinoxSeason.southStrength, 0);

    // 2026-2030 northern summer approach (HST / JWST bright north polar hood) -> North polar hood dominant.
    const jwstSeason = uranusPolarHoodSeason(subsolarSinFor('2026-12-02T00:00:00Z'));
    assert.ok(jwstSeason.northStrength > 0.95 && jwstSeason.southStrength === 0);
    assert.equal(jwstSeason.dominantHemisphere, 1);
  } finally {
    physics.dispose();
  }

  // Discrete methane storm spawns on sunlit mid-latitude belt and drifts prograde (+u).
  const originN = uranusStormOrigin(1, 0.96);
  const originS = uranusStormOrigin(1, -0.96);
  assert.ok(originN.latDeg > 30 && originN.latDeg < 45);
  assert.ok(originS.latDeg < -30 && originS.latDeg > -45);

  const [u0, v0] = uranusStormUv(0, originN);
  const [u1, v1] = uranusStormUv(URANUS_STORM_DURATION * 0.5, originN);
  const du = ((u1 - u0) % 1 + 1) % 1;
  assert.ok(du > 0.01 && du < 0.2, 'Uranus mid-latitude storm must drift eastward (+u) on prograde jet');
  assert.equal(v0, v1);

  // Shader patch compiles cleanly on both Standard (overview) and Lambert (Miranda sky) materials.
  const uniforms = createUranusWeatherUniforms();
  for (const material of [new THREE.MeshStandardMaterial(), new THREE.MeshLambertMaterial()]) {
    patchUranusWeather(material, uniforms);
    assert.match(material.customProgramCacheKey(), /uranus-weather-v1/);
    const mockShader = {
      uniforms: {},
      vertexShader: '#include <common>\n#include <begin_vertex>',
      fragmentShader: '#include <common>\n#include <map_fragment>',
    };
    material.onBeforeCompile(mockShader, null);
    assert.ok(mockShader.fragmentShader.includes('uranusAtmosphere(map, vMapUv)'));
    assert.equal(mockShader.uniforms.uUranusSunLocal, uniforms.uUranusSunLocal);
    material.dispose();
  }
});

test('Saturn north polar hexagon uses real Cassini PIA21611 maps with seasonal spring-to-summer transition', () => {
  const uniforms = createSaturnWeatherUniforms();
  assert.equal(uniforms.uSaturnNorthSpringReady.value, 0);
  assert.equal(uniforms.uSaturnNorthSummerReady.value, 0);
  for (const rel of Object.values(SATURN_POLAR_MAP_URLS)) {
    const fileUrl = new URL(`../../public${rel}`, import.meta.url);
    assert.ok(existsSync(fileUrl), `missing Saturn polar map asset ${rel}`);
    assert.ok(statSync(fileUrl).size > 20000, `Saturn polar map ${rel} is unexpectedly tiny`);
  }

  // Verify seasonal mix against Cassini PIA21611 dates using live physics ephemeris.
  const physics = localPhysics();
  try {
    const subsolarSinFor = (iso) => {
      const f = physics.frame(new Date(iso));
      const sat = f.bodies.get('saturn');
      const toSun = sat.positionKm.clone().negate().normalize();
      return toSun.dot(sat.orientation.north);
    };
    const spring2013 = saturnNorthSeasonMix(subsolarSinFor('2013-06-25T12:00:00Z'));
    const mid2015 = saturnNorthSeasonMix(subsolarSinFor('2015-06-01T12:00:00Z'));
    const summer2017 = saturnNorthSeasonMix(subsolarSinFor('2017-05-24T12:00:00Z'));
    assert.ok(spring2013 < 0.05, `expected 2013 spring blue state, got ${spring2013}`);
    assert.ok(mid2015 > 0.45 && mid2015 < 0.95, `expected 2015 intermediate transition, got ${mid2015}`);
    assert.ok(summer2017 > 0.98, `expected 2017 summer solstice gold haze state, got ${summer2017}`);
  } finally {
    physics.dispose();
  }

  // Shader patch compiles cleanly on Standard (overview) and Lambert (landing sky) materials.
  for (const material of [new THREE.MeshStandardMaterial(), new THREE.MeshLambertMaterial()]) {
    patchSaturnWeather(material, uniforms);
    assert.match(material.customProgramCacheKey(), /saturn-weather-v2/);
    const mockShader = {
      uniforms: {},
      vertexShader: '#include <common>\n#include <begin_vertex>',
      fragmentShader: '#include <common>\n#include <map_fragment>',
    };
    material.onBeforeCompile(mockShader, null);
    assert.ok(mockShader.fragmentShader.includes('saturnAtmosphere(map,vMapUv)'));
    assert.ok(mockShader.fragmentShader.includes('saturnSamplePolarCap'));
    assert.equal(mockShader.uniforms.uSaturnSunLocal, uniforms.uSaturnSunLocal);
    assert.equal(mockShader.uniforms.uSaturnNorthSpringMap, uniforms.uSaturnNorthSpringMap);
    assert.equal(mockShader.uniforms.uSaturnNorthSummerMap, uniforms.uSaturnNorthSummerMap);
    material.dispose();
  }
});
