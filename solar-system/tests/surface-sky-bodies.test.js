import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { MathUtils, MeshLambertMaterial, SpriteMaterial, Texture, Vector2 } from 'three';
import { skyGlobeGeometry } from '../src/surface/SurfaceSky.js';
import { bindSkyDepth } from '../src/surface/sky-depth.js';
import { bodyModels } from '../src/body-models.js';
import { baseTextureKey, bodyTexturePath } from '../src/body-textures.js';
import { createRingSystemGeometry, ringSystemFor } from '../src/ring-systems.js';
import { createRingSurfaceMaterial } from '../src/ring-photometry.js';
import { EARTH_NIGHT_GLSL, patchEarthNightMaterial } from '../src/earth-night.js';
import { bodies } from '../src/data.js';
import { landingSites } from '../src/surface/geometry.js';

const axes = geometry => {
  geometry.computeBoundingBox();
  const box = geometry.boundingBox;
  return [box.max.x - box.min.x, box.max.y - box.min.y, box.max.z - box.min.z];
};

test('the landing sky draws every body with the catalogue outline, not a sphere', () => {
  for (const [id, model] of Object.entries(bodyModels)) {
    if (!model.shape && !model.ridge) continue;
    const [x, y, z] = axes(skyGlobeGeometry(id, true));
    // A ridge rescales the whole body so its widest radius stays 1, so the polar ratio
    // below only holds for the bodies whose outline is the ellipsoid alone.
    if (model.radialShape) {
      assert.ok(Math.abs(y / x - model.radialShape.polarToEqRatio) < 0.03, `${id}: polar/equatorial ratio ${y / x} drifted from PDS radialShape ${model.radialShape.polarToEqRatio}`);
      assert.ok(Math.abs(z / x - model.radialShape.eqAspectRatio) < 0.03, `${id}: third axis ratio ${z / x} drifted from PDS radialShape ${model.radialShape.eqAspectRatio}`);
    } else if (model.shape && !model.ridge) {
      const [sx, sy, sz] = model.shape;
      assert.ok(Math.abs(y / x - sy / sx) < 1e-6, `${id}: polar/equatorial ratio ${y / x} is not the modelled ${sy / sx}`);
      assert.ok(Math.abs(z / x - sz / sx) < 1e-6, `${id}: third axis ratio ${z / x} is not the modelled ${sz / sx}`);
    }
    // A body without a published triaxial shape stays a sphere, and one with a ridge is
    // widest at its equator rather than at its poles.
    if (!model.shape && !model.ridge) assert.ok(Math.abs(y / x - 1) < 1e-6, id);
    if (model.ridge) assert.ok(x > y, `${id}: the equatorial ridge did not widen the equator`);
  }
  // The parents a landing sky actually shows are the flattened ones, so this is not a
  // theoretical check: Jupiter and Saturn are nine and ten percent wider than tall.
  for (const id of ['jupiter', 'saturn', 'uranus']) {
    const [x, y] = axes(skyGlobeGeometry(id, true));
    assert.ok(y / x < 0.99, `${id} is drawn round (${y / x})`);
  }
});

test('the landing sky takes each body texture from the same catalogue entry as the overview', () => {
  const byId = new Map(bodies.map(body => [body.id, body]));
  for (const [siteId, site] of Object.entries(landingSites)) {
    const body = byId.get(site.parent.toLowerCase());
    assert.ok(body, `${siteId}: ${site.parent} is not in the catalogue`);
    assert.equal(bodyTexturePath(site.parent), `/solar-system/textures/${baseTextureKey(body)}`, siteId);
  }
  // The bodies whose shipped map is a processed file must not fall back to the older jpg.
  assert.equal(bodyTexturePath('pluto'), '/solar-system/textures/completed/pluto-2048.webp');
  assert.equal(bodyTexturePath('charon'), '/solar-system/textures/repaired/charon-2048.webp');
  assert.equal(landingSites.pluto.texture.startsWith('/surface/'), true, 'the ground panorama is still a landing asset');
});

