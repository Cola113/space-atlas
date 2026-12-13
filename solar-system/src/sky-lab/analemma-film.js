import { circle, shine, surface } from './graphics.js';

// The photographed sky is a fixed-camera time stack, NOT a connected
// polyline. Keep sky coordinates independent of the illustrative landscape.
const total = 668;
export const prints = 64;
export const exposureDay = frame => Math.round(frame * total / prints);
const clamp = v => Math.max(0, Math.min(1, v));
const palette = {
  earth: {
    day: ['#020d1a', '#0a2d50', '#245785', '#86a8bc', '#ffe4b8'],
    dusk: ['#030b1b', '#142941', '#76534c', '#e99756', '#ffdb90'],
    night: ['#020717', '#101632', '#2a2850', '#58425f', '#a06760'],
  },
  mars: {
    day: ['#1c1417', '#542f23', '#a05c39', '#d59462', '#ffdea9'],
    dusk: ['#231620', '#793932', '#bd6446', '#d28f6e', '#d5bca0'],
    night: ['#0d0b18', '#231829', '#352034', '#6a3d3f', '#925140'],
  },
};

// Reusable procedural high cloud wisps and dust; no random frame-to-frame
// changes, even when comparing different days of the same composite.
function wisps(mars) {
  const plate = document.createElement('canvas');
  plate.width = 768; plate.height = 328;
  const c = plate.getContext('2d');
  const img = c.createImageData(plate.width, plate.height);
  let seed = mars ? 23 : 79;
  const noise = Float32Array.from({ length: 256 * 256 }, () =>
    ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296));
  const n = (i, j) => noise[(i & 255) + ((j & 255) << 8)];
  const smooth = f => f * f * (3 - 2 * f);
  function field(x, y) {
    const i = Math.floor(x), j = Math.floor(y), a = smooth(x - i), b = smooth(y - j);
    return (n(i, j) * (1 - a) + n(i + 1, j) * a) * (1 - b)
      + (n(i, j + 1) * (1 - a) + n(i + 1, j + 1) * a) * b;
  }
  for (let j = 0; j < plate.height; j++) for (let i = 0; i < plate.width; i++) {
    const x = i / plate.width, y = j / plate.height;
    let k = x * 3 + 6;
    let v = Math.pow(y, 2.2) * 17 + 5 * (x - .58) ** 2 + field(x * 3, y * 6);
    let mix = 0, amount = .55;
    for (let octave = 0; octave < 5; octave++) {
      mix += amount * field(k, v); amount *= .5;
      k *= 2.07; v *= 2.11;
    }
    const ix = (j * plate.width + i) * 4;
    img.data[ix] = 255; img.data[ix + 1] = mars ? 204 : 246; img.data[ix + 2] = mars ? 144 : 240;
    img.data[ix + 3] = clamp((mix - .53) * 4) ** 2 * Math.sin(y * Math.PI) * (mars ? 23 : 48);
  }
  c.putImageData(img, 0, 0);
  return plate;
}

function expose(ctx, p, size, current, blue) {
  const { x, y } = p;
  const aura = blue ? '#9ad8ff' : '#ffd779';
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  if (current) {
    shine(ctx, x, y, size * 7, aura + '60');
    shine(ctx, x, y, size * 3.3, aura + 'a9');
    shine(ctx, x, y, size * 14, aura + '24');
  } else {
    shine(ctx, x, y, size * 2.6, aura + '95');
  }
  ctx.restore();
  const disc = ctx.createRadialGradient(x, y, 0, x, y, size);
  disc.addColorStop(0, current ? '#fff' : '#fff7db');
  disc.addColorStop(.8, current ? '#fffcf2' : '#ffe6a5');
  disc.addColorStop(1, blue ? '#bce8ff' : '#ffc466');
  circle(ctx, x, y, size, disc);
}

