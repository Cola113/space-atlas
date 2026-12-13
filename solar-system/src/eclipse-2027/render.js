import { boundaries, clamp, orthographic, samples } from './model.js';

const lineColor = { north: '#8ee3ff', center: '#ffdc86', south: '#f8a9ad' };
const overviewPath = '/solar-system/textures/2k_earth_daymap.jpg';
const detailPath = '/solar-system/textures/optimized/earth_daymap-4096.webp';

// Reuse the atlas maps. No new WebGL context or tile/forecast service.
export async function readTexture(signal, detail = false) {
  const image = new Image();
  if (signal.aborted) return null;
  const cancel = () => image.removeAttribute('src');
  signal.addEventListener('abort', cancel, {once:true});
  image.src = detail ? detailPath : overviewPath;
  try { await image.decode(); }
  finally { signal.removeEventListener('abort', cancel); }
  if (signal.aborted) return null;
  const sheet = document.createElement('canvas');
  const w = sheet.width = image.naturalWidth, h = sheet.height = image.naturalHeight;
  const ctx = sheet.getContext('2d', {willReadFrequently:true});
  ctx.drawImage(image, 0, 0);
  const pixels = ctx.getImageData(0, 0, w, h);
  sheet.width = sheet.height = 0;
  return pixels;
}

function channel(pixels, offset, right, below, tx, ty) {
  const a = pixels[offset] * (1 - tx) + pixels[offset + right] * tx;
  const b = pixels[offset + below] * (1 - tx) + pixels[offset + below + right] * tx;
  return a * (1 - ty) + b * ty;
}

