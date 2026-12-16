import '../../platform/tokens.css';
import './style.css';
import {
  createElement,
  ChevronsLeftRight,
  Info,
  Minus,
  Moon,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Ruler,
  Share2,
  X,
} from 'lucide';
import { readSession, rememberScene } from '../../platform/session';
import { mountNavigation } from '../../platform/navigation';
import { mountSceneLoader } from '../../platform/loader';
import { copyObservationLink } from '../../platform/share-state';
import { PILLARS_RULER_SPEC, measureDeepSkySpan } from '../../platform/deep-sky-ruler';
import { Pillars3DViewer } from './pillars-3d';
import {
  TRAPPIST1_PLANETS,
  TRAPPIST1_STAR,
  TrappistRenderer,
  type TrappistPlanet,
  type TrappistViewMode,
} from './trappist1';

const SCENE_ID = 'pillars-of-creation';
const FULL_MOON_ARCMIN = 31.1;

type MainMode = 'pillars' | 'trappist1';
type PillarsView = 'compare' | 'blend' | '3d' | 'miri';

interface PillarLandmark {
  id: string;
  name: string;
  u: number;
  v: number;
  detail: string;
  bandNote: string;
}

const PILLAR_LANDMARKS: readonly PillarLandmark[] = Object.freeze([
  {
    id: 'pillar2-tip',
    name: '中柱顶端 · 原恒星喷流',
    u: 0.815,
    v: 0.145,
    detail: '第二尘柱顶端聚集着刚诞生仅数十万年的原恒星。它们喷射出的超音速双极外流撞击致密分子氢，在韦布近红外波段点亮炽热的“熔岩红”弓形激波。',
    bandNote: '建议对比：拉帘向右切入韦布 NIRCam，可见哈勃可见光中昏暗的柱顶骤然浮现鲜红新生星体。',
  },
  {
    id: 'pillar1-shaft',
    name: '主柱 · 电离光蒸发前沿',
    u: 0.285,
    v: 0.210,
    detail: '上方年轻星团 NGC 6611 倾泻的强烈极紫外辐射正在缓慢蒸发这座数光年高的冷分子云柱，边缘泛起蓝绿色电离氢与双电离氧辉光。',
    bandNote: '可见光下宛如不透明巨岩；切换近红外后尘埃变得半透明，显现柱内及背后密布的背景恒星。',
  },
  {
    id: 'eggs-finger',
    name: '蒸发气态小球（EGGs）',
    u: 0.415,
    v: 0.475,
    detail: '尘柱侧翼伸出的致密“指状”云节比周围更抗光致蒸发，像保护茧一样庇护内部正在坍缩的胚胎恒星。',
    bandNote: '高倍放大可观察指尖明锐的绿色电离鞘与红外下的致密核心。',
  },
  {
    id: 'bright-star',
    name: '前景亮星 · 衍射芒对照',
    u: 0.440,
    v: 0.326,
    detail: '夹在主柱与中柱之间的前景亮星提供了直观的望远镜光学指纹：哈勃四支架副镜产生十字四芒，韦布六边形主镜则呈现标志性的六主芒加二水平副芒。',
    bandNote: '拖动拉帘扫过此星即可验证哈勃与韦布 0.49 px 级高精度配准。',
  },
  {
    id: 'pillar1-base',
    name: '尘埃云座 · 红外穿透区',
    u: 0.235,
    v: 0.720,
    detail: '底部厚重分子云脊在可见光中几乎完全遮蔽星光；长波近红外绕过微米级尘粒散射，使深藏云底的红宝石色幼星清晰现身。',
    bandNote: '切换至“韦布 MIRI”中红外还可看到尘埃本身在 7.7–15 μm 发射出的热辐射。',
  },
]);

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

const iconMap = {
  drag: ChevronsLeftRight,
  info: Info,
  minus: Minus,
  moon: Moon,
  pause: Pause,
  play: Play,
  plus: Plus,
  reset: RotateCcw,
  ruler: Ruler,
  share: Share2,
  close: X,
};
for (const slot of document.querySelectorAll<HTMLElement>('[data-icon]')) {
  const ctor = iconMap[slot.dataset.icon as keyof typeof iconMap];
  if (ctor) {
    const el = createElement(ctor);
    el.setAttribute('aria-hidden', 'true');
    slot.replaceWith(el);
  }
}

const detachNavigation = mountNavigation(SCENE_ID);
const loader = mountSceneLoader($('loading'), {
  theme: SCENE_ID,
  eyebrow: 'DEEP SKY // M16 & TRAPPIST-1',
  title: '正在建立深空观测场',
  initialStatus: '加载哈勃可见光与韦布近红外配准影像',
  indeterminate: true,
});

const pillarsCanvas = $<HTMLCanvasElement>('pillars-canvas');
const pillarsCtx = pillarsCanvas.getContext('2d', { alpha: false })!;
const pillars3dCanvas = $<HTMLCanvasElement>('pillars-3d-canvas');
const trappistCanvas = $<HTMLCanvasElement>('trappist-canvas');
const trappist = new TrappistRenderer(trappistCanvas);
let viewer3d: Pillars3DViewer | null = null;
let viewer3dLoading = false;
let savedPose: number[] | undefined;
let detachSession: (() => void) | undefined;
const compactView = matchMedia('(max-width: 1020px), (max-height: 600px)');

