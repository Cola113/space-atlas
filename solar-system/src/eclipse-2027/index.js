import { addMoreButton } from '../lab-play-ui.js';
import { createOpticsDialog, makePlayback } from '../optics/dialog.js';
import { attachGlobe } from './globe.js';
import { drawRegion } from './render.js';
import { groundScene } from './scene.js';
import { boundaries, clamp, coordinateText, durationText, forecast, initialIndex, samples } from './model.js';
import './style.css';

const labels = { north: '北界', center: '中心线', south: '南界' };
const last = samples.length - 1;
const x = index => index / last * 100;
const y = seconds => 100 - (seconds - 180) / 240 * 100;
const line = samples.map((sample, index) => `${x(index)},${y(sample.seconds)}`).join(' ');
// Each shortcut is a real sample on the centre line, not a local forecast.
const stops = [['08:40', '大西洋'], ['10:00', '北非'], ['11:40', '印度洋']];
const timeline = `
  <div class="umbra-plot">
    <span class="umbra-scale" aria-hidden="true"><span>7 分</span><span>3 分</span></span>
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      <defs><linearGradient id="umbra-fade" x1="0" y1="0" x2="0" y2="100%">
        <stop offset="0" stop-color="#ffca75" stop-opacity=".34"/>
        <stop offset="1" stop-color="#ffca75" stop-opacity=".03"/>
      </linearGradient></defs>
      <polygon points="0,100 ${line} 100,100" fill="url(#umbra-fade)"/>
      <polyline points="${line}" fill="none" stroke="#ffda91" stroke-width="1.75" vector-effect="non-scaling-stroke"/>
    </svg>
    <i class="umbra-reference"></i><i class="umbra-cursor"></i>
    <input id="umbra-time" type="range" min="0" max="${last}" step="1" aria-label="全食带时间，每步 2 分钟">
  </div>
  <div class="umbra-axis"><span>08:26</span><span>拖动曲线 · 每步 2 分钟</span><span>11:48</span></div>`;

