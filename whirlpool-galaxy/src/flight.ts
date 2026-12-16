import { createElement, Pause, Play, RotateCcw } from 'lucide';
import { createRenderer, type Guide } from './flight-renderer';
import { stepDifferential, tracerPair } from './flight-motion';
import { basis, differentialPose, FAR, focusPose, NEAR, project, type Focus, type Pose } from './flight-view';
import { bindCamera } from './flight-input';
import type { WhirlpoolFlightShare } from '../../platform/share-state';
import './flight.css';

export { loadGuide } from './flight-renderer';

type Screen = { x: number; y: number };
type Tracers = { inner: Screen; outer: Screen };

// These are annotations in front of the image, not luminous objects in the
// volume. Reproject the model coordinates with the same lens as the stars.
function trace(canvas: HTMLCanvasElement, view: ReturnType<typeof basis>, progress: number): Tracers {
  const context = canvas.getContext('2d')!;
  const width = canvas.clientWidth, height = canvas.clientHeight;
  const dpr = Math.min(devicePixelRatio, 2, Math.sqrt(1800000 / (width * height)));
  const w = Math.round(width * dpr), h = Math.round(height * dpr);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  context.setTransform(w / width, 0, 0, h / height, 0, 0);
  context.clearRect(0, 0, width, height);

  function draw(name: keyof Tracers, label: string, color: string) {
    const at = (phase: number) => {
      const orbit = tracerPair(phase)[name];
      const point = project(view, [orbit.x * 2, 0, orbit.z * 2]);
      return { x: point.x * width, y: point.y * height };
    };
    const start = at(0), end = at(progress);
    context.save();
    context.strokeStyle = context.fillStyle = color;
    context.lineWidth = 1;
    context.beginPath();
    const center = project(view, [0, 0, 0]);
    context.moveTo(center.x * width, center.y * height);
    context.lineTo(start.x, start.y);
    context.setLineDash([3, 5]);
    context.globalAlpha = .52;
    context.stroke();
    for (const t of [1, progress]) {
      context.beginPath();
      for (let i = 0; i <= 24; i++) {
        const point = at(t * i / 24);
        context.lineTo(point.x, point.y);
      }
      if (t === progress) { context.setLineDash([]); context.lineWidth = 2; context.globalAlpha = 1; }
      context.stroke();
    }
    context.shadowBlur = 12;
    context.shadowColor = color;
    context.beginPath(); context.arc(end.x, end.y, 5, 0, 2 * Math.PI); context.fill();
    context.shadowBlur = 0;
    context.beginPath(); context.arc(end.x, end.y, 9, 0, 2 * Math.PI); context.stroke();
    context.font = '600 13px sans-serif';
    context.lineWidth = 4;
    context.strokeStyle = '#020508cc';
    context.strokeText(label, end.x + 15, end.y + 4);
    context.fillText(label, end.x + 15, end.y + 4);
    context.restore();
    return end;
  }
  return { outer: draw('outer', '外圈', '#94efff'), inner: draw('inner', '内圈', '#ffe7ac') };
}

