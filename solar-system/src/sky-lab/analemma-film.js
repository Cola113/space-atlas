import { circle, shine, surface } from './graphics.js';

// The photographed sky is a fixed-camera time stack, NOT a connected
// polyline. Keep sky coordinates independent of the illustrative landscape.
const total = 668;
export const prints = 32;
export const exposureDay = frame => Math.round(frame * total / prints);
const clamp = v => Math.max(0, Math.min(1, v));
const palette = {
  earth: {
    day: ['#062353', '#1265b0', '#639fd7', '#b2d9ef', '#fff2d4'],
    dusk: ['#131737', '#573c76', '#bf6681', '#ffae70', '#ffdc9c'],
    night: ['#020717', '#101632', '#2a2850', '#58425f', '#a06760'],
  },
  mars: {
    day: ['#421f22', '#994631', '#c56d46', '#e9a26c', '#ffcea1'],
    dusk: ['#231620', '#793932', '#bd6446', '#d28f6e', '#d5bca0'],
    night: ['#0d0b18', '#231829', '#352034', '#6a3d3f', '#925140'],
  },
};

// Reusable procedural high cloud wisps and dust; no random frame-to-frame
// changes, even when comparing different days of the same composite.
function wisps(mars) {
  const plate = document.createElement('canvas');
  plate.width = 384; plate.height = 164;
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
    img.data[ix + 3] = clamp((mix - .53) * 4) ** 2 * Math.sin(y * Math.PI) * (mars ? 34 : 88);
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
    ctx.translate(x, y);
    ctx.rotate(.16);
    for (let i = 0; i < 8; i++) {
      const len = (i % 2 ? 3.1 : 5.1) * size;
      const streak = ctx.createLinearGradient(0, 0, len, 0);
      streak.addColorStop(0, '#fff8ddbd'); streak.addColorStop(1, '#fff8dd00');
      ctx.fillStyle = streak;
      ctx.beginPath(); ctx.moveTo(0, -size * .18); ctx.lineTo(len, 0); ctx.lineTo(0, size * .18);
      ctx.fill(); ctx.rotate(Math.PI / 4);
    }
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
  const landscape = new Image();
  landscape.decoding = 'async';
  landscape.addEventListener('load', () => {
    panel.dataset.landscape = 'ready'; view.update();
  }, { once: true, signal: view.signal });
  landscape.src = mars ? '/surface/optimized/mars-preview.webp' : '/surface/optimized/earth-preview.webp';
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
    if (point) shine(ctx, point.x, point.y, h * .57, mars && low ? '#8cd7ffac' : '#fff3c943');

    // Reuse the atlas landing panoramas. Their framing here is decorative:
    // never infer the visibility of a solar sample from mountains or cloud.
    if (landscape.naturalWidth) {
      const crop = mars ? [.216, .416, .402] : [.535, .504, .39];
      const iw = landscape.naturalWidth, ih = landscape.naturalHeight;
      const extent = Math.min((h - sky) * iw * crop[2] / w, ih * (1 - crop[1]));
      ctx.save();
      ctx.drawImage(landscape, iw * crop[0], ih * crop[1], iw * crop[2], extent, 0, sky, w, h - sky);
      ctx.restore();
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
    const size = Math.max(2.25, Math.min(6.6, scale * .014));
    // Clip the halo rather than visibly cutting an enlarged sun in midair.
    // Visibility itself always follows the centre in the ephemeris.
    ctx.beginPath(); ctx.rect(0, 0, w, Math.max(0, ground + 2 * size)); ctx.clip();
    const stamped = Math.floor(progress * prints / total);
    for (let k = 0; k <= stamped; k++) {
      const day = Math.round(exposureDay(k) / total * (samples.length - 1));
      const recorded = points[day];
      if (recorded && day < index) expose(ctx, recorded, size, false, mars && low);
    }
    if (point) expose(ctx, point, size * 1.95, true, mars && low);
    ctx.restore();
    panel.dataset.frame = String(stamped);
    panel.querySelector('.sl-s-day').textContent = point
      ? (minutes === 720 ? '正午' : minutes === 360 ? '清晨' : minutes === 1080 ? '傍晚' : '当地同一时刻')
      : minutes < 720 ? '还没日出' : '太阳落山了';
    return { points, index, ground, point, current, scale };
  };
}
