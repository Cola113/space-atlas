import '../../platform/tokens.css';
import './style.css';
import {
  createElement,
  Blend,
  Box,
  ChevronsLeftRight,
  Columns2,
  MapPin,
  Waves,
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
import { readSession, rememberScene, writeSession } from '../../platform/session';
import { mountNavigation } from '../../platform/navigation';
import { mountSceneLoader } from '../../platform/loader';
import { copyObservationLink } from '../../platform/share-state';
import { PILLARS_RULER_SPEC, measureDeepSkySpan } from '../../platform/deep-sky-ruler';
import type { Pillars3DViewer } from './pillars-3d';
import { TransitExperiment } from './transit-experiment';
import { defaultStructure, PILLAR_PARTS, validateStructure, type PillarStructure } from './pillar-structure';
import {
  TRAPPIST1_PLANETS,
  TRAPPIST1_STAR,
  TrappistRenderer,
  type TrappistPlanet,
  type TrappistViewMode,
} from './trappist1';

const SCENE_ID = 'pillars-of-creation';
const FULL_MOON_ARCMIN = 31.1;
const plateWidthLy = measureDeepSkySpan(PILLARS_RULER_SPEC, [0, 0], [1, 0]).lightYears;

type MainMode = 'pillars' | 'trappist1';
type PillarsView = 'compare' | 'blend' | '3d' | 'miri';

interface PillarLandmark {
  id: string;
  name: string;
  label: string;
  u: number;
  v: number;
  detail: string;
  bandNote: string;
}

const PILLAR_LANDMARKS: readonly PillarLandmark[] = Object.freeze([
  {
    id: 'pillar2-tip',
    name: '中柱顶端 · 原恒星喷流',
    label: '中柱顶端',
    u: 0.815,
    v: 0.145,
    detail: '年轻恒星喷出的气体撞上周围的气体和尘埃，激起弓形激波。韦布的近红外影像把这片区域呈现为熔岩般的红色。',
    bandNote: '向左拖动拉帘，用韦布近红外观察柱尖附近的红色弧线。',
  },
  {
    id: 'pillar1-shaft',
    name: '主柱 · 电离前沿',
    label: '电离前沿',
    u: 0.285,
    v: 0.210,
    detail: '上方年轻星团 NGC 6611 倾泻的强烈极紫外辐射正在缓慢蒸发这座数光年高的冷分子云柱，边缘泛起蓝绿色电离氢与双电离氧辉光。',
    bandNote: '可见光下宛如不透明巨岩；切换近红外后尘埃变得半透明，显现柱内及背后密布的背景恒星。',
  },
  {
    id: 'eggs-finger',
    name: '蒸发气态小球（EGGs）',
    label: '气态小球',
    u: 0.415,
    v: 0.475,
    detail: '尘柱侧翼伸出的致密“指状”云节比周围更抗光致蒸发，像保护茧一样庇护内部正在坍缩的胚胎恒星。',
    bandNote: '高倍放大可观察指尖明锐的绿色电离鞘与红外下的致密核心。',
  },
  {
    id: 'bright-star',
    name: '亮星 · 衍射星芒',
    label: '衍射星芒',
    u: 0.436,
    v: 0.319,
    detail: '两根尘柱之间的这颗亮星，在两幅影像中呈现出不同的星芒。星芒来自望远镜的光学结构。',
    bandNote: '来回拖动拉帘扫过亮星，比较星芒的方向和数量。',
  },
  {
    id: 'pillar1-base',
    name: '尘埃云座 · 红外穿透区',
    label: '尘埃云座',
    u: 0.235,
    v: 0.720,
    detail: '底部厚重分子云脊在可见光中几乎完全遮蔽星光；长波近红外绕过微米级尘粒散射，使深藏云底的红宝石色幼星清晰现身。',
    bandNote: '切换至“韦布 MIRI”中红外还可看到尘埃本身在 7.7–15 μm 发射出的热辐射。',
  },
]);

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

const iconMap = {
  blend: Blend,
  compare: Columns2,
  cube: Box,
  miri: Waves,
  pin: MapPin,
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
const trappist = new TrappistRenderer(trappistCanvas, requestRender);
const transit = new TransitExperiment($<HTMLCanvasElement>('transit-canvas'), requestRender, {
  planets: TRAPPIST1_PLANETS,
  starKm: TRAPPIST1_STAR.radiusKm,
  starTempK: TRAPPIST1_STAR.teffK,
  select: id => { trappist.setSelected(id); syncTrappistCard(); },
  toggle: () => { trappist.setPlaying(!trappist.isPlaying); syncTrappistCard(); },
  speed: () => { $('tp-speed').click(); },
});
let viewer3d: Pillars3DViewer | null = null;
let loadingViewer3d: Pillars3DViewer | null = null;
let viewer3dLoading = false;
let viewer3dContextLost = false;
let savedPose: number[] | undefined;
let savedStructure = defaultStructure();
let detachSession: (() => void) | undefined;
const compactView = matchMedia('(max-width: 1020px), (max-height: 600px)');

let mainMode: MainMode = 'pillars';
let pillarsView: PillarsView = 'compare';
let splitFrac = 0.5;
let blendWeight = 0.55;
let camU = 0.5;
let camV = 0.5;
let camZoom = 1.0;
// MIRI is an independent field. Never reuse a Hubble/NIRCam point as a MIRI coordinate.
let otherCamera = { u: 0.5, v: 0.5, zoom: 1 };
let pinsVisible = true;
let activeLandmark: PillarLandmark | null = null;
let rulerActive = false;
let rulerA: [number, number] | null = null;
let rulerB: [number, number] | null = null;
let moonRefActive = false;
let width = 1;
let height = 1;
let ready = false;
let disposed = false;
let disconnectLayout = () => {};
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
  const list = $('landmark-list');
  for (const [i, lm] of PILLAR_LANDMARKS.entries()) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pillar-pin';
    btn.dataset.pillarPin = lm.id;
    btn.setAttribute('aria-pressed', 'false');
    const number = String(i + 1).padStart(2, '0');
    btn.setAttribute('aria-label', lm.name);
    btn.innerHTML = `<span class="pin-target"></span><span class="pin-label"><b>${number}</b><span>${lm.label}</span></span>`;
    const item = document.createElement('button');
    item.type = 'button';
    item.innerHTML = `<b>${number}</b>${lm.label}`;
    for (const el of [item, btn]) {
      const peer = el === item ? btn : item;
      el.addEventListener('click', () => selectLandmark(lm.id));
      for (const event of ['pointerenter', 'focus']) el.addEventListener(event, () => peer.classList.add('highlight'));
      for (const event of ['pointerleave', 'blur']) el.addEventListener(event, () => peer.classList.remove('highlight'));
    }
    list.append(item);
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
    if (pillarsView === 'compare') splitFrac = 0.32;
    constrainCamera();
    $('brief-title').textContent = activeLandmark.name;
    $('brief-text').textContent = activeLandmark.detail;
    $('brief-band').textContent = activeLandmark.bandNote;
    card.scrollTop = 0;
    card.hidden = false;
  } else {
    card.hidden = true;
  }
  updateCaptionVisibility();
  requestRender();
}

