import { lightPath, setRay as ray } from './exposure.js';
import * as T from 'three';
import { bodyModels, loadBodyShape } from '../body-models.js';
import { createBodyGeometry } from '../body-geometry.js';
import { createStarfield } from '../starfield.js';
import { RING_INNER, RING_OUTER } from '../ring-optics.js';
import { image, center } from './optics.js';

export const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
export const polar = (r, angle, height = 0) => V(r * Math.cos(angle), height, -r * Math.sin(angle));
export const circle = (r) => Array.from({ length: 257 }, (_, i) => polar(r, (i * Math.PI) / 128));
export const gold = 0xffc576,
  ice = 0x76d7ff;
const files = {
  earth: 'optimized/earth_daymap-4096.webp',
  clouds: '2k_earth_clouds.jpg',
  night: 'earth_night_2016.jpg',
  moon: '4k_moon.jpg',
  jupiter: 'optimized/jupiter-4k.webp',
  mercury: 'optimized/mercury-4096.webp',
  mars: 'optimized/mars-4096.webp',
  halley: 'frontier/halley.webp',
};

// Use the same scaled axes, irregular shape data and optical depth table as the atlas.
function saturnRings(profile) {
  const geometry = new T.RingGeometry(RING_INNER, RING_OUTER, 256);
  const material = new T.ShaderMaterial({
    uniforms: { profile: { value: profile } },
    transparent: true,
    side: T.DoubleSide,
    depthWrite: false,
    vertexShader: `varying vec2 p;
      void main(){ p=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `varying vec2 p;
      uniform sampler2D profile;
      void main(){
        float u=(length(p)-${RING_INNER})/${RING_OUTER - RING_INNER};
        vec2 sampleRA=texture2D(profile,vec2(u,.5)).rg;
        gl_FragColor=vec4(vec3(1.,.86,.69)*sampleRA.g*(.57+.3*min(sampleRA.r,1.5)),1.-exp(-1.6*sampleRA.r));
        #include <colorspace_fragment>
      }`,
  });
  const ring = new T.Mesh(geometry, material);
  ring.rotation.x = -Math.PI / 2;
  return ring;
}

function glow() {
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexShader: `varying vec2 v; void main(){
      v=uv-.5;vec4 c=modelViewMatrix*vec4(0.,0.,0.,1.);
      c.xy+=position.xy*length(modelMatrix[0].xyz);
      gl_Position=projectionMatrix*c;
    }`,
    fragmentShader: `varying vec2 v;void main(){
      float d=length(v);
      gl_FragColor=vec4(1.,.63,.27,(.85*exp(-d*18.)+.15*exp(-d*6.))*(1.-smoothstep(.28,.5,d)));
    }`,
  });
  return new T.Mesh(new T.PlaneGeometry(14, 14), material);
}

function atmosphere() {
  return new T.Mesh(
    new T.SphereGeometry(1.025, 96, 64),
    new T.ShaderMaterial({
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      vertexShader: `varying float rim;
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        rim=pow(1.-abs(dot(normalMatrix*normal,normalize(-p.xyz))),4.);
        gl_Position=projectionMatrix*p;
      }`,
      fragmentShader: `varying float rim;void main(){gl_FragColor=vec4(.16,.54,1.,rim*.7);}`,
    }),
  );
}

// One GPU context per open viewer. Geometry is allocated once and animated in place.
export async function stage({ canvas, signal, refresh }, ids) {
  const ringModule = ids.includes('saturn') ? await import('../ring-optical-depth.js') : null;
  const maps = {};
  const assets = ids.includes('earth') ? [...ids, 'clouds', 'night'] : ids;
  const photos = await Promise.all(
    assets.map(async (id) => {
      const model = bodyModels[id];
      if (model) await loadBodyShape(model, 80);
      return image('/solar-system/textures/' + (files[id] || '2k_' + id + '.jpg'), signal);
    }),
  );
  signal.throwIfAborted();
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: false });
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(32, 1, 0.025, 1000);
  const sky = createStarfield(renderer, { surface: true, autoStart: false });
  scene.add(sky.group);
  sky.loadBackground().then(refresh);
  const skyFrame = new T.Matrix3().setFromMatrix4(new T.Matrix4().makeRotationX(-0.4));
  const sphere = new T.SphereGeometry(1, 128, 80);
  assets.forEach((id, i) => {
    const map = (maps[id] = new T.Texture(photos[i]));
    map.wrapS = T.RepeatWrapping;
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    map.needsUpdate = true;
  });
  const sun = new T.DirectionalLight(0xfff5e3, 3.4);
  sun.position.set(-6, 3, 4);
  const fill = new T.HemisphereLight(0xd5e7ff, 0x6f83ae, 0.26);
  const rim = new T.DirectionalLight(0x86baff, 0.48);
  rim.position.set(3, 2, -5);
  scene.add(sun, fill, rim);

  function planet(id, r) {
    const geo = createBodyGeometry(bodyModels[id] || {}, sphere);
    const material =
      id === 'sun'
        ? new T.MeshBasicMaterial({ map: maps.sun, color: new T.Color(2.5, 2.5, 2.2) })
        : new T.MeshStandardMaterial({ map: maps[id], roughness: 0.87 });
    const mesh = new T.Mesh(geo, material);
    mesh.scale.setScalar(r);
    scene.add(mesh);
    if (id === 'saturn') mesh.add(saturnRings(ringModule.createRingOpticalDepthTexture()));
    if (id === 'sun') mesh.add(glow());
    if (id === 'earth') {
      material.emissiveMap = maps.night;
      material.emissive.setHex(0x958470);
      const clouds = new T.Mesh(
        sphere,
        new T.MeshStandardMaterial({
          alphaMap: maps.clouds,
          transparent: true,
          depthWrite: false,
          opacity: 0.92,
        }),
      );
      clouds.scale.setScalar(1.006);
      mesh.add(clouds, atmosphere());
    }
    return mesh;
  }

  const line = (points, color = ice, opacity = 0.6, parent = scene) => lightPath(points, color, opacity, parent);
  const trail = (points, color, span, loop = true) => lightPath(points, color, 0.33, scene, { span, loop });

  const tags = document.createElement('div');
  tags.className = 'ob-labels';
  canvas.after(tags);
  const labels = [];
  function label(text, color = 0xffffff) {
    const el = document.createElement('span');
    el.style.setProperty('--tag', '#' + color.toString(16).padStart(6, '0'));
    el.textContent = text;
    tags.append(el);
    const marker = { el, point: V(), visible: true };
    labels.push(marker);
    return marker;
  }

  const orbit = { yaw: 0, pitch: 0, zoom: 1 };
  function reset() {
    orbit.yaw = orbit.pitch = 0;
    orbit.zoom = 1;
    refresh();
  }
  function rotate(dx, dy) {
    orbit.yaw -= dx * 0.008;
    orbit.pitch += dy * 0.008;
    refresh();
  }
  function zoom(delta) {
    orbit.zoom = T.MathUtils.clamp(orbit.zoom * Math.exp(delta * 0.001), 0.46, 1.65);
    refresh();
  }
  function render(w, h, dpr, { width = 11, height = 8, az = 0.14, el = 0.45, focus = V() } = {}) {
    if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
      renderer.setPixelRatio(dpr);
      renderer.setSize(w, h, false);
    }
    camera.aspect = w / h;
    const dist =
      (Math.max(height, width / camera.aspect) * orbit.zoom) / (2 * Math.tan((camera.fov * Math.PI) / 360));
    const elevation = T.MathUtils.clamp(el + orbit.pitch, -1.52, 1.52);
    orbit.pitch = elevation - el;
    camera.position.setFromSphericalCoords(dist, Math.PI / 2 - elevation, az + orbit.yaw).add(focus);
    camera.lookAt(focus);
    const clean = canvas.closest('[data-clean]');
    camera.setViewOffset(w, h, 0, clean ? 0 : h / 2 - center(w, h), w, h);
    sky.updateSurface(skyFrame, 0.88);
    renderer.render(scene, camera);
    const used = [];
    for (const { el, point, visible } of labels) {
      const p = point.clone().project(camera);
      const px = ((1 + p.x) * w) / 2,
        y = ((1 - p.y) * h) / 2;
      const half = el.textContent.length * 6 + 10;
      const x = T.MathUtils.clamp(px, half + 6, w - half - 6);
      const invalid =
        !visible ||
        p.z > 1 ||
        p.z < -1 ||
        px < 0 ||
        px > w ||
        y < h * 0.14 ||
        y > h * 0.69 ||
        used.some((b) => Math.abs(b.x - x) < b.half + half && Math.abs(b.y - y) < 26);
      el.hidden = invalid;
      if (!invalid) {
        el.style.left = x + 'px';
        el.style.top = y + 'px';
        used.push({ x, y, half });
      }
    }
  }
  function dispose() {
    tags.remove();
    sky.dispose();
    const owned = new Set([sphere, ...Object.values(maps)]);
    scene.traverse((node) => {
      if (node.geometry) owned.add(node.geometry);
      if (node.material) owned.add(node.material);
      const profile = node.material?.uniforms?.profile;
      if (profile) owned.add(profile.value);
    });
    owned.forEach((item) => item.dispose());
    renderer.dispose();
    renderer.forceContextLoss();
  }
  return {
    planet,
    scene,
    sun,
    fill,
    rim,
    ray,
    line,
    trail,
    label,
    render,
    controls: { rotate, zoom, reset, dispose },
  };
}
