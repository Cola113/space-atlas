import "../../platform/tokens.css";
import "./style.css";
import "./controls-layout.css";
import { mountNavigation } from "../../platform/navigation.ts";
import { scenes } from "../../platform/scenes.js";
import { readSession, rememberScene } from "../../platform/session.ts";
import { copyObservationLink, observationURL, readObservationShare } from "../../platform/share-state.ts";
import { mountSceneLoader } from "../../platform/loader.ts";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import {
  createIcons,
  Orbit,
  GalleryHorizontalEnd,
  Info,
  Maximize,
  Minimize,
  ArrowUpRight,
  ArrowLeft,
  ScanSearch,
  History,
  Tags,
  Plus,
  Minus,
  Scan,
  Pause,
  Play,
  X,
  Waves,
  Zap,
  Crosshair,
  MapPin,
  SunMoon,
  MoonStar,
  Layers,
  Sparkles,
  Shuffle,
  Link2,
} from "lucide";
import { experiments, momentViews, shotMoments } from './experiment-catalog.js';
import { bodies } from "./data.js";
import { createKeelerApproach } from './keeler-approach.js';
import { MAX_ORBIT_DISTANCE, overviewFraming } from "./overview-camera.js";
import { createDynamics, activityProfiles } from "./dynamics.js";
import { createSolarCorona } from "./solar-corona.js";
import { createLandmarks, landmarks } from "./landmarks.js";
import { landingSites, defaultSiteId, resolveLandingSite, surfaceFrame, horizonAngles } from "./surface/geometry.js";
import { MIN_MAGNIFICATION, MAX_MAGNIFICATION } from "./surface/lens.js";
import {
  SONGBIRD_DEFAULT_TIMESTAMP,
  easterEggLandingSites,
  isSongbird2077Active,
  computeEarthMoonL1Display,
  matchesSongbirdQuery,
  createCrystalPalaceMesh,
} from "./easter-eggs/songbird-2077.js";
import {
  cameraPath,
  occludedByBody,
  smoothProgress,
} from "./camera-navigation.js";
import { updateDisplayState, syncVisibleOrbitGuides } from './orbits.js';
import {
  createOrbitSharedUniforms,
  setOrbitResolution,
  createOrbitTrack,
  createOrbitMarkers,
  pickOrbit,
  isRetrogradeOrbit,
  formatOrbitMarkerInfo,
} from './orbit-renderer.js';
import { physicalState, ephemerisBodyIds, AU_KM } from './physics/state.js';
import { ObservationGate } from './physics/observation-gate.js';
import { bindPhysicalSun } from './physical-lighting.js';
import { RotationFollow, restoreFollowRotation } from './camera-follow.js';
import { physicalData } from "./physical-scale.js";
import { landableBodyIds } from './surface/sites.js';
import { catalogSections, dockCatalogs, dockCatalogFor, matchesCatalog, proximityCatalog, satelliteSystems, systemMembers, systemName } from './catalog.js';
import { baseTextureKey } from './body-textures.js';
import { createBodyGeometry, createNarrowRing } from './body-geometry.js';
import { loadBodyShape, shapeDataUrl, shapeQueue } from './body-models.js';
import { createMoonTransitSystem, createMoonTransitUniforms } from './moon-transits.js';
import { createMoonTransitDiscs } from './moon-transit-discs.js';
import { createRingSystemGeometry, overviewRingSystems, overviewRingSystemFor as ringSystemFor } from './ring-overview.js';
import { createObservedClouds } from "./observed-clouds.js";
import { EARTH_CLOUD_SCALE } from "./earth-clouds.js";
import { physicalSubsolarPoint } from './earth-observation.js';
import { createStarfield } from "./starfield.js";
import { skyRotation, equatorialDirection } from "./sky-coordinates.js";
import { SunPosition } from "astronomy-engine";
import { showerAt } from "./ambient/showers.js";
import { JUPITER_POLAR_MAP_URLS } from "./jupiter-weather.js";
import { SATURN_POLAR_MAP_URLS } from "./saturn-weather.js";
import { bindTitanGlint } from './titan-glint.js';
import { hasPlanetaryAtmosphere, createPlanetaryAtmosphereShell } from './planetary-atmosphere.js';
import {
  MOMENT_GROUPS,
  CELESTIAL_MOMENTS,
  momentById,
  pickRandomMoment,
  computeMomentCameraOffset,
} from './celestial-moments.js';
import { FrameWorkQueue } from './resource-queue.js';
import { createTextureResources, firstScreenTextures, firstScreenIds, textureRoot } from './texture-resources.js';
import { ResourceRetries } from './resource-retries.js';
import { highTextureCandidates, largeTextureKeys, optimizedBaseTextures } from './texture-variants.js';
import { simulationElapsed, simulationRates, defaultSimulationRate, restoreSimulationRate,
  initialSimulationDate, restoreSimulationDate, formatSimulationRate, simulationRateEquivalent, restoreSimulationDirection, simulationDirectionLabel } from "./simulation-time.js";
import { DATA_FIRST_YEAR, DATA_LAST_YEAR, maxMonthIndex, clampMonthIndex, dateFromIndex, dateLabel, dateLabelFromDate, indexFromDate, indexFromYear } from "./time-jump.js";

const icons = {
  Orbit,
  GalleryHorizontalEnd,
  Info,
  Maximize,
  Minimize,
  ArrowUpRight,
  ArrowLeft,
  ScanSearch,
  History,
  Tags,
  Plus,
  Minus,
  Scan,
  Pause,
  Play,
  X,
  Waves,
  Zap,
  Crosshair,
  MapPin,
  SunMoon,
  MoonStar,
  Layers,
  Sparkles,
  Shuffle,
  Link2,
};
const $ = (id) => document.getElementById(id);
const refreshIcons = () =>
  createIcons({ icons, attrs: { "aria-hidden": "true" } });
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
const initialDate = initialSimulationDate();
const GALACTIC_MAX_DISTANCE = 3600;
const state = {
  selected: null,
  close: false,
  playing: !reducedMotion,
  speed: defaultSimulationRate,
  direction: 1,
  orbits: true,
  labels: false,
  constellations: false,
  spacecraft: false,
  liveClock: false,
  atlas: false,
  date: initialDate,
  ready: false,
  dynamics: true,
  followRotation: false,
  activityRate: 1,
  nightLights: true,
  shadows: true,
  nightView: false,
  system: false,
  catalog: "planets",
  mainCatalog: "planets",
  observedEarth: false,
  solarFilter: "continuum",
};
const objects = new Map();
const highTextures = new Map();
const highInFlight = new Map();
const failedTextures = new Set();
const textureResources = createTextureResources(configureTexture);
const frameWork = new FrameWorkQueue(requestOrbitFrame);
const textureFailures = new ResourceRetries();
const backgroundRetries = new ResourceRetries();
let retryTimer, retryGate;
const baseJobs = new Map();
const baseTextureJobs = new Map();
const loadedBaseTextures = new Set();
const baseTexturePriorities = new Map();
const textureMap = new Map();
const uploadJobs = new Map();
let onlineRetryHandler = null;
const detailSphere = new THREE.SphereGeometry(1, 112, 80);
let thumbnailObserver;
let backgroundStarted = false;
let focusTimer = null;
let ringDetails = null;
let ringDetailJob = null;
const ringedBodies = Object.keys(overviewRingSystems);
const DEFERRED_OVERVIEW_WEATHER_ORDER = ['saturn', 'jupiter', 'mars', 'venus', 'uranus', 'neptune'];
const DEFERRED_OVERVIEW_WEATHER_SET = new Set(DEFERRED_OVERVIEW_WEATHER_ORDER);
const surfaceShaderJobs = new Map();
let orbitFrame = 0;
let constellationOverlay = null;
let constellationLoading = false;
let spacecraftLayer = null;
let spacecraftLoading = false;
let galaxyRoam = null;
let galaxyLoading = false;
let galaxyTargets;
let galacticZoom = null;
let galacticZoomLoading = false;
let shortcutsDialog = null;
let scaleComparator = null;
let commandPalette = null;
let observationLab = null;
let frontierLens = null;
let jovianImpact = null, jovianLoading = false, jovianRetry = 0;
let ambientEvents = null, ambientLoading = false, ambientRetry = 0;
let observationLabOpening = false;
let observationLabActive = false;
let firstFrameAt = null;
let interactiveAt = null;
let renderedFrames = 0;
let shadersReady = false;
let shaderCompileMs = null;
let skyPrewarm = null;
let firstRenderMs = null;
let sceneLoader = null;
let scene,
  camera,
  renderer,
  controls,
  starfield,
  belt,
  kuiperBelt,
  sunLight,
  keyLight,
  fillLight,
  ambientLight,
  dynamics,
  solarCorona,
  moonTransits,
  moonTransitDiscs,
  landmarkView,
  orbitSharedUniforms,
  orbitMarkers,
  crystalPalaceOrbit,
  songbirdBrief,
  songbirdRadio;
let dockHoveredId = null;
let canvasHoveredId = null;
let canvasHoverKind = null;
let hoveredMarker = null;
let hoverPointerX = 0;
let hoverPointerY = 0;
let orbitsAnimating = false;
const crystalPalaceSunDir = new THREE.Vector3(1, 0, 0);
let songbird2077WasActive = false;
let songbirdClock = 0;
const rotationFollow = new RotationFollow();
const keelerApproach = createKeelerApproach();
let observationGate = null, observationKey = null, sharedFrame = null, pendingArrival = null;
let observedClouds;
let observationSecond = -1;
let observedSun = null;
let flight = null;
let lastFrame = 0;
let lastActivityUi = 0;
let width = innerWidth;
let height = innerHeight;
let mobile = width <= 760;
let toastTimeout;
let viewOffset = new THREE.Vector2();
let viewBank = 0;
let contextLost = false;
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const scratch = new THREE.Vector3();
const cameraRight = new THREE.Vector3();
const cameraUp = new THREE.Vector3();
const epochDate = new Date(state.date);
let disposed = false;
let surfaceView = null;
let landingBusy = false;
let landmarkFollow = null;
let photoGallery = null;
let photoGalleryJob = null;
let beltsJob = null;
let songbirdJob = null;
let landmarkTrackingDirection = null;
let landmarkTrackingExtent = 1;
let manualCatalogZone = null;
let surfaceOrbitPose = null;
let momentsOpener = null;
let momentBusy = false;
let activeMomentGroup = "all";
let lastRandomMomentId = null;

function saveObservation() {
  const body = objects.get(state.selected);
  const center = body?.root.position || new THREE.Vector3();
  return {
    selected: state.selected, system: state.system, close: state.close, catalog: state.catalog, mainCatalog: state.mainCatalog,
    playing: state.playing, speed: state.speed, direction: state.direction, speedUnit: "realtime", orbits: state.orbits, labels: state.labels,
    dynamics: state.dynamics, followRotation: landmarkFollow ?? state.followRotation, activityRate: state.activityRate,
    nightLights: state.nightLights, shadows: state.shadows, nightView: state.nightView,
    observedEarth: state.observedEarth, solarFilter: state.solarFilter, date: state.date, timelineEpoch: initialDate,
    offset: (flight?.endOffset || surfaceOrbitPose?.offsetFromBody || camera.position.clone().sub(center)).toArray(),
    portrait: width < height,
    layerVisible: body?.layerVisible,
  };
}

function restoreObservation() {
  const saved = readSession("solar-system");
  if (!saved) return;
  for (const key of ["playing", "orbits", "labels", "dynamics", "nightLights", "shadows"])
    if (typeof saved[key] === "boolean") state[key] = saved[key];
  state.followRotation = restoreFollowRotation(saved);
  state.speed = restoreSimulationRate(saved);
  state.direction = restoreSimulationDirection(saved);
  if ([0.5, 1, 2, 4].includes(saved.activityRate)) state.activityRate = saved.activityRate;
  state.date = restoreSimulationDate(saved, state.date);
  if (typeof saved.observedEarth === "boolean") {
    $("cloud-mode").value = saved.observedEarth ? "observed" : "simulation";
    $("cloud-mode").dispatchEvent(new Event("change"));
  }
  if (saved.solarFilter === "halpha" || saved.solarFilter === "continuum") {
    state.solarFilter = dynamics?.setSolarFilter(saved.solarFilter) || saved.solarFilter;
  }
  updatePositions();
  if (objects.has(saved.selected)) {
    if (saved.system && familyOf(objects.get(saved.selected))) selectSystem(saved.selected);
    else {
      selectBody(saved.selected);
      if (saved.nightView && saved.selected === "earth") $("night-view").click();
      if (saved.close) toggleClose();
      if (typeof saved.layerVisible === "boolean") setLayer(saved.layerVisible);
    }
  }
  if (dockCatalogs.some(catalog => catalog.id === saved.catalog)) setCatalog(saved.catalog);
  if (dockCatalogs.some(catalog => catalog.id === saved.mainCatalog && !catalog.id.startsWith('system:'))) state.mainCatalog = saved.mainCatalog;
  if (isEarthObservation()) syncObservedEarth();
  if (Array.isArray(saved.offset) && saved.offset.length === 3 && saved.offset.every(n => Number.isFinite(n) && Math.abs(n) < 1e5)) {
    const offset = new THREE.Vector3().fromArray(saved.offset);
    if (offset.length() > 0.1) {
      const body = objects.get(state.selected);
      if (saved.portrait !== (width < height)) offset.setLength(body ? currentFocusOffset(body).length() : overviewPosition().length());
      flight = null; pendingArrival = null;
      controls.target.copy(body?.root.position || new THREE.Vector3());
      camera.position.copy(controls.target).add(offset);
      viewOffset.copy(desiredOffset());
      applyViewOffset();
      controls.update();
      applyDistanceLimits();
    }
  }
  for (const [id, key] of [["orbit-toggle", "orbits"], ["label-toggle", "labels"], ["activity-toggle", "dynamics"]]) {
    $(id).classList.toggle("active", state[key]);
    $(id).setAttribute("aria-pressed", String(state[key]));
  }
  updateDisplaySettings();
  updateTimeRateUi();
  $("activity-rate").value = String(state.activityRate);
  dynamics.setEnabled(state.dynamics);
  dynamics.setRate(state.activityRate);
  setSceneVisibility(); updatePlayButton(); updateObservationTools(); updateSimulationDate();
}

const sharePolicy = {
  rates: simulationRates, defaultRate: defaultSimulationRate, dateLimit: 8e13,
  zoomRange: [MIN_MAGNIFICATION, MAX_MAGNIFICATION],
  validBody: id => bodies.some(body => body.id === id),
  validLandmark: (body, id) => Boolean(landmarks[body]?.some(feature => feature.id === id)),
  validSite: (id, date) => {
    const site = resolveLandingSite(id);
    return site?.siteId === id && (!site.easterEgg || isSongbird2077Active(date));
  },
};

function shareFrameDistance(body) {
  return (body ? currentFocusOffset(body) : overviewPosition()).length();
}

async function shareOrbit() {
  const body = objects.get(state.selected);
  if (body && !body.physicalAvailable) {
    toast("星历准备完成后即可复制当前观测链接。");
    return;
  }
  const center = body?.root.position || new THREE.Vector3();
  const link = observationURL(location.origin, {
    kind: "orbit", body: body?.id, landmark: landmarkView.active?.id,
    mode: state.system ? "system" : state.close ? "close" : undefined,
    date: state.date, playing: state.playing, speed: state.speed, direction: state.direction,
    follow: landmarkFollow ?? state.followRotation, dynamics: state.dynamics, brief: !$("landmark-brief").hidden,
    camera: {
      offset: camera.position.clone().sub(controls.target).divideScalar(shareFrameDistance(body)).toArray(),
      target: controls.target.clone().sub(center).toArray(),
    },
  }, defaultSimulationRate);
  closeSettings();
  if (await copyObservationLink(link)) toast("已复制观测链接 · 包含天体、地标、镜头和模拟时间。");
}

async function restoreSharedObservation(shared) {
  const settings = shared.state;
  let warning = shared.warning;
  if (!settings) return { warning };
  if (settings.kind === "lab") {
    return { warning, lab: settings };
  }
  if (settings.kind === "tiangong") {
    selectBody("earth");
    return { warning, tiangong: settings };
  }
  const site = settings.kind === "surface" ? resolveLandingSite(settings.site) : null;
  const body = objects.get(site?.id || settings.body);
  if (body) {
    const family = familyOf(body);
    const required = family ? systemMembers(family.id).map(member => member.id) : [body.id];
    try { await physicalState.ensure(new Date(settings.date), required, { prefetch: false }); }
    catch { return { warning: "链接所需星历暂未加载，已打开默认观测。" }; }
    if (disposed) return {};
    if (!body.shapeReady) {
      try { await loadBodyShape(body, selectedBasePriority); }
      catch { return { warning: "链接所需的天体模型加载失败，已打开默认观测。" }; }
      if (disposed) return {};
      installBodyGeometry(body);
    }
  }
  state.date = settings.date;
  state.playing = site ? false : settings.playing;
  state.speed = settings.speed;
  state.direction = settings.direction;
  state.dynamics = settings.dynamics;
  state.followRotation = Boolean(settings.follow);
  dynamics.setEnabled(state.dynamics);
  $("activity-toggle").classList.toggle("active", state.dynamics);
  $("activity-toggle").setAttribute("aria-pressed", String(state.dynamics));
  updateDisplaySettings();
  updatePositions();
  if (body) {
    if (settings.mode === "system" && systemMembers(body.id).length > 1) selectSystem(body.id);
    else {
      selectBody(body.id);
      if (settings.mode === "close" && !settings.landmark) toggleClose();
      if (settings.mode === "system") warning ||= "链接中的天体系统不可用，已打开天体近景。";
    }
    if (settings.landmark) {
      dynamics.updateLighting(state, camera.position);
      dynamics.update({ date: state.date, dt: 0, moving: false, selected: body.id, isMobile: mobile,
        pixelScale: height * renderer.getPixelRatio(), sunInView: state.dynamics && body.id === "sun" });
      await selectLandmark(settings.landmark);
      if (!landmarkView.active) warning ||= "链接中的地标当前不可见，已打开天体观测。";
      else if (!settings.brief) closeLandmarkBrief(false);
    }
  }
  if (settings.camera || site) {
    const center = body?.root.position || new THREE.Vector3();
    const target = settings.camera ? new THREE.Vector3().fromArray(settings.camera.target)
      : new THREE.Vector3();
    const offset = settings.camera ? new THREE.Vector3().fromArray(settings.camera.offset).multiplyScalar(shareFrameDistance(body))
      : currentFocusOffset(body);
    flight = null;
    pendingArrival = null;
    controls.target.copy(center).add(target);
    applyDistanceLimits();
    offset.setLength(THREE.MathUtils.clamp(offset.length(), controls.minDistance, controls.maxDistance));
    camera.position.copy(controls.target).add(offset);
    viewOffset.copy(desiredOffset());
    applyViewOffset();
    controls.update();
  }
  updatePlayButton();
  updateSimulationDate();
  return { landing: site ? { site, settings } : null, warning };
}

function disposeScene() {
  if (disposed) return;
  disposed = true;
  contextLost = true;
  clearInterval(retryTimer);
  if (onlineRetryHandler) {
    window.removeEventListener('online', onlineRetryHandler);
    onlineRetryHandler = null;
  }
  observationLab?.dispose();
  scaleComparator?.dispose();
  commandPalette?.dispose();
  frontierLens?.dispose();
  sceneLoader?.dispose();
  observationGate?.dispose(); physicalState.dispose();
  thumbnailObserver?.disconnect();
  for (const timer of thumbnailRetryTimers) clearTimeout(timer);
  thumbnailRetryTimers.clear();
  frameWork.dispose();
  clearTimeout(focusTimer);
  shapeQueue.dispose();
  surfaceShaderJobs.clear();
  cancelAnimationFrame(orbitFrame);
  textureResources.dispose();
  detailSphere.dispose();
  surfaceView?.dispose();
  observedClouds?.dispose();
  constellationOverlay?.dispose();
  spacecraftLayer?.dispose();
  galaxyRoam?.dispose();
  galacticZoom?.dispose();
  shortcutsDialog?.dispose();
  starfield?.dispose();
  controls?.dispose();
  solarCorona?.dispose();
  dynamics?.dispose();
  belt?.dispose();
  kuiperBelt?.dispose();
  moonTransitDiscs?.dispose();
  orbitMarkers?.dispose();
  landmarkView?.dispose();
  songbirdRadio?.dispose();
  crystalPalaceOrbit?.dispose();
  const textures = new Set(highTextures.values());
  scene?.traverse(object => {
    object.geometry?.dispose();
    for (const material of [object.material].flat().filter(Boolean)) {
      for (const value of Object.values(material)) if (value?.isTexture) textures.add(value);
      for (const uniform of Object.values(material.uniforms || {})) if (uniform.value?.isTexture) textures.add(uniform.value);
      material.dispose();
    }
  });
  for (const texture of textures) texture.dispose();
  for (const geometry of new Set([...objects.values()].map(body => body.placeholderGeometry))) geometry.dispose();
  renderer?.dispose();
  renderer?.forceContextLoss();
}

function thumb(body) {
  return `<span class="planet-thumb ${body.id}" data-thumbnail="${body.id}" style="--body-color:${body.color}" aria-hidden="true"></span>`;
}

function landingBadge(body) {
  return landableBodyIds.includes(body.id)
    ? '<span class="landing-badge" title="可降落" aria-hidden="true"><i data-lucide="map-pin"></i></span>' : '';
}

const thumbnailRetryTimers = new Set();

function startThumbnails() {
  const attempts = new WeakMap();
  thumbnailObserver = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const element = entry.target;
      const id = element.dataset.thumbnail;
      thumbnailObserver.unobserve(element);
      void textureResources.thumbnail(id).then(url => {
        if (disposed) return;
        element.style.setProperty('--texture', `url("${url}")`);
        element.classList.add('thumb-loaded');
      }).catch(() => {
        // Retry transiently failed thumbnails with bounded backoff instead of leaving grey circles.
        const count = (attempts.get(element) || 0) + 1;
        attempts.set(element, count);
        if (disposed) return;
        const schedule = () => {
          const timer = setTimeout(() => {
            thumbnailRetryTimers.delete(timer);
            if (disposed || !element.isConnected || element.style.getPropertyValue('--texture')) return;
            if (document.hidden || !navigator.onLine) schedule();
            else thumbnailObserver?.observe(element);
          }, Math.min(60000, 1500 * 2 ** Math.min(count - 1, 6)));
          thumbnailRetryTimers.add(timer);
        };
        schedule();
      });
    }
  }, { rootMargin: '0px' });
  document.querySelectorAll('[data-thumbnail]').forEach(element => thumbnailObserver.observe(element));
}

function makeNavigation() {
  $("catalog-filter").innerHTML = `<optgroup label="天体分类">${dockCatalogs.filter(c => !c.id.startsWith('system:')).map(c => `<option value="${c.id}">${c.title}</option>`).join('')}</optgroup>` +
    `<optgroup label="主星与卫星">${dockCatalogs.filter(c => c.id.startsWith('system:')).map(c => `<option value="${c.id}">${c.title}</option>`).join('')}</optgroup>`;
  $("atlas-system").innerHTML = '<option value="all">全部系统</option>' + satelliteSystems.map(parent => `<option value="${parent.id}">${systemName(parent)}</option>`).join('');
  $("planet-dock").innerHTML = bodies
    .map(
      (body) =>
        `<button class="planet-choice" data-body="${body.id}" aria-label="探索${body.name}${landableBodyIds.includes(body.id) ? '，可降落' : ''}" aria-pressed="false">${thumb(body)}${landingBadge(body)}<span class="choice-name">${body.name}</span><span class="choice-en">${body.english}</span></button>`,
    )
    .join("");
  $("atlas-grid").innerHTML = catalogSections.map(section =>
    `<section class="atlas-section" data-section="${section.id}" aria-labelledby="section-${section.id}">
      <div class="atlas-section-heading"><h2 id="section-${section.id}">${section.title}</h2><span class="section-count"></span><small>${section.order}</small></div>
      <div class="atlas-section-items">${section.items.map(body =>
        `<button class="atlas-item" data-body="${body.id}" aria-label="近距离探索${body.name}${landableBodyIds.includes(body.id) ? '，可降落' : ''}" aria-pressed="false">${thumb(body)}<div><small>${body.english}</small><h3>${body.name}${landingBadge(body)}</h3><p>${body.category}</p></div></button>`).join('')}</div>
    </section>`).join('');
  document
    .querySelectorAll("[data-body]")
    .forEach((button) =>
      button.addEventListener("click", () => selectBody(button.dataset.body)),
    );
  for (const body of bodies) {
    const label = document.createElement("button");
    label.className = "planet-label";
    label.dataset.label = body.id;
    label.style.setProperty("--body-color", body.color);
    label.setAttribute("aria-label", `查看${body.name}`);
    label.innerHTML = `${body.name}<span class="label-en">${body.english}</span>`;
    label.addEventListener("click", () => selectBody(body.id));
    $("planet-labels").append(label);
  }
  refreshIcons();
  setCatalog(state.catalog);
  filterAtlas();
}

function setCatalog(group) {
  const catalog = dockCatalogs.find(item => item.id === group) || dockCatalogs[0];
  const changed = state.catalog !== catalog.id;
  state.catalog = catalog.id;
  $("catalog-filter").value = catalog.id;
  const dock = $("planet-dock");
  if (dock.dataset.catalog !== catalog.id) {
    for (const button of dock.querySelectorAll('.planet-choice')) button.hidden = true;
    for (const body of catalog.items) {
      const button = dock.querySelector(`[data-body="${body.id}"]`);
      button.hidden = false;
      dock.append(button);
    }
    dock.dataset.catalog = catalog.id;
  }
  dock.setAttribute('aria-label', `${catalog.title} · 选择天体`);
  $("body-count").textContent = `${catalog.items.length} 个天体`;
  $("dock-order").textContent = catalog.order;
  if (changed) dock.scrollLeft = 0;
  requestAnimationFrame(() => { revealDockSelection(); updateDockScroll(); });
}

function revealDockSelection() {
  const dock = $("planet-dock");
  const button = dock.querySelector(`[data-body="${state.selected}"]`);
  if (!button || button.hidden) return;
  const target = button.getBoundingClientRect(), bounds = dock.getBoundingClientRect();
  dock.scrollTo({left: dock.scrollLeft + target.left - bounds.left - (dock.clientWidth - button.clientWidth) / 2,
    behavior: reducedMotion ? 'instant' : 'smooth'});
}

function catalogProximity() {
  const family = familyOf(objects.get(state.selected));
  return satelliteSystems.map(parent => {
    const body = objects.get(parent.id);
    const enter = focusedOffset(body).length() * 1.5;
    const extent = Math.max(...systemMembers(body.id).map(member => objects.get(member.id)).filter(member => member.parent).map(member => member.orbit + member.radius));
    const exit = Math.max(enter * 2.2, focusedOffset({ ...body, id: 'system', radius: extent, rings: null }).length() * 1.4);
    return { id: body.id, enter, exit, distance: camera.position.distanceTo(body.root.position),
      eligible: body.physicalAvailable && (family?.id === body.id || (!state.selected && controls.target.distanceTo(body.root.position) < enter * .5)) };
  });
}

function catalogZone(candidates) {
  return candidates.filter(item => item.eligible).map(item => `${item.id}:${item.distance < item.enter}:${item.distance < item.exit}`).join('|');
}

function updateCatalogProximity() {
  if (!state.ready || flight || state.atlas || infoDialogOpen()) return;
  const candidates = catalogProximity();
  if (manualCatalogZone === catalogZone(candidates)) return;
  manualCatalogZone = null;
  const catalog = proximityCatalog(state.catalog, candidates, state.mainCatalog);
  if (catalog !== state.catalog) setCatalog(catalog);
}

function updateDockScroll() {
  const dock = $("planet-dock");
  $("dock-prev").disabled = dock.scrollLeft <= 1;
  $("dock-next").disabled = dock.scrollLeft + dock.clientWidth >= dock.scrollWidth - 1;
}

function filterAtlas() {
  const filters = {query: $("atlas-search").value, type: $("atlas-filter").value, system: $("atlas-system").value};
  let count = 0;
  document.querySelectorAll(".atlas-item").forEach((button) => {
    const body = bodies.find((item) => item.id === button.dataset.body);
    const visible = matchesCatalog(body, filters);
    button.hidden = !visible;
    if (visible) count++;
  });
  for (const section of document.querySelectorAll('.atlas-section')) {
    const matches = section.querySelectorAll('.atlas-item:not([hidden])').length;
    section.hidden = matches === 0;
    section.querySelector('.section-count').textContent = `${matches} 个`;
  }
  $("atlas-count").textContent = `${count} / ${bodies.length} 个天体`;
  const showEasterHint = matchesSongbirdQuery(filters.query);
  $("atlas-easter-hint").hidden = !showEasterHint;
  $("atlas-empty").hidden = count !== 0 || showEasterHint;
  $("atlas-reset").hidden = !filters.query.trim() && filters.type === 'all' && filters.system === 'all';
}

