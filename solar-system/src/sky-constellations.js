import * as THREE from 'three';
import './sky-constellations.css';
import { equatorialDirection } from './sky-coordinates.js';
import {
  CONSTELLATIONS,
  NAMED_STARS,
  MESSIER_OBJECTS,
  DEEP_SKY_PORTALS,
  skyDirectionWorld,
  buildConstellationLineGeometry,
  buildCelestialGridGeometries,
} from './sky-constellations-data.js';

export {
  CONSTELLATIONS,
  NAMED_STARS,
  MESSIER_OBJECTS,
  DEEP_SKY_PORTALS,
  skyDirectionWorld,
  buildConstellationLineGeometry,
  buildCelestialGridGeometries,
};

const LINE_VERTEX = `
  uniform mat3 uSkyRotation;
  void main() {
    vec3 direction = mat3(viewMatrix) * uSkyRotation * position;
    gl_Position = projectionMatrix * vec4(direction, 1.0);
    gl_Position.z = gl_Position.w * 0.999998;
  }
`;

const LINE_FRAGMENT = `
  uniform float uOpacity;
  uniform vec3 uColor;
  void main() {
    if (uOpacity <= 0.004) discard;
    gl_FragColor = vec4(uColor, uOpacity);
  }
`;

/**
 * Create a self-contained IAU constellation stick-figure + bright star + Deep-Sky Portal
 * overlay that mounts cleanly into either the Solar System orbit view or a SurfaceView.
 */