let mainMode: MainMode = 'pillars';
let pillarsView: PillarsView = 'compare';
let splitFrac = 0.5;
let blendWeight = 0.55;
let camU = 0.5;
let camV = 0.5;
let camZoom = 1.0;
let pinsVisible = true;
let activeLandmark: PillarLandmark | null = null;
let rulerActive = false;
let rulerA: [number, number] | null = null;
let rulerB: [number, number] | null = null;
let moonRefActive = false;
let width = 1;
let height = 1;
let ready = false;
let frames = 0;
let raf = 0;
let lastFrameMs = 0;
let noticeTimer = 0;

let imgVis = new Image();
let imgNir = new Image();
let imgMiri: HTMLImageElement | null = null;
let hiResLoaded = false;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

function notice(msg: string) {
  const el = $('notice');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = window.setTimeout(() => { el.hidden = true; }, 3200);
}

function getBox(aspect = 1) {
  const fit = Math.min(width / aspect, height);
  const w = fit * aspect * camZoom;
  const h = fit * camZoom;
  const x = width * 0.5 - camU * w;
  const y = height * 0.5 - camV * h;
  return { x, y, w, h };
}

function constrainCamera() {
  camZoom = clamp(camZoom, 1, 6);
  const half = 0.5 / camZoom;
  camU = clamp(camU, Math.min(0.5, half * 0.55), Math.max(0.5, 1 - half * 0.55));
  camV = clamp(camV, Math.min(0.5, half * 0.55), Math.max(0.5, 1 - half * 0.55));
}

function buildPins() {
  const host = $('pillars-pins');
  host.replaceChildren();
  for (const lm of PILLAR_LANDMARKS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pillar-pin';
    btn.dataset.pillarPin = lm.id;
    btn.setAttribute('aria-pressed', 'false');
    btn.innerHTML = `<span class="pillar-pin-dot" aria-hidden="true"></span><span>${lm.name}</span>`;
    btn.addEventListener('click', () => selectLandmark(lm.id));
    host.append(btn);
  }
}

function selectLandmark(id: string | null) {
  activeLandmark = id ? (PILLAR_LANDMARKS.find((l) => l.id === id) ?? null) : null;
  const card = $('landmark-brief');
  if (activeLandmark) {
    rulerActive = false;
    moonRefActive = false;
    syncToolsUi();
    if (pillarsView === '3d' || pillarsView === 'miri') setPillarsView('compare');
    camU = activeLandmark.u;
    camV = activeLandmark.v;
    camZoom = Math.max(camZoom, 2.3);
    constrainCamera();
    $('brief-title').textContent = activeLandmark.name;
    $('brief-text').textContent = activeLandmark.detail;
    $('brief-band').textContent = activeLandmark.bandNote;
    card.hidden = false;
  } else {
    card.hidden = true;
  }
  updateCaptionVisibility();
  requestRender();
}

function updateCaptionVisibility() {
  const hideCaption = mainMode === 'pillars'
    && (camZoom > 1.08 || Boolean(activeLandmark) || rulerActive || moonRefActive);
  $('scene-caption').hidden = hideCaption;
}

function placePins(box: { x: number; y: number; w: number; h: number }) {
  const show = mainMode === 'pillars' && (pillarsView === 'compare' || pillarsView === 'blend') && pinsVisible;
  const host = $('pillars-pins');
  host.hidden = !show;
  if (!show) return;
  const placed: DOMRect[] = [];
  const header = document.querySelector('.topbar')!.getBoundingClientRect().bottom;
  const bottom = $('pillars-dock').getBoundingClientRect().top;
  const split = pillarsView === 'compare' ? width * splitFrac : -100;
  const reserved = [...document.querySelectorAll('.split-tag, .floating-card:not([hidden]), .scene-caption:not([hidden])')]
    .map(el => el.getBoundingClientRect()).filter(r => r.width > 0);
  // Reserve the entire central grab handle. Move only the label, never the image coordinate.
  reserved.push(new DOMRect(split - 28, height / 2 - 28, 56, 56));
  for (const lm of PILLAR_LANDMARKS) {
    const btn = host.querySelector<HTMLButtonElement>(`[data-pillar-pin="${lm.id}"]`)!;
    const px = box.x + lm.u * box.w;
    const py = box.y + lm.v * box.h;
    btn.hidden = true;
    if (rulerActive || moonRefActive || px < 4 || px > width - 4 || py < header || py > bottom) continue;
    btn.hidden = false;
    const w = btn.offsetWidth, h = btn.offsetHeight;
    const x = clamp(px, 8 + w / 2, width - 8 - w / 2);
    const options = [0, -52, 52, -92, 92].map(offset =>
      new DOMRect(x - w / 2, py + offset - h / 2, w, h));
    const label = options.find(r => r.top > header + 4 && r.bottom < bottom - 4 &&
      ![...reserved, ...placed].some(p => r.left < p.right + 4 && r.right > p.left - 4 &&
        r.top < p.bottom + 4 && r.bottom > p.top - 4));
    if (!label) { btn.hidden = true; continue; }
    placed.push(label);
    const y = label.y + h / 2;
    btn.style.left = x + 'px';
    btn.style.top = y + 'px';
    btn.style.setProperty('--leader', Math.hypot(px - x, py - y) + 'px');
    btn.style.setProperty('--bearing', Math.atan2(py - y, px - x) + 'rad');
    btn.setAttribute('aria-pressed', String(activeLandmark?.id === lm.id));
  }
}

