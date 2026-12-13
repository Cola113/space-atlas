import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { bodyModels } from '../body-models.js';
import { bodyTexturePath } from '../body-textures.js';
import { createBodyGeometry } from '../body-geometry.js';
import { bodies } from '../data.js';
import { MOON_TRANSIT_GLSL, moonTransitDirectLighting, physicalAxes } from '../moon-transits.js';
import { HST_START, JOVIAN_AXES, JOVIAN_TARGETS, createJovianTransit, jovianProjection } from './jupiter-geometry.js';

function applyTransits({ mesh, moonTransitUniforms }) {
  const varying = 'varying vec3 vActivityPosition;\n';
  mesh.material.customProgramCacheKey = () => 'atlas-jovian-transits';
  mesh.material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, moonTransitUniforms);
    shader.vertexShader = varying + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nvActivityPosition = position;'
    );
    shader.fragmentShader = varying + MOON_TRANSIT_GLSL + shader.fragmentShader.replace(
      '#include <lights_fragment_begin>', moonTransitDirectLighting()
    );
  };
}

function globe(id) {
  const resolution = id === 'jupiter' ? 224 : 48;
  const sphere = new THREE.SphereGeometry(1, resolution, resolution / 2);
  const geometry = createBodyGeometry(bodyModels[id], sphere);
  if (sphere !== geometry) sphere.dispose();
  const { color } = bodies.find(b => b.id === id);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, roughness: 1 }));
  mesh.scale.setScalar(physicalAxes(id)[0] / JOVIAN_AXES[0]);
  return mesh;
}

