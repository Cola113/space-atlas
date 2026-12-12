import { createElement, Pause, Play, RotateCcw } from 'lucide';
import { createRenderer } from './flight-renderer';
import { stepDifferential, tracerPair } from './flight-motion';
import { basis, clamp, differentialPose, FLIGHT_SECONDS, flightPose, project, type Pose } from './flight-view';
import './flight.css';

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

export function createFlight(onClose: (error: boolean) => void) {
  const item = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById('flight' + id) as T;
  const dialog = item<HTMLDialogElement>('');
  const canvas = item<HTMLCanvasElement>('-canvas');
  const overlay = item<HTMLCanvasElement>('-tracers');
  const range = item<HTMLInputElement>('-progress');
  const play = item<HTMLButtonElement>('-play');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const controller = new AbortController();
  const { signal } = controller;
  const renderer = createRenderer(canvas);
  const pointers = new Map<number, Screen>();
  let flyby = 0, phase = 0, playing = !reduced.matches;
  let differential = false, dirty = true;
  let manual: Pose | undefined, tracers: Tracers | undefined;
  let raf = 0, previous = 0, cost = 0, samples = 0;
  const position = () => differential ? phase : flyby;
  const pose = () => differential ? differentialPose : manual ?? flightPose(flyby);

  function close(error = false) {
    if (signal.aborted) return;
    controller.abort();
    cancelAnimationFrame(raf);
    renderer.dispose();
    dialog.close();
    onClose(error);
  }

  function labels() {
    const restart = (!differential && !!manual) || position() === 1;
    play.title = playing ? '暂停' : restart ? '重播' : '播放';
    play.setAttribute('aria-label', play.title);
    const symbol = createElement(playing ? Pause : restart ? RotateCcw : Play);
    symbol.setAttribute('aria-hidden', 'true');
    play.replaceChildren(symbol);
    overlay.hidden = !differential;
    dialog.classList.toggle('is-differential', differential);
    item('-title').textContent = differential ? '差速示意 · 结构冻结' : '旋臂飞越';
    item('-mode').textContent = differential ? '返回飞越' : '差速示意';
    item('-hint').textContent = differential
      ? '两点线速度相同，内圈转角更大。模型时间，非实测轨道。'
      : manual ? '自由视角 · 拖动环视，重播回到飞越路线' : '拖动接管镜头 · 只重建一条旋臂';
    range.setAttribute('aria-label', differential ? '归一化模型时间' : '飞越进度');
    canvas.tabIndex = differential ? -1 : 0;
    canvas.setAttribute('aria-label', differential ? '固定镜头，星系结构冻结，两个示意点运动。'
      : '旋臂三维重建。拖动或方向键环视，滚轮或加减键缩放。');
  }

  function request(redraw = true) {
    dirty ||= redraw;
    if (!raf && !document.hidden && !signal.aborted) raf = requestAnimationFrame(frame);
  }

  function frame(now: number) {
    raf = 0;
    if (!dialog.open || document.hidden) return;
    if (playing && previous) {
      const elapsed = now - previous;
      if (differential) phase = stepDifferential(phase, elapsed / 1000);
      else {
        flyby = Math.min(1, flyby + elapsed / (1000 * FLIGHT_SECONDS));
        dirty = true;
        cost += elapsed;
        if (++samples >= 16) {
          if (cost / samples > 37) {
            if (renderer.quality > 0) renderer.lower();
            else if (cost / samples > 85) return close(true);
          }
          samples = cost = 0;
        }
      }
      if (position() >= 1) { playing = false; labels(); }
    }
    previous = playing ? now : 0;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    const view = basis(pose(), w / h, differential, h);
    try {
      if (dirty) renderer.render(view, w, h);
      dirty = false;
      tracers = differential ? trace(overlay, view, phase) : undefined;
    } catch { return close(true); }
    const percent = Math.round(100 * position()) + '%';
    range.value = String(Math.round(1000 * position()));
    range.setAttribute('aria-valuetext', percent);
    item('-value').textContent = percent;
    if (playing) request(false);
  }

  function change(next: boolean) {
    playing = next;
    previous = samples = cost = 0;
    labels();
    request(!differential);
  }
  function seek(progress: number) {
    if (differential) phase = progress;
    else { manual = undefined; flyby = progress; }
    change(false);
  }
  function orbit(dx: number, dy: number, zoom = 1) {
    if (differential) return;
    const current = pose(), takingOver = !manual;
    manual = {
      azimuth: current.azimuth - dx * .006,
      elevation: clamp(current.elevation + dy * .005, .064, 1.47),
      distance: clamp(current.distance * zoom, 3.6, 10),
    };
    if (playing || takingOver) change(false);
    else request();
  }

  canvas.addEventListener('pointerdown', event => {
    if (differential || event.button !== 0 || pointers.size >= 2) return;
    canvas.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    change(false);
  }, { signal });
  canvas.addEventListener('pointermove', event => {
    const p = pointers.get(event.pointerId);
    if (!p) return;
    const x = event.clientX, y = event.clientY;
    const other = [...pointers.values()].find(v => v !== p);
    if (other) {
      const before = Math.hypot(p.x - other.x, p.y - other.y);
      const after = Math.hypot(x - other.x, y - other.y);
      if (before > 4 && after > 4) orbit(0, 0, before / after);
    } else orbit(x - p.x, y - p.y);
    p.x = x; p.y = y;
  }, { signal });
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
    canvas.addEventListener(name, event => { pointers.delete(event.pointerId); }, { signal });
  }
  canvas.addEventListener('wheel', event => {
    event.preventDefault();
    orbit(0, 0, Math.exp(clamp(event.deltaY, -240, 240) * .002));
  }, { passive: false, signal });
  canvas.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    switch (event.key) {
      case 'ArrowLeft': orbit(-16, 0); break;
      case 'ArrowRight': orbit(16, 0); break;
      case 'ArrowUp': orbit(0, 16); break;
      case 'ArrowDown': orbit(0, -16); break;
      case '+': case '=': orbit(0, 0, .9); break;
      case '-': orbit(0, 0, 1.1); break;
      default: return;
    }
    event.preventDefault();
  }, { signal });

  item('-exit').addEventListener('click', () => close(), { signal });
  dialog.addEventListener('close', () => { if (!dialog.open) close(); }, { signal });
  dialog.addEventListener('cancel', event => { event.preventDefault(); close(); }, { signal });
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault(); // Permit a later retry once the device restores WebGL.
    close(true);
  }, { signal });
  play.addEventListener('click', () => {
    if (!playing && (position() >= 1 || !differential && manual)) seek(0);
    change(!playing);
  }, { signal });
  item('-reset').addEventListener('click', () => seek(0), { signal });
  item('-mode').addEventListener('click', () => {
    differential = !differential;
    pointers.clear();
    phase = 0;
    dirty = true;
    change(differential && !reduced.matches);
  }, { signal });
  range.addEventListener('pointerdown', () => change(false), { signal });
  range.addEventListener('input', () => seek(range.valueAsNumber / 1000), { signal });
  window.addEventListener('resize', () => request(), { signal });
  document.addEventListener('visibilitychange', () => {
    previous = 0;
    if (document.hidden) { cancelAnimationFrame(raf); raf = 0; }
    else request();
  }, { signal });
  reduced.addEventListener('change', () => { if (reduced.matches) change(false); }, { signal });

  const source = document.querySelector<HTMLAnchorElement>('.credit')!.cloneNode(true) as HTMLAnchorElement;
  source.removeAttribute('class');
  source.prepend('形态参考 · ');
  dialog.querySelector('.flight-reference')!.replaceChildren(source);
  labels();
  dialog.showModal();
  request();
  return {
    close,
    snapshot: () => ({
      mode: differential ? 'differential' : 'flyby', progress: position(), playing,
      pose: { ...pose() }, frames: renderer.frames, quality: renderer.quality, tracers,
    }),
  };
}