function drawRulerOverlay(box: { x: number; y: number; w: number; h: number }) {
  if (!rulerActive || !rulerA) return;
  const ax = box.x + rulerA[0] * box.w;
  const ay = box.y + rulerA[1] * box.h;
  pillarsCtx.save();
  if (rulerB) {
    const bx = box.x + rulerB[0] * box.w;
    const by = box.y + rulerB[1] * box.h;
    pillarsCtx.strokeStyle = '#59f6de';
    pillarsCtx.lineWidth = 2;
    pillarsCtx.setLineDash([6, 4]);
    pillarsCtx.beginPath();
    pillarsCtx.moveTo(ax, ay);
    pillarsCtx.lineTo(bx, by);
    pillarsCtx.stroke();
    pillarsCtx.setLineDash([]);
    for (const [x, y, lbl] of [[ax, ay, 'A'], [bx, by, 'B']] as const) {
      pillarsCtx.fillStyle = '#060c14';
      pillarsCtx.beginPath(); pillarsCtx.arc(x, y, 9, 0, Math.PI * 2); pillarsCtx.fill();
      pillarsCtx.strokeStyle = '#fc553b';
      pillarsCtx.lineWidth = 2;
      pillarsCtx.stroke();
      pillarsCtx.fillStyle = '#ffffff';
      pillarsCtx.font = '600 10px ui-monospace, monospace';
      pillarsCtx.textAlign = 'center';
      pillarsCtx.textBaseline = 'middle';
      pillarsCtx.fillText(lbl, x, y + 0.5);
    }
    const m = measureDeepSkySpan(PILLARS_RULER_SPEC, rulerA, rulerB);
    const mx = (ax + bx) * 0.5;
    const my = (ay + by) * 0.5 - 16;
    const text = `${m.formattedAngle} · ${m.lightYears.toFixed(2)} 光年`;
    pillarsCtx.font = '600 11.5px ui-monospace, Consolas, monospace';
    const tw = pillarsCtx.measureText(text).width + 18;
    pillarsCtx.fillStyle = 'rgba(5, 9, 16, 0.9)';
    pillarsCtx.strokeStyle = 'rgba(89, 246, 222, 0.72)';
    pillarsCtx.beginPath();
    pillarsCtx.roundRect(mx - tw / 2, my - 12, tw, 24, 999);
    pillarsCtx.fill();
    pillarsCtx.stroke();
    pillarsCtx.fillStyle = '#ecfffc';
    pillarsCtx.fillText(text, mx, my);
  } else {
    pillarsCtx.fillStyle = '#fc553b';
    pillarsCtx.beginPath(); pillarsCtx.arc(ax, ay, 6, 0, Math.PI * 2); pillarsCtx.fill();
  }
  pillarsCtx.restore();
}

function drawMoonOverlay(box: { x: number; y: number; w: number; h: number }) {
  if (!moonRefActive || pillarsView === 'miri' || pillarsView === '3d') return;
  const pxPerArcmin = box.w / PILLARS_RULER_SPEC.fovWidthArcmin;
  if (!(pxPerArcmin > 0)) return;
  const viewWidthArcmin = width / pxPerArcmin;
  $('moon-live').textContent = `当前可见视场宽约 ${viewWidthArcmin.toFixed(2)}′（约为满月直径的 ${(viewWidthArcmin / FULL_MOON_ARCMIN * 100).toFixed(1)}%）`;

  // Draw a 1/16 Moon (1.94') scale circle inside the frame for intuitive reference
  const rSixteenth = (FULL_MOON_ARCMIN / 32) * pxPerArcmin;
  const cx = width * 0.5;
  const cy = height * 0.5;
  pillarsCtx.save();
  pillarsCtx.strokeStyle = 'rgba(252, 85, 59, 0.78)';
  pillarsCtx.lineWidth = 1.5;
  pillarsCtx.setLineDash([5, 4]);
  pillarsCtx.beginPath();
  pillarsCtx.arc(cx, cy, rSixteenth, 0, Math.PI * 2);
  pillarsCtx.stroke();
  pillarsCtx.setLineDash([]);
  const label = '1/16 满月 · 1.94′（满月全径 31.1′ ≈ 13.6× 画幅）';
  const py = clamp(cy - rSixteenth - 16, 86, height - 130);
  pillarsCtx.font = '600 11px ui-monospace, Consolas, monospace';
  const tw = Math.min(width - 24, pillarsCtx.measureText(label).width + 20);
  pillarsCtx.fillStyle = 'rgba(6, 10, 18, 0.88)';
  pillarsCtx.strokeStyle = 'rgba(252, 85, 59, 0.65)';
  pillarsCtx.beginPath();
  pillarsCtx.roundRect(cx - tw / 2, py - 12, tw, 24, 999);
  pillarsCtx.fill();
  pillarsCtx.stroke();
  pillarsCtx.fillStyle = '#ffe9e3';
  pillarsCtx.textAlign = 'center';
  pillarsCtx.textBaseline = 'middle';
  pillarsCtx.fillText(label, cx, py);
  pillarsCtx.restore();
}

