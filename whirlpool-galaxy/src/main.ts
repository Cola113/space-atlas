import '../../platform/tokens.css';
import './style.css';
import { createElement, Share2, Orbit, CircleHelp, RotateCcw, Info, Minus, Plus, Scan, Crosshair, Columns2, X, ChevronsLeftRight, Ruler, Moon } from 'lucide';
import { mountNavigation } from '../../platform/navigation';
import { mountSceneLoader } from '../../platform/loader';
import { readSession, rememberScene } from '../../platform/session';
import {
  copyObservationLink, observationURL, readObservationShare, WHIRLPOOL_MAX_ZOOM, WHIRLPOOL_PINS,
  type WhirlpoolShare, type WhirlpoolFlightShare,
} from '../../platform/share-state';
import { WHIRLPOOL_RULER_SPEC, measureDeepSkySpan } from '../../platform/deep-sky-ruler';
import { constrain, frame, move, LANDMARKS, OVERVIEW, type Camera, type Landmark } from './view';
import { comparison } from './comparison';

const id = 'whirlpool-galaxy';
const element = <T extends HTMLElement = HTMLElement>(name: string) => document.getElementById(name) as T;
const canvas = element<HTMLCanvasElement>('universe');
const context = canvas.getContext('2d', { alpha: false })!;
const brief = element('brief');
const sources = element<HTMLDialogElement>('sources');
const pair = comparison(() => { landmark = undefined; requestRender(); });
const icons = { flight: Orbit, ruler: Ruler, moon: Moon, help: CircleHelp, restart: RotateCcw, share: Share2, info: Info, minus: Minus, plus: Plus, reset: Scan, pins: Crosshair, compare: Columns2, close: X, drag: ChevronsLeftRight };
for (const slot of document.querySelectorAll<HTMLElement>('[data-icon]')) {
  const icon = createElement(icons[slot.dataset.icon as keyof typeof icons]);
  icon.setAttribute('aria-hidden', 'true');
  slot.replaceWith(icon);
}

const detachNavigation = mountNavigation(id);
const loader = mountSceneLoader(element('loading'), {
  theme: id, eyebrow: 'DEEP SKY // M51', title: '正在加载涡状星系',
  initialStatus: '读取哈勃全景影像', indeterminate: true,
});
const shared = readObservationShare(location.search, id);
const direct = (!shared && new URLSearchParams(location.search).get('explore') === '1')
  || Boolean(shared?.state?.kind === id && shared.state.flight);
const initialFlight: WhirlpoolFlightShare | undefined = shared?.state?.kind === id ? shared.state.flight : undefined;
const saved = shared ? shared.state : readSession<WhirlpoolShare>(id);
const initial = saved?.kind === id ? saved : undefined;
let camera = constrain(initial?.camera);
let landmark = direct ? undefined : WHIRLPOOL_PINS.find(key => key === initial?.landmark);
let pins = initial?.pins !== false;
if (Number.isFinite(initial?.split)) pair.setSplit(initial!.split);
let previousView: Camera = OVERVIEW;
let image = new Image();
let high: 'idle' | 'pending' | 'ready' | 'failed' = 'idle';
let ready = false, frames = 0, raf = 0, noticeTimer = 0;
let width = 0, height = 0;
let rulerActive = false;
let moonRefActive = false;
let rulerA: [number, number] | null = null;
let rulerB: [number, number] | null = null;
let flight: ReturnType<typeof import('./flight').createFlight> | undefined;
const FULL_MOON_ARCMIN = 31.1;
const state = (): WhirlpoolShare => ({ kind: id, camera: { ...camera }, landmark, pins, split: pair.split });
Object.assign(window, { whirlpoolAtlas: {
  setMoonRef: (active: boolean) => setMoonRef(active),
  snapshot: () => ({
    ...state(), ready, frames, highResolution: high === 'ready', detailReady: pair.ready,
    moonRef: moonRefActive,
    ruler: rulerActive ? { a: rulerA, b: rulerB, span: rulerA && rulerB ? measureDeepSkySpan(WHIRLPOOL_RULER_SPEC, rulerA, rulerB) : null } : null,
    flight: flight?.snapshot(),
  }),
} });

