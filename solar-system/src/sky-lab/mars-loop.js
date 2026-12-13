import { brightStars } from '../sky-data/bright-stars.js';
import { starAppearance } from '../sky-coordinates.js';
import { marsLoop, MARS_END, dayUTC, starPosition } from './planets.js';
import { createViewer, drag, nearest } from './viewer.js';
import { surface, path, line, arrow, circle, shine, label, aim } from './graphics.js';
import { loadGlobes, orbitalRace, earthView, passControl } from './mars-pass.js';
import './mars-loop.css';

const direct = '#9bd6ff', retro = '#ffb478';
const starNames = new Map([[36744, '北河二'], [37718, '北河三']]);
const date = day => dayUTC(day).toISOString().slice(0, 10).replaceAll('-', '.');

function projectStars(rows) {
  return rows.map(starPosition).filter(s => s.lon > 78 && s.lon < 155 && Math.abs(s.lat) < 39)
    .map(s => ({ ...s, ...starAppearance(s.magnitude, s.colourIndex) })).reverse();
}

function sky(canvas, model, index, stars, zoom) {
  const { ctx, w, h } = surface(canvas);
  const { days, first, last } = model;
  const individual = days[index];
  const tight = w < 560 || h < 290;
  const scale = Math.min(w / (zoom ? 25 : 43), h / (zoom ? 10 : 14));
  const center = zoom ? Math.max(individual.lon - 9, Math.min(individual.lon + 9, 116)) : 115.7;
  const project = s => ({ x: w * .5 - scale * (s.lon - center), y: h * .52 - scale * (s.lat - 2.25) });
  const pts = days.map(project);
  const background = ctx.createRadialGradient(w * .48, h * .56, 0, w * .48, h * .56, w * .75);
  background.addColorStop(0, '#142339'); background.addColorStop(1, '#040912');
  ctx.fillStyle = background; ctx.fillRect(0, 0, w, h);

  // Constant longitude + latitude plate carrée. Horizontal and vertical
  // scales are identical, so no artificial stretching of the narrow loop.
  for (let x = 80; x <= 160; x += 5) {
    const px = project({ lon: x, lat: 0 }).x;
    line(ctx, px, 0, px, h, '#a7d1ff12', 1, [2, 5]);
  }
  for (let y = -40; y < 40; y += 5) {
    const py = project({ lon: 0, lat: y }).y;
    line(ctx, 0, py, w, py, y ? '#a7d1ff12' : '#a7d1ff40', 1, [3, 5]);
  }
  // Tick values are anchored to the grid in both the full and the
  // enlarged field, so a zoom is never mistaken for more retrograde motion.
  for (let lon = 85; lon <= 150; lon += 5) {
    const x = project({ lon, lat: 0 }).x;
    if (x < 23 || x > w - 23 || (tight && lon % 10)) continue;
    if (h > 255) {
      line(ctx, x, h - 44, x, h - 40, '#95acce65');
      label(ctx, lon + '°', x, h - 53, '#93a8c2', tight ? 10 : 11, 'center', true);
    }
  }
  for (const star of stars) {
    const { x, y } = project(star);
    if (x < 0 || x > w || y < 0 || y > h) continue;
    const rgb = star.colour.map(c => Math.round(c * 255)).join(' ');
    const r = .6 + 1.58 * Math.pow(star.brightness, .62);
    if (star.brightness > .08) shine(ctx, x, y, 8 * r, `rgb(${rgb} / ${star.brightness * .56})`);
    circle(ctx, x, y, r, `rgb(${rgb} / ${Math.min(1, .55 + star.brightness)})`);
    if (starNames.has(star.id) && y > (tight ? 35 : 65) && x + 65 < w && (x + 140 < w || y > 62)) {
      label(ctx, starNames.get(star.id), x + 9, y, '#c8d7e8', tight ? 10 : 12, 'left');
    }
  }

  const i1 = Math.round(first.day), i2 = Math.round(last.day);
  for (const [start, end, color] of [[0, i1, direct], [i1, i2, retro], [i2, MARS_END, direct]]) {
    if (index < end) path(ctx, pts.slice(Math.max(start, index), end + 1), color + '90', 1.3, [3, 5]);
    if (index > start) {
      ctx.save(); ctx.shadowBlur = 7; ctx.shadowColor = color + '90';
      path(ctx, pts.slice(start, Math.min(index, end) + 1), color, tight ? 1.6 : 2);
      ctx.restore();
    }
    const middle = Math.floor((start + end) / 2) - 9;
    if (Math.abs(index - middle) > 5) arrow(ctx, pts[middle - 1], pts[middle], color, tight ? 3.8 : 5);
  }
  pts.forEach(({ x, y }, i) => {
    if (i % 7 === 0 && i <= index) circle(ctx, x, y, tight ? 1.5 : 2.2, i >= i1 && i <= i2 ? '#ffe2c8' : '#d2edff');
  });
  for (const [id, note, side] of [[i1, '12 月 · 转西', -1], [i2, '2 月 · 转东', 1]]) {
    const p = pts[id];
    const width = tight ? 57 : 75;
    const x = Math.min(w - width / 2 - 6, Math.max(width / 2 + 6, p.x + side * (tight ? 24 : 40)));
    const y = side < 0
      ? p.y - Math.min(60, h * .18)
      : Math.max(p.y + h * .16, project({ lon: 0, lat: 0 }).y + 18);
    if (p.x < 0 || p.x > w || y < 40 || y > h - (h > 255 ? 66 : 30)) continue;
    line(ctx, p.x, p.y, x, y - side * 11, '#d1b49788');
    circle(ctx, p.x, p.y, 3.6, '#101624');
    circle(ctx, p.x, p.y, 3.6, retro, 1.5);
    label(ctx, note, x, y, '#f7c9aa', tight ? 10 : 12);
  }
  const { x, y } = pts[index];
  shine(ctx, x, y, tight ? 22 : 31, '#ff7f3db5');
  circle(ctx, x, y, tight ? 4.6 : 6.5, '#ff955e');
  circle(ctx, x, y, tight ? 2.2 : 3, '#ffedd1');
  circle(ctx, x, y, tight ? 9 : 13, '#ffbc8c9c', 1);
  aim(ctx, x, y, tight ? 10 : 14, '#ffd5ac');

  const inset = tight ? 14 : 27, legendY = h - (tight ? 16 : 26);
  label(ctx, '← 东', inset, legendY, '#adbbce', 12, 'left');
  label(ctx, '西 →', w - inset, legendY, '#adbbce', 12, 'right');
  label(ctx, '顺行', w / 2 - 18, legendY, direct, 12, 'right');
  line(ctx, w / 2 - 70, legendY, w / 2 - 50, legendY, direct, 2);
  label(ctx, '逆行', w / 2 + 46, legendY, retro, 12, 'left');
  line(ctx, w / 2 + 18, legendY, w / 2 + 38, legendY, retro, 2);
  return pts;
}

