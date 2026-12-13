// Close views of the same J2000 states used by the full instrument. The
// existing sphere thumbnails are handles, not discs at real angular size.
import { surface, path, line, arrow, circle, shine, label } from './graphics.js';

const blue = '#90d8ff', orange = '#ffb47a';
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export function loadGlobes(view) {
  return Object.fromEntries(['earth', 'mars', 'sun'].map(name => {
    const image = new Image();
    image.addEventListener('load', view.update, { signal: view.signal, once: true });
    image.src = '/solar-system/textures/thumbnails/' + name + '.webp';
    return [name, image];
  }));
}

function body(ctx, image, { x, y }, radius, color, sun = false) {
  shine(ctx, x, y, radius * (sun ? 3.5 : 2.35), color + (sun ? '96' : '55'));
  if (image.complete && image.naturalWidth) {
    // Account for the transparent margin around each thumbnail.
    const s = radius * (sun ? 1.56 : 1.29);
    ctx.drawImage(image, x - s, y - s, 2 * s, 2 * s);
  } else {
    const light = ctx.createRadialGradient(x - .37 * radius, y - .37 * radius, 0, x, y, radius);
    light.addColorStop(0, '#fff2dd'); light.addColorStop(.56, color);
    light.addColorStop(1, sun ? '#f98628' : '#181d33');
    circle(ctx, x, y, radius, light);
  }
  if (sun) {
    ctx.save(); ctx.globalCompositeOperation = 'screen';
    shine(ctx, x, y, radius * 1.32, '#ffc660e0');
    ctx.restore();
  } else circle(ctx, x, y, radius, color + '6b', 1);
}

function caption(ctx, name, color, x, y, size, align) {
  ctx.save(); ctx.shadowColor = '#01030f'; ctx.shadowBlur = 5;
  label(ctx, name, x, y, color, size, align);
  ctx.restore();
}

function wake(ctx, points, day, color, radius, limit = 0) {
  const head = points[day];
  // Place the arrow behind the current disc on its real recent track.
  let start = day, arrowAt = -1;
  for (; start > limit; --start) {
    const span = Math.hypot(head.x - points[start].x, head.y - points[start].y);
    if (span > radius * 1.64 && arrowAt < 0) arrowAt = start;
    if (span > radius * 4.1 || day - start >= 60) break;
  }
  if (start === day) return;
  const tail = ctx.createLinearGradient(points[start].x, points[start].y, head.x, head.y);
  tail.addColorStop(0, color + '00'); tail.addColorStop(.72, color); tail.addColorStop(1, color);
  ctx.save(); ctx.shadowColor = color + 'aa'; ctx.shadowBlur = 8;
  path(ctx, points.slice(start, day + 1), tail, clamp(.13 * radius, 2, 4));
  if (arrowAt > 0) arrow(ctx, points[arrowAt - 1], points[arrowAt], color, clamp(radius * .31, 4, 8));
  ctx.restore();
}

function sight(ctx, earth, mars, radius) {
  const dx = mars.x - earth.x, dy = mars.y - earth.y;
  const d = Math.hypot(dx, dy);
  ctx.save(); ctx.translate(earth.x, earth.y); ctx.rotate(Math.atan2(dy, dx));
  const fade = ctx.createLinearGradient(0, 0, d * 1.56, 0);
  fade.addColorStop(0, '#fff5da22'); fade.addColorStop(.5, '#fff3b956');
  fade.addColorStop(1, '#fff5da00');
  ctx.fillStyle = fade; ctx.beginPath(); ctx.moveTo(0, 0);
  ctx.lineTo(d * 1.56, -radius * 1.6); ctx.lineTo(d * 1.56, radius * 1.6); ctx.fill();
  line(ctx, 0, 0, d, 0, '#fff6c99a', 1.4);
  ctx.restore();
}