function drawPillars2D() {
  pillarsCtx.fillStyle = '#04060b';
  pillarsCtx.fillRect(0, 0, width, height);

  if (pillarsView === 'miri') {
    if (imgMiri && imgMiri.complete && imgMiri.naturalWidth > 0) {
      const box = getBox(imgMiri.naturalWidth / imgMiri.naturalHeight);
      pillarsCtx.drawImage(imgMiri, box.x, box.y, box.w, box.h);
    }
    placePins({ x: 0, y: 0, w: 0, h: 0 });
    return;
  }

  const box = getBox(1);
  if (pillarsView === 'compare') {
    const splitX = width * splitFrac;
    pillarsCtx.save();
    pillarsCtx.beginPath();
    pillarsCtx.rect(0, 0, splitX, height);
    pillarsCtx.clip();
    pillarsCtx.drawImage(imgVis, box.x, box.y, box.w, box.h);
    pillarsCtx.restore();

    pillarsCtx.save();
    pillarsCtx.beginPath();
    pillarsCtx.rect(splitX, 0, width - splitX, height);
    pillarsCtx.clip();
    pillarsCtx.drawImage(imgNir, box.x, box.y, box.w, box.h);
    pillarsCtx.restore();
  } else {
    pillarsCtx.drawImage(imgVis, box.x, box.y, box.w, box.h);
    pillarsCtx.save();
    pillarsCtx.globalAlpha = blendWeight;
    pillarsCtx.drawImage(imgNir, box.x, box.y, box.w, box.h);
    pillarsCtx.restore();
  }

  drawMoonOverlay(box);
  drawRulerOverlay(box);
  placePins(box);
  $('zoom-readout').textContent = `${camZoom.toFixed(1)}×`;
  $('btn-pins').setAttribute('aria-pressed', String(pinsVisible));
  if (camZoom > 1.25 && !hiResLoaded) void loadHiRes();
}

async function loadHiRes() {
  if (hiResLoaded) return;
  hiResLoaded = true;
  try {
    const [v, n] = [new Image(), new Image()];
    v.src = '/pillars-of-creation/hubble-vis.webp';
    n.src = '/pillars-of-creation/webb-nircam.webp';
    await Promise.all([v.decode(), n.decode()]);
    imgVis = v;
    imgNir = n;
    requestRender();
  } catch {
    hiResLoaded = false;
  }
}

async function ensureMiri() {
  if (imgMiri) return;
  const img = new Image();
  img.src = '/pillars-of-creation/webb-miri.webp';
  try {
    await img.decode();
    imgMiri = img;
    requestRender();
  } catch {
    notice('JWST MIRI 中红外影像暂不可用');
  }
}

async function ensure3D() {
  if (viewer3d || viewer3dLoading) return;
  viewer3dLoading = true;
  try {
    const v = new Pillars3DViewer(pillars3dCanvas);
    v.resize(width, height);
    v.setBlend(blendWeight);
    await v.init();
    viewer3d = v;
    if (savedPose) v.restore(savedPose);
    requestRender();
  } catch {
    notice('当前环境不支持 WebGL 三维尘柱视图，已切回双波段对照。');
    setPillarsView('compare');
  } finally {
    viewer3dLoading = false;
  }
}

function syncRulerHud() {
  const hud = $('ruler-hud');
  hud.hidden = !(mainMode === 'pillars' && rulerActive);
  $('btn-ruler').setAttribute('aria-pressed', String(rulerActive));
  pillarsCanvas.classList.toggle('ruler-active', rulerActive && mainMode === 'pillars');
  if (!rulerActive) return;
  if (rulerA && rulerB) {
    const m = measureDeepSkySpan(PILLARS_RULER_SPEC, rulerA, rulerB);
    $('ruler-readout').textContent = `${m.formattedAngle} · ${m.formattedPhysical}`;
    $('ruler-detail').textContent = m.formattedContext;
    $('ruler-note').textContent = m.disclaimer;
  } else if (rulerA) {
    $('ruler-readout').textContent = '已定起点 A — 轻点尘柱定终点 B';
    $('ruler-detail').textContent = '仍可拖动平移和缩放，轻点任意区域完成测量。';
    $('ruler-note').textContent = PILLARS_RULER_SPEC.citation;
  } else {
    $('ruler-readout').textContent = '在尘柱上轻点两点测量角距与光年';
    $('ruler-detail').textContent = '或点击预设测量中柱高度与两柱跨度。';
    $('ruler-note').textContent = PILLARS_RULER_SPEC.citation;
  }
}

function syncToolsUi() {
  syncRulerHud();
  $('moon-hud').hidden = !(mainMode === 'pillars' && moonRefActive);
  $('btn-moon').setAttribute('aria-pressed', String(moonRefActive));
  updateCaptionVisibility();
}

function setPillarsView(next: PillarsView) {
  pillarsView = next;
  for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-pillars-view]')) {
    btn.setAttribute('aria-pressed', String(btn.dataset.pillarsView === next));
  }
  const isCompare = next === 'compare';
  const is3D = next === '3d';
  const isMiri = next === 'miri';
  pillarsCanvas.hidden = mainMode !== 'pillars' || is3D;
  pillars3dCanvas.hidden = mainMode !== 'pillars' || !is3D;
  $('split-handle').hidden = mainMode !== 'pillars' || !isCompare;
  $('blend-control').hidden = !(next === 'blend' || is3D);
  $('pillars-zoom-group').hidden = is3D;
  if (is3D || isMiri) {
    $('pillars-pins').hidden = true;
    rulerActive = false;
    moonRefActive = false;
    activeLandmark = null;
    $('landmark-brief').hidden = true;
    syncToolsUi();
  }
  if (is3D) void ensure3D();
  if (isMiri) void ensureMiri();
  const sub = isMiri
    ? '韦布 JWST MIRI 7.7–15 μm 中红外热尘埃辉光（独立视场参考）'
    : is3D
      ? '基于光学消光与近红外穿透对比度的三维尘柱视差重建（非实测断层）'
      : '哈勃 WFC3 可见光 × 韦布 JWST 近红外精准配准（RMS 0.49 px）';
  if (mainMode === 'pillars') $('caption-sub').textContent = sub;
  requestRender();
}