function orbit(canvas, model, index) {
  const { ctx, w, h } = surface(canvas);
  const compact = h < 315 || w < 340, side = !!getComputedStyle(canvas).getPropertyValue('--orbit-side');
  const cx = side ? w * .31 : w / 2, cy = side ? h * .5 : h * .48;
  const scale = Math.min(side ? w * .58 : w * .94, side ? h * (h < 140 ? .78 : .87) : h * .75) / 3.55;
  const alignment = model.opposition.earth;
  const rotation = Math.atan2(alignment.y, alignment.x) - Math.PI / 2;
  const c = Math.cos(rotation), s = Math.sin(rotation);
  const project = p => ({ x: cx + (c * p.x + s * p.y) * scale, y: cy - (c * p.y - s * p.x) * scale });
  const { earthOrbit, marsOrbit, days } = model;
  const earths = days.map(s => project(s.earth)), marses = days.map(s => project(s.mars));
  const earth = earths[index], mars = marses[index];
  const sunRadius = Math.max(3, Math.min(9, scale * .09));
  ctx.fillStyle = '#080f1b'; ctx.fillRect(0, 0, w, h);
  shine(ctx, cx, cy, scale * 1.63, '#39291e8f');
  path(ctx, earthOrbit.map(project), '#98bade4f', 1);
  path(ctx, marsOrbit.map(project), '#dabda04b', 1);
  path(ctx, earths, '#80cfff80', 1.4, [2, 4]);
  path(ctx, marses, '#ffb47865', 1.4, [2, 4]);
  for (const [points, color] of [[earths, direct], [marses, retro]]) {
    path(ctx, points.slice(0, index + 1), color + 'af', 1.5);
    const lookback = Math.min(24, index);
    if (lookback) {
      const a = points[index - lookback], b = points[index];
      const tail = ctx.createLinearGradient(a.x, a.y, b.x, b.y);
      tail.addColorStop(0, color + '00');
      tail.addColorStop(1, color);
      ctx.save(); ctx.shadowBlur = 12; ctx.shadowColor = color;
      path(ctx, points.slice(index - lookback, index + 1), tail, compact ? 2 : 3);
      ctx.restore();
    }
    for (const i of [45, 194]) {
      if (Math.abs(index - i) > 11) arrow(ctx, points[i - 1], points[i], color, compact ? 3 : 4.5);
    }
  }

  const ox = mars.x - earth.x, oy = mars.y - earth.y, len = Math.hypot(ox, oy);
  const tip = { x: mars.x + ox * scale * .38 / len, y: mars.y + oy * scale * .38 / len };
  line(ctx, earth.x, earth.y, mars.x, mars.y, '#fff5d6', compact ? 1.2 : 1.7);
  line(ctx, mars.x, mars.y, tip.x, tip.y, '#ffe7bcaa', 1.4, [2, 3]);
  arrow(ctx, mars, tip, '#ffe7bc', 3.5);
  shine(ctx, cx, cy, sunRadius * 4.7, '#ffb1568f');
  circle(ctx, cx, cy, sunRadius, '#ffd08d');
  circle(ctx, cx, cy, sunRadius * .75, '#fff1b9');
  if (!compact) label(ctx, '太阳', cx, cy + sunRadius + 15, '#ddcdb9', 11);
  for (const [p, name, color, offset] of [[earth, '地球', direct, 1], [mars, '火星', retro, -1]]) {
    const r = compact ? 4 : 6;
    shine(ctx, p.x, p.y, 3.7 * r, color + '9d');
    circle(ctx, p.x, p.y, r, color);
    if (p === earth) circle(ctx, p.x, p.y, 1.85 * r, direct + '90', 1.2);
    const sign = p.x > cx + scale ? -1 : p.x < cx - scale ? 1 : offset;
    const x = p.x + (r + 7) * sign;
    const y = Math.max(8, p.y + (p.y > cy ? 1 : -1) * (compact ? 8 : 12));
    ctx.save();
    ctx.shadowColor = '#020814'; ctx.shadowBlur = 4;
    label(ctx, name, x, y, color, compact ? 11 : 13, sign === 1 ? 'left' : 'right');
    ctx.restore();
  }
  return earths;
}