function familyOf(body) {
  const parent = body?.parent ? objects.get(body.parent) : body;
  return parent &&
    [...objects.values()].some((item) => item.parent === parent.id)
    ? parent
    : null;
}

function updateFamilyPicker() {
  const parent = familyOf(objects.get(state.selected));
  $("family-picker").hidden = !parent;
  if (!parent) return;
  const name = systemName(parent);
  const members = systemMembers(parent.id);
  $("family-select").innerHTML =
    `<option value="">${name}${state.system ? "全景" : ""}</option>` +
    `<option value="system:${parent.id}">${name}全景</option>` +
    members
      .map(
        (item) =>
          `<option value="${item.id}">${item.name}${item.id === parent.id ? " · 主星" : ""}</option>`,
      )
      .join("");
}

function selectSystem(id) {
  selectBody(id);
  if (!familyOf(objects.get(id))) return;
  state.system = true;
  $("app").classList.add("system-view");
  $("selected-name").textContent = `${objects.get(id).name}与卫星`;
  clearLandmark();
  state.nightView = false;
  $("surface-button").querySelector("span").textContent =
    `观测${objects.get(id).name}`;
  $("view-status").textContent = `${objects.get(id).name}系 / 卫星轨道示意`;
  $("caption-title").textContent =
    id === "earth" ? "地球与月球" : `${objects.get(id).name}与卫星`;
  $("caption-detail").textContent = systemDescription();
  $("layer-control").hidden = true;
  updateFamilyPicker();
  updateObservationTools();
  updateActivityUi();
  setSceneVisibility();
  rotationFollow.reset();
  if(objects.get(id).physicalAvailable) flyTo(objects.get(id).root.position, currentFocusOffset(objects.get(id)));
}

function toast(message) {
  clearTimeout(toastTimeout);
  $("toast").textContent = message;
  $("toast").hidden = false;
  toastTimeout = setTimeout(() => {
    $("toast").hidden = true;
  }, 4500);
}

function fatal(message) {
  if (sceneLoader) sceneLoader.hideImmediate();
  else $("loading-screen").hidden = true;
  $("error-message").textContent = message;
  $("error-screen").hidden = false;
}

function configureTexture(texture, color = true, longitude = true) {
  texture.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  texture.wrapS = longitude ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  texture.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 8);
  texture.needsUpdate = true;
  return texture;
}

async function loadBaseTextures() {
  let loaded = 0;
  await Promise.all(firstScreenTextures.map(async item => {
    const retry = () => loadPreview(item);
    try { await retry(); }
    catch { recordTextureFailure(item.file, retry, () => !state.selected || needsBaseMap(item.key)); }
    finally {
      loaded++;
      const ratio = 0.05 + (loaded / firstScreenTextures.length) * 0.50;
      sceneLoader?.setProgress(ratio, `同步首屏星体纹理 ${loaded} / ${firstScreenTextures.length}`);
    }
  }));
  return textureMap;
}

const TITAN_LAKE_MASK_URL = '/surface/titan-north-lakes-mask.png';
const TITAN_LAKE_MASK_KEY = 'titan-north-lakes-mask.png';
let titanLakeMaskJob = null;
let titanLakeMaskLoaded = false;

function loadTitanLakeMask(priority = -5, preempt = false) {
  if (titanLakeMaskLoaded) return Promise.resolve(textureMap.get(TITAN_LAKE_MASK_KEY) || null);
  textureResources.queue.reprioritize(TITAN_LAKE_MASK_URL, priority);
  if (titanLakeMaskJob) {
    if (preempt) {
      void textureResources.texture(TITAN_LAKE_MASK_URL, { priority, timeout: 30000, longitude: true, preempt: true }).catch(() => {});
    }
    return titanLakeMaskJob;
  }
  const retry = () => loadTitanLakeMask(100, true);
  const job = textureResources.texture(TITAN_LAKE_MASK_URL, { priority, timeout: 30000, longitude: true, preempt })
    .then(lakeMask => {
      if (disposed) return null;
      titanLakeMaskLoaded = true;
      textureMap.set(TITAN_LAKE_MASK_KEY, lakeMask);
      const titan = objects.get('titan');
      if (titan) titan.titanLakeMask = lakeMask;
      if (titan?.detailReady) {
        titan.titanGlintUniforms = bindTitanGlint(titan.mesh.material, lakeMask, titan.sunDirection);
      }
      clearTextureFailure(TITAN_LAKE_MASK_KEY);
      requestOrbitFrame();
      return lakeMask;
    })
    .catch(() => {
      recordTextureFailure(TITAN_LAKE_MASK_KEY, retry, () => needsBody(objects.get('titan')));
      return null;
    })
    .finally(() => {
      if (titanLakeMaskJob === job) titanLakeMaskJob = null;
    });
  titanLakeMaskJob = job;
  return job;
}

const jupiterPolarJobs = { north: null, south: null };
const jupiterPolarLoaded = { north: false, south: false };

function loadJupiterPolarMap(side, priority = -5, preempt = false) {
  const url = JUPITER_POLAR_MAP_URLS[side];
  const failureKey = `polar/jupiter-${side}-pole.webp`;
  if (jupiterPolarLoaded[side]) {
    const jupiter = objects.get('jupiter');
    return Promise.resolve(side === 'north' ? jupiter?.jupiterNorthPoleMap || null : jupiter?.jupiterSouthPoleMap || null);
  }
  textureResources.queue.reprioritize(url, priority);
  if (jupiterPolarJobs[side]) {
    if (preempt) {
      void textureResources.texture(url, { priority, timeout: 30000, longitude: false, preempt: true }).catch(() => {});
    }
    return jupiterPolarJobs[side];
  }
  const retry = () => loadJupiterPolarMap(side, 100, true);
  const job = textureResources.texture(url, { priority, timeout: 30000, longitude: false, preempt })
    .then(map => {
      if (disposed) return null;
      jupiterPolarLoaded[side] = true;
      const jupiter = objects.get('jupiter');
      if (jupiter) {
        if (side === 'north') jupiter.jupiterNorthPoleMap = map;
        else jupiter.jupiterSouthPoleMap = map;
      }
      dynamics?.setJupiterPolarMaps(side === 'north' ? map : null, side === 'south' ? map : null);
      clearTextureFailure(failureKey);
      requestOrbitFrame();
      return map;
    })
    .catch(() => {
      recordTextureFailure(failureKey, retry, () => needsBody(objects.get('jupiter')));
      return null;
    })
    .finally(() => {
      if (jupiterPolarJobs[side] === job) jupiterPolarJobs[side] = null;
    });
  jupiterPolarJobs[side] = job;
  return job;
}

function loadJupiterPolarMaps(priority = -5, preempt = false) {
  return Promise.all([
    loadJupiterPolarMap('north', priority, preempt),
    loadJupiterPolarMap('south', priority, preempt),
  ]);
}

const saturnPolarJobs = { spring: null, summer: null };
const saturnPolarLoaded = { spring: false, summer: false };

function loadSaturnPolarMap(season, priority = -5, preempt = false) {
  const url = SATURN_POLAR_MAP_URLS[season];
  const failureKey = `polar/saturn-north-pole-${season}.webp`;
  if (saturnPolarLoaded[season]) {
    const saturn = objects.get('saturn');
    return Promise.resolve(season === 'spring' ? saturn?.saturnNorthSpringMap || null : saturn?.saturnNorthSummerMap || null);
  }
  textureResources.queue.reprioritize(url, priority);
  if (saturnPolarJobs[season]) {
    if (preempt) {
      void textureResources.texture(url, { priority, timeout: 30000, longitude: false, preempt: true }).catch(() => {});
    }
    return saturnPolarJobs[season];
  }
  const retry = () => loadSaturnPolarMap(season, 100, true);
  const job = textureResources.texture(url, { priority, timeout: 30000, longitude: false, preempt })
    .then(map => {
      if (disposed) return null;
      saturnPolarLoaded[season] = true;
      const saturn = objects.get('saturn');
      if (saturn) {
        if (season === 'spring') saturn.saturnNorthSpringMap = map;
        else saturn.saturnNorthSummerMap = map;
      }
      dynamics?.setSaturnPolarMaps(season === 'spring' ? map : null, season === 'summer' ? map : null);
      clearTextureFailure(failureKey);
      requestOrbitFrame();
      return map;
    })
    .catch(() => {
      recordTextureFailure(failureKey, retry, () => needsBody(objects.get('saturn')));
      return null;
    })
    .finally(() => {
      if (saturnPolarJobs[season] === job) saturnPolarJobs[season] = null;
    });
  saturnPolarJobs[season] = job;
  return job;
}

function loadSaturnPolarMaps(priority = -5, preempt = false) {
  return Promise.all([
    loadSaturnPolarMap('spring', priority, preempt),
    loadSaturnPolarMap('summer', priority, preempt),
  ]);
}

async function loadPreview(item) {
  const texture = await textureResources.texture(textureRoot + item.file,
    { priority: 100, timeout: 8000, color: item.id !== 'earth-clouds', preempt: state.ready });
  if (disposed) return;
  // A slow retry must never replace a full-resolution map already in use.
  if ((textureMap.get(item.key)?.image?.width || 0) <= texture.image.width) {
    textureMap.set(item.key, texture);
    if (state.ready) void queueTextureUpload(item.key, texture, 100).catch(() => {});
  }
  clearTextureFailure(item.file);
}

function needsBody(body) {
  if (!body) return false;
  if (body.id === state.selected || body.transitVisible) return true;
  if (!state.selected && firstScreenIds.has(body.id)) return true;
  const projected = projectBody(body);
  return projected.onScreen && !projected.occluded && projected.radius >= 2;
}

function needsBaseMap(key) {
  if (key === '2k_venus_surface.jpg' && objects.get('venus')?.layerVisible) return false;
  return bodiesForTexture(key).some(needsBody);
}

function recordTextureFailure(key, retry, needed) {
  if (disposed) return;
  failedTextures.add(key);
  textureFailures.record(key, retry, needed);
  updateResourceStatus();
}

function clearTextureFailure(key) {
  failedTextures.delete(key);
  textureFailures.clear(key);
  updateResourceStatus();
}

// Poll the view even when the simulation clock is paused. Retrying downloads
// from the animation loop would couple request frequency to frame rate.
function retryCurrentView(immediate = false) {
  if (disposed || !state.ready || document.hidden || !navigator.onLine || contextLost ||
      surfaceView || observationLabActive || state.atlas) return;
  if (retryGate !== observationGate) {
    backgroundRetries.clear('ephemeris');
    retryGate = observationGate;
  }
  if (observationGate?.error) {
    const gate = observationGate;
    backgroundRetries.record('ephemeris', () => gate.retry(), () => gate === observationGate && !!gate.error);
  } else if (!observationGate?.pending) backgroundRetries.clear('ephemeris');
  if (starfield?.hasFailures)
    backgroundRetries.record('sky', () => starfield.retryFailed(), () => starfield.hasFailures);
  else if (!backgroundRetries.running('sky')) backgroundRetries.clear('sky');
  void backgroundRetries.run(immediate);
  if (!failedTextures.size) return;
  if (visibleFailures !== textureFailures.current().length) updateResourceStatus();
  void textureFailures.run(immediate);
}

function detailPending(body) {
  return (!body.detailReady && !failedTextures.has(shapeDataUrl(body))) ||
    baseJobs.has(body.id) || highInFlight.has(body.id);
}

let visibleFailures = 0;
function updateResourceStatus() {
  const body = objects.get(state.selected);
  visibleFailures = state.ready ? textureFailures.current().length : 0;
  if (body) {
    $('planet-english').textContent = body.english + (detailPending(body) ? ' · 细节加载中' : '');
  }
  const wasFocused = [ $('resource-retry'), $('ephemeris-retry') ].includes(document.activeElement);
  $('resource-status').hidden = !state.ready || (!visibleFailures && !observationGate?.blocked);
  $('resource-message').textContent = observationGate?.blocked ? (observationGate.error ? '星历加载失败，时间已暂缓。' : '正在加载当前年份星历，时间暂缓。') : `${visibleFailures} 项资源未加载，将自动重试。`;
  $('ephemeris-retry').hidden = !observationGate?.error;
  $('surface-button').disabled = Boolean(body && !body.physicalAvailable);
  $('keeler-flight').disabled = Boolean(body && !body.physicalAvailable);
  for (const id of ['zoom-in', 'zoom-out']) $(id).disabled = Boolean(body && !body.physicalAvailable);
  updateLandingAvailability();
  $('resource-retry').hidden = !visibleFailures;
  $('app').classList.toggle('has-resource-notice', !$('resource-status').hidden);
  if (wasFocused && $('resource-status').hidden)
    document.querySelector(`.planet-choice[data-body="${state.selected || 'sun'}"]`)?.focus({ preventScroll: true });
  if (body) updateResolution(body);
}

const baseKey = baseTextureKey;
const baseTextureUrl = key => textureRoot + (optimizedBaseTextures[key] || key);
// Rings use the measured optical profiles, with no sampled colour/alpha map.
const PRELOAD_AUXILIARY_BASE_KEYS = ['2k_earth_clouds.jpg', 'earth_night_2016.jpg', '2k_titan-haze.png'];
const ALL_AUXILIARY_BASE_KEYS = [...PRELOAD_AUXILIARY_BASE_KEYS, '2k_venus_surface.jpg'];
function bodiesForTexture(key) {
  if (key === '2k_earth_clouds.jpg' || key === 'earth_night_2016.jpg') return [objects.get('earth')];
  if (key === '2k_venus_surface.jpg') return [objects.get('venus')];
  if (key === '2k_titan-haze.png') return [objects.get('titan')];
  if (key === 'titan-north-lakes-mask.png') return [objects.get('titan')];
  return [...objects.values()].filter(body => baseKey(body) === key);
}

function usefulToUpload(body) {
  if (!body) return false;
  if (body.transitVisible) return true;
  if (body.id === state.selected || body.parent === state.selected) return true;
  const projected = projectBody(body);
  return projected.onScreen && !projected.occluded && projected.radius >= 2;
}

function applyTexture(key, texture) {
  const preview = firstScreenTextures.find(item => item.key === key);
  if (preview && texture.image.width >= (preview.id === 'earth-clouds' ? 512 : 768))
    clearTextureFailure(preview.file);
  for (const body of bodiesForTexture(key)) {
    if (baseKey(body) === key) {
      const tempPreview = body.thumbPreviewMap;
      body.thumbPreviewMap = null;
      body.lowMap = texture;
      if (!highTextures.has(body.id) || (body.id === 'venus' && body.layerVisible)) {
        if (body.id !== 'venus' || body.layerVisible) body.mesh.material.map = texture;
      }
      body.mesh.material.color.set('#ffffff');
      if (['mercury', 'mars'].includes(body.id) || (body.frontier && body.id !== 'arrokoth')) body.mesh.material.bumpMap = body.mesh.material.map;
      body.mesh.material.needsUpdate = true;
      tempPreview?.dispose();
    }
    if (key === '2k_venus_surface.jpg') {
      body.surfaceMap = texture;
      if (!body.layerVisible && !highTextures.has(body.id)) {
        body.mesh.material.map = texture; body.mesh.material.needsUpdate = true;
      }
    }
    if (key === 'earth_night_2016.jpg') body.nightMap = texture;
    if (key === '2k_earth_clouds.jpg' && body.clouds) {
      body.clouds.material.map = body.clouds.material.alphaMap = texture;
      body.clouds.material.needsUpdate = true;
    }
    if (key === '2k_titan-haze.png' && body.clouds) {
      body.clouds.material.map = texture; body.clouds.material.needsUpdate = true;
    }
    dynamics?.refreshTextures(body.id);
  }
  updateResourceStatus();
}

function queueTextureUpload(key, texture, priority = 0) {
  const id = `upload:${key}`;
  if (uploadJobs.get(key)?.texture === texture) {
    frameWork.reprioritize(id, priority);
    return uploadJobs.get(key).promise;
  }
  const promise = frameWork.run(id, () => {
    // Always apply the newest decoded map if multiple requests shared a key.
    const current = textureMap.get(key) || texture;
    renderer.initTexture(current);
    applyTexture(key, current);
  }, { priority, visible: () => bodiesForTexture(key).some(usefulToUpload) });
  uploadJobs.set(key, { texture, promise });
  return promise;
}

function requestBaseTexture(key, priority = 0, preempt = false) {
  const preferred = optimizedBaseTextures[key];
  const url = textureRoot + (preferred || key);
  baseTexturePriorities.set(key, priority);
  textureResources.queue.reprioritize(url, priority);
  frameWork.reprioritize(`upload:${key}`, priority);
  if (loadedBaseTextures.has(key)) return Promise.resolve(textureMap.get(key));
  // Cloud greyscale is a coverage mask. sRGB decoding would erase the thin cloud skirt.
  const options = {
    priority, timeout: 60000, preempt,
    color: key !== '2k_earth_clouds.jpg', fallbacks: preferred ? [textureRoot + key] : [],
  };
  if (baseTextureJobs.has(key)) {
    if (preempt) {
      void textureResources.texture(url, options).catch(() => {});
    }
    return baseTextureJobs.get(key);
  }
  const retry = () => requestBaseTexture(key, 100, true);
  const promise = textureResources.texture(url, options).then(texture => {
    if (disposed) return;
    loadedBaseTextures.add(key);
    textureMap.set(key, texture);
    clearTextureFailure(key);
    // Download completion and GPU upload have separate lifetimes. Invisible
    // bodies keep their decoded map in CPU memory until it can be seen.
    const uploadPriority = baseTexturePriorities.get(key) ?? priority;
    void queueTextureUpload(key, texture, uploadPriority).catch(() => {});
    return texture;
  }).catch(() => {
    recordTextureFailure(key, retry, () => needsBaseMap(key));
  }).finally(() => {
    if (baseTextureJobs.get(key) === promise) baseTextureJobs.delete(key);
  });
  baseTextureJobs.set(key, promise);
  return promise;
}

function buildUpgradedSurfaceMaterial(body) {
  const current = body.mesh.material;
  const next = new THREE.MeshStandardMaterial({
    map: current.map,
    color: current.color.clone(),
    roughness: current.roughness,
    metalness: current.metalness,
  });
  if (current.bumpMap) {
    next.bumpMap = current.bumpMap;
    next.bumpScale = current.bumpScale;
  }
  dynamics.patchSurfaceMaterial(body.id, next);
  bindPhysicalSun(next, body.sunDirection);
  return next;
}

function upgradeBodySurfaceShader(body, { immediate = false } = {}) {
  if (!body || !body.surfaceShaderDeferred || body.surfaceShaderReady || disposed || contextLost) {
    return Promise.resolve();
  }
  if (immediate) {
    const old = body.mesh.material;
    const next = buildUpgradedSurfaceMaterial(body);
    body.mesh.material = next;
    body.surfaceShaderReady = true;
    body.surfaceShaderDeferred = false;
    old.dispose();
    requestOrbitFrame();
    return Promise.resolve();
  }
  if (surfaceShaderJobs.has(body.id)) return surfaceShaderJobs.get(body.id);
  const job = (async () => {
    const next = buildUpgradedSurfaceMaterial(body);
    const probe = new THREE.Mesh(body.mesh.geometry, next);
    try {
      const parallel = Boolean(renderer.extensions?.has?.("KHR_parallel_shader_compile"))
        && typeof renderer.compileAsync === "function";
      if (parallel) {
        await renderer.compileAsync(probe, camera, scene);
      } else {
        if (!document.hidden) await new Promise((resolve) => requestAnimationFrame(resolve));
        if (disposed || contextLost) { next.dispose(); return; }
        renderer.compile(probe, camera, scene);
      }
    } catch (error) {
      console.warn(`Background shader compile skipped for ${body.id}:`, error);
    }
    if (disposed || contextLost || body.surfaceShaderReady) {
      next.dispose();
      return;
    }
    const old = body.mesh.material;
    const mapChanged = Boolean(next.map) !== Boolean(old.map);
    const bumpChanged = Boolean(next.bumpMap) !== Boolean(old.bumpMap);
    next.map = old.map;
    next.color.copy(old.color);
    next.bumpMap = old.bumpMap;
    next.bumpScale = old.bumpScale;
    if (mapChanged || bumpChanged) next.needsUpdate = true;
    body.mesh.material = next;
    body.surfaceShaderReady = true;
    body.surfaceShaderDeferred = false;
    old.dispose();
    requestOrbitFrame();
  })().finally(() => {
    if (surfaceShaderJobs.get(body.id) === job) surfaceShaderJobs.delete(body.id);
  });
  surfaceShaderJobs.set(body.id, job);
  return job;
}

async function warmDeferredSurfaceShaders() {
  for (const id of DEFERRED_OVERVIEW_WEATHER_ORDER) {
    if (disposed || contextLost) return;
    const body = objects.get(id);
    if (!body?.surfaceShaderDeferred || body.surfaceShaderReady) continue;
    await upgradeBodySurfaceShader(body, { immediate: false });
  }
}

function installBodyGeometry(body) {
  const old = body.mesh.geometry;
  body.mesh.geometry = createBodyGeometry(body, detailSphere);
  if (old !== body.placeholderGeometry) old.dispose();
  body.shapeReady = true;
}

function prepareBody(body, priority = 0) {
  if (body.detailReady) return Promise.resolve();
  const url = shapeDataUrl(body);
  if (url) {
    const retry = () => prepareBody(body, 100);
    return loadBodyShape(body, priority).then(() => {
      if (disposed) return;
      clearTextureFailure(url);
      // Re-evaluate focus after download, including rapid back-and-forth clicks.
      return prepareBody(body, body.id === state.selected ? selectedBasePriority : 0);
    }, error => {
      recordTextureFailure(url, retry, () => needsBody(body));
      throw error;
    });
  }
  return frameWork.run(`body:${body.id}`, () => {
    // Plate meshes have a single resolution, independent of the sphere LOD.
    if (!body.plateMesh || !body.shapeReady) installBodyGeometry(body);
    attachBodyDetails(body, textureMap);
    const deferSurface = firstFrameAt === null && state.selected !== body.id && DEFERRED_OVERVIEW_WEATHER_SET.has(body.id);
    dynamics.activate(body.id, { deferSurface });
    body.surfaceShaderDeferred = deferSurface;
    body.surfaceShaderReady = !deferSurface;
    // Weather owns the initial material hook; compose glint after it.
    if (body.id === 'titan') body.titanGlintUniforms = bindTitanGlint(body.mesh.material, body.titanLakeMask, body.sunDirection);
    body.tilted.traverse(child => { if(child.material) bindPhysicalSun(child.material,body.sunDirection); });
    if (sharedFrame) {
      updateDisplayState(objects, sharedFrame, { visibleOnly: true });
      setSceneVisibility(0);
    }
    body.detailReady = true;
    updateResourceStatus();
  }, { priority });
}

function requestBody(body, priority = 0) {
  void prepareBody(body, priority).catch(() => {});
  const key = baseKey(body);
  baseTexturePriorities.set(key, priority);
  textureResources.queue.reprioritize(baseTextureUrl(key), priority);
  frameWork.reprioritize(`upload:${key}`, priority);
  if (baseJobs.has(body.id)) return baseJobs.get(body.id);
  const promise = requestBaseTexture(key, priority).finally(() => {
    baseJobs.delete(body.id); updateResourceStatus();
  });
  baseJobs.set(body.id, promise);
  return promise;
}

// Start the visible globe before its polar overlays (92) and high map.
// All three go ahead of siblings (80), even for a planet with many moons.
const selectedBasePriority = 95;
const selectedHighPriority = 85;

// Give the first usable map a brief head start across independent queues.
// Active downloads keep their progress unless the selected job needs a slot.
// Always lift the limit, even if a server stalls or the map fails.
function holdBackground(hold) {
  clearTimeout(focusTimer);
  focusTimer = null;
  textureResources.queue.setMinimumPriority(hold ? selectedBasePriority : -Infinity);
  shapeQueue.setMinimumPriority(hold ? selectedHighPriority : -Infinity);
  physicalState.ephemeris.setBackgroundPaused(hold);
}

function requestSelectedMaps(body) {
  const base = requestBody(body, selectedBasePriority);
  const needsMap = !loadedBaseTextures.has(baseKey(body));
  holdBackground(needsMap);
  if (!needsMap) {
    void loadHighTexture(body);
    return;
  }
  // Don't start a multi-MB upgrade for a passing click. On a stalled base
  // request the high map can still rescue the view after the short head start.
  const resume = () => {
    if (disposed || focusTimer !== timer) return;
    void loadHighTexture(body);
    holdBackground(false);
  };
  const timer = setTimeout(resume, 2500);
  focusTimer = timer;
  void base.then(resume, resume);
}

function auxiliaryPriorities(selected, relatedIds) {
  const id = selected?.id || null;
  const venus = objects.get('venus');
  return {
    jupiterPolar: id === 'jupiter' ? 92 : relatedIds.has('jupiter') ? 70 : -5,
    saturnPolar: id === 'saturn' ? 92 : relatedIds.has('saturn') ? 70 : -5,
    titanLakeMask: id === 'titan' ? 92 : relatedIds.has('titan') ? 70 : -5,
    baseKeys: {
      '2k_earth_clouds.jpg': id === 'earth' ? 88 : -5,
      'earth_night_2016.jpg': id === 'earth' ? 88 : -5,
      '2k_titan-haze.png': id === 'titan' ? 88 : -5,
      '2k_venus_surface.jpg': id === 'venus' && venus && !venus.layerVisible ? 96 : -5,
    },
  };
}

function prioritizeObservation(body) {
  const family = familyOf(body);
  const members = family ? systemMembers(family.id).map(item => objects.get(item.id)) : [body];
  const memberSet = new Set(members.filter(Boolean));
  const relatedIds = new Set([...memberSet].map(item => item.id));
  const basePriorities = new Map();
  const highPriorities = new Map();
  textureResources.queue.setPaused(true);
  shapeQueue.setPaused(true);
  for (const item of objects.values()) {
    const priority = item.id === body.id ? selectedBasePriority : memberSet.has(item) ? 80 : 0;
    const highPriority = item.id === body.id ? selectedHighPriority : 0;
    const key = baseKey(item);
    basePriorities.set(key, Math.max(basePriorities.get(key) ?? -Infinity, priority));
    if (item.high) {
      const candidateUrl = textureRoot + highTextureCandidates(item.high)[0];
      highPriorities.set(candidateUrl, Math.max(highPriorities.get(candidateUrl) ?? -Infinity, highPriority));
      if (largeTextureKeys.has(item.high)) {
        const fullUrl = textureRoot + item.high;
        highPriorities.set(fullUrl, Math.max(highPriorities.get(fullUrl) ?? -Infinity, highPriority));
      }
    }
    frameWork.reprioritize(`body:${item.id}`, priority);
    frameWork.reprioritize(`high:${item.id}`, highPriority);
    const shapeUrl = shapeDataUrl(item);
    if (shapeUrl) shapeQueue.reprioritize(shapeUrl, priority);
  }
  for (const [key, priority] of basePriorities) {
    baseTexturePriorities.set(key, priority);
    textureResources.queue.reprioritize(baseTextureUrl(key), priority);
    frameWork.reprioritize(`upload:${key}`, priority);
  }
  for (const [url, priority] of highPriorities) textureResources.queue.reprioritize(url, priority);
  const aux = auxiliaryPriorities(body, relatedIds);
  for (const key of ALL_AUXILIARY_BASE_KEYS) {
    const auxPriority = aux.baseKeys[key];
    baseTexturePriorities.set(key, auxPriority);
    textureResources.queue.reprioritize(baseTextureUrl(key), auxPriority);
    frameWork.reprioritize(`upload:${key}`, auxPriority);
    if (auxPriority > 0) void requestBaseTexture(key, auxPriority);
  }
  if (aux.jupiterPolar > 0) void loadJupiterPolarMaps(aux.jupiterPolar);
  else {
    textureResources.queue.reprioritize(JUPITER_POLAR_MAP_URLS.north, aux.jupiterPolar);
    textureResources.queue.reprioritize(JUPITER_POLAR_MAP_URLS.south, aux.jupiterPolar);
  }
  if (aux.saturnPolar > 0) void loadSaturnPolarMaps(aux.saturnPolar);
  else {
    textureResources.queue.reprioritize(SATURN_POLAR_MAP_URLS.spring, aux.saturnPolar);
    textureResources.queue.reprioritize(SATURN_POLAR_MAP_URLS.summer, aux.saturnPolar);
  }
  if (aux.titanLakeMask > 0) void loadTitanLakeMask(aux.titanLakeMask);
  else textureResources.queue.reprioritize(TITAN_LAKE_MASK_URL, aux.titanLakeMask);
  for (const member of members) if (member && member !== body) void requestBody(member, 80);
  requestSelectedMaps(body);
  shapeQueue.setPaused(document.hidden);
  textureResources.queue.setPaused(document.hidden);
  updateResourceStatus();
}

