import { HelioState, RotateState, Rotation_EQJ_ECL } from 'astronomy-engine';
import { physicalTime } from '../physics/time.js';
import { dayUTC } from './planets.js';
import { surface, circle, label, shine } from './graphics.js';

// True relative longitudes and heliocentric distances in the ecliptic plane.
// Co-rotate the camera with the Earth, not the orbit of Venus. The separate
// eyepiece uses all three components of the actual geocentric direction.
const plane = Rotation_EQJ_ECL();
export function overhead(day) {
  const time = physicalTime(dayUTC(day)).astronomy;
  const earth = RotateState(plane, HelioState('Earth', time));
  const venus = RotateState(plane, HelioState('Venus', time));
  const distance = Math.hypot(earth.x, earth.y);
  return { distance, x: (earth.x * venus.y - earth.y * venus.x) / distance,
    y: (earth.x * venus.x + earth.y * venus.y) / distance };
}

// Project the atlas preview maps onto spheres once. These are identifying
// thumbnails; their surface orientation is not an Earth rotation model.
function sprite(img) {
  const map = document.createElement('canvas');
  map.width = img.naturalWidth;
  map.height = img.naturalHeight;
  const p = map.getContext('2d');
  p.drawImage(img, 0, 0);
  const source = p.getImageData(0, 0, map.width, map.height).data;
  const tile = document.createElement('canvas');
  const size = 256;
  tile.width = tile.height = size;
  const c = tile.getContext('2d');
  const dest = c.createImageData(size, size);
  for (let j = 0; j < size; j++) {
    const y = (2 * j + 1) / size - 1;
    const row = Math.floor((.5 + Math.asin(y) / Math.PI) * map.height);
    for (let i = 0; i < size; i++) {
      const x = (2 * i + 1) / size - 1;
      const z = Math.sqrt(1 - x * x - y * y);
      if (!(z > 0)) continue;
      const col = Math.floor((.605 + Math.atan2(x, z) / (2 * Math.PI)) * map.width);
      const pixel = (row * map.width + col) * 4;
      dest.data.set(source.subarray(pixel, pixel + 4), (j * size + i) * 4);
    }
  }
  c.putImageData(dest, 0, 0);
  return tile;
}

function globe(ctx, assets, id, x, y, radius, towardSun) {
  const earth = id === 'earth', solar = id === 'sun';
  const glow = earth ? '#73bbff' : solar ? '#ffad52' : '#ffdeb5';
  shine(ctx, x, y, radius * (solar ? 3.3 : 1.3), glow + (solar ? '8f' : '99'));
  ctx.save();
  ctx.translate(x, y); ctx.beginPath(); ctx.arc(0, 0, radius, 0, 2 * Math.PI); ctx.clip();
  ctx.fillStyle = earth ? '#3771b5' : '#ffc471';
  ctx.fillRect(-radius, -radius, 2 * radius, 2 * radius);
  if (assets[id]) ctx.drawImage(assets[id], -radius, -radius, radius * 2, radius * 2);
  if (earth && assets.clouds) {
    ctx.globalCompositeOperation = 'screen';
    ctx.drawImage(assets.clouds, -radius, -radius, radius * 2, radius * 2);
    ctx.globalCompositeOperation = 'source-over';
  }
  if (solar) {
    const flare = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
    flare.addColorStop(0, '#fffbb0b5'); flare.addColorStop(.88, '#ffdc626e'); flare.addColorStop(1, '#ffef9cde');
    circle(ctx, 0, 0, radius, flare);
  } else {
    ctx.rotate(towardSun);
    const shade = ctx.createLinearGradient(-radius, 0, radius, 0);
    shade.addColorStop(0, '#02091ae8'); shade.addColorStop(.43, '#030812f5');
    shade.addColorStop(.5, '#040b17bb'); shade.addColorStop(.57, '#0b192e38');
    shade.addColorStop(.84, '#ffedbe08'); shade.addColorStop(1, '#ebfaff87');
    circle(ctx, 0, 0, radius, shade);
    const rim = ctx.createRadialGradient(0, 0, radius * .75, 0, 0, radius);
    rim.addColorStop(0, '#eaf2ff00'); rim.addColorStop(1, glow + '70');
    circle(ctx, 0, 0, radius, rim);
  }
  ctx.restore();
}