export function openMarsLoop(options) {
  const model = marsLoop();
  const { first, opposition, last, days } = model;
  const events = [first, opposition, last].map(s => Math.round(s.day));
  const stops = [events[0] - 30, events[1] + 14, events[2] + 30];
  const view = createViewer(options, {
    id: 'mars-loop', title: '火星真在倒退吗？', eyebrow: 'MARS  /  2024–25',
    label: '火星逆行日期', max: MARS_END, initial: stops[0], duration: 19000,
    start: date(0), end: date(MARS_END), ticks: events, hint: '',
    options: ['开始逆行', '火星冲日', '恢复顺行'].map((name, i) =>
      `<button type="button" data-day="${events[i]}">${name}</button>`).join(''),
    stage: `
      <section class="sl-sheet sl-map">
        <canvas role="img" aria-label="火星在恒星间的地心轨迹，可沿线拖动选日期"></canvas>
        <div class="sl-cap"><span class="sl-technical">地心星图</span><span class="sl-simple">从地球看</span><small>黄道北向上 · 每 7 天一点</small></div>
        <b class="sl-simple sl-motion"></b>
        <button type="button" class="sl-magnify" aria-pressed="false">放大回环</button>
      </section>
      <section class="sl-sheet sl-orbit">
        <canvas role="img" aria-label="日心黄道俯视图，沿地球内圈轨道拖动可以改变日期"></canvas>
        <div class="sl-cap"><span class="sl-technical">日心俯视</span><span class="sl-simple">从太空看</span><small>拖动内圈的地球</small></div>
        <b class="sl-simple sl-motion"></b>
        <div class="sl-vector"><b></b><span></span><span></span></div>
      </section>`,
    notes: `<h3>火星没有掉头</h3>
      <p>两颗行星始终同向绕日。地球在内圈跑得快，赶超前后，我们朝火星看的方向暂时向西扫过恒星。浅色光束是从地球看向火星的方向，北河二和北河三是用来对比的固定星星。拖动地球或火星可回到不同的日期。点任一行星可重演下一段。右侧星图保留走过的轨迹，蓝线向东、橙线向西，圆点每隔 7 天标一次，空心圈表示转向附近的取样日。</p>
      <p>两幅图取同一天。默认只显示经过的短弧和方向，地球、太阳、火星放大作图标，不表示实际大小、光照或当天地貌。按钮按每日星历向前回放，重复点击可重看这一段。「更多」中，实线记录已经走过的路，虚线预告后续轨迹。</p>
      <h3>两个转折点相隔约 ${Math.round(last.day - first.day)} 天</h3>
      <p>由地心黄经速度变号找两次“留”，本次黄经从 ${first.lon.toFixed(2)}° 回退到 ${last.lon.toFixed(2)}°，约 ${(first.lon - last.lon).toFixed(2)}°。按最接近的 UTC 零点标记日期。留只代表黄经暂时不变，黄纬仍在变化。冲日指太阳和火星的地心黄经相差约 180°，不要求三者严格共线。</p>
      <h3>投影与实拍对照</h3>
      <p>复现 NASA 天文每日一图所示的日期区间，不复制照片。Astronomy Engine 2.1.19 同时刻地火日心位置相减，对固定 J2000 平黄道等距经纬坐标投影。HYG v4.1（David Nash / Astronexus，CC BY-SA 4.0）恒星固定在 J2000 星表位置。忽略光行时、像差、恒星自行和大气折射。不是当地地平线或可见性预报。俯视图轨道用同一长度比例，星体标记放大。</p>`,
    links: [['https://science.nasa.gov/image-article/apod-2025-may-30-mars-in-the-loop/', 'NASA · 火星实拍序列'],
      ['https://ssd.jpl.nasa.gov/horizons/app.html', 'JPL · 星历核验'], ['/solar-system/sky/README.md', 'HYG · 星表和许可']],
  });
  const { $ } = view;
  const skyCanvas = $('.sl-map canvas'), orbitCanvas = $('.sl-orbit canvas');
  const magnify = $('.sl-magnify');
  const dialog = $('.sl-head').closest('dialog');
  $('.sl-info').insertAdjacentHTML('beforebegin',
    '<button type="button" class="lab-more-toggle" aria-expanded="false">更多</button>');
  const tools = $('.lab-more-toggle');
  const globes = loadGlobes(view);
  const race = passControl(view, dialog, stops);
  const fieldNote = $('.sl-map .sl-motion'), orbitNote = $('.sl-orbit .sl-motion');
  tools.addEventListener('click', () => {
    race.cancel(true);
    const expanded = dialog.toggleAttribute('data-tools');
    tools.setAttribute('aria-expanded', String(expanded));
    tools.textContent = expanded ? '收起' : '更多';
    view.update();
  });

  const labels = ['追赶', '超车', '超过后'];
  $('.sl-deck').insertAdjacentHTML('afterbegin',
    '<div class="sl-laps" role="group" aria-label="地球赶超火星"></div>');
  const laps = stops.map((day, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.innerHTML = `<i aria-hidden="true" style="--earth-x:${72-i*30}%"></i>${labels[i]}`;
    b.addEventListener('click', () => race.go(day));
    $('.sl-laps').append(b);
    return b;
  });
  let stars = projectStars(brightStars), zoom = false, skyPoints = [], earthPoints = [];
  const buttons = events.map(day => $(`[data-day="${day}"]`));
  buttons.forEach((b, i) => b.addEventListener('click', () => view.seek(events[i])));
  magnify.addEventListener('click', () => {
    zoom = !zoom;
    magnify.textContent = zoom ? '完整星图' : '放大回环';
    magnify.setAttribute('aria-pressed', String(zoom));
    view.update();
  });
  let tracks = null, skyDisc = null;
  function scrub(canvas) {
    const orbit = canvas === orbitCanvas;
    let touch, active;
    drag(canvas, (x, y, _w, _h, down) => {
      if (dialog.hasAttribute('data-tools')) {
        touch = null;
        view.seek(nearest(orbit ? earthPoints : skyPoints, x, y, view.selected));
        return;
      }
      if (down) {
        race.cancel();
        view.stop();
        active = orbit ? earthPoints : skyPoints;
        if (!tracks || !skyDisc) return;
        const here = row => Math.hypot(row[view.selected].x - x, row[view.selected].y - y);
        if (orbit && here(tracks.marses) < tracks.radius + 10 && here(tracks.marses) < here(earthPoints)) {
          active = tracks.marses;
        }
        const size = orbit ? tracks.radius : skyDisc.radius;
        touch = here(active) < size + 8 ? { x, y } : null;
      }
      if (touch && Math.hypot(x - touch.x, y - touch.y) < 5) return;
      touch = null;
      if (active?.length) view.seek(nearest(active, x, y, view.selected));
    });
    canvas.addEventListener('pointerup', e => {
      if (e.isPrimary && e.button === 0 && touch) race.go(stops.find(d => d > view.selected) ?? stops[0]);
      touch = null;
    });
    canvas.addEventListener('lostpointercapture', () => { touch = null; });
  }
  scrub(skyCanvas);
  scrub(orbitCanvas);

  function draw(index) {
    const sample = days[index];
    const detailed = dialog.hasAttribute('data-tools');
    const active = race.target ?? index;
    dialog.dataset.labPlayState = String(active);
    dialog.dataset.lapFrame = String(index);
    const turning = events[0] === index || events[2] === index;
    if (detailed) {
      skyPoints = sky(skyCanvas, model, index, stars, zoom);
      earthPoints = orbit(orbitCanvas, model, index);
    } else {
      tracks = orbitalRace(orbitCanvas, model, index, globes);
      skyDisc = earthView(skyCanvas, model, index, globes, stars, starNames);
      earthPoints = tracks.earths;
      skyPoints = skyDisc.points;
      const passing = sample.rate < 0;
      const field = turning ? '火星看似停下了' : passing ? '火星看似向西倒退 →' : index > events[2] ? '← 火星恢复向东移动' : '← 火星向东移动';
      const raceNote = index < events[0] ? '地球在内圈追赶火星' : index <= events[2] ? '地球正从内圈超车' : '两颗行星仍同向绕日';
      if (fieldNote.textContent !== field) fieldNote.textContent = field;
      if (orbitNote.textContent !== raceNote) orbitNote.textContent = raceNote;
      fieldNote.style.color = passing ? retro : direct;
    }
    laps.forEach((b,i) => {
      b.setAttribute('aria-pressed', String(stops[i] === active));
      b.classList.toggle('lab-play-target', stops[i] !== active);
    });
    const phase = turning ? '留附近' : sample.rate < 0 ? '逆行 · 向西' : '顺行 · 向东';
    $('.sl-vector b').textContent = phase;
    $('.sl-vector b').style.color = sample.rate < 0 ? retro : direct;
    $('.sl-vector span').textContent = `地心黄经 ${sample.lon.toFixed(2)}°`;
    $('.sl-vector span + span').textContent = `地火相距 ${Math.round(sample.distanceKm / 1e4)} 万公里`;
    $('.sl-hint').textContent = index < events[0] ? '地球在内圈追赶火星，火星在星空中向东移动。'
      : index === events[0] ? '第一次“留”附近，火星的地心黄经从增加转为减小。'
      : index === events[1] ? '地球赶超火星，火星看起来正在向西退。'
      : index < events[2] ? '火星正从恒星前向西退，两颗行星却仍然同向绕日。'
      : index === events[2] ? '第二次“留”附近，黄经回退了 ' + (first.lon - last.lon).toFixed(2) + '°，火星转向东。'
      : '地球已经超过火星。火星恢复向东移动，勾出一个回环。';
    buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(events[i] === index)));
    return [date(index), `UTC · ${turning ? '接近转向' : '黄经日变 ' + (sample.rate > 0 ? '+' : '−') + Math.abs(sample.rate).toFixed(2) + '°'}`];
  }
  const lab = view.open(draw, i => ({ date: dayUTC(i).toISOString(), lon: days[i].lon, rate: days[i].rate,
    stars: stars.length, zoom, earth: earthPoints[i], mars: skyPoints[i] }));
  // The same local resource as the orbit starfield. On any failure the
  // pre-bundled 96 bright reference stars still supply the Gemini twins.
  if (!view.signal.aborted) fetch('/solar-system/sky/hyg-v41-mag65.json', { signal: view.signal, cache: 'force-cache' })
    .then(response => response.ok ? response.json() : null)
    .then(data => {
      if (!view.signal.aborted && data?.epoch === 'J2000.0' && data.stars?.length > 8000) {
        stars = projectStars(data.stars);
        view.update();
      }
    }).catch(() => { /* Closed or offline; no generated stars are substituted. */ });
  return lab;
}

export { observation } from '../observing/mars.js';
