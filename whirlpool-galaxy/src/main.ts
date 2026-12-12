import '../../platform/tokens.css';
import './style.css';
import { createElement, Share2, Orbit, CircleHelp, RotateCcw, Info, Minus, Plus, Scan, Crosshair, Columns2, X, ChevronsLeftRight } from 'lucide';
import { mountNavigation } from '../../platform/navigation';
import { mountSceneLoader } from '../../platform/loader';
import { readSession, rememberScene } from '../../platform/session';
import {
  copyObservationLink, observationURL, readObservationShare, WHIRLPOOL_MAX_ZOOM, WHIRLPOOL_PINS, type WhirlpoolShare,
} from '../../platform/share-state';
import { constrain, frame, move, LANDMARKS, OVERVIEW, type Camera, type Landmark } from './view';
import { comparison } from './comparison';

const id = 'whirlpool-galaxy';
const element = <T extends HTMLElement = HTMLElement>(name: string) => document.getElementById(name) as T;
const canvas = element<HTMLCanvasElement>('universe');
const context = canvas.getContext('2d', { alpha: false })!;
const brief = element('brief');
const sources = element<HTMLDialogElement>('sources');
const pair = comparison(() => { landmark = undefined; requestRender(); });
const icons = { flight: Orbit, help: CircleHelp, restart: RotateCcw, share: Share2, info: Info, minus: Minus, plus: Plus, reset: Scan, pins: Crosshair, compare: Columns2, close: X, drag: ChevronsLeftRight };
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
const direct = !shared && new URLSearchParams(location.search).get('explore') === '1';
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
let flight: ReturnType<typeof import('./flight').createFlight> | undefined;
const state = (): WhirlpoolShare => ({ kind: id, camera: { ...camera }, landmark, pins, split: pair.split });
Object.assign(window, { whirlpoolAtlas: { snapshot: () => ({
  ...state(), ready, frames, highResolution: high === 'ready', detailReady: pair.ready, flight: flight?.snapshot(),
}) } });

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

function draw() {
  raf = 0;
  if (!ready || document.hidden || !width || !height) return;
  const box = frame(camera, width, height);
  context.fillStyle = '#020508';
  context.fillRect(0, 0, width, height);
  context.drawImage(image, box.x, box.y, box.w, box.h);
  frames++;
  placePins(box);
  element('pins').setAttribute('aria-pressed', String(pins));
  element('zoom-value').textContent = camera.zoom.toFixed(1) + '×';
  element<HTMLButtonElement>('zoom-out').disabled = camera.zoom <= 1;
  element<HTMLButtonElement>('zoom-in').disabled = camera.zoom >= WHIRLPOOL_MAX_ZOOM;
  element('caption').hidden = camera.zoom > 1 || !brief.hidden;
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
  navigate(previousView);
  requestAnimationFrame(() => (pin && !pin.button.hidden ? pin.button : canvas).focus({ preventScroll: true }));
}
function reset() {
  if (high === 'failed') high = 'idle';
  navigate(OVERVIEW);
}
function adjust(dx = 0, dy = 0, factor = 1, x?: number, y?: number) {
  if (ready) navigate(move(camera, width, height, dx, dy, factor, x, y));
}
element('reset').addEventListener('click', reset);
element('zoom-in').addEventListener('click', () => adjust(0, 0, 1.5));
element('zoom-out').addEventListener('click', () => adjust(0, 0, 1 / 1.5));
element('pins').addEventListener('click', () => { pins = !pins; navigate(camera); });
element('compare').addEventListener('click', () => select('dust'));
const fly = element('fly');
async function openExplorer() {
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
      });
    } finally { guide.close(); }
  } catch {
    if (!pending.signal.aborted) notice('三维探索暂不可用，可继续查看实拍或重试。');
  } finally {
    pending.abort();
    fly.removeAttribute('aria-busy');
  }
}
fly.addEventListener('click', openExplorer);
element('info').addEventListener('click', () => sources.showModal());
element('close-info').addEventListener('click', () => sources.close());
element('close-brief').addEventListener('click', closeBrief);
for (const button of document.querySelectorAll('[data-share]')) {
  button.addEventListener('click', async () => {
    if (await copyObservationLink(observationURL(location.origin, state()))) notice('观测链接已复制');
  });
}

const pointers = new Map<number, { x: number; y: number }>();
canvas.addEventListener('pointerdown', event => {
  if (!ready || event.button !== 0 || pointers.size === 2) return;
  canvas.setPointerCapture(event.pointerId);
  pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
});
canvas.addEventListener('pointermove', event => {
  const previous = pointers.get(event.pointerId);
  if (!previous) return;
  const x = event.clientX, y = event.clientY;
  const other = [...pointers.values()].find(point => point !== previous);
  if (other) {
    const before = Math.hypot(previous.x - other.x, previous.y - other.y);
    const after = Math.hypot(x - other.x, y - other.y);
    if (before > 5 && after > 5) adjust((x - previous.x) / 2, (y - previous.y) / 2,
      after / before, (previous.x + other.x) / 2, (previous.y + other.y) / 2);
  } else adjust(x - previous.x, y - previous.y);
  pointers.set(event.pointerId, { x, y });
});
for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
  canvas.addEventListener(name, event => { pointers.delete(event.pointerId); });
}
canvas.addEventListener('wheel', event => {
  event.preventDefault();
  adjust(0, 0, Math.exp(-Math.max(-240, Math.min(240, event.deltaY)) * .002), event.clientX, event.clientY);
}, { passive: false });
document.addEventListener('keydown', event => {
  if (event.altKey || event.ctrlKey || event.metaKey || document.querySelector('dialog[open], :popover-open')) return;
  switch (event.key) {
    case 'Escape': if (!brief.hidden) closeBrief(); else reset(); break;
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
  if (direct) void openExplorer();
}
window.addEventListener('resize', resize);
document.addEventListener('visibilitychange', requestRender);
element('retry-preview').addEventListener('click', () => location.reload());
if (import.meta.hot) import.meta.hot.dispose(() => { flight?.close(); loader.dispose(); detachNavigation(); });
void start();