export function stars(ctx, w, h, seed = 86) {
  ctx.save();
  const rnd = () => ((seed = Math.imul(seed, 16807) >>> 0) / 4294967296);
  for (let i = 0; i < 88; i++) {
    ctx.globalAlpha = .2 + .48 * rnd();
    circle(ctx, rnd() * w, rnd() * h, .26 + rnd() ** 3 * .86, '#dbe7fa');
  }
  ctx.restore();
}

export function makeOverhead(button, days, view) {
  const canvas = button.querySelector('canvas');
  const places = days.map(s => overhead(s.day));
  const assets = {};
  let scene;
  for (const id of ['sun', 'earth', 'clouds', 'venus']) {
    const img = new Image();
    img.addEventListener('load', () => {
      assets[id] = sprite(img);
      if (Object.keys(assets).length === 4) button.dataset.maps = 'ready';
      view.update();
    }, { once: true, signal: view.signal });
    const key = id === 'clouds' ? 'earth-clouds' : id;
    img.src = '/solar-system/textures/previews/' + key + '.webp';
  }
  function nearest(x, y) {
    if (!scene) return 0;
    const u = (x - scene.sunX) / scene.unit, v = (y - scene.sunY) / scene.unit;
    let best = Infinity, day = 0;
    places.forEach((a, i) => {
      const d = (a.x - u) ** 2 + (a.y - v) ** 2;
      if (d < best) { day = i; best = d; }
    });
    return day;
  }
  function draw(day) {
    const { x: dx, y: dy, distance } = places[day];
    const { ctx, w, h } = surface(canvas);
    const compact = h < 330;
    const unit = Math.min(w * .52, h * .535);
    const sunX = w * .5, sunY = h * .5 - unit * .31;
    const x = sunX + unit * dx, y = sunY + unit * dy;
    const g = sunY + distance * unit;
    const r = Math.max(10, .095 * unit), earth = Math.max(13, .14 * unit);
    const sun = unit * .204;
    scene = { sunX, sunY, unit, x, y, r };
    const bg = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, Math.max(w, h) * .8);
    bg.addColorStop(0, '#45261c'); bg.addColorStop(.55, '#131625'); bg.addColorStop(1, '#020611');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    stars(ctx, w, h);
    // The small wedge is the direction of the view from Earth, not a beam
    // emitted by Earth. Its tip is hidden behind the Earth and its other end
    // by the globe of Venus.
    const len = Math.hypot(x - sunX, y - g);
    const angle = Math.atan2(y - g, x - sunX);
    ctx.save();
    ctx.translate(sunX, g); ctx.rotate(angle);
    const wedge = ctx.createLinearGradient(0, 0, len, 0);
    wedge.addColorStop(0, '#99dfff2a'); wedge.addColorStop(.85, '#99dfff60');
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(len, -r * .95); ctx.lineTo(len, r * .95);
    ctx.fillStyle = wedge; ctx.fill();
    ctx.restore();
    globe(ctx, assets, 'sun', sunX, sunY, sun);
    globe(ctx, assets, 'earth', sunX, g, earth, -Math.PI / 2);
    globe(ctx, assets, 'venus', x, y, r, Math.atan2(-dy, -dx));
    const font = compact ? 12 : 15;
    const name = (text, x0, y0, fill, facing) => {
      const a = facing > 0 ? 'left' : 'right';
      label(ctx, text, x0, y0, fill, font, a);
    };
    const facing = dx > 0 ? -1 : 1;
    name('太阳', sunX + (sun + 10) * facing, sunY, '#ffdf9e', facing);
    name('地球', sunX + (earth + 10) * facing, g, '#aedaff', facing);
    const darkSide = x > sunX ? 1 : -1;
    // Keep a tangible grip close to Venus without drawing an orbital wire.
    const flip = x > w - r - 66 ? -1 : x < r + 66 ? 1 : darkSide;
    const ty = y + (Math.abs(y - sunY) < sun ? r + font + 2 : 0);
    name('金星', x + flip * (r + 15), ty, '#ffebbf', flip);
    ctx.save(); ctx.strokeStyle = '#ffedc0'; ctx.lineWidth = compact ? 1.4 : 2.1;
    for (const sign of [-1, 1]) {
      const edge = x + sign * (r + 9);
      ctx.beginPath(); ctx.moveTo(edge - sign * 4, y - 5); ctx.lineTo(edge, y); ctx.lineTo(edge - sign * 4, y + 5); ctx.stroke();
    }
    ctx.restore();
    return scene;
  }
  return { draw, nearest, current: () => scene };
}
