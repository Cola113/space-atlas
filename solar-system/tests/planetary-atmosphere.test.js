import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import { bodyModels } from '../src/body-models.js';
import { patchEarthNightMaterial } from '../src/earth-night.js';
import { bindTitanGlint } from '../src/titan-glint.js';
import {
  PLANETARY_ATMOSPHERE_PROFILES,
  hasPlanetaryAtmosphere,
  createPlanetaryAtmosphereShell,
  createSurfaceAerialUniforms,
  patchPlanetarySurfaceAtmosphere,
} from '../src/planetary-atmosphere.js';
import { titanAtmosphereGLSL } from '../src/surface/titan-atmosphere.js';
import { venusAtmosphereGLSL } from '../src/surface/venus-atmosphere.js';
import { cryoAtmosphereGLSL } from '../src/surface/cryo-atmosphere.js';
import { earthAtmosphereGLSL } from '../src/surface/earth-atmosphere.js';
import { surfaceLight } from '../src/surface/SurfaceSky.js';
import { landingSites } from '../src/surface/geometry.js';

const EXPECTED_WORLDS = ['earth', 'venus', 'titan', 'pluto', 'triton', 'jupiter', 'saturn', 'uranus', 'neptune'];

test('planetary atmosphere catalog covers every atmospheric world and respects measured oblateness', () => {
  for (const id of EXPECTED_WORLDS) {
    assert.equal(hasPlanetaryAtmosphere(id), true, `missing profile for ${id}`);
    const profile = PLANETARY_ATMOSPHERE_PROFILES[id];
    assert.ok(profile.outerRadius > 1.02 && profile.outerRadius < 1.11, `${id} outerRadius out of range`);

    const shell = createPlanetaryAtmosphereShell({ bodyId: id });
    assert.equal(shell.mesh.name, `${id}-atmosphere-limb`);
    assert.equal(shell.mesh.raycast(), undefined, `${id} limb shell must be non-raycastable`);
    assert.equal(shell.material.side, THREE.BackSide);
    assert.equal(shell.material.blending, THREE.AdditiveBlending);
    assert.equal(shell.material.depthWrite, false);
    assert.equal(shell.material.depthTest, true);
    assert.ok(shell.material.vertexShader.includes('#include <project_vertex>'));
    assert.ok(shell.material.fragmentShader.includes('#include <logdepthbuf_fragment>'));

    shell.mesh.geometry.computeBoundingBox();
    const b = shell.mesh.geometry.boundingBox;
    const polarRatio = (b.max.y - b.min.y) / (b.max.x - b.min.x);
    const expectedRatio = bodyModels[id]?.shape?.[1] ?? 1.0;
    assert.ok(
      Math.abs(polarRatio - expectedRatio) < 0.002,
      `${id} limb shell polar ratio ${polarRatio.toFixed(5)} does not match ${expectedRatio}`,
    );
    shell.mesh.geometry.dispose();
    shell.material.dispose();
  }

  for (const airless of ['mercury', 'moon', 'ceres', 'europa', 'charon', 'mars']) {
    assert.equal(hasPlanetaryAtmosphere(airless), false, `${airless} should not use generic planetary atmosphere profile`);
  }

  // Distinct physical optical signatures per world:
  // 1. Earth: crimson-copper backlit lunar eclipse ring (R >> B).
  const earth = PLANETARY_ATMOSPHERE_PROFILES.earth;
  assert.ok(earth.eclipseRingStrength > 1.2 && earth.eclipseRingColor[0] > earth.eclipseRingColor[2] * 5);
  // 2. Titan: Cassini detached blue upper haze hovering above golden lower tholin haze.
  const titan = PLANETARY_ATMOSPHERE_PROFILES.titan;
  assert.ok(titan.detachedStrength > 1.0 && titan.detachedAlt > 0.035);
  assert.ok(titan.detachedColor[2] > titan.detachedColor[0] * 3);
  assert.ok(titan.lowerColor[0] > titan.lowerColor[2] * 4);
  // 3. Pluto: taller icy-blue stratified haze than Triton's sparser nitrogen haze.
  const pluto = PLANETARY_ATMOSPHERE_PROFILES.pluto;
  const triton = PLANETARY_ATMOSPHERE_PROFILES.triton;
  assert.ok(pluto.outerRadius > triton.outerRadius && pluto.strataAmp > triton.strataAmp);
  // 4. Saturn limb clears the D-ring inner edge (~1.110 R_Saturn) with margin.
  assert.ok(PLANETARY_ATMOSPHERE_PROFILES.saturn.outerRadius < 1.08);
});

test('orbital limb shell onBeforeRender maps world camera and sun into local body frame accurately', () => {
  const sunWorld = new THREE.Vector3(0, 1, 0);
  const shell = createPlanetaryAtmosphereShell({ bodyId: 'earth', sunWorld });
  const parent = new THREE.Group();
  parent.position.set(12, -4, 7);
  parent.rotation.z = Math.PI / 2;
  parent.scale.setScalar(2.5);
  parent.add(shell.mesh);
  parent.updateMatrixWorld(true);

  const camera = { position: new THREE.Vector3(12, -4, 17) };
  shell.mesh.onBeforeRender(null, null, camera);

  // Camera offset is (0, 0, +10) in world -> scaled by 1/2.5 along unaffected Z -> (0, 0, 4).
  assert.ok(shell.uniforms.uAtmoCamLocal.value.distanceTo(new THREE.Vector3(0, 0, 4)) < 1e-6);
  // World +Y rotated by -90 deg around Z becomes local +X.
  assert.ok(shell.uniforms.uAtmoSunLocal.value.distanceTo(new THREE.Vector3(1, 0, 0)) < 1e-6);
  shell.mesh.geometry.dispose();
  shell.material.dispose();
});