export function makeFilm(panel, id, view) {
  const canvas = panel.querySelector('canvas');
  const mars = id === 'mars';
  // Only keep a strip of each 4K panorama for this fixed field of view.
  // Terrain and clouds underlay the calculated sky. Neither clips the Sun.
  const strips = {};
  const sources = mars ? [['mars-4k', .218, .41, .37]]
    : [['earth-cloud-sea', .14, .479, .4], ['earth', .555, .489, .33]];
  let pending = sources.length;
  for (const [name, u, v, span] of sources) {
    const image = new Image();
    const finish = () => {
      if (image.naturalWidth) {
        const strip = document.createElement('canvas');
        const w = strip.width = Math.round(image.naturalWidth * span);
        const h = strip.height = Math.round(image.naturalHeight * (1-v));
        strip.getContext('2d').drawImage(image, image.naturalWidth*u, image.naturalHeight-h, w,h, 0,0,w,h);
        strips[name] = strip;
      }
      if (!--pending) panel.dataset.landscape = Object.keys(strips).length === sources.length ? 'ready' : 'fallback';
      view.update();
    };
    image.decoding = 'async';
    image.addEventListener('load', finish, { once:true, signal:view.signal });
    image.addEventListener('error', finish, { once:true, signal:view.signal });
    image.src = '/surface/' + name + '.webp';
  }
  const haze = wisps(mars);

  return function paint({ minutes, samples, horizon, visible }, index, progress) {
    const { ctx, w, h } = surface(canvas);
    const cx = w * .5;
    const low = horizon < .46;
    const cy = h * (low ? .65 : .408);
    const scale = Math.min(w * .84, h * (low ? .94 : .68));
    const ground = cy + horizon * scale;
    const sky = low ? Math.max(.42 * h, Math.min(.78 * h, ground)) : .76 * h;
    const points = samples.map(s => s.above ? { x: cx + scale * s.x, y: cy + scale * s.y } : null);
    const point = points[index], current = samples[index];
    const colors = palette[id][!visible ? 'night' : low ? 'dusk' : 'day'];
    const gradient = ctx.createLinearGradient(0, 0, 0, sky + .04 * h);
    [.0, .33, .65, .88, 1].forEach((at, i) => gradient.addColorStop(at, colors[i]));
    ctx.fillStyle = gradient; ctx.fillRect(0, 0, w, h);
    ctx.drawImage(haze, 0, 0, w, sky);
    if (point) {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      shine(ctx, point.x, point.y, h * .58, mars && low ? '#8cd7ffab' : low ? '#ffa65caa' : '#ffedbd4e');
      ctx.restore();
    }
    for (const [name] of sources) {
      const strip = strips[name];
      if (!strip) continue;
      const clouds = name === 'earth-cloud-sea';
      const extent = Math.min((h - sky) * strip.width / w * (clouds ? 2.1 : 1), strip.height);
      if (clouds) ctx.globalAlpha = low ? .49 : .85;
      ctx.drawImage(strip, 0,0,strip.width,extent, 0,sky,w,h-sky);
      ctx.globalAlpha = 1;
    }
    const shade = ctx.createLinearGradient(0, sky, 0, h);
    shade.addColorStop(0, colors[4] + '2a');
    shade.addColorStop(.35, low ? '#14102387' : '#12122036');
    shade.addColorStop(1, low ? '#070817e8' : '#080b18ac');
    ctx.fillStyle = shade; ctx.fillRect(0, sky, w, h - sky);
    const vignette = ctx.createRadialGradient(cx, h * .44, h * .22, cx, h * .44, Math.hypot(w, h) * .55);
    vignette.addColorStop(0, '#110c2400'); vignette.addColorStop(1, '#02081479');
    ctx.fillStyle = vignette; ctx.fillRect(0, 0, w, h);

    ctx.save();
    // Only completed exposures appear; backwards scrubbing unprints them.
    // No below-horizon approximations or bridge over missing seasons.
    const size = Math.max(1.55, Math.min(5.2, scale * .0095));
    // Clip the halo rather than visibly cutting an enlarged sun in midair.
    // Visibility itself always follows the centre in the ephemeris.
    ctx.beginPath(); ctx.rect(0, 0, w, Math.max(0, ground + 2 * size)); ctx.clip();
    const stamped = Math.floor((progress + .49) * prints / total);
    for (let k = 0; k <= stamped; k++) {
      const day = Math.round(exposureDay(k) / total * (samples.length - 1));
      const recorded = points[day];
      if (recorded && day < index) expose(ctx, recorded, size, false, mars && low);
    }
    if (point) expose(ctx, point, size * 1.95, true, mars && low);
    ctx.restore();
    panel.dataset.frame = String(stamped);
    const phase = minutes === 720 ? '正午' : minutes === 360 ? '清晨' : minutes === 1080 ? '傍晚' : '固定钟点';
    const summary = progress === total && minutes === 720 ? (mars ? '水滴形' : '8 字形')
      : '第 ' + (index+1) + (mars ? ' 个火星日' : ' 天');
    panel.querySelector('.sl-s-day').textContent = point ? phase + ' · ' + summary
      : minutes < 720 ? '还没日出' : '太阳落山了';
    return { points, index, ground, point, current, scale };
  };
}