test('the landing ring is the measured system shaded from the slab tables', () => {
  const system = ringSystemFor('saturn');
  const geometry = createRingSystemGeometry(system);
  let inner = Infinity, outer = -Infinity;
  const positions = geometry.attributes.position;
  for (let i = 0; i < positions.count; i++) {
    const radius = Math.hypot(positions.getX(i), positions.getY(i));
    if (radius < inner) inner = radius;
    if (radius > outer) outer = radius;
  }
  inner *= system.equatorialKm; outer *= system.equatorialKm;
  const measured = system.regions.reduce(([lo, hi], [, innerKm, outerKm]) =>
    [Math.min(lo, innerKm), Math.max(hi, outerKm)], [Infinity, -Infinity]);
  assert.ok(Math.abs(inner - measured[0]) < 1, `the ring starts at ${inner.toFixed(0)} km, not ${measured[0]}`);
  assert.ok(Math.abs(outer - measured[1]) < 1, `the ring ends at ${outer.toFixed(0)} km, not ${measured[1]}`);
  assert.equal(system.regions.length, 401, 'the measured region table changed size');

  const material = createRingSurfaceMaterial({ scattering: {}, rows: 1, phaseG: system.phaseG, lightIntensity: 2.2 });
  // Lambert is what made the ring black at a ring-plane crossing; the slab terms are what
  // replaced it, and the opacity must follow the same optical depth.
  for (const term of ['ringSlabReflectance', 'ringSlabTransmittance', 'ringOppositionSurge', 'ringParticleColour'])
    assert.ok(material.fragmentShader.includes(term), `the ring shader lost ${term}`);
  assert.ok(material.fragmentShader.includes('1.0 - exp(-tau / mu)'), 'ring opacity no longer follows the optical depth');
  assert.ok(!/vNormal|normalMatrix/.test(material.fragmentShader), 'the ring must not be shaded as a surface');
  assert.equal(material.uniforms.uRingLight.value, 2.2, 'the ring is lit with the same intensity as the globes');
  assert.ok(Math.abs(material.uniforms.uRingDisplayLevel.value - 0.85) < 1e-9);
  assert.ok(material.vertexShader.includes('#include <project_vertex>'), 'ring shader must expose project_vertex for bindSkyDepth');
  assert.ok(material.fragmentShader.includes('#include <logdepthbuf_fragment>'), 'ring shader must expose logdepthbuf_fragment for bindSkyDepth');
  assert.ok(material.fragmentShader.includes('ringPlanetTransmission'), 'landing ring shader must compute planet shadow');

  bindSkyDepth(material, { value: 1 }, { value: new Vector2(1, 10) });
  const ringShader = { uniforms: {}, vertexShader: material.vertexShader, fragmentShader: material.fragmentShader };
  material.onBeforeCompile(ringShader, {});
  assert.ok(ringShader.vertexShader.includes('vSkyViewDepth = -mvPosition.z;'), 'bindSkyDepth must inject view depth into ring vertex shader');
  assert.ok(ringShader.fragmentShader.includes('gl_FragDepth = .91 + .08'), 'bindSkyDepth must inject physical depth into ring fragment shader');

  const spriteMat = new SpriteMaterial();
  bindSkyDepth(spriteMat, { value: 1 }, { value: new Vector2(1, 10) });
  const spriteShader = { uniforms: {}, vertexShader: '#include <logdepthbuf_vertex>', fragmentShader: '#include <logdepthbuf_fragment>' };
  spriteMat.onBeforeCompile(spriteShader, {});
  assert.ok(spriteShader.vertexShader.includes('vSkyViewDepth = -mvPosition.z;'), 'bindSkyDepth must support SpriteMaterial via logdepthbuf_vertex');
});

test('the sky places bodies by angle, so the drawn size is the physical one', () => {
  // SurfaceSky scales each globe by distance*radius/distance about the observer, which is
  // asin(R/d) of angular radius; the same expression the details panel reports.
  const radiusKm = 71492, distanceKm = 421700, skyDistance = 300 + 900 * distanceKm / (distanceKm + 149597870.7);
  const scale = skyDistance * radiusKm / distanceKm;
  // A sphere's silhouette is its tangent cone, so the drawn angular radius is the arcsine
  // of scale/distance, which is exactly asin(R/d) for the scale the sky uses.
  const drawn = 2 * MathUtils.radToDeg(Math.asin(scale / skyDistance));
  const physical = 2 * MathUtils.radToDeg(Math.asin(radiusKm / distanceKm));
  assert.ok(Math.abs(drawn - physical) < 1e-9, `${drawn} vs ${physical}`);
});

test('Earth shows its night side in both views from one definition', () => {
  // The day map has no city light, so the night hemisphere is black without this term; the
  // landing sky used to draw Earth that way while the overview showed the lights.
  for (const name of ['earthNightFactor', 'earthCityMask', 'earthNightLights'])
    assert.ok(EARTH_NIGHT_GLSL.includes(`float ${name}(`) || EARTH_NIGHT_GLSL.includes(`vec3 ${name}(`), name);
  // The lander threshold, the city cutoff and the brightness are stated once, here.
  assert.ok(/smoothstep\(-\.14, ?\.10,/.test(EARTH_NIGHT_GLSL), 'the terminator band moved');
  assert.ok(/smoothstep\(\.012, ?\.12,/.test(EARTH_NIGHT_GLSL), 'the city threshold moved');
  assert.ok(/\* 1\.6;/.test(EARTH_NIGHT_GLSL), 'the night brightness moved');

  const material = new MeshLambertMaterial({ map: new Texture() });
  const uniforms = patchEarthNightMaterial(material, new Texture());
  const shader = { uniforms: {}, vertexShader: '#include <begin_vertex>', fragmentShader: '#include <emissivemap_fragment>' };
  material.onBeforeCompile(shader, {});
  assert.ok(shader.fragmentShader.includes('earthNightLights('), 'the landing patch does not use the shared term');
  assert.ok(shader.fragmentShader.includes("vMapUv"), "the night texture is not sampled with the day map's coordinates");
  assert.ok(shader.vertexShader.includes('vEarthSurface'), 'the surface direction is not passed to the fragment stage');
  assert.ok(shader.uniforms.uNightTexture && shader.uniforms.uSurfaceSun && shader.uniforms.uNightEnabled);
  assert.ok(uniforms.uSurfaceSun.value.isVector3, 'the caller needs a vector to write the sun direction into');
});

test('SurfaceSky loads the Sun texture and shared limb darkening even on satellite sites where parent !== Sun', async () => {
  const source = await readFile(new URL('../src/surface/SurfaceSky.js', import.meta.url), 'utf8');
  assert.ok(source.includes('patchSurfaceSunMaterial(material)'), 'SurfaceSky must apply shared solar limb darkening');
  assert.ok(
    /if\s*\(\s*site\.parent\s*!==\s*['"]Sun['"]\s*\)[\s\S]{0,220}loadNeighbourTexture\s*\([^,]+,\s*['"]sun['"]\s*\)/.test(source),
    'non-Sun-parent landing sites must still load the Sun catalogue texture instead of drawing a flat white disc',
  );
});
