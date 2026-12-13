// The foreground is a diagram, not a view from an observer. Project the
// atlas's own maps once on load/resize. The two radio paths share a clock,
// NOT a pixel scale. No physical distances are derived from this artwork.
const tau = 2 * Math.PI;
const clamp = t => Math.max(0, Math.min(1, t));
const maps = {
  earth: '/solar-system/textures/2k_earth_daymap.jpg',
  lights: '/solar-system/textures/earth_night_2016.jpg',
  clouds: '/solar-system/textures/previews/earth-clouds.webp',
  mars: '/solar-system/textures/previews/mars.webp',
  moon: '/solar-system/textures/2k_moon.jpg',
  sky: '/solar-system/sky/milky-way-2k.webp',
};

async function decode(src, signal) {
  const image = new Image();
  const abort = () => image.removeAttribute('src');
  signal.addEventListener('abort', abort, { once: true });
  try {
    image.src = src;
    await image.decode();
    if (signal.aborted) return null;
    if (src === maps.sky) return image;
    const tile = document.createElement('canvas');
    const w = tile.width = Math.min(2048, image.naturalWidth);
    const h = tile.height = w / 2;
    const ctx = tile.getContext('2d', { willReadFrequently:true });
    ctx.drawImage(image, 0, 0, w, h);
    const pixels = ctx.getImageData(0, 0, w, h);
    tile.width = tile.height = 0;
    return pixels;
  } catch {
    // Missing textures must not block the clock or interactions.
    return null;
  } finally { signal.removeEventListener('abort', abort); }
}

function glow(ctx, x, y, size, color) {
  const fade = ctx.createRadialGradient(x, y, 0, x, y, size);
  fade.addColorStop(0, color); fade.addColorStop(1, 'transparent');
  ctx.fillStyle = fade;
  ctx.fillRect(x - size, y - size, 2 * size, 2 * size);
}

