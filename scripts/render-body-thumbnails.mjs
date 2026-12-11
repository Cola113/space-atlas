/**
 * Render crisp 3D transparent-background RGBA WebP thumbnails (160x160) for all 61 catalog bodies
 * using the app's exact Three.js geometry (createBodyGeometry: plateMesh, 23 radialShape 3D models,
 * triaxial ellipsoids, Saturn/Haumea/Uranus rings) and current textures via Vite + Playwright WebGL.
 *
 * Also refreshes first-screen previews and writes public/solar-system/textures/previews/manifest.json
 * plus work/irregular-shapes-20261211/thumbnails_contact_sheet.png for visual inspection.
 */

import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
import { chromium } from 'playwright';
import sharp from 'sharp';
import { bodies } from '../solar-system/src/data.js';

const rootDir = new URL('../', import.meta.url);
const texturesDir = new URL('../public/solar-system/textures/', import.meta.url);
const previewsDir = new URL('previews/', texturesDir);
const thumbsDir = new URL('thumbnails/', texturesDir);
const workDir = new URL('../work/irregular-shapes-20261211/', import.meta.url);

await mkdir(previewsDir, { recursive: true });
await mkdir(thumbsDir, { recursive: true });
await mkdir(workDir, { recursive: true });

const hash = data => createHash('sha256').update(data).digest('hex');

// Custom camera framing angles (az = target East longitude facing camera, el = latitude elevation, roll = screen tilt)
const customAngles = {
  sun:        { az: 0,    el: 0,   roll: 0 },
  earth:      { az: 20,   el: 20,  roll: -12 }, // Europe/Africa/Middle East + crisp clouds
  mars:       { az: -65,  el: 12,  roll: -10 }, // Valles Marineris + Tharsis
  jupiter:    { az: -35,  el: 8,   roll: -4 },  // Great Red Spot + crisp bands
  saturn:     { az: 20,   el: 24,  roll: -18 },
  uranus:     { az: 25,   el: 22,  roll: 65 },
  neptune:    { az: 15,   el: 16,  roll: -14 },
  pluto:      { az: 5,    el: 14,  roll: -6 },  // Tombaugh Regio / Sputnik Planitia heart!
  haumea:     { az: 32,   el: 26,  roll: -16 },
  mimas:      { az: 122,  el: 8,   roll: 0 },   // Herschel crater (u=0.682) in dramatic 3/4 Death-Star relief!
  phobos:     { az: 45,   el: 14,  roll: 8 },   // Stickney crater + potato silhouette
  deimos:     { az: 35,   el: 18,  roll: -8 },
  vesta:      { az: 40,   el: -24, roll: 6 },   // Rheasilvia south basin & equatorial bulge
  pan:        { az: 28,   el: 24,  roll: -12 }, // Iconic Cassini ravioli saucer skirt
  atlas:      { az: 24,   el: 22,  roll: -10 }, // Iconic Cassini flying saucer
  hyperion:   { az: 48,   el: 20,  roll: -10 }, // Spongy irregular cavities
  janus:      { az: 38,   el: 18,  roll: -6 },
  epimetheus: { az: 45,   el: 18,  roll: 8 },
  prometheus: { az: 52,   el: 18,  roll: -15 },
  pandora:    { az: 42,   el: 16,  roll: 10 },
  phoebe:     { az: 30,   el: 14,  roll: 0 },
  iapetus:    { az: -150, el: 12,  roll: -6 },  // Dramatic yin-yang boundary (dark Cassini Regio + bright icy hemisphere!)
  amalthea:   { az: 58,   el: 18,  roll: -14 },
  thebe:      { az: 44,   el: 18,  roll: 8 },
  proteus:    { az: 32,   el: 16,  roll: 6 },
  kerberos:   { az: 55,   el: 34,  roll: -18 }, // Classic double-lobed contact binary peanut!
  hydra:      { az: 18,   el: 58,  roll: -12 }, // Iconic multi-lobed Michigan/boot shape!
  nix:        { az: 25,   el: 54,  roll: -18 }, // Curved bean + crater!
  metis:      { az: 65,   el: 14,  roll: -10 }, // Broadside asymmetric potato
  himalia:    { az: 52,   el: 20,  roll: -10 },
  nereid:     { az: 38,   el: 18,  roll: 8 },
  styx:       { az: 58,   el: 22,  roll: -14 },
  adrastea:   { az: 48,   el: 20,  roll: 10 },
  bennu:      { az: 35,   el: 16,  roll: -8 },  // OSIRIS-REx diamond spinning top
  'comet-67p':{ az: -38,  el: 22,  roll: -14 }, // Rosetta rubber-duck double lobe with clean margin
};

