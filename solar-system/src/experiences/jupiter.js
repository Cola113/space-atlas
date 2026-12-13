import { addMoreButton } from '../lab-play-ui.js';
import { HST_START, HST_END, JOVIAN_TARGETS } from './jupiter-geometry.js';
import { createJupiterScope } from './jupiter-scope.js';
import './jupiter.css';

const names = { io: '木卫一', europa: '木卫二', callisto: '木卫四' };
const stamp = t => new Date(Math.round(t / 1000) * 1000).toISOString().slice(11, 19);
const setText = (el, text) => { if (el.textContent !== text) el.textContent = text; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const speed = 60;
const info = `
  <h2>为什么影子先到了？</h2>
  <p>太阳和地球的方向略有偏差。月亮截住阳光，影子落在云顶；站在地球看，月亮和自己的影子不一定重合。切到木卫二，试试前后两个时刻。</p>
  <h3>哈勃的两次观测 · 2015.01.24</h3>
  <p><b>06:28 UT</b>　木卫一和木卫四在木星盘面前，木卫二的影子已经抵达。此时能看到三道影子。</p>
  <p><b>07:10 UT</b>　木卫二也进入盘面，但木卫一的影子已经离开。此时能看到三颗卫星、两道影子。</p>
  <a href="https://science.nasa.gov/missions/hubble/hubble-captures-rare-triple-moon-conjunction/" target="_blank" rel="noreferrer">对照 NASA / Hubble 实拍 ↗</a>
  <h3>这是推算，不是录像</h3>
  <p>时间轴标的是地心接收 UTC。按地球接收时和光离开木星时的位置迭代求出约 36 分 22 秒的单程光行时，再用光离开木星的时刻计算木星、卫星与投影。自由视角沿用这组时刻。</p>
  <p>Astronomy Engine 2.1.19（伽利略卫星采用 IMCCE L1.2 模型），木星按扁球、卫星按实尺度绘制，投影依有限太阳圆面和球形卫星计算。木星云图及卫星补全纹理用于辨认，不对应当天云况或哈勃滤镜。</p>
  <p class="jl-size"></p>
  <p>正交望远镜近似，未单独修正各卫星光程、像差或哈勃轨道位置。只统计这三颗卫星在当前方向上与木星盘面重叠的本体及可见的影轴中心，画外也计入。接触时刻与亮度不是精密预报。</p>
  <a href="https://github.com/cosinekitty/astronomy/blob/master/source/js/astronomy.ts" target="_blank" rel="noreferrer">Astronomy Engine · JupiterMoons ↗</a>
  <h3>自由观测</h3>
  <p>轻点一颗卫星或黑影，同色光圈会同时标出它们；点「从太阳看」，从阳光照来的方向再看一次。镜头平行于木星到太阳的方向，并非太阳上的实拍。画面里的星光背景和定位圈仅作示意。展开更多后，点天体或上、下标注可看局部。拖动旋转，滚轮或双指缩放，右键或双指平移。「全景」随时回到地球视角。键盘聚焦望远镜后可用方向键和加减号，0 复位。</p>`;

function createDialog() {
  const root = document.createElement('dialog');
  root.className = 'jupiter-lab';
  root.setAttribute('aria-label', '三卫凌木 · 哈勃观测时刻模拟');
  root.innerHTML = `
    <header>
      <button data-jl="exit" aria-label="返回实验室">
        <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true"><path d="M17 10H3m6-6-6 6 6 6"/></svg>
        <span>返回实验室</span>
      </button>
      <h1>谁的影子？<small>木星 · 三卫凌木模拟</small></h1>
      <div class="jl-tools">
        <button data-jl="labels" aria-pressed="true">标注</button>
        <button data-jl="home" aria-label="全景，回到地球视角">全景</button>
        <button data-jl="info" aria-label="观测资料" aria-expanded="false" aria-controls="jl-info">
          <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="8"/><path d="M10 5v2m0 2v6"/></svg>
        </button>
      </div>
    </header>
    <main class="jl-main">
      <div class="jl-field">
        <canvas aria-label="木星望远镜。拖动旋转，滚轮或双指缩放，按 0 回正。" tabindex="0"></canvas>
        <div class="jl-overlays" aria-hidden="true">${JOVIAN_TARGETS.map(id =>
          ['body', 'shadow'].map(kind => `<div data-jl-target="${id}-${kind}" class="jl-tag jl-${kind}" hidden><i></i><span></span></div>`).join('')
        ).join('')}</div>
        <div class="jl-pairs">
          ${JOVIAN_TARGETS.map(id => ['body', 'shadow'].map(kind =>
            `<div class="jl-spot" data-jl-spot="${id}-${kind}" data-kind="${kind}" hidden>
              <span aria-hidden="true">${names[id]}${kind === 'shadow' ? '的影子' : ''}</span>
              ${kind === 'shadow' ? '<button type="button" aria-label="找出这团影子的主人">?</button>' : ''}
            </div>`).join('')).join('')}
        </div>
        <output class="jl-status">正在展开木星云带…</output>
      </div>
      <div class="jl-sight">
        <button type="button" data-jl="sun" aria-pressed="false">
          <span class="jl-sun-icon" aria-hidden="true"></span><span>从太阳看</span>
        </button>
        <span class="jl-find" role="status"></span>
      </div>
      <section class="jl-counts" aria-label="当前盘面">
        <div class="jl-date">2015.01.24 UTC<span> · 模拟</span></div>
        <div><span class="jl-body">木星前 <b></b> 颗卫星</span><span class="jl-shadow"><b></b> 个影子</span></div>
        <span class="jl-bearing"></span>
      </section>
      <div class="jl-targets" role="group" aria-label="跟看一颗卫星和它的影子">
        ${JOVIAN_TARGETS.map(id => `<button class="lab-play-target" data-jl-moon="${id}" aria-label="跟看${names[id]}" aria-pressed="false">
          <img src="/solar-system/textures/thumbnails/${id}.webp" alt=""><span>${names[id]}</span>
        </button>`).join('')}
      </div>
      <div class="jl-optics">
        <button data-jl="plus" aria-label="放大">+</button>
        <span></span>
        <button data-jl="minus" aria-label="缩小">−</button>
      </div>
      <div class="jl-readout">
        <div class="jl-note"></div>
        <div class="jl-hint">点名字跟看 · 拖动旋转 · <span>滚轮或</span>双指缩放</div>
      </div>
    </main>
    <footer>
      <div class="jl-times">
        <span>地球接收 <time></time></span>
        <span class="jl-light"></span>
        <span>木星反射 <time></time></span>
      </div>
      <div class="jl-clock">
        <button data-jl="start" aria-label="回到哈勃 06:28 观测时刻"><span class="jl-simple">最初</span><span class="jl-precise">06:28</span></button>
        <input type="range" min="0" max="${(HST_END - HST_START) / 1000}" step="1" value="0" aria-label="地球接收时间 UTC">
        <button data-jl="end" aria-label="跳到哈勃 07:10 观测时刻"><span class="jl-simple">42 分后</span><span class="jl-precise">07:10</span></button>
        <button data-jl="play" aria-pressed="false">播放 60×</button>
      </div>
    </footer>
    <aside id="jl-info" role="region" aria-label="观测资料" hidden>
      <div><span>观测资料</span><button data-jl="hide" aria-label="关闭观测资料">×</button></div>
      ${info}
    </aside>`;
  return root;
}

function createMarkers(root) {
  const nodes = [...root.querySelectorAll('[data-jl-target]')];
  const byKey = new Map(nodes.map(n => [n.dataset.jlTarget, n]));
  const positions = [];
  function paint({ width, height, markers, tracking }, selected, labels, side) {
    positions.length = 0;
    const painted = new Set();
    for (const kind of ['body', 'shadow']) {
      const sign = kind === 'body' ? -1 : 1;
      const targets = markers.filter(m => m.kind === kind && m.x > side && m.x < width - side && m.y > 0 && m.y < height)
        .sort((a, b) => a.x - b.x);
      const tags = [];
      // Pass once from each limb: separate the chips without ever moving
      // either endpoint at the actual satellite / cloud-top intersection.
      let edge = side + 6;
      for (const m of targets) {
        const active = m.id === selected;
        const position = { ...m };
        positions.push(position);
        if (!labels || (tracking && !active)) continue;
        const span = active ? (kind === 'shadow' ? 88 : 54) : (kind === 'shadow' ? 62 : 48);
        const x = Math.max(m.x, edge + span / 2);
        const y = clamp(m.y + sign * (m.r + clamp(height * .116, 38, 70)), 15, height - 15);
        tags.push({ m, position, x, y, span, active });
        edge = x + span / 2 + 6;
      }
      edge = width - side - 6;
      for (const { m, position, x: desired, y, span, active } of tags.reverse()) {
        const x = Math.min(desired, edge - span / 2);
        const distance = Math.hypot(x - m.x, y - m.y);
        if (x - span / 2 < side || distance < m.r + 16) continue;
        edge = x - span / 2 - 6;
        const label = names[m.id] + (kind === 'shadow' ? active ? '的影子' : '影' : '');
        const node = byKey.get(m.id + '-' + kind);
        position.box = { x, y, span };
        painted.add(node);
        node.hidden = false;
        node.classList.toggle('jl-selected', active);
        node.style.transform = 'translate(' + x + 'px,' + y + 'px)';
        const line = node.firstElementChild;
        line.style.width = distance - m.r - 5 + 'px';
        line.style.transform = 'rotate(' + Math.atan2(m.y - y, m.x - x) + 'rad)';
        setText(node.lastElementChild, label);
      }
    }
    for (const node of nodes) if (!painted.has(node)) node.hidden = true;
  }
  function hit(x, y) {
    return positions.find(m => m.box && Math.abs(m.box.x - x) < m.box.span / 2 && Math.abs(m.box.y - y) <= 17)
      || positions.map(m => ({ ...m, distance: Math.hypot(m.x - x, m.y - y) }))
        .filter(m => m.distance <= Math.max(20, m.r)).sort((a, b) => a.distance - b.distance)[0];
  }
  return { paint, hit };
}

export function openJupiterShadows({ signal, onClose }) {
  signal?.throwIfAborted();
  const root = createDialog();
  const events = new AbortController();
  const $ = sel => root.querySelector(sel);
  const button = id => $('[data-jl="' + id + '"]');
  const listen = (el, type, callback) => el.addEventListener(type, callback, { signal: events.signal });
  const canvas = $('canvas'), input = $('input'), details = $('#jl-info');
  const markers = createMarkers(root);
  const status = $('.jl-status'), play = button('play');
  const moonButtons = [...root.querySelectorAll('[data-jl-moon]')];
  const times = root.querySelectorAll('time');
  let raf = 0, previous = null, playing = false, epoch = HST_START, frame;
  let selected = 'io', labels = true, side = 0, scope, observer;
  const spots = [...root.querySelectorAll('[data-jl-spot]')];
  const quizzes = spots.filter(s => s.dataset.kind === 'shadow');
  for (const quiz of quizzes) {
    listen(quiz.querySelector('button'), 'click', () => follow(quiz.dataset.jlSpot.split('-')[0], 'pair'));
  }
  const more = addMoreButton(button('info'), events.signal, () => invalidate());
  function dispose() {
    if (events.signal.aborted) return;
    signal?.removeEventListener('abort', dispose);
    cancelAnimationFrame(raf);
    observer?.disconnect();
    events.abort();
    root.close();
    root.remove();
  }
  function close() {
    if (events.signal.aborted) return;
    dispose();
    onClose();
  }
  const invalidate = () => {
    if (!events.signal.aborted && !raf && !document.hidden) raf = requestAnimationFrame(draw);
  };
  function draw(now) {
    raf = 0;
    if (playing && previous !== null) {
      const dt = now - previous;
      if (dt > 0 && dt <= 1000) epoch = Math.min(epoch + dt * speed, HST_END);
      if (epoch >= HST_END) playing = false;
    }
    previous = playing ? now : null;
    frame = scope.draw(Math.round(epoch), now);
    const { sample, projection, earth, zoom, tracking } = frame;
    const { reception, emission } = sample;
    const delay = Math.round((reception - emission) / 1000);
    markers.paint(frame, selected, labels && more(), side);
    setText(times[0], stamp(reception));
    setText(times[1], stamp(emission));
    setText($('.jl-light'), '← ' + Math.floor(delay / 60) + '分' + delay % 60 + '秒');
    setText($('.jl-counts .jl-body b'), String(projection.bodies));
    setText($('.jl-counts .jl-shadow b'), String(projection.shadows));
    setText($('.jl-bearing'), earth ? '地球视角 · 模拟' : frame.sunlight ? '阳光方向 · 模拟' : '自由视角 · 模拟');
    setText($('.jl-optics span'), +zoom.toFixed(1) + '×');
    const m = projection.rows.find(m => m.id === selected);
    if (!more()) {
      // A label at the nearest black patch would give the wrong answer:
      // Callisto's shadow starts immediately next to Io. Highlight the
      // physical projected pair, including in the lighting comparison.
      for (const spot of spots) {
        const item = frame.markers.find(marker => marker.id + '-' + marker.kind === spot.dataset.jlSpot);
        const active = tracking && selected === item?.id;
        spot.hidden = !item || item.x < side || item.x > frame.width - side || item.y < 0 || item.y > frame.height
          || (!active && (tracking || item.kind === 'body'));
        if (spot.hidden) continue;
        // The physical penumbra can overlap another moon; the interactive
        // ring belongs to the dark centre, not to that neighbouring body.
        const dark = item.kind === 'shadow';
        const nearest = dark ? Math.min(...frame.markers.filter(p => p.kind === 'body' && p.id !== item.id)
          .map(p => Math.hypot(item.x - p.x, item.y - p.y) - p.r)) : Infinity;
        const radius = dark ? Math.max(4, Math.min(item.r * .76 + 3, nearest - 2)) : Math.max(10, item.r + 5);
        if (dark) {
          const quiz = spot.querySelector('button');
          quiz.hidden = !!active || !earth || frame.turning || item.y + radius + 60 > frame.height;
          spot.style.setProperty('--qx', (clamp(item.x, side + 24, frame.width - side - 24) - item.x) + 'px');
          spot.style.setProperty('--qy', (radius + 14) + 'px');
        }
        spot.style.setProperty('--r', radius + 'px');
        spot.style.setProperty('--shift', (clamp(item.x, side + 57, frame.width - side - 57) - item.x) + 'px');
        spot.style.transform = 'translate(' + item.x + 'px,' + item.y + 'px)';
        spot.classList.toggle('jl-match', !!active);
      }
      button('sun').setAttribute('aria-pressed', String(frame.sun));
      setText(button('sun').lastElementChild, frame.sun ? '从地球看' : '从太阳看');
      const answer = frame.turning ? '换个角度…'
        : tracking && !m.shadowCentre ? names[selected] + '的影子离开了'
        : frame.sunlight ? '卫星挡住了自己的影子'
        : !tracking ? (earth ? '点黑影，找卫星' : '自由观察')
        : !m.visible ? names[selected] + '被挡住了'
        : !m.shadowSeen ? '影子被挡住了'
        : !m.inFront ? names[selected] + '的影子先到了'
        : '这是' + names[selected] + '的影子';
      setText($('.jl-find'), answer);
    }
    if (!details.hidden) {
      const diameter = km => Math.round(km).toLocaleString('zh-CN') + ' km';
      const umbra = m.shadow.shadowDiameterKm ? '此时本影垂直影轴的截面直径约为 ' +
        diameter(m.shadow.shadowDiameterKm) + '，不是云顶投影的长轴。' : '此时影轴没有与木星相交。';
      setText($('.jl-size'), names[m.id] + ' 平均直径约 ' + diameter(m.sat.radiusKm * 2) + '。' + umbra);
    }
    const bodyStatus = !m.visible ? '本体被遮住' : m.inFront ? '本体在盘前' : '本体在盘外';
    const shadowStatus = m.shadowSeen ? '影子落在云顶' : m.shadowCentre ? '影子不可见' : '影子已离开';
    setText($('.jl-note'), names[m.id] + ' · ' + bodyStatus + '，' + shadowStatus);
    for (const b of moonButtons) {
      b.setAttribute('aria-pressed', String(tracking?.id === b.dataset.jlMoon));
      b.classList.toggle('jl-tracking', tracking?.id === b.dataset.jlMoon);
    }
    root.dataset.view = earth ? 'earth' : frame.sunlight ? 'sun' : frame.turning ? 'turning' : 'free';
    root.dataset.tracking = tracking?.kind || '';
    root.dataset.zoom = zoom.toFixed(3);
    root.dataset.selected = selected;
    play.setAttribute('aria-pressed', String(playing));
    setText(play, playing ? '暂停' : (epoch >= HST_END ? '重播' : '播放') + (more() ? ' 60×' : ' ▶'));
    const seconds = Math.round((epoch - HST_START) / 1000);
    root.dataset.labPlayState = [selected, tracking?.kind || 'all', seconds].join(':');
    input.value = seconds;
    input.setAttribute('aria-valuetext', stamp(reception) + ' UTC');
    input.style.setProperty('--jl-progress', 100 * seconds / input.max + '%');
    if (playing) invalidate();
  }
  function seek(next) {
    epoch = clamp(next, HST_START, HST_END);
    playing = false;
    previous = null;
    invalidate();
  }
  function showInfo(open) {
    details.hidden = !open;
    button('info').setAttribute('aria-expanded', String(open));
    if (open) { seek(epoch); details.scrollTop = 0; }
    button(open ? 'hide' : 'info').focus({ preventScroll: true });
  }
  function dismiss() {
    if (!details.hidden) showInfo(false);
    else close();
  }
  function follow(id, kind) {
    const same = frame?.tracking?.id === id && frame.tracking.kind === kind;
    selected = id;
    if (same) scope.home();
    else scope.track(id, kind);
  }
  signal?.addEventListener('abort', dispose, { once: true });
  document.body.append(root);
  try {
    root.showModal();
    scope = createJupiterScope(canvas, events.signal, invalidate, failed => {
      status.hidden = !failed;
      if (failed) status.textContent = '部分纹理未加载，暂用纯色显示。';
      root.dataset.ready = String(!failed);
      invalidate();
    });
    const resize = () => {
      const list = $('.jl-targets');
      side = getComputedStyle(list).position === 'absolute' ? list.getBoundingClientRect().right + 8 : 0;
      scope.resize(side);
    };
    observer = new ResizeObserver(resize);
    observer.observe(canvas);
    observer.observe($('.jl-targets'));
    resize();
    listen(root, 'close', close);
    listen(root, 'cancel', event => { event.preventDefault(); dismiss(); });
    listen(button('exit'), 'click', close);
    listen(button('info'), 'click', () => showInfo(details.hidden));
    listen(button('hide'), 'click', () => showInfo(false));
    listen(button('home'), 'click', scope.home);
    listen(button('sun'), 'click', scope.compareLight);
    listen(button('labels'), 'click', () => {
      labels = !labels;
      button('labels').setAttribute('aria-pressed', String(labels));
      invalidate();
    });
    listen(button('plus'), 'click', () => scope.zoom(1.4));
    listen(button('minus'), 'click', () => scope.zoom(1 / 1.4));
    listen(button('start'), 'click', () => seek(HST_START));
    listen(button('end'), 'click', () => seek(HST_END));
    listen(input, 'input', () => seek(HST_START + 1000 * input.valueAsNumber));
    listen(play, 'click', () => {
      if (epoch >= HST_END) epoch = HST_START;
      playing = !playing;
      previous = null;
      invalidate();
    });
    for (const b of moonButtons) listen(b, 'click', () => follow(b.dataset.jlMoon, 'pair'));
    listen(document, 'visibilitychange', () => {
      previous = null;
      if (document.hidden) { cancelAnimationFrame(raf); raf = 0; }
      else invalidate();
    });
    listen(root, 'keydown', event => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        dismiss();
      } else if (event.target === canvas && !event.ctrlKey && !event.altKey && !event.metaKey) {
        const step = .04;
        const action = {
          ArrowRight: () => scope.turn(step, 0), ArrowLeft: () => scope.turn(-step, 0),
          ArrowUp: () => scope.turn(0, -step), ArrowDown: () => scope.turn(0, step),
          '+': () => scope.zoom(1.2), '=': () => scope.zoom(1.2),
          '-': () => scope.zoom(1 / 1.2), '0': scope.home,
        }[event.key];
        if (action) { event.preventDefault(); action(); }
      }
    });
    let touch = null;
    listen(canvas, 'pointerdown', e => {
      touch = e.isPrimary && e.button === 0 ? [e.clientX, e.clientY, e.pointerId] : null;
    });
    listen(canvas, 'pointermove', e => {
      if (!touch && e.pointerType === 'mouse') {
        const rect = canvas.getBoundingClientRect();
        canvas.style.cursor = markers.hit(e.clientX - rect.x, e.clientY - rect.y) ? 'pointer' : '';
      }
      if (touch && Math.hypot(e.clientX - touch[0], e.clientY - touch[1]) > 6) touch = null;
    });
    listen(canvas, 'pointercancel', () => { touch = null; });
    listen(canvas, 'pointerup', e => {
      if (touch?.[2] !== e.pointerId) return;
      touch = null;
      const { x, y } = canvas.getBoundingClientRect();
      const match = markers.hit(e.clientX - x, e.clientY - y);
      if (match) follow(match.id, more() ? match.kind : 'pair');
    });
    invalidate();
  } catch (error) {
    dispose();
    throw error;
  }
  return {
    dispose,
    snapshot: () => frame && ({
      reception: frame.sample.reception, emission: frame.sample.emission,
      bodies: frame.projection.bodies, shadows: frame.projection.shadows,
      selected, playing, labels, earth: frame.earth, zoom: frame.zoom,
      direction: frame.direction.toArray(), tracking: frame.tracking && { ...frame.tracking },
      markers: frame.markers.map(m => ({ ...m })),
    }),
  };
}

export { observation } from '../observing/jupiter.js';