export function createConstellationOverlay({
  scene,
  host,
  isSurface = false,
  onBeforeNavigate,
  onStateChange,
}) {
  const group = new THREE.Group();
  group.name = 'IAU Constellations';
  group.renderOrder = -998;
  group.visible = false;

  const rotation = new THREE.Matrix3();
  const makeLineMaterial = (r, g, b) => new THREE.ShaderMaterial({
    uniforms: {
      uSkyRotation: { value: rotation },
      uOpacity: { value: 0 },
      uColor: { value: new THREE.Vector3(r, g, b) },
    },
    vertexShader: LINE_VERTEX,
    fragmentShader: LINE_FRAGMENT,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });

  const geometry = buildConstellationLineGeometry();
  const material = makeLineMaterial(0.56, 0.78, 0.98);
  const lines = new THREE.LineSegments(geometry, material);
  lines.name = 'IAU Constellation Lines';
  lines.frustumCulled = false;
  lines.renderOrder = -998;
  group.add(lines);

  const { eqGeo, eclGeo } = buildCelestialGridGeometries();
  const eqMat = makeLineMaterial(0.45, 0.66, 0.90);
  const eqLines = new THREE.LineSegments(eqGeo, eqMat);
  eqLines.name = 'J2000 Equatorial Grid';
  eqLines.frustumCulled = false;
  eqLines.renderOrder = -999;
  group.add(eqLines);

  const eclMat = makeLineMaterial(0.96, 0.74, 0.36);
  const eclLines = new THREE.LineSegments(eclGeo, eclMat);
  eclLines.name = 'J2000 Ecliptic Circle';
  eclLines.frustumCulled = false;
  eclLines.renderOrder = -998;
  group.add(eclLines);

  scene.add(group);

  const layer = document.createElement('div');
  layer.className = 'sky-atlas-layer';
  layer.setAttribute('aria-label', '星座与深空目标');
  layer.hidden = true;
  host.append(layer);

  const card = document.createElement('section');
  card.className = 'sky-portal-card';
  card.setAttribute('role', 'region');
  card.setAttribute('aria-labelledby', 'sky-portal-card-title');
  card.hidden = true;
  card.innerHTML = `
    <div class="sky-portal-card-head">
      <div>
        <span class="sky-portal-card-eyebrow"></span>
        <h3 id="sky-portal-card-title"></h3>
      </div>
      <button type="button" class="sky-portal-card-close" aria-label="关闭深空目标资料">×</button>
    </div>
    <div class="sky-portal-card-meta"></div>
    <p class="sky-portal-card-summary"></p>
    <a class="sky-portal-card-go" href="#"></a>
  `;
  host.append(card);

  const cardClose = card.querySelector('.sky-portal-card-close');
  const cardEyebrow = card.querySelector('.sky-portal-card-eyebrow');
  const cardTitle = card.querySelector('#sky-portal-card-title');
  const cardMeta = card.querySelector('.sky-portal-card-meta');
  const cardSummary = card.querySelector('.sky-portal-card-summary');
  const cardGo = card.querySelector('.sky-portal-card-go');

  let activePortal = null;
  let activeButton = null;
  let enabled = false;
  let disposed = false;

  const closeCard = (restoreFocus = false) => {
    const prev = activeButton;
    activePortal = null;
    activeButton = null;
    card.hidden = true;
    if (restoreFocus && prev?.isConnected && !prev.hidden) prev.focus({ preventScroll: true });
    onStateChange?.();
  };

  const openPortal = (portal, button) => {
    activePortal = portal;
    activeButton = button;
    cardEyebrow.textContent = `${portal.catalog} · ${portal.constellation}`;
    cardTitle.textContent = portal.name;
    cardMeta.innerHTML = `<span>RA ${portal.raLabel}</span><span>Dec ${portal.decLabel}</span><span>${portal.distance}</span>`;
    cardSummary.textContent = portal.summary;
    cardGo.textContent = `${portal.action} ↗`;
    cardGo.setAttribute('href', portal.href);
    card.hidden = false;
    cardGo.focus({ preventScroll: true });
    onStateChange?.();
  };

  const events = new AbortController();
  cardClose.addEventListener('click', () => closeCard(true), { signal: events.signal });
  cardGo.addEventListener('click', (event) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onBeforeNavigate?.(activePortal);
    window.dispatchEvent(new Event('space-atlas:leaving'));
    location.assign(cardGo.getAttribute('href'));
  }, { signal: events.signal });

  const constellationNodes = CONSTELLATIONS.map((entry) => {
    const el = document.createElement('span');
    el.className = 'sky-atlas-constellation';
    el.textContent = entry.name;
    el.hidden = true;
    layer.append(el);
    return { entry, el, eq: equatorialDirection(entry.center[0], entry.center[1]) };
  });

  const starNodes = NAMED_STARS.map((entry) => {
    const el = document.createElement('span');
    el.className = 'sky-atlas-star';
    el.textContent = entry.name;
    el.hidden = true;
    layer.append(el);
    return { entry, el, eq: equatorialDirection(entry.ra, entry.dec) };
  });

  const messierNodes = MESSIER_OBJECTS.filter((entry) => !entry.portalId).map((entry) => {
    const el = document.createElement('span');
    el.className = 'sky-atlas-messier';
    el.textContent = `${entry.id} ${entry.name}`;
    el.hidden = true;
    layer.append(el);
    return { entry, el, eq: equatorialDirection(entry.ra, entry.dec) };
  });

  const portalNodes = DEEP_SKY_PORTALS.map((entry) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sky-atlas-portal';
    btn.dataset.portal = entry.id;
    btn.setAttribute('aria-label', `${entry.name}（${entry.catalog}）`);
    btn.innerHTML = `<span class="sky-atlas-portal-diamond" aria-hidden="true"></span><span>${entry.name}</span><span class="sky-atlas-portal-code">${entry.catalog.split(' ')[0]}</span>`;
    btn.hidden = true;
    btn.addEventListener('click', () => openPortal(entry, btn), { signal: events.signal });
    layer.append(btn);
    return { entry, el: btn, eq: equatorialDirection(entry.ra, entry.dec) };
  });

  const viewDir = new THREE.Vector3();
  const worldDir = new THREE.Vector3();
  const projected = new THREE.Vector3();
  const camForward = new THREE.Vector3();
  const camPos = new THREE.Vector3();

  function setEnabled(next) {
    const value = Boolean(next);
    if (enabled === value) return;
    enabled = value;
    group.visible = enabled;
    layer.hidden = !enabled;
    if (!enabled) closeCard(false);
    onStateChange?.();
  }

  /**
   * Update 3D line rotation/opacity and 2D screen-space labels.
   * In SurfaceView, `occluded(worldDirection)` hides labels below local terrain/horizon.
   */
  function update({
    skyRotation,
    camera,
    width,
    height,
    visibility = 1,
    occluded = null,
    safeTop = 76,
    safeBottom = 148,
    safeSide = 24,
  }) {
    if (disposed || !enabled || !skyRotation || !camera || !(width > 0) || !(height > 0)) {
      group.visible = false;
      layer.hidden = true;
      return { portalsVisible: 0, constellationsVisible: 0 };
    }

    const alpha = Math.max(0, Math.min(1, visibility));
    if (alpha < 0.04) {
      group.visible = false;
      layer.hidden = true;
      return { portalsVisible: 0, constellationsVisible: 0 };
    }

    group.visible = true;
    layer.hidden = false;
    rotation.copy(skyRotation);
    material.uniforms.uOpacity.value = (isSurface ? 0.36 : 0.24) * alpha;
    eqMat.uniforms.uOpacity.value = (isSurface ? 0.14 : 0.08) * alpha;
    eclMat.uniforms.uOpacity.value = (isSurface ? 0.24 : 0.16) * alpha;

    camera.getWorldDirection(camForward);
    camera.getWorldPosition(camPos);

    const occupied = [];
    const canPlace = (x, y, halfW, halfH) => {
      if (x - halfW < safeSide || x + halfW > width - safeSide || y - halfH < safeTop || y + halfH > height - safeBottom) {
        return false;
      }
      for (const box of occupied) {
        if (Math.abs(x - box.x) < halfW + box.hw && Math.abs(y - box.y) < halfH + box.hh) {
          return false;
        }
      }
      occupied.push({ x, y, hw: halfW, hh: halfH });
      return true;
    };

    const projectInfinity = (eqVec) => {
      worldDir.copy(eqVec).applyMatrix3(skyRotation).normalize();
      if (worldDir.dot(camForward) <= 0.05) return null;
      if (occluded && occluded(worldDir)) return null;
      // Project a far point along worldDir from the camera's world position
      viewDir.copy(camPos).addScaledVector(worldDir, 500);
      projected.copy(viewDir).project(camera);
      if (projected.z < -1 || projected.z > 1) return null;
      return {
        x: (projected.x * 0.5 + 0.5) * width,
        y: (-projected.y * 0.5 + 0.5) * height,
      };
    };

    let portalsVisible = 0;
    let constellationsVisible = 0;

    // 1. Deep-Sky Portals get highest priority (never dropped by star names)
    for (const node of portalNodes) {
      const pt = projectInfinity(node.eq);
      if (pt && canPlace(pt.x, pt.y, 76, 26)) {
        node.el.hidden = false;
        node.el.style.left = `${pt.x.toFixed(1)}px`;
        node.el.style.top = `${pt.y.toFixed(1)}px`;
        node.el.style.opacity = String(Math.min(1, 0.35 + 0.65 * alpha).toFixed(2));
        portalsVisible++;
      } else {
        node.el.hidden = true;
      }
    }

    // 2. Constellation names
    const compact = width < 560 || height < 500;
    for (const node of constellationNodes) {
      const pt = projectInfinity(node.eq);
      if (pt && canPlace(pt.x, pt.y, compact ? 42 : 48, 16)) {
        node.el.hidden = false;
        node.el.style.left = `${pt.x.toFixed(1)}px`;
        node.el.style.top = `${pt.y.toFixed(1)}px`;
        node.el.style.opacity = String((0.88 * alpha).toFixed(2));
        constellationsVisible++;
      } else {
        node.el.hidden = true;
      }
    }

    // 3. Brightest navigational stars (shown cleanly where space permits)
    const maxStars = compact ? 6 : 16;
    let starsShown = 0;
    for (const node of starNodes) {
      if (starsShown >= maxStars) { node.el.hidden = true; continue; }
      const pt = projectInfinity(node.eq);
      if (pt && canPlace(pt.x + 24, pt.y, 34, 12)) {
        node.el.hidden = false;
        node.el.style.left = `${pt.x.toFixed(1)}px`;
        node.el.style.top = `${pt.y.toFixed(1)}px`;
        node.el.style.opacity = String((0.76 * alpha).toFixed(2));
        starsShown++;
      } else {
        node.el.hidden = true;
      }
    }

    // 4. Classic Messier / NGC deep-sky catalog targets (where space permits)
    const maxMessier = compact ? 5 : 12;
    let messierShown = 0;
    for (const node of messierNodes) {
      if (messierShown >= maxMessier) { node.el.hidden = true; continue; }
      const pt = projectInfinity(node.eq);
      if (pt && canPlace(pt.x, pt.y, compact ? 48 : 58, 12)) {
        node.el.hidden = false;
        node.el.style.left = `${pt.x.toFixed(1)}px`;
        node.el.style.top = `${pt.y.toFixed(1)}px`;
        node.el.style.opacity = String((0.78 * alpha).toFixed(2));
        messierShown++;
      } else {
        node.el.hidden = true;
      }
    }

    return { portalsVisible, constellationsVisible, starsShown, messierShown };
  }

  return {
    group,
    get enabled() { return enabled; },
    get cardOpen() { return !card.hidden; },
    setEnabled,
    closeCard,
    update,
    dispose() {
      if (disposed) return;
      disposed = true;
      events.abort();
      scene.remove(group);
      geometry.dispose();
      material.dispose();
      eqGeo.dispose();
      eqMat.dispose();
      eclGeo.dispose();
      eclMat.dispose();
      layer.remove();
      card.remove();
    },
  };
}