// Reproject only when the view or texture changes, never per time step. A
// smaller cache is used during touch navigation. The rim vignette separates
// map and sky; it is not a day/night terminator or a computed shadow.
function renderEarth(cache, view, width, height, texture, scale) {
  const w = cache.width = Math.round(width * scale), h = cache.height = Math.round(height * scale);
  const ctx = cache.getContext('2d');
  const { invert, project, cx, cy, radius } = orthographic(view, w, h);
  const image = ctx.createImageData(w, h), pixels = image.data, p = {};
  const input = texture?.data, sw = texture?.width, sh = texture?.height;
  const x0 = Math.max(0, Math.floor(cx - radius)), x1 = Math.min(w, cx + radius);
  const y0 = Math.max(0, Math.floor(cy - radius)), y1 = Math.min(h, cy + radius);
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      if (!invert(x + .5, y + .5, p)) continue;
      const i = (y * w + x) * 4;
      const light = .42 + .39 * Math.sqrt(p.depth);
      const rim = (1 - p.depth) ** 5;
      let r = 15, g = 48, b = 85;
      if (input) {
        const u = clamp((p.lon + 180) / 360 * sw - .5, 0, sw - 1);
        const v = clamp((90 - p.lat) / 180 * sh - .5, 0, sh - 1);
        const col = Math.floor(u), row = Math.floor(v);
        const offset = (row * sw + col) * 4;
        const right = col + 1 === sw ? 0 : 4;
        const below = row + 1 === sh ? 0 : sw * 4;
        r = channel(input, offset, right, below, u - col, v - row);
        g = channel(input, offset + 1, right, below, u - col, v - row);
        b = channel(input, offset + 2, right, below, u - col, v - row);
      }
      pixels[i] = r * light + 24 * rim;
      pixels[i + 1] = g * light + 12 + 108 * rim;
      pixels[i + 2] = b * light + 24 + 165 * rim;
      pixels[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  ctx.beginPath();
  function grid(point, fresh) {
    if (!point) return true;
    if (fresh) ctx.moveTo(point.x, point.y);
    else ctx.lineTo(point.x, point.y);
    return false;
  }
  for (let lat = -80; lat <= 80; lat += 20) {
    let fresh = true;
    for (let lon = -180; lon <= 180; lon += 2) fresh = grid(project({lat, lon}), fresh);
  }
  for (let lon = -180; lon < 180; lon += 20) {
    let fresh = true;
    for (let lat = -90; lat <= 90; lat += 2) fresh = grid(project({lat, lon}), fresh);
  }
  ctx.strokeStyle = input ? '#a7e6ff35' : '#a7e6ff66';
  ctx.lineWidth = .7 * scale;
  ctx.stroke();
}

function stroke(ctx, points, color, width) {
  ctx.beginPath();
  let previous = false;
  for (const point of points) {
    if (point) {
      if (previous) ctx.lineTo(point.x, point.y);
      else ctx.moveTo(point.x, point.y);
    }
    previous = Boolean(point);
  }
  ctx.lineWidth = width;
  ctx.strokeStyle = color;
  ctx.stroke();
}

function dot(ctx, point, color, radius, selected = false) {
  if (!point) return;
  ctx.beginPath();
  ctx.arc(point.x, point.y, radius, 0, 2 * Math.PI);
  ctx.fillStyle = color;
  ctx.strokeStyle = '#08121d';
  ctx.lineWidth = 1.5;
  ctx.fill();
  ctx.stroke();
  if (!selected) return;
  ctx.beginPath();
  ctx.arc(point.x, point.y, radius + 4, 0, 2 * Math.PI);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

// A fixed crop centred on the selected GSFC sample. These three small maps
// reuse the decoded overview and projection, never a second texture request.
export function drawRegion(canvas, index, texture) {
  const view = { ...samples[index].center, zoom: 3 };
  renderEarth(canvas, view, 96, 48, texture, 2);
  const ctx = canvas.getContext('2d');
  const { project } = orthographic(view, canvas.width, canvas.height);
  const points = samples.map(sample => project(sample.center));
  stroke(ctx, points, '#121721cc', 6);
  stroke(ctx, points, lineColor.center, 3);
  dot(ctx, points[index], lineColor.center, 7, true);
}

function hourLabel(ctx, point, time, width, height, below) {
  if (!point || point.x < 0 || point.x > width || point.y < 0 || point.y > height) return;
  const x = clamp(point.x, 32, width - 32);
  const y = clamp(point.y + (below ? 24 : -24), 12, height - 12);
  stroke(ctx, [point, { x, y }], '#cfeaff99', 1);
  ctx.fillStyle = '#071220ee';
  ctx.beginPath();
  ctx.roundRect(x - 25, y - 10, 50, 20, 5);
  ctx.fill();
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#e6f2ff';
  ctx.font = '12px Consolas, monospace';
  ctx.fillText(time, x, y);
}

function renderTrack(ctx, projection, view, index, focus, width, height) {
  const lines = {};
  for (const name of boundaries) lines[name] = samples.map(sample => projection.project(sample[name]));
  ctx.lineCap = ctx.lineJoin = 'round';
  // Do not use a polygon to bridge an occulted segment or the missing
  // northern sample. The central line independently extends to 11:48.
  ctx.fillStyle = '#f8c87259';
  ctx.beginPath();
  for (let i = 1; i < samples.length; i++) {
    const quad = [lines.north[i-1], lines.north[i], lines.south[i], lines.south[i-1]];
    if (quad.some(p => !p)) continue;
    ctx.moveTo(quad[0].x, quad[0].y);
    for (const p of quad.slice(1)) ctx.lineTo(p.x, p.y);
    ctx.closePath();
  }
  ctx.fill();
  const expanded = view.zoom > 1.8;
  for (const name of ['north','south']) {
    stroke(ctx, lines[name], '#070c1e88', expanded ? 3 : 2);
    stroke(ctx, lines[name], lineColor[name], expanded ? 1.4 : .85);
  }
  stroke(ctx, lines.center, '#141318bf', 3.8);
  ctx.setLineDash([4, 3]);
  stroke(ctx, lines.center, '#fff7cc', 1.6);
  ctx.setLineDash([]);
  stroke(ctx, lines.center.slice(0, index + 1), lineColor.center, 2.2);
  if (!expanded) {
    hourLabel(ctx, lines.center[0], samples[0].time, width, height, false);
    hourLabel(ctx, lines.center.at(-1), samples.at(-1).time, width, height, true);
  }
  if (expanded) {
    stroke(ctx, boundaries.map(name => lines[name][index]), '#f5f8ffb0', 1.2);
    for (const name of boundaries) {
      if (name !== focus) dot(ctx, lines[name][index], lineColor[name], 4);
    }
  }
  const cursor = lines[focus][index];
  dot(ctx, cursor, lineColor[focus], 5.5, true);
  if (expanded && cursor && cursor.x > 32 && cursor.x < width - 32 && cursor.y > 40 && cursor.y < height - 40) {
    const text = { north: '北界', center: '中心线', south: '南界' }[focus];
    const x = cursor.x, y = cursor.y + (focus === 'south' ? 28 : -28);
    ctx.fillStyle = '#08131eef';
    ctx.beginPath();
    ctx.roundRect(x - 26, y - 10, 52, 20, 5);
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '12px sans-serif';
    ctx.fillStyle = lineColor[focus];
    ctx.fillText(text, x, y);
  }
}

// In the ground view the small gold pin stays at the observer. Only the
// shadow moves, interpolating the available centre points by UT. Fuzzy rim
// and the dark footprint are exaggerated for legibility, not local limits.
function groundTrack(ctx, projection, index, position) {
  const { project, cx, cy, radius } = projection;
  const route = samples.map(row => project(row.center));
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, 2*Math.PI);
  ctx.clip();
  stroke(ctx, route, '#0f1d35a1', 4);
  stroke(ctx, route, '#ffd693ca', 1.8);
  if (position >= 0 && position <= samples.length - 1) {
    const i = Math.floor(position), p = route[i], q = route[Math.ceil(position)];
    if (p && q) {
      const x = p.x + (q.x - p.x)*(position-i), y = p.y + (q.y - p.y)*(position-i);
      const r = Math.max(18, radius*.23);
      const shadow = ctx.createRadialGradient(x,y,0,x,y,r);
      for (const [at, color] of [[0,'#030516'],[.17,'#070b1af5'],[.45,'#08132daa'],[1,'#10142b00']])
        shadow.addColorStop(at,color);
      ctx.fillStyle = shadow;
      ctx.fillRect(x-r,y-r,2*r,2*r);
    }
  }
  ctx.restore();
  const point = route[index];
  if (!point) return;
  ctx.beginPath();
  ctx.arc(point.x, point.y, 7, 0, 2*Math.PI);
  ctx.strokeStyle = '#08101eba';
  ctx.lineWidth = 4.5;
  ctx.stroke();
  ctx.strokeStyle = '#ffd78e';
  ctx.lineWidth = 2.3;
  ctx.stroke();
}

export function globeRenderer(canvas) {
  const cache = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  let key = '', texture = null;
  return {
    setTexture(pixels) { texture = pixels; key = ''; },
    draw({ view, index, focus, moving, localTrack }) {
      const {clientWidth: width, clientHeight: height} = canvas;
      if (!width || !height) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.round(width * dpr), h = Math.round(height * dpr);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      const raster = Math.min(moving ? .85 : dpr, (moving ? 360 : 780) / Math.max(width, height));
      const next = [width, height, view.lat, view.lon, view.zoom, raster].join();
      if (key !== next) {
        renderEarth(cache, view, width, height, texture, raster);
        key = next;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      const projection = orthographic(view, width, height);
      const { cx, cy, radius } = projection;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, 2 * Math.PI);
      ctx.fillStyle = '#163257';
      ctx.shadowColor = '#58a6ff88';
      ctx.shadowBlur = view.zoom < 2 ? 18 : 0;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.drawImage(cache, 0, 0, width, height);
      ctx.lineWidth = .85;
      ctx.strokeStyle = '#91d3ffbe';
      ctx.stroke();
      if (localTrack == null) renderTrack(ctx, projection, view, index, focus, width, height);
      else groundTrack(ctx, projection, index, localTrack);
    },
    dispose() {
      texture = null;
      cache.width = cache.height = canvas.width = canvas.height = 0;
    },
  };
}