function updateCaptionVisibility() {
  const hideCaption = mainMode === 'pillars'
    && (pillarsView === '3d' || camZoom > 1.08 || Boolean(activeLandmark) || rulerActive || moonRefActive);
  $('scene-caption').hidden = hideCaption;
}

type Plate = ReturnType<typeof getBox>;

function placePins(box: Plate, split: number) {
  const host = $('pillars-pins');
  const show = pinsVisible && !rulerActive && !moonRefActive;
  host.hidden = !show;
  const margin = Math.min(box.x, width - box.x - box.w);
  const indexed = show && (height >= 550 ? margin >= 210 : margin >= 136 && height >= 350);
  $('landmark-index').hidden = !indexed;
  host.classList.toggle('indexed', indexed);
  if (!show) return;

  const header = document.querySelector('.topbar')!.getBoundingClientRect().bottom;
  const bottom = $('pillars-dock').getBoundingClientRect().top;
  const obstacles = [...document.querySelectorAll('.split-tag, .floating-card:not([hidden]), .scene-caption:not([hidden]), #plate-scale, #landmark-index, #blend-control')]
    .map(el => el.getBoundingClientRect()).filter(r => r.width > 0);
  // Keep the full track draggable. Only captions move, their rings stay on the image.
  const reserved = [...obstacles, new DOMRect(split - 23, 0, 46, height)];
  const intersects = (r: DOMRect, p: DOMRect) => r.left < p.right + 2 && r.right > p.left - 2 &&
    r.top < p.bottom + 2 && r.bottom > p.top - 2;
  const anchors = PILLAR_LANDMARKS.map(lm => new DOMRect(box.x + lm.u * box.w - 8, box.y + lm.v * box.h - 8, 16, 16));
  for (const [i, lm] of PILLAR_LANDMARKS.entries()) {
    const btn = host.children[i] as HTMLButtonElement;
    btn.setAttribute('aria-pressed', String(activeLandmark?.id === lm.id));
    const px = anchors[i].x + 8, py = anchors[i].y + 8;
    btn.hidden = px < 6 || px > width - 6 || py < header || py > bottom || obstacles.some(r => intersects(anchors[i], r));
    if (btn.hidden) continue;
    const w = btn.offsetWidth, h = btn.offsetHeight;
    const side = lm.u > 0.5 ? 1 : -1;
    const gap = w / 2 + (indexed ? 26 : 12);
    const offsets = [[side * gap, -26], [side * gap, 26], [side * gap, 0],
      [side * (gap + 80), -16], [side * (gap + 67), 14],
      [-side * gap, -28], [-side * gap, 28], [0, -50], [0, 50], [side * gap, 64], [-side * gap, 64],
      [side * (gap + 40), 0], [side * (gap + 40), -30], [side * (gap + 40), 30]];
    // Search the outer edge last, so a tight group can fan out on a phone.
    for (let dy = 0; dy <= 80; dy += 8) {
      const dx = side * Math.min(138, gap + 90);
      offsets.push([dx, -dy], [dx, dy]);
    }
    const label = offsets.map(([dx,dy]) => new DOMRect(clamp(px + dx - w / 2, 5, width - w - 5), py + dy - h / 2, w, h))
      .find(r => r.top > header + 2 && r.bottom < bottom - 2 &&
        !anchors.some(a => intersects(r, a)) && !reserved.some(p => intersects(r, p)));
    if (!label) { btn.hidden = true; continue; }
    reserved.push(label);
    const x = label.x + w / 2, y = label.y + h / 2;
    btn.style.left = x + 'px';
    btn.style.top = y + 'px';
    btn.style.setProperty('--leader', Math.hypot(px - x, py - y) + 'px');
    btn.style.setProperty('--bearing', Math.atan2(py - y, px - x) + 'rad');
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
  const visible = Math.min(width, box.x + box.w) - Math.max(0, box.x);
  const viewWidthArcmin = visible / pxPerArcmin;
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

  $('zoom-readout').textContent = `${camZoom.toFixed(1)}×`;
  if (pillarsView === 'miri') {
    if (imgMiri && imgMiri.complete && imgMiri.naturalWidth > 0) {
      const box = getBox(imgMiri.naturalWidth / imgMiri.naturalHeight);
      pillarsCtx.drawImage(imgMiri, box.x, box.y, box.w, box.h);
    }
    return;
  }

  const box = getBox(1);
  const splitX = pillarsView === 'compare' ? updateSplitHandlePosition(box) : -100;
  if (pillarsView === 'compare') {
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
  const scale = $('plate-scale');
  scale.hidden = rulerActive || moonRefActive || Boolean(activeLandmark);
  const pixelsPerLy = box.w / plateWidthLy;
  const length = [1, 0.5, 0.2, 0.1, 0.05].find(v => v * pixelsPerLy <= 140) ?? 0.02;
  scale.style.setProperty('--scale-width', length * pixelsPerLy + 'px');
  $('scale-value').textContent = String(length);
  placePins(box, splitX);
  $('btn-pins').setAttribute('aria-pressed', String(pinsVisible));
  if (box.w * pillarsCanvas.width > imgVis.naturalWidth * width && !hiResLoaded) void loadHiRes();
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
  if (disposed || viewer3d || viewer3dLoading) return;
  if (viewer3dContextLost) {
    setPillarsView('compare');
    notice('正在等待三维图形连接恢复，实拍仍可使用。');
    return;
  }
  viewer3dLoading = true;
  $('flight-loading').hidden = false;
  let v: Pillars3DViewer | undefined;
  try {
    const { Pillars3DViewer } = await import('./pillars-3d');
    if (disposed || viewer3dContextLost) return;
    v = new Pillars3DViewer(pillars3dCanvas, requestRender, syncOrbitButton);
    loadingViewer3d = v;
    v.resize(width, height);
    await v.init();
    if (disposed || viewer3dContextLost) { v.dispose(); return; }
    viewer3d = v;
    v.setBlend(blendWeight);
    v.resize(width, height);
    if (savedPose) v.restore(savedPose);
    v.setStructure(savedStructure);
    syncStructure();
    syncOrbitButton();
    requestRender();
  } catch {
    v?.dispose();
    viewer3d = null;
    if (!disposed && !viewer3dContextLost && pillarsView === '3d') {
      notice('三维资源或 WebGL 2 不可用，已返回实拍。');
      setPillarsView('compare');
    }
  } finally {
    loadingViewer3d = null;
    $('flight-loading').hidden = true;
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
  if ((next === 'miri') !== (pillarsView === 'miri')) {
    const previous = { u: camU, v: camV, zoom: camZoom };
    ({ u: camU, v: camV, zoom: camZoom } = otherCamera);
    otherCamera = previous;
  }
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
  $('btn-pins').hidden = isMiri;
  $('plate-field').hidden = is3D || isMiri;
  $('credit-hubble').hidden = isMiri;
  $<HTMLAnchorElement>('credit-webb').href = isMiri ? 'https://esawebb.org/images/weic2218a/' : 'https://esawebb.org/images/weic2216b/';
  if (is3D || isMiri) {
    $('pillars-pins').hidden = true;
    $('landmark-index').hidden = true;
    $('plate-scale').hidden = true;
    rulerActive = false;
    moonRefActive = false;
    activeLandmark = null;
    $('landmark-brief').hidden = true;
    syncToolsUi();
  }
  updateCaptionVisibility();
  $('flight').hidden = mainMode !== 'pillars' || !is3D;
  $('credit-line').hidden = mainMode !== 'pillars' || is3D;
  if (!is3D) { viewer3d?.release(); setCleanFlight(false); }
  $('orbit-controls').hidden = !is3D;
  $('blend-range').setAttribute('aria-label',is3D ? '三维模拟配色，哈勃至韦布' : '韦布近红外权重');
  if (is3D) void ensure3D();
  if (isMiri) void ensureMiri();
  const descriptions = {
    miri: '韦布 MIRI 中红外 · 独立视场',
    '3d': '三维漫游 · 体积重建',
    compare: '拖动分界线，对比两种波段下的尘柱与星光。',
    blend: '调节两幅影像的比例，观察尘埃背后的星光。',
  };
  if (mainMode === 'pillars') {
    $('caption-sub').textContent = descriptions[next];
    $('view-note').hidden = !isMiri;
    $('view-note').textContent = descriptions.miri;
  }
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
  playBtn.querySelector('svg')!.replaceWith(createElement(trappist.isPlaying ? Pause : Play));
  $('trappist-card').style.setProperty('--tp-accent',p.accent);
}

function setTrappistView(view: TrappistViewMode) {
  trappist.setViewMode(view);
  const inTransit = mainMode === 'trappist1' && view === 'transit';
  transit.show(inTransit);
  $('trappist-card').hidden = mainMode !== 'trappist1' || inTransit;
  trappistCanvas.hidden = mainMode !== 'trappist1' || inTransit;
  $('tp-controls').hidden = mainMode !== 'trappist1' || inTransit;
  for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-trappist-view]')) {
    btn.setAttribute('aria-pressed', String(btn.dataset.trappistView === view));
  }
  $('tp-reset').hidden = view !== 'orbit' && view !== 'portrait';
  $('tp-play').hidden = $('tp-speed').hidden = view !== 'orbit' && view !== 'sky';
  $('tp-portrait').hidden = view === 'portrait';
  trappistCanvas.dataset.view = view;
  requestRender();
}

function setMainMode(next: MainMode) {
  mainMode = next;
  const isPillars = next === 'pillars';
  transit.show(!isPillars && trappist.viewMode === 'transit');
  const mark = '/pillars-of-creation/' + (isPillars ? 'mark.svg' : 'trappist-mark.svg');
  document.querySelector<HTMLImageElement>('#scene-switcher img')!.src = mark;
  document.querySelector<HTMLLinkElement>('link[rel=icon]')!.href = mark;
  $('scene-switcher').setAttribute('aria-label', '切换探索场景，当前' + (isPillars ? '创生之柱' : 'TRAPPIST-1'));
  $('credit-line').hidden = !isPillars;
  if (!isPillars) {
    viewer3d?.release();
    $('flight').hidden = true;
    setCleanFlight(false);
  }
  $('mode-pillars').setAttribute('aria-selected', String(isPillars));
  $('mode-trappist').setAttribute('aria-selected', String(!isPillars));
  $('pillars-dock').hidden = !isPillars;
  $('trappist-dock').hidden = isPillars;
  $('trappist-card').hidden = isPillars;
  $('tp-controls').hidden = isPillars;
  $('btn-ruler').hidden = !isPillars;
  $('btn-moon').hidden = !isPillars;
  trappistCanvas.hidden = isPillars;
  if (isPillars) {
    $('caption-kicker').textContent = 'M16 · 鹰状星云';
    $('caption-title').textContent = '创生之柱';
    $('landmark-brief').hidden = !activeLandmark;
    setPillarsView(pillarsView);
    syncToolsUi();
  } else {
    pillarsCanvas.hidden = true;
    pillars3dCanvas.hidden = true;
    $('split-handle').hidden = true;
    $('pillars-pins').hidden = true;
    $('landmark-index').hidden = true;
    $('plate-scale').hidden = true;
    $('landmark-brief').hidden = true;
    $('ruler-hud').hidden = true;
    $('moon-hud').hidden = true;
    $('view-note').hidden = true;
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
  requestRender();
}

function splitBounds(box: Plate) {
  const left = Math.max(0, box.x);
  return { left, span: Math.min(width, box.x + box.w) - left };
}

function updateSplitHandlePosition(box: Plate) {
  const handle = $('split-handle');
  const { left, span } = splitBounds(box);
  const split = left + span * splitFrac;
  const top = Math.max(0, box.y);
  handle.style.left = split + 'px';
  handle.style.top = top + 'px';
  handle.style.bottom = Math.max(0, height - box.y - box.h) + 'px';
  handle.style.setProperty('--image-top', top + 'px');
  handle.style.setProperty('--knob-offset', (clamp(split, 23, width - 23) - split) + 'px');
  handle.classList.toggle('near-left', split - left < 118);
  handle.classList.toggle('near-right', left + span - split < 118);
  const pct = Math.round(splitFrac * 100);
  handle.classList.toggle('tool-open', Boolean(activeLandmark) || rulerActive || moonRefActive);
  handle.setAttribute('aria-valuenow', String(pct));
  handle.setAttribute('aria-valuetext', `哈勃 ${pct}%，韦布 ${100 - pct}%`);
  return split;
}

function requestRender() {
  if (disposed || !ready || document.hidden || raf) return;
  raf = requestAnimationFrame(frame);
}

function frame(now: number) {
  raf = 0;
  if (!ready || document.hidden) return;
  const dt = lastFrameMs ? Math.min(0.08, (now - lastFrameMs) / 1000) : 1 / 60;
  lastFrameMs = now;
  frames++;

  if (mainMode === 'trappist1') {
    if (trappist.viewMode === 'transit') {
      transit.step(dt, trappist.speed/.18, trappist.isPlaying);
      transit.render(trappist.selectedPlanet, trappist.isPlaying, trappist.speed/.18);
      if (trappist.isPlaying) requestRender();
    } else {
      trappist.step(dt);
      trappist.render();
      if (trappist.dynamic) requestRender();
    }
  } else if (pillarsView === '3d') {
    viewer3d?.render(dt);
    if (viewer3d?.tourPlaying) syncTour();
    if (viewer3d?.animating) requestRender();
  } else {
    drawPillars2D();
  }
}

function setCleanFlight(clean:boolean) {
  if (clean) setStructureOpen(false);
  $('app').classList.toggle('clean-flight',clean);
  $('clean-flight').setAttribute('aria-pressed', String(clean));
  $('clean-flight').textContent = clean ? '显示界面' : '纯净';
}

function setStructureOpen(open: boolean, returnFocus = false) {
  $('structure-panel').hidden = !open;
  $('structure-toggle').setAttribute('aria-expanded', String(open));
  if (open) $('structure-close').focus({ preventScroll: true });
  else if (returnFocus) $('structure-toggle').focus({ preventScroll: true });
}

function syncStructure() {
  const s = viewer3d?.structureState() ?? savedStructure;
  savedStructure = s;
  $<HTMLSelectElement>('structure-part').value = String(s.selected);
  $<HTMLInputElement>('structure-isolate').checked = s.isolated;
  $<HTMLInputElement>('structure-isolate').disabled = s.selected < 0;
  $<HTMLButtonElement>('structure-focus').disabled = s.selected < 0;
  $<HTMLInputElement>('structure-opacity').value = String(Math.round(s.opacity*100));
  $('structure-opacity').setAttribute('aria-valuetext',Math.round(s.opacity*100)+'%');
  $('structure-opacity-value').textContent = Math.round(s.opacity*100)+'%';
  $<HTMLInputElement>('structure-clip').checked = s.clipping;
  $('structure-cut-tools').hidden = !s.clipping;
  $<HTMLSelectElement>('structure-axis').value = s.axis;
  const span = s.axis === 'height' ? 48 : 80;
  const percent = Math.round((s.cut/span+1)*50);
  $<HTMLInputElement>('structure-cut').value = String(percent);
  $('structure-cut').setAttribute('aria-valuetext',percent+'%');
  $('structure-cut-value').textContent = percent+'%';
  $('structure-note').textContent = PILLAR_PARTS[s.selected]?.note ?? '四个云团在正面投影中相互叠合。选择云团可高亮，并从侧望查看深度关系。';
}

function updateStructure(change: Partial<PillarStructure>) {
  savedStructure = validateStructure({ ...savedStructure, ...change });
  viewer3d?.setStructure(savedStructure);
  syncStructure(); requestRender();
}

const flightGuide = $('flight-guide').textContent;
function syncTour() {
  const button = $<HTMLButtonElement>('flight-tour');
  const t = viewer3d?.tourProgress ?? 0;
  const playing = !!viewer3d?.tourPlaying;
  const label = playing ? '暂停飞越' : t ? '继续飞越' : '飞越导览';
  if (button.disabled !== !viewer3d) button.disabled = !viewer3d;
  if (button.textContent !== label) {
    button.textContent = label;
    button.setAttribute('aria-pressed', String(playing));
  }
  button.style.setProperty('--progress', String(t));
  const guide = !t && !playing ? flightGuide
    : t < .26 ? '从正面看，三根尘柱彼此相邻。'
    : t < .43 ? '越过前景，向中柱顶端靠近。'
    : t < .72 ? '绕到中柱背面，留意星光的遮挡。'
    : '从侧面看，左柱分成前后两团。';
  if ($('flight-guide').textContent !== guide) $('flight-guide').textContent = guide;
}

function syncOrbitButton() {
  syncTour();
  const playing = viewer3d?.orbiting;
  const btn = $('btn-orbit');
  btn.setAttribute('aria-label', playing ? '暂停自动环绕' : '开始自动环绕');
  btn.replaceChildren(createElement(playing ? Pause : Play));
}

function bindEvents() {
  $('flight-tour').addEventListener('click', () => viewer3d?.toggleTour());
  $('btn-orbit').addEventListener('click', () => {
    viewer3d?.setAutoOrbit(!viewer3d.orbiting);
    syncOrbitButton();
    requestRender();
  });
  $('btn-recenter').addEventListener('click', () => {
    viewer3d?.reset();
    syncOrbitButton();
    requestRender();
  });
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

  $('btn-share').before($('tp-controls'));
  $('tp-portrait').addEventListener('click', () => {
    setTrappistView('portrait');
    if (compactView.matches) setCardExpanded(false);
  });
  $('tp-reset').addEventListener('click', () => { trappist.reset(); requestRender(); });
  $('tp-speed').addEventListener('click', () => {
    trappist.speed = trappist.speed===.18 ? .72 : trappist.speed===.72 ? .045 : .18;
    $('tp-speed').textContent = (trappist.speed/.18)+'×';
    requestRender();
  });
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
    camU = 0.5; camV = 0.5; camZoom = 1; splitFrac = 0.5; activeLandmark = null; $('landmark-brief').hidden = true;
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
  let dragSplit: { id: number; offset: number } | null = null;
  splitEl.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || dragSplit) return;
    splitEl.setPointerCapture(e.pointerId);
    const { left, span } = splitBounds(getBox());
    dragSplit = { id: e.pointerId, offset: e.clientX - left - splitFrac * span };
  });
  splitEl.addEventListener('pointermove', (e) => {
    if (dragSplit?.id !== e.pointerId) return;
    const { left, span } = splitBounds(getBox());
    splitFrac = clamp((e.clientX - left - dragSplit.offset) / span, 0, 1);
    requestRender();
  });
  splitEl.addEventListener('lostpointercapture', () => { dragSplit = null; });
  splitEl.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') splitFrac = Math.max(0, splitFrac - 0.04);
    else if (e.key === 'ArrowRight') splitFrac = Math.min(1, splitFrac + 0.04);
    else if (e.key === 'Home') splitFrac = 0;
    else if (e.key === 'End') splitFrac = 1;
    else return;
    e.preventDefault();
    requestRender();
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

  $('clean-flight').addEventListener('click', () => setCleanFlight(!$('app').classList.contains('clean-flight')));
  $('structure-toggle').addEventListener('click', () => setStructureOpen($('structure-panel').hidden));
  $('structure-close').addEventListener('click', () => setStructureOpen(false, true));
  for (const [index,part] of PILLAR_PARTS.entries()) {
    const option = document.createElement('option'); option.value=String(index); option.textContent=part.name;
    $('structure-part').append(option);
  }
  $('structure-part').addEventListener('change', () => updateStructure({ selected: Number($<HTMLSelectElement>('structure-part').value) }));
  $('structure-focus').addEventListener('click', () => { viewer3d?.focusPart(savedStructure.selected); if (compactView.matches) setStructureOpen(false, true); });
  $('structure-isolate').addEventListener('change', () => updateStructure({ isolated: $<HTMLInputElement>('structure-isolate').checked }));
  $('structure-opacity').addEventListener('input', () => updateStructure({ opacity: Number($<HTMLInputElement>('structure-opacity').value)/100 }));
  $('structure-clip').addEventListener('change', () => updateStructure({ clipping: $<HTMLInputElement>('structure-clip').checked }));
  $('structure-axis').addEventListener('change', () => {
    const axis = $<HTMLSelectElement>('structure-axis').value === 'height' ? 'height' : 'depth';
    const percent = Number($<HTMLInputElement>('structure-cut').value)/100;
    updateStructure({ axis, cut: (percent*2-1)*(axis === 'height' ? 48 : 80) });
  });
  $('structure-cut').addEventListener('input', () => updateStructure({ cut: (Number($<HTMLInputElement>('structure-cut').value)/50-1)*(savedStructure.axis === 'height' ? 48 : 80) }));
  $('structure-reset').addEventListener('click', () => updateStructure(defaultStructure()));
  $('fly-near').addEventListener('click', () => viewer3d?.zoomBy(1.3));
  $('fly-far').addEventListener('click', () => viewer3d?.zoomBy(1/1.3));
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-flight]')) {
    button.addEventListener('click', () => viewer3d?.go(button.dataset.flight!));
  }
  window.addEventListener('blur', () => viewer3d?.release());
  window.addEventListener('keyup', e => viewer3d?.key(e.key.toLowerCase(), false));
  pillars3dCanvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    viewer3dContextLost = true;
    if (viewer3d) {
      savedPose = viewer3d.pose();
      savedStructure = viewer3d.structureState();
    }
    viewer3d?.dispose();
    loadingViewer3d?.dispose();
    viewer3d = null;
    const button = document.querySelector<HTMLButtonElement>('[data-pillars-view="3d"]')!;
    button.disabled = true;
    button.title = '正在等待图形连接恢复';
    if (pillarsView === '3d') {
      setPillarsView('compare');
      notice('三维图形连接中断，已返回实拍。');
    }
  });
  pillars3dCanvas.addEventListener('webglcontextrestored', () => {
    viewer3dContextLost = false;
    const button = document.querySelector<HTMLButtonElement>('[data-pillars-view="3d"]')!;
    button.disabled = false;
    button.removeAttribute('title');
    if (!disposed && mainMode === 'pillars') notice('三维图形连接已恢复，可以重新进入原取景。');
  });

  // Canvas gestures move the view without changing epoch or orbital phases.
  const pointers = new Map<number, {x:number; y:number}>();
  let tap: {x:number; y:number} | null = null;
  const span = () => {
    const [a,b] = [...pointers.values()];
    return Math.max(1,Math.hypot(a.x-b.x,a.y-b.y));
  };
  trappistCanvas.addEventListener('pointerdown', e => {
    if (trappist.viewMode === 'transit') return;
    if (e.button!==0) return;
    trappistCanvas.setPointerCapture(e.pointerId);
    const point = {x:e.clientX,y:e.clientY};
    pointers.set(e.pointerId,point);
    tap = pointers.size===1 ? point : null;
  });
  trappistCanvas.addEventListener('pointermove', e => {
    const prev=pointers.get(e.pointerId);
    if (!prev) return;
    const distance=pointers.size===2 ? span() : 0;
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if (tap && Math.hypot(tap.x-e.clientX,tap.y-e.clientY)<5) return;
    tap=null;
    if (distance && trappist.viewMode==='orbit') trappist.zoomBy(span()/distance);
    else if (pointers.size===1) trappist.drag(e.clientX-prev.x,e.clientY-prev.y);
    requestRender();
  });
  trappistCanvas.addEventListener('lostpointercapture', e => { pointers.delete(e.pointerId); });
  trappistCanvas.addEventListener('wheel', e => {
    if (trappist.viewMode!=='orbit') return;
    e.preventDefault();
    trappist.zoomBy(Math.exp(-clamp(e.deltaY,-240,240)*.002));
    requestRender();
  },{passive:false});
  trappistCanvas.addEventListener('pointerup', e => {
    pointers.delete(e.pointerId);
    if (!tap) return;
    tap=null;
    const rect = trappistCanvas.getBoundingClientRect();
    const hit = trappist.hitTest(e.clientX - rect.x, e.clientY - rect.y);
    if (hit) {
      trappist.setSelected(hit);
      syncTrappistCard();
      requestRender();
    }
  });

  // Keyboard shortcuts
  document.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || document.querySelector('dialog[open], :popover-open')) return;
    const k = e.key.toLowerCase();
    if (k !== 'escape' && (e.target as HTMLElement)?.closest('input,select,textarea')) return;
    if (e.code === 'Space' && (e.target as HTMLElement).closest('button,a,[role=slider],[contenteditable]')) return;
    if (mainMode === 'pillars' && pillarsView === '3d') {
      if (['w','a','s','d','q','e','shift'].includes(k)) {
        if (k !== 'shift') e.preventDefault();
        viewer3d?.key(k, true);
        return;
      }
      if (k === 'h') { $('clean-flight').click(); return; }
      if (k === 'escape') {
        if (!$('structure-panel').hidden) setStructureOpen(false, true);
        else if ($('app').classList.contains('clean-flight')) setCleanFlight(false);
        else setPillarsView('compare');
        return;
      }
      if (k === '+' || k === '=' || k === '-') { viewer3d?.zoomBy(k==='-' ? 1/1.25 : 1.25); return; }
      if (e.code === 'Space') { e.preventDefault(); $('btn-orbit').click(); return; }
    }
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
      $(pillarsView === '3d' ? 'btn-recenter' : 'btn-reset').click();
    } else if (k === 'r' && mainMode === 'trappist1') {
      $(trappist.viewMode === 'transit' ? 'transit-replay' : 'tp-reset').click();
    } else if (e.code === 'Space' && mainMode === 'trappist1' && (trappist.viewMode === 'transit' || !$('tp-play').hidden)) {
      e.preventDefault();
      $(trappist.viewMode === 'transit' ? 'transit-play' : 'tp-play').click();
    }
  });

  window.addEventListener('resize', resize);
  const layout = new ResizeObserver(() => {
    const header = document.querySelector('.topbar')!.getBoundingClientRect().bottom;
    document.documentElement.style.setProperty('--m16-top', header + 8 + 'px');
    const dock = [...document.querySelectorAll<HTMLElement>('.dock')].find(el => !el.hidden);
    if (dock) document.documentElement.style.setProperty('--m16-dock-inset', innerHeight - dock.getBoundingClientRect().top + 8 + 'px');
    resizePlanetView();
    requestRender();
  });
  for (const el of document.querySelectorAll('.topbar, .dock, .floating-card')) layout.observe(el);
  disconnectLayout = () => layout.disconnect();
  document.addEventListener('visibilitychange', () => { lastFrameMs = 0; requestRender(); });
}