function startBackgroundResources() {
  if (backgroundStarted || disposed) return;
  backgroundStarted = true;
  refreshObservationGate();
  const selected = objects.get(state.selected);
  const family = familyOf(selected);
  const related = new Set(family ? systemMembers(family.id).map(body => body.id) : []);
  const aux = auxiliaryPriorities(selected, related);
  startThumbnails();
  textureResources.queue.setPaused(true);
  shapeQueue.setPaused(true);
  for (const body of objects.values()) void requestBody(body, body.id === state.selected ? selectedBasePriority : related.has(body.id) ? 80 : 0);
  for (const key of PRELOAD_AUXILIARY_BASE_KEYS) void requestBaseTexture(key, aux.baseKeys[key]);
  void loadTitanLakeMask(aux.titanLakeMask);
  void loadJupiterPolarMaps(aux.jupiterPolar);
  void loadSaturnPolarMaps(aux.saturnPolar);
  starfield.loadBackground();
  if (selected) {
    prioritizeObservation(selected);
  } else {
    shapeQueue.setPaused(document.hidden);
    textureResources.queue.setPaused(document.hidden);
  }
  observedClouds.startBackground();
  void loadBelts();
  void warmDeferredSurfaceShaders();
}

function loadBelts() {
  if (beltsJob || disposed) return beltsJob;
  beltsJob = Promise.all([
    import('./asteroid-belt.js'),
    import('./kuiper-belt.js'),
  ]).then(([asteroidMod, kuiperMod]) => {
    if (disposed) return;
    return frameWork.run('solar-belts', () => {
      if (disposed) return;
      if (!belt) {
        belt = asteroidMod.createAsteroidBelt({ bodies, physicalData, mobile });
        belt.setDate(state.date);
        scene.add(belt.group);
      }
      if (!kuiperBelt) {
        kuiperBelt = kuiperMod.createKuiperBelt({ bodies, physicalData, mobile });
        kuiperBelt.setDate(state.date);
        scene.add(kuiperBelt.group);
      }
      requestOrbitFrame();
    }, { priority: 15 });
  }).catch(error => {
    beltsJob = null;
    console.warn('Deferred belts unavailable:', error);
  });
  return beltsJob;
}

function ensurePhotoGallery() {
  if (photoGallery) return Promise.resolve(photoGallery);
  if (photoGalleryJob) return photoGalleryJob;
  photoGalleryJob = import('./photo-gallery.js').then(({ createPhotoGallery }) => {
    if (disposed) return null;
    photoGallery = createPhotoGallery({
      onBriefChange: requestOrbitFrame,
      onModalChange() {
        lastFrame = performance.now();
        requestOrbitFrame();
      },
      onSceneJump(photo) {
        if ($('body-details-dialog').open) $('body-details-dialog').close();
        selectBody(photo.appBodyId);
        if (photo.landmarkRef) {
          selectLandmark(photo.landmarkRef.landmarkId);
          if (photo.landmarkRef.landmarkId === 'europa-plumes' && !landmarkView.active)
            toast("候选羽流在演示期间可定位。可从天体资料与活动启动演示。");
        }
        const focus = $('landmark-brief').hidden ? $('body-details-button') : $('landmark-brief-close');
        focus.focus({ preventScroll: true });
      },
    });
    return photoGallery;
  }).catch(error => {
    photoGalleryJob = null;
    console.warn('Photo gallery failed to load:', error);
    return null;
  });
  return photoGalleryJob;
}

function ensureSongbirdModules() {
  if (songbirdRadio && songbirdBrief) return Promise.resolve();
  if (songbirdJob) return songbirdJob;
  songbirdJob = Promise.all([
    import('./easter-eggs/songbird-audio.js'),
    import('./easter-eggs/songbird-ui.js'),
  ]).then(([audioMod, uiMod]) => {
    if (disposed) return;
    songbirdRadio = audioMod.createSongbirdRadio({
      onChange: () => songbirdBrief?.syncRadioButton(),
    });
    songbirdBrief = uiMod.createSongbirdBriefController({
      briefElement: $("landmark-brief"),
      slotElement: $("landmark-brief-easter"),
      getDate: () => state.date,
      getMoonEarthDistanceKm: () => {
        const earth = objects.get("earth")?.physical;
        const moon = objects.get("moon")?.physical;
        return earth && moon ? earth.positionKm.distanceTo(moon.positionKm) : 384400;
      },
      radio: songbirdRadio,
    });
    if (landmarkView?.active) songbirdBrief.update(landmarkView.active);
  }).catch(() => { songbirdJob = null; });
  return songbirdJob;
}

function loadRingDetails() {
  if (ringDetailJob) return;
  ringDetailJob = Promise.all([
    import('./ring-systems.js'), import('./ring-optical-depth.js'), import('./ring-multiple-scattering.js'),
  ]).then(([systems, optical, scattering]) => {
    if (disposed) return;
    return frameWork.run('ring-details', () => {
      const saturn = objects.get('saturn');
      const system = systems.ringSystemFor('saturn');
      saturn.opticalDepthAt = optical.opticalDepthAt;
      const geometry = saturn.ring && createRingSystemGeometry(system);
      dynamics.setRingDetails(optical.createRingOpticalDepthTexture(),
        scattering.createRingScatteringTexture().texture, scattering.SCATTERING_ROW_BASE);
      ringDetails = systems.ringSystems;
      if (geometry) {
        saturn.ring.geometry.dispose();
        saturn.ring.geometry = geometry;
      }
      clearTextureFailure('ring-details');
    }, { priority: 85 });
  }).catch(() => {
    recordTextureFailure('ring-details', () => { ringDetailJob = null; return loadRingDetails(); },
      () => needsRingDetails(objects.get(state.selected)));
  });
  return ringDetailJob;
}

function needsRingDetails(focused) {
  if (focused && overviewRingSystems[focused.id]) return true;
  return ringedBodies.some(id => {
    const body = objects.get(id);
    if (!body.physicalAvailable) return false;
    const { x, y, radius, depth } = bodyScreenBounds(body, camera);
    return depth > body.radius && radius >= 24 && x + radius > 0 && x - radius < width &&
      y + radius > 0 && y - radius < height && !occludedByBody(body.root.position, camera.position, objects.values(), id);
  });
}

function createStars() {
  starfield = createStarfield(renderer, { resources: textureResources, frameWork, autoStart: false, onReady: requestOrbitFrame });
  starfield.loadPreview();
  scene.add(starfield.group);
}

function createBodies(textures) {
  const sphere = new THREE.SphereGeometry(1, 24, 16);
  for (const body of bodies) {
    const root = new THREE.Group();
    const tilted = new THREE.Group();
    root.add(tilted);
    const map = textures.get(body.baseTexture || `2k_${body.texture}.jpg`) || null;
    const material =
      body.id === "sun"
        ? new THREE.MeshBasicMaterial({
            map,
            color: map ? "#ffffff" : body.color,
            toneMapped: false,
          })
        : new THREE.MeshStandardMaterial({
            map,
            color: map ? "#ffffff" : body.color,
            roughness: body.id === "earth" ? 0.76 : 1,
            metalness: 0,
          });
    if (["mercury", "mars"].includes(body.id) || (body.frontier && body.id !== 'arrokoth')) {
      material.bumpMap = map;
      material.bumpScale = body.radius * (body.frontier ? .009 : .025);
    }
    // Subpixel overview placeholders use the catalogue axes. Never anchor
    // a feature or landing site to one before the measured mesh takes over.
    const shapeReady = !shapeDataUrl(body);
    const geometry = createBodyGeometry(shapeReady ? body : { shape: body.shape }, sphere);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.scale.setScalar(body.radius);
    mesh.userData.bodyId = body.id;
    tilted.add(mesh);
    scene.add(root);
    objects.set(body.id, {
      ...body, root, tilted, mesh, clouds: null, ring: null, orbitLine: null, orbitTrack: null,
      sunDirection: new THREE.Vector3(1,0,0), physicalAvailable: false,
      moonTransitUniforms: createMoonTransitUniforms(),
      orbitCenter: new THREE.Vector3(), lowMap: map, nightMap: null, surfaceMap: null,
      layerVisible: true, detailReady: false, shapeReady, placeholderGeometry: sphere,
      label: document.querySelector(`[data-label="${body.id}"]`),
    });
  }
}

function attachBodyDetails(body, textures) {
  const { root, tilted, mesh } = body;
  const sphere = detailSphere;
  let clouds = null,
    ring = null;
  if (body.id === "earth") {
    clouds = new THREE.Mesh(
      sphere,
      new THREE.MeshStandardMaterial({
        map: textures.get("2k_earth_clouds.jpg"),
        alphaMap: textures.get("2k_earth_clouds.jpg"),
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
        roughness: 1,
      }),
    );
    clouds.scale.fromArray(body.shape).multiplyScalar(body.radius * EARTH_CLOUD_SCALE);
    clouds.rotation.y = mesh.rotation.y;
    tilted.add(clouds);
  }
  if (body.id === "titan") {
    clouds = new THREE.Mesh(
      sphere,
      new THREE.MeshStandardMaterial({
        map: textures.get("2k_titan-haze.png"),
        transparent: true,
        opacity: 0.3,
        depthWrite: false,
        roughness: 1,
      }),
    );
    clouds.scale.setScalar(body.radius * 1.028);
    tilted.add(clouds);
    body.titanLakeMask = textures.get('titan-north-lakes-mask.png');
  }
  if (body.id === "sun") {
    const solarState = dynamics?.solarState();
    solarCorona?.dispose();
    solarCorona = createSolarCorona({
      radius: body.radius,
      activityTime: solarState?.activityTime,
      activityEvent: solarState?.activityEvent,
      solarFilter: solarState?.solarFilter,
    });
    root.add(solarCorona.group);
  }
  let atmosphere = null;
  if (hasPlanetaryAtmosphere(body.id)) {
    atmosphere = createPlanetaryAtmosphereShell({
      bodyId: body.id,
      sunWorld: body.sunDirection,
    });
    if (body.id === "venus") atmosphere.mesh.visible = body.layerVisible;
    mesh.add(atmosphere.mesh);
  }
  const ringSystem = ringDetails?.[body.id] || ringSystemFor(body.id);
  if (ringSystem) {
    // Every declared ring system is drawn the same way: one annulus per region at its
    // measured inner and outer radius, carrying its own optical depth, albedo and
    // opposition-surge amplitude in per-vertex attributes. Nothing here is specific to
    // Saturn any more.
    ring = new THREE.Mesh(
      createRingSystemGeometry(ringSystem, !ringDetails && body.id === 'saturn' ? 128 : 256),
      new THREE.MeshStandardMaterial({
        color: "#ffffff",
        transparent: true,
        side: THREE.DoubleSide,
        roughness: 1,
        depthWrite: false,
        opacity: 1,
      }),
    );
    ring.scale.setScalar(body.radius);
    ring.rotation.x = -Math.PI / 2;
    ring.userData.bodyId = body.id;
    tilted.add(ring);
  } else if (body.rings) {
    ring = createNarrowRing(body);
    tilted.add(ring);
  }
  let orbitLine = null,
    orbitTrack = null;
  if (body.orbit) {
    if (body.openOrbit) {
      orbitLine = new THREE.Line(new THREE.BufferGeometry(),
        new THREE.LineBasicMaterial({color: 0x83d9da, transparent: true, depthWrite: false}));
    } else {
      orbitTrack = createOrbitTrack(body, orbitSharedUniforms);
      orbitLine = orbitTrack.mesh;
    }
    orbitLine.visible = false;
    scene.add(orbitLine);
  }
  Object.assign(body, { clouds, ring, orbitLine, orbitTrack, atmosphere });
}

const _jupiterVelocityScene = new THREE.Vector3();

function updatePositions() {
  requestOrbitFrame();
  sharedFrame = updateDisplayState(objects, physicalState.frame(new Date(state.date)), { visibleOnly: true });
  const jupiter = objects.get('jupiter');
  if (jupiter?.physicalAvailable && jupiter.physical) {
    _jupiterVelocityScene
      .copy(jupiter.physical.velocityKmS)
      .applyMatrix3(skyRotation(sharedFrame.time.astronomy));
    belt?.setDate(state.date, {
      jupiterPosition: jupiter.root.position,
      jupiterVelocity: _jupiterVelocityScene,
    });
  } else {
    belt?.setDate(state.date);
  }
  kuiperBelt?.setDate(state.date);
  moonTransits?.update(sharedFrame);
  updateSongbird2077Orbit(0);
  if(state.selected) $('physics-accuracy').textContent = (sharedFrame.bodies.get(state.selected)?.accuracy || '等待当前年份星历。') + ' ' + sharedFrame.accuracy;
}

function refreshObservationGate() {
  const body=objects.get(state.selected), family=familyOf(body);
  // The overview needs every system for this date, but not two extra years
  // of every system competing with the first user selection.
  const ids=body ? (family ? systemMembers(family.id).map(member=>member.id) : [body.id]) : (backgroundStarted ? [...ephemerisBodyIds] : []);
  const key=ids.join(',');
  if(key!==observationKey){
    observationGate?.dispose(); observationKey=key;
    observationGate=new ObservationGate(physicalState,ids,()=>{
      if(disposed)return;
      const focused=objects.get(state.selected), previous=focused?.root.position.clone();
      updatePositions();
      if(focused && focused.physicalAvailable && !observationGate.blocked){
        if(pendingArrival===focused.id){pendingArrival=null;flyTo(focused.root.position,currentFocusOffset(focused));}
        else if(!flight && !surfaceView){const delta=focused.root.position.clone().sub(previous);camera.position.add(delta);controls.target.add(delta);}
      }
      updateResourceStatus();
    }, body ? undefined : { background: true, prefetch: false });
  }
  updatePositions(); observationGate.check(new Date(state.date)); updateResourceStatus();
}

function updateSimulationDate() {
  const date = new Date(state.date);
  const label = `${date.getUTCFullYear()}.${String(date.getUTCMonth() + 1).padStart(2, "0")}.${String(date.getUTCDate()).padStart(2, "0")}`;
  if ($("simulation-date").textContent !== label) {
    $("simulation-date").textContent = label;
  }
  $("simulation-date").dateTime = date.toISOString();
  $("simulation-date").title = date.toISOString().replace("T", " ").slice(0,19) + " UTC";
  // The scrubber follows the clock unless it is the thing being dragged, so playing does not fight
  // the thumb and a drag does not get snapped back before it is committed.
  const monthSlider = $("time-month");
  if (monthSlider && document.activeElement !== monthSlider) {
    const {index, inside} = indexFromDate(date);
    if (monthSlider.value !== String(index)) monthSlider.value = String(index);
    // A date before 1975 or after 2075 has no position of its own on the slider, so the label says
    // the date and that it is outside rather than showing the end of the window as if it were it.
    const label = inside ? dateLabel(index) : `${dateLabelFromDate(date)}（在滑杆范围外）`;
    if ($("month-value").textContent !== label) $("month-value").textContent = label;
  }
}

function isEarthObservation() {
  return state.observedEarth && state.selected === "earth" && !state.system;
}

function syncObservedEarth() {
  const second = Math.floor(state.date / 1000);
  if (second !== observationSecond) {
    observedSun = physicalSubsolarPoint(sharedFrame);
    observationSecond = second;
  }
}

function updateCloudUi() {
  const earth = state.selected === "earth" && !state.system;
  $("cloud-panel").hidden = !earth;
  $("planet-info").classList.toggle("earth-cloud-view", earth);
  $("simulation-feature").hidden = earth && state.observedEarth;
  $("scene-mode-label").textContent = isEarthObservation() ? "卫星云层观测" : "动态模拟";
  updateTimeRateUi();
  observedClouds?.renderStatus();
}

function updateTimeRateUi() {
  const observed = isEarthObservation();
  const live = observed || state.liveClock;
  const rate = live ? 1 : state.speed;
  const direction=simulationDirectionLabel(state.direction);
  $('time-direction').disabled=live;
  $('time-direction').textContent=live?'时间方向 · 实时':`时间方向 · ${direction}`;
  $('time-direction').setAttribute('aria-pressed',String(!live&&state.direction===-1));
  const liveBtn = $('time-live-sync');
  if (liveBtn) {
    liveBtn.disabled = observed;
    liveBtn.setAttribute('aria-pressed', String(live));
    liveBtn.textContent = observed ? '此刻实时同步 · 卫星云图模式' : `此刻实时同步 · 1×（${state.liveClock ? '开' : '关'}）`;
  }
  $('time-settings-toggle').textContent=live?'时间设置 · 实时 1×':`时间设置 · ${direction} ${formatSimulationRate(rate)}`;
  $('time-equivalent').textContent=observed
    ?'卫星观测使用当前时间；切回动态模拟可调节方向与倍率。'
    :state.liveClock
      ?'实时 1× · 与当前世界时同步推进，可随时调速退出。'
      :`${direction} · ${simulationRateEquivalent(rate)}`;
  const slider = $("time-speed");
  slider.min = "0";
  slider.max = String(simulationRates.length - 1);
  slider.step = "1";
  slider.value = String(live ? 0 : simulationRates.indexOf(rate));
  slider.disabled = observed;
  slider.title = observed ? "卫星观测使用当前时间" : state.liveClock ? "当前为 1× 实时模式，拖动滑块切回模拟倍率" : `与地表同步 · ${simulationRateEquivalent(rate)}`;
  slider.setAttribute("aria-valuetext", `${rate} 倍真实时间，${simulationRateEquivalent(rate)}`);
  $("speed-value").textContent = formatSimulationRate(rate);
  $("speed-value").title = slider.title;
}

function changeCloudMode(enabled) {
  clearLandmark();
  state.observedEarth = enabled;
  rotationFollow.reset();
  if (isEarthObservation()) {
    const earth = objects.get("earth");
    const before = earth.root.position.clone();
    state.date = Date.now();
    updatePositions();
    syncObservedEarth();
    const delta = earth.root.position.clone().sub(before);
    camera.position.add(delta); controls.target.add(delta);
    flight = null;
  }
  updateCloudUi(); updateActivityUi(); updateSimulationDate();
}

function systemDescription() {
  return "大小和距离为示意 · 时间倍率与地表同步";
}

function observationInfoBounds() {
  const brief = $("landmark-brief");
  return (!brief.hidden && (mobile || (width >= 560 && height <= 540)) ? brief : $("planet-info")).getBoundingClientRect();
}

function compactSceneBounds() {
  if (width < 560 || height > 540) return null;
  const tools = $("observation-tools");
  return {
    left: Math.max(252, $("planet-info").hidden ? 252 : observationInfoBounds().right + 16),
    right: width - 180,
    top: state.selected && !tools.hidden ? tools.getBoundingClientRect().bottom + 12 : 76,
    bottom: document.querySelector(".explorer-bottom").getBoundingClientRect().top - 8,
  };
}

function desiredOffset() {
  if (!state.selected) return new THREE.Vector2(...overviewFraming(width, height).offset);
  const compact = compactSceneBounds();
  const plumeMargin = landmarkView?.active?.id === 'europa-plumes' ? 18 : 0;
  if (compact) {
    return new THREE.Vector2(
      width / 2 - (compact.left + compact.right) / 2,
      height / 2 - (compact.top + compact.bottom) / 2 + plumeMargin,
    );
  }
  const top = Math.max(mobile ? 128 : 156, $("observation-tools").hidden ? 0 : $("observation-tools").getBoundingClientRect().bottom + 12);
  const bottom = mobile
    ? observationInfoBounds().top - 14
    : height - 232;
  return new THREE.Vector2(
    mobile ? 0 : -width * 0.115,
    height / 2 - (top + bottom) / 2 + (mobile ? plumeMargin : 0),
  );
}

function desiredBank() {
  return state.selected ? 0 : overviewFraming(width, height).bank;
}

function applyViewOffset(bank = desiredBank()) {
  viewBank = bank;
  camera.up.set(viewBank, 1, 0).normalize();
  camera.setViewOffset(
    width,
    height,
    viewOffset.x,
    viewOffset.y,
    width,
    height,
  );
}

function overviewPosition() {
  const { bearing, distance } = overviewFraming(width, height);
  return new THREE.Vector3(...bearing).setLength(distance);
}

function focusedOffset(body, close = false) {
  const compact = compactSceneBounds();
  const safeHeight = compact ? compact.bottom - compact.top : mobile
    ? Math.max(40, observationInfoBounds().top - 26 - $("observation-tools").getBoundingClientRect().bottom)
    : height - 388;
  const safeWidth = compact ? compact.right - compact.left : mobile ? width - 80 : width - 460;
  const targetRadius = Math.max(
    20,
    Math.min(
      safeHeight * (mobile ? 0.39 : 0.45),
      safeWidth * (mobile ? 0.36 : 0.37),
    ),
  );
  const focalLength =
    height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
  let distance = body.radius * Math.sqrt(1 + (focalLength / targetRadius) ** 2);
  if ((body.id === "saturn" || body.rings) && !close) distance *= 1.6;
  if (body.id === "sun" && !close) distance *= 1.2;
  if (body.id === "enceladus" && !close) distance *= 1.25;
  if (close) distance *= mobile ? 0.64 : 0.62;
  // Leave sky around an active nucleus at initial selection. Once approached,
  // date changes never force the observer back to this framing.
  const framedComet = state.dynamics && ['halley','atlas3i','comet-67p'].includes(body.id)
    && body.physical?.relativeKm.length() < 4 * AU_KM;
  if (!close && framedComet) distance *= 3.2;
  let direction =
    body.id === "saturn"
      ? new THREE.Vector3(0.35, 0.45, 1)
      : new THREE.Vector3(0.2, 0.11, 1);
  if (body.viewUv) {
    const phi = body.viewUv[0] * Math.PI * 2;
    const theta = (1 - body.viewUv[1]) * Math.PI;
    body.mesh.updateWorldMatrix(true, false);
    direction
      .set(
        -Math.cos(phi) * Math.sin(theta),
        Math.cos(theta),
        Math.sin(phi) * Math.sin(theta),
      )
      .transformDirection(body.mesh.matrixWorld);
  }
  const sunlight = body.sunDirection;
  if (body.id !== "sun" && (!body.viewUv || direction.dot(sunlight) < .2 || body.id === "saturn")) {
    direction = sunlight.clone()
      .applyAxisAngle(
        new THREE.Vector3(0, 1, 0),
        body.id === "earth" ? 0.95 : 0.72,
      );
    if (body.id === "saturn" || body.rings) {
      const normal = new THREE.Vector3(0, 1, 0).applyQuaternion(
        body.tilted.getWorldQuaternion(new THREE.Quaternion()),
      );
      const side = Math.sign(normal.dot(sunlight)) || 1;
      direction
        .projectOnPlane(normal)
        .normalize()
        .addScaledVector(normal, side * 0.55);
    } else direction.y += 0.1;
  }
  if (!close && (body.id === 'daphnis' || body.dustDegrees)) {
    distance *= body.dustDegrees ? 3.15 : 3.95;
    if (body.physicalAvailable) direction = eventArrival(body) || direction;
  }
  return direction.normalize().multiplyScalar(distance);
}

function currentFocusOffset(body) {
  if (state.system) {
    const radius = Math.max(
      ...[...objects.values()]
        .filter((item) => item.parent === body.id)
        .map((item) => item.orbit + item.radius),
    );
    // The system radius already encloses the rings and moons; do not apply the
    // close-up ring margin again. Frame the new dwarf systems from their day side.
    const distance = focusedOffset({ ...body, id: "system", radius, rings: null }).length();
    return (body.rings || body.id === 'eris' ? focusedOffset(body) : new THREE.Vector3(0.15, 0.85, 1))
      .normalize()
      .multiplyScalar(distance);
  }
  const offset = focusedOffset(body, state.close);
  const frame = landmarkView?.frame;
  if (frame) {
    if (landmarkView.active?.focusPoint) {
      return frame.direction.clone().multiplyScalar(0.50);
    }
    const zoom = frame.extent > 1 ? Math.max(2, landmarkView.active.zoom || 1) : (landmarkView.active.zoom || 1);
    return frame.direction.multiplyScalar(offset.length() * zoom * frame.extent);
  }
  if (state.nightView && body.id === "earth")
    return body.root.position
      .clone()
      .normalize()
      .multiplyScalar(offset.length());
  return offset;
}

function flyTo(target, offset, duration = 1700, kind = "travel") {
  requestOrbitFrame();
  const startPosition = camera.position.clone();
  const startTarget = controls.target.clone();
  // Flush residual drag inertia so it cannot pull the camera off its flight path.
  controls.enableDamping = false;
  controls.update();
  controls.enableDamping = !reducedMotion;
  camera.position.copy(startPosition);
  controls.target.copy(startTarget);
  controls.minDistance = 0.025;
  controls.maxDistance = GALACTIC_MAX_DISTANCE;
  flight = {
    elapsed: 0,
    duration: reducedMotion ? 0 : duration,
    kind,
    startTarget,
    endTarget: target.clone(),
    endOffset: offset.clone(),
    startOffset: viewOffset.clone(),
    endViewOffset: desiredOffset(),
    startBank: viewBank,
    endBank: desiredBank(),
    position: cameraPath(startPosition, target.clone(), offset, [
      ...objects.values(),
    ]),
  };
}

function applyDistanceLimits() {
  const body = objects.get(state.selected);
  controls.minDistance = landmarkView?.active?.focusPoint
    ? 0.2
    : body ? (body.renderRadius || body.radius) * (body.id === "sun" ? 1.28 : 1.09) : 20;
  controls.maxDistance = GALACTIC_MAX_DISTANCE;
}

function activeHoveredOrbitId() {
  return dockHoveredId || hoveredMarker?.bodyId || canvasHoveredId || null;
}

function hideOrbitTooltip() {
  const tip = $("orbit-hover-tip");
  if (tip) {
    tip.hidden = true;
    tip.classList.remove("is-marker");
  }
}

function updateOrbitTooltip() {
  const tip = $("orbit-hover-tip");
  if (!tip) return;
  if (
    !state.orbits ||
    state.atlas ||
    flight ||
    surfaceView ||
    landingBusy ||
    infoDialogOpen()
  ) {
    tip.hidden = true;
    return;
  }

  if (hoveredMarker) {
    const body = objects.get(hoveredMarker.bodyId);
    const parentBody = body?.parent ? objects.get(body.parent) : null;
    const info = body?.orbitLine?.visible
      ? formatOrbitMarkerInfo(body, hoveredMarker.kind, parentBody)
      : null;
    if (!info) {
      hoveredMarker = null;
      tip.hidden = true;
      return;
    }
    const key = `marker:${body.id}:${info.kind}:${info.detail}`;
    if (tip.dataset.key !== key) {
      tip.dataset.key = key;
      tip.classList.add("is-marker");
      tip.innerHTML = `<span class="orbit-hover-tip-head"><span class="orbit-marker-glyph is-${info.symbol}"></span><span>${info.title}</span></span><span class="orbit-hover-tip-detail">${info.detail}</span>`;
    }
    tip.hidden = false;
    const anchorX = hoveredMarker.pinnedByTouch ? hoveredMarker.screenX : hoverPointerX;
    const anchorY = hoveredMarker.pinnedByTouch ? hoveredMarker.screenY : hoverPointerY;
    const rect = tip.getBoundingClientRect();
    const x = THREE.MathUtils.clamp(anchorX + 14, 12, Math.max(12, width - rect.width - 12));
    const y = THREE.MathUtils.clamp(anchorY - rect.height - 14, 12, Math.max(12, height - rect.height - 12));
    tip.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
    return;
  }

  if (canvasHoverKind !== "orbit" || !canvasHoveredId) {
    tip.hidden = true;
    return;
  }
  const body = objects.get(canvasHoveredId);
  if (!body || !body.orbitLine?.visible) {
    tip.hidden = true;
    return;
  }
  const key = `orbit:${body.id}`;
  if (tip.dataset.key !== key) {
    const retrogradeTag = isRetrogradeOrbit(body)
      ? '<span class="orbit-hover-tip-tag">逆行</span>'
      : "";
    tip.dataset.key = key;
    tip.classList.remove("is-marker");
    tip.style.setProperty("--orbit-tip-color", body.color || "#aeb7c4");
    tip.innerHTML = `<span class="orbit-hover-tip-dot"></span><span>${body.name}</span><span class="orbit-hover-tip-en">${body.english}</span>${retrogradeTag}`;
  }
  tip.hidden = false;
  const rect = tip.getBoundingClientRect();
  const x = THREE.MathUtils.clamp(hoverPointerX + 14, 12, Math.max(12, width - rect.width - 12));
  const y = THREE.MathUtils.clamp(hoverPointerY - rect.height - 12, 12, Math.max(12, height - rect.height - 12));
  tip.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
}