function sky(ctx, w, h, map) {
  ctx.fillStyle = '#040815';
  ctx.fillRect(0, 0, w, h);
  glow(ctx, w * .16, h * .43, w * .62, '#1835568c');
  glow(ctx, w * .85, h * .29, w * .46, '#53233763');
  if (map) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.globalAlpha = .27;
    ctx.translate(w * .53, h * .37);
    ctx.rotate(-.44);
    const size = Math.max(w, h) * 1.65;
    ctx.drawImage(map, -size, -size / 2, size * 2, size);
    ctx.restore();
  }
  // Stable decorative star field, not a star chart.
  let seed = 3112;
  const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const count = Math.max(170, Math.round(w * h / 670));
  for (let i = 0; i < count; i++) {
    const x = next() * w, y = next() * h, power = next() ** 4;
    ctx.globalAlpha = .2 + .78 * power;
    if (power > .91) glow(ctx, x, y, 6, '#9acfff70');
    ctx.fillStyle = i % 5 === 0 ? '#ffe6bf' : '#e0f4ff';
    ctx.beginPath(); ctx.arc(x, y, .37 + .84 * power, 0, tau); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// Bilinear filtering matters on the horizon: a small crop of Earth covers
// the full viewport. Wrap longitude but clamp at the poles.
function sample({width, height, data}, u, v, channel = 0) {
  const x = u * width - .5;
  const y = Math.min(height - 1, Math.max(0, v * height - .5));
  const i = Math.floor(x), j = Math.floor(y);
  const dx = x - i, dy = y - j;
  const row = j * width * 4 + channel;
  const a = row + (i < 0 ? width - 1 : i) * 4;
  const b = row + (i + 1 === width ? 0 : i + 1) * 4;
  const next = j + 1 === height ? 0 : width * 4;
  return (data[a] * (1 - dx) + data[b] * dx) * (1 - dy)
    + (data[a + next] * (1 - dx) + data[b + next] * dx) * dy;
}

// Map a fixed illustrative hemisphere, not an additional ephemeris. Only
// the part of the Earth above the edge of the viewport needs a raster.
function sphere(ctx, id, maps, { x, y, r }, scale) {
  const earth = id === 'earth', moon = id === 'moon';
  const map = maps[id], clouds = maps.clouds, lights = maps.lights;
  const left = Math.max(0, Math.floor((x - r) * scale));
  const top = Math.max(0, Math.floor((y - r) * scale));
  const width = Math.min(ctx.canvas.width, Math.ceil((x + r) * scale)) - left;
  const height = Math.min(ctx.canvas.height, Math.ceil((y + r) * scale)) - top;
  const tile = document.createElement('canvas');
  tile.width = width; tile.height = height;
  const layer = tile.getContext('2d');
  const image = layer.createImageData(width, height), rgba = image.data;
  const tilt = earth ? -.69 : moon ? .035 : -.125;
  const sin = Math.sin(tilt), cos = Math.cos(tilt);
  const offset = .5 + (earth ? 114 : moon ? 0 : -67) / 360;
  const fallback = earth ? [16, 70, 129] : moon ? [181, 184, 189] : [215, 113, 66];
  for (let py = 0; py < height; py++) {
    const ny = (y - (py + top + .5) / scale) / r;
    for (let px = 0; px < width; px++) {
      const nx = ((px + left + .5) / scale - x) / r;
      const square = 1 - nx * nx - ny * ny;
      if (square <= 0) continue;
      const z = Math.sqrt(square);
      const u = (1 + offset + Math.atan2(nx, z * cos - ny * sin) / tau) % 1;
      const v = .5 - Math.asin(Math.max(-1, Math.min(1, ny * cos + z * sin))) / Math.PI;
      let red = map ? sample(map, u, v) : fallback[0];
      let green = map ? sample(map, u, v, 1) : fallback[1];
      let blue = map ? sample(map, u, v, 2) : fallback[2];
      if (earth) {
        const day = clamp(.62 - nx * 1.32 - z * .98);
        const vapour = clouds ? sample(clouds, u, v) / 255 : 0;
        const night = lights ? sample(lights, u, v) * (1 - day) : 0;
        const light = .14 + 1.19 * day, air = (1 - z) ** 6;
        const haze = (16 + 165 * day) * vapour;
        red = red * light + night * 2.15 + haze + air * 66;
        green = green * light + night * 1.36 + haze + air * 154 + 12;
        blue = blue * light + night * .58 + haze + air * 247 + 35;
      } else {
        const facing = nx * (moon ? -.72 : -.63) + .45 * ny + z * .61;
        const sunlight = .108 + 1.15 * Math.sqrt(clamp(facing + .045));
        const air = moon ? 0 : (1 - z) ** 4 * clamp(.4 + facing);
        red = red * sunlight + (moon ? 4 : 10) + 108 * air;
        green = green * sunlight + 8 + 62 * air;
        blue = blue * sunlight + (moon ? 16 : 10) + 32 * air;
      }
      const i = (py * width + px) * 4;
      rgba[i] = red; rgba[i + 1] = green; rgba[i + 2] = blue;
      rgba[i + 3] = 255 * clamp(square * r * scale * .5);
    }
  }
  layer.putImageData(image, 0, 0);
  ctx.drawImage(tile, left / scale, top / scale, width / scale, height / scale);
  tile.width = tile.height = 0;
}

export function layout(width, height) {
  const slim = width < height * .97;
  const above = slim && height >= 385;
  const ground = height * (slim ? .735 : .718);
  const r = Math.max(width, Math.min(height * 1.33, width * 2.1));
  const size = Math.min(width * .163, height * .166);
  const dish = Math.min(width * .285, height * .258);
  return {
    above,
    earth: {x: width / 2, y: ground + r, r},
    station: {x: width / 2, y: ground + dish * .055, dish},
    moon: {x: width * (slim ? .245 : .205), y: above ? Math.max(78 + size * .82, height * .29) : height * .337, r: size * .82},
    mars: {x: width * (slim ? .755 : .795), y: above ? Math.max(78 + size, height * .27) : height * .319, r: size},
  };
}

export function backdrop(canvas, signal, onLayout) {
  const ctx = canvas.getContext('2d');
  const textures = {};
  let queued = 0, lastProjection;
  function redraw() {
    queued = 0;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h || signal.aborted) return;
    const scale = Math.min(devicePixelRatio || 1, 2, 1800 / Math.max(w, h));
    const projection = [w, h, scale, Object.keys(textures).length].join(':');
    if (projection === lastProjection) return;
    lastProjection = projection;
    canvas.width = Math.round(w * scale); canvas.height = Math.round(h * scale);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    const scene = layout(w, h);
    sky(ctx, w, h, textures.sky);
    for (const id of ['moon', 'mars']) {
      const { x, y, r } = scene[id];
      glow(ctx, x, y, r * 1.7, id === 'moon' ? '#97c9ff61' : '#ff672657');
      sphere(ctx, id, textures, scene[id], scale);
    }
    const { x, y, r } = scene.earth;
    const air = ctx.createRadialGradient(x, y, r, x, y, r + h * .19);
    air.addColorStop(0, '#cefbff'); air.addColorStop(.026, '#6adeff');
    air.addColorStop(.12, '#2395f59c'); air.addColorStop(.32, '#124eae53');
    air.addColorStop(1, '#1266d000'); ctx.fillStyle = air; ctx.fillRect(0, 0, w, h);
    sphere(ctx, 'earth', textures, scene.earth, scale);
    const ground = ctx.createLinearGradient(0, y - r, 0, h);
    ground.addColorStop(0, 'transparent'); ground.addColorStop(1, '#030c20a8');
    ctx.fillStyle = ground; ctx.fillRect(0, y - r, w, h);
    onLayout(scene);
    if (Object.keys(textures).length === Object.keys(maps).length) {
      canvas.parentElement.dataset.ready = 'true';
    }
  }
  function queue() {
    if (!queued && !signal.aborted) queued = requestAnimationFrame(redraw);
  }
  const observer = new ResizeObserver(queue);
  observer.observe(canvas);
  signal.addEventListener('abort', () => {
    observer.disconnect();
    cancelAnimationFrame(queued);
  }, {once:true});
  Promise.all(Object.entries(maps).map(async ([id, src]) => {
    textures[id] = await decode(src, signal);
  })).then(queue);
  redraw();
}