// No copying or moving the overview camera, object tree, GL resources or clock.
// A normalised physical scene supports both a telescope and an arbitrary bearing.
export function createJupiterScope(canvas, signal, invalidate, onMaps) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const scene = new THREE.Scene();
  const source = new THREE.DirectionalLight(0xfffcfa, 3.02);
  scene.add(source, new THREE.AmbientLight(0xc1d8ff, .068));
  const globes = new Map(['jupiter', ...JOVIAN_TARGETS].map(id => [id, globe(id)]));
  for (const mesh of globes.values()) scene.add(mesh);
  const parent = { mesh: globes.get('jupiter') };
  const at = createJovianTransit(parent);
  applyTransits(parent);
  let sample = at(HST_START);
  let width = 1, height = 1, radius = 1, usable = 1;
  let adjusting = false, tracking = null, earth = true;
  // Only move the observer. The transits and illumination stay at one
  // physical epoch while the child compares the Earth and the Sun bearings.
  let sun = false, mix = 0, turnStart = 0, from = 0;
  function releaseAngle() { sun = false; mix = 0; turnStart = 0; }
  const viewRay = () => sample.toEarth.clone().lerp(sample.toSun, mix).normalize();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, .1, 140);
  camera.up.copy(sample.jupiter.orientation.north);
  camera.position.copy(sample.toEarth).multiplyScalar(65);
  const controls = new OrbitControls(camera, canvas);
  controls.minZoom = .35;
  controls.maxZoom = 10;
  controls.rotateSpeed = .5;
  controls.zoomSpeed = 1.3;
  controls.screenSpacePanning = true;
  const bearing = () => camera.position.clone().sub(controls.target).normalize();
  controls.addEventListener('change', () => {
    if (adjusting) return;
    tracking = null;
    releaseAngle();
    earth = bearing().dot(sample.toEarth) > .999999999;
    invalidate();
  });

  // Keeping the target on the sky plane avoids changing apparent size or
  // clipping an outer moon. Orthographic zoom magnifies *everything* alike.
  function aim(direction, target, zoom) {
    adjusting = true;
    controls.target.copy(target);
    camera.position.copy(target).addScaledVector(direction, 65);
    camera.zoom = THREE.MathUtils.clamp(zoom, controls.minZoom, controls.maxZoom);
    camera.updateProjectionMatrix();
    controls.update();
    adjusting = false;
    invalidate();
  }
  function align() {
    if (!earth) return;
    const ray = viewRay();
    if (!tracking) {
      aim(ray, controls.target, camera.zoom);
      return;
    }
    const m = sample.members.find(m => m.id === tracking.id);
    // Do not keep a departed shadow marker or follow a fictitious point in
    // space. A paired view can still legitimately track the moon itself.
    if (tracking.kind === 'shadow' && !m.shadowCentre) {
      home();
      return;
    }
    const pair = m.shadowCentre && tracking.kind === 'pair';
    const centre = pair ? m.centre.clone().lerp(m.shadowCentre, .5)
      : (tracking.kind === 'shadow' ? m.shadowCentre : m.centre).clone();
    centre.addScaledVector(ray, -centre.dot(ray));
    let zoom = 5;
    if (pair) {
      const separation = m.centre.clone().sub(m.shadowCentre);
      const right = camera.up.clone().cross(ray).normalize();
      const up = ray.clone().cross(right);
      const span = axis => Math.abs(separation.dot(axis)) + .18;
      zoom = Math.min(zoom, (usable - 42) / (radius * span(right)), (height - 80) / (radius * span(up)));
    }
    aim(ray, centre, Math.max(1, zoom));
  }
  function home() {
    releaseAngle();
    earth = true;
    tracking = null;
    aim(sample.toEarth, new THREE.Vector3(), 1);
  }
  function compareLight() {
    if (!earth) home();
    sun = !sun;
    from = mix;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      mix = Number(sun); turnStart = 0;
      align();
    } else turnStart = performance.now();
    invalidate();
  }
  function track(id, kind = 'pair') {
    releaseAngle();
    tracking = { id, kind };
    earth = true;
    align();
  }
  function resize(side) {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    usable = Math.max(100, width - side * 2);
    // Leave breathing room for Europa just outside the left limb when possible.
    const outerMoon = side && usable > height * 1.25 ? (usable - 44) / 2.94 : Infinity;
    radius = Math.max(1, Math.min((usable - 20) / 2.12, (height - 12) / 1.94, outerMoon));
    camera.left = -width / (2 * radius); camera.right = -camera.left;
    camera.top = height / (2 * radius); camera.bottom = -camera.top;
    camera.updateProjectionMatrix();
    align();
    invalidate();
  }
  function project(v) {
    const p = v.clone().project(camera);
    return { x: (1 + p.x) * width / 2, y: (1 - p.y) * height / 2 };
  }
  function draw(epoch, now, shot) {
    if (turnStart) {
      const t = THREE.MathUtils.clamp((now - turnStart) / 840, 0, 1);
      mix = from + (Number(sun) - from) * (t * t * (3 - 2 * t));
      if (t === 1) turnStart = 0;
      align();
    }
    if (sample.reception !== epoch) {
      sample = at(epoch);
      if (earth) {
        camera.up.copy(sample.jupiter.orientation.north);
        align();
      }
    }
    if (shot) {
      controls.enabled = false;
      controls.maxZoom = 18;
      const ray = sample.toEarth;
      const m = sample.members.find(body => body.id === shot.id);
      const target = m.centre.clone();
      if (m.shadowCentre) target.lerp(m.shadowCentre, shot.shadow);
      target.addScaledVector(ray, -target.dot(ray)).multiplyScalar(shot.focus);
      aim(ray, target, shot.zoom);
    }
    parent.mesh.quaternion.copy(sample.rotation);
    for (const m of sample.members) {
      const mesh = globes.get(m.id);
      mesh.position.copy(m.centre);
      mesh.quaternion.copy(m.orientation);
    }
    source.position.copy(sample.toSun);
    renderer.render(scene, camera);
    const direction = bearing();
    const projection = jovianProjection(sample, direction);
    const distances = radius * camera.zoom / JOVIAN_AXES[0];
    const markers = [];
    for (const m of projection.rows) {
      if (m.visible) markers.push({
        id: m.id, kind: 'body', ...project(m.centre), r: distances * m.sat.radiusKm,
      });
      if (m.shadowSeen) markers.push({
        id: m.id, kind: 'shadow', ...project(m.shadowCentre), r: distances * m.shadow.penumbraRadiusKm,
      });
    }
    return { sample, projection, markers, width, height, zoom: camera.zoom, earth: earth && mix === 0,
      sun, sunlight: mix === 1, turning: !!turnStart, tracking, direction };
  }

  // Decode the four catalogue maps only after launch. Aborting releases late
  // ImageBitmaps as well, so a fast exit cannot resurrect the scene. Use
  // Jupiter's higher level for detail, capped at 4k on small screens.
  const release = map => {
    map?.image?.close?.();
    map?.dispose();
  };
  async function texture(id, url) {
    const response = await fetch(url, { signal });
    if (!response.ok) throw new Error(id + ' map unavailable');
    const blob = await response.blob();
    signal.throwIfAborted();
    const options = { imageOrientation: 'flipY', colorSpaceConversion: 'none' };
    if (id === 'jupiter' && url !== bodyTexturePath(id) && (innerWidth < 1000 || renderer.capabilities.maxTextureSize < 8192))
      options.resizeWidth = 4096;
    const bitmap = await createImageBitmap(blob, options);
    if (signal.aborted) { bitmap.close(); return; }
    const map = new THREE.Texture(bitmap);
    map.flipY = false;
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = THREE.RepeatWrapping;
    map.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    map.needsUpdate = true;
    const material = globes.get(id).material;
    material.map = map;
    material.color.set(0xffffff);
    material.needsUpdate = true;
    invalidate();
  }
  async function catalogueMap(id) {
    const high = bodies.find(b => b.id === id).high;
    if (id === 'jupiter' && high && renderer.capabilities.maxTextureSize >= 4096) {
      try { return await texture(id, '/solar-system/textures/' + high); }
      catch { signal.throwIfAborted(); }
    }
    return texture(id, bodyTexturePath(id));
  }
  Promise.allSettled([...globes.keys()].map(catalogueMap)).then(results => {
    if (!signal.aborted) onMaps(results.some(r => r.status === 'rejected'));
  });
  signal.addEventListener('abort', () => {
    controls.dispose();
    for (const mesh of globes.values()) {
      release(mesh.material.map);
      mesh.material.dispose();
      mesh.geometry.dispose();
    }
    renderer.dispose();
    renderer.forceContextLoss();
  }, { once: true });

  return {
    draw, resize, home, track, compareLight,
    zoom(factor) {
      tracking = null;
      aim(bearing(), controls.target, camera.zoom * factor);
    },
    turn(dx, dy) {
      const dir = bearing().applyAxisAngle(camera.up, dx);
      const right = camera.up.clone().cross(dir).normalize();
      const polar = dir.angleTo(camera.up) + dy;
      if (polar > .001 && polar < Math.PI - .001) dir.applyAxisAngle(right, dy);
      earth = false;
      releaseAngle();
      tracking = null;
      aim(dir, controls.target, camera.zoom);
    },
  };
}