function notice(text: string) {
  const host = element('notice');
  (document.querySelector('dialog[open]') ?? element('app')).append(host);
  host.textContent = text;
  host.hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = window.setTimeout(() => { host.hidden = true; }, 3000);
}

const buttons = WHIRLPOOL_PINS.map(key => {
  const button = document.createElement('button');
  button.className = 'pin';
  button.dataset.landmark = key;
  const label = document.createElement('span');
  label.textContent = LANDMARKS[key].name;
  button.append(label);
  button.addEventListener('click', () => select(key));
  element('features').append(button);
  return { key, button };
});

function placePins(box: ReturnType<typeof frame>) {
  const portrait = width < height;
  const compact = height <= 600;
  const occupied: { x: number; y: number }[] = [];
  for (const { key, button } of buttons) {
    const point = LANDMARKS[key];
    const x = box.x + point.x * box.w, y = box.y + point.y * box.h;
    button.hidden = !pins || !brief.hidden || x < 8 || x > width - 8 || y < 64 || y > height - 86;
    if (button.hidden) continue;
    const left = key === 'formation' || key === 'core';
    const above = key === 'formation' || key === 'companion';
    const lx = Math.min(width - 60, Math.max(60, x + (left ? -1 : 1) * Math.min(134, width * .2)));
    const ly = Math.min(height - (compact ? 138 : 146), Math.max(compact ? 84 : 102,
      y + (above ? -1 : 1) * (portrait ? 110 : compact ? 40 : 84)));
    // Never move a target to keep it visible. Drop the label on a collision.
    if (occupied.some(p => Math.abs(lx - p.x) < 105 && Math.abs(ly - p.y) < 54)) {
      button.hidden = true;
      continue;
    }
    occupied.push({ x: lx, y: ly });
    button.style.left = lx + 'px';
    button.style.top = ly + 'px';
    const dx = x - lx, dy = y - ly;
    button.style.setProperty('--dx', dx + 'px');
    button.style.setProperty('--dy', dy + 'px');
    button.style.setProperty('--length', Math.max(0, Math.hypot(dx, dy) - 6) + 'px');
    button.style.setProperty('--angle', Math.atan2(dy, dx) + 'rad');
  }
}

async function loadHighResolution() {
  high = 'pending';
  const next = new Image();
  next.src = '/whirlpool-galaxy/overview.webp';
  try {
    await next.decode();
    image = next;
    high = 'ready';
    requestRender();
  } catch {
    high = 'failed';
    notice('高清影像暂不可用，仍可浏览预览图。回到全景后放大可重试。');
  }
}

function syncRulerHud() {
  const hud = element('ruler-hud');
  const btn = element('ruler');
  btn.setAttribute('aria-pressed', String(rulerActive));
  canvas.classList.toggle('ruler-active', rulerActive);
  hud.hidden = !rulerActive;
  if (!rulerActive) return;
  if (rulerA && rulerB) {
    const m = measureDeepSkySpan(WHIRLPOOL_RULER_SPEC, rulerA, rulerB);
    element('ruler-readout').textContent = `${m.formattedAngle} · ${m.formattedPhysical}`;
    element('ruler-detail').textContent = m.formattedContext;
    element('ruler-note').textContent = m.disclaimer;
  } else if (rulerA) {
    element('ruler-readout').textContent = '已定起点 A — 请点选终点 B';
    element('ruler-detail').textContent = '拖动与缩放仍可照常操作，轻点画布完成测距。';
    element('ruler-note').textContent = WHIRLPOOL_RULER_SPEC.citation;
  } else {
    element('ruler-readout').textContent = '在画布上轻点两点测量角距与千光年跨度';
    element('ruler-detail').textContent = '或使用下方快捷预设直接查看星系核间距与主盘直径。';
    element('ruler-note').textContent = WHIRLPOOL_RULER_SPEC.citation;
  }
}

