import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { Matrix3, Vector3 } from 'three';
import { Vector, Ecliptic, MakeTime } from 'astronomy-engine';
import { skyRotation, equatorialDirection, galacticUv, starAppearance, skyExposure, DISPLAY_LONGITUDE_OFFSET } from '../src/sky-coordinates.js';
import { createStarfield, galaxyPreviewUrl, galaxySources } from '../src/starfield.js';

test('fresh orbit sky can submit just the two stable shaders without changing the sky or awaiting compilation', () => {
  const submitted = [];
  let parallel = false;
  const renderer = {
    getPixelRatio: () => 1,
    extensions: { has: name => parallel && name === 'KHR_parallel_shader_compile' },
    compile: (...args) => submitted.push(args),
    compileAsync: () => assert.fail('readiness belongs to the final visible-shader pass'),
  };
  const camera = {}, scene = {};
  const sky = createStarfield(renderer, { autoStart: false });
  const before = sky.snapshot();
  assert.equal(sky.prewarmOrbit(camera, scene), null);
  parallel = true;
  const timing = sky.prewarmOrbit(camera, scene);
  assert.ok(timing.submitMs >= 0);
  assert.equal(submitted.length, 1);
  assert.equal(submitted[0][0], sky.group);
  assert.equal(submitted[0][1], camera);
  assert.equal(submitted[0][2], scene);
  assert.deepEqual(sky.group.children.map(child => child.name), ['Catalogue stars', 'Illustrated Milky Way']);
  assert.deepEqual(sky.snapshot(), before);
  sky.dispose();
  assert.equal(sky.prewarmOrbit(camera, scene), null);
  const surface = createStarfield(renderer, { autoStart: false, surface: true });
  assert.equal(surface.prewarmOrbit(camera, scene), null);
  surface.dispose();
  assert.equal(submitted.length, 1);
});

test('Galactic map tiers respect the second context, compact screens and hardware limits', () => {
  const paths = overrides => galaxySources({ maxTextureSize:8192, height:900, ...overrides })
    .map(url => url.split('-').pop());
  assert.deepEqual(paths({}), ['8k.webp','4k.webp','2k.webp','diffuse.webp']);
  assert.equal(paths({ surface:true })[0], '4k.webp');
  assert.equal(paths({ height:720 })[0], '4k.webp');
  assert.equal(paths({ compact:true })[0], '2k.webp');
  assert.equal(paths({ maxTextureSize:4096 })[0], '4k.webp');
  assert.deepEqual(paths({ maxTextureSize:1024 }), ['diffuse.webp']);
});

test('shipped Galactic tiers match the reviewed 2:1 maps and close across longitude', async () => {
  const base = new URL('../../public/solar-system/sky/', import.meta.url);
  const manifest = JSON.parse(readFileSync(new URL('milky-way.json', base), 'utf8'));
  assert.equal(manifest.model, 'gemini-nano-banana-3');
  assert.equal(manifest.response.sha256, '93a2b2d8738fc1572c3b829ce06afdd2a4ae1d19f7880e30c953a3277a248cd2');
  assert.ok(readFileSync(new URL(manifest.prompt, base), 'utf8').includes('equirectangular'));
  const sources = galaxySources({ maxTextureSize:8192, height:900 });
  assert.deepEqual(sources.slice(0, 3), manifest.outputs.map(item => '/solar-system/sky/' + item.name));
  assert.equal(galaxyPreviewUrl, '/solar-system/sky/' + manifest.preview.name);
  assert.ok(readFileSync(new URL('../index.html', import.meta.url), 'utf8').includes(`href="${galaxyPreviewUrl}"`));
  assert.deepEqual(manifest.outputs.map(item => item.width), [8192,4096,2048]);
  assert.equal(manifest.preview.width, 1024);
  for (const {name, width, height, sha256} of [...manifest.outputs, manifest.preview]) {
    const bytes = readFileSync(new URL(name, base));
    if (width === 1024) assert.ok(bytes.length < 32 * 1024, 'first paint preview budget');
    assert.equal(createHash('sha256').update(bytes).digest('hex'), sha256);
    const {data, info} = await sharp(bytes).raw().toBuffer({resolveWithObject:true});
    assert.equal(height, width / 2);
    assert.deepEqual([info.width, info.height, info.channels], [width, height, 3]);
    let delta = 0;
    for (let y = 0; y < height; ++y) for (let c = 0; c < 3; ++c) {
      const left = y * width * 3 + c;
      delta += Math.abs(data[left] - data[left + (width - 1) * 3]);
    }
    assert.ok(delta / (height * 3) < 3, name);
    if (width === 8192) {
      // Measure small-scale contrast on the same 576 x 256 patches of the
      // diffuse map. A uniform blur would also erase the structure in the lane.
      function localContrast(cx, cy) {
        let sum = 0;
        for (let y = cy - 128; y < cy + 128; ++y) {
          for (let x = cx - 288; x < cx + 288; ++x) {
            const green = (y * width + x) * 3 + 1;
            sum += (data[green] - data[green + 5 * 3]) ** 2;
          }
        }
        return Math.sqrt(sum / (576 * 256));
      }
      assert.ok(localContrast(2621, 2540) < 2, 'faint sky should be smooth');
      assert.ok(localContrast(5253, 1708) < 2, 'compact peaks should be attenuated');
      assert.ok(localContrast(4280, 1737) > 3, 'dark lane structure should remain');
    }
  }
});

