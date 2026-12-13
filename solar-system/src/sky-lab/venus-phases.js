import { addMoreButton } from '../lab-play-ui.js';
import { bodyTexturePath } from '../body-textures.js';
import { bodyOrientation } from '../physics/orientation.js';
import { dayNumber, dayUTC, VENUS_END, venusAt } from './planets.js';
import { createViewer, drag } from './viewer.js';
import { surface, line, path, label, circle, shine, aim } from './graphics.js';
import { makeOverhead, stars } from './venus-view.js';
import './venus-phases.css';

const gold = '#ffd38c', ice = '#91ceff';
const date = day => dayUTC(day).toISOString().slice(0, 10).replaceAll('-', '.');
const pairs = [
  ['从圆到弯', '2024-10-15', '2025-02-20'],
  ['最细前后', '2025-03-16', '2025-03-30'],
  ['亮弧换边', '2025-02-16', '2025-04-23'],
].map(([label, a, b]) => ({ label, a: dayNumber(a), b: dayNumber(b) }));

// Reuse the catalogue's atmosphere, never the radar surface seen through
// clouds. The projected terminator is analytic; texture and tone are only
// a quiet visual cue, not a brightness measurement or historic weather.
async function atmosphere(signal) {
  const response = await fetch(bodyTexturePath('venus'), { signal, cache: 'force-cache' });
  if (!response.ok) return null;
  const image = await createImageBitmap(await response.blob());
  try {
    if (signal.aborted) return null;
    const tmp = document.createElement('canvas');
    tmp.width = 512; tmp.height = 256;
    const ctx = tmp.getContext('2d');
    ctx.drawImage(image, 0, 0, tmp.width, tmp.height);
    return ctx.getImageData(0, 0, tmp.width, tmp.height);
  } finally { image.close(); }
}