function drawRulerOverlay(box: ReturnType<typeof frame>) {
  if (!rulerActive || !rulerA) return;
  const ax = box.x + rulerA[0] * box.w;
  const ay = box.y + rulerA[1] * box.h;
  context.save();
  if (rulerB) {
    const bx = box.x + rulerB[0] * box.w;
    const by = box.y + rulerB[1] * box.h;
    context.strokeStyle = '#59f6de';
    context.lineWidth = 2;
    context.setLineDash([6, 4]);
    context.beginPath();
    context.moveTo(ax, ay);
    context.lineTo(bx, by);
    context.stroke();
    context.setLineDash([]);

    for (const [px, py, label] of [[ax, ay, 'A'], [bx, by, 'B']] as const) {
      context.fillStyle = '#060c14';
      context.beginPath(); context.arc(px, py, 9, 0, Math.PI * 2); context.fill();
      context.strokeStyle = '#fc553b';
      context.lineWidth = 2;
      context.stroke();
      context.fillStyle = '#ffffff';
      context.font = '600 10px ui-monospace, monospace';
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText(label, px, py + 0.5);
    }

    const m = measureDeepSkySpan(WHIRLPOOL_RULER_SPEC, rulerA, rulerB);
    const mx = (ax + bx) / 2;
    const my = (ay + by) / 2 - 16;
    const pillText = `${m.formattedAngle} · ${(m.lightYears / 1000).toFixed(1)} 千光年`;
    context.font = '600 12px ui-monospace, Consolas, monospace';
    const tw = context.measureText(pillText).width + 18;
    context.fillStyle = 'rgba(5, 9, 16, 0.88)';
    context.strokeStyle = 'rgba(89, 246, 222, 0.65)';
    context.lineWidth = 1;
    context.beginPath();
    context.roundRect(mx - tw / 2, my - 13, tw, 26, 999);
    context.fill();
    context.stroke();
    context.fillStyle = '#ecfffc';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(pillText, mx, my);
  } else {
    context.fillStyle = '#fc553b';
    context.beginPath(); context.arc(ax, ay, 6, 0, Math.PI * 2); context.fill();
  }
  context.restore();
}

function setMoonRef(active: boolean) {
  moonRefActive = active;
  element('moon-ref').setAttribute('aria-pressed', String(active));
  element('moon-hud').hidden = !active;
  requestRender();
}

function drawMoonOverlay(box: ReturnType<typeof frame>) {
  if (!moonRefActive || flight) return;
  const pxPerArcmin = box.w / WHIRLPOOL_RULER_SPEC.fovWidthArcmin;
  if (!(pxPerArcmin > 0)) return;
  const cx = width / 2;
  const cy = height / 2;
  const rFull = (FULL_MOON_ARCMIN / 2) * pxPerArcmin;
  const rQuarter = rFull / 4; // 7.775' (1/4 Full Moon diameter)
  context.save();
  // 1x Full Moon outer circle (31.1') — subtle translucent ring + rim dash
  context.strokeStyle = 'rgba(228, 238, 250, 0.52)';
  context.lineWidth = 1.5;
  context.setLineDash([8, 6]);
  context.beginPath();
  context.arc(cx, cy, rFull, 0, Math.PI * 2);
  context.stroke();

  // 1/4 Full Moon inner reference circle (7.8') matching M51 spiral disk scale
  context.fillStyle = 'rgba(226, 236, 248, 0.045)';
  context.beginPath();
  context.arc(cx, cy, rQuarter, 0, Math.PI * 2);
  context.fill();
  context.strokeStyle = 'rgba(252, 85, 59, 0.82)';
  context.lineWidth = 1.6;
  context.setLineDash([5, 4]);
  context.stroke();
  context.setLineDash([]);

  // Cardinal tick marks on the 1/4 Moon ring
  context.strokeStyle = 'rgba(255, 224, 214, 0.85)';
  context.lineWidth = 1.3;
  for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]] as const) {
    context.beginPath();
    context.moveTo(cx + dx * (rQuarter - 6), cy + dy * (rQuarter - 6));
    context.lineTo(cx + dx * (rQuarter + 6), cy + dy * (rQuarter + 6));
    context.stroke();
  }

  // Pill label above the 1/4 Moon ring
  const label = '1/4 满月 · 7.8′（满月全径 31.1′ ≈ 3.24× 画幅）';
  const py = Math.max(82, Math.min(height - 150, cy - rQuarter - 18));
  context.font = '600 11px ui-monospace, Consolas, monospace';
  const tw = Math.min(width - 24, context.measureText(label).width + 20);
  context.fillStyle = 'rgba(6, 10, 18, 0.86)';
  context.strokeStyle = 'rgba(252, 85, 59, 0.65)';
  context.lineWidth = 1;
  context.beginPath();
  context.roundRect(cx - tw / 2, py - 12, tw, 24, 999);
  context.fill();
  context.stroke();
  context.fillStyle = '#ffeae4';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(label, cx, py);
  context.restore();

  const viewWidthArcmin = width / pxPerArcmin;
  element('moon-live').textContent = `当前可见视场宽约 ${viewWidthArcmin.toFixed(1)}′（约为满月直径的 ${(viewWidthArcmin / FULL_MOON_ARCMIN * 100).toFixed(0)}%）`;
}

