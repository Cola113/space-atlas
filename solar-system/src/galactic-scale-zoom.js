import * as THREE from 'three';
import './galactic-scale-zoom.css';
import { equatorialDirection } from './sky-coordinates.js';

const DEG = Math.PI / 180;

// Real Gaia DR3 / Hipparcos solar neighborhood stars (J2000 RA/Dec & parallax distance in light-years).
// Mapped onto a logarithmic 3D shell beyond the Kuiper Belt / Oort Cloud display horizon so zooming
// far out from the Solar System reveals real nearby stars and Milky Way scale cues smoothly.
export const NEARBY_STARS = Object.freeze([
  { id: 'proxima', name: '比邻星', distLy: 4.24, raDeg: 217.429, decDeg: -62.679, color: '#ffad7a', spectral: 'M5.5Ve' },
  { id: 'barnard', name: '巴纳德星', distLy: 5.96, raDeg: 269.452, decDeg: 4.693, color: '#ff9268', spectral: 'M4Ve' },
  { id: 'wolf359', name: '沃尔夫 359', distLy: 7.86, raDeg: 164.120, decDeg: 7.015, color: '#ff7e5f', spectral: 'M6V' },
  { id: 'sirius', name: '天狼星', distLy: 8.60, raDeg: 101.287, decDeg: -16.716, color: '#cfe8ff', spectral: 'A1V' },
  { id: 'eps-eri', name: '波江座 ε（天苑四）', distLy: 10.48, raDeg: 53.233, decDeg: -9.458, color: '#ffd29a', spectral: 'K2V' },
  { id: 'procyon', name: '南河三', distLy: 11.46, raDeg: 114.825, decDeg: 5.225, color: '#fff4dc', spectral: 'F5IV-V' },
  { id: 'tau-ceti', name: '天仓五', distLy: 11.91, raDeg: 26.017, decDeg: -15.937, color: '#ffe0a8', spectral: 'G8V' },
  { id: 'altair', name: '牛郎星', distLy: 16.73, raDeg: 297.696, decDeg: 8.868, color: '#e6f0ff', spectral: 'A7V' },
  { id: 'vega', name: '织女星', distLy: 25.04, raDeg: 279.235, decDeg: 38.784, color: '#c4e2ff', spectral: 'A0V' },
  { id: 'fomalhaut', name: '北落师门', distLy: 25.13, raDeg: 344.413, decDeg: -29.622, color: '#dcecff', spectral: 'A3V' },
  { id: 'arcturus', name: '大角星', distLy: 36.7, raDeg: 213.915, decDeg: 19.182, color: '#ffb870', spectral: 'K1.5III' },
  { id: 'trappist1', name: 'TRAPPIST-1（7 颗岩质行星）', distLy: 40.66, raDeg: 346.622, decDeg: -5.041, color: '#ff7052', spectral: 'M8V', href: '/pillars-of-creation/?mode=trappist1' },
  { id: 'capella', name: '五车二', distLy: 42.9, raDeg: 79.172, decDeg: 45.998, color: '#ffe49e', spectral: 'G8III' },
  { id: 'aldebaran', name: '毕宿五', distLy: 65.3, raDeg: 68.980, decDeg: 16.509, color: '#ffa55c', spectral: 'K5III' },
]);

/**
 * Determine human-readable cosmic scale tier from camera distance in Solar System scene units.
 */
export function scaleRegimeForDistance(camDistance) {
  if (camDistance < 1650) return null; // Normal Solar System overview stays completely uncluttered
  if (camDistance < 2150) return { tier: '柯伊伯带与日球层外缘', span: '30 – 170 AU', note: '旅行者 1 号已越过日球层顶' };
  if (camDistance < 2750) return { tier: '奥尔特云过渡区', span: '2,000 – 100,000 AU（~1 光年）', note: '太阳引力束缚外缘示意' };
  return { tier: '太阳近邻恒星 · 猎户旋臂', span: '4.2 – 65 光年 · 距银心 2.67 万光年', note: 'Gaia DR3 真实方向 · 对数距离示意' };
}

/**
 * Mount the Solar System -> Oort Cloud -> Nearby Stars -> Milky Way zoom transition layer.
 * Zero GPU work when camera is inside the normal planetary overview (< 400 units).
 */