function setSceneVisibility(dt = 0) {
  const focused = objects.get(state.selected);
  const camDist = camera.position.distanceTo(controls.target);
  const context = focused
    ? THREE.MathUtils.smoothstep(
        camDist / focused.radius,
        14,
        38,
      )
    : 1;

  // Proximity satellite-orbit fade: keeps default close-up portraits spotless while
  // revealing moon systems naturally as you zoom out from a parent planet or satellite.
  let activeSystemParentId = null;
  let moonSystemOpacity = 0;
  let ownMoonOpacity = 0;

  if (focused) {
    if (state.system) {
      activeSystemParentId = focused.id;
      moonSystemOpacity = 1;
    } else if (!focused.parent) {
      const members = systemMembers(focused.id);
      if (members.length > 1) {
        activeSystemParentId = focused.id;
        const baseDist = Math.max(focusedOffset(focused).length(), 1e-4);
        const systemExtent = Math.max(
          1,
          ...members.filter((m) => m.parent).map((m) => m.orbit + m.radius),
        );
        const fadeIn = THREE.MathUtils.smoothstep(camDist / baseDist, 1.38, 2.25);
        const fadeOut =
          1 -
          THREE.MathUtils.smoothstep(
            camDist,
            Math.max(systemExtent * 4.5, baseDist * 4.5),
            Math.max(systemExtent * 8.5, baseDist * 8),
          );
        moonSystemOpacity = fadeIn * fadeOut;
      }
    } else {
      activeSystemParentId = focused.parent;
      const baseDist = Math.max(focusedOffset(focused).length(), 1e-4);
      ownMoonOpacity = THREE.MathUtils.smoothstep(camDist / baseDist, 1.45, 2.55);
      moonSystemOpacity = THREE.MathUtils.smoothstep(camDist / baseDist, 2.3, 4.0);
    }
  }

  for (const body of objects.values()) {
    body.root.visible = body.physicalAvailable;
    if (!body.orbitLine) continue;
    let visOpacity = 0;
    if (body.physicalAvailable && state.orbits) {
      if (!body.parent) {
        visOpacity = focused ? context * (state.system ? 0.22 : 1) : 1;
      } else if (activeSystemParentId && body.parent === activeSystemParentId) {
        visOpacity =
          focused?.id === body.id
            ? Math.max(ownMoonOpacity, moonSystemOpacity)
            : moonSystemOpacity;
      }
    }
    body.orbitLine.visible = visOpacity > 0.002;
    body._orbitVisibilityAlpha = visOpacity;
  }

  // Lazily build/update ellipses only for orbits that are actually visible.
  syncVisibleOrbitGuides(objects, sharedFrame);

  const hoveredId = activeHoveredOrbitId();
  const hoveredBody = hoveredId ? objects.get(hoveredId) : null;
  const hoverActive = Boolean(hoveredBody?.orbitLine?.visible);
  const lerpIn = reducedMotion || dt <= 0 ? 1 : 1 - Math.exp(-dt * 14);
  const lerpOut = reducedMotion || dt <= 0 ? 1 : 1 - Math.exp(-dt * 5.5);
  let stillAnimating = false;
  let lingeringMarkerBody = null;
  let lingeringMarkerHighlight = 0;

  for (const body of objects.values()) {
    const track = body.orbitTrack;
    if (!body.orbitLine) continue;
    if (!track) {
      if (body.orbitLine.material)
        body.orbitLine.material.opacity =
          (body.parent ? 0.22 : !state.selected && hoveredId !== body.id ? 0.052 : 0.17) * (body._orbitVisibilityAlpha || 0);
      continue;
    }
    if (!body.orbitLine.visible) {
      track.highlightCurrent = 0;
      track.dimCurrent = 1;
      continue;
    }

    const isHovered = hoveredId === body.id;
    const isSelected = state.selected === body.id && !state.system;
    const targetHighlight = isHovered ? 1.0 : isSelected ? 0.78 : 0.0;
    const targetDim = hoverActive && !isHovered ? 0.54 : 1.0;

    const hiRate = targetHighlight >= track.highlightCurrent ? lerpIn : lerpOut;
    const dimRate = targetDim <= track.dimCurrent ? lerpIn : lerpOut;
    track.highlightCurrent += (targetHighlight - track.highlightCurrent) * hiRate;
    track.dimCurrent += (targetDim - track.dimCurrent) * dimRate;
    if (
      Math.abs(targetHighlight - track.highlightCurrent) > 0.004 ||
      Math.abs(targetDim - track.dimCurrent) > 0.004
    ) {
      stillAnimating = true;
    } else {
      track.highlightCurrent = targetHighlight;
      track.dimCurrent = targetDim;
    }

    if (track.highlightCurrent > lingeringMarkerHighlight) {
      lingeringMarkerHighlight = track.highlightCurrent;
      lingeringMarkerBody = body;
    }

    // Keep crowded ring-zone shepherd moons calm in wide system view, brightening on zoom/hover.
    let ringZoneFactor = 1;
    if (track.ringZone && body.parent) {
      const parentBody = objects.get(body.parent);
      const parentDist = parentBody
        ? camera.position.distanceTo(parentBody.root.position)
        : camDist;
      const zoomIn = 1 - THREE.MathUtils.smoothstep(parentDist, body.orbit * 3.4, body.orbit * 8.5);
      ringZoneFactor = Math.max(0.28 + 0.72 * zoomIn, track.highlightCurrent);
    }

    const baseOp = THREE.MathUtils.lerp(track.baseOpacity, 0.92, track.highlightCurrent);
    const finalOpacity = baseOp * (body._orbitVisibilityAlpha || 0) * ringZoneFactor;
    track.setVisualState({
      opacity: finalOpacity,
      highlight: track.highlightCurrent,
      dim: track.dimCurrent,
    });
  }

  // Show minimal periapsis/apoapsis & ascending/descending node telemetry ticks on the active
  // (or smoothly fading-out) orbit so crossing the orbit interior to inspect a marker feels effortless.
  const markerBody = hoverActive
    ? hoveredBody
    : focused?.orbitLine?.visible && !state.system
      ? focused
      : lingeringMarkerHighlight > 0.12
        ? lingeringMarkerBody
        : null;
  const markerTrack = markerBody?.orbitTrack;
  const markerOpacity =
    markerTrack && markerTrack.highlightCurrent > 0.12
      ? Math.min(0.95, markerTrack.uniforms.uOpacity.value * 1.35) * markerTrack.highlightCurrent
      : 0;
  if (hoveredMarker && (!markerBody || markerBody.id !== hoveredMarker.bodyId || markerOpacity <= 0.02)) {
    hoveredMarker = null;
  }
  const activeMarkerKind = hoveredMarker && markerBody?.id === hoveredMarker.bodyId
    ? hoveredMarker.kind
    : null;
  orbitMarkers?.update(markerBody, markerOpacity, activeMarkerKind);
  orbitsAnimating = stillAnimating;

  // The Main Asteroid Belt and outer Kuiper Belt are part of the scene, not orbit guides.
  belt?.update({
    camera,
    context,
    focused,
    pixelRatio: renderer.getPixelRatio(),
    viewportHeight: height,
  });
  kuiperBelt?.update({
    camera,
    context,
    focused,
    pixelRatio: renderer.getPixelRatio(),
    viewportHeight: height,
  });
}

function eventArrival(body) {
  if (!state.dynamics) return null;
  const sunlight = body.sunDirection;
  if (['halley','atlas3i','comet-67p'].includes(body.id) && body.physical?.relativeKm.length() < 4 * AU_KM) {
    const velocity = body.physical.relativeVelocityKmS.clone().applyMatrix3(skyRotation(sharedFrame.time.astronomy));
    const pole = sunlight.clone().cross(velocity).normalize();
    return sunlight.clone().multiplyScalar(.58).addScaledVector(pole, pole.y < 0 ? -.85 : .85);
  } else if (body.id === 'earth' && sharedFrame) {
    const moon = sharedFrame.bodies.get('moon')?.relativeKm;
    if (moon) {
      const line = moon.clone().applyMatrix3(skyRotation(sharedFrame.time.astronomy));
      const along = line.dot(sunlight);
      line.addScaledVector(sunlight, -along);
      if (along > 0 && line.length() < 9400) return sunlight.clone().addScaledVector(line, 1 / 6378);
    }
    const stream = !isEarthObservation() && showerAt(SunPosition(sharedFrame.time.astronomy).elon);
    if (stream?.strength > .32) {
      const radiant = equatorialDirection(stream.ra * Math.PI / 180, stream.dec * Math.PI / 180);
      radiant.applyMatrix3(skyRotation(sharedFrame.time.astronomy));
      // Keep the incoming stream above the near horizon while retaining
      // daylight on the opposite part of the visible disc.
      return radiant.projectOnPlane(sunlight).normalize().addScaledVector(sunlight, .12);
    }
  } else if (body.id === 'daphnis' || body.dustDegrees) {
    const saturn = objects.get('saturn');
    const axis = new THREE.Vector3(0,1,0).applyQuaternion(saturn.tilted.quaternion);
    const radial = body.root.position.clone().sub(saturn.root.position).normalize();
    const tangent = axis.clone().cross(radial).normalize();
    return axis.clone().multiplyScalar((Math.sign(axis.dot(sunlight)) || 1) * (body.dustDegrees ? .72 : .39))
      .addScaledVector(tangent, tangent.dot(sunlight) < 0 ? -.23 : .23)
      .addScaledVector(radial, radial.dot(sunlight) < 0 ? -1 : 1);
  }
  return null;
}

function arrivalOffset(body) {
  const distance = focusedOffset(body).length();
  const bearing = camera.position.clone().sub(body.root.position).normalize();
  const initial = eventArrival(body);
  const preferred = (initial || focusedOffset(body)).normalize();
  const candidates = [bearing, preferred];
  const outward = body.sunDirection.clone().negate();
  if (outward.lengthSq() === 0) outward.copy(bearing);
  const sunward = outward.clone().negate();
  candidates.push(sunward);
  for (const base of [bearing, outward, sunward]) {
    for (const angle of [-1.1, -0.55, 0, 0.55, 1.1]) {
      for (const elevation of [-0.25, 0.05, 0.18, 0.4]) {
        const direction = base
          .clone()
          .applyAxisAngle(new THREE.Vector3(0, 1, 0), angle);
        direction.y = elevation;
        candidates.push(direction.normalize());
      }
    }
  }
  for (const other of objects.values()) {
    if (other.parent !== body.id && other.id !== body.parent) continue;
    const away = body.root.position
      .clone()
      .sub(other.root.position)
      .normalize();
    for (const angle of [-0.85, -0.5, 0.5, 0.85])
      candidates.push(
        away.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), angle),
      );
  }
  // Pick a nearby approach bearing with useful background context at the real positions.
  const preview = camera.clone();
  const shift = desiredOffset();
  preview.setViewOffset(width, height, shift.x, shift.y, width, height);
  const reserved = [
    $("planet-info"),
    $("observation-tools"),
    document.querySelector(".scene-toolbar"),
  ]
    .filter((element) => !element.hidden)
    .map((element) => {
      const rect = element.getBoundingClientRect();
      return { x: rect.left, y: rect.top, w: rect.width, h: rect.height };
    });
  const all = [...objects.values()];
  let best = preferred,
    bestScore = -Infinity;
  for (const direction of candidates) {
    // Start from the lit side; users can then freely orbit into the night side.
    if (body.id !== "sun" && direction.dot(outward) > -0.1)
      continue;
    preview.position
      .copy(body.root.position)
      .addScaledVector(direction, distance);
    preview.lookAt(body.root.position);
    preview.updateMatrixWorld();
    if (occludedByBody(body.root.position, preview.position, all, body.id))
      continue;
    let score = direction.dot(bearing) * 0.65;
    if (initial && direction === preferred) score += 24;
    let contextScore = 0;
    if (body.id !== "sun")
      score -= direction.dot(outward) * 1.5;
    if (body.id === "saturn") score += direction.dot(preferred) * 5;
    // Avoid showing an end-on cylinder when the long axis is almost sunward.
    if (body.frontier && body.plateMesh) {
      const longAxis = new THREE.Vector3(1, 0, 0).applyQuaternion(body.displayOrientation);
      score -= 4.3 * Math.pow(direction.dot(longAxis), 2);
      if (body.id === 'arrokoth') {
        score += 2.2 * Math.abs(direction.dot(new THREE.Vector3(0, 1, 0).applyQuaternion(body.displayOrientation)));
      }
    }
    const projected = all.map((other) => projectBody(other, preview));
    const subject = projected.find((item) => item.body.id === body.id);
    for (const item of projected) {
      if (
        item.body.id !== body.id &&
        item.body.id !== body.parent &&
        item.onScreen &&
        !item.occluded
      )
        score -= Math.min(
          20,
          Math.max(0, item.radius / subject.radius - 0.8) * 7,
        );
    }
    const disks = projected.filter((item) => item.onScreen && !item.occluded);
    const occupied = [...reserved];
    for (const item of disks) {
      const other = item.body;
      if (other.id === body.id || !item.inView) continue;
      if (
        preview.position.distanceTo(other.root.position) <
        other.radius * 1.2
      ) {
        score -= 100;
        continue;
      }
      const slot = labelPosition(item, disks, occupied);
      if (!slot) continue;
      occupied.push({ x: slot[0], y: slot[1], w: mobile ? 55 : 63, h: 28 });
      const family =
        other.parent === body.id ||
        other.id === body.parent ||
        (body.parent && other.parent === body.parent);
      contextScore += family ? 3 : other.parent ? 0.2 : 1;
    }
    score += Math.min(contextScore, 5);
    if (score > bestScore) {
      bestScore = score;
      best = direction;
    }
  }
  return best.clone().multiplyScalar(distance);
}

function infoDialogOpen() {
  return Boolean(shortcutsDialog?.openState) || Boolean(galaxyRoam) || observationLabActive || photoGallery?.isOpen || Boolean(scaleComparator?.open) || Boolean(commandPalette?.open) || $('credits-dialog').open || $('body-details-dialog').open || $('moments-dialog').open;
}
function closeSettings() {
  for (const id of ['display-settings','observation-settings','time-settings']) {
    const menu = $(id), restore = menu.open && menu.contains(document.activeElement);
    menu.open = false;
    if (restore) menu.querySelector('summary').focus();
  }
}
function updateDisplaySettings() {
  for (const [id, key, name] of [
    ['activity-toggle','dynamics','动态活动'],
    ['orbit-toggle','orbits','轨道线'],
    ['label-toggle','labels','天体名称'],
    ['constellation-toggle','constellations','星座与深空'],
    ['spacecraft-toggle','spacecraft','深空探测器'],
  ]) {
    const button = $(id);
    if (!button) continue;
    button.querySelector('span').textContent = `${name} · ${state[key] ? '开' : '关'}`;
    button.classList.toggle('active', Boolean(state[key]));
    button.setAttribute('aria-pressed', String(Boolean(state[key])));
  }
}

async function setSpacecraft(next) {
  const target = Boolean(next);
  state.spacecraft = target;
  updateDisplaySettings();
  if (!target) {
    spacecraftLayer?.setEnabled(false);
    requestOrbitFrame();
    return;
  }
  if (!spacecraftLayer) {
    if (spacecraftLoading) return;
    spacecraftLoading = true;
    try {
      const { createSpacecraftLayer } = await import('./spacecraft-layer.js');
      if (disposed) return;
      spacecraftLayer = createSpacecraftLayer({
        scene,
        host: $('app'),
        objects,
        eclipticRotation: starfield.equatorialFrame,
        onFocusPosition(pos, mission) {
          if (state.atlas) setAtlas(false);
          const dir = pos.lengthSq() > 1 ? pos.clone().normalize() : new THREE.Vector3(0, 0.35, 1).normalize();
          const dist = Math.max(48, Math.min(260, pos.length() * 0.42));
          controls.target.copy(pos);
          camera.position.copy(pos).addScaledVector(dir, dist * 0.6).add(new THREE.Vector3(0, dist * 0.45, dist * 0.65));
          controls.update();
          toast(`已聚焦 ${mission.name}`);
          requestOrbitFrame();
        },
        onStateChange: requestOrbitFrame,
      });
    } catch (error) {
      console.error('Spacecraft layer failed:', error);
      state.spacecraft = false;
      updateDisplaySettings();
      toast('深空探测器层暂时无法载入，请重试。');
      return;
    } finally {
      spacecraftLoading = false;
    }
  }
  spacecraftLayer.setEnabled(state.spacecraft);
  requestOrbitFrame();
}

async function openGalaxyRoam(near = false) {
  if (galaxyLoading || infoDialogOpen() || surfaceView || landingBusy || frontierLens || !state.ready) return;
  galaxyLoading = true;
  closeSettings();
  try {
    const { openGalaxy, loadGalaxyCatalog } = await import('./galaxy-roam.js');
    if (!galaxyTargets) galaxyTargets = await loadGalaxyCatalog();
    if (disposed || infoDialogOpen() || surfaceView || landingBusy || frontierLens) return;
    galaxyRoam = openGalaxy({
      host: $('app'), targets: galaxyTargets, near,
      onClose() {
        galaxyRoam = null;
        lastFrame = performance.now();
        requestOrbitFrame();
      },
    });
  } catch (error) {
    console.error('Galaxy view unavailable', error);
    toast('银河系地图加载失败，请重试');
  } finally {
    galaxyLoading = false;
  }
}

async function ensureGalacticZoom() {
  if (galacticZoom || galacticZoomLoading || disposed || !starfield) return;
  galacticZoomLoading = true;
  try {
    const { createGalacticScaleZoom } = await import('./galactic-scale-zoom.js');
    if (disposed) return;
    galacticZoom = createGalacticScaleZoom({
      onExplore: () => openGalaxyRoam(true),
      scene,
      host: $('app'),
      eclipticRotation: starfield.equatorialFrame,
    });
    requestOrbitFrame();
  } catch (error) {
    console.error('Galactic zoom layer failed:', error);
  } finally {
    galacticZoomLoading = false;
  }
}

async function openShortcutsDialog(source = null) {
  if (disposed) return;
  closeSettings();
  try {
    if (!shortcutsDialog) {
      const { createShortcutsDialog } = await import('./shortcuts-and-postcard.js');
      if (disposed) return;
      shortcutsDialog = createShortcutsDialog();
    }
    shortcutsDialog.toggle(source);
  } catch (error) {
    console.error('Shortcuts dialog failed:', error);
  }
}

async function triggerPostcardExport() {
  if (disposed || !renderer) return;
  closeSettings();
  try {
    const { exportSolarPostcard } = await import('./shortcuts-and-postcard.js');
    const focused = state.selected ? objects.get(state.selected) : null;
    const distKm = focused?.physical?.positionKm?.length?.();
    const distanceText = Number.isFinite(distKm) && distKm > 1000
      ? `日心距 ${(distKm / AU_KM).toFixed(3)} AU · 单程光行时 ${(distKm / 299792.458 / 60).toFixed(1)} 分钟`
      : '太阳系全景 · 银河系猎户旋臂';
    const ok = exportSolarPostcard({
      canvas: renderer.domElement,
      renderNow: () => renderer.render(scene, camera),
      targetName: focused ? focused.name : '太阳系总览',
      targetEnglish: focused ? (focused.english || '') : 'SOLAR SYSTEM',
      date: state.date,
      fovDeg: camera.fov,
      distanceText,
    });
    if (ok) toast('已导出天文观测明信片 PNG');
  } catch (error) {
    console.error('Postcard export failed:', error);
    toast('观测明信片导出失败，请重试。');
  }
}

async function setConstellations(next) {
  const target = Boolean(next);
  state.constellations = target;
  updateDisplaySettings();
  if (!target) {
    constellationOverlay?.setEnabled(false);
    requestOrbitFrame();
    return;
  }
  if (!constellationOverlay) {
    if (constellationLoading) return;
    constellationLoading = true;
    try {
      const { createConstellationOverlay } = await import('./sky-constellations.js');
      if (disposed) return;
      constellationOverlay = createConstellationOverlay({
        scene,
        host: $('app'),
        isSurface: false,
        onStateChange: requestOrbitFrame,
      });
    } catch (error) {
      console.error('Constellation overlay failed:', error);
      state.constellations = false;
      updateDisplaySettings();
      toast('星座层暂时无法载入，请重试。');
      return;
    } finally {
      constellationLoading = false;
    }
  }
  constellationOverlay.setEnabled(state.constellations);
  requestOrbitFrame();
}

function setAtlas(open) {
  const restore = !open && $('atlas-panel').contains(document.activeElement);
  state.atlas = open;
  closeSettings();
  $("app").classList.toggle('atlas-open', open);
  if (!open) requestAnimationFrame(() => { revealDockSelection(); updateDockScroll(); });
  $("atlas-panel").hidden = !open;
  $("atlas-tab").classList.toggle("active", open);
  $("atlas-tab").setAttribute("aria-pressed", String(open));
  $("overview-tab").classList.toggle("active", !open);
  $("overview-tab").setAttribute("aria-pressed", String(!open));
  controls.enabled = !open;
  if (open) closeLandmarkBrief();
  updateObservationTools();
  if (open) $('atlas-search').focus();
  else if (restore) $('atlas-tab').focus();
}

function updateResolution(body) {
  if (state.selected === body.id) $('selected-english').textContent = detailPending(body) ? '细节加载中…' : body.english;
  const map =
    body.id === "venus" && body.layerVisible
      ? body.lowMap
      : body.mesh.material.map;
  const pixels = map?.image?.width;
  $("resolution-status").textContent = !body.shapeReady
    ? (failedTextures.has(shapeDataUrl(body)) ? '轮廓预览 · 外形数据未加载' : '轮廓预览 · 正在加载外形')
    : detailPending(body)
    ? `${pixels ? '预览可用' : '基础色预览'} · 正在加载细节`
    : body.plateMesh
    ? "任务实测形状网格"
    : pixels
    ? `${(pixels / 1024).toFixed(pixels % 1024 ? 1 : 0)}K ${body.id === "venus" && !body.layerVisible ? "雷达地表" : "星球纹理"}`
    : "纹理暂不可用";
}

const mib = 1024 ** 2;
const touchInput = matchMedia('(pointer: coarse)');
const highTextureBudget = () => (mobile || touchInput.matches || navigator.deviceMemory <= 4 ? 96 : 224) * mib;
const highTextureBytes = texture => Math.ceil(texture.image.width * texture.image.height * 4 * 4 / 3);
const cachedHighTextureBytes = () => [...new Set(highTextures.values())].reduce((sum, texture) => sum + highTextureBytes(texture), 0);

function releaseUnusedHighTexture(texture) {
  if (!texture) return;
  // Several moons share one map. Let all subscribers record their ownership
  // before releasing a texture displaced by a different request.
  queueMicrotask(() => {
    if (disposed || [...highTextures.values()].includes(texture)) return;
    if ([...objects.values()].some(body => body.mesh.material.map === texture)) return;
    textureResources.release(texture);
  });
}

function evictHighTexture(id) {
  const texture = highTextures.get(id);
  if (!texture) return;
  highTextures.delete(id);
  const body = objects.get(id);
  const material = body.mesh.material;
  material.map = body.id === "venus" && !body.layerVisible ? body.surfaceMap : body.lowMap;
  if (material.bumpMap) material.bumpMap = material.map;
  material.needsUpdate = true;
  releaseUnusedHighTexture(texture);
}

function trimHighTextures() {
  for (const id of highTextures.keys()) {
    if (cachedHighTextureBytes() <= highTextureBudget()) break;
    if (id !== state.selected) evictHighTexture(id);
  }
  const selected = highTextures.get(state.selected);
  if (selected && highTextureBytes(selected) > highTextureBudget()) {
    evictHighTexture(state.selected);
    void loadHighTexture(objects.get(state.selected));
  }
}

function wantsFullTexture(body) {
  if (highTextureBudget() < 171 * mib || renderer.capabilities.maxTextureSize < 8192 ||
      !body.physicalAvailable || (body.id === "venus" && body.layerVisible)) return false;
  const { x, y, radius, depth } = bodyScreenBounds(body, camera);
  return depth > body.radius && 2 * radius * renderer.getPixelRatio() >= 1200 &&
    x + radius > 0 && x - radius < width && y + radius > 0 && y - radius < height;
}

async function loadHighTexture(body, retry = false, fullResolution = false) {
  if (!body.high) return;
  const previous = highTextures.get(body.id);
  if (previous && (!fullResolution || previous.image.width >= 8192)) {
    highTextures.delete(body.id);
    highTextures.set(body.id, previous);
    queueHighTexture(body, previous);
    return;
  }
  const [preferred, ...fallbacks] = highTextureCandidates(body.high, fullResolution);
  const priority = retry ? 100 : selectedHighPriority;
  const options = {
    priority, detail: true, timeout: 180000, preempt: retry,
    fallbacks: fallbacks.map(key => textureRoot + key),
  };
  if (highInFlight.has(body.id)) {
    const active = highInFlight.get(body.id);
    if (active.preferred === preferred) {
      textureResources.queue.reprioritize(textureRoot + preferred, priority);
      if (retry) {
        void textureResources.texture(textureRoot + preferred, options).catch(() => {});
      }
    }
    return active.promise;
  }
  const failureKey = fullResolution ? body.high : preferred;
  const promise = (async () => {
    try {
      const loaded = await textureResources.texture(textureRoot + preferred, options);
      if (disposed) return;
      clearTextureFailure(failureKey);
      if (highTextureBytes(loaded) > highTextureBudget() ||
          (fullResolution && (state.selected !== body.id || !wantsFullTexture(body)))) {
        releaseUnusedHighTexture(loaded);
        return;
      }
      highTextures.delete(body.id);
      highTextures.set(body.id, loaded);
      trimHighTextures();
      void queueHighTexture(body, loaded).finally(() => releaseUnusedHighTexture(previous));
    } catch {
      recordTextureFailure(failureKey, () => loadHighTexture(body, true, fullResolution),
        () => state.selected === body.id && (!fullResolution || wantsFullTexture(body)));
    } finally {
      if (highInFlight.get(body.id)?.promise === promise) highInFlight.delete(body.id);
      updateResourceStatus();
    }
  })();
  highInFlight.set(body.id, { preferred, promise });
  updateResourceStatus();
  return promise;
}

function queueHighTexture(body, texture) {
  return frameWork.run(`high:${body.id}`, () => {
    const current = highTextures.get(body.id);
    if (!current) return;
    renderer.initTexture(current);
    applyHighTexture(body);
  }, { priority: body.id === state.selected ? selectedHighPriority : 0,
    visible: () => highTextures.get(body.id) !== texture || usefulToUpload(body) }).catch(() => {});
}

function applyHighTexture(body) {
  if (body.id !== "venus" || !body.layerVisible) {
    const tempPreview = body.thumbPreviewMap;
    body.thumbPreviewMap = null;
    body.mesh.material.map = highTextures.get(body.id);
    body.mesh.material.color.set('#ffffff');
    if (body.mesh.material.bumpMap)
      body.mesh.material.bumpMap = body.mesh.material.map;
    body.mesh.material.needsUpdate = true;
    tempPreview?.dispose();
  }
  if (state.selected === body.id) updateResolution(body);
  requestOrbitFrame();
}

function setLayer(visible) {
  const body = objects.get(state.selected);
  if (!body?.layer) return;
  body.layerVisible = visible;
  if (body.clouds) body.clouds.visible = visible;
  if (body.id === "venus") {
    if (!visible && !body.surfaceMap) void requestBaseTexture('2k_venus_surface.jpg', 96);
    else if (visible) {
      baseTexturePriorities.set('2k_venus_surface.jpg', -5);
      textureResources.queue.reprioritize(baseTextureUrl('2k_venus_surface.jpg'), -5);
      frameWork.reprioritize('upload:2k_venus_surface.jpg', -5);
    }
    body.mesh.material.map = visible
      ? body.lowMap
      : highTextures.get(body.id) || body.surfaceMap;
    body.mesh.material.needsUpdate = true;
    if (body.atmosphere) body.atmosphere.mesh.visible = visible;
    $("caption-title").textContent = visible ? "金星云层" : "金星地表";
    $("caption-detail").textContent = visible
      ? "硫酸云 / 浓密大气"
      : "雷达地形 / 着色示意";
  }
  $("layer-toggle").checked = visible;
  updateResolution(body);
  updateActivityUi();
}