function setRuler(active: boolean) {
  rulerActive = active;
  if (active) {
    if (!brief.hidden) brief.hidden = true;
    if (!rulerA || !rulerB) {
      rulerA = [LANDMARKS.core.x, LANDMARKS.core.y];
      rulerB = [LANDMARKS.companion.x, LANDMARKS.companion.y];
    }
  }
  syncRulerHud();
  requestRender();
}

function draw() {
  raf = 0;
  if (!ready || document.hidden || !width || !height) return;
  const box = frame(camera, width, height);
  context.fillStyle = '#020508';
  context.fillRect(0, 0, width, height);
  context.drawImage(image, box.x, box.y, box.w, box.h);
  drawMoonOverlay(box);
  drawRulerOverlay(box);
  frames++;
  placePins(box);
  element('pins').setAttribute('aria-pressed', String(pins));
  element('zoom-value').textContent = camera.zoom.toFixed(1) + '×';
  element<HTMLButtonElement>('zoom-out').disabled = camera.zoom <= 1;
  element<HTMLButtonElement>('zoom-in').disabled = camera.zoom >= WHIRLPOOL_MAX_ZOOM;
  element('caption').hidden = camera.zoom > 1 || !brief.hidden || rulerActive || moonRefActive;
  if (camera.zoom > 1.1 && high === 'idle') void loadHighResolution();
}