function syncTrappistCard() {
  const p = trappist.selectedPlanet;
  const zoneLabel: Record<TrappistPlanet['habitableZone'], string> = {
    inner: '内侧炽热区 · TRAPPIST-1',
    optimistic: '乐观宜居带内缘 · TRAPPIST-1',
    conservative: '保守宜居带核心 · TRAPPIST-1',
    outer: '外侧冰岩区 · TRAPPIST-1',
  };
  $('tp-zone').textContent = zoneLabel[p.habitableZone];
  $('tp-title').textContent = p.name;
  $('tp-period').textContent = `${p.periodDays.toFixed(2)} 天`;
  $('tp-sma').textContent = `${p.semiMajorAu.toFixed(4)} AU`;
  $('tp-radius').textContent = `${p.radiusEarth.toFixed(2)} R⊕`;
  $('tp-mass').textContent = `${p.massEarth.toFixed(2)} M⊕`;
  $('tp-insol').textContent = `${p.insolationEarth.toFixed(2)} S⊕`;
  $('tp-temp').textContent = `${p.eqTempK} K`;
  $('tp-summary').textContent = p.summary;
  for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-tp-planet]')) {
    btn.setAttribute('aria-pressed', String(btn.dataset.tpPlanet === p.id));
  }
  const playBtn = $('tp-play');
  playBtn.setAttribute('aria-pressed', String(!trappist.isPlaying));
  playBtn.querySelector('span')!.textContent = trappist.isPlaying ? '暂停' : '继续';
}

function setTrappistView(view: TrappistViewMode) {
  trappist.setViewMode(view);
  for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-trappist-view]')) {
    btn.setAttribute('aria-pressed', String(btn.dataset.trappistView === view));
  }
  if (mainMode === 'trappist1') {
    $('caption-sub').textContent = view === 'sky'
      ? '潮汐锁定宜居带行星 TRAPPIST-1e 晨昏带艺术模拟（主星视径约 2.17° ≈ 4× 地球太阳）'
      : view === 'size'
        ? '七颗地球尺度岩质系外行星与地球、月球 1:1 直径对照（Agol 等 2021）'
        : `${TRAPPIST1_STAR.spectralType} · 距离 40.66 光年 · 七颗紧密轨道共振岩质行星`;
  }
  requestRender();
}

function setMainMode(next: MainMode) {
  mainMode = next;
  const isPillars = next === 'pillars';
  $('mode-pillars').setAttribute('aria-selected', String(isPillars));
  $('mode-trappist').setAttribute('aria-selected', String(!isPillars));
  $('pillars-dock').hidden = !isPillars;
  $('trappist-dock').hidden = isPillars;
  $('trappist-card').hidden = isPillars;
  $('btn-ruler').hidden = !isPillars;
  $('btn-moon').hidden = !isPillars;
  trappistCanvas.hidden = isPillars;
  if (isPillars) {
    $('caption-kicker').textContent = 'M16 / NGC 6611 · EAGLE NEBULA';
    $('caption-title').textContent = '创生之柱';
    $('landmark-brief').hidden = !activeLandmark;
    setPillarsView(pillarsView);
    syncToolsUi();
  } else {
    pillarsCanvas.hidden = true;
    pillars3dCanvas.hidden = true;
    $('split-handle').hidden = true;
    $('pillars-pins').hidden = true;
    $('landmark-brief').hidden = true;
    $('ruler-hud').hidden = true;
    $('moon-hud').hidden = true;
    $('scene-caption').hidden = false;
    $('caption-kicker').textContent = 'EXOPLANET SYSTEM · 40.66 LIGHT-YEARS';
    $('caption-title').textContent = 'TRAPPIST-1 七行星系统';
    syncTrappistCard();
    setTrappistView(trappist.viewMode);
    resizePlanetView();
  }
  requestRender();
}

function resizePlanetView() {
  if (mainMode !== 'trappist1') return;
  trappist.resize(trappistCanvas.clientWidth, trappistCanvas.clientHeight);
  requestRender();
}

function setCardExpanded(expanded: boolean) {
  $('tp-details').hidden = !expanded;
  $('tp-toggle').setAttribute('aria-expanded', String(expanded));
  $('tp-toggle').textContent = expanded ? '收起' : '参数';
  $('trappist-card').scrollTop = 0;
  resizePlanetView();
}

function resize() {
  width = Math.max(1, innerWidth);
  height = Math.max(1, innerHeight);
  const dpr = Math.min(devicePixelRatio || 1, 2);
  pillarsCanvas.width = Math.round(width * dpr);
  pillarsCanvas.height = Math.round(height * dpr);
  pillarsCtx.setTransform(pillarsCanvas.width / width, 0, 0, pillarsCanvas.height / height, 0, 0);
  resizePlanetView();
  viewer3d?.resize(width, height);
  const header = document.querySelector('.topbar')!.getBoundingClientRect().bottom;
  document.documentElement.style.setProperty('--m16-top', header + 8 + 'px');
  updateSplitHandlePosition();
  requestRender();
}

function updateSplitHandlePosition() {
  const handle = $('split-handle');
  handle.style.left = `${(splitFrac * 100).toFixed(2)}%`;
  handle.classList.toggle('near-left', splitFrac * width < 126);
  handle.classList.toggle('near-right', (1 - splitFrac) * width < 126);
  handle.setAttribute('aria-valuenow', String(Math.round(splitFrac * 100)));
}