function selectBody(id) {
  if (!state.ready) return;
  const body = objects.get(id);
  if (!body) return;
  canvasHoveredId = null;
  canvasHoverKind = null;
  hoveredMarker = null;
  hideOrbitTooltip();
  const fromAtlas = state.atlas;
  clearLandmark();
  setAtlas(false);
  state.selected = id;
  $("observation-settings").open=false;
  rotationFollow.reset(); pendingArrival = null;
  state.close = false;
  state.system = false;
  $("app").classList.remove("system-view");
  if (isEarthObservation()) {
    state.date = Date.now();
    updatePositions();
    syncObservedEarth();
  }
  manualCatalogZone = null;
  const nextCatalog = dockCatalogFor(body);
  if (!state.catalog.startsWith('system:')) state.mainCatalog = state.catalog;
  if (!nextCatalog.startsWith('system:')) state.mainCatalog = nextCatalog;
  setCatalog(nextCatalog);
  state.nightView = false;
  if (id !== "sun" && state.solarFilter !== "continuum") {
    state.solarFilter = dynamics?.setSolarFilter("continuum") || "continuum";
  }
  $("app").classList.add("focused");
  $("intro").hidden = true;
  $("planet-info").hidden = false;
  $("planet-info").scrollTop = 0;
  $("planet-info-content").scrollTop = 0;
  photoGallery?.clearBody();
  $("focus-caption").hidden = false;
  $("planet-category").textContent = body.category;
  $("planet-title").textContent = body.name;
  $("selected-name").textContent = body.name;
  keelerApproach.reset();
  $("keeler-flight").hidden = id !== "daphnis";
  $("sl9-button").hidden = id !== "jupiter";
  $("tiangong-button").hidden = id !== "earth";
  $("jovian-event").hidden = true;
  $("selected-english").textContent = body.english;
  $("planet-english").textContent = body.english;
  $("planet-description").textContent = body.description;
  $("planet-facts").innerHTML = body.facts
    .map(
      ([name, value, unit]) =>
        `<div><dt>${name}</dt><dd>${value}<small>${unit}</small></dd></div>`,
    )
    .join("");
  $("feature-title").textContent = activityProfiles[id].title;
  $("feature-description").textContent = activityProfiles[id].text;
  $("caption-title").textContent =
    id === "sun" && state.solarFilter === "halpha" ? "Hα 色球（示意）" : body.caption;
  $("caption-detail").textContent =
    id === "sun" && state.solarFilter === "halpha"
      ? "656.3 nm 假彩色示意 · 暗条、谱斑与日珥"
      : body.detail;
  $("surface-button").querySelector("span").textContent = body.closeName;
  $("layer-control").hidden = !body.layer;
  $("layer-label").textContent = body.layer || "";
  $("layer-toggle").checked = body.layerVisible;
  $("view-status").textContent = `${body.name} / 近轨道观测`;
  $("selection-announcement").textContent =
    `已选中${body.name}，${body.feature}。`;
  document.querySelectorAll(".planet-choice, .atlas-item").forEach((button) => {
    const selected = button.dataset.body === id;
    button.classList.toggle("selected", selected);
    button.setAttribute("aria-pressed", String(selected));
  });
  controls.minDistance = body.id === "sun" ? body.radius * 1.28 : body.radius * 1.09;
  controls.maxDistance = GALACTIC_MAX_DISTANCE;
  controls.enablePan = false;
  controls.rotateSpeed = 0.55;
  controls.maxPolarAngle = Math.PI - 0.05;
  if (body.surfaceShaderDeferred && !body.surfaceShaderReady) {
    void upgradeBodySurfaceShader(body, { immediate: true });
  }
  const parentBody = body.parent ? objects.get(body.parent) : null;
  if (parentBody?.surfaceShaderDeferred && !parentBody.surfaceShaderReady) {
    void upgradeBodySurfaceShader(parentBody, { immediate: true });
  }
  dynamics.setFocus(id);
  landmarkView.setBody(id);
  updateFamilyPicker();
  updateObservationTools();
  if (fromAtlas) $('body-details-button').focus();
  updateActivityUi();
  setSceneVisibility();
  refreshObservationGate();
  if(body.physicalAvailable) flyTo(body.root.position, arrivalOffset(body));
  else { flight=null; pendingArrival=body.id; }
  setLayer(body.layerVisible);
  updateResolution(body);
  if (firstFrameAt !== null) prioritizeObservation(body);
}

function goOverview() {
  if (!state.ready) return;
  canvasHoveredId = null;
  canvasHoverKind = null;
  hoveredMarker = null;
  hideOrbitTooltip();
  setAtlas(false);
  clearLandmark();
  state.selected = null;
  holdBackground(false);
  if (state.solarFilter !== "continuum") {
    state.solarFilter = dynamics?.setSolarFilter("continuum") || "continuum";
  }
  $("observation-settings").open=false;
  rotationFollow.reset(); pendingArrival = null; refreshObservationGate();
  setCatalog('planets');
  state.mainCatalog = 'planets';
  manualCatalogZone = null;
  state.close = false;
  state.system = false;
  $("app").classList.remove("system-view");
  $("app").classList.remove("focused");
  $("intro").hidden = false;
  $("planet-info").hidden = true;
  $("focus-caption").hidden = true;
  landmarkView.setBody(null);
  dynamics.setFocus(null);
  updateFamilyPicker();
  updateObservationTools();
  $("view-status").textContent = "日心轨道视图";
  $("resolution-status").textContent = "距离与大小为示意比例";
  document.querySelectorAll(".planet-choice, .atlas-item").forEach((button) => {
    button.classList.remove("selected");
    button.setAttribute("aria-pressed", "false");
  });
  controls.minDistance = 20;
  controls.maxDistance = GALACTIC_MAX_DISTANCE;
  controls.rotateSpeed = 0.45;
  controls.maxPolarAngle = Math.PI * 0.83;
  setSceneVisibility();
  flyTo(new THREE.Vector3(), overviewPosition(), 1500);
}

// Tiangong uses a published, dated orbit. Suspend the solar view rather
// than moving its clock or deriving positions from display-space distances.
async function openTiangong(shot, options = null) {
  if (disposed || !state.ready || state.selected !== 'earth' ||
      observationLabOpening || landingBusy || surfaceView || infoDialogOpen()) return;
  observationLabOpening = true;
  const trigger = $('tiangong-button');
  trigger.setAttribute('aria-busy', 'true');
  const release = () => {
    frontierLens = null;
    observationLabActive = false;
    lastFrame = performance.now();
    if (!disposed) { requestOrbitFrame(); trigger.focus({ preventScroll: true }); }
  };
  try {
    const { createStation } = await import('./tiangong/experience.js');
    if (disposed || state.selected !== 'earth' || surfaceView || landingBusy || infoDialogOpen()) return;
    observationLabActive = true;
    cancelAnimationFrame(orbitFrame);
    orbitFrame = 0;
    // The atlas already decoded Earth for its first frame. Hand over just
    // pixels and promises, never textures owned by the other WebGL context.
    const earthImages = () => ({
      ground: (highTextures.get('earth') || textureMap.get('2k_earth_daymap.jpg'))?.image,
      clouds: textureMap.get('2k_earth_clouds.jpg')?.image,
      night: textureMap.get('earth_night_2016.jpg')?.image,
      refine: key => requestBaseTexture(key, 93).then(texture => texture?.image),
    });
    frontierLens = createStation({ shot, offset: options?.offset, porthole: options?.porthole, onClose: release, earthImages });
  } catch (error) {
    if (observationLabActive) release();
    if (!disposed && state.selected === 'earth') {
      console.warn('Unable to open Tiangong', error);
      toast('天宫加载失败，点按可重试。');
    }
  } finally {
    observationLabOpening = false;
    trigger.removeAttribute('aria-busy');
  }
}

async function openFrontierLens(body) {
  if (observationLabOpening || observationLabActive || landingBusy || disposed || !body.physicalAvailable) return;
  observationLabOpening = true;
  const trigger = $(body.id === 'jupiter' ? 'sl9-button' : 'surface-button');
  trigger.setAttribute('aria-busy', 'true');
  const release = () => {
    frontierLens = null;
    observationLabActive = false;
    lastFrame = performance.now();
    if (!disposed) { requestOrbitFrame(); trigger.focus({ preventScroll: true }); }
  };
  try {
    const { lensBodies, prepareLens, createLens } = await import('./frontier/lens.js');
    const [vector] = await Promise.all([
      prepareLens(body.id, physicalState.ephemeris),
      ...lensBodies(body.id).flatMap(id => {
        const world = objects.get(id);
        return [prepareBody(world, 105), requestBody(world, 105)];
      }),
    ]);
    if (disposed || state.selected !== body.id || landingBusy || surfaceView || infoDialogOpen()) return;
    observationLabActive = true;
    cancelAnimationFrame(orbitFrame);
    orbitFrame = 0;
    frontierLens = createLens({ id: body.id, objects, vector, epoch: sharedFrame.time, onClose: release });
  } catch (error) {
    if (observationLabActive) release();
    if (!disposed && state.selected === body.id) {
      console.warn('Unable to open close view', error);
      toast('近景加载失败，点按可重试。');
    }
  } finally {
    observationLabOpening = false;
    trigger.removeAttribute('aria-busy');
  }
}

function toggleClose() {
  const body = objects.get(state.selected);
  if (!body || !body.physicalAvailable) return;
  if (state.system) {
    selectBody(body.id);
    return;
  }
  clearLandmark();
  state.close = !state.close;
  $("focus-caption").hidden = state.close;
  if (state.close && body.id === "venus") setLayer(false);
  $("surface-button").querySelector("span").textContent = state.close
    ? "返回星球全貌"
    : body.closeName;
  $("view-status").textContent =
    `${body.name} / ${state.close ? "细节观测" : "近轨道观测"}`;
  // A shared close-up may arrive while the first selection is still in
  // flight. Use its chosen bearing, never the unrelated overview camera.
  const pending = flight?.kind === "travel" &&
    (eventArrival(body) || body.id === 'phobos' || body.id === 'saturn');
  const bearing = pending ? flight.endOffset.clone().normalize()
    : camera.position.clone().sub(body.root.position).normalize();
  flyTo(
    body.root.position,
    bearing.multiplyScalar(focusedOffset(body, state.close).length()),
    950,
    "zoom",
  );
  prioritizeObservation(body);
}

function zoom(factor) {
  if (!state.ready || state.atlas) return;
  if (state.selected && !objects.get(state.selected)?.physicalAvailable) return;
  applyDistanceLimits();
  const target = objects.get(state.selected)?.root.position || controls.target;
  const offset = camera.position.clone().sub(target);
  const distance =
    flight?.kind === "zoom" ? flight.endOffset.length() : offset.length();
  const nextDistance = THREE.MathUtils.clamp(
    distance * factor,
    controls.minDistance,
    controls.maxDistance,
  );
  flyTo(target, offset.setLength(nextDistance), 380, "zoom");
}

function updatePlayButton() {
  const label = state.playing ? "暂停运动" : "继续运动";
  $("play-toggle").innerHTML =
    `<i data-lucide="${state.playing ? "pause" : "play"}"></i>`;
  $("play-toggle").setAttribute("aria-label", label);
  $("play-toggle").setAttribute("data-tip", label);
  $("play-toggle").setAttribute("aria-pressed", String(!state.playing));
  refreshIcons();
  updateActivityUi();
}

function updateActivityUi() {
  if (!dynamics || !state.selected) return;
  const profile = activityProfiles[state.selected];
  const status = dynamics.status();
  const impact = state.selected === 'jupiter' && state.dynamics && jovianImpact?.label;
  const caption = $('jovian-event');
  if(state.selected==='daphnis'){
    const distance=camera.position.distanceTo(objects.get('daphnis').root.position)/objects.get('daphnis').radius;
    const text=distance<=(width<height?15:9.8)||keelerApproach.strength>.65?'返回全貌':'贴环飞行';
    const label=$('keeler-flight').querySelector('span');
    if(label.textContent!==text)label.textContent=text;
  }
  const eventText = impact ? impact + ' · 模拟' : state.dynamics && ambientEvents?.label;
  if (eventText && caption.textContent !== eventText) caption.textContent = eventText;
  if (caption.hidden === Boolean(eventText)) caption.hidden = !eventText;
  const label = !state.playing
    ? "已暂停"
    : state.system
      ? "卫星绕行"
    : impact || status?.label || profile.idle;
  if ($("activity-state").textContent !== label) $("activity-state").textContent = label;
  $("activity-state").classList.toggle(
    "event-active",
    Boolean((status?.event || impact) && state.playing && state.dynamics),
  );
  if ($("event-label").textContent !== profile.trigger) $("event-label").textContent = profile.trigger;
  $("event-trigger").disabled =
    !state.playing || !state.dynamics || state.system || !objects.get(state.selected)?.physicalAvailable || Boolean(status?.event);
  $('rotation-toggle').classList.toggle('active',state.followRotation);
  $('rotation-toggle').setAttribute('aria-pressed',String(state.followRotation));
  const followLabel='跟随自转 · '+(state.followRotation ? (state.system ? '暂缓' : '已开启') : '已关闭');
  $('rotation-toggle').querySelector('span').textContent=followLabel;
  $('rotation-toggle').setAttribute('aria-label',followLabel);
}

function triggerActivity() {
  if (isEarthObservation()) return;
  if (!state.selected || !state.playing || !state.dynamics || state.system)
    return;
  const body = objects.get(state.selected);
  if (!body.physicalAvailable) return;
  clearLandmark();
  state.nightView = false;
  updateObservationTools();
  if (body.layer && !body.layerVisible) setLayer(true);
  if (body.id === 'saturn') {
    dynamics.trigger();
    selectLandmark('saturn-storm');
    updateActivityUi();
    return;
  }
  if (body.id === 'neptune') {
    dynamics.trigger();
    selectLandmark('neptune-vortex');
    updateActivityUi();
    return;
  }
  if (body.id === 'uranus') {
    dynamics.trigger();
    selectLandmark('uranus-storm');
    updateActivityUi();
    return;
  }
  if (body.id === 'ceres') {
    selectLandmark('occator');
    return;
  }
  if (body.id === 'europa') {
    dynamics.trigger();
    selectLandmark('europa-plumes');
    updateActivityUi();
    return;
  }
  if (body.id === "sun") {
    dynamics.trigger();
    if (state.close) {
      state.close = false;
      $("focus-caption").hidden = false;
      $("surface-button").querySelector("span").textContent = body.closeName;
      $("view-status").textContent = `${body.name} / 近轨道观测`;
    }
    const direction = dynamics.eventViewDirection("sun");
    const targetOffset = direction
      ? direction.multiplyScalar(focusedOffset(body).length())
      : focusedOffset(body);
    flyTo(body.root.position, targetOffset, 850);
    updateActivityUi();
    return;
  } else {
    const direction = dynamics.eventViewDirection(body.id);
    if (direction) {
      const distance = Math.min(
        camera.position.distanceTo(controls.target),
        focusedOffset(body).length(),
      );
      flyTo(body.root.position, direction.multiplyScalar(distance), 850);
    }
  }
  dynamics.trigger();
  updateActivityUi();
}

function updateLandingAvailability() {
  const id = state.selected;
  const canLand = !state.system && landableBodyIds.includes(id) && Boolean(objects.get(id)?.physicalAvailable) && !observationGate?.blocked;
  landmarkView?.setLandingAvailable(canLand);
  $('landing-tip').hidden = !canLand;
}

function updateObservationTools() {
  updateCloudUi();
  updateLandingAvailability();
  const id = state.selected;
  const family = familyOf(objects.get(id));
  $("observation-settings").hidden = !(family || landmarks[id]?.length || ["earth","saturn","sun"].includes(id));
  if ($('observation-settings').hidden && $('observation-settings').contains(document.activeElement)) $('body-details-button').focus();
  const visible =
    id &&
    !state.atlas &&
    true;
  $("observation-tools").hidden = !visible;
  document.querySelector(".landmark-picker").hidden =
    state.system || !landmarks[id]?.length;
  $("solar-filter-picker").hidden = state.system || id !== "sun";
  $("solar-filter-select").value = state.solarFilter;
  $("night-view").hidden = state.system || id !== "earth";
  $("night-control").hidden = state.system || id !== "earth";
  $("shadow-control").hidden =
    state.system || !["earth", "saturn"].includes(id);
  $("night-toggle").disabled = !objects.get("earth")?.nightMap;
  $("night-toggle").checked = state.nightLights;
  $("shadow-toggle").checked = state.shadows;
  $("shadow-control").title = id === "saturn" ? "土星环投影" : "云层投影";
  $("shadow-label").textContent = $("shadow-control").title;
  $("shadow-toggle").setAttribute("aria-label", $("shadow-control").title);
  const label = state.nightView ? "观测昼侧" : "观测夜侧";
  $("night-view").setAttribute("aria-label", label);
  $("night-view").querySelector("span").textContent=label;
  $("night-view").dataset.tip = label;
  $("night-view").classList.toggle("active", state.nightView);
  $("landmark-clear").hidden = !landmarkView?.active;
}

function crystalPalaceAnchor() {
  if (!isSongbird2077Active(state.date)) return null;
  const moon = objects.get("moon");
  const earth = objects.get("earth");
  const l1 = computeEarthMoonL1Display(earth, moon, state.date);
  if (!l1 || !moon?.mesh) return null;
  moon.mesh.updateWorldMatrix(true, false);
  const localPoint = moon.mesh.worldToLocal(l1.position.clone());
  // Frame Crystal Palace from a sunlit 3/4 oblique angle so both sunlit hull
  // rings and shadowed warm habitat windows read crisply with the Moon beyond.
  const sunDir = moon.sunDirection.clone().normalize();
  const fromMoon = l1.position.clone().sub(moon.root.position).normalize();
  const worldView = sunDir
    .multiplyScalar(0.58)
    .addScaledVector(l1.side, 0.54)
    .addScaledVector(l1.lift, 0.42)
    .addScaledVector(fromMoon, 0.24)
    .normalize();
  const localView = worldView
    .transformDirection(moon.mesh.matrixWorld.clone().invert())
    .normalize();
  return { point: localPoint, viewDirection: localView, extent: 1 };
}

function updateSongbird2077Orbit(dt = 0) {
  const active = isSongbird2077Active(state.date);
  if (active && !songbirdBrief) void ensureSongbirdModules();
  if (active !== songbird2077WasActive) {
    songbird2077WasActive = active;
    if (!active) {
      songbirdRadio?.stop();
      if (landmarkView?.active?.id === "crystal-palace-l1") {
        clearLandmark();
        const moon = objects.get("moon");
        if (moon && state.selected === "moon") flyTo(moon.root.position, focusedOffset(moon), 850);
      }
    }
    if (!$("landmark-brief").hidden && landmarkView?.active) {
      songbirdBrief?.update(landmarkView.active);
    }
  }
  if (!crystalPalaceOrbit) return;
  const earth = objects.get("earth");
  const moon = objects.get("moon");
  const l1 = active ? computeEarthMoonL1Display(earth, moon, state.date) : null;
  const visible = Boolean(active && l1 && earth?.root.visible && moon?.root.visible);
  crystalPalaceOrbit.group.visible = visible;
  if (!visible || !l1) return;
  if (!reducedMotion && state.playing && dt > 0) songbirdClock += dt;
  crystalPalaceSunDir.copy(moon.sunDirection).normalize();
  crystalPalaceOrbit.group.position.copy(l1.position);
  crystalPalaceOrbit.group.lookAt(earth.root.position);
  crystalPalaceOrbit.group.rotateX(0.18);
  crystalPalaceOrbit.group.rotateZ(0.32);
  const camDist = camera ? camera.position.distanceTo(l1.position) : 2;
  const glowStrength = THREE.MathUtils.smoothstep(camDist, 0.60, 2.4) * 0.55;
  crystalPalaceOrbit.step(songbirdClock, glowStrength);
  if (!$("landmark-brief").hidden && landmarkView?.active?.id === "crystal-palace-l1") {
    songbirdBrief?.update(landmarkView.active);
  }
}

let almanacEvents = [];
let almanacBaseMode = 'sim';

async function renderAlmanacSection(mode = almanacBaseMode) {
  almanacBaseMode = mode;
  const host = $('moments-almanac-section');
  if (!host) return;
  const baseMs = mode === 'now' ? Date.now() : state.date;
  const baseIso = new Date(baseMs).toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
  host.innerHTML = `<div class="moments-almanac-bar"><span class="moments-almanac-meta">正在基于 Astronomy Engine 实时推算 <strong>${baseIso}</strong> 之后的天象…</span></div>`;
  try {
    const { computeLiveAlmanac } = await import('./ephemeris-almanac.js');
    if (disposed) return;
    almanacEvents = computeLiveAlmanac(new Date(baseMs), physicalState);
    const bodyById = new Map(bodies.map((body) => [body.id, body]));
    host.innerHTML = `
      <div class="moments-almanac-bar">
        <span class="moments-almanac-meta">推算起点：<strong>${baseIso}</strong>（实时计算下一次日食、月食、满月、冲日、大距、节气与木卫影凌）</span>
        <div class="moments-almanac-actions">
          <button type="button" class="moments-almanac-btn" data-almanac-mode="sim">以当前模拟日期推算</button>
          <button type="button" class="moments-almanac-btn" data-almanac-mode="now">以现实此刻推算</button>
        </div>
      </div>
      <div class="moments-grid">${almanacEvents.map((m, idx) => {
        const body = bodyById.get(m.bodyId);
        const iconMarkup = body ? `<span class="moment-card-thumb">${thumb(body)}</span>` : '';
        return `
        <button type="button" class="moment-card" data-almanac-index="${idx}" title="${m.provenance}">
          ${iconMarkup}
          <span class="moment-card-body">
            <span class="moment-card-header"><strong>${m.title}</strong><span class="moment-card-tag is-almanac">${m.countdown}</span></span>
            <span class="moment-card-sub">${m.subtitle}</span>
            <span class="moment-card-brief">${m.brief}</span>
          </span>
        </button>`;
      }).join('')}</div>`;
    host.querySelectorAll('[data-almanac-mode]').forEach((btn) => {
      btn.addEventListener('click', () => void renderAlmanacSection(btn.dataset.almanacMode));
    });
    host.querySelectorAll('[data-almanac-index]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const eventItem = almanacEvents[Number(btn.dataset.almanacIndex)];
        if (eventItem) void applyCelestialMoment(eventItem);
      });
    });
    if (thumbnailObserver) {
      host.querySelectorAll('[data-thumbnail]').forEach((el) => {
        if (!el.style.getPropertyValue('--texture')) thumbnailObserver.observe(el);
      });
    }
  } catch (err) {
    console.error('Live almanac failed:', err);
    host.innerHTML = `<div class="moments-almanac-bar"><span class="moments-almanac-meta">星历预报暂时无法计算，请稍后重试。</span></div>`;
  }
}

function setMomentsGroup(groupId) {
  activeMomentGroup = groupId;
  const tabs = $("moments-tabs");
  const list = $("moments-list");
  if (tabs) {
    tabs.querySelectorAll("[data-moment-tab]").forEach((tab) => {
      const selected = tab.dataset.momentTab === groupId;
      tab.classList.toggle("active", selected);
      tab.setAttribute("aria-selected", String(selected));
    });
  }
  if (list) {
    const isAlmanac = groupId === "almanac";
    list.classList.toggle("is-filtered", groupId !== "all");
    list.querySelectorAll(".moments-section").forEach((section) => {
      if (section.dataset.momentGroup === "almanac") {
        section.hidden = !isAlmanac;
      } else {
        section.hidden = isAlmanac || (groupId !== "all" && section.dataset.momentGroup !== groupId);
      }
    });
    if (isAlmanac) void renderAlmanacSection(almanacBaseMode);
  }
  const content = document.querySelector("#moments-dialog .moments-content");
  if (content) content.scrollTop = 0;
}

function renderMomentsDialog() {
  const container = $("moments-list");
  const tabs = $("moments-tabs");
  if (!container) return;
  const bodyById = new Map(bodies.map((body) => [body.id, body]));
  const totalLabel = `${CELESTIAL_MOMENTS.length} 处`;
  if ($("moments-total")) $("moments-total").textContent = totalLabel;
  if ($("explore-moments-count")) $("explore-moments-count").textContent = totalLabel;

  if (tabs) {
    const tabEntries = [
      { id: "all", label: "全部", count: CELESTIAL_MOMENTS.length },
      { id: "almanac", label: "实时星历预报", count: "LIVE" },
      ...MOMENT_GROUPS.map((group) => ({
        id: group.id,
        label: group.label,
        count: CELESTIAL_MOMENTS.filter((m) => m.group === group.id).length,
      })),
    ];
    tabs.innerHTML = tabEntries.map((entry) => `
      <button type="button" role="tab" class="moments-tab${entry.id === activeMomentGroup ? " active" : ""}" data-moment-tab="${entry.id}" aria-selected="${entry.id === activeMomentGroup}">
        <span>${entry.label}</span><small>${entry.count}</small>
      </button>`).join("");
    tabs.querySelectorAll("[data-moment-tab]").forEach((button) => {
      button.addEventListener("click", () => setMomentsGroup(button.dataset.momentTab));
    });
  }

  container.innerHTML = MOMENT_GROUPS.map((group) => {
    const items = CELESTIAL_MOMENTS.filter((m) => m.group === group.id);
    return `<section class="moments-section" data-moment-group="${group.id}">
      <div class="moments-section-header">
        <h3>${group.label}</h3>
        <span class="moments-section-count">${items.length}</span>
      </div>
      <div class="moments-grid">${items.map((m) => {
        const body = bodyById.get(m.bodyId);
        const iconMarkup = body ? `<span class="moment-card-thumb">${thumb(body)}</span>` : "";
        const isSurface = m.category === "surface";
        const view = momentViews.get(m.id);
        const card = `
        <button type="button" class="moment-card" data-moment-id="${m.id}" data-group="${m.group}" title="${m.provenance}">
          ${iconMarkup}
          <span class="moment-card-body">
            <span class="moment-card-header"><strong>${m.title}</strong><span class="moment-card-tag${isSurface ? " is-surface" : ""}">${isSurface ? "着陆" : "轨道"}</span></span>
            <span class="moment-card-sub">${m.meta || m.subtitle}</span>
            <span class="moment-card-brief">${m.brief || m.summary}</span>
          </span>
        </button>`;
        if (!view) return card;
        const [shot, label] = view;
        return `<div class="moment-pair">${card}
          <button type="button" class="moment-detail" data-moment-shot="${shot}" aria-label="${m.title} · ${label}">${label} <span aria-hidden="true">↗</span></button></div>`;
      }).join("")}</div>
    </section>`;
  }).join("") + `<section class="moments-section" id="moments-almanac-section" data-moment-group="almanac" hidden></section>`;
  container.querySelectorAll("[data-moment-shot]").forEach(button => {
    button.addEventListener("click", () => void openSolarObservatory(button, button.dataset.momentShot));
  });
  container.querySelectorAll("[data-moment-id]").forEach((button) => {
    button.addEventListener("click", () => {
      const moment = momentById(button.dataset.momentId);
      if (moment) void applyCelestialMoment(moment);
    });
  });
  setMomentsGroup(activeMomentGroup);
}

async function openSolarObservatory(source, labId = null, options = null) {
  if (!state.ready || disposed || surfaceView || landingBusy || observationLabOpening || observationLabActive) return;
  observationLabOpening = true;
  source?.setAttribute("aria-busy", "true");
  try {
    if (!observationLab) {
      const { createObservatory } = await import("./observatory.js");
      if (disposed || surfaceView || landingBusy) return;
      observationLab = createObservatory({
        returnToMoment(shot, error) {
          if (disposed) return;
          const moment = momentById(shotMoments.get(shot));
          openMomentsDialog($("topbar-moments"), activeMomentGroup === 'all' ? 'all' : moment.group);
          $("moments-live-status").textContent = error;
          const target = $("moments-list").querySelector(`[data-moment-shot="${shot}"]`);
          target?.focus({ preventScroll: true });
          target?.scrollIntoView({ block: "nearest" });
        },
        onActive(active) {
          observationLabActive = active;
          if (active) {
            cancelAnimationFrame(orbitFrame); orbitFrame = 0;
          } else {
            lastFrame = performance.now();
            requestOrbitFrame();
          }
        },
        solar: Object.freeze({
          snapshot: () => ({ date: state.date, selected: state.selected }),
          async openSurface(siteId) {
            // Explicit handoff out of the lab only for its existing archive site.
            if (siteId !== "mars-three-forks" || disposed) return;
            const site = resolveLandingSite(siteId);
            if (!site?.date) return;
            observationLab.close();
            await applyCelestialMoment({ bodyId: "mars", siteId, date: site.date,
              category: "surface", title: "三岔口 · 毅力号", playing: false });
          },
        }),
      });
    }
    if ($("moments-dialog").open) {
      momentsOpener = null;
      $("moments-dialog").close();
      source = $("topbar-observatory");
    }
    closeSettings();
    observationLab.open({ source, id: labId, options });
  } catch (error) {
    console.error("opening observatory", error);
    toast("观测实验室未能加载，请稍后重试。");
  } finally {
    observationLabOpening = false;
    // Restore both possible entry buttons after a source handoff.
    $("topbar-observatory").removeAttribute("aria-busy");
    $("moments-observatory").removeAttribute("aria-busy");
  }
}

function openMomentsDialog(opener, initialGroup = "all") {
  if (!state.ready) return;
  momentsOpener = opener || null;
  closeSettings();
  $("moments-live-status").textContent = "";
  setMomentsGroup(initialGroup);
  $("moments-dialog").showModal();
  if (thumbnailObserver) {
    document.querySelectorAll("#moments-list [data-thumbnail]").forEach((element) => {
      if (!element.style.getPropertyValue("--texture")) thumbnailObserver.observe(element);
    });
  }
}