test('horizon stars and diffuse sky share the local rotation, exposure and visibility', () => {
  const sky = createStarfield({ getPixelRatio: () => 1.5 }, { autoStart:false, surface:true });
  const rotation = new Matrix3().set(0,1,0, 0,0,1, 1,0,0);
  sky.updateSurface(rotation, 0);
  assert.equal(sky.group.visible, false);
  sky.updateSurface(rotation, 1.25);
  assert.equal(sky.group.visible, true);
  for (const {material} of sky.group.children) {
    assert.deepEqual(material.uniforms.uSkyRotation.value.toArray(), rotation.toArray());
    assert.equal(material.uniforms.uExposure.value, 1.25);
    assert.equal(material.depthWrite, false);
  }
  assert.equal(sky.snapshot().count, 96);
  sky.dispose();
});

test('catalogue directions use the same dated ecliptic orientation as the planets, without mirroring', () => {
  for (const iso of ['2000-01-01T12:00:00Z', '2026-09-09T00:00:00Z', '2100-06-21T00:00:00Z']) {
    const date = new Date(iso), rotation = skyRotation(date);
    assert.ok(Math.abs(rotation.determinant() - 1) < 1e-12);
    for (const [ra, dec] of [[0, 0], [Math.PI / 2, 0], [1.76779537, -0.29175126], [0.66, 1.55795]]) {
      const equatorial = equatorialDirection(ra, dec);
      const ecliptic = Ecliptic(new Vector(equatorial.x, equatorial.y, equatorial.z, MakeTime(date)));
      const longitude = ecliptic.elon * Math.PI / 180 - DISPLAY_LONGITUDE_OFFSET;
      const latitude = ecliptic.elat * Math.PI / 180;
      const expected = new Vector3(Math.cos(longitude) * Math.cos(latitude), Math.sin(latitude), -Math.sin(longitude) * Math.cos(latitude));
      assert.ok(equatorial.applyMatrix3(rotation).distanceTo(expected) < 1e-12);
    }
  }
});

test('Galactic UVs place the centre at mid-frame, north up and the LMC direction on the right', () => {
  const radians = Math.PI / 180;
  const center = galacticUv(equatorialDirection(266.4051 * radians, -28.936175 * radians));
  assert.ok(Math.abs(center[0] - 0.5) < 0.001);
  assert.ok(Math.abs(center[1] - 0.5) < 0.001);
  const north = galacticUv(equatorialDirection(192.85948 * radians, 27.12825 * radians));
  assert.ok(north[1] > 0.999);
  const lmc = galacticUv(equatorialDirection(80.894 * radians, -69.756 * radians));
  assert.ok(lmc[0] > 0.71 && lmc[0] < 0.74 && lmc[1] > 0.30 && lmc[1] < 0.33);
});

test('packaged bright-star catalogue preserves known stars, magnitude order and excludes the Sun', () => {
  const data = JSON.parse(readFileSync(new URL('../../public/solar-system/sky/hyg-v41-mag65.json', import.meta.url), 'utf8'));
  assert.equal(data.stars.length, 8920);
  assert.equal(new Set(data.stars.map(row => row[0])).size, data.stars.length);
  assert.ok(data.stars.every(row => row[0] !== 0 && row[3] <= 6.5 && row[1] >= 0 && row[1] < Math.PI * 2 && Math.abs(row[2]) <= Math.PI / 2));
  const sirius = data.stars.find(row => row[0] === 32263);
  assert.equal(sirius[3], -1.44);
  assert.ok(Math.abs(sirius[1] * 12 / Math.PI - 6.7525) < 0.0001);
  assert.ok(Math.abs(sirius[2] * 180 / Math.PI + 16.7161) < 0.0001);
  assert.ok(data.stars.some(row => row[0] === 11734));
  let previous = Infinity;
  for (const row of data.stars) {
    const display = starAppearance(row[3], row[4]);
    assert.ok(display.brightness <= previous);
    assert.ok(display.size <= 1.85 && display.size >= 1);
    previous = display.brightness;
  }
  assert.ok(skyExposure(0.35) < skyExposure(0.1));
  assert.equal(skyExposure(0), 1);
});
