import * as THREE from 'three';
import { brightStars } from './sky-data/bright-stars.js';
import { skyRotation, equatorialDirection, equatorialToGalactic, starAppearance, skyExposure } from './sky-coordinates.js';

// Visible in every orbit view. Stay behind the selected system (75–100)
// but ahead of speculative maps for the other planets and moons (0).
const skyPriority = 20;
export const galaxyPreviewUrl = '/solar-system/sky/milky-way-preview.webp';

// The surface owns a second WebGL context while the orbit renderer is suspended.
// Avoid holding two 8K panoramas. All tiers cover the exact same Galactic UVs.
export function galaxySources({ maxTextureSize, height, compact, surface }) {
  const widths = compact ? [2048] : !surface && height >= 800 ? [8192, 4096, 2048] : [4096, 2048];
  return widths.filter(width => width <= maxTextureSize)
    .map(width => `/solar-system/sky/milky-way-${width / 1024}k.webp`)
    .concat('/solar-system/sky/gaia-edr3-diffuse.webp');
}

const vertex = `
  uniform mat3 uSkyRotation;
  uniform float uPixelRatio;
  attribute vec3 starColour;
  attribute float starSize;
  varying vec3 vColour;
  varying float vRadius;
  varying float vLight;
  void main() {
    vec3 direction = mat3(viewMatrix) * uSkyRotation * position;
    gl_Position = projectionMatrix * vec4(direction, 1.0);
    // Render at infinity. Translation and zoom cannot make star discs expand.
    gl_Position.z = gl_Position.w * 0.999999;
    // A tiny Gaussian core gives sub-pixel stars a smoother footprint in motion.
    // Only bright stars need extra sprite area for a faint outer skirt.
    vLight = smoothstep(1.4, 1.82, starSize);
    float extent = 3.6 + 9.0 * vLight;
    vRadius = extent / (0.45 + 0.43 * vLight);
    gl_PointSize = extent * uPixelRatio;
    vColour = starColour;
  }
`;
const fragment = `
  uniform float uExposure;
  varying vec3 vColour;
  varying float vRadius;
  varying float vLight;
  void main() {
    vec2 offset = (gl_PointCoord - 0.5) * vRadius;
    float r2 = dot(offset, offset);
    float alpha = exp(-0.56*r2) + 0.10*vLight*vLight*exp(-0.054*r2);
    if (alpha < 0.002) discard;
    gl_FragColor = vec4(vColour * uExposure * (1.32 + 0.48*vLight), min(1.0, alpha));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createStarfield(renderer, { resources, frameWork, autoStart = true, surface = false,
  onReady, onCatalogueError } = {}) {
  const group = new THREE.Group();
  group.name = 'HYG stars and diffuse Galactic background';
  group.renderOrder = -1000;
  let disposed = false, count = brightStars.length, fullCatalogue = false, galaxyReady = false;
  let catalogueFailed = false, galaxyFailed = false, day = null, exposure = 1, occupancy = 0;
  const abort = new AbortController();
  const rotation = skyRotation(new Date());
  const direction = new THREE.Vector3();
  function geometryFor(rows) {
    const positions = [], colours = [], sizes = [];
    for (const [, ra, dec, magnitude, bv] of rows) {
      equatorialDirection(ra, dec, direction);
      positions.push(direction.x, direction.y, direction.z);
      const appearance = starAppearance(magnitude, bv);
      colours.push(...appearance.colour.map(value => value * appearance.brightness));
      sizes.push(appearance.size);
    }
    return new THREE.BufferGeometry()
      .setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
      .setAttribute('starColour', new THREE.Float32BufferAttribute(colours, 3))
      .setAttribute('starSize', new THREE.Float32BufferAttribute(sizes, 1));
  }
  const points = new THREE.Points(geometryFor(brightStars), new THREE.ShaderMaterial({
    uniforms: { uSkyRotation: { value: rotation }, uPixelRatio: { value: renderer.getPixelRatio() }, uExposure: { value: 1 } },
    vertexShader: vertex, fragmentShader: fragment,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true,
  }));
  points.name = 'Catalogue stars';
  points.frustumCulled = false;
  points.renderOrder = -999;
  group.add(points);

  const empty = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  empty.needsUpdate = true;
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 32), new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: empty }, uExposure: { value: 1 }, uReady: { value: 0 },
      uSkyRotation: { value: rotation }, uGalactic: { value: equatorialToGalactic },
    },
    vertexShader: `
      uniform mat3 uSkyRotation;
      varying vec3 vEquatorial;
      void main() {
        vEquatorial = position;
        vec3 direction = mat3(viewMatrix) * uSkyRotation * position;
        gl_Position = projectionMatrix * vec4(direction, 1.0);
        gl_Position.z = gl_Position.w * 0.999999;
      }
    `,
    fragmentShader: `
      uniform sampler2D uMap;
      uniform mat3 uGalactic;
      uniform float uExposure;
      uniform float uReady;
      varying vec3 vEquatorial;
      void main() {
        vec3 d = normalize(uGalactic * normalize(vEquatorial));
        vec2 uv = vec2(0.5 - atan(d.y, d.x) / 6.28318530718, 0.5 + asin(clamp(d.z, -1.0, 1.0)) / 3.14159265359);
        // Differentiate the shorter arc across ±180°, not the full texture.
        vec2 dx = dFdx(uv), dy = dFdy(uv);
        dx.x -= floor(dx.x + 0.5);
        dy.x -= floor(dy.x + 0.5);
        vec3 sky = textureGrad(uMap, uv, dx, dy).rgb;
        float lum = dot(sky, vec3(0.2126, 0.7152, 0.0722));
        float level = pow(max(0.0, lum - 0.004), 0.91) * pow(uExposure, 1.55) * uReady;
        vec3 hue = mix(vec3(1.0), clamp(sky / max(lum, 0.001), 0.5, 1.5), 0.41);
        vec3 tint = mix(vec3(0.69, 0.87, 1.15), vec3(1.02, 1.0, 0.98), smoothstep(0.10, 0.73, lum));
        // Fixed display curve shared by the ACES orbit and non-ACES ground scenes.
        vec3 base = vec3(0.00032, 0.00065, 0.0019);
        gl_FragColor = vec4(base + hue * tint * level * (0.011 + 0.020 * level), 1.0);
        #include <colorspace_fragment>
      }
    `,
    side: THREE.BackSide, depthWrite: false, toneMapped: false,
  }));
  dome.name = 'Illustrated Milky Way';
  dome.frustumCulled = false;
  dome.renderOrder = -1000;
  group.add(dome);

  let background;
  let previewJob = null, showingPreview = false;
  let catalogueJob = null;
  let galaxyJob = null;
  function schedule(key, work) {
    return frameWork ? frameWork.run(key, work, { priority: skyPriority }) : Promise.resolve().then(work);
  }
  function installMap(texture, preview) {
    if (disposed || (preview && galaxyReady)) { texture.dispose(); return; }
    // If all larger tiers failed, prefer the matching preview to a change
    // of scenery at the same resolution. Gaia is the emergency-only map.
    if (showingPreview && texture.image.width <= dome.material.uniforms.uMap.value.image.width) {
      texture.dispose();
      showingPreview = false;
      galaxyReady = true;
      return;
    }
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.RepeatWrapping;
    texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    renderer.initTexture(texture);
    const uniforms = dome.material.uniforms;
    uniforms.uMap.value.dispose();
    uniforms.uMap.value = texture;
    showingPreview = preview;
    if (!preview) { galaxyReady = true; galaxyFailed = false; }
    if (surface || preview) uniforms.uReady.value = 1;
    onReady?.();
  }
  function loadPreview() {
    // Reuse the image preload without waiting on the main texture queue or
    // holding up first paint. A late preview may never replace a full map.
    if (disposed || galaxyReady) return;
    previewJob ??= new THREE.TextureLoader().loadAsync(galaxyPreviewUrl)
      .then(texture => installMap(texture, true))
      .catch(() => { /* Independent full map and lower tiers can still load. */ });
    return previewJob;
  }
  function loadCatalogueTask() {
    if (fullCatalogue) return Promise.resolve();
    if (catalogueJob) return catalogueJob;
    catalogueFailed = false;
    const loadCatalogue = async signal => {
      const response = await fetch('/solar-system/sky/hyg-v41-mag65.json', { signal });
      if (!response.ok) throw new Error('Star catalogue unavailable');
      return response.json();
    };
    const job = (resources
      ? resources.queue.run('star-catalogue', loadCatalogue, { priority: skyPriority, timeout: 30000 })
      : loadCatalogue(abort.signal))
      .then(data => {
        if (disposed) return;
        if (data.version !== 1 || data.epoch !== 'J2000.0' || !Array.isArray(data.stars) || data.stars.length < 8000 || data.stars.length > 12000 ||
          data.stars.some(row => !Array.isArray(row) || row.length !== 5 || !row.slice(0, 4).every(Number.isFinite) || (row[4] !== null && !Number.isFinite(row[4])))) {
          throw new Error('Invalid star catalogue');
        }
        return schedule('star-catalogue-geometry', () => {
          if (disposed) return;
          const geometry = geometryFor(data.stars);
          points.geometry.dispose(); points.geometry = geometry;
          count = data.stars.length; fullCatalogue = true; catalogueFailed = false;
          onReady?.();
        });
      })
      .catch(() => { if (!disposed) { catalogueFailed = true; onCatalogueError?.(); } })
      .finally(() => { if (catalogueJob === job) catalogueJob = null; });
    catalogueJob = job;
    return job;
  }
  function loadGalaxyTask() {
    if (galaxyReady) return Promise.resolve();
    if (galaxyJob) return galaxyJob;
    galaxyFailed = false;
    const [galaxyUrl, ...fallbacks] = galaxySources({
      maxTextureSize: renderer.capabilities.maxTextureSize, height: renderer.domElement.height, surface,
      compact: innerWidth <= 760 || matchMedia('(pointer: coarse)').matches || navigator.deviceMemory <= 4,
    });
    async function loadLocal() {
      const loader = new THREE.TextureLoader();
      for (const url of [galaxyUrl, ...fallbacks]) {
        if (disposed) throw new Error('Sky disposed');
        try { return await loader.loadAsync(url); } catch { /* try the smaller map */ }
      }
      throw new Error('Galactic map unavailable');
    }
    const job = (resources
      ? resources.texture(galaxyUrl, { priority: skyPriority, timeout: 60000, fallbacks })
      : loadLocal())
      .then(texture => {
        if (disposed) { texture.dispose(); return; }
        return schedule('galaxy-upload', () => installMap(texture, false));
      })
      .catch(() => { if (!disposed) galaxyFailed = true; })
      .finally(() => { if (galaxyJob === job) galaxyJob = null; });
    galaxyJob = job;
    return job;
  }
  function loadBackground() {
    if (disposed) return Promise.resolve();
    loadPreview();
    if (!background || catalogueFailed || galaxyFailed) {
      // Start the smaller catalogue first. If a click takes a busy slot,
      // the later, larger galaxy download yields while the preview stays up.
      background = Promise.all([loadCatalogueTask(), loadGalaxyTask()]);
    }
    return background;
  }
  function retryFailed() {
    if (disposed || (!catalogueFailed && !galaxyFailed)) return Promise.resolve();
    const tasks = [];
    if (catalogueFailed) tasks.push(loadCatalogueTask());
    if (galaxyFailed) tasks.push(loadGalaxyTask());
    background = Promise.all(tasks);
    return background;
  }
  if (autoStart) loadBackground();
  return {
    group,
    get equatorialFrame(){return rotation},
    get catalogueAttributes(){return points.geometry.attributes},
    loadPreview,
    loadBackground,
    retryFailed,
    get hasFailures() { return catalogueFailed || galaxyFailed; },
    prewarmOrbit(camera, scene) {
      if (surface || disposed || !renderer.extensions?.has?.('KHR_parallel_shader_compile') ||
          typeof renderer.compileAsync !== 'function') return null;
      // The two orbit shaders are stable across preview/HD map changes (only
      // uniforms change). Submit them during preview loading, without polling
      // or drawing. The normal first-frame compileAsync pass still checks both
      // cache keys and waits for the actual programs before revealing the scene.
      const startedAt = performance.now();
      try {
        renderer.compile(group, camera, scene);
        return { startedAt, submitMs: performance.now() - startedAt };
      } catch (error) {
        console.warn('Sky prewarm skipped:', error);
        return null;
      }
    },
    get ready() { return background || Promise.resolve(); },
    updateSurface(localRotation, visibility) {
      rotation.copy(localRotation);
      exposure = visibility;
      group.visible = visibility > 0;
      points.material.uniforms.uPixelRatio.value = renderer.getPixelRatio();
      points.material.uniforms.uExposure.value = visibility;
      dome.material.uniforms.uExposure.value = visibility;
    },
    update({ camera, date, physicalTime, dt, brightOccupancy = 0 }) {
      group.position.copy(camera.position);
      const nextDay = Math.floor(date / 86400000);
      if (nextDay !== day) { rotation.copy(skyRotation(physicalTime?.astronomy || new Date(date))); day = nextDay; }
      occupancy = brightOccupancy;
      const target = skyExposure(occupancy);
      exposure = THREE.MathUtils.damp(exposure, target, target < exposure ? 1.4 : 0.5, dt);
      points.material.uniforms.uExposure.value = exposure;
      points.material.uniforms.uPixelRatio.value = renderer.getPixelRatio();
      dome.material.uniforms.uExposure.value = exposure;
      // Only fade in if the independent preview failed or arrived too late.
      if (galaxyReady) dome.material.uniforms.uReady.value = THREE.MathUtils.damp(dome.material.uniforms.uReady.value, 1, 14, dt);
      return Math.abs(exposure - target) > .005 || (galaxyReady && dome.material.uniforms.uReady.value < .995);
    },
    snapshot: () => ({ mode: fullCatalogue ? 'catalogue' : 'bright-stars', count, catalogue: 'HYG v4.1', magnitudeLimit: 6.5,
      galaxyReady, galaxyWidth: galaxyReady ? dome.material.uniforms.uMap.value.image.width : 0,
      previewWidth: showingPreview ? dome.material.uniforms.uMap.value.image.width : 0,
      catalogueFailed, galaxyFailed, exposure, brightOccupancy: occupancy, maxStarCoreSigmaCss: 0.88,
      epoch: 'J2000.0', frame: surface ? 'local horizon' : 'true ecliptic of simulation date', rotation: rotation.toArray() }),
    dispose() {
      disposed = true; abort.abort(); group.removeFromParent();
      points.geometry.dispose(); points.material.dispose();
      dome.geometry.dispose(); dome.material.uniforms.uMap.value.dispose(); dome.material.dispose();
    },
  };
}