const content = `
<div class="umbra-panel">
  <figure class="umbra-scene">
    <canvas role="img" aria-label="当地日食模拟"></canvas>
    <figcaption>
      <span class="umbra-here"></span><strong class="umbra-caption"></strong>
      <time class="umbra-clock"></time>
    </figcaption>
    <div class="umbra-duration"></div>
    <span class="umbra-cover"></span>
    <button type="button" class="umbra-enlarge" aria-pressed="false">看特写</button>
    <span class="umbra-fallback">影像未载入 · 简化示意</span>
    <span class="umbra-gesture" aria-hidden="true">‹　拖动查看食相　›</span>
  </figure>
  <figure class="umbra-map">
    <canvas tabindex="0" aria-label="可旋转的日全食预测食带地球仪。点选食带或按左右键换时刻，加减键缩放，Home 键复位。"></canvas>
    <div class="umbra-tools" role="group" aria-label="地球仪缩放">
      <button type="button" data-zoom="in" aria-label="放大食带">+</button>
      <button type="button" data-zoom="out" aria-label="缩小食带">−</button>
      <button type="button" data-zoom="reset">全景</button>
      <span data-scale>1×</span>
    </div>
    <div class="umbra-loading" role="status">载入地球底图…</div>
    <span class="umbra-pin">金圈是观测点 · 点食带换位置</span>
    <figcaption>点食带选时刻 · 拖地球旋转 · 滚轮或双指缩放</figcaption>
  </figure>
  <section class="umbra-data" aria-label="全食带取样">
    <div class="umbra-reading">
      <div><span><span class="umbra-wide">世界时 </span>UT</span><strong data-time></strong></div>
      <div><span>中心线<span class="umbra-wide">全食时长</span></span><strong data-duration></strong></div>
    </div>
    <div class="umbra-stops" role="group" aria-label="月影经过的地方">
      ${stops.map(([time, name]) => {
        const i = samples.findIndex(row => row.time === time);
        return `<button class="lab-play-target" type="button" data-sample="${i}" aria-label="到${name}看日全食">
          <canvas width="192" height="96" aria-hidden="true"></canvas>${name}</button>`;
      }).join('')}
    </div>
    ${timeline}
    <div class="umbra-actions">
      <button type="button" data-step="-1" aria-label="前 2 分钟">− 2 分</button>
      <button type="button" class="optics-play"></button>
      <div class="umbra-film">
        <canvas aria-hidden="true"></canvas>
        <input id="umbra-phase" type="range" min="0" max="1000" value="500" aria-label="拖动查看当地日食过程">
      </div>
      <button type="button" data-step="1" aria-label="后 2 分钟">+ 2 分</button>
    </div>
    <div class="umbra-compare">
      <span data-delta></span><button type="button" data-pin>以此刻为参照</button>
    </div>
    <div class="umbra-geo-head"><span>点坐标放大</span><b data-width></b></div>
    <div class="umbra-coordinates" role="group" aria-label="选择食带位置">
      ${boundaries.map(name => `<button type="button" data-boundary="${name}" aria-pressed="false"><span>${labels[name]}</span><b></b></button>`).join('')}
    </div>
  </section>
</div>
<div class="umbra-credits">
  <span class="umbra-warning">逐点预测，非当地观测指引。请勿裸眼直视太阳。</span>
  <span class="umbra-safety">2027 遮挡模拟 · NASA 2024 影像　请勿裸眼直视太阳</span>
  <a href="${forecast.source}" target="_blank" rel="noreferrer">${forecast.credit}</a>
</div>
<details class="optics-note">
  <summary>为什么最长全食和食甚不在同一刻？ · 数据与边界</summary>
  <p>最长全食看的是月影遮住太阳多久，食甚看的是月影轴何时最靠近地心。NASA 这份预测中，最长全食在 10:00:21 UT，持续 6 分 23.2 秒；食甚在 10:06:37.7 UT，中心线全食持续 6 分 22.6 秒。</p>
  <p>月影从大西洋越过北非，进入印度洋。亮线代表已经过的中心线，虚线代表后续路径。球面和标记为位置示意，不是月影的精确形状。时长只对应中心线，不适用于北界、南界或附近城市。食带宽度来自原表，不按屏幕上的连线测量。</p>
  <p>“收起”回到所选时刻的中心线地点，不随月影移动，也不是北界或南界视角。在这个固定海平面位置，使用 Astronomy Engine 2.1.19 独立求当地日食接触和食甚时刻，按站心日月视位置和图鉴球面半径绘制，天顶朝上，不计大气折射和月缘地形。与上表的时标、历表、半径略有不同，两种模型的时刻和时长可能相差数秒。</p>
  <p>长焦视野跟踪太阳，日月等倍放大。遮挡百分比按投影平面中两个圆盘的重叠面积占日面的比例计算，不能直接换算成亮度。日冕取自 2024 年 4 月 8 日<a href="https://science.nasa.gov/solar-system/skywatching/april-8-total-solar-eclipse-through-the-eyes-of-nasa/" target="_blank" rel="noreferrer">达拉斯日全食照片（NASA / Keegan Barber）</a>，日面取自同日<a href="https://sdo.gsfc.nasa.gov/assets/img/browse/2024/04/08/20240408_184038_4096_HMII.jpg" target="_blank" rel="noreferrer">NASA / SDO 的 HMI 连续谱观测</a>，经裁切、缩小、暖色映射与模拟曝光。黑子、日冕细节和影像朝向仅展示历史外观，无法预报 2027 年的模样。拖动条在全食附近放慢，首尾仅演示太阳中心高于地平线 0.35° 的部分。金圈标出固定位置，暗斑在原表时段内按中心线取样插值，大小和形状不代表实际影区。</p>
  <p>按 GSFC 表的 WGS84 坐标绘制，球面正射投影。仅取 08:26 至 11:48 UT 的 102 个两分钟采样点，连线只作引导。最后一行没有北界，不补画。表用 ΔT = 71.7 秒，未计月缘地形，边界和时长可能有约 1 至 3 千米、1 至 3 秒偏差。</p>
  <p><a href="https://eclipse.gsfc.nasa.gov/SEhelp/SEglossary.html" target="_blank" rel="noreferrer">NASA 日食术语</a> ·
  <a href="https://science.nasa.gov/eclipses/safety/" target="_blank" rel="noreferrer">安全观测</a> ·
  <a href="https://www.solarsystemscope.com/textures/" target="_blank" rel="noreferrer">Solar System Scope 日间底图</a>（<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>，重投影并调整明暗）</p>
</details>`;