async function applyCelestialMoment(moment) {
  if (!state.ready || !moment || momentBusy) return;
  const targetBody = objects.get(moment.bodyId);
  if (!targetBody) return;
  momentBusy = true;
  try {
    if ($("moments-dialog").open) {
      momentsOpener = null;
      $("moments-dialog").close();
    }
    closeSettings();
    clearTimeout(toastTimeout);
    $("toast").hidden = true;
    setAtlas(false);
    clearLandmark();
    if (state.observedEarth) {
      $("cloud-mode").value = "simulation";
      state.observedEarth = false;
      updateCloudUi();
    }
    const targetMs = Date.parse(moment.date);
    if (!Number.isFinite(targetMs)) return;
    state.liveClock = false;
    state.date = targetMs;
    state.direction = 1;
    state.playing = Boolean(moment.playing);
    if (moment.speed && simulationRates.includes(moment.speed)) state.speed = moment.speed;
    state.shadows = true;
    state.dynamics = true;
    dynamics.setEnabled(true);
    $("activity-toggle").classList.add("active");
    $("activity-toggle").setAttribute("aria-pressed", "true");
    updateDisplaySettings();
    updatePlayButton();
    updateTimeRateUi();
    lastFrame = performance.now();

    const site = moment.siteId ? resolveLandingSite(moment.siteId) : null;
    const needed = new Set([moment.bodyId]);
    const family = familyOf(targetBody);
    if (family) for (const member of systemMembers(family.id)) needed.add(member.id);
    if (moment.transitMoon) needed.add(moment.transitMoon);
    if (moment.transitMoons) for (const moonId of moment.transitMoons) needed.add(moonId);
    if (site?.parent) needed.add(site.parent.toLowerCase());
    if (targetBody.parent) needed.add(targetBody.parent);
    try {
      await physicalState.ensure(new Date(state.date), [...needed]);
    } catch {
      toast("该时刻所需星历未能加载，请稍后重试。");
      return;
    }
    if (disposed) return;

    selectBody(moment.bodyId);
    if (moment.bodyId === "sun") {
      state.solarFilter = dynamics.setSolarFilter(moment.solarFilter || "continuum");
      $("caption-title").textContent =
        state.solarFilter === "halpha" ? "Hα 色球（示意）" : targetBody.caption;
      $("caption-detail").textContent =
        state.solarFilter === "halpha"
          ? "656.3 nm 假彩色示意 · 暗条、谱斑与日珥"
          : targetBody.detail;
    }
    state.nightView = Boolean(moment.nightView && moment.bodyId === "earth");
    if (state.nightView) {
      $("focus-caption").hidden = false;
      $("caption-title").textContent = "地球夜侧";
      $("caption-detail").textContent = "NASA Black Marble / 2016";
    }
    updateObservationTools();
    await prepareBody(targetBody, 100);
    if (disposed) return;
    updatePositions();
    updateSimulationDate();
    refreshObservationGate();
    dynamics.update({
      date: state.date,
      dt: 0,
      moving: false,
      selected: state.selected,
      isMobile: mobile,
      pixelScale: height * renderer.getPixelRatio(),
    });
    dynamics.updateLighting(state, camera.position);
    moonTransits?.setEnabled(state.shadows);

    if (moment.category === "surface" && site) {
      if (!targetBody.physicalAvailable || observationGate?.blocked) {
        toast("当前年份星历暂未就绪，请稍后重试。");
        return;
      }
      let look = null;
      if (moment.aimBetween) {
        const { targets } = surfaceFrame(site, new Date(state.date));
        const [a,b] = moment.aimBetween.map(name => targets[name]?.direction);
        if (a && b) {
          const { azimuth, altitude } = horizonAngles(a.clone().add(b).normalize());
          look = { heading: azimuth, pitch: altitude };
        }
      }
      await landOnSurface(moment.bodyId, site.siteId, look);
      return;
    }

    if (moment.activityLandmark) {
      dynamics.trigger(moment.bodyId);
      selectLandmark(moment.activityLandmark);
      if (landmarkView.active?.id === moment.activityLandmark) return;
    }
    const offset = computeMomentCameraOffset({
      moment,
      body: targetBody,
      frame: sharedFrame,
      baseDistance: focusedOffset(targetBody).length(),
    });
    if (offset) {
      flyTo(targetBody.root.position, offset, 1100);
    }
    // In short landscape the toast would cover the entire target.
    if (height <= 540 && momentViews.has(moment.id)) {
      $("selection-announcement").textContent = moment.title + "。" + moment.brief;
      return;
    }
    toast(moment.playing
      ? `已跳转至「${moment.title}」（${formatSimulationRate(state.speed)} 播放中）`
      : `已定位至「${moment.title}」（已暂停，按播放可观察演变）`);
  } finally {
    momentBusy = false;
  }
}

function tuneToSongbird2077({ selectMoonTycho = false } = {}) {
  const focused = objects.get(state.selected);
  const previous = focused?.root.position.clone();
  state.date = SONGBIRD_DEFAULT_TIMESTAMP;
  lastFrame = performance.now();
  if (selectMoonTycho) {
    setAtlas(false);
    selectBody("moon");
    updatePositions();
    updateSimulationDate();
    refreshObservationGate();
    selectLandmark("tycho");
    toast("已调频至 2077 年 · 检测到月球第谷与地月 L1 信号");
    return;
  }
  updatePositions();
  if (focused && previous && !flight) {
    const delta = focused.root.position.clone().sub(previous);
    camera.position.add(delta);
    controls.target.add(delta);
  }
  updateSimulationDate();
  refreshObservationGate();
  if (landmarkView?.active) songbirdBrief?.update(landmarkView.active);
  toast("已调频至 2077 年 · 月球第谷终端与地月 L1「水晶宫」已上线");
}

function closeLandmarkBrief(restoreFocus = false) {
  $("landmark-brief").hidden = true;
  photoGallery?.clearBrief();
  songbirdBrief?.clear();
  $("app").classList.remove("has-landmark-brief");
  if (restoreFocus) landmarkView?.focusActive();
}

function clearLandmark() {
  closeLandmarkBrief();
  if (!landmarkView?.active && landmarkFollow === null) {
    return;
  }
  landmarkView.select("");
  applyDistanceLimits();
  if (landmarkFollow !== null) state.followRotation = landmarkFollow;
  landmarkFollow = null;
  landmarkTrackingDirection = null;
  landmarkTrackingExtent = 1;
  rotationFollow.reset();
  $("app").classList.remove("has-landmark");
  const body = objects.get(state.selected);
  if (body) {
    $("planet-description").textContent = body.description;
    $("caption-title").textContent =
      body.id === "sun" && state.solarFilter === "halpha" ? "Hα 色球（示意）" : body.caption;
    $("caption-detail").textContent =
      body.id === "sun" && state.solarFilter === "halpha"
        ? "656.3 nm 假彩色示意 · 暗条、谱斑与日珥"
        : body.detail;
    $("view-status").textContent = `${body.name} / ${state.close ? '细节观测' : '近轨道观测'}`;
  }
  updateObservationTools();
  updateActivityUi();
}

function selectLandmark(id) {
  const body = objects.get(state.selected);
  if (!body) return;
  if (!id) {
    clearLandmark();
    selectBody(body.id);
    return;
  }
  // A gallery jump can select the body and a landmark in the same event.
  // Only finish that jump if the user is still looking at the same body.
  if (!body.shapeReady) {
    return prepareBody(body, selectedBasePriority).then(() => {
      if (!disposed && state.selected === body.id && body.shapeReady) return selectLandmark(id);
    }, () => {}); // The resource notice offers a retry.
  }
  const feature = landmarkView.select(id);
  if (!feature) { clearLandmark(); return; }
  const pickerPanel = $('observation-settings');
  if (pickerPanel.open) {
    const returnFocus = pickerPanel.contains(document.activeElement);
    pickerPanel.open = false;
    if (returnFocus) pickerPanel.querySelector('summary').focus({ preventScroll: true });
  }
  if (landmarkFollow === null) landmarkFollow = state.followRotation;
  state.followRotation = true;
  landmarkTrackingDirection = null;
  landmarkTrackingExtent = landmarkView.frame.extent;
  rotationFollow.reset();
  state.close = true;
  state.nightView = false;
  $("app").classList.add("has-landmark");
  $("planet-description").textContent = `${feature.location} · ${feature.text}`;
  const source = document.createElement("a");
  source.href = feature.source;
  source.target = "_blank";
  source.rel = "noreferrer";
  source.className = "landmark-source";
  source.textContent = "资料来源";
  $("planet-description").append(source);
  $("landmark-brief-title").textContent = feature.name;
  $("landmark-brief-text").textContent = feature.text;
  $("landmark-brief-location").textContent = feature.location;
  $("landmark-brief-source").href = feature.source;
  songbirdBrief?.update(feature);
  $("landmark-brief").hidden = false;
  document.querySelector('.landmark-brief-body').scrollTop = 0;
  $("app").classList.add("has-landmark-brief");
  const photosReady = ensurePhotoGallery().then(gallery => gallery?.showBrief(body.id, feature.id));
  $("caption-title").textContent = feature.name;
  $("caption-detail").textContent = feature.location;
  $("focus-caption").hidden = false;
  $("surface-button").querySelector("span").textContent = "返回星球全貌";
  $("view-status").textContent = `${body.name} / ${feature.name}`;
  $("selection-announcement").textContent =
    `正在观测${feature.name}。${feature.text}`;
  updateActivityUi();
  updateObservationTools();
  const focusTarget = feature.focusPoint ? landmarkView.frame.point : body.root.position;
  flyTo(focusTarget, currentFocusOffset(body), 1100);
  flight.landmark = feature.id;
  flight.focusPoint = Boolean(feature.focusPoint);
  prioritizeObservation(body);
  return photosReady;
}

async function landOnSurface(bodyId = state.selected, siteId = null, shared = null) {
  if (!state.ready || landingBusy || surfaceView || !landableBodyIds.includes(bodyId)) return;
  const id = bodyId;
  if (id !== state.selected) return;
  const body = objects.get(id);
  if (state.system || !body?.physicalAvailable || observationGate?.blocked) return;
  // Several sites may share one body; a body's own-keyed site is the default.
  const site = resolveLandingSite(siteId || defaultSiteId(bodyId));
  if (!site || site.id !== bodyId) return;
  if (site.easterEgg === "songbird-2077" && !isSongbird2077Active(state.date)) return;
  songbirdRadio?.stop();
  const previousControls = controls.enabled;
  const pose = { position: camera.position.clone(), target: controls.target.clone(),
    quaternion: camera.quaternion.clone(), offset: viewOffset.clone(), width, height };
  // Orbiting to a landing site must not carry residual drag into the return view.
  controls.enableDamping = false;
  controls.update();
  controls.enableDamping = !reducedMotion;
  camera.position.copy(pose.position); camera.quaternion.copy(pose.quaternion);
  controls.target.copy(pose.target);
  const center = body.root.position.clone();
  surfaceOrbitPose = {offsetFromBody:pose.position.clone().sub(center)};
  const bearing = pose.position.clone().sub(center).normalize();
  const destination = center.clone().addScaledVector(bearing, (body.renderRadius || body.radius) * 1.14);
  const descentPath = cameraPath(pose.position, center, destination.clone().sub(center), [...objects.values()]);
  const recover = () => {
    surfaceOrbitPose = null;
    camera.position.copy(pose.position);camera.quaternion.copy(pose.quaternion);
    controls.target.copy(pose.target);
    viewOffset.copy(width===pose.width&&height===pose.height?pose.offset:desiredOffset());
    applyViewOffset();
    $("app").classList.remove("surface-journey-background");$("app").inert=false;
    controls.enabled=previousControls;
  };
  rotationFollow.reset();
  $("observation-settings").open=false;$("time-settings").open=false;
  landingBusy = true;
  controls.enabled = false;
  $("app").inert = true;
  landmarkView?.setLandingBusy(true);
  try {
    const { createSurfaceView } = await import("./surface/SurfaceView.js");
    if (disposed) return;
    $("app").classList.add("surface-journey-background");
    surfaceView = createSurfaceView(site.siteId, {
      initialDate: state.date,
      showSolarActivity: state.dynamics,
      initialActivityRate: state.activityRate,
      initialRate: state.speed,
      initialDirection: state.direction,
      onDirectionChange: direction => { state.direction=direction; updateTimeRateUi(); },
      initialPlaying: state.playing,
      initialLook: shared,
      shareWarning: shared?.warning,
      onPlayingChange: playing => { state.playing=playing; updatePlayButton(); },
      onRateChange: rate => {
        state.speed = rate;
        updateTimeRateUi();
      },
      onTimeChange: time => {
        state.date = time;
        updateSimulationDate();
      },
      renderOrbit: progress => {
        descentPath(progress,camera.position);
        controls.target.lerpVectors(pose.target,center,progress);
        viewOffset.copy(pose.offset).multiplyScalar(1-progress);
        applyViewOffset();camera.lookAt(controls.target);
        renderer.render(scene,camera);
      },
      onClosed: finalTime => {
        if (Number.isFinite(finalTime)) state.date = finalTime;
        surfaceView = null;recover(); rotationFollow.reset();
        const previous = body.root.position.clone();
        updatePositions();
        const delta = body.root.position.clone().sub(previous);
        camera.position.add(delta);controls.target.add(delta);
        updateSimulationDate();
        refreshObservationGate();
        requestAnimationFrame(() => landmarkView?.focusLanding(site.siteId));
      },
    });
  } catch {
    recover();
    toast("着陆场景未能加载，请稍后重试。");
  } finally {
    landingBusy = false;
    requestOrbitFrame();
    landmarkView?.setLandingBusy(false);
  }
}

async function openScaleComparator({ a = null, b = null, source = null } = {}) {
  if (disposed || surfaceView || landingBusy) return;
  closeSettings();
  if ($('body-details-dialog').open) $('body-details-dialog').close();
  try {
    if (!scaleComparator) {
      const { createScaleComparator } = await import('./scale-comparator.js');
      if (disposed) return;
      scaleComparator = createScaleComparator({
        bodies,
        getFrame: () => sharedFrame,
        getDate: () => state.date,
        getTextureUrl(id) {
          const obj = objects.get(id);
          const loaded = obj?.mesh?.material?.map?.userData?.assetUrl;
          if (loaded) return loaded;
          const b = bodies.find(item => item.id === id);
          if (b?.baseTexture) return `${textureRoot}${b.baseTexture}`;
          return `/solar-system/textures/previews/${id}.webp`;
        },
        onClose() {
          lastFrame = performance.now();
          requestOrbitFrame();
        },
      });
    }
    scaleComparator.show({ a: a || state.selected || 'jupiter', b, source });
  } catch (error) {
    console.error('Scale comparator failed:', error);
    toast('尺度对比工具暂时无法打开，请重试。');
  }
}

async function openCommandPalette({ source = null, initialQuery = '', jump = null } = {}) {
  if (!state.ready || disposed || surfaceView || landingBusy) return;
  closeSettings();
  try {
    if (!commandPalette) {
      const { createCommandPalette } = await import('./command-palette.js');
      if (disposed) return;
      commandPalette = createCommandPalette({
        bodies,
        landingSites,
        moments: CELESTIAL_MOMENTS,
        scenes,
        onSelect(entry) {
          if (entry.kind === 'body') {
            if (state.atlas) setAtlas(false);
            selectBody(entry.bodyId);
          } else if (entry.kind === 'surface') {
            if (state.atlas) setAtlas(false);
            void landOnSurface(entry.bodyId, entry.siteId);
          } else if (entry.kind === 'moment') {
            if (state.atlas) setAtlas(false);
            const m = momentById(entry.momentId);
            if (m) void applyCelestialMoment(m);
          } else if (entry.kind === 'lab') {
            void openSolarObservatory($('topbar-observatory'), entry.labId);
          } else if (entry.kind === 'scale') {
            void openScaleComparator({ a: state.selected || 'jupiter' });
          } else if (entry.kind === 'almanac') {
            openMomentsDialog($('topbar-moments'), 'almanac');
          } else if (entry.kind === 'constellations') {
            void setConstellations(!state.constellations);
            toast(state.constellations ? '已开启全天 88 座星座、网格与深空门' : '已关闭星座连线');
          } else if (entry.kind === 'galaxy') {
            void openGalaxyRoam();
          } else if (entry.kind === 'spacecraft') {
            void setSpacecraft(!state.spacecraft);
            toast(state.spacecraft ? '已开启深空探测器实时轨迹层' : '已关闭深空探测器层');
          } else if (entry.kind === 'postcard') {
            void triggerPostcardExport();
          } else if (entry.kind === 'shortcuts') {
            void openShortcutsDialog($('display-settings').querySelector('summary'));
          } else if (entry.kind === 'live') {
            toggleLiveClock();
          } else if (entry.kind === 'tiangong') {
            if (state.atlas) setAtlas(false);
            selectBody('earth');
            void openTiangong();
          } else if (entry.kind === 'sl9') {
            if (state.atlas) setAtlas(false);
            selectBody('jupiter');
            void openFrontierLens(objects.get('jupiter'));
          } else if (entry.kind === 'keeler') {
            if (state.atlas) setAtlas(false);
            selectBody('daphnis');
            requestAnimationFrame(() => $('keeler-flight')?.click());
          } else if (entry.kind === 'photos') {
            void ensurePhotoGallery().then(g => g?.open($('display-settings').querySelector('summary')));
          } else if (entry.kind === 'href' && entry.href) {
            window.dispatchEvent(new Event('space-atlas:leaving'));
            location.assign(entry.href);
          }
        },
        onClose() {
          lastFrame = performance.now();
          requestOrbitFrame();
        },
      });
    }
    if (jump && commandPalette.jump(jump)) return;
    commandPalette.show({ source, initialQuery });
  } catch (error) {
    console.error('Command palette failed:', error);
    toast('快速搜索面板暂时无法打开。');
  }
}

function toggleLiveClock(force = null) {
  if (isEarthObservation()) {
    toast('当前卫星观测模式已同步实时世界时。');
    return;
  }
  const next = force === null ? !state.liveClock : Boolean(force);
  state.liveClock = next;
  if (next) {
    state.date = Date.now();
    state.direction = 1;
    state.playing = true;
    lastFrame = performance.now();
    updatePositions();
    updateSimulationDate();
    updatePlayButton();
    refreshObservationGate();
  }
  updateTimeRateUi();
  requestOrbitFrame();
}

function bindEvents() {
  for (const el of document.querySelectorAll('[data-lab-count]')) el.textContent = experiments.length + ' 项';
  $("share-orbit").addEventListener("click", () => void shareOrbit());
  $("atlas-photo-gallery").addEventListener("click", (event) => {
    const trigger = event.currentTarget;
    void ensurePhotoGallery().then(g => g?.open(trigger));
  });
  $("body-all-photos").addEventListener("click", (event) => {
    const trigger = event.currentTarget;
    void ensurePhotoGallery().then(g => g?.open(trigger));
  });
  const timeSettings=$('time-settings');
  $('time-settings-close').addEventListener('click',()=>{timeSettings.open=false;$('time-settings-toggle').focus();});
  $('time-direction').addEventListener('click',()=>{
    if(isEarthObservation())return;
    state.direction=-state.direction;lastFrame=performance.now();
    observationGate?.check(new Date(state.date));updateTimeRateUi();
  });
  $("planet-dock").addEventListener('scroll', updateDockScroll, {passive: true});
  const setDockHover = (id) => {
    const next = id || null;
    if (dockHoveredId === next) return;
    dockHoveredId = next;
    requestOrbitFrame();
  };
  $("planet-dock").addEventListener("pointerover", (event) => {
    if (event.pointerType !== "mouse") return;
    const button = event.target.closest?.(".planet-choice[data-body]");
    setDockHover(button?.dataset.body || null);
  });
  $("planet-dock").addEventListener("pointerleave", () => setDockHover(null));
  $("planet-dock").addEventListener("focusin", (event) => {
    const button = event.target.closest?.(".planet-choice[data-body]");
    setDockHover(button?.dataset.body || null);
  });
  $("planet-dock").addEventListener("focusout", (event) => {
    if (!$("planet-dock").contains(event.relatedTarget)) setDockHover(null);
  });
  for (const [id, direction] of [['dock-prev', -1], ['dock-next', 1]]) $(id).addEventListener('click', () => {
    const dock = $("planet-dock");
    dock.scrollBy({left: direction * dock.clientWidth * .8, behavior: reducedMotion ? 'instant' : 'smooth'});
  });
  $("catalog-filter").addEventListener("change", (event) => {
    setCatalog(event.target.value);
    if (!state.catalog.startsWith('system:')) state.mainCatalog = state.catalog;
    manualCatalogZone = catalogZone(catalogProximity());
  });
  $("atlas-filter").addEventListener("change", filterAtlas);
  $("atlas-system").addEventListener("change", filterAtlas);
  $("atlas-search").addEventListener("input", filterAtlas);
  $("atlas-reset").addEventListener('click', () => {
    $("atlas-search").value = '';
    $("atlas-filter").value = 'all';
    $("atlas-system").value = 'all';
    filterAtlas();
    $("atlas-search").focus();
  });
  $("family-select").addEventListener("change", (event) => {
    const value = event.target.value;
    if (value.startsWith("system:")) selectSystem(value.slice(7));
    else if (value) selectBody(value);
  });
  $("overview-tab").addEventListener("click", goOverview);
  $("back-button").addEventListener("click", goOverview);
  $("atlas-tab").addEventListener("click", () => {
    if (state.ready) setAtlas(!state.atlas);
  });
  $("explore-earth").addEventListener("click", () => selectBody("earth"));
  for (const id of ["topbar-observatory", "moments-observatory"]) {
    $(id).addEventListener("click", () => void openSolarObservatory($(id)));
  }
  $("explore-moments").addEventListener("click", () => openMomentsDialog($("explore-moments")));
  $("topbar-moments").addEventListener("click", () => openMomentsDialog($("topbar-moments")));
  $("moments-button").addEventListener("click", () => openMomentsDialog($("display-settings").querySelector("summary")));
  $("time-moments-button").addEventListener("click", () => openMomentsDialog($("time-settings-toggle")));
  $("close-moments").addEventListener("click", () => $("moments-dialog").close());
  $("moments-dialog").addEventListener("close", () => {
    lastFrame = performance.now();
    if (momentsOpener?.checkVisibility?.()) momentsOpener.focus();
    momentsOpener = null;
  });
  $("moments-dialog").addEventListener("click", (event) => {
    if (event.target === $("moments-dialog")) {
      const rect = event.target.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) {
        event.target.close();
      }
    }
  });
  $("random-moment-button").addEventListener("click", () => {
    const chosen = pickRandomMoment({ group: activeMomentGroup, excludeId: lastRandomMomentId });
    if (!chosen) return;
    lastRandomMomentId = chosen.id;
    $("moments-live-status").textContent = `随机直达：${chosen.title}（${chosen.meta || chosen.subtitle}）`;
    void applyCelestialMoment(chosen);
  });
  $("tiangong-button").addEventListener("click", () => { void openTiangong(); });
  $("sl9-button").addEventListener("click", () => {
    if (state.selected === 'jupiter') void openFrontierLens(objects.get('jupiter'));
  });
  $("keeler-flight").addEventListener("click", () => {
    const body=objects.get(state.selected);
    if(body?.id!=='daphnis' || !body.physicalAvailable)return;
    const offset=camera.position.clone().sub(body.root.position);
    const distance=offset.length()/body.radius;
    const skim=width<height ? 14 : 8.8;
    if(distance<=skim+1 || keelerApproach.strength>.65){
      keelerApproach.reset();
      flyTo(body.root.position,focusedOffset(body),1200);
    }else{
      keelerApproach.reset();
      if(!state.dynamics)$("activity-toggle").click();
      if(state.followRotation)$("rotation-toggle").click();
      keelerApproach.update(camera,body,objects.get('saturn'),true,false,width<height);
      flyTo(body.root.position,offset.setLength(skim*body.radius),1800,'zoom');
    }
  });
  $("surface-button").addEventListener("click", () => {
    const world = objects.get(state.selected);
    if ((world?.frontier || world?.dustDegrees) && !state.system) void openFrontierLens(world);
    else toggleClose();
  });
  $("landmark-brief-close").addEventListener("click", () => closeLandmarkBrief(true));
  $("event-trigger").addEventListener("click", () => {triggerActivity();$("body-details-dialog").close();});
  $("activity-toggle").addEventListener("click", () => {
    state.dynamics = !state.dynamics;
    updateDisplaySettings();
    dynamics.setEnabled(state.dynamics);
    requestOrbitFrame();
    $("activity-toggle").classList.toggle("active", state.dynamics);
    $("activity-toggle").setAttribute("aria-pressed", String(state.dynamics));
    updateActivityUi();
  });
  $("rotation-toggle").addEventListener("click", () => {
    state.followRotation = !state.followRotation;
    if (landmarkFollow !== null) landmarkFollow = state.followRotation;
    rotationFollow.reset();
    updateActivityUi();
  });
  $("activity-rate").addEventListener("change", (event) => {
    state.activityRate = Number(event.target.value);
    dynamics.setRate(state.activityRate);
  });
  $("layer-toggle").addEventListener("change", (event) =>
    setLayer(event.target.checked),
  );
  $("landmark-clear").addEventListener("click", () => selectLandmark(""));
  $("night-toggle").addEventListener("change", (event) => {
    state.nightLights = event.target.checked;
  });
  $("shadow-toggle").addEventListener("change", (event) => {
    state.shadows = event.target.checked;
    updateObservationTools();
  });
  $("solar-filter-select").addEventListener("change", (event) => {
    state.solarFilter = dynamics.setSolarFilter(event.target.value);
    const body = objects.get(state.selected);
    if (body?.id === "sun" && !landmarkView?.active) {
      $("caption-title").textContent =
        state.solarFilter === "halpha" ? "Hα 色球（示意）" : body.caption;
      $("caption-detail").textContent =
        state.solarFilter === "halpha"
          ? "656.3 nm 假彩色示意 · 暗条、谱斑与日珥"
          : body.detail;
    }
    updateObservationTools();
    requestOrbitFrame();
  });
  $("night-view").addEventListener("click", () => {
    const body = objects.get(state.selected);
    if (body?.id !== "earth") return;
    clearLandmark();
    state.nightView = !state.nightView;
    state.close = false;
    $("surface-button").querySelector("span").textContent = body.closeName;
    $("focus-caption").hidden = false;
    $("caption-title").textContent = state.nightView
      ? "地球夜侧"
      : body.caption;
    $("caption-detail").textContent = state.nightView
      ? "NASA Black Marble / 2016"
      : body.detail;
    updateObservationTools();
    flyTo(body.root.position, currentFocusOffset(body), 1000);
  });
  $("zoom-in").addEventListener("click", () => zoom(0.8));
  $("zoom-out").addEventListener("click", () => zoom(1.25));
  $("reset-camera").addEventListener("click", () =>
    state.system
      ? selectSystem(state.selected)
      : state.selected
        ? selectBody(state.selected)
        : goOverview(),
  );
  $("play-toggle").addEventListener("click", () => {
    state.playing = !state.playing;lastFrame=performance.now();
    updatePlayButton();
    observedClouds?.renderStatus();
  });
  $("time-speed").addEventListener("input", (event) => {
    state.liveClock = false;
    state.speed = simulationRates[Number(event.target.value)];lastFrame=performance.now();
    updateTimeRateUi();
  });
  // The paths that may land outside the slider's window: they set the date itself and let the
  // per-frame sync decide where the thumb rests and what the label has to admit.
  const jumpToDate = time => {
    if (!Number.isFinite(time)) return;
    state.liveClock = false;
    const focused = objects.get(state.selected);
    const previous = focused?.root.position.clone();
    state.date = time;
    lastFrame = performance.now();
    if (!state.playing) {
      updatePositions();
      if (focused && previous && !flight) {
        const delta = focused.root.position.clone().sub(previous);
        camera.position.add(delta);
        controls.target.add(delta);
      }
      updateSimulationDate();
      refreshObservationGate();
    }
  };
  // Jumping to a month changes the date and nothing else: direction, rate and whether the clock is
  // running all stay as they were, which is the rule the direction toggle already follows.
  const jumpToDay = (index, commit) => {
    const clamped = clampMonthIndex(index);
    $("time-month").value = String(clamped);
    $("month-value").textContent = dateLabel(clamped);
    if (!commit) return;
    jumpToDate(dateFromIndex(clamped));
  };
  $("date-jump").addEventListener("click", () => {
    $("time-settings").open = true;
    $("time-month").focus();
  });
  const monthSlider = $("time-month");
  // The span is set from the module that defines it, so the markup cannot drift from the ephemeris.
  monthSlider.max = String(maxMonthIndex);
  // The year field reaches the data span, which is wider than the slider's own window.
  $("time-year-input").min = String(DATA_FIRST_YEAR);
  $("time-year-input").max = String(DATA_LAST_YEAR);
  // Dragging updates the scene as it goes, not on release: the clock already moves the date once per
  // frame while playing, so a drag costs the same work a playing frame does.
  monthSlider.addEventListener("input", () => jumpToDay(Number(monthSlider.value), true));
  monthSlider.addEventListener("change", () => jumpToDay(Number(monthSlider.value), true));
  // A day per step is right for aiming but wrong for travelling, so the coarse moves keep a button.
  const stepBy = days => jumpToDay(Number(monthSlider.value) + days, true);
  $("time-step-back-year").addEventListener("click", () => stepBy(-365));
  $("time-step-back-month").addEventListener("click", () => stepBy(-30));
  $("time-step-forward-month").addEventListener("click", () => stepBy(30));
  $("time-step-forward-year").addEventListener("click", () => stepBy(365));
  const jumpToYear = () => {
    const year = Number($("time-year-input").value);
    // The year field jumps to the year's first day and is allowed past the slider's window -- that is
    // the path to 1900 or 2085. It therefore sets the date rather than an index: clamping the index
    // would have landed on 1975 when 1971 was asked for, which the four-viewport check caught. The
    // thumb is placed by the per-frame sync, at the nearest end, with the label saying so.
    if (Number.isFinite(year)) jumpToDate(Date.UTC(year, 0, 1));
  };
  $("time-jump-apply").addEventListener("click", jumpToYear);
  $("time-year-input").addEventListener("keydown", (event) => { if (event.key === "Enter") jumpToYear(); });
  $("time-jump-today").addEventListener("click", () => { jumpToDate(Date.now()); updateTimeRateUi(); });
  $("time-live-sync")?.addEventListener("click", () => toggleLiveClock());
  $("atlas-easter-launch")?.addEventListener("click", () => tuneToSongbird2077({ selectMoonTycho: true }));
  $("orbit-toggle").addEventListener("click", () => {
    state.orbits = !state.orbits;
    if (!state.orbits) {
      hoveredMarker = null;
      if (canvasHoverKind === "orbit" || canvasHoverKind === "marker") {
        canvasHoveredId = null;
        canvasHoverKind = null;
      }
    }
    updateDisplaySettings();
    $("orbit-toggle").classList.toggle("active", state.orbits);
    $("orbit-toggle").setAttribute("aria-pressed", String(state.orbits));
    setSceneVisibility(0);
    updateOrbitTooltip();
    requestOrbitFrame();
  });
  $("label-toggle").addEventListener("click", () => {
    state.labels = !state.labels;
    updateDisplaySettings();
  });
  $("constellation-toggle")?.addEventListener("click", () => {
    void setConstellations(!state.constellations);
  });
  $("galaxy-open").addEventListener("click", () => void openGalaxyRoam());
  $("spacecraft-toggle")?.addEventListener("click", () => {
    void setSpacecraft(!state.spacecraft);
  });
  $("postcard-button")?.addEventListener("click", () => {
    void triggerPostcardExport();
  });
  $("shortcuts-button")?.addEventListener("click", (event) => {
    void openShortcutsDialog(event.currentTarget);
  });
  $("fullscreen").addEventListener("click", async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await $("app").requestFullscreen();
    } catch {
      toast("当前浏览器未允许全屏显示。");
    }
  });
  document.addEventListener("fullscreenchange", () => {
    const active = Boolean(document.fullscreenElement);
    $("fullscreen").innerHTML =
      `<i data-lucide="${active ? "minimize" : "maximize"}"></i><span>全屏 · ${active ? "开" : "关"}</span>`;
    $("fullscreen").setAttribute("aria-label", active ? "退出全屏" : "全屏");
    $("fullscreen").dataset.tip = active ? "退出全屏" : "全屏";
    refreshIcons();
  });
  $("quick-search-button")?.addEventListener("click", (event) => {
    void openCommandPalette({ source: event.isTrusted ? event.currentTarget : document.activeElement });
  });
  $("scale-compare-button")?.addEventListener("click", (event) => {
    void openScaleComparator({ a: state.selected || 'jupiter', source: event.currentTarget });
  });
  $("body-scale-compare")?.addEventListener("click", (event) => {
    void openScaleComparator({ a: state.selected || 'earth', source: event.currentTarget });
  });
  $('info-button').setAttribute('aria-label','关于图鉴与计算说明');
  $('info-button').addEventListener('click',()=>{updatePositions();closeSettings();$('credits-dialog').showModal();});
  $('body-details-button').addEventListener('click', () => {
    closeSettings();
    $('body-details-dialog').showModal();
    void ensurePhotoGallery().then(g => g?.showBody(state.selected));
  });
  $('settings-photo-gallery').addEventListener('click', () => {
    closeSettings();
    void ensurePhotoGallery().then(g => g?.open($('display-settings').querySelector('summary')));
  });
  $('close-body-details').addEventListener('click',()=>$('body-details-dialog').close());
  $('body-details-dialog').addEventListener('close', () => {
    lastFrame = performance.now();
    if (document.activeElement !== $('landmark-brief-close')) $('body-details-button').focus();
  });
  $('credits-dialog').addEventListener('close',()=>{lastFrame=performance.now();$('display-settings').querySelector('summary').focus();});
  for(const id of ['display-settings','observation-settings','time-settings']) {
    const menu=$(id);
    menu.addEventListener('toggle',()=>{menu.querySelector('summary').setAttribute('aria-expanded',String(menu.open));});
    menu.querySelector('summary').addEventListener('click',()=>{if(!menu.open)for(const other of ['display-settings','observation-settings','time-settings'])if(other!==id)$(other).open=false;});
    document.addEventListener('pointerdown',event=>{if(menu.open&&!menu.contains(event.target))menu.open=false;});
  }
  $('display-settings-close').addEventListener('click',()=>{$('display-settings').open=false;$('display-settings').querySelector('summary').focus();});
  updateDisplaySettings();
  $("close-credits").addEventListener("click", () =>
    $("credits-dialog").close(),
  );
  $("credits-dialog").addEventListener("click", (event) => {
    if (event.target === $("credits-dialog")) {
      const rect = event.target.getBoundingClientRect();
      if (
        event.clientX < rect.left ||
        event.clientX > rect.right ||
        event.clientY < rect.top ||
        event.clientY > rect.bottom
      )
        event.target.close();
    }
  });
  document.addEventListener("keydown", (event) => {
    if (surfaceView || landingBusy || frontierLens || photoGallery?.isOpen) return;
    if (event.isComposing || event.defaultPrevented) return;
    if (shortcutsDialog?.openState && event.key === "?") {
      event.preventDefault();
      shortcutsDialog.close();
      return;
    }
    if (document.querySelector('dialog[open]')) return;
    if(event.key==='Escape' && $('display-settings').open){event.preventDefault();$('display-settings').open=false;$('display-settings').querySelector('summary').focus();return;}
    if(event.key==='Escape' && $('time-settings').open){event.preventDefault();$('time-settings').open=false;$('time-settings-toggle').focus();return;}
    if(event.key==='Escape' && $('observation-settings').open){event.preventDefault();$('observation-settings').open=false;$('observation-settings').querySelector('summary').focus();return;}
    if (
      infoDialogOpen() ||
      /INPUT|TEXTAREA|SELECT/.test(event.target.tagName)
    )
      return;
    if (event.key === "Escape") {
      if (constellationOverlay?.cardOpen) { constellationOverlay.closeCard(true); event.preventDefault(); }
      else if (!$("landmark-brief").hidden) { closeLandmarkBrief(true); event.preventDefault(); }
      else if (state.atlas) setAtlas(false);
      else if (state.selected) goOverview();
    }
    if (event.code === "Space" && event.target === document.body) {
      event.preventDefault();
      state.playing = !state.playing;lastFrame=performance.now();
      updatePlayButton();
    }
    if ((event.key === "k" || event.key === "K") && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      void openCommandPalette();
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === "/") {
      event.preventDefault();
      void openCommandPalette();
      return;
    }
    if (event.key === "+" || event.key === "=") zoom(0.8);
    if (event.key === "-") zoom(1.25);
    const lower = event.key.toLowerCase();
    if (lower === "o") $("orbit-toggle").click();
    else if (lower === "n") $("label-toggle").click();
    else if (lower === "k") void setConstellations(!state.constellations);
    else if (lower === "g") void openGalaxyRoam();
    else if (lower === "v") void setSpacecraft(!state.spacecraft);
    else if (event.key === "?") { event.preventDefault(); void openShortcutsDialog(); }
    else if (lower === "r" && !event.shiftKey) $("reset-camera").click();
    else if (lower === "f" && state.selected) $("rotation-toggle").click();
    else if (event.key === "[" || event.key === "]") {
      if (isEarthObservation()) return;
      state.liveClock = false;
      const idx = Math.max(0, simulationRates.indexOf(state.speed));
      const next = Math.max(0, Math.min(simulationRates.length - 1, idx + (event.key === "]" ? 1 : -1)));
      state.speed = simulationRates[next];
      lastFrame = performance.now();
      updateTimeRateUi();
    }
  });
  window.addEventListener("resize", resize);
  updatePlayButton();
}