export function createFlight(
  guide: Guide,
  onClose: (error: boolean) => void,
  options?: { initial?: WhirlpoolFlightShare; onShare?: (flight: WhirlpoolFlightShare) => void },
) {
  const item = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById('flight' + id) as T;
  const dialog = item<HTMLDialogElement>('');
  const canvas = item<HTMLCanvasElement>('-canvas');
  const overlay = item<HTMLCanvasElement>('-tracers');
  const range = item<HTMLInputElement>('-progress');
  const play = item<HTMLButtonElement>('-play');
  const hint = item('-hint'), help = item('-help');
  const mode = item('-mode'), guidePanel = item('-guide');
  const presets = Array.from(dialog.querySelectorAll<HTMLButtonElement>('[data-focus]'));
  const controller = new AbortController();
  const { signal } = controller;
  const renderer = createRenderer(canvas, guide);
  const aspect = () => canvas.clientWidth / canvas.clientHeight || innerWidth / innerHeight;
  let focus: Focus | null = options?.initial ? null : 'overview';
  let camera: Pose = options?.initial
    ? {
        azimuth: options.initial.azimuth,
        elevation: options.initial.elevation,
        distance: Math.max(NEAR, Math.min(FAR, options.initial.distance)),
        target: [options.initial.target[0], 0, options.initial.target[1]],
      }
    : focusPose('overview', aspect());
  let differential = Boolean(options?.initial?.differential), phase = options?.initial?.phase ?? 0, playing = false, dirty = true;
  let tracers: Tracers | undefined;
  let raf = 0, previous = 0, cost = 0, samples = 0, timing = 0, hintTimer = 0;
  const pose = () => differential ? differentialPose : camera;

  function close(error = false) {
    if (signal.aborted) return;
    controller.abort();
    cancelAnimationFrame(raf);
    cancelAnimationFrame(timing);
    clearTimeout(hintTimer);
    renderer.dispose();
    dialog.close();
    onClose(error);
  }

  function showGuide(visible: boolean) {
    guidePanel.hidden = !visible;
    help.setAttribute('aria-expanded', String(visible));
  }

  function hush() {
    clearTimeout(hintTimer);
    if (!differential) hint.hidden = true;
    showGuide(false);
  }

  function setPlaying(active: boolean) {
    playing = active;
    previous = 0;
    play.title = active ? '暂停' : phase === 1 ? '重播' : '播放';
    play.setAttribute('aria-label', play.title);
    const symbol = createElement(active ? Pause : phase === 1 ? RotateCcw : Play);
    symbol.setAttribute('aria-hidden', 'true');
    play.replaceChildren(symbol);
    request(false);
  }

  function labels() {
    overlay.hidden = item('-demo').hidden = !differential;
    help.hidden = item('-explore').hidden = differential;
    dialog.classList.toggle('is-differential', differential);
    item('-title').textContent = differential ? '差速示意 · 结构冻结' : '涡状星系';
    mode.querySelector('span')!.textContent = differential ? '返回探索' : '差速';
    mode.setAttribute('aria-label', differential ? '返回自由探索' : '差速示意');
    mode.title = mode.getAttribute('aria-label')!;
    canvas.tabIndex = differential ? -1 : 0;
    canvas.setAttribute('aria-label', differential ? '固定镜头，背景冻结，仅标记移动。'
      : '自由探索。拖动旋转，按住 Shift 拖动平移，滚轮缩放；亦可使用方向键和加减键。');
    hint.textContent = differential ? '两点线速度相同，内圈转角更大。模型时间，非实测轨道。'
      : matchMedia('(pointer: coarse)').matches ? '单指旋转 · 双指平移或缩放' : '拖动旋转 · 滚轮缩放 · 右键平移';
  }

  function request(redraw = true) {
    dirty ||= redraw;
    if (!raf && !document.hidden && !signal.aborted) raf = requestAnimationFrame(frame);
  }

  // Time only the next presentation interval after an actual draw. Pauses
  // between user gestures are not slow frames and must not trigger fallback.
  function observeCost(now: number) {
    timing = requestAnimationFrame(next => {
      if (document.hidden || signal.aborted || next <= now) return;
      cost += next - now;
      if (++samples < 16) return;
      const average = cost / samples;
      cost = samples = 0;
      if (average > 40 && renderer.quality > 0) renderer.lower();
      else if (average > 95) close(true);
    });
  }

  function frame(now: number) {
    raf = 0;
    if (!dialog.open || document.hidden) return;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    const view = basis(pose(), w / h, differential, h);
    try {
      if (dirty) {
        renderer.render(view, w, h);
        dirty = false;
        observeCost(now);
      }
      if (differential) {
        if (playing && previous) phase = stepDifferential(phase, (now - previous) / 1000);
        if (playing && phase === 1) setPlaying(false);
        previous = playing ? now : 0;
        tracers = trace(overlay, view, phase);
        const percent = Math.round(phase * 100) + '%';
        range.value = String(Math.round(phase * 1000));
        range.setAttribute('aria-valuetext', percent);
        item('-value').textContent = percent;
        if (playing) request(false);
      } else {
        const zoom = focusPose('overview', w / h).distance / camera.distance;
        item('-zoom').textContent = zoom.toFixed(1) + '×';
        item<HTMLButtonElement>('-in').disabled = camera.distance <= NEAR;
        item<HTMLButtonElement>('-out').disabled = camera.distance >= FAR;
        for (const button of presets) button.setAttribute('aria-pressed', String(focus === button.dataset.focus));
      }
    } catch { close(true); }
  }

  function changeCamera(next: Pose, name: Focus | null = null) {
    hush();
    focus = name;
    camera = next;
    request();
  }

  function select(name: Focus) {
    controls.clear();
    changeCamera(focusPose(name, aspect()), name);
  }

  const controls = bindCamera(canvas, {
    current: () => camera,
    enabled: () => !differential,
    apply: next => changeCamera(next),
    reset: () => select('overview'),
  }, signal);

  dialog.addEventListener('pointerdown', event => {
    if (!help.contains(event.target as Node) && !guidePanel.contains(event.target as Node)) showGuide(false);
  }, { signal });
  help.addEventListener('click', () => {
    const open = guidePanel.hidden;
    hush();
    showGuide(open);
  }, { signal });
  for (const button of presets) {
    button.addEventListener('click', () => select(button.dataset.focus as Focus), { signal });
  }
  item('-in').addEventListener('click', () => controls.zoom(.75), { signal });
  item('-out').addEventListener('click', () => controls.zoom(1 / .75), { signal });
  item('-share')?.addEventListener('click', () => {
    const active = pose();
    options?.onShare?.({
      azimuth: active.azimuth,
      elevation: active.elevation,
      distance: active.distance,
      target: [active.target[0], active.target[2]],
      ...(differential ? { differential: true, phase } : {}),
    });
  }, { signal });
  item('-exit').addEventListener('click', () => close(), { signal });
  dialog.addEventListener('close', () => { if (!dialog.open) close(); }, { signal });
  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    if (!guidePanel.hidden) { showGuide(false); help.focus(); }
    else if (differential) toggleDemo();
    else close();
  }, { signal });
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    close(true);
  }, { signal });

  function toggleDemo() {
    controls.clear();
    hush();
    differential = !differential;
    tracers = undefined;
    dirty = true;
    hint.hidden = !differential;
    labels();
    setPlaying(false);
  }

  mode.addEventListener('click', toggleDemo, { signal });
  play.addEventListener('click', () => {
    if (!playing && phase === 1) phase = 0;
    setPlaying(!playing);
  }, { signal });
  item('-rewind').addEventListener('click', () => { phase = 0; setPlaying(false); }, { signal });
  range.addEventListener('pointerdown', () => setPlaying(false), { signal });
  range.addEventListener('input', () => { phase = range.valueAsNumber / 1000; setPlaying(false); }, { signal });
  window.addEventListener('resize', () => {
    if (focus) camera = focusPose(focus, aspect());
    request();
  }, { signal });
  document.addEventListener('visibilitychange', () => {
    previous = 0;
    if (document.hidden) {
      cancelAnimationFrame(raf);
      cancelAnimationFrame(timing);
      raf = 0;
    } else request();
  }, { signal });

  const source = document.querySelector<HTMLAnchorElement>('.credit')!.cloneNode(true) as HTMLAnchorElement;
  source.removeAttribute('class');
  source.prepend('重建依据 · ');
  dialog.querySelector('.flight-reference')!.replaceChildren(source);
  labels();
  showGuide(false);
  hint.hidden = false;
  hintTimer = window.setTimeout(() => { hint.hidden = true; }, 5300);
  // Programmatic entry via a deep link should not leave a page-sized
  // focus ring in the image. Restore keyboard focus styling on first use.
  canvas.classList.toggle('initial-focus', document.activeElement === document.body);
  dialog.addEventListener('keydown', () => canvas.classList.remove('initial-focus'), { signal, once: true });
  dialog.showModal();
  request();
  return {
    close,
    snapshot: () => ({
      mode: differential ? 'differential' : 'explore', progress: phase, playing,
      pose: { ...pose(), target: [...pose().target] }, focus, frames: renderer.frames, quality: renderer.quality, tracers,
    }),
  };
}