export function openEclipse2027({ signal, onClose } = {}) {
  if (signal?.aborted) return { dispose() {} };
  const { dialog, events, dispose } = createOpticsDialog({
    id: 'eclipse-2027', title: '追着月影看日全食', eyebrow: '2027.08.02   /   日全食预测',
    content, signal, onClose,
  });
  const $ = selector => dialog.querySelector(selector);
  const slider = $('#umbra-time'), button = $('.optics-play');
  const enlarge = $('.umbra-enlarge');
  enlarge.addEventListener('click', () => {
    const closeup = dialog.toggleAttribute('data-closeup');
    enlarge.setAttribute('aria-pressed', String(closeup));
    enlarge.textContent = closeup ? '看地图' : '看特写';
  }, events);
  const coordinates = [...dialog.querySelectorAll('[data-boundary]')];
  const steps = [...dialog.querySelectorAll('[data-step]')];
  const places = [...dialog.querySelectorAll('[data-sample]')];
  const more = addMoreButton($('[data-dismiss]'), events.signal, () => {
    pause();
    if (more()) {
      ground.hide();
      map.update(index, focus);
    } else {
      showScene();
      map.update(index, 'center');
    }
  });
  const early = samples.findIndex(row => row.time === '09:00');
  let index = initialIndex, reference = early;
  let focus = 'center', cursor = index, playing = false;
  const pause = makePlayback({
    button, events, speed: () => more() ? 4 : 1000/12,
    advance(delta) {
      if (!more()) {
        ground.seek(ground.position + delta);
        return ground.position < 1000;
      }
      cursor = Math.min(last, cursor + delta);
      if (Math.floor(cursor) !== index) setSample(Math.floor(cursor), focus);
      return cursor < last;
    },
    render(active) {
      playing = active;
      button.setAttribute('aria-pressed', String(playing));
      if (!more()) {
        if (active && (ground.position === 500 || ground.position >= 1000)) ground.seek(0);
        updatePlayLabel();
        return;
      }
      if (active && index === last) setSample(0, focus);
      cursor = index;
      button.textContent = active ? '暂停 · 480×' : '播放 · 480×';
    },
  });
  function showPlaces(texture) {
    for (const place of places) drawRegion(place.querySelector('canvas'), Number(place.dataset.sample), texture);
  }
  showPlaces(null);
  const map = attachGlobe({
    canvas: $('.umbra-map canvas'), events, status: $('.umbra-loading'), controls: $('.umbra-tools'),
    onSelect: (i, name) => { pause(); setSample(i, more() ? name : 'center'); },
    onNavigate: pause, onOverview: showPlaces,
  });

  function updatePlayLabel() {
    const label = playing ? '暂停' : ground.position === 500 || ground.position >= 1000 ? '看全过程' : '继续看';
    if (button.textContent !== label) button.textContent = label;
    dialog.dataset.localPhase = String(Math.round(ground.position));
  }
  const ground = groundScene({ $, events, map, pause, onSeek: updatePlayLabel });
  function showScene() {
    const stop = stops.find(([ut]) => samples[index].time === ut);
    for (const place of places) place.setAttribute('aria-pressed', String(index === Number(place.dataset.sample)));
    $('.umbra-here').textContent = stop?.[1] ?? '食带中心';
    ground.show(index);
  }

  for (const place of places) place.addEventListener('click', () => {
    // Restore the route after a free rotation or a detailed boundary view.
    pause();
    map.reset();
    setSample(Number(place.dataset.sample), 'center');
  }, events);
  function setSample(i, requested, inspect = false) {
    index = clamp(i, 0, last);
    const sample = samples[index];
    focus = sample[requested] ? requested : 'center';
    const duration = durationText(sample.seconds);
    dialog.dataset.labPlayState = sample.time + ':' + focus + ':' + reference;
    slider.value = index;
    slider.setAttribute('aria-valuetext', sample.time + ' UT，中心线全食 ' + duration);
    $('[data-time]').textContent = sample.time;
    $('[data-duration]').textContent = duration;
    $('[data-width]').textContent = '食带宽 ' + sample.width + ' 千米';
    for (const control of coordinates) {
      const name = control.dataset.boundary;
      control.querySelector('b').textContent = coordinateText(sample[name]);
      control.disabled = !sample[name];
      control.setAttribute('aria-pressed', String(name === focus));
    }
    steps[0].disabled = index === 0;
    steps[1].disabled = index === last;
    $('.umbra-cursor').style.left = x(index) + '%';
    $('.umbra-cursor').style.setProperty('--curve-y', y(sample.seconds) + '%');
    $('.umbra-reference').style.left = x(reference) + '%';
    const base = samples[reference];
    const difference = Math.round(10 * (sample.seconds - base.seconds)) / 10;
    $('[data-delta]').textContent = index === reference ? '参照时刻 ' + base.time : difference
      ? '比 ' + base.time + (difference > 0 ? ' 长 ' : ' 短 ') + Math.abs(difference).toFixed(1) + ' 秒'
      : '与 ' + base.time + ' 等长';
    $('[data-pin]').disabled = index === reference;
    $('[data-pin]').textContent = index === reference ? '已设为参照' : '以此刻为参照';
    if (!more()) showScene();
    map.update(index, more() ? focus : 'center', inspect);
  }
  slider.addEventListener('pointerdown', pause, events);
  slider.addEventListener('input', () => { pause(); setSample(slider.valueAsNumber, focus); }, events);
  $('[data-pin]').addEventListener('click', () => {
    pause();
    reference = index;
    setSample(index, focus);
  }, events);
  for (const el of steps) el.addEventListener('click', () => {
    pause();
    setSample(index + Number(el.dataset.step), focus);
  }, events);
  for (const el of coordinates) el.addEventListener('click', () => {
    pause();
    setSample(index, el.dataset.boundary, true);
  }, events);
  pause();
  setSample(index, focus);
  return {
    dispose,
    snapshot: () => ({ index, focus, reference, playing, ...samples[index], view: map.snapshot(), local: more() ? null : ground.snapshot() }),
  };
}

export { observation } from '../observing/eclipse.js';