function resize() {
  requestOrbitFrame();
  requestAnimationFrame(() => { revealDockSelection(); updateDockScroll(); });
  if (!renderer) return;
  width = innerWidth;
  height = innerHeight;
  mobile = width <= 760;
  trimHighTextures();
  camera.aspect = width / height;
  renderer.setSize(width, height);
  renderer.setPixelRatio(Math.min(devicePixelRatio, mobile ? 1.75 : 2));
  if (orbitSharedUniforms) {
    setOrbitResolution(orbitSharedUniforms, width, height, renderer.getPixelRatio());
  }
  if (surfaceView || landingBusy) { camera.updateProjectionMatrix(); return; }
  viewOffset.copy(desiredOffset());
  applyViewOffset();
  if (state.ready) {
    const body = objects.get(state.selected);
    if(keelerApproach.active && body?.id==='daphnis'){
      requestOrbitFrame();
      return;
    }
    // An unavailable body's placeholder origin is not an observing target.
    // Resize only the projection while waiting for its real ephemeris position.
    if (body && !body.physicalAvailable) return;
    const bearing = camera.position.clone().sub(controls.target).normalize();
    flyTo(
      body ? body.root.position : new THREE.Vector3(),
      body
        ? bearing.multiplyScalar(currentFocusOffset(body).length())
        : overviewPosition(),
      450,
    );
  }
}

function bodyScreenBounds(body, view) {
  const projected = body.root.position.clone().project(view);
  const depth = -body.root.position
    .clone()
    .applyMatrix4(view.matrixWorldInverse).z;
  const radius =
    ((body.renderRadius || body.radius) * height) /
    (2 *
      Math.tan(THREE.MathUtils.degToRad(view.fov / 2)) *
      Math.max(depth, 1e-12));
  const x = ((projected.x + 1) * width) / 2;
  const y = ((1 - projected.y) * height) / 2;
  return { x, y, radius, depth, clipZ: projected.z };
}

function projectBody(body, view = camera) {
  const { x, y, radius, depth, clipZ } = bodyScreenBounds(body, view);
  return {
    body,
    x,
    y,
    radius,
    onScreen:
      body.physicalAvailable && depth > body.radius &&
      x + radius > 0 &&
      x - radius < width &&
      y + radius > 0 &&
      y - radius < height,
    inView:
      body.physicalAvailable && depth > 0 &&
      clipZ >= -1 && clipZ <= 1 && x > 0 && x < width && y > 0 && y < height,
    occluded: occludedByBody(
      body.root.position,
      view.position,
      objects.values(),
      body.id,
    ),
  };
}

function sunProminencesInView() {
  const sun = objects.get("sun");
  if (!sun.root.visible) return false;
  const { x, y, radius, depth, clipZ } = bodyScreenBounds(sun, camera);
  // Leave room for the arches beyond the photosphere at the edge of the frame.
  const reach = radius * 1.3;
  return depth > sun.radius && clipZ <= 1 &&
    x + reach > 0 && x - reach < width && y + reach > 0 && y - reach < height;
}

function bodyAt(clientX, clientY) {
  pointer.set((clientX / width) * 2 - 1, -(clientY / height) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  const clickable = [...objects.values()]
    .filter((body) => body.root.visible)
    .flatMap((body) => (body.ring ? [body.mesh, body.ring] : [body.mesh]));
  const hit = raycaster.intersectObjects(clickable, false)[0]?.object.userData
    .bodyId;
  if (hit) return hit;
  // Distant moons remain selectable even when their visible disk is subpixel-sized.
  const nearby = [...objects.values()]
    .map((body) => projectBody(body))
    .filter((item) => item.inView && !item.occluded && item.radius < 12)
    .map((item) => ({
      ...item,
      separation: Math.hypot(clientX - item.x, clientY - item.y),
    }))
    .filter((item) => item.separation <= (mobile ? 13 : 10))
    .sort((a, b) => a.separation - b.separation);
  return nearby[0]?.body.id;
}

function bindCanvas() {
  let down = null;
  let moved = false;
  let touching = 0;
  const canvas = renderer.domElement;
  canvas.addEventListener("pointerdown", (event) => {
    touching++;
    if (event.pointerType === "mouse") hideOrbitTooltip();
    if (touching === 1) {
      down = { x: event.clientX, y: event.clientY, time: performance.now() };
      moved = false;
    } else moved = true;
  });
  canvas.addEventListener("pointermove", (event) => {
    if (down && Math.hypot(event.clientX - down.x, event.clientY - down.y) > 5) {
      moved = true;
      if (canvasHoveredId || hoveredMarker) {
        canvasHoveredId = null;
        canvasHoverKind = null;
        hoveredMarker = null;
        hideOrbitTooltip();
        requestOrbitFrame();
      }
    }
    if (!down && event.pointerType === "mouse") {
      hoverPointerX = event.clientX;
      hoverPointerY = event.clientY;
      let nextId = null;
      let nextKind = null;
      let nextMarker = null;
      if (!state.atlas && !infoDialogOpen() && !surfaceView && !landingBusy) {
        const hitMarker =
          state.orbits && !flight
            ? orbitMarkers?.pick(event.clientX, event.clientY, width, height, camera, {
                maxDistancePx: 13.5,
              })
            : null;
        if (hitMarker) {
          nextId = hitMarker.bodyId;
          nextKind = "marker";
          nextMarker = { ...hitMarker, pinnedByTouch: false };
        } else {
          const hitBody = bodyAt(event.clientX, event.clientY);
          if (hitBody) {
            nextId = hitBody;
            nextKind = "body";
          } else if (state.orbits && !flight) {
            const hitOrbit = pickOrbit(event.clientX, event.clientY, width, height, camera, objects, {
              maxDistancePx: 8.5,
            });
            if (hitOrbit) {
              nextId = hitOrbit.id;
              nextKind = "orbit";
            }
          }
        }
      }
      const changed =
        nextId !== canvasHoveredId ||
        nextKind !== canvasHoverKind ||
        nextMarker?.kind !== hoveredMarker?.kind ||
        nextMarker?.bodyId !== hoveredMarker?.bodyId;
      canvasHoveredId = nextId;
      canvasHoverKind = nextKind;
      hoveredMarker = nextMarker;
      canvas.style.cursor = nextId ? "pointer" : "grab";
      updateOrbitTooltip();
      if (changed) requestOrbitFrame();
    }
  });
  canvas.addEventListener("pointerleave", () => {
    if (canvasHoveredId || canvasHoverKind || hoveredMarker) {
      canvasHoveredId = null;
      canvasHoverKind = null;
      hoveredMarker = null;
      hideOrbitTooltip();
      requestOrbitFrame();
    }
  });
  canvas.addEventListener("pointerup", (event) => {
    touching = Math.max(0, touching - 1);
    if (down && !moved && performance.now() - down.time < 550) {
      if (state.orbits && !state.atlas && !infoDialogOpen()) {
        const hitMarker = orbitMarkers?.pick(event.clientX, event.clientY, width, height, camera, {
          maxDistancePx: event.pointerType === "mouse" ? 13.5 : 22,
        });
        if (hitMarker) {
          if (event.pointerType !== "mouse") {
            const sameTouch =
              hoveredMarker?.pinnedByTouch &&
              hoveredMarker.bodyId === hitMarker.bodyId &&
              hoveredMarker.kind === hitMarker.kind;
            hoveredMarker = sameTouch ? null : { ...hitMarker, pinnedByTouch: true };
            canvasHoveredId = hoveredMarker ? hitMarker.bodyId : null;
            canvasHoverKind = hoveredMarker ? "marker" : null;
            updateOrbitTooltip();
            requestOrbitFrame();
            if (touching === 0) down = null;
            return;
          }
          if (state.selected === hitMarker.bodyId) {
            hoveredMarker = { ...hitMarker, pinnedByTouch: false };
            updateOrbitTooltip();
            requestOrbitFrame();
            if (touching === 0) down = null;
            return;
          }
          hoveredMarker = null;
          hideOrbitTooltip();
          selectBody(hitMarker.bodyId);
          if (touching === 0) down = null;
          return;
        }
      }
      if (hoveredMarker?.pinnedByTouch) {
        hoveredMarker = null;
        canvasHoveredId = null;
        canvasHoverKind = null;
        hideOrbitTooltip();
        requestOrbitFrame();
      }
      let id = bodyAt(event.clientX, event.clientY);
      if (!id && state.orbits && !state.atlas && !infoDialogOpen()) {
        const hitOrbit = pickOrbit(event.clientX, event.clientY, width, height, camera, objects, {
          maxDistancePx: event.pointerType === "mouse" ? 8.5 : 9.5,
        });
        id = hitOrbit?.id || null;
      }
      if (id) {
        hoveredMarker = null;
        hideOrbitTooltip();
        if (state.selected === id) toggleClose();
        else selectBody(id);
      }
    }
    if (touching === 0) down = null;
  });
  canvas.addEventListener("pointercancel", () => {
    down = null;
    touching = 0;
    moved = false;
    hoveredMarker = null;
    hideOrbitTooltip();
  });
  controls.addEventListener("start", () => {
    flight = null;
    hoveredMarker = null;
    hideOrbitTooltip();
    applyDistanceLimits();
  });
  controls.addEventListener('change', requestOrbitFrame);
  canvas.addEventListener(
    "wheel",
    (event) => {
      if (!controls.enabled) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const pixels =
        event.deltaY *
        (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? height : 1);
      zoom(Math.exp(THREE.MathUtils.clamp(pixels * 0.0015, -0.7, 0.7)));
    },
    { capture: true, passive: false },
  );
}

function labelPosition({ x, y, radius }, disks, reserved, w = mobile ? 55 : 63, h = 28, side = 0) {
  const candidates = [
    [x - w / 2, y + radius + 4],
    [x - w / 2, y - radius - h - 4],
    [x + radius + 4, y - h / 2],
    [x - radius - w - 4, y - h / 2],
  ];
  // Prefer the side opposite a comet's approach so the label cannot hide it.
  if (side) candidates.unshift(...candidates.splice(side > 0 ? 2 : 3, 1));
  if (Math.abs(side) === 2) candidates.unshift([side > 0 ? x + radius + 4 : x - radius - w - 4, y + radius + 5]);
  for (const dx of [-Math.SQRT1_2, Math.SQRT1_2]) {
    for (const dy of [-Math.SQRT1_2, Math.SQRT1_2])
      candidates.push([
        x + dx * (radius + 5) - (dx < 0 ? w : 0),
        y + dy * (radius + 5) - (dy < 0 ? h : 0),
      ]);
  }
  return candidates.find(
    ([left, top]) =>
      left >= 8 &&
      left + w <= width - 8 &&
      top >= 80 &&
      top + h < height - (mobile ? 190 : 211) &&
      !reserved.some(
        (rect) =>
          left < rect.x + rect.w &&
          left + w > rect.x &&
          top < rect.y + rect.h &&
          top + h > rect.y,
      ) &&
      !disks.some((disk) => {
        const nearX = THREE.MathUtils.clamp(disk.x, left, left + w);
        const nearY = THREE.MathUtils.clamp(disk.y, top, top + h);
        return Math.hypot(nearX - disk.x, nearY - disk.y) < disk.radius + 2;
      }),
  );
}

function updateLabels() {
  const projections = [...objects.values()].map((body) => projectBody(body));
  const bodyBounds = projections.filter(
    (item) => item.onScreen && !item.occluded,
  );
  const caption = $("focus-caption");
  const captionRect = caption.getBoundingClientRect();
  const captionOccluded =
    !caption.hidden &&
    bodyBounds.some(
      (item) =>
        item.body.id !== state.selected &&
        Math.hypot(
          THREE.MathUtils.clamp(item.x, captionRect.left, captionRect.right) -
            item.x,
          THREE.MathUtils.clamp(item.y, captionRect.top, captionRect.bottom) -
            item.y,
        ) <
          item.radius + 6,
    );
  caption.style.visibility = captionOccluded ? "hidden" : "";
  const marker = $('jovian-sky-label');
  // In the whole-system overview Jupiter is only a few pixels across: only
  // surface the unobtrusive sky tag during the visible approach/flash stages.
  const overviewNotice = jovianImpact?.stage === 'approach' || jovianImpact?.stage === 'flash';
  const notice = !state.atlas && !state.selected && state.dynamics && overviewNotice && jovianImpact?.label;
  if (!notice && !marker.hidden) marker.hidden = true;
  if (state.atlas || (!state.labels && !notice)) {
    for (const body of objects.values()) body.label.hidden = true;
    return;
  }
  const occupied = [];
  // Read fixed UI bounds once, before changing any of the moving labels.
  const reserved = [
    $(state.selected ? "planet-info" : "intro"),
    $("landmark-brief"),
    $("observation-tools"),
    document.querySelector(".scene-toolbar"),
  ].filter((element) => element.checkVisibility()).map((element) => {
    const rect = element.getBoundingClientRect();
    return { x: rect.left, y: rect.top, w: rect.width, h: rect.height };
  });
  if (!caption.hidden && !captionOccluded)
    reserved.push({ x: captionRect.left, y: captionRect.top, w: captionRect.width, h: captionRect.height });
  // Only during an overview event, annotate the affected planet unobtrusively.
  // Reserve space like any other body label and never block pointer input.
  if (notice) {
    const target = bodyBounds.find(item => item.body.id === 'jupiter');
    // Invisible subpixel moons can surround a tiny overview planet on all
    // sides. Do not let their projected points veto every possible position.
    const narrow = width < 560;
    const tagWidth = narrow ? 96 : 120;
    const position = target && labelPosition(target, bodyBounds.filter(d => d.radius >= 1), reserved, tagWidth, 24, jovianImpact.labelSide);
    if (marker.hidden === Boolean(position)) marker.hidden = !position;
    if (position) {
      const [x, y] = position;
      const text = narrow ? '木星·' + notice + '·模拟' : '木星 · ' + notice + '（模拟）';
      if (marker.textContent !== text) marker.textContent = text;
      marker.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px)';
      occupied.push({x, y, w: tagWidth, h: 24});
    }
  }
  const canvasEnd = height - (mobile ? 190 : 211);
  const priority = (body) =>
    body.id === state.selected
      ? 3
      : body.id === objects.get(state.selected)?.parent ||
          body.parent === state.selected
        ? 2
        : !body.parent
          ? 1
          : 0;
  projections.sort((a, b) => priority(b.body) - priority(a.body));
  for (const item of projections) {
    const { body, x, y } = item;
    if (
      !state.labels || (notice && !marker.hidden && body.id === "jupiter") ||
      !item.inView ||
      item.occluded ||
      (body.id === state.selected && !state.system)
    ) {
      body.label.hidden = true;
      continue;
    }
    const labelWidth = mobile ? 55 : 63;
    const labelHeight = 28;
    if (x < 0 || x > width || y < 75 || y > canvasEnd) {
      body.label.hidden = true;
      continue;
    }
    const position = labelPosition(item, bodyBounds, [...reserved, ...occupied]);
    if (!position) {
      body.label.hidden = true;
      continue;
    }
    const [labelX, labelY] = position;
    body.label.hidden = false;
    body.label.style.transform = `translate(${labelX.toFixed(1)}px,${labelY.toFixed(1)}px)`;
    occupied.push({ x: labelX, y: labelY, w: labelWidth, h: labelHeight });
  }
}