export function orbitalRace(canvas, model, index, globes) {
  const { ctx, w, h } = surface(canvas);
  const small = h < 280 || w < 340;
  // Frame the arc swept by both planets during the selected months.
  // A fixed origin and one scale throughout; no anisotropic stretching.
  const scale = Math.max(1, Math.min(w / 3.31, (h - (small ? 53 : 76)) / 2.63));
  const cx = w * .5, cy = h * .5 + scale * .56;
  const alignment = model.opposition.earth;
  const rotation = Math.atan2(alignment.y, alignment.x) - Math.PI / 2;
  const c = Math.cos(rotation), s = Math.sin(rotation);
  const project = p => ({ x: cx + (c * p.x + s * p.y) * scale, y: cy - (c * p.y - s * p.x) * scale });
  const earths = model.days.map(day => project(day.earth));
  const marses = model.days.map(day => project(day.mars));
  const earth = earths[index], mars = marses[index];
  const r = clamp(scale * .213, 8, 44);
  const space = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(1, w, h) * .76);
  space.addColorStop(0, '#492c1d'); space.addColorStop(.48, '#101927'); space.addColorStop(1, '#050914');
  ctx.fillStyle = space; ctx.fillRect(0, 0, w, h);
  path(ctx, model.earthOrbit.map(project), blue + '57', 1.7);
  path(ctx, model.marsOrbit.map(project), orange + '52', 1.7);
  wake(ctx, earths, index, blue, r);
  wake(ctx, marses, index, orange, r * .82);
  sight(ctx, earth, mars, r * .82);
  body(ctx, globes.sun, { x: cx, y: cy }, r * 1.47, '#ffad52', true);
  for (const [point, image, radius, name, ink] of [
    [earth, globes.earth, r, '地球', blue],
    [mars, globes.mars, r * .82, '火星', orange],
  ]) {
    body(ctx, image, point, radius, ink);
    const left = point.x > cx - .64 * scale;
    const y = point.y + (left ? 0 : radius * .5);
    caption(ctx, name, ink, point.x + (radius + 6) * (left ? -1 : 1), y,
      small ? 12 : clamp(r * .63, 14, 20), left ? 'right' : 'left');
  }
  return { earths, marses, radius: r };
}

function guideStar(ctx, x, y, size, color) {
  shine(ctx, x, y, size * 2.1, color + '60');
  for (const length of [size, -size]) {
    line(ctx, x, y, x + length, y, color + 'ae', .85);
    line(ctx, x, y, x, y + length, color + 'ae', .85);
  }
  circle(ctx, x, y, size * .21, '#fffcec');
}

// Preserve the actual projected trail through both stationary dates.
// Dots are seven UTC days apart. The recent wake above is only for orbits.
function skyTrail(ctx, points, index, first, last, radius) {
  const weight = clamp(radius * .09, 1.6, 2.6);
  for (const [start, stop, color] of [[0, first, blue], [first, last, orange], [last, index, blue]]) {
    const end = Math.min(stop, index);
    if (end <= start) break;
    path(ctx, points.slice(start, end + 1), color + 'c7', weight);
    for (let i = Math.ceil(start / 7) * 7; i < end; i += 7) {
      circle(ctx, points[i].x, points[i].y, weight * 1.13, color);
    }
    const mid = Math.round((start + end) / 2);
    const p = points[mid];
    if (mid > start && Math.hypot(p.x - points[end].x, p.y - points[end].y) > radius + 7)
      arrow(ctx, points[mid - 1], p, color, weight * 2.6);
    if (end === first || end === last) {
      const {x, y} = points[end];
      circle(ctx, x, y, weight * 2.4, '#111722');
      circle(ctx, x, y, weight * 2.4, '#fff8ed', 1.5);
    }
  }
}