function requestRender() {
  if (!ready || document.hidden || raf) return;
  raf = requestAnimationFrame(frame);
}

function frame(now: number) {
  raf = 0;
  if (!ready || document.hidden) return;
  const dt = lastFrameMs ? Math.min(0.08, (now - lastFrameMs) / 1000) : 1 / 60;
  lastFrameMs = now;
  frames++;

  if (mainMode === 'trappist1') {
    trappist.step(dt);
    trappist.render();
    if (trappist.isPlaying) requestRender();
  } else if (pillarsView === '3d') {
    viewer3d?.render(dt);
    requestRender();
  } else {
    drawPillars2D();
  }
}

function bindEvents() {
  $('mode-pillars').addEventListener('click', () => setMainMode('pillars'));
  $('mode-trappist').addEventListener('click', () => setMainMode('trappist1'));

  for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-pillars-view]')) {
    btn.addEventListener('click', () => setPillarsView(btn.dataset.pillarsView as PillarsView));
  }
  for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-trappist-view]')) {
    btn.addEventListener('click', () => setTrappistView(btn.dataset.trappistView as TrappistViewMode));
  }

  setCardExpanded(!compactView.matches);
  compactView.addEventListener('change', () => setCardExpanded(!compactView.matches));
  $('tp-toggle').addEventListener('click', () => setCardExpanded($('tp-details').hidden));

  const tpHost = $('tp-planet-pills');
  for (const p of TRAPPIST1_PLANETS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tp-pill';
    btn.dataset.tpPlanet = p.id;
    btn.textContent = `1${p.id}`;
    btn.addEventListener('click', () => {
      trappist.setSelected(p.id);
      syncTrappistCard();
      requestRender();
    });
    tpHost.append(btn);
  }
  $('tp-play').addEventListener('click', () => {
    trappist.setPlaying(!trappist.isPlaying);
    syncTrappistCard();
    requestRender();
  });

  $('blend-range').addEventListener('input', (e) => {
    blendWeight = Number((e.target as HTMLInputElement).value) / 100;
    viewer3d?.setBlend(blendWeight);
    requestRender();
  });

  $('btn-zoom-in').addEventListener('click', () => { camZoom *= 1.45; constrainCamera(); updateCaptionVisibility(); requestRender(); });
  $('btn-zoom-out').addEventListener('click', () => { camZoom /= 1.45; constrainCamera(); updateCaptionVisibility(); requestRender(); });
  $('btn-reset').addEventListener('click', () => {
    camU = 0.5; camV = 0.5; camZoom = 1; activeLandmark = null; $('landmark-brief').hidden = true;
    viewer3d?.reset();
    updateCaptionVisibility();
    requestRender();
  });
  $('btn-pins').addEventListener('click', () => { pinsVisible = !pinsVisible; requestRender(); });
  $('brief-close').addEventListener('click', () => selectLandmark(null));

  $('btn-ruler').addEventListener('click', () => {
    if (pillarsView === '3d' || pillarsView === 'miri') setPillarsView('compare');
    rulerActive = !rulerActive;
    if (rulerActive) moonRefActive = false;
    if (rulerActive) {
      activeLandmark = null;
      $('landmark-brief').hidden = true;
      if (!rulerA || !rulerB) {
        rulerA = [0.815, 0.145]; // Pillar 2 tip
        rulerB = [0.695, 0.945]; // Pillar 2 base
      }
    }
    syncToolsUi();
    requestRender();
  });
  $('ruler-close').addEventListener('click', () => { rulerActive = false; syncToolsUi(); requestRender(); });
  $('ruler-clear').addEventListener('click', () => { rulerA = null; rulerB = null; syncRulerHud(); requestRender(); });
  for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-ruler-preset]')) {
    btn.addEventListener('click', () => {
      if (btn.dataset.rulerPreset === 'pillar2') {
        rulerA = [0.815, 0.145]; rulerB = [0.695, 0.945];
      } else {
        rulerA = [0.285, 0.210]; rulerB = [0.815, 0.145];
      }
      syncRulerHud();
      requestRender();
    });
  }

  $('btn-moon').addEventListener('click', () => {
    if (pillarsView === '3d' || pillarsView === 'miri') setPillarsView('compare');
    moonRefActive = !moonRefActive;
    if (moonRefActive) rulerActive = false;
    if (moonRefActive) { activeLandmark = null; $('landmark-brief').hidden = true; }
    syncToolsUi();
    requestRender();
  });
  $('moon-close').addEventListener('click', () => { moonRefActive = false; syncToolsUi(); requestRender(); });

  const infoDialog = $<HTMLDialogElement>('info-dialog');
  $('btn-info').addEventListener('click', () => infoDialog.showModal());
  $('info-close').addEventListener('click', () => infoDialog.close());

  $('btn-share').addEventListener('click', async () => {
    const url = new URL('/pillars-of-creation/', location.origin);
    url.search = observationParams().toString();
    if (await copyObservationLink(url.toString())) notice('已复制观测链接');
  });

  // Split curtain dragging
  const splitEl = $('split-handle');
  let draggingSplit = false;
  splitEl.addEventListener('pointerdown', (e) => {
    draggingSplit = true;
    splitEl.setPointerCapture(e.pointerId);
    splitFrac = clamp(e.clientX / width, 0.04, 0.96);
    updateSplitHandlePosition();
    requestRender();
  });
  splitEl.addEventListener('pointermove', (e) => {
    if (!draggingSplit) return;
    splitFrac = clamp(e.clientX / width, 0.04, 0.96);
    updateSplitHandlePosition();
    requestRender();
  });
  splitEl.addEventListener('pointerup', () => { draggingSplit = false; });
  splitEl.addEventListener('pointercancel', () => { draggingSplit = false; });
  splitEl.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') { splitFrac = clamp(splitFrac - 0.04, 0.04, 0.96); updateSplitHandlePosition(); requestRender(); }
    if (e.key === 'ArrowRight') { splitFrac = clamp(splitFrac + 0.04, 0.04, 0.96); updateSplitHandlePosition(); requestRender(); }
  });

  // 2D pillars pan/zoom/ruler tap
  let drag2d: { id: number; x: number; y: number; downX: number; downY: number; moved: boolean } | null = null;
  pillarsCanvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    pillarsCanvas.setPointerCapture(e.pointerId);
    drag2d = { id: e.pointerId, x: e.clientX, y: e.clientY, downX: e.clientX, downY: e.clientY, moved: false };
  });
  pillarsCanvas.addEventListener('pointermove', (e) => {
    if (!drag2d || drag2d.id !== e.pointerId) return;
    const dx = e.clientX - drag2d.x;
    const dy = e.clientY - drag2d.y;
    drag2d.moved = drag2d.moved || Math.hypot(e.clientX - drag2d.downX, e.clientY - drag2d.downY) > 6;
    drag2d.x = e.clientX;
    drag2d.y = e.clientY;
    if (drag2d.moved) {
      const box = getBox(pillarsView === 'miri' && imgMiri ? imgMiri.naturalWidth / imgMiri.naturalHeight : 1);
      camU -= dx / Math.max(1, box.w);
      camV -= dy / Math.max(1, box.h);
      constrainCamera();
      updateCaptionVisibility();
      requestRender();
    }
  });
  pillarsCanvas.addEventListener('pointerup', (e) => {
    if (!drag2d || drag2d.id !== e.pointerId) return;
    const wasTap = !drag2d.moved;
    drag2d = null;
    if (wasTap && rulerActive && mainMode === 'pillars' && pillarsView !== 'miri') {
      const box = getBox(1);
      const u = (e.clientX - box.x) / box.w;
      const v = (e.clientY - box.y) / box.h;
      if (u >= 0 && u <= 1 && v >= 0 && v <= 1) {
        if (!rulerA || rulerB) { rulerA = [u, v]; rulerB = null; }
        else { rulerB = [u, v]; }
        syncRulerHud();
        requestRender();
      }
    }
  });
  pillarsCanvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const factor = Math.exp(-clamp(e.deltaY, -240, 240) * 0.0022);
    camZoom *= factor;
    constrainCamera();
    updateCaptionVisibility();
    requestRender();
  }, { passive: false });

  // 3D pillars drag/zoom
  let drag3d: { id: number; x: number; y: number } | null = null;
  pillars3dCanvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    pillars3dCanvas.setPointerCapture(e.pointerId);
    drag3d = { id: e.pointerId, x: e.clientX, y: e.clientY };
  });
  pillars3dCanvas.addEventListener('pointermove', (e) => {
    if (!drag3d || drag3d.id !== e.pointerId) return;
    viewer3d?.drag(e.clientX - drag3d.x, e.clientY - drag3d.y);
    drag3d.x = e.clientX;
    drag3d.y = e.clientY;
  });
  pillars3dCanvas.addEventListener('pointerup', () => { drag3d = null; });
  pillars3dCanvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    viewer3d?.zoomBy(Math.exp(-clamp(e.deltaY, -240, 240) * 0.0018));
  }, { passive: false });

  // TRAPPIST-1 planet hit-testing
  trappistCanvas.addEventListener('pointerup', (e) => {
    const rect = trappistCanvas.getBoundingClientRect();
    const hit = trappist.hitTest(e.clientX - rect.left, e.clientY - rect.top);
    if (hit) {
      trappist.setSelected(hit);
      syncTrappistCard();
      requestRender();
    }
  });

  // Keyboard shortcuts
  document.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || document.querySelector('dialog[open], :popover-open')) return;
    if ((e.target as HTMLElement)?.closest('input,select,textarea')) return;
    const k = e.key.toLowerCase();
    if (e.code === 'Space' && (e.target as HTMLElement).closest('button,a,[role=slider],[contenteditable]')) return;
    if (k === 'escape') {
      if (mainMode === 'trappist1') {
        if (!$('tp-details').hidden) { setCardExpanded(false); $('tp-toggle').focus(); }
        return;
      }
      if (rulerActive) { rulerActive = false; syncToolsUi(); requestRender(); }
      else if (moonRefActive) { moonRefActive = false; syncToolsUi(); requestRender(); }
      else if (activeLandmark) { selectLandmark(null); }
    } else if (k === 'm' && mainMode === 'pillars') {
      $('btn-ruler').click();
    } else if (k === 'l' && mainMode === 'pillars') {
      $('btn-moon').click();
    } else if (k === 'r' && mainMode === 'pillars') {
      $('btn-reset').click();
    } else if (e.code === 'Space' && mainMode === 'trappist1') {
      e.preventDefault();
      $('tp-play').click();
    }
  });

  window.addEventListener('resize', resize);
  const layout = new ResizeObserver(() => {
    const header = document.querySelector('.topbar')!.getBoundingClientRect().bottom;
    document.documentElement.style.setProperty('--m16-top', header + 8 + 'px');
    resizePlanetView();
    requestRender();
  });
  for (const el of document.querySelectorAll('.topbar, .dock, .floating-card')) layout.observe(el);
  import.meta.hot?.dispose(() => layout.disconnect());
  document.addEventListener('visibilitychange', () => { lastFrameMs = 0; requestRender(); });
}

