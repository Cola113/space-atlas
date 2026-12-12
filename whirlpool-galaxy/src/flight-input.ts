import { clamp, navigate, orbit, type Pose, type ScreenPoint } from './flight-view';

type Controls = {
  enabled: () => boolean;
  current: () => Pose;
  apply: (pose: Pose) => void;
  reset: () => void;
};

const midpoint = (a: ScreenPoint, b: ScreenPoint) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const span = (a: ScreenPoint, b: ScreenPoint) => Math.max(8, Math.hypot(a.x - b.x, a.y - b.y));

export function bindCamera(canvas: HTMLCanvasElement, controls: Controls, signal: AbortSignal) {
  const contacts = new Map<number, ScreenPoint>();
  let panning = false;
  const clear = () => contacts.clear();
  const point = (event: MouseEvent) => {
    const box = canvas.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  };
  const center = () => ({ x: canvas.clientWidth / 2, y: canvas.clientHeight / 2 });
  const move = (from: ScreenPoint, to: ScreenPoint, scale = 1) => {
    controls.apply(navigate(controls.current(), canvas.clientWidth, canvas.clientHeight, from, to, scale));
  };
  const zoom = (scale: number, at = center()) => move(at, at, scale);
  const turn = (dx: number, dy: number) => controls.apply(orbit(controls.current(), dx, dy, canvas.clientHeight));

  // Cancel native fling recognition on the manipulation surface only.
  // Otherwise Chromium may consume the first toolbar tap after a swipe.
  canvas.addEventListener('touchstart', event => {
    if (event.cancelable) event.preventDefault();
  }, { signal, passive: false });
  canvas.addEventListener('contextmenu', event => event.preventDefault(), { signal });
  canvas.addEventListener('pointerdown', event => {
    if (!controls.enabled() || contacts.size >= 2 || ![0, 2].includes(event.button)) return;
    if (!contacts.size) panning = event.button === 2 || event.shiftKey;
    canvas.setPointerCapture(event.pointerId);
    canvas.focus({ preventScroll: true });
    contacts.set(event.pointerId, point(event));
  }, { signal });
  canvas.addEventListener('pointermove', event => {
    const previous = contacts.get(event.pointerId);
    if (!previous || !controls.enabled()) return;
    const next = point(event);
    if (previous.x === next.x && previous.y === next.y) return;
    const other = [...contacts.values()].find(v => v !== previous);
    if (other) {
      move(midpoint(previous, other), midpoint(next, other), span(previous, other) / span(next, other));
    } else if (panning || event.shiftKey) {
      move(previous, next);
    } else {
      turn(next.x - previous.x, next.y - previous.y);
    }
    // Keep the surviving finger current so lifting its partner never jumps.
    contacts.set(event.pointerId, next);
  }, { signal });
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
    canvas.addEventListener(name, event => contacts.delete(event.pointerId), { signal });
  }
  canvas.addEventListener('wheel', event => {
    event.preventDefault();
    if (!controls.enabled()) return;
    const unit = event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? canvas.clientHeight
      : event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : 1;
    const delta = event.deltaY * unit * (event.ctrlKey ? .008 : .0019);
    zoom(Math.exp(clamp(delta, -.9, .9)), point(event));
  }, { signal, passive: false });
  canvas.addEventListener('dblclick', event => {
    if (controls.enabled() && event.button === 0) zoom(.55, point(event));
  }, { signal });
  canvas.addEventListener('keydown', event => {
    if (!controls.enabled() || event.altKey || event.ctrlKey || event.metaKey) return;
    const arrow = (x: number, y: number) => {
      const c = center();
      if (event.shiftKey) move(c, { x: c.x + 36 * x, y: c.y + 36 * y });
      else turn(x * 18, y * 18);
    };
    switch (event.key) {
      case 'ArrowLeft': arrow(-1, 0); break;
      case 'ArrowRight': arrow(1, 0); break;
      case 'ArrowUp': arrow(0, -1); break;
      case 'ArrowDown': arrow(0, 1); break;
      case '+': case '=': zoom(.8); break;
      case '-': case '_': zoom(1.25); break;
      case 'Home': case 'r': case 'R': controls.reset(); break;
      default: return;
    }
    event.preventDefault();
  }, { signal });
  window.addEventListener('blur', clear, { signal });
  window.addEventListener('resize', clear, { signal });
  document.addEventListener('visibilitychange', clear, { signal });
  return { clear, zoom };
}