export function createGalacticScaleZoom({ scene, host, eclipticRotation, onExplore }) {
  const group = new THREE.Group();
  group.name = 'Galactic Scale Zoom Transition';
  group.visible = false;
  scene.add(group);

  // 1. Subtle Oort Cloud boundary shell (dust ring + meridional halo at r = 560 units)
  const oortCount = 1400;
  const oortPos = new Float32Array(oortCount * 3);
  let seed = 133791;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < oortCount; i++) {
    const u = rnd() * 2 - 1;
    const phi = rnd() * Math.PI * 2;
    const r = 820 + rnd() * 440;
    const s = Math.sqrt(Math.max(0, 1 - u * u));
    oortPos[i * 3] = r * s * Math.cos(phi);
    oortPos[i * 3 + 1] = r * u;
    oortPos[i * 3 + 2] = r * s * Math.sin(phi);
  }
  const oortGeo = new THREE.BufferGeometry();
  oortGeo.setAttribute('position', new THREE.BufferAttribute(oortPos, 3));
  const oortMat = new THREE.PointsMaterial({
    color: '#88b4e6',
    size: 2.2,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });
  const oortCloud = new THREE.Points(oortGeo, oortMat);
  oortCloud.frustumCulled = false;
  group.add(oortCloud);

  // 2. Nearby stars in 3D space (real J2000 directions rotated to scene ecliptic, log-scaled radial shell 640..1250)
  const layer = document.createElement('div');
  layer.className = 'galactic-zoom-layer';
  layer.hidden = true;
  host.append(layer);

  const hud = document.createElement('div');
  hud.className = 'galactic-scale-hud';
  hud.setAttribute('role', 'status');
  hud.setAttribute('aria-live', 'polite');
  hud.hidden = true;
  hud.innerHTML = `<span class="galactic-scale-dot" aria-hidden="true"></span><strong></strong><span></span>`;
  host.append(hud);
  const hudTitle = hud.querySelector('strong');
  const hudSpan = hud.querySelector('span:last-child');

  const explore = document.createElement('button');
  explore.textContent = '进入银河系漫游 ›';
  explore.className = 'galactic-explore';
  explore.onclick = onExplore;
  hud.append(explore);

  const starGeo = new THREE.SphereGeometry(8.5, 12, 12);
  const starItems = NEARBY_STARS.map((star) => {
    const dir = equatorialDirection(star.raDeg * DEG, star.decDeg * DEG).applyMatrix3(eclipticRotation).normalize();
    const radius = 1120 + Math.log2(star.distLy / 3.0) * 230;
    const pos = dir.multiplyScalar(radius);

    const mat = new THREE.MeshBasicMaterial({
      color: star.color,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      toneMapped: false,
    });
    const mesh = new THREE.Mesh(starGeo, mat);
    mesh.position.copy(pos);
    group.add(mesh);

    // Thin radial tether line toward solar origin for 3D depth perception
    const lineGeo = new THREE.BufferGeometry().setFromPoints([
      pos.clone().multiplyScalar(0.72),
      pos.clone(),
    ]);
    const lineMat = new THREE.LineBasicMaterial({
      color: star.color,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const line = new THREE.Line(lineGeo, lineMat);
    group.add(line);

    const el = star.href ? document.createElement('a') : document.createElement('span');
    el.className = star.href ? 'galactic-star-tag is-portal' : 'galactic-star-tag';
    if (star.href) el.href = star.href;
    el.innerHTML = `${star.name}<small>${star.distLy} ly</small>`;
    el.hidden = true;
    layer.append(el);

    return { star, pos, mesh, mat, line, lineGeo, lineMat, el };
  });

  const projected = new THREE.Vector3();
  const camPos = new THREE.Vector3();
  let lastTier = '';
  let disposed = false;

  function update({ camera, width, height, hidden = false, focusedBodyId = null }) {
    if (disposed) return;
    if (hidden || focusedBodyId) {
      group.visible = false;
      layer.hidden = true;
      hud.hidden = true;
      return;
    }
    camera.getWorldPosition(camPos);
    const dist = camPos.length();
    const regime = scaleRegimeForDistance(dist);

    if (regime) {
      if (lastTier !== regime.tier) {
        lastTier = regime.tier;
        hudTitle.textContent = regime.tier;
        hudSpan.textContent = `${regime.span} · ${regime.note}`;
      }
      explore.hidden = dist < 2250;
      hud.hidden = false;
    } else {
      hud.hidden = true;
      lastTier = '';
    }

    const oortAlpha = THREE.MathUtils.smoothstep(dist, 1800, 2350) * (1 - THREE.MathUtils.smoothstep(dist, 3100, 3800) * 0.45);
    const starAlpha = THREE.MathUtils.smoothstep(dist, 2250, 2850);
    if (oortAlpha <= 0.005 && starAlpha <= 0.005) {
      group.visible = false;
      layer.hidden = true;
      return;
    }

    group.visible = true;
    oortMat.opacity = oortAlpha * 0.42;
    layer.hidden = starAlpha <= 0.08;

    for (const item of starItems) {
      item.mat.opacity = starAlpha * 0.92;
      item.lineMat.opacity = starAlpha * 0.24;
      if (starAlpha <= 0.08) {
        item.el.hidden = true;
        continue;
      }
      projected.copy(item.pos).project(camera);
      if (projected.z >= -1 && projected.z <= 1 && Math.abs(projected.x) < 0.94 && Math.abs(projected.y) < 0.88) {
        const sx = (projected.x * 0.5 + 0.5) * width;
        const sy = (-projected.y * 0.5 + 0.5) * height;
        item.el.style.transform = `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px) translate(-50%, -140%)`;
        item.el.style.opacity = String(Math.min(1, starAlpha * 1.15));
        item.el.hidden = false;
      } else {
        item.el.hidden = true;
      }
    }
  }

  return {
    update,
    dispose() {
      if (disposed) return;
      disposed = true;
      oortGeo.dispose();
      oortMat.dispose();
      starGeo.dispose();
      for (const item of starItems) {
        item.mat.dispose();
        item.lineGeo.dispose();
        item.lineMat.dispose();
      }
      scene.remove(group);
      layer.remove();
      hud.remove();
    },
  };
}