// The session and shared URL describe the same view. Validate all external values.
function observationParams() {
  const params = new URLSearchParams({
    mode: mainMode, view: pillarsView, split: String(splitFrac * 100), blend: String(blendWeight * 100),
    zoom: String(camZoom), u: String(camU), v: String(camV), pins: String(Number(pinsVisible)),
    tpview: trappist.viewMode, planet: trappist.selectedPlanet.id,
    days: trappist.elapsedDays.toFixed(6), playing: String(Number(trappist.isPlaying)),
  });
  if (activeLandmark) params.set('landmark', activeLandmark.id);
  if (moonRefActive) params.set('moon', '1');
  if (rulerActive) {
    params.set('ruler', '1');
    if (rulerA) params.set('a', rulerA.join(','));
    if (rulerB) params.set('b', rulerB.join(','));
  }
  const pose = viewer3d?.pose() ?? savedPose;
  if (pose) params.set('pose', pose.join(','));
  return params;
}

function restoreObservation(params: URLSearchParams): MainMode {
  const value = (key: string, lo: number, hi: number, fallback: number) => {
    const raw = params.get(key);
    const val = Number(raw);
    return raw?.trim() && val >= lo && val <= hi ? val : fallback;
  };
  const point = (key: string): [number, number] | null => {
    const xy = params.get(key)?.split(',').map(Number);
    return xy?.length === 2 && xy.every(v => v >= 0 && v <= 1) ? [xy[0], xy[1]] : null;
  };
  const view = params.get('view') as PillarsView;
  if (['compare', 'blend', '3d', 'miri'].includes(view)) pillarsView = view;
  splitFrac = value('split', 4, 96, 50) / 100;
  blendWeight = value('blend', 0, 100, 55) / 100;
  $<HTMLInputElement>('blend-range').value = String(blendWeight * 100);
  pinsVisible = params.get('pins') !== '0';
  if (pillarsView === 'compare' || pillarsView === 'blend') {
    rulerActive = params.get('ruler') === '1';
    moonRefActive = !rulerActive && params.get('moon') === '1';
    if (rulerActive) { rulerA = point('a'); rulerB = rulerA && point('b'); }
    if (!rulerActive && !moonRefActive) selectLandmark(params.get('landmark'));
  }
  camZoom = value('zoom', 1, 6, camZoom);
  camU = value('u', 0, 1, camU);
  camV = value('v', 0, 1, camV);
  constrainCamera();
  savedPose = params.get('pose')?.split(',').slice(0, 5).map(Number);
  const mode = params.get('tpview') as TrappistViewMode;
  if (['orbit','size','sky'].includes(mode)) trappist.setViewMode(mode);
  const selected = TRAPPIST1_PLANETS.find(p => p.id === params.get('planet'));
  if (selected) trappist.setSelected(selected.id);
  trappist.setElapsedDays(value('days', 0, 1e8, 0));
  trappist.setPlaying(params.get('playing') !== '0');
  return params.get('mode') === 'trappist1' ? 'trappist1' : 'pillars';
}