function brightSkyOccupancy() {
  let occupancy = 0;
  for (const body of objects.values()) {
    if (!body.root.visible || (body.parent && body.id !== state.selected)) continue;
    const view = body.root.position.clone().applyMatrix4(camera.matrixWorldInverse);
    if (view.z >= -body.radius) continue;
    const radius = body.radius * height / (-2 * view.z * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
    if (radius < 5) continue;
    const center = body.root.position.clone().project(camera);
    const x = (center.x + 1) * width / 2, y = (1 - center.y) * height / 2;
    const visibleWidth = Math.max(0, Math.min(width, x + radius) - Math.max(0, x - radius));
    const visibleHeight = Math.max(0, Math.min(height, y + radius) - Math.max(0, y - radius));
    if (!visibleWidth || !visibleHeight) continue;
    // Screen-space exposure heuristic only. Give the luminous solar disc more
    // weight than a sunlit surface, but not when hidden behind a foreground body.
    if (body.id === "sun" && occludedByBody(body.root.position, camera.position, objects.values(), body.id)) continue;
    const phase = body.id === "sun" ? 10 : 0.5 + 0.5 * body.sunDirection
      .dot(camera.position.clone().sub(body.root.position).normalize());
    occupancy += visibleWidth * visibleHeight * Math.PI / 4 / (width * height) * phase;
  }
  return Math.min(1, occupancy);
}

function updateAmbientEvents(dt, moving) {
  if (ambientEvents) {
    ambientEvents.update({ state, camera, frame: sharedFrame, width, height, mobile, dt,
      observed: isEarthObservation(), moving: moving && (!flight || (state.selected==='daphnis' && flight.kind==='zoom')) });
  } else if (backgroundStarted && state.dynamics && !ambientLoading && performance.now() >= ambientRetry) {
    ambientLoading = true;
    void import('./ambient/index.js').then(({ createAmbientEvents }) => {
      if (disposed) return;
      ambientEvents = createAmbientEvents(objects, starfield, bodyScreenBounds);
      requestOrbitFrame();
    }).catch(error => {
      ambientRetry = performance.now() + 30000;
      console.warn('Ambient sky effects unavailable', error);
    }).finally(() => { ambientLoading = false; });
  }
}

function impactSkyBounds() {
  const compact = compactSceneBounds();
  if (compact && state.selected) return compact;
  return {
    left: mobile ? 12 : 322,
    right: width - 18,
    top: mobile ? 148 : 78,
    bottom: mobile && state.selected ? observationInfoBounds().top - 21 : height - 199,
  };
}

// Ambient events live in the main WebGL scene. They never open a lens,
// switch focus or write to the date, camera or simulated weather clock.
function updateJovianImpact(dt, moving) {
  const body = objects.get('jupiter');
  const focused = state.selected === 'jupiter';
  const bounds = bodyScreenBounds(body, camera);
  const { x, y, radius, depth } = bounds;
  const visible = body.root.visible && depth > body.radius && radius > 1.1 &&
    x + radius > 0 && x - radius < width && y + radius > 0 && y - radius < height;
  if (jovianImpact) {
    jovianImpact.update({
      enabled: state.dynamics, visible, focused, moving: moving && !flight,
      dt, rate: state.activityRate,
    }, camera, {x, y, radius, narrowOverview: !state.selected && width < 560, safeArea: impactSkyBounds});
  } else if (visible && state.dynamics && moving && !flight && !jovianLoading &&
             backgroundStarted && performance.now() >= jovianRetry) {
    jovianLoading = true;
    void import('./jupiter-impacts.js').then(({ createJovianImpact }) => {
      if (disposed) return;
      jovianImpact = createJovianImpact(body);
      requestOrbitFrame();
    }).catch(error => {
      jovianRetry = performance.now() + 30000;
      console.warn('Jupiter activity unavailable', error);
    }).finally(() => { jovianLoading = false; });
  }
}

function requestOrbitFrame() {
  if (!galaxyRoam && !orbitFrame && state.ready && shadersReady && !disposed && !contextLost && !document.hidden && !surfaceView && !landingBusy && !observationLabActive)
    orbitFrame = requestAnimationFrame(animate);
}

function animate(now) {
  orbitFrame = 0;
  if (galaxyRoam || !shadersReady || contextLost || document.hidden || surfaceView || landingBusy || disposed || observationLabActive) return;
  try {
  const elapsed = Math.max(0, now - (lastFrame || now));
  const dt = Math.min(elapsed / 1000, 0.05);
  lastFrame = now;
  const focused = objects.get(state.selected);
  const ringZoom = focused?.id==='daphnis' && flight?.kind==='zoom';
  const focusPointActive = Boolean(landmarkView?.active?.focusPoint && landmarkView.frame);
  const previous = focused?.root.position.clone();
  const previousFocusPoint = focusPointActive ? landmarkView.frame.point.clone() : null;
  if (state.playing && !state.atlas && !infoDialogOpen()) {
    const candidate = (isEarthObservation() || state.liveClock)
      ? Date.now()
      : state.date + (elapsed <= 1000 ? simulationElapsed(elapsed, state.speed, state.direction) : 0);
    if(!observationGate || observationGate.check(new Date(candidate))) state.date=candidate;
    updatePositions();
    if (isEarthObservation()) syncObservedEarth();
  }
  observedClouds?.update(dt);
  if (focused && !flight) {
    if (focusPointActive && landmarkView.frame && previousFocusPoint) {
      const delta = landmarkView.frame.point.clone().sub(previousFocusPoint);
      camera.position.add(delta);
      controls.target.copy(landmarkView.frame.point);
    } else {
      const delta = focused.root.position.clone().sub(previous);
      camera.position.add(delta);
      controls.target.add(delta);
    }
  }
  if (flight) {
    if (!state.atlas && !infoDialogOpen()) flight.elapsed += Math.min(elapsed, 250);
    const t =
      flight.duration === 0 ? 1 : Math.min(flight.elapsed / flight.duration, 1);
    const eased = smoothProgress(t);
    const target = flight.focusPoint && landmarkView.frame
      ? landmarkView.frame.point
      : (focused ? focused.root.position : flight.endTarget);
    flight.position(eased, camera.position);
    camera.position.addScaledVector(
      target.clone().sub(flight.endTarget),
      ringZoom ? 1 : eased,
    );
    controls.target.lerpVectors(
      flight.startTarget,
      target,
      smoothProgress(Math.min(t * 1.5, 1)),
    );
    if (flight.landmark && !flight.focusPoint && landmarkView.frame && focused)
      camera.position.addScaledVector(currentFocusOffset(focused).sub(flight.endOffset), eased);
    viewOffset.lerpVectors(flight.startOffset, flight.endViewOffset, eased);
    applyViewOffset(THREE.MathUtils.lerp(flight.startBank, flight.endBank, eased));
    camera.lookAt(controls.target);
    if (t === 1) {
      flight = null;
      applyDistanceLimits();
    }
  }
  const trackingShadow = landmarkView.active?.id === 'ring-shadow' || (Boolean(landmarkView.active?.trackDirection) && !landmarkView.active?.focusPoint);
  const following = state.followRotation && !state.system && !state.atlas && !flight && !infoDialogOpen() && !landmarkView.active?.focusPoint;
  rotationFollow.update(focused,camera,controls.target,following && !trackingShadow);
  const landmarkFrame = landmarkView.frame;
  if (trackingShadow && landmarkFrame && following && landmarkTrackingDirection) {
    const turn = new THREE.Quaternion().setFromUnitVectors(landmarkTrackingDirection, landmarkFrame.direction);
    camera.position.sub(controls.target).applyQuaternion(turn).add(controls.target);
    camera.lookAt(controls.target);
  }
  // Preserve the user's zoom factor while a selected plume expands away from the limb.
  if (landmarkFrame && following && !trackingShadow)
    camera.position.sub(controls.target).multiplyScalar(landmarkFrame.extent / landmarkTrackingExtent).add(controls.target);
  landmarkTrackingDirection = landmarkFrame?.direction.clone() || null;
  landmarkTrackingExtent = landmarkFrame?.extent || 1;
  if (!flight && !photoGallery?.isOpen) {
    // Return gently to world-up when looking straight down so a drag across
    // the tilted up vector never flips the overview. Detail views stay level.
    if (state.selected && viewBank) {
      // A drag can interrupt the flight before the overview bank reaches zero.
      viewBank = 0;
      camera.up.set(0, 1, 0);
    } else if (viewBank) {
      const blend = THREE.MathUtils.smoothstep(controls.getPolarAngle(), 0.20, 0.45);
      camera.up.set(viewBank * blend, 1, 0).normalize();
    }
    controls.update(dt);
  }
  const nearGap=focused?.id==='daphnis' && focused.physicalAvailable;
  keelerApproach.update(camera,focused,objects.get('saturn'),
    nearGap && state.dynamics && !state.followRotation && (!flight || ringZoom),ringZoom,width<height);
  const camOriginDist = camera.position.length();
  const near = nearGap
    ? THREE.MathUtils.clamp((camera.position.distanceTo(focused.root.position)-focused.radius)*.006,.00065,.025)
    : camOriginDist > 1650 ? 2.5 : .025;
  const far = camOriginDist > 1650 ? Math.max(2400, camOriginDist + 4800) : 2400;
  if(camera.near!==near || camera.far!==far){
    camera.near=near;
    camera.far=far;
    camera.updateProjectionMatrix();
  }
  for (const body of objects.values()) {
    if(!body.physicalAvailable)continue;
    const away = camera.position.clone().sub(body.root.position);
    const clearance = (body.renderRadius || body.radius) * 1.08;
    if (away.lengthSq() < clearance * clearance) {
      if (away.lengthSq() === 0) away.set(0, 1, 0);
      camera.position.copy(body.root.position).add(away.setLength(clearance));
      camera.lookAt(controls.target);
    }
  }
  setSceneVisibility(dt);
  updateOrbitTooltip();
  camera.updateMatrixWorld();
  if (backgroundStarted && !ringDetailJob && needsRingDetails(focused)) loadRingDetails();
  if (focused && !flight && !state.atlas && !infoDialogOpen() &&
      largeTextureKeys.has(focused.high) && highTextures.get(focused.id)?.image.width < 8192 &&
      !highInFlight.has(focused.id) && !failedTextures.has(focused.high) && wantsFullTexture(focused))
    void loadHighTexture(focused, false, true);
  const moving = state.playing && !observationGate?.blocked && !state.atlas && !infoDialogOpen();
  updateJovianImpact(dt, moving);
  dynamics.update({
    date: state.date,
    dt,
    moving,
    selected: state.system ? null : state.selected,
    isMobile: mobile,
    pixelScale: height * renderer.getPixelRatio(),
    sunInView: state.dynamics && sunProminencesInView(),
  });
  solarCorona?.update({
    camera,
    sunBody: objects.get("sun"),
    isOverview: !state.selected,
    solarCycleValue: dynamics.solarState()?.solarCycle ?? 0.5,
    activityEnabled: state.dynamics,
  });
  objects.get("sun").root.getWorldPosition(sunLight.position);
  dynamics.updateLighting(state, camera.position);
  moonTransits?.setEnabled(state.shadows);
  updateSongbird2077Orbit(dt);
  moonTransitDiscs?.update(sharedFrame, camera, { selected: state.selected });
  const exposureChanging = starfield.update({ camera, date: state.date, physicalTime: sharedFrame.time, dt, brightOccupancy: brightSkyOccupancy() });
  constellationOverlay?.update({
    skyRotation: starfield.equatorialFrame,
    camera,
    width,
    height,
    visibility: state.constellations && !state.atlas && !infoDialogOpen() && !surfaceView ? starfield.snapshot().exposure : 0,
    safeTop: mobile ? 68 : 78,
    safeBottom: mobile ? 196 : 186,
    safeSide: 20,
  });
  spacecraftLayer?.update({
    date: state.date,
    physicalFrame: sharedFrame,
    camera,
    width,
    height,
    hidden: state.atlas || infoDialogOpen() || Boolean(surfaceView),
  });
  if (!state.selected && camOriginDist > 1580 && !galacticZoom && !galacticZoomLoading) {
    void ensureGalacticZoom();
  }
  galacticZoom?.update({
    camera,
    width,
    height,
    hidden: state.atlas || infoDialogOpen() || Boolean(surfaceView),
    focusedBodyId: state.selected,
  });
  updateAmbientEvents(dt, moving);
  const processedResources = frameWork.drainOne();
  const renderStart = firstFrameAt === null ? performance.now() : 0;
  renderer.render(scene, camera);
  renderedFrames++;
  if (firstFrameAt === null) {
    firstFrameAt = performance.now();
    firstRenderMs = firstFrameAt - renderStart;
    // Interaction handlers and session restoration are already active. Dissolve
    // the cover smoothly after a real scene frame, then admit background requests.
    sceneLoader?.setProgress(1, '星历同步完成');
    if (sceneLoader) sceneLoader.finish();
    else $('loading-screen').hidden = true;
    document.documentElement.dataset.sceneReady = 'true';
    interactiveAt = performance.now();
    const initial = new URLSearchParams(location.search);
    if (state.selected === 'earth' && initial.get('station') === 'tiangong' && !initial.has('site')) {
      requestAnimationFrame(() => { void openTiangong(initial.get('shot')); });
    }
  } else if (renderedFrames === 3) startBackgroundResources();
  updateLabels();
  const reserved = [
    document.querySelector('.topbar'),
    $("planet-info"),
    $("observation-tools"),
    document.querySelector(".scene-toolbar"),
    document.querySelector(".explorer-bottom"),
    $("landmark-brief"),
  ]
    .filter((element) => !element.hidden)
    .map((element) => element.getBoundingClientRect());
  landmarkView.update({
    width,
    height,
    hidden:
      !state.selected ||
      state.system ||
      state.atlas ||
      infoDialogOpen(),
    reserved,
    shadows: state.shadows,
  });
  if (landmarkView.active && !landmarkView.frame) clearLandmark();
  const animateMore = !backgroundStarted || flight || processedResources || exposureChanging || orbitsAnimating ||
    (state.playing && !state.atlas && !infoDialogOpen() && !observationGate?.blocked);
  if (!animateMore || now - lastActivityUi > 160) {
    updateCatalogProximity();
    updateActivityUi();
    updateSimulationDate();
    lastActivityUi = now;
  }
  if (animateMore) requestOrbitFrame();
  if (!orbitFrame) lastFrame = 0;
  } catch (error) {
    if (firstFrameAt === null && !disposed) {
      console.error(error);
      disposed = true;
      fatal("浏览器无法渲染 3D 场景。请使用支持 WebGL 2 的浏览器，并启用硬件加速。");
      return;
    }
    throw error;
  }
}

function materialCompileSignature(object, material) {
  if (material.isShaderMaterial) {
    return `shader|${material.vertexShader}|${material.fragmentShader}|${material.side}|${material.transparent}|${material.blending}|${material.toneMapped}`;
  }
  const customKey = typeof material.customProgramCacheKey === "function"
    ? material.customProgramCacheKey()
    : "";
  return `${material.type}|${customKey}|${Boolean(material.map)}|${Boolean(material.bumpMap)}|${Boolean(material.alphaMap)}|${material.transparent}|${material.side}|${material.blending}|${material.toneMapped}|${Boolean(object.isInstancedMesh)}|${Boolean(object.isPoints)}|${Boolean(object.isLine)}`;
}

function collectVisibleCompileTargets(rootScene) {
  const seen = new Set();
  const targets = [];
  rootScene.traverseVisible((object) => {
    if (!(object.isMesh || object.isPoints || object.isLine || object.isSprite) || !object.material) return;
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    let hasUnseen = false;
    for (const material of materials) {
      if (!material) continue;
      const signature = materialCompileSignature(object, material);
      if (!seen.has(signature)) {
        seen.add(signature);
        hasUnseen = true;
      }
    }
    if (hasUnseen) targets.push(object);
  });
  return targets;
}

async function precompileVisibleShaders(onProgress) {
  const targets = collectVisibleCompileTargets(scene);
  const total = targets.length;
  if (!total) {
    shaderCompileMs = 0;
    return;
  }
  const started = performance.now();
  let compiled = 0;
  onProgress(0, total);
  const parallel = Boolean(renderer.extensions?.has?.("KHR_parallel_shader_compile"))
    && typeof renderer.compileAsync === "function";
  if (!document.hidden) await new Promise((resolve) => requestAnimationFrame(resolve));
  if (disposed || contextLost) return;
  if (parallel) {
    // Dispatch every visible shader program together so ANGLE / the WebGL driver
    // compiles and links them in parallel off the main thread while the loader animates.
    const jobs = targets.map((target) =>
      Promise.resolve()
        .then(() => renderer.compileAsync(target, camera, scene))
        .catch((error) => {
          console.warn("Shader precompile skipped:", error);
        })
        .finally(() => {
          compiled++;
          if (!disposed) onProgress(compiled, total);
        }),
    );
    await new Promise((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        clearInterval(guard);
        resolve();
      };
      const guard = setInterval(() => {
        if (disposed || contextLost) done();
      }, 100);
      void Promise.all(jobs).then(done);
    });
  } else {
    // Without KHR_parallel_shader_compile, pace compilation to one program per frame
    // so the main thread and loading progress remain responsive.
    for (const target of targets) {
      if (disposed || contextLost) return;
      if (!document.hidden) await new Promise((resolve) => requestAnimationFrame(resolve));
      if (disposed || contextLost) return;
      try {
        renderer.compile(target, camera, scene);
      } catch (error) {
        console.warn("Shader precompile skipped:", error);
      }
      compiled++;
      onProgress(compiled, total);
    }
  }
  shaderCompileMs = performance.now() - started;
}

async function prepareFirstScreen(tasks, onProgress) {
  let next = 0;
  while (next < tasks.length) {
    await new Promise(resolve => requestAnimationFrame(resolve));
    const deadline = performance.now() + 6;
    do {
      tasks[next++]();
      onProgress();
    } while (next < tasks.length && performance.now() < deadline);
  }
}

async function init() {
  const epochLabel = `${epochDate.getUTCFullYear()}.${String(epochDate.getUTCMonth() + 1).padStart(2, '0')}.${String(epochDate.getUTCDate()).padStart(2, '0')}`;
  sceneLoader = mountSceneLoader($('loading-screen'), {
    theme: 'solar-system',
    eyebrow: `SOLAR ATLAS // EPOCH ${epochLabel}`,
    title: '正在抵达太阳系',
    initialStatus: '同步实时星历与首屏星体预览',
    progressId: 'loading-progress',
    statusId: 'loading-text',
  });
  sceneLoader.setProgress(0.05, '初始化三维观测场');
  mountNavigation("solar-system");
  makeNavigation();
  renderMomentsDialog();
  $('ephemeris-retry').addEventListener('click',()=>void observationGate?.retry().catch(()=>{}));
  $("reload-button").addEventListener("click", () => location.reload());
  try {
    scene = new THREE.Scene();
    scene.background = new THREE.Color("#07090b");
    camera = new THREE.PerspectiveCamera(42, width / height, 0.025, 2400);
    renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
      preserveDrawingBuffer: true,
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(devicePixelRatio, mobile ? 1.75 : 2));
    orbitSharedUniforms = createOrbitSharedUniforms(width, height, renderer.getPixelRatio());
    orbitMarkers = createOrbitMarkers(orbitSharedUniforms);
    scene.add(orbitMarkers.object);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    $("universe").append(renderer.domElement);
    renderer.domElement.addEventListener("webglcontextlost", (event) => {
      event.preventDefault();
      contextLost = true;
      fatal("图形连接已中断，请重新加载页面。");
    });
    controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !reducedMotion;
    controls.dampingFactor = 0.075;
    controls.enablePan = false;
    controls.rotateSpeed = 0.45;
    controls.zoomSpeed = 0.7;
    controls.minDistance = 20;
    controls.maxDistance = GALACTIC_MAX_DISTANCE;
    controls.minPolarAngle = 0.08;
    controls.maxPolarAngle = Math.PI * 0.83;
    camera.position.copy(overviewPosition());
    viewOffset.copy(desiredOffset());
    applyViewOffset();
    controls.update();
    ambientLight = new THREE.AmbientLight("#d2e1df", 0.085);
    // Distances are illustrative; preserve exposure while deriving every body's
    // incident light direction from its physical position via material uniforms.
    sunLight = new THREE.PointLight("#fff6e8", 2.6, 0, 0);
    sunLight.name = "Sunlight";
    scene.add(ambientLight, sunLight);
    // Existing offline film hooks supply their own lighting rigs.
    sunLight.visible = !window.__promoOffline;
    keyLight = new THREE.DirectionalLight("#fff6e8", 2.6);
    fillLight = new THREE.DirectionalLight("#8eb6da", 0.48);
    keyLight.visible = fillLight.visible = Boolean(window.__promoOffline);
    scene.add(keyLight, keyLight.target, fillLight, fillLight.target);
    createStars();
    const previews = loadBaseTextures();
    // ResourceQueue starts its fetches in microtasks. Let those run first.
    await Promise.resolve();
    // Limit speculative work to a fresh overview; keep restored cameras and
    // observation links on their existing, fully configured startup path.
    if (!document.hidden && !disposed && !contextLost && !window.__promoOffline &&
        !location.search && !location.hash && !readSession("solar-system")) {
      skyPrewarm = starfield.prewarmOrbit(camera, scene);
    }
    const textures = await previews;
    const uniqueTextures = [...new Set(textures.values())];
    let preparedCount = 0;
    const preparationCount = uniqueTextures.length + firstScreenIds.size;
    const preparationProgress = () => {
      const ratio = 0.55 + (preparedCount / Math.max(1, preparationCount)) * 0.21;
      sceneLoader?.setProgress(ratio, `构建星体与轨道几何 ${preparedCount} / ${preparationCount}`);
    };
    preparationProgress();
    const prepared = () => {
      preparedCount++; preparationProgress();
    };
    await prepareFirstScreen(uniqueTextures.map(texture => () => renderer.initTexture(texture)), prepared);
    createBodies(textures);
    moonTransits = createMoonTransitSystem(objects);
    moonTransitDiscs = createMoonTransitDiscs(objects);
    crystalPalaceOrbit = createCrystalPalaceMesh({
      scale: 0.075,
      includeHalo: true,
      withLighting: material => bindPhysicalSun(material, crystalPalaceSunDir),
    });
    crystalPalaceOrbit.group.visible = false;
    scene.add(crystalPalaceOrbit.group);
    dynamics = createDynamics(objects, { defer: true });
    // Prepare the main bodies before revealing the scene. Subsequent uploads
    // and mesh preparation continue to use the per-frame queue in animate().
    const firstBodies = [...firstScreenIds].map(id => prepareBody(objects.get(id), 100));
    await Promise.all([
      prepareFirstScreen(firstBodies.map(() => () => frameWork.drainOne()), prepared),
      ...firstBodies,
    ]);
    textureResources.queue.setConcurrency(2);
    landmarkView = createLandmarks(
      objects,
      camera,
      selectLandmark,
      (id, kind) => (id === 'moon' && kind === 'crystal-palace-l1' ? crystalPalaceAnchor() : dynamics.featureAnchor(id, kind)),
      {
        landingSites: { ...landingSites, ...easterEggLandingSites },
        onLanding: landOnSurface,
        isLandingSiteActive: site => !site.easterEgg || isSongbird2077Active(state.date),
        isEasterEggActive: () => isSongbird2077Active(state.date),
      },
    );
    observedClouds = createObservedClouds({ dynamics, reducedMotion,
      initialEnabled: state.observedEarth, autoStart: !window.__promoOffline, deferStart: true,
      resourceQueue: textureResources.queue,
      prepareTexture: texture => frameWork.run('observed-cloud-upload', () => renderer.initTexture(texture), { priority: 75 }),
      isPaused: () => !state.playing || state.atlas || infoDialogOpen(),
      onChange: changeCloudMode });
    updatePositions();
    updateSimulationDate();
    setSceneVisibility();
    bindEvents();
    bindCanvas();
    state.ready = true;
    state.date = epochDate.getTime();
    const share = readObservationShare(location.search, "solar-system", sharePolicy);
    const shared = share ? await restoreSharedObservation(share) : null;
    if (!share) restoreObservation();
    updateTimeRateUi();
    rememberScene("solar-system", saveObservation);
    window.addEventListener("pagehide", disposeScene);
    window.addEventListener("pageshow", event => { if (event.persisted && disposed) location.reload(); });
    updateResourceStatus();
    $('resource-retry').addEventListener('click', async () => {
      $('resource-retry').disabled = true;
      $('resource-retry').textContent = '正在重试';
      document.querySelectorAll('[data-thumbnail]').forEach(element => {
        if (!element.style.getPropertyValue('--texture')) thumbnailObserver?.observe(element);
      });
      await Promise.allSettled([textureFailures.run(true), starfield?.retryFailed?.()]);
      $('resource-retry').disabled = false;
      $('resource-retry').textContent = '重试资源';
      updateResourceStatus();
    });
    retryTimer = setInterval(retryCurrentView, 1000);
    onlineRetryHandler = () => retryCurrentView(true);
    window.addEventListener('online', onlineRetryHandler);
    document.addEventListener('visibilitychange', () => {
      textureResources.queue.setPaused(document.hidden);
      textureResources.thumbQueue.setPaused(document.hidden);
      shapeQueue.setPaused(document.hidden);
      if (!document.hidden) retryCurrentView();
      lastFrame = performance.now();
      requestOrbitFrame();
    });
    for (const type of ['click', 'input', 'change', 'toggle', 'close', 'focusin'])
      document.addEventListener(type, requestOrbitFrame, true);
    const layout = new ResizeObserver(requestOrbitFrame);
    for (const selector of ['.topbar', '.explorer-bottom', '#planet-info', '#observation-tools', '#landmark-brief'])
      layout.observe(document.querySelector(selector));
    window.addEventListener('pagehide', () => layout.disconnect(), { once: true });
    // Sync all first-frame uniforms, visibility, and lazily created visible extras
    // (such as solar prominences when Sun is in view) before precompiling shaders
    // so the first renderer.render() compiles zero additional programs.
    camera.updateMatrixWorld();
    dynamics.update({
      date: state.date,
      dt: 0,
      moving: false,
      selected: state.system ? null : state.selected,
      isMobile: mobile,
      pixelScale: height * renderer.getPixelRatio(),
      sunInView: state.dynamics && sunProminencesInView(),
    });
    solarCorona?.update({
      camera,
      sunBody: objects.get("sun"),
      isOverview: !state.selected,
      solarCycleValue: dynamics.solarState()?.solarCycle ?? 0.5,
      activityEnabled: state.dynamics,
    });
    objects.get("sun").root.getWorldPosition(sunLight.position);
    dynamics.updateLighting(state, camera.position);
    moonTransits?.setEnabled(state.shadows);
    updateSongbird2077Orbit(0);
    moonTransitDiscs?.update(sharedFrame, camera, { selected: state.selected });
    starfield.update({
      camera,
      date: state.date,
      physicalTime: sharedFrame.time,
      dt: 0,
      brightOccupancy: brightSkyOccupancy(),
    });
    await precompileVisibleShaders((compiled, total) => {
      const ratio = 0.76 + (compiled / Math.max(1, total)) * 0.22;
      sceneLoader?.setProgress(ratio, `编译天体与大气着色器 ${compiled} / ${total}`);
    });
    if (disposed || contextLost) return;
    sceneLoader?.setProgress(0.99, '绘制首帧观测画面');
    shadersReady = true;
    requestOrbitFrame();
    window.solarAtlas = {
      snapshot: () => ({
        ready: state.ready,
        loading: { firstFrameAt, interactiveAt, renderedFrames, backgroundStarted,
          skyPrewarm, shaderCompileMs, firstRenderMs,
          queue: textureResources.queue.snapshot(), frameWork: frameWork.entries.size,
          highTextureBytes: cachedHighTextureBytes(), highTextureBudget: highTextureBudget(), ringDetails: Boolean(ringDetails) },
        selected: state.selected,
        close: state.close,
        system: state.system,
        catalog: state.catalog,
        mainCatalog: state.mainCatalog,
        scale: "display",
        playing: state.playing,
        speed: state.speed,
        liveClock: state.liveClock,
        direction: state.direction,
        date: state.date,
        landing: Object.values(landingSites).map(site => ({ siteId: site.siteId, body: site.id, title: site.title,
          latitude: site.latitude, longitude: site.longitude })),
        surface: surfaceView?.snapshot() || null,
        tiangong: frontierLens?.stationSnapshot?.() ?? null,
        earthObservation: isEarthObservation(),
        observedClouds: observedClouds.snapshot(),
        subsolarPoint: observedSun,
        orbits: state.orbits,
        hoveredOrbit: activeHoveredOrbitId(),
        hoveredMarker: hoveredMarker?.kind || null,
        labels: state.labels,
        constellations: state.constellations,
        spacecraft: state.spacecraft,
        galacticScale: camera.position.length() >= 1650,
        starfield: starfield.snapshot(),
        asteroidBelt: belt?.snapshot() || null,
        kuiperBelt: kuiperBelt?.snapshot() || null,
        atlas: state.atlas,
        followRotation: state.followRotation,
        followActive: rotationFollow.active,
        ephemeris: {blocked:Boolean(observationGate?.blocked), pending:Boolean(observationGate?.pending), error:observationGate?.error?.message || null},
        accuracy: sharedFrame?.accuracy,
        nightLights: state.nightLights,
        nightView: state.nightView,
        shadows: state.shadows,
        solarFilter: state.solarFilter,
        landmarks: landmarkView.snapshot(),
        easterEgg: (() => {
          const active = isSongbird2077Active(state.date);
          const visible = Boolean(crystalPalaceOrbit?.group.visible);
          let screen = null;
          if (visible && crystalPalaceOrbit) {
            const p = crystalPalaceOrbit.group.position.clone().project(camera);
            if (p.z > -1 && p.z < 1) screen = { x: (p.x * 0.5 + 0.5) * width, y: (-p.y * 0.5 + 0.5) * height };
          }
          return {
            songbird2077: active,
            crystalPalaceVisible: visible,
            crystalPalaceScreen: screen,
            audioPlaying: Boolean(songbirdRadio?.isPlaying()),
          };
        })(),
        nightTextureWidth: objects.get("earth").nightMap?.image?.width || 0,
        lightDirection: state.selected
          ? objects.get(state.selected).sunDirection.toArray()
          : [0, 0, 0],
        lighting: {
          type: sunLight.type,
          position: sunLight.position.toArray(),
          intensity: sunLight.intensity,
          ambient: ambientLight.intensity,
          cameraLightsVisible: keyLight.visible || fillLight.visible,
        },
        dynamics: dynamics.snapshot(),
        jovianImpact: jovianImpact?.snapshot() ?? null,
        ambient: ambientEvents?.snapshot() ?? null,
        moments: CELESTIAL_MOMENTS.map((m) => ({ id: m.id, group: m.group, bodyId: m.bodyId, category: m.category, date: m.date, siteId: m.siteId || null })),
        moonTransits: moonTransits?.snapshot({ camera, width: innerWidth, height: innerHeight }) || null,
        moonTransitDiscs: moonTransitDiscs?.snapshot({ camera, width: innerWidth, height: innerHeight }) || [],
        cameraWorldMatrix: camera.matrixWorld.toArray(),
        cameraProjectionMatrix: camera.projectionMatrix.toArray(),
        renderCalls: renderer.info.render.calls,
        programCount: renderer.info.programs.length,
        camera: camera.position.toArray(),
        fieldOfView: camera.fov,
        flight: flight
          ? {
              kind: flight.kind,
              progress: flight.duration ? flight.elapsed / flight.duration : 1,
            }
          : null,
        target: controls.target.toArray(),
        distance: camera.position.distanceTo(controls.target),
        minDistance: controls.minDistance,
        near: camera.near,
        keelerApproach: keelerApproach.strength,
        far: camera.far,
        failedTextures: [...failedTextures],
        bodies: [...objects.values()].map((body) => {
          const projected = projectBody(body);
          return {
            id: body.id,
            meshId: body.mesh.uuid,
            radius: body.radius,
            radiusKm: physicalData[body.id]?.radiusKm ?? null,
            renderRadius: body.renderRadius || body.radius,
            parent: body.parent || null,
            position: body.root.position.toArray(),
            orbit: body.orbit,
            orbitVisible: body.orbitLine?.visible || false,
            orbitTier: body.orbitTrack?.tier || null,
            visible: body.root.visible,
            x: projected.x,
            y: projected.y,
            radiusPx: projected.radius,
            inView: projected.inView,
            occluded: projected.occluded,
            labelVisible: !body.label.hidden,
            rotation: body.mesh.rotation.y,
            orientation: body.displayOrientation?.toArray() || null,
            physicalPositionKm: body.physical?.positionKm.toArray() || null,
            physicalOrientation: body.physical?.orientation.quaternion.toArray() || null,
            physicalAvailable: body.physicalAvailable,
            physicalModel: body.physical?.model || null,
            sunDirection: body.sunDirection.toArray(),
            ringVisible: Boolean(body.ring?.visible && body.root.visible),
            ringOuterRadius: body.rings ? body.radius * body.rings.outer : null,
            detailReady: body.detailReady,
            shapeReady: body.shapeReady,
            textureWidth: body.mesh.material.map?.image?.width || 0,
            textureUrl: body.mesh.material.map?.userData.assetUrl || null,
            cloudsVisible: body.clouds?.visible,
            cloudRotation: body.clouds?.rotation.y,
            layerVisible: body.layerVisible,
          };
        }),
      }),
    };
    let jump = null;
    try {
      jump = sessionStorage.getItem('space-atlas:jump');
      sessionStorage.removeItem('space-atlas:jump');
    } catch { /* Storage can be unavailable. */ }
    const initialQuery = new URLSearchParams(location.search).get('find') || '';
    if (!share && (jump || initialQuery)) {
      requestAnimationFrame(() => void openCommandPalette({ jump, initialQuery }));
    } else if (shared?.landing) {
      const { site, settings } = shared.landing;
      requestAnimationFrame(() => {
        if (disposed) return;
        state.playing = settings.playing;
        updatePlayButton();
        void landOnSurface(site.id, site.siteId, { ...settings, warning: shared.warning });
      });
    } else if (shared?.lab) {
      requestAnimationFrame(() => {
        if (disposed) return;
        void openSolarObservatory($('topbar-observatory'), shared.lab.lab, {
          initialPosition: shared.lab.position,
          initialChoice: shared.lab.choice,
        });
        if (shared.warning) toast(shared.warning);
      });
    } else if (shared?.tiangong) {
      requestAnimationFrame(() => {
        if (disposed) return;
        void openTiangong(shared.tiangong.shot, {
          offset: shared.tiangong.offset,
          porthole: shared.tiangong.porthole,
        });
        if (shared.warning) toast(shared.warning);
      });
    } else if (shared?.warning) toast(shared.warning);
    else if (!share && new URLSearchParams(location.search).get('galaxy') === '1') {
      requestAnimationFrame(() => { if (!disposed) void openGalaxyRoam(); });
    }
  } catch (error) {
    console.error(error);
    fatal(
      "浏览器无法初始化 3D 场景。请使用支持 WebGL 2 的浏览器，并启用硬件加速。",
    );
  }
}

init();
