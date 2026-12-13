import { clamp, defaultView, orthographic, pickSample, samples, toRad } from './model.js';
import { globeRenderer, readTexture } from './render.js';

const wrap = longitude => ((longitude + 180) % 360 + 360) % 360 - 180;
const zoomMin = 1, zoomMax = 12;

// Pointer, keyboard and toolbar navigation share one view. A drag releases
// follow; scrubbing in close-up follows the chosen boundary, not the camera.
export function attachGlobe({ canvas, events, onSelect, onNavigate, status, controls, onOverview }) {
  const renderer = globeRenderer(canvas), pointers = new Map();
  let view = defaultView(), index = 0, focus = 'center', following = false;
  let pending = 0, settled = 0, dragged = false, moving = false, mapReady = false;
  let detailRequested = false, detailReady = false, localTrack = null;
  function enhance() {
    if (detailRequested || !mapReady || view.zoom < 3 || (navigator.deviceMemory ?? 4) < 4) return;
    detailRequested = true;
    readTexture(events.signal, true).then(texture => {
      if (!texture || events.signal.aborted) return;
      renderer.setTexture(texture);
      detailReady = true;
      schedule();
    }).catch(() => { /* The existing day map remains usable offline. */ });
  }
  const projection = () => orthographic(view, canvas.clientWidth, canvas.clientHeight);
  function schedule() {
    if (pending || events.signal.aborted) return;
    pending = requestAnimationFrame(() => {
      pending = 0;
      if (!moving) enhance();
      renderer.draw({ view, index, focus, moving, localTrack });
      controls.querySelector('[data-scale]').textContent = Number(view.zoom.toFixed(1)) + '×';
      controls.querySelector('[data-zoom="in"]').disabled = view.zoom >= zoomMax;
      controls.querySelector('[data-zoom="out"]').disabled = view.zoom <= zoomMin;
    });
  }
  function duringGesture() {
    moving = true;
    clearTimeout(settled);
    settled = setTimeout(() => { moving = false; schedule(); }, 130);
    schedule();
  }
  const resize = new ResizeObserver(schedule);
  resize.observe(canvas);
  readTexture(events.signal).then(pixels => {
    if (!pixels || events.signal.aborted) return;
    renderer.setTexture(pixels);
    mapReady = true;
    status.hidden = true;
    schedule();
    onOverview?.(pixels);
  }).catch(() => {
    if (!events.signal.aborted) status.textContent = '底图未载入，改用经纬网';
  });

  function update(nextIndex, boundary, inspect = false) {
    index = nextIndex;
    focus = boundary;
    const point = samples[index][focus];
    const p = projection().project(point);
    const outside = !p || p.x < 10 || p.y < 10 || p.x > canvas.clientWidth - 10 || p.y > canvas.clientHeight - 10;
    if (inspect) {
      view.zoom = Math.max(7, view.zoom);
      following = true;
    }
    if (following || outside) Object.assign(view, point);
    schedule();
  }
  function reset() {
    view = defaultView();
    following = false;
    schedule();
  }
  function zoom(scale, at) {
    const anchor = at && projection().invert(at.x, at.y);
    const zoom = clamp(view.zoom * scale, zoomMin, zoomMax);
    if (zoom === view.zoom) return;
    view.zoom = zoom;
    if (anchor) {
      const next = projection().invert(at.x, at.y);
      if (next) {
        view.lon = wrap(view.lon + anchor.lon - next.lon);
        view.lat = clamp(view.lat + anchor.lat - next.lat, -85, 85);
        following = false;
      }
    } else if (!at && scale > 1) {
      // The + button always brings the selected coordinate into close-up.
      Object.assign(view, samples[index][focus]);
      following = true;
    }
    if (zoom === 1) reset();
    duringGesture();
  }

  controls.addEventListener('click', event => {
    const action = event.target.closest('[data-zoom]')?.dataset.zoom;
    if (!action) return;
    onNavigate();
    if (action === 'reset') reset();
    else zoom(action === 'in' ? 1.7 : 1 / 1.7);
  }, events);
  const relative = event => {
    const box = canvas.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  };
  canvas.addEventListener('wheel', event => {
    event.preventDefault();
    onNavigate();
    zoom(Math.exp(clamp(-event.deltaY / 420, -.55, .55)), relative(event));
  }, { ...events, passive: false });
  canvas.addEventListener('pointerdown', event => {
    if (event.button !== 0 || pointers.size >= 2) return;
    onNavigate();
    canvas.setPointerCapture(event.pointerId);
    if (!pointers.size) dragged = false;
    pointers.set(event.pointerId, relative(event));
    if (pointers.size > 1) dragged = true;
  }, events);
  canvas.addEventListener('pointermove', event => {
    const old = pointers.get(event.pointerId);
    if (!old) return;
    const next = relative(event);
    const dx = next.x - old.x, dy = next.y - old.y;
    if (!dragged && Math.hypot(dx,dy) < 4) return;
    dragged = true;
    pointers.set(event.pointerId, next);
    if (pointers.size === 2) {
      const other = [...pointers.values()].find(point => point !== next);
      const before = Math.hypot(old.x - other.x, old.y - other.y);
      const after = Math.hypot(next.x - other.x, next.y - other.y);
      if (before > 4 && after > 4) zoom(after / before, { x: (next.x + other.x)/2, y: (next.y + other.y)/2 });
      return;
    }
    following = false;
    const degrees = 1 / (projection().radius * toRad);
    view.lat = clamp(view.lat + dy * degrees, -85, 85);
    view.lon = wrap(view.lon - dx * degrees / Math.max(.2, Math.cos(view.lat * toRad)));
    duringGesture();
  }, events);
  canvas.addEventListener('pointerup', event => {
    if (!pointers.delete(event.pointerId) || dragged) return;
    const p = relative(event);
    const hit = pickSample(projection(), p.x, p.y, event.pointerType === 'touch' ? 25 : 15);
    if (hit) onSelect(hit.index, view.zoom > 1.8 ? hit.boundary : 'center');
  }, events);
  for (const event of ['lostpointercapture', 'pointercancel']) {
    canvas.addEventListener(event, e => pointers.delete(e.pointerId), events);
  }
  canvas.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (!['ArrowLeft', 'ArrowRight', '+', '=', '-', 'Home'].includes(event.key)) return;
    event.preventDefault();
    onNavigate();
    if (event.key === 'ArrowLeft') onSelect(index - 1, focus);
    else if (event.key === 'ArrowRight') onSelect(index + 1, focus);
    else if (event.key === 'Home') reset();
    else zoom(event.key === '-' ? 1/1.7 : 1.7);
  }, events);
  events.signal.addEventListener('abort', () => {
    cancelAnimationFrame(pending);
    clearTimeout(settled);
    pointers.clear();
    resize.disconnect();
    renderer.dispose();
  }, { once: true });
  return {
    update, reset,
    setTrack(position) { localTrack = position; schedule(); },
    snapshot: () => ({ ...view, mapReady, detailRequested, detailReady, following, selected: projection().project(samples[index][focus]) }),
  };
}