// The session and shared URL describe the same view. Validate all external values.
function observationParams() {
  const params = new URLSearchParams({
    mode: mainMode, view: pillarsView, split: String(splitFrac * 100), blend: String(blendWeight * 100),
    zoom: String(camZoom), u: String(camU), v: String(camV), pins: String(Number(pinsVisible)),
    tpview: trappist.viewMode, planet: trappist.selectedPlanet.id,
    tpCam: trappist.pose().join(','), speed: String(trappist.speed),
    days: trappist.elapsedDays.toFixed(6), playing: String(Number(trappist.isPlaying)),
    transit: String(transit.progress), impact: String(transit.impact), band: transit.band,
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
  const structure = viewer3d?.structureState() ?? savedStructure;
  if (JSON.stringify(structure) !== JSON.stringify(defaultStructure())) {
    params.set('structure', [structure.selected, Number(structure.isolated), structure.opacity, Number(structure.clipping), structure.cut, Number(structure.axis === 'height')].join(','));
  }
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
  blendWeight = value('blend', 0, 100, 55) / 100;
  $<HTMLInputElement>('blend-range').value = String(blendWeight * 100);
  pinsVisible = params.get('pins') !== '0';
  if (pillarsView === 'compare' || pillarsView === 'blend') {
    rulerActive = params.get('ruler') === '1';
    moonRefActive = !rulerActive && params.get('moon') === '1';
    if (rulerActive) { rulerA = point('a'); rulerB = rulerA && point('b'); }
    if (!rulerActive && !moonRefActive) selectLandmark(params.get('landmark'));
  }
  splitFrac = value('split', 0, 100, splitFrac * 100) / 100;
  camZoom = value('zoom', 1, 6, camZoom);
  camU = value('u', 0, 1, camU);
  camV = value('v', 0, 1, camV);
  constrainCamera();
  savedPose = params.get('pose')?.split(',').slice(0, 7).map(Number);
  const structure = params.get('structure')?.split(',').map(Number);
  if (structure?.length === 6 && structure.every(Number.isFinite)) {
    savedStructure = validateStructure({ selected: structure[0], isolated: structure[1] === 1, opacity: structure[2], clipping: structure[3] === 1, cut: structure[4], axis: structure[5] === 1 ? 'height' : 'depth' });
  }
  syncStructure();
  const mode = params.get('tpview') as TrappistViewMode;
  if (['orbit','size','sky','portrait','transit'].includes(mode)) trappist.setViewMode(mode);
  transit.restore(value('transit', 0, 1, .32), value('impact', 0, 1.2, .191), params.get('band'));
  const selected = TRAPPIST1_PLANETS.find(p => p.id === params.get('planet'));
  if (selected) trappist.setSelected(selected.id);
  trappist.restore(params.get('tpCam')?.split(',').map(Number) ?? []);
  const speed = value('speed',.045,.72,.18);
  trappist.speed = [.045,.18,.72].includes(speed) ? speed : .18;
  $('tp-speed').textContent = (trappist.speed/.18)+'×';
  trappist.setElapsedDays(value('days', 0, 1e8, 0));
  trappist.setPlaying(params.get('playing') !== '0');
  return params.get('mode') === 'trappist1' ? 'trappist1' : 'pillars';
}

async function start() {
  buildPins();
  bindEvents();
  const query = new URLSearchParams(location.search);
  const explicit = ['mode','view','split','blend','tpview','planet','landmark','zoom','band'].some(k => query.has(k));
  // Back/forward entries may predate a more recent visit in this same tab.
  const entry = history.state?.pillarsObservation;
  const saved = typeof entry === 'string' ? entry : readSession<{ observation: string }>(SCENE_ID)?.observation;
  const params = typeof entry === 'string' || !explicit && typeof saved === 'string' ? new URLSearchParams(saved) : query;
  const initialMode = restoreObservation(params);
  if (initialMode === 'trappist1') {
    $('loading').querySelector('image')?.setAttribute('href','/pillars-of-creation/trappist-mark.svg');
    const status = $('loading').querySelector('.atlas-loader-status');
    if (status) status.textContent = '准备 TRAPPIST-1 七行星系统';
  }

  imgVis.src = '/pillars-of-creation/preview-vis.webp';
  imgNir.src = '/pillars-of-creation/preview-nircam.webp';
  try {
    await Promise.all([imgVis.decode(), imgNir.decode()]);
  } catch {
    if (disposed) return;
    loader.hideImmediate();
    $('fatal').hidden = false;
    return;
  }

  if (disposed) return;

  ready = true;
  document.documentElement.dataset.sceneReady = 'true';
  resize();
  setMainMode(initialMode);
  detachSession = rememberScene(SCENE_ID, captureObservation);
  loader.finish();

  Object.assign(window, {
    pillarsAtlas: {
      setMainMode,
      setPillarsView,
      setTrappistView,
      selectLandmark,
      snapshot: () => ({
        ready,
        disposed,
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
        trappistPose: trappist.pose(),
        trappistDays: trappist.elapsedDays,
        transit: { progress: transit.progress, impact: transit.impact, band: transit.band },
        flightPose: viewer3d?.pose(),
        structure: viewer3d?.structureState() ?? savedStructure,
        flying: viewer3d?.animating,
        contextLost: viewer3dContextLost,
      }),
    },
  });
}

function captureObservation() {
  const observation = observationParams().toString();
  try { history.replaceState({ ...history.state, pillarsObservation: observation }, ''); }
  catch { /* Some browsers suspend history writes during pagehide. */ }
  return { observation };
}

function dispose() {
  if (disposed) return;
  if (ready) writeSession(SCENE_ID, captureObservation());
  disposed = true;
  ready = false;
  cancelAnimationFrame(raf);
  clearTimeout(noticeTimer);
  viewer3d?.dispose();
  loadingViewer3d?.dispose();
  viewer3d = loadingViewer3d = null;
  trappist.dispose();
  transit.dispose();
  loader.dispose();
  disconnectLayout();
  detachSession?.();
  detachNavigation();
}

window.addEventListener('pagehide', dispose, { once: true });
window.addEventListener('pageshow', event => { if (event.persisted && disposed) location.reload(); });
void start();
import.meta.hot?.dispose(dispose);