function disc(sample, pixels, clouds) {
  const out = document.createElement('canvas');
  out.width = out.height = pixels;
  const ctx = out.getContext('2d');
  const image = ctx.createImageData(pixels, pixels);
  const { east, north, line: sight, light } = sample;
  const orientation = bodyOrientation('venus', dayUTC(sample.day));
  const project = axis => [-axis.dot(east), -axis.dot(north), -axis.dot(sight)];
  const a = project(orientation.prime), b = project(orientation.east), c = project(orientation.north);
  for (let row = 0; row < pixels; row++) {
    const y = (2 * row + 1) / pixels - 1;
    for (let col = 0; col < pixels; col++) {
      const x = (2 * col + 1) / pixels - 1;
      const z2 = 1 - x * x - y * y;
      if (z2 <= 0) continue;
      const z = Math.sqrt(z2), mu = x * light.x + y * light.y + z * light.z;
      if (mu <= 0) continue;
      let tone = 1;
      if (clouds) {
        const lon = Math.atan2(b[0] * x + b[1] * y + b[2] * z, a[0] * x + a[1] * y + a[2] * z);
        const lat = Math.asin(Math.max(-1, Math.min(1, c[0] * x + c[1] * y + c[2] * z)));
        const u = Math.floor((.5 + lon / (2 * Math.PI)) * clouds.width) % clouds.width;
        const v = Math.min(clouds.height - 1, Math.floor((.5 - lat / Math.PI) * clouds.height));
        tone += (clouds.data[4 * (v * clouds.width + u) + 1] - 190) / 345;
      }
      const value = tone * (.48 + .6 * Math.sqrt(mu));
      const i = (row * pixels + col) * 4;
      image.data[i] = value * 274;
      image.data[i + 1] = value * 241;
      image.data[i + 2] = value * 197;
      image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  return out;
}

function makePanel(button) {
  const canvas = button.querySelector('canvas');
  let cached;
  return (sample, active, clouds, detailed) => {
    const { ctx, w, h } = surface(canvas);
    const style = getComputedStyle(canvas);
    const short = !!style.getPropertyValue('--v-side');
    const reserve = Number(style.getPropertyValue('--v-reserve')) || 117;
    const x = short ? w * .72 : w / 2, y = short ? h * .5 : h * .49;
    // The divider is drawn *over* B, never subtracted from its width.
    const half = button.getBoundingClientRect().width;
    const scale = Math.max(1, Math.min(short ? half * .45 : half * .81, short ? h * .82 : h - reserve)) / 60;
    const radius = sample.diameter * scale / 2;
    // A one-per-cent crescent can be a single CSS pixel wide. Oversample
    // further there, where only a few texels require the lighting work.
    const pixels = Math.max(48, Math.min(640, Math.ceil((sample.fraction < .08 ? 7 : 4) * radius)));
    if (!cached || cached.day !== sample.day || cached.pixels !== pixels || cached.clouds !== clouds) {
      cached = { image: disc(sample, pixels, clouds), day: sample.day, pixels, clouds };
    }
    const bg = ctx.createRadialGradient(x, y, 0, x, y, Math.max(w, h) * .75);
    bg.addColorStop(0, active ? '#192334' : '#101827'); bg.addColorStop(1, '#050912');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    const maxR = 30 * scale;
    if (detailed) {
      for (let i = 1; i <= 3; i++) circle(ctx, x, y, maxR * i / 3, '#a6c9e11e', 1);
      aim(ctx, x, y, maxR + 3, '#b0c9e96b');
    } else {
      stars(ctx, w, h, 117);
      const lens = ctx.createRadialGradient(x, y, 0, x, y, maxR * 1.14);
      lens.addColorStop(0, '#0f1b2d'); lens.addColorStop(.9, '#091323');
      lens.addColorStop(.995, '#253246'); lens.addColorStop(1, '#0b1624');
      circle(ctx, x, y, maxR * 1.14, lens);
      circle(ctx, x, y, maxR * 1.14, '#8abedb38', 1.5);
    }
    shine(ctx, x + sample.light.x * radius * .6, y + sample.light.y * radius * .6, 1.5 * radius, '#ffdab425');
    circle(ctx, x, y, radius, '#050910');
    ctx.save();
    ctx.imageSmoothingQuality = 'high';
    ctx.shadowColor = '#ffc58360'; ctx.shadowBlur = Math.max(4, radius * .16);
    ctx.drawImage(cached.image, x - radius, y - radius, 2 * radius, 2 * radius);
    ctx.restore();
    // Mark direction only, just outside the 60″ scale. The Sun itself
    // is far beyond this tiny field. Both diagrams have the same orientation.
    const angle = Math.atan2(sample.light.y, sample.light.x);
    const dx = Math.cos(angle), dy = Math.sin(angle);
    const mark = maxR + (short ? 5 : 8);
    const sx = x + dx * mark, sy = y + dy * mark;
    if (detailed) {
      shine(ctx, sx, sy, 12, '#ffb34d99');
      circle(ctx, sx, sy, 2.8, gold);
    }
    for (let i = 0; detailed && i < 8; i++) {
      const a = Math.cos(i * Math.PI / 4), b = Math.sin(i * Math.PI / 4);
      line(ctx, sx + a * 4.4, sy + b * 4.4, sx + a * 6.1, sy + b * 6.1, gold);
    }
    if (detailed && !short && w > 310 && h > 248) {
      const cx = w - 37, cy = 48;
      line(ctx, cx - 18, cy, cx, cy, '#a4b0c3');
      line(ctx, cx, cy, cx, cy - 18, '#a4b0c3');
      label(ctx, '东', cx - 29, cy, '#a4b0c3', 11);
      label(ctx, '北', cx, cy - 28, '#a4b0c3', 11);
    }
    if (detailed && !short && w > 340 && h >= 230) {
      const x0 = 25, y0 = h - 30, x1 = x0 + scale * 10;
      line(ctx, x0, y0, x1, y0, '#9aa9be');
      for (const x of [x0, x1]) line(ctx, x, y0 - 3, x, y0 + 3, '#9aa9be');
      label(ctx, '10″', (x0 + x1) / 2, y0 - 13, '#a4b0c3', 12, 'center', true);
    }
    button.setAttribute('aria-pressed', String(active));
    button.querySelector('time').textContent = date(sample.day);
    button.querySelector('time').dateTime = dayUTC(sample.day).toISOString();
    button.querySelector('.sl-v-size').textContent = sample.diameter.toFixed(1) + '″';
    button.querySelector('.sl-v-light').textContent = (sample.fraction * 100).toFixed(1) + '%';
    button.querySelector('.sl-v-dist').textContent = `距地球 ${Math.round(sample.distanceKm / 1e4)} 万公里`;
    return { radius, x, y, scale };
  };
}

const chartPad = w => w < 500 ? 36 : 48;
function graph(canvas, days, selected, active) {
  const { ctx, w, h } = surface(canvas);
  const pad = chartPad(w), tight = h < 115;
  const top = tight ? 9 : 18, bottom = h - (tight ? 10 : 24);
  const x = day => pad + day / VENUS_END * (w - 2 * pad);
  const y = value => bottom - value * (bottom - top);
  for (const pct of [0, .5, 1]) {
    line(ctx, pad, y(pct), w - pad, y(pct), '#9abbdf28', 1, [3, 3]);
    if (!tight || pct !== .5) {
      label(ctx, pct * 60 + '″', pad - 5, y(pct), ice, 11, 'right', true);
      label(ctx, pct * 100 + '%', w - pad + 3, y(pct), gold, 11, 'left', true);
    }
  }
  if (!tight) for (const month of ['2024-10-01', '2024-12-01', '2025-02-01', '2025-04-01', '2025-05-01']) {
    const pos = x(dayNumber(month));
    line(ctx, pos, top, pos, bottom, '#98c6ff17');
    label(ctx, Number(month.slice(5, 7)) + '月', pos, h - 10, '#9caec7', 10);
  }
  path(ctx, days.map(s => ({ x: x(s.day), y: y(s.diameter / 60) })), ice, tight ? 1.4 : 1.8);
  path(ctx, days.map(s => ({ x: x(s.day), y: y(s.fraction) })), gold, tight ? 1.4 : 1.8);
  for (const id of [1 - active, active]) {
    const model = days[selected[id]], px = x(model.day);
    line(ctx, px, top, px, bottom, id === active ? '#edf3ffb0' : '#ebf1ff60', 1, id === active ? [] : [2, 3]);
    for (const [value, color] of [[model.diameter / 60, ice], [model.fraction, gold]]) {
      circle(ctx, px, y(value), 4, '#07101f');
      circle(ctx, px, y(value), 3, color, id === active ? 0 : 1.5);
    }
    if (selected[1] !== selected[0] || id === active) {
      const otherX = x(selected[1 - id]);
      const near = Math.abs(px - otherX) < 35;
      const outward = px < pad + 22 ? 1 : px > w - pad - 22 ? -1 : px > otherX ? 1 : -1;
      const tagX = px + outward * 13;
      const tagY = y(.5) + (near ? id ? 10 : -10 : 0);
      circle(ctx, tagX, tagY, 9, id === active ? '#ebeff7' : '#2b3b50');
      label(ctx, id ? 'B' : 'A', tagX, tagY, id === active ? '#06101c' : '#e8edf7', 12, 'center', true);
    }
  }
}

export function openVenusPhases(options) {
  const days = Array.from({ length: VENUS_END + 1 }, (_, d) => venusAt(d));
  const selected = [pairs[0].a, pairs[0].b];
  let active = 1, clouds, layout, paired = false;
  const view = createViewer(options, {
    id: 'venus-phases', title: '金星变圆又变弯', eyebrow: 'VENUS  /  2024–25',
    hint: '', label: '金星对照日期', max: VENUS_END, initial: selected[1], duration: 18000,
    start: date(0), end: date(VENUS_END), ticks: [dayNumber('2025-01-10'), dayNumber('2025-03-23')],
    options: pairs.map((p, i) => `<button type="button" data-pair="${i}">${p.label}</button>`).join(''),
    stage: `
      ${['A','B'].map(id => `
        <button type="button" class="sl-sheet sl-venus lab-play-target" data-disc="${id}" aria-pressed="false">
          <canvas aria-hidden="true"></canvas>
          <span class="sl-v-date"><b>${id}</b><time></time></span>
          <span class="sl-v-change"></span>
          <span class="sl-v-distance"></span>
          <span class="sl-v-dist"></span>
          <span class="sl-v-data"><span>视直径 <b class="sl-v-size"></b></span><span>亮面 <b class="sl-v-light"></b></span></span>
        </button>`).join('')}
      <section class="sl-sheet sl-graph">
        <canvas role="img" aria-label="金星视直径与亮面比例随日期变化，拖动调整当前日期"></canvas>
      </section>`,
    notes: `<h3>同一颗金星，两种看法</h3>
      <p>拖动金星或望远镜里的亮面，就能翻动日期。俯视图跟着地球转，太阳和地球始终上下排列，图中三颗天体已放大，蓝色扇面表示从地球望向金星的方向，球面纹理和朝向仅帮助辨认。俯视图投影到黄道面，望远镜保留真实的三维方向，因此金星看似排成一线时也不等于发生凌日。</p>
      <p>「留一张」会留下你正在看的金星，并切到另一个远近不同的日期。拖动未定格的金星可以继续比较；两张照片等倍率。画面来自星历模拟，不是现场摄影。</p>
      <h3>越靠近，为什么反而越弯？</h3>
      <p>点 A 或 B，再拖曲线或时间滑块，另一帧会留在原地。金星转到太阳与地球之间附近时离我们较近、看起来更大，向着我们的却主要是夜半球。切换“亮弧换边”，可看到它经过下合前后，太阳照亮了不同的一侧。</p>
      <h3>两幅图的角尺完全相同</h3>
      <p>从地心看，天球北向上、东向左，同心圈直径依次为 20、40、60 角秒（″）。视直径是 2 × arcsin（半径 / 地金距离）；亮面比例是（1 + 相位角余弦）/ 2。相位角在金星中心量取，亮弧朝太阳的天空投影方向。曲线左轴为蓝色视直径，右轴为金色亮面百分比。</p>
      <h3>不是实拍或亮度预报</h3>
      <p>采用 Astronomy Engine 2.1.19 的 J2000 几何向量，每日 00:00 UTC 采样，忽略光行时、像差和大气折射。球面半径 6051.8 公里，云纹复用项目金星大气贴图，色调与光晕为示意，非当日天气。亮面比例不等于亮度。小太阳图标只表示照明方向，不表示太阳的大小与距离。近太阳时只作模拟，切勿用望远镜寻找太阳。</p>`,
    links: [['https://science.nasa.gov/image-article/apod-2024-january-8-the-phases-of-venus/', 'NASA · 金星实拍序列'],
      ['https://ssd.jpl.nasa.gov/horizons/app.html', 'JPL · 星历核验'], ['https://ssd.jpl.nasa.gov/planets/phys_par.html', 'JPL · 金星半径']],
  });
  const { $ } = view;
  const discs = ['A', 'B'].map(id => $(`[data-disc="${id}"]`));
  const panels = discs.map(makePanel);
  const presets = pairs.map((p, i) => $(`[data-pair="${i}"]`));
  const chart = $('.sl-graph canvas');
  const dialog = $('.sl-head').closest('dialog');
  const more = addMoreButton($('.sl-info'), view.signal, view.update);
  const overhead = makeOverhead(discs[0], days, view);
  const keep = document.createElement('button');
  keep.className = 'sl-v-save';
  keep.type = 'button';
  keep.innerHTML = '<svg width="21" height="21" viewBox="0 0 24 24" aria-hidden="true" stroke-width="1.65">' +
    '<rect x="2" y="5" width="20" height="16" rx="3"/><circle cx="12" cy="13" r="4.5"/><path d="M8 5V3h8v2"/></svg><span>留一张</span>';
  $('.sl-scrub').before(keep);
  keep.addEventListener('click', () => {
    paired = !paired;
    if (paired) {
      selected[1 - active] = view.selected;
      const near = days[view.selected].diameter > 26;
      view.seek(near ? pairs[0].a : pairs[0].b);
    } else view.update();
  });
  const dates = [pairs[0].a, dayNumber('2025-01-10'), pairs[0].b, dayNumber('2025-03-23'), pairs[2].b, VENUS_END];
  discs.forEach((btn, id) => {
    const canvas = btn.querySelector('canvas');
    let hand, moved = false;
    drag(canvas, (x, y, w, h, start) => {
      if (more()) return;
      if (start) {
        moved = false;
        view.stop();
        const scene = overhead.current();
        hand = { x, y, day: view.selected, onPlanet: !paired && !id && scene &&
          Math.hypot(x - scene.x, y - scene.y) <= scene.r + 17 };
        return;
      }
      if (!hand || (!moved && Math.hypot(x - hand.x, y - hand.y) < 4)) return;
      moved = true;
      if (paired && !id) return;
      const point = hand.onPlanet ? overhead.nearest(x, y) : hand.day + (x - hand.x) / (w * .77) * VENUS_END;
      view.seek(point);
    });
    btn.addEventListener('click', event => {
      if (moved && event.detail) { moved = false; return; }
      if (more()) {
        selected[active] = view.selected;
        active = id;
        view.seek(selected[active]);
      } else if (paired && !id) {
        // Swap the pinned and live photographs without altering either date.
        selected[active] = view.selected;
        active = 1 - active;
        view.seek(selected[active]);
      } else {
        const next = dates.find(d => d > view.selected) ?? dates[0];
        view.seek(next);
      }
    });
  });
  presets.forEach((btn, i) => btn.addEventListener('click', () => {
    selected[0] = pairs[i].a;
    selected[1] = pairs[i].b;
    active = 1; view.seek(selected[active]);
  }));
  drag(chart, (x, y, w) => view.seek(VENUS_END * (x - chartPad(w)) / (w - 2 * chartPad(w))));
  function draw(index) {
    selected[active] = index;
    dialog.dataset.labPlayState = [active, ...selected].join(':');
    const detailed = more();
    const live = days[index];
    dialog.dataset.compare = String(paired);
    keep.querySelector('span').textContent = paired ? '看位置' : '留一张';
    keep.setAttribute('aria-pressed', String(paired));
    layout = panels.map((paint, id) => {
      const btn = discs[id];
      if (!detailed && !paired && !id) {
        btn.setAttribute('aria-pressed', 'false');
        btn.querySelector('.sl-v-change').textContent = '从太空看';
        btn.querySelector('.sl-v-distance').textContent = '拖动金星';
        btn.setAttribute('aria-label', '在太空中拖动金星，或点按换一天');
        return overhead.draw(index);
      }
      const which = detailed ? id : id ? active : 1 - active;
      const sample = days[selected[which]], other = days[selected[1 - which]];
      const phase = live.fraction < .06 ? '离地球很近，只露一弯细光'
        : live.fraction < .38 ? '离得近，又大又弯' : live.fraction < .6 ? '差不多一半亮' : '离得远，又小又圆';
      const distance = Math.abs(sample.distanceKm / other.distanceKm - 1) < .01
        ? '距离差不多' : sample.distanceKm < other.distanceKm ? '离地球更近' : '离地球更远';
      btn.querySelector('.sl-v-distance').textContent = paired ? distance : phase;
      btn.querySelector('.sl-v-change').textContent = paired ? (id ? '换一天' : '已定格') : '从地球看';
      if (detailed) btn.removeAttribute('aria-label');
      else btn.setAttribute('aria-label', paired && !id ? '交换定格和当前的照片' : phase + '，拖动或点按换一天');
      return paint(sample, which === active, clouds, detailed);
    });
    if (detailed) graph(chart, days, selected, active);
    presets.forEach((btn, i) => btn.setAttribute('aria-pressed', String(
      selected[0] === pairs[i].a && selected[1] === pairs[i].b)));
    const ratio = days[selected[1]].diameter / days[selected[0]].diameter;
    const comparison = selected[0] === selected[1] ? '现在是同一天'
      : Math.abs(ratio - 1) < .01 ? '两天的视直径几乎相同'
      : `B 的视直径约是 A 的 ${ratio.toFixed(2)} 倍`;
    $('.sl-hint').textContent = `同尺对照：${comparison}。点 A 或 B 再拖曲线。`;
    return [date(index), `${active ? 'B' : 'A'} · UTC 00:00`];
  }
  const lab = view.open(draw, () => ({ active, layout, dates: selected.map(date), clouds: !!clouds,
    fractions: selected.map(i => days[i].fraction), diameters: selected.map(i => days[i].diameter) }));
  if (!view.signal.aborted) atmosphere(view.signal).then(data => {
    if (data && !view.signal.aborted) { clouds = data; view.update(); }
  }).catch(() => { /* Analytic illumination still works with no image. */ });
  return lab;
}