async function start() {
  buildPins();
  bindEvents();
  const query = new URLSearchParams(location.search);
  const explicit = ['mode','view','split','blend','tpview','planet','landmark','zoom'].some(k => query.has(k));
  // Back/forward entries may predate a more recent visit in this same tab.
  const saved = history.state?.pillarsObservation ?? readSession<{ observation: string }>(SCENE_ID)?.observation;
  const params = explicit || typeof saved !== 'string' ? query : new URLSearchParams(saved);
  const initialMode = restoreObservation(params);

  imgVis.src = '/pillars-of-creation/preview-vis.webp';
  imgNir.src = '/pillars-of-creation/preview-nircam.webp';
  try {
    await Promise.all([imgVis.decode(), imgNir.decode()]);
  } catch {
    loader.hideImmediate();
    $('fatal').hidden = false;
    return;
  }

  ready = true;
  document.documentElement.dataset.sceneReady = 'true';
  resize();
  setMainMode(initialMode);
  detachSession = rememberScene(SCENE_ID, () => {
    const observation = observationParams().toString();
    try { history.replaceState({ ...history.state, pillarsObservation: observation }, ''); }
    catch { /* Some browsers suspend history writes during pagehide. */ }
    return { observation };
  });
  loader.finish();

  Object.assign(window, {
    pillarsAtlas: {
      setMainMode,
      setPillarsView,
      setTrappistView,
      selectLandmark,
      snapshot: () => ({
        ready,
        frames,
        mainMode,
        pillarsView,
        splitFrac,
        blendWeight,
        camZoom, camU, camV, pinsVisible,
        rulerActive,
        moonRefActive,
        activeLandmark: activeLandmark?.id ?? null,
        trappistView: trappist.viewMode,
        trappistPlanet: trappist.selectedPlanet.id,
      }),
    },
  });
}

void start();
if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    cancelAnimationFrame(raf);
    viewer3d?.dispose();
    loader.dispose();
    detachSession?.();
    detachNavigation();
  });
}