const studioHtml = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><style>html,body{margin:0;padding:0;background:transparent;overflow:hidden;}canvas{display:block;}</style></head>
<body>
<canvas id="c" width="320" height="320"></canvas>
<script type="module">
import * as THREE from 'three';
import { bodies } from '/solar-system/src/data.js';
import { createBodyGeometry } from '/solar-system/src/body-geometry.js';

const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setSize(320, 320, false);
renderer.setPixelRatio(1);
renderer.setClearColor(0x000000, 0);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(28, 1, 0.05, 100);

// Crisp 3/4 solar key light + subtle ambient + soft rim so dark irregular silhouettes stay legible on dark dock
const keyLight = new THREE.DirectionalLight(0xfffaf0, 3.0);
const rimLight = new THREE.DirectionalLight(0x9cb8d8, 0.55);
const hemi = new THREE.HemisphereLight(0xd8e4f0, 0x303846, 0.28);
scene.add(keyLight, rimLight, hemi);

const loader = new THREE.TextureLoader();
const texCache = new Map();
function loadTex(url, srgb = true) {
  if (texCache.has(url)) return texCache.get(url);
  const p = new Promise((resolve, reject) => {
    loader.load(url, tex => {
      tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      tex.anisotropy = 8;
      tex.needsUpdate = true;
      resolve(tex);
    }, undefined, reject);
  });
  texCache.set(url, p);
  return p;
}

const detailSphere = new THREE.SphereGeometry(1, 112, 80);
const byId = Object.fromEntries(bodies.map(b => [b.id, b]));
const rootGroup = new THREE.Group();
scene.add(rootGroup);

function clearRoot() {
  while (rootGroup.children.length) {
    const child = rootGroup.children.pop();
    child.traverse(o => {
      if (o.geometry && o.geometry !== detailSphere) o.geometry.dispose();
      if (o.material) {
        if (Array.isArray(o.material)) o.material.forEach(m => m.dispose());
        else o.material.dispose();
      }
    });
  }
}