// Keep field stars still when stepping through the dates. The same two
// HYG stars serve as visual landmarks in the simple and detailed views.
export function earthView(canvas, model, index, globes, stars, starNames) {
  const { ctx, w, h } = surface(canvas);
  const small = h < 280 || w < 340;
  const scale = Math.min(w / 43, h / 19);
  const project = s => ({ x: w * .5 - scale * (s.lon - 115.7), y: h * .58 - scale * (s.lat - 2.25) });
  const points = model.days.map(project), current = points[index];
  const r = clamp(Math.min(w * .034, h * .068), 8, 30);
  const night = ctx.createRadialGradient(w * .5, h * 1.12, 0, w * .5, h * 1.12, Math.max(1, h, w * .84) * 1.2);
  night.addColorStop(0, '#122b43'); night.addColorStop(.38, '#0a1625'); night.addColorStop(1, '#02050e');
  ctx.fillStyle = night; ctx.fillRect(0, 0, w, h);
  for (const star of stars) {
    const { x, y } = project(star);
    if (x < 0 || x > w || y < 0 || y > h) continue;
    if (starNames.has(star.id)) {
      guideStar(ctx, x, y, small ? 7 : 11, star.id === 36744 ? '#c4ddff' : '#ffe3bd');
      if (y > 22) {
        caption(ctx, starNames.get(star.id), '#d8e5f5', x + (small ? 11 : 15), y - 5, small ? 11 : 13, 'left');
      }
    } else {
      const rgb = star.colour.map(c => Math.round(c * 255)).join(' ');
      const radius = .66 + 1.48 * Math.pow(star.brightness, .62);
      if (star.brightness > .08) shine(ctx, x, y, 7 * radius, `rgb(${rgb} / ${star.brightness * .6})`);
      circle(ctx, x, y, radius, `rgb(${rgb} / ${Math.min(1, .62 + star.brightness)})`);
    }
  }
  const first = Math.round(model.first.day), last = Math.round(model.last.day);
  skyTrail(ctx, points, index, first, last, r);
  body(ctx, globes.mars, current, r, orange);
  return { points, radius: r };
}

// A preset is a short, forward-only replay of real UTC dates, not an
// interpolated flight. Drag, keyboard navigation and play take over at once.
export function passControl(view, dialog, stops) {
  let raf = 0, destination;
  const play = dialog.querySelector('.sl-play');
  const icon = play.querySelector('path'), playGlyph = icon.getAttribute('d');
  function cancel(finish = false) {
    if (destination === undefined) return;
    if (finish) view.seek(destination);
    destination = undefined;
    play.setAttribute('aria-label', '播放');
    icon.setAttribute('d', playGlyph);
    cancelAnimationFrame(raf);
    view.update();
  }
  function go(day) {
    cancel();
    const from = view.selected >= day ? (stops.filter(t => t < day).pop() || 0) : view.selected;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || day - from < 2) return view.seek(day);
    const start = performance.now(), duration = Math.min(3700, (day - from) * 24);
    destination = day;
    view.seek(from);
    play.setAttribute('aria-label', '暂停');
    icon.setAttribute('d', 'M6 5H10V19H6ZM14 5H18V19H14Z');
    function step(now) {
      const t = Math.min(1, Math.max(0, (now - start) / duration));
      const next = Math.round(from + t * (day - from));
      if (next !== view.selected) view.seek(next);
      if (next === day) cancel();
      else raf = requestAnimationFrame(step);
    }
    raf = requestAnimationFrame(step);
  }
  play.addEventListener('click', e => {
    if (destination === undefined) return;
    e.stopImmediatePropagation();
    cancel();
  }, true);
  dialog.querySelector('.sl-info').addEventListener('click', () => cancel(), true);
  dialog.addEventListener('keydown', e => { if (['ArrowLeft', 'ArrowRight'].includes(e.key)) cancel(); }, true);
  document.addEventListener('visibilitychange', () => { if (document.hidden) cancel(); }, { signal: view.signal });
  view.signal.addEventListener('abort', () => cancelAnimationFrame(raf), { once: true });
  return { go, cancel, get target() { return destination; } };
}