test('surface aerial perspective chains cleanly with Earth night lights and Titan specular lake glint', () => {
  // Earth: Standard & Lambert + patchEarthNightMaterial
  for (const material of [new THREE.MeshStandardMaterial({ map: new THREE.Texture() }), new THREE.MeshLambertMaterial({ map: new THREE.Texture() })]) {
    patchEarthNightMaterial(material, new THREE.Texture());
    const aerial = createSurfaceAerialUniforms('earth');
    patchPlanetarySurfaceAtmosphere(material, aerial, 'earth');
    const shader = {
      uniforms: {},
      vertexShader: '#include <common>\n#include <begin_vertex>\n#include <project_vertex>',
      fragmentShader: '#include <common>\n#include <emissivemap_fragment>\n#include <lights_fragment_end>',
    };
    material.onBeforeCompile(shader, {});
    assert.ok(shader.fragmentShader.includes('earthNightLights('));
    assert.ok(shader.fragmentShader.includes('uSurfAtmoSunLocal'));
    assert.ok(shader.fragmentShader.includes('uSurfAtmoTwilightColor'));
    assert.equal(shader.uniforms.uSurfAtmoSunLocal, aerial.uSurfAtmoSunLocal);
    material.dispose();
  }

  // Titan: patchPlanetarySurfaceAtmosphere followed by bindTitanGlint (#include <opaque_fragment>)
  const titanMat = new THREE.MeshStandardMaterial({ map: new THREE.Texture() });
  const titanAerial = createSurfaceAerialUniforms('titan');
  patchPlanetarySurfaceAtmosphere(titanMat, titanAerial, 'titan');
  bindTitanGlint(titanMat, new THREE.Texture(), new THREE.Vector3(1, 0, 0));
  const titanShader = {
    uniforms: {},
    vertexShader: '#include <common>\n#include <begin_vertex>\n#include <project_vertex>\n#include <worldpos_vertex>',
    fragmentShader: '#include <common>\n#include <map_fragment>\n#include <lights_fragment_end>\n#include <opaque_fragment>',
  };
  titanMat.onBeforeCompile(titanShader, {});
  assert.ok(titanShader.fragmentShader.includes('uSurfAtmoSunLocal'));
  assert.ok(titanShader.fragmentShader.includes('texture2D(uTitanLakeMask, titanUv)'));
  titanMat.dispose();
});

test('upgraded Titan, Venus, Pluto, Triton, and Earth surface atmospheres and sky wiring stay consistent', async () => {
  for (const fn of ['titanSkyColour', 'titanLightTint', 'titanHorizonHazeFactor'])
    assert.ok(titanAtmosphereGLSL.includes(fn), `missing ${fn}`);
  for (const fn of ['venusSkyColour', 'venusLightTint', 'venusHorizonHazeFactor'])
    assert.ok(venusAtmosphereGLSL.includes(fn), `missing ${fn}`);
  for (const fn of ['cryoSkyColour', 'cryoHorizonHazeFactor'])
    assert.ok(cryoAtmosphereGLSL.includes(fn), `missing ${fn}`);
  for (const fn of ['earthSkyColour', 'earthLightTint'])
    assert.ok(earthAtmosphereGLSL.includes(fn), `missing ${fn}`);

  // Triton now owns its dedicated atmosphere branch distinct from Pluto.
  assert.equal(landingSites.pluto.atmosphere, 'pluto');
  assert.equal(landingSites.triton.atmosphere, 'triton');

  // Titan and Venus surface twilight smoothly lifts ground illumination above night floor.
  const sunFrameAt = (altDeg) => {
    const rad = THREE.MathUtils.degToRad(altDeg);
    return {
      targets: {
        Sun: { direction: new THREE.Vector3(0, Math.sin(rad), -Math.cos(rad)), distanceKm: 1.5e8 },
      },
    };
  };
  for (const atmo of ['titan', 'venus']) {
    const site = { atmosphere: atmo, nightFloor: 0.025, parent: 'Sun', parentRadiusKm: 695700 };
    const deepNight = surfaceLight(sunFrameAt(-25), site, 25);
    const twilight = surfaceLight(sunFrameAt(-4), site, 25);
    const noon = surfaceLight(sunFrameAt(35), site, 25);
    assert.ok(Math.abs(deepNight.brightness - 0.025) < 1e-6, `${atmo} deep night should sit at nightFloor`);
    assert.ok(twilight.brightness > deepNight.brightness + 0.03, `${atmo} twilight should lift ground gently`);
    assert.ok(noon.brightness > twilight.brightness * 4, `${atmo} noon should dominate twilight`);
  }

  // Verify SurfaceSky keeps opaque Titan/Venus skies free of star bleed and shares orbital limb shells.
  const skySrc = await readFile(new URL('../src/surface/SurfaceSky.js', import.meta.url), 'utf8');
  assert.ok(skySrc.includes('createPlanetaryAtmosphereShell('));
  assert.ok(skySrc.includes("if(site.atmosphere==='titan'||site.atmosphere==='venus')stars.material.uniforms.exposure.value=0;"));
  assert.ok(skySrc.includes("['earth','mars','pluto','triton'].includes(site.atmosphere)?THREE.AdditiveBlending:THREE.NormalBlending"));
});