function requestRender() {
  if (!raf && ready && !document.hidden) raf = requestAnimationFrame(draw);
}
function resize() {
  width = canvas.clientWidth;
  height = canvas.clientHeight;
  if (!width || !height) return;
  const ratio = Math.min(devicePixelRatio, 2.5, Math.sqrt(3_000_000 / (width * height)));
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  context.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
  requestRender();
}
function showBrief(key: Landmark) {
  const feature = LANDMARKS[key];
  element('brief-title').textContent = feature.title;
  element('brief-text').textContent = feature.text;
  brief.hidden = false;
  brief.querySelector('.brief-scroll')!.scrollTop = 0;
}
function select(key: Landmark) {
  if (!ready) return;
  landmark = key;
  if (key === 'dust') {
    brief.hidden = true;
    pair.open();
  } else {
    previousView = camera;
    element('previous-view').hidden = false;
    const { x, y } = LANDMARKS[key];
    camera = constrain({ u: x, v: y, zoom: Math.max(3.2, camera.zoom) });
    showBrief(key);
    element('close-brief').focus({ preventScroll: true });
  }
  requestRender();
}
function navigate(next: Camera) {
  if (!brief.hidden) brief.hidden = true;
  landmark = undefined;
  camera = next;
  requestRender();
}
function closeBrief() {
  const pin = buttons.find(item => item.key === landmark);
  navigate(camera);
  requestAnimationFrame(() => (pin && !pin.button.hidden ? pin.button : canvas).focus({ preventScroll: true }));
}
function reset() {
  if (high === 'failed') high = 'idle';
  element('previous-view').hidden = true;
  navigate(OVERVIEW);
}
function adjust(dx = 0, dy = 0, factor = 1, x?: number, y?: number) {
  if (ready) navigate(move(camera, width, height, dx, dy, factor, x, y));
}
element('reset').addEventListener('click', reset);
element('zoom-in').addEventListener('click', () => adjust(0, 0, 1.5));
element('zoom-out').addEventListener('click', () => adjust(0, 0, 1 / 1.5));
element('pins').addEventListener('click', () => { pins = !pins; navigate(camera); });
element('moon-ref').addEventListener('click', () => setMoonRef(!moonRefActive));
element('moon-close').addEventListener('click', () => setMoonRef(false));
element('compare').addEventListener('click', () => select('dust'));
element('ruler').addEventListener('click', () => setRuler(!rulerActive));
element('ruler-close').addEventListener('click', () => setRuler(false));
element('ruler-clear').addEventListener('click', () => { rulerA = null; rulerB = null; syncRulerHud(); requestRender(); });
document.querySelectorAll<HTMLButtonElement>('[data-ruler-preset]').forEach((btn) => {
  btn.addEventListener('click', () => {
    if (btn.dataset.rulerPreset === 'cores') {
      rulerA = [LANDMARKS.core.x, LANDMARKS.core.y];
      rulerB = [LANDMARKS.companion.x, LANDMARKS.companion.y];
    } else {
      // M51a spiral disk extent across major arms
      rulerA = [0.065, 0.56];
      rulerB = [0.715, 0.42];
    }
    syncRulerHud();
    requestRender();
  });
});
const fly = element('fly');
async function openExplorer(restoreFlight?: WhirlpoolFlightShare) {
  if (!ready || flight || fly.hasAttribute('aria-busy')) return;
  fly.setAttribute('aria-busy', 'true');
  notice('正在准备三维探索…');
  // If the observer starts doing something else while the guide is being
  // fetched, don't open a late modal over their new selection.
  const pending = new AbortController();
  const cancel = () => { pending.abort(); element('notice').hidden = true; };
  document.addEventListener('pointerdown', cancel, { signal: pending.signal });
  document.addEventListener('keydown', cancel, { signal: pending.signal });
  try {
    const { createFlight, loadGuide } = await import('./flight');
    if (pending.signal.aborted) return;
    const guide = await loadGuide();
    try {
      if (pending.signal.aborted || document.querySelector('dialog[open], :popover-open')) return;
      element('notice').hidden = true;
      flight = createFlight(guide, error => {
        flight = undefined;
        if (error) notice('当前设备无法运行三维探索，已返回实拍。');
      }, {
        initial: restoreFlight,
        onShare: async (flightState) => {
          const link = observationURL(location.origin, { ...state(), flight: flightState });
          if (await copyObservationLink(link)) notice('三维探索观测链接已复制');
        },
      });
    } finally { guide.close(); }
  } catch {
    if (!pending.signal.aborted) notice('三维探索暂不可用，可继续查看实拍或重试。');
  } finally {
    pending.abort();
    fly.removeAttribute('aria-busy');
  }
}
fly.addEventListener('click', () => void openExplorer());
element('info').addEventListener('click', () => sources.showModal());
element('close-info').addEventListener('click', () => sources.close());
element('previous-view').addEventListener('click', () => {
  navigate(previousView);
  element('previous-view').hidden = true;
  canvas.focus({ preventScroll: true });
});
element('close-brief').addEventListener('click', closeBrief);
for (const button of document.querySelectorAll('[data-share]')) {
  button.addEventListener('click', async () => {
    if (await copyObservationLink(observationURL(location.origin, state()))) notice('观测链接已复制');
  });
}

