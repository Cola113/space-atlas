import { addMoreButton } from '../lab-play-ui.js';
import { makeFilm, exposureDay, prints } from './analemma-film.js';
import { sunPath } from './sun-path.js';
import { createViewer, drag, nearest } from './viewer.js';
import { surface, path, line, label, circle, shine, aim } from './graphics.js';
import './analemma.css';

const clock = mins => `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
const final = 668;
const ids = ['earth', 'mars'];
const theme = {
  earth: { top: '#061226', lower: '#254465', rim: '#87dfff', trail: '#bdeaff', dusk: '#654451' },
  mars: { top: '#170f18', lower: '#64392a', rim: '#ffaa69', trail: '#ffc48d', dusk: '#4a2530' },
};

function makeSky(panel) {
  const canvas = panel.querySelector('canvas');
  const get = selector => panel.querySelector(selector);
  return ({ id, minutes, samples, visible, horizon }, index) => {
    const { ctx, w, h } = surface(canvas);
    const side = !!getComputedStyle(canvas).getPropertyValue('--sun-side');
    const tone = theme[id], mars = id === 'mars';
    // The same projection and scale on both sides. The view changes only
    // when the clock or viewport changes, never when selecting a day.
    const cx = w * (side ? .295 : .5), cy = h * (side ? .5 : .52);
    const scale = Math.min(w * (side ? .54 : .87), h * (side ? .84 : .71));
    const ground = cy + horizon * scale;
    const points = samples.map(s => s.above ? { x: cx + scale * s.x, y: cy + scale * s.y } : null);
    const point = points[index], current = samples[index];

    const bg = ctx.createLinearGradient(0, 0, 0, Math.max(h * .4, Math.min(h, ground)));
    bg.addColorStop(0, tone.top);
    bg.addColorStop(1, visible === samples.length ? tone.lower : tone.dusk);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    if (side) {
      const shade = ctx.createLinearGradient(w * .44, 0, w * .76, 0);
      shade.addColorStop(0, '#080c1700'); shade.addColorStop(1, '#080c17ae');
      ctx.fillStyle = shade; ctx.fillRect(0, 0, w, h);
    }
    ctx.save();
    if (ground < h) {
      ctx.fillStyle = '#0a0f19e6';
      ctx.fillRect(0, Math.max(0, ground), w, h);
      if (ground > 0) {
        line(ctx, 0, ground, side ? w * .58 : w, ground, '#c7d7ea7f', 1.2, [3, 5]);
        if (ground < h - (side ? 18 : 70))
          label(ctx, '地平线', 10, ground + 13, '#afbece', 10, 'left');
      }
    }
    if (visible === 0) {
      label(ctx, '这个钟点全年都在地平线下', cx, cy, '#b0bdcf', side ? 11 : 15);
    } else {
      ctx.beginPath();
      ctx.rect(0, 0, w, Math.max(0, ground));
      ctx.clip();
      // Alignment ticks every ten degrees along each central ray.
      for (let i = -2; i <= 2; i++) {
        const d = Math.tan(i * Math.PI / 18) * scale;
        const half = .51 * scale;
        line(ctx, cx - half, cy + d, cx + half, cy + d, '#e7eaf217', 1, [2, 4]);
        line(ctx, cx + d, cy - half, cx + d, cy + half, '#e7eaf217', 1, [2, 4]);
      }
      // Only connect consecutive, visible observations. In particular we
      // never bridge a season of sunrise/sunset below the horizon.
      let segment = [];
      for (const p of [...points, null]) {
        if (p) segment.push(p);
        else {
          if (segment.length > 1) path(ctx, segment, tone.trail + '69', 1);
          segment = [];
        }
      }
      const interval = mars ? 14 : 7;
      for (const [i, p] of points.entries()) {
        if (!p) continue;
        const large = i % interval === 0;
        if (large) shine(ctx, p.x, p.y, Math.max(4, scale * .032), tone.rim + '80');
        const alpha = i <= index ? (large ? 'ff' : '9a') : (large ? 'ab' : '45');
        circle(ctx, p.x, p.y, large ? Math.max(1.4, scale * .007) : Math.max(.7, scale * .003), tone.trail + alpha);
      }
      if (point) {
        const { x, y } = point;
        const r = Math.max(2.8, scale * .014);
        shine(ctx, x, y, r * 7, '#ffbb5ed6');
        circle(ctx, x, y, r, '#fff6cc');
        circle(ctx, x, y, r * 2.3, '#ffdfa093', 1.1);
        aim(ctx, x, y, r * 2.4, '#ffd691');
      }
    }
    ctx.restore();

    const hst = new Date(+current.date - 10 * 3600000);
    const date = hst.toISOString().slice(0, 10).replaceAll('-', '.');
    const zone = clock(Math.round((hst.getUTCHours() * 3600 + hst.getUTCMinutes() * 60 + hst.getUTCSeconds()) / 60));
    get('.sl-s-day').textContent = current.above ? `第 ${index + 1} 天` : '太阳还在地平线下';
    get('.sl-s-date').textContent = mars ? `第${index + 1}个火星日` : date;
    get('.sl-s-clock').textContent = mars ? `${clock(minutes)} LMST` : `约 ${zone} HST`;
    get('.sl-s-alt').textContent = current.above ? `高度 ${current.altitude.toFixed(1)}°` : '地平线下';
    get('.sl-s-az').textContent = current.above ? `方位 ${current.azimuth.toFixed(1)}°` : `高度 ${current.altitude.toFixed(1)}°`;
    const difference = Math.abs(current.minutesFast).toFixed(1);
    get('.sl-s-diff').textContent = current.above
      ? `日晷${current.minutesFast > 0 ? '快' : '慢'} ${difference} 分`
      : `均时差 ${current.minutesFast > 0 ? '+' : '−'}${difference} 分`;
    get('.sl-s-count').textContent = `地平线以上 ${visible}/${samples.length}`;
    return { points, index, ground, point, current, scale };
  };
}

function panel(id, title, location) {
  return `<section class="sl-sheet sl-sun" data-sky="${id}">
    <canvas role="img" aria-label="${location}的太阳日行迹，点按叠印下一组，左右拖动可改变日期"></canvas>
    <span class="sl-viewfinder" aria-hidden="true"></span>
    <div class="sl-s-place">
      <img src="/solar-system/textures/thumbnails/${id}.webp" alt="">
      <strong>${title}</strong><span>${location}</span><b class="sl-s-day"></b>
    </div>
    <div class="sl-s-epoch"><b class="sl-s-date"></b><span class="sl-s-clock"></span></div>
    <div class="sl-s-metrics"><b class="sl-s-alt"></b><span class="sl-s-az"></span></div>
    <div class="sl-s-summary"><b class="sl-s-diff"></b><span class="sl-s-count"></span></div>
  </section>`;
}

function sunButton(time, name, x, y) {
  return `<button type="button" class="lab-play-target" data-time="${time}">
    <svg width="34" height="30" viewBox="0 0 34 30" aria-hidden="true">
      <path d="M2 26H32" stroke-width="1.5"/>
      <g transform="translate(${x} ${y})">
        <circle r="4.5" fill="currentColor"/>
        <path d="M0 -7V-9M0 7V9M7 0H9M-7 0H-9M5 -5L6.5 -6.5M5 5L6.5 6.5M-5 -5L-6.5 -6.5M-5 5L-6.5 6.5" stroke-width="1.5"/>
      </g>
    </svg>${name}</button>`;
}

export function openAnalemma(options) {
  let minutes = 720;
  let tracks = [], layout = [];
  const view = createViewer(options, {
    id: 'analemma', title: '同一时刻拍一年', eyebrow: 'ANALEMMA  /  EARTH + MARS',
    label: '两颗行星各自的一年进度', initial: exposureDay(prints * .75), max: final, duration: 10400,
    start: '年初', end: '年末', ticks: [167, 334, 501], previous: '前一个火星日', next: '后一个火星日',
    hint: '',
    options: `<label for="sl-clock">当地平太阳时 <strong>12:00</strong></label>
      <input type="range" min="240" max="1200" step="15" value="720" id="sl-clock" aria-label="两地固定的平太阳时">
      ${sunButton(360, '清晨', 10, 17)}
      ${sunButton(720, '正午', 17, 10)}
      ${sunButton(1080, '傍晚', 24, 17)}
      <button type="button" class="sl-shoot lab-play-target">
        <svg width="24" height="23" viewBox="0 0 24 23" aria-hidden="true" stroke-width="1.6">
          <path d="M2 7Q2 5 4 5H7L9 2H15L17 5H20Q22 5 22 7V18Q22 20 20 20H4Q2 20 2 18Z"/>
          <circle cx="12" cy="12.5" r="4.7"/><path d="M18 8h.5"/>
        </svg><span>拍完一年</span>
      </button>`,
    stage: panel('earth', '地球', '冒纳凯阿') + panel('mars', '火星', '盖迪兹谷'),
    notes: `<h3>每天同一时刻拍太阳 · 多次曝光模拟</h3>
      <p>相机固定，日期在变。两张底片各自将一年分成 64 段，叠放在每个间隔点拍到的太阳。点画面可再拍四分之一年，左右拖动可以倒带。较亮的太阳表示当前一天。太阳大小与光晕为示意。</p>
      <p>底部是方位提示用的地貌拼景，不是该日实拍、实际视场或当地地平线。复用图鉴的地球冒纳凯阿艺术重建和火星好奇号 PIA26410 拼接地表（原全景底部含补绘）。山脊和云海取自图鉴全景，天色和尘雾由程序绘制。展开更多可检查完整投影和真实取样。</p>
      <h3>为什么一边是 8，一边像水滴？</h3>
      <p>在同一个地点，每天固定一个钟点，记下太阳中心在天空中的位置。自转轴倾斜带来季节变化，加上行星沿椭圆轨道时快时慢，日晷会走在平均时钟之前或之后。地球留下不对称的 8 字；火星轨道更扁，快慢差别更明显，日行迹像一滴水。试着把钟点往清晨拖。</p>
      <h3>两只行星钟</h3>
      <p>两地都固定当地平太阳时（LMST），不是随着日晷走的真太阳时。冒纳凯阿 19.82°N、155.47°W 的夏威夷标准时 HST 约比当地平太阳时快 22 分钟。盖迪兹谷 4.85°S、137.41°E 依 NASA Mars24 换算，火星 1 个平太阳日约等于地球 24 小时 39 分 35 秒。均时差就是日晷与平均时钟的读数差，正值表示日晷快，按各自行星的分钟计。</p>
      <p>地球从 2025 年 1 月 1 日起每天取一点，共 365 个。火星从包含 2025 年 1 月 1 日 00:00 UTC 的当地日开始，每个平太阳日取一点，一年约 668.6 个火星日，共取 669 个样本。亮点在地球每 7 天、火星每 14 个火星日标一次。底部同步的是各自年进度，不是同一 UTC 时刻。火星日序号不代表探测任务日。</p>
      <h3>模拟的固定镜头</h3>
      <p>复用图鉴落点及 Astronomy Engine 2.1.19、IAU 姿态。切平面投影，两侧角尺相同，中心横轴和纵轴上每格为 10°。每次改变钟点才调整取景；一年内镜头固定。太阳中心在几何地平线以下的点不画，也不跨越缺口连线。未模拟地形、天气、折射与光行时。光点大小与天色为示意，非实拍或可见性预报。</p>`,
    links: [['https://science.nasa.gov/image-article/apod-2025-june-21-two-worlds-two-analemmas/', 'NASA · 两颗行星的日行迹'],
      ['https://www.giss.nasa.gov/tools/mars24/help/algorithm.html', 'NASA GISS · 火星时钟'],
      ['https://aa.usno.navy.mil/faq/eqtime', '美国海军天文台 · 均时差']],
  });
  const { $ } = view;
  const hours = $('#sl-clock');
  const dialog = $('.sl-head').closest('dialog');
  const more = addMoreButton($('.sl-info'), view.signal, view.update);
  const shutter = $('.sl-shoot');
  const shoot = (complete = false) => {
    const day = view.selected;
    const next = day === final ? 0 : complete ? final
      : [1, 2, 3, 4].map(q => exposureDay(q * prints / 4)).find(x => x > day);
    view.seek(next);
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      for (const el of dialog.querySelectorAll('.sl-viewfinder')) {
        el.animate([{ opacity: 1, transform: 'scale(.97)' }, { opacity: 0, transform: 'scale(1)' }],
          { duration: 330, easing: 'ease-out' });
      }
    }
  };
  shutter.addEventListener('click', () => shoot(true));
  function setHour(value) {
    minutes = value;
    view.stop();
    view.update();
  }
  hours.addEventListener('input', () => setHour(hours.valueAsNumber));
  const presets = [360, 720, 1080].map(time => $(`[data-time="${time}"]`));
  for (const btn of presets) btn.addEventListener('click', () => setHour(Number(btn.dataset.time)));
  const renderers = ids.map((id, i) => {
    const el = $(`[data-sky="${id}"]`);
    const canvas = el.querySelector('canvas');
    const film = makeFilm(el, id, view);
    const chart = makeSky(el);
    let gesture = null;
    drag(canvas, (x, y, w, h, start) => {
      const data = layout[i];
      if (!more()) {
        if (start) { view.stop(); gesture = { x, y, day: view.selected, moved: false }; return; }
        if (!gesture || (!gesture.moved && Math.hypot(x - gesture.x, y - gesture.y) < 5)) return;
        gesture.moved = true;
        view.seek(gesture.day + final * (x - gesture.x) / (w * .8));
        return;
      }
      const day = nearest(data.points, x, y, data.index);
      if (day >= 0) view.seek(day * final / (data.points.length - 1));
    });
    canvas.addEventListener('pointerup', e => {
      if (e.isPrimary && !more() && gesture && !gesture.moved) shoot();
      gesture = null;
    });
    canvas.addEventListener('lostpointercapture', () => { gesture = null; });
    return (...args) => more() ? chart(...args) : film(...args);
  });

  function draw(index) {
    const at = i => Math.round(index / final * (tracks[i].samples.length - 1));
    if (tracks[0]?.minutes !== minutes) tracks = ids.map(id => sunPath(id, minutes));
    layout = renderers.map((render, i) => render(tracks[i], at(i), index));
    shutter.querySelector('span').textContent = index === final ? '从头拍' : '拍完一年';
    hours.value = String(minutes);
    hours.style.setProperty('--fill', `${(minutes - 240) / 960 * 100}%`);
    hours.setAttribute('aria-valuetext', clock(minutes));
    $('.sl-options strong').textContent = clock(minutes);
    for (const btn of presets) btn.setAttribute('aria-pressed', String(minutes === Number(btn.dataset.time)));
    const incomplete = tracks.some(t => t.visible < t.samples.length);
    dialog.dataset.labPlayState = minutes + ':' + index;
    $('.sl-hint').textContent = incomplete
      ? '只画地平线上方的太阳。拖向正午，补齐两条轨迹。'
      : '拖动钟点，看地球的 8 字和火星的水滴怎样转动。';
    return [`${(100 * index / final).toFixed(1)}%`, '各自的年进度'];
  }
  return view.open(draw, () => ({ minutes, paths: layout.map(({ index, current, point, ground, scale }, i) => ({
    index, date: current.date.toISOString(), altitude: current.altitude, point, ground, scale, visible: tracks[i].visible,
  })) }));
}

export { observation } from '../observing/analemma.js';