window.renderBodyThumb = async function(id, angle) {
  clearRoot();
  const body = byId[id];
  if (!body) throw new Error('Unknown body ' + id);

  const texFile = body.baseTexture || ('2k_' + body.texture + '.jpg');
  const texUrl = '/solar-system/textures/' + texFile;
  const map = body.plateMesh ? null : await loadTex(texUrl, true);
  const geom = createBodyGeometry(body, detailSphere);

  let material;
  if (id === 'sun') {
    material = new THREE.MeshBasicMaterial({ map, color: '#ffffff', toneMapped: false });
  } else if (body.plateMesh) {
    // Rich rocky shading for Bennu & 67P plate meshes (which carry 0 UVs)
    material = new THREE.MeshStandardMaterial({
      color: id === 'bennu' ? '#8c8882' : '#9c958d',
      roughness: 0.92,
      metalness: 0.02,
      flatShading: false,
    });
  } else {
    material = new THREE.MeshStandardMaterial({
      map,
      color: '#ffffff',
      roughness: id === 'earth' ? 0.72 : 0.95,
      metalness: 0.0,
    });
    if (['mercury', 'mars', 'moon', 'mimas', 'ceres'].includes(id)) {
      material.bumpMap = map;
      material.bumpScale = 0.018;
    }
  }

  const mesh = new THREE.Mesh(geom, material);
  const holder = new THREE.Group();
  holder.add(mesh);

  // Earth clouds + subtle atmosphere glow
  if (id === 'earth') {
    const clouds = await loadTex('/solar-system/textures/2k_earth_clouds.jpg', true);
    const cloudMesh = new THREE.Mesh(
      new THREE.SphereGeometry(1.015, 72, 48),
      new THREE.MeshStandardMaterial({ map: clouds, alphaMap: clouds, transparent: true, opacity: 0.80, depthWrite: false, roughness: 1 })
    );
    holder.add(cloudMesh);
  }

  // Sun warm radial glow halo
  if (id === 'sun') {
    const glowMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'varying vec2 vUv; void main(){ float d = length(vUv - 0.5) * 2.0; float a = pow(max(0.0, 1.0 - d), 2.4) * 0.62; gl_FragColor = vec4(1.0, 0.64, 0.18, a); }',
    });
    const sprite = new THREE.Mesh(new THREE.PlaneGeometry(2.65, 2.65), glowMat);
    sprite.position.z = -0.2;
    rootGroup.add(sprite);
  }

  // Real 3D Ring systems for Saturn, Uranus, and Haumea!
  if (id === 'saturn') {
    const ringAlpha = await loadTex('/solar-system/textures/2k_saturn_ring_alpha.png', false);
    const ringGeo = new THREE.RingGeometry(1.24, 2.32, 160, 1);
    const pos = ringGeo.attributes.position, uv = ringGeo.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      const r = Math.hypot(pos.getX(i), pos.getY(i));
      uv.setXY(i, (r - 1.24) / (2.32 - 1.24), 0.5);
    }
    const ringMat = new THREE.MeshStandardMaterial({
      color: '#e5d4b0',
      alphaMap: ringAlpha,
      transparent: true,
      opacity: 0.92,
      roughness: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.rotation.x = -Math.PI / 2;
    holder.add(ringMesh);
  } else if (id === 'uranus') {
    const ringGeo = new THREE.RingGeometry(1.55, 1.98, 128, 1);
    const ringMat = new THREE.MeshBasicMaterial({ color: '#b6dce6', transparent: true, opacity: 0.34, side: THREE.DoubleSide, depthWrite: false });
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.rotation.x = -Math.PI / 2;
    holder.add(ringMesh);
  } else if (id === 'haumea') {
    const ringGeo = new THREE.RingGeometry(1.62, 1.84, 128, 1);
    const ringMat = new THREE.MeshBasicMaterial({ color: '#d8ddd8', transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false });
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.rotation.x = -Math.PI / 2;
    holder.add(ringMesh);
  }

  // Rotate body so target East longitude az & latitude el face camera on +Z!
  // In Three.js SphereGeometry (+X = 0E, -Z = +90E, +Z = -90E):
  // rotating around +Y by +(az + 90deg) brings East longitude az directly to +Z!
  const az = THREE.MathUtils.degToRad(angle.az || 0);
  const el = THREE.MathUtils.degToRad(angle.el || 14);
  const rl = THREE.MathUtils.degToRad(angle.roll || 0);
  const qYaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), az + Math.PI / 2);
  const qPitch = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), el);
  const qRoll = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), rl);
  holder.quaternion.copy(qRoll).multiply(qPitch).multiply(qYaw);

  rootGroup.add(holder);
  rootGroup.updateMatrixWorld(true);

  // Measure tight projected screen-space bounding extent of the rotated object (including rings!)
  const box = new THREE.Box3();
  holder.traverse(obj => {
    if (!obj.isMesh || !obj.geometry?.attributes?.position) return;
    const p = obj.geometry.attributes.position;
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(obj.matrixWorld);
      box.expandByPoint(v);
    }
  });
  const center = box.getCenter(new THREE.Vector3());
  holder.position.sub(center);
  rootGroup.updateMatrixWorld(true);

  // Exact half-extent in screen X & Y after centering
  let maxXY = 0;
  let maxZ = 0;
  holder.traverse(obj => {
    if (!obj.isMesh || !obj.geometry?.attributes?.position) return;
    const p = obj.geometry.attributes.position;
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(obj.matrixWorld);
      maxXY = Math.max(maxXY, Math.abs(v.x), Math.abs(v.y));
      maxZ = Math.max(maxZ, Math.abs(v.z));
    }
  });
  if (id === 'sun') maxXY = Math.max(maxXY, 1.26);

  const fovRad = THREE.MathUtils.degToRad(camera.fov);
  const fillTarget = id === 'saturn' ? 0.90 : id === 'haumea' ? 0.88 : id === 'comet-67p' ? 0.78 : 0.84;
  const dist = (maxXY / fillTarget) / Math.tan(fovRad / 2) + maxZ * 0.72;
  camera.position.set(0, 0, dist);
  camera.lookAt(0, 0, 0);

  // Key sunlight from upper-left-front (~38 deg phase), cool fill rim from lower-right-back
  keyLight.position.set(-1.35, 0.85, 2.2).normalize().multiplyScalar(10);
  rimLight.position.set(1.6, -0.7, -1.1).normalize().multiplyScalar(10);
  // Extra light for dark low-albedo bodies so silhouette details read cleanly in 43px dock icons
  const darkBodies = new Set(['bennu', 'comet-67p', 'phobos', 'deimos', 'phoebe', 'proteus', 'umbriel', 'mk2', 'amalthea', 'kerberos']);
  keyLight.intensity = darkBodies.has(id) ? 3.55 : 2.95;
  hemi.intensity = darkBodies.has(id) ? 0.42 : 0.28;

  renderer.render(scene, camera);
  return canvas.toDataURL('image/png');
};
</script>
</body>
</html>`;

// Start Vite middleware server purely in-process on an ephemeral localhost port
const vite = await createViteServer({
  root: fileURLToPath(rootDir),
  server: { middlewareMode: true, hmr: false },
  appType: 'custom',
  logLevel: 'error',
});

const server = http.createServer(async (req, res) => {
  if (req.url === '/__thumb_studio.html') {
    const transformed = await vite.transformIndexHtml(req.url, studioHtml);
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(transformed);
    return;
  }
  vite.middlewares(req, res);
});

await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const { port } = server.address();
const baseUrl = `http://127.0.0.1:${port}`;