const pointers = new Map<number, { x: number; y: number; downX: number; downY: number; moved: boolean }>();
canvas.addEventListener('pointerdown', event => {
  if (!ready || event.button !== 0 || pointers.size === 2) return;
  canvas.setPointerCapture(event.pointerId);
  pointers.set(event.pointerId, { x: event.clientX, y: event.clientY, downX: event.clientX, downY: event.clientY, moved: false });
});
canvas.addEventListener('pointermove', event => {
  const previous = pointers.get(event.pointerId);
  if (!previous) return;
  const x = event.clientX, y = event.clientY;
  const moved = previous.moved || Math.hypot(x - previous.downX, y - previous.downY) > 6;
  const other = [...pointers.values()].find(point => point !== previous);
  if (other) {
    const before = Math.hypot(previous.x - other.x, previous.y - other.y);
    const after = Math.hypot(x - other.x, y - other.y);
    if (before > 5 && after > 5) adjust((x - previous.x) / 2, (y - previous.y) / 2,
      after / before, (previous.x + other.x) / 2, (previous.y + other.y) / 2);
  } else if (moved) adjust(x - previous.x, y - previous.y);
  pointers.set(event.pointerId, { ...previous, x, y, moved });
});
canvas.addEventListener('pointerup', event => {
  const rec = pointers.get(event.pointerId);
  pointers.delete(event.pointerId);
  if (rec && !rec.moved && rulerActive && ready && pointers.size === 0) {
    const rect = canvas.getBoundingClientRect();
    const box = frame(camera, width, height);
    const u = (event.clientX - rect.left - box.x) / box.w;
    const v = (event.clientY - rect.top - box.y) / box.h;
    if (u >= 0 && u <= 1 && v >= 0 && v <= 1) {
      if (!rulerA || rulerB) { rulerA = [u, v]; rulerB = null; }
      else { rulerB = [u, v]; }
      syncRulerHud();
      requestRender();
    }
  }
});
for (const name of ['pointercancel', 'lostpointercapture'] as const) {
  canvas.addEventListener(name, event => { pointers.delete(event.pointerId); });
}
canvas.addEventListener('wheel', event => {
  event.preventDefault();
  adjust(0, 0, Math.exp(-Math.max(-240, Math.min(240, event.deltaY)) * .002), event.clientX, event.clientY);
}, { passive: false });
document.addEventListener('keydown', event => {
  if (event.altKey || event.ctrlKey || event.metaKey || document.querySelector('dialog[open], :popover-open')) return;
  switch (event.key) {
    case 'Escape': if (rulerActive) setRuler(false); else if (moonRefActive) setMoonRef(false); else if (!brief.hidden) closeBrief(); else reset(); break;
    case 'm': case 'M': setRuler(!rulerActive); break;
    case 'l': case 'L': setMoonRef(!moonRefActive); break;
    case 'r': case 'R': reset(); break;
    case '+': case '=': adjust(0, 0, 1.5); break;
    case '-': adjust(0, 0, 1 / 1.5); break;
    case 'ArrowUp': adjust(0, 50); break;
    case 'ArrowDown': adjust(0, -50); break;
    case 'ArrowLeft': adjust(50); break;
    case 'ArrowRight': adjust(-50); break;
    default: return;
  }
  event.preventDefault();
});

async function start() {
  image.src = '/whirlpool-galaxy/overview-preview.webp';
  try {
    await image.decode();
  } catch {
    loader.hideImmediate();
    element('fatal').hidden = false;
    return;
  }
  if (landmark === 'dust') pair.open();
  else if (landmark) showBrief(landmark);
  resize();
  ready = true;
  draw();
  document.documentElement.dataset.sceneReady = 'true';
  loader.finish();
  if (shared?.warning) notice(shared.warning);
  rememberScene(id, state);
  if (direct) void openExplorer(initialFlight);
}
window.addEventListener('resize', resize);
document.addEventListener('visibilitychange', requestRender);
element('retry-preview').addEventListener('click', () => location.reload());
if (import.meta.hot) import.meta.hot.dispose(() => { flight?.close(); loader.dispose(); detachNavigation(); });
void start();