const browser = await chromium.launch({
  channel: 'msedge',
  headless: true,
  args: ['--use-gl=angle', '--use-angle=d3d11', '--enable-webgl', '--ignore-gpu-blocklist'],
});

const primary = new Set(['sun', 'mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune']);
const manifest = {
  version: 2,
  method: '3D WebGL transparent-background RGBA portraits rendered via Three.js from exact catalog geometry (plateMesh, radialShape, ellipsoids, rings) and published textures; first-screen previews resized with sharp',
  firstScreen: [],
  thumbnails: [],
};

try {
  const page = await browser.newPage({ viewport: { width: 320, height: 320 } });
  const errors = [];
  page.on('pageerror', e => { console.error('PAGEERROR:', e.message); errors.push(e.message); });
  page.on('console', m => { if (m.type() === 'error') console.error('CONSOLE ERROR:', m.text()); });
  await page.goto(`${baseUrl}/__thumb_studio.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof window.renderBodyThumb === 'function', null, { timeout: 30000 });

  const renderedPngs = [];
  for (const body of bodies) {
    const angle = customAngles[body.id] || { az: 30, el: 16, roll: 0 };
    const dataUrl = await page.evaluate(({ id, angle }) => window.renderBodyThumb(id, angle), { id: body.id, angle });
    const pngBuf = Buffer.from(dataUrl.replace(/^data:image\/png;base64,/, ''), 'base64');

    // Trim excess transparent margin slightly only if needed, then Lanczos3 resize to 160x160 RGBA WebP
    const { data, info } = await sharp(pngBuf)
      .resize(160, 160, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 }, kernel: 'lanczos3' })
      .webp({ quality: 84, alphaQuality: 92, effort: 6 })
      .toBuffer({ resolveWithObject: true });

    const outPath = new URL(`${body.id}.webp`, thumbsDir);
    await writeFile(outPath, data);
    const source = body.baseTexture || `2k_${body.texture}.jpg`;
    manifest.thumbnails.push({
      id: body.id,
      source,
      renderMode: body.plateMesh ? '3d-plateMesh' : body.radialShape ? `3d-radialShape-${body.radialShape.tier}` : '3d-globe',
      file: `thumbnails/${body.id}.webp`,
      bytes: data.length,
      width: info.width,
      height: info.height,
      sha256: hash(data),
    });
    renderedPngs.push({ id: body.id, name: body.name, buf: await sharp(data).png().toBuffer() });
  }
  if (errors.length) throw new Error('Studio page errors: ' + errors.join('; '));

  // Refresh the 11 first-screen equirectangular previews cleanly with sharp
  async function convertPreview(source, destName, width, quality) {
    const input = await readFile(new URL(source, texturesDir));
    const { data, info } = await sharp(input).resize({ width, withoutEnlargement: true }).webp({ quality, effort: 6 }).toBuffer({ resolveWithObject: true });
    await writeFile(new URL(destName, previewsDir), data);
    return {
      source,
      sourceSha256: hash(input),
      file: `previews/${destName}`,
      bytes: data.length,
      width: info.width,
      height: info.height,
      sha256: hash(data),
    };
  }
  for (const body of bodies) {
    if (!primary.has(body.id)) continue;
    const source = body.baseTexture || `2k_${body.texture}.jpg`;
    manifest.firstScreen.push({ id: body.id, key: source, ...await convertPreview(source, `${body.id}.webp`, 768, 78) });
  }
  for (const [id, key, width] of [['earth-clouds', '2k_earth_clouds.jpg', 512], ['saturn-ring', '2k_saturn_ring_alpha.png', 512]]) {
    manifest.firstScreen.push({ id, key, ...await convertPreview(key, `${id}.webp`, width, 80) });
  }
  const bytes = manifest.firstScreen.reduce((sum, item) => sum + item.bytes, 0);
  if (bytes > 1.5 * 1024 * 1024) throw new Error(`First-screen previews exceed 1.5 MiB: ${bytes}`);
  manifest.firstScreenBytes = bytes;
  manifest.thumbnailsTotalBytes = manifest.thumbnails.reduce((sum, item) => sum + item.bytes, 0);
  await writeFile(new URL('manifest.json', previewsDir), JSON.stringify(manifest, null, 2) + '\n');

  // Build a crisp contact sheet of all 61 rendered 3D thumbnails over the dark dock background (#0d1117)!
  const cols = 10;
  const rows = Math.ceil(renderedPngs.length / cols);
  const cellW = 132, cellH = 148;
  const composites = [];
  for (let i = 0; i < renderedPngs.length; i++) {
    const r = Math.floor(i / cols), c = i % cols;
    const resized = await sharp(renderedPngs[i].buf).resize(104, 104).png().toBuffer();
    composites.push({ input: resized, left: c * cellW + 14, top: r * cellH + 10 });
    const labelSvg = Buffer.from(`<svg width="${cellW}" height="28"><text x="${cellW / 2}" y="18" text-anchor="middle" fill="#cbd5e1" font-family="Segoe UI, Arial, sans-serif" font-size="13">${renderedPngs[i].id}</text></svg>`);
    composites.push({ input: labelSvg, left: c * cellW, top: r * cellH + 116 });
  }
  await sharp({
    create: { width: cols * cellW, height: rows * cellH, channels: 4, background: { r: 12, g: 15, b: 20, alpha: 1 } },
  }).composite(composites).png().toFile(fileURLToPath(new URL('thumbnails_contact_sheet.png', workDir)));

  console.log(JSON.stringify({
    thumbnailCount: manifest.thumbnails.length,
    thumbnailsTotalKB: Math.round(manifest.thumbnailsTotalBytes / 1024),
    firstScreenTextures: manifest.firstScreen.length,
    firstScreenKB: Math.round(bytes / 1024),
  }));
} finally {
  await browser.close();
  server.close();
  await vite.close();
}
