import { addMoreButton } from '../lab-play-ui.js';
import { createOpticsDialog, makePlayback } from '../optics/dialog.js';
import { sampleEchoes, signalAt } from './model.js';
import './style.css';

const targets = {
  mars: { name: '火星', speed: 60, comparison: 720, shortcut: '跳到 12 分钟' },
  moon: { name: '月球', speed: 0.5, comparison: 2.5, shortcut: '跳到 2.5 秒' },
};
const thumbnail = id => `/solar-system/textures/thumbnails/${id}.webp`;

function lane(letter) {
  return `<section class="echo-line" data-leg="${letter}" aria-label="实验 ${letter}">
    <div class="echo-horizon">
      <div class="echo-epoch">
        <strong>${letter}</strong><time></time><span class="echo-km"></span>
      </div>
      <div class="echo-route" aria-hidden="true">
        <div class="echo-path">
          <i class="echo-out"></i><i class="echo-in"></i>
          <img class="echo-origin" alt="" src="${thumbnail('earth')}">
          <img class="echo-target" alt="">
          <i class="echo-pulse"></i>
        </div>
      </div>
      <div class="echo-readout"><strong></strong><b class="echo-result"></b><span><img alt=""><small></small></span></div>
    </div>
    <div class="echo-stops">
      <button type="button" data-stop="arrival"><span></span><b></b></button>
      <button type="button" data-stop="returned"><span>地球收到回信</span><b></b></button>
    </div>
  </section>`;
}

const markup = `
  <div class="echo-layout">
    <div class="echo-config">
      <div role="group" aria-label="比较信号目的地">
        ${['moon', 'mars'].map(id => `<button type="button" class="lab-play-target" data-target="${id}">
          <img src="${thumbnail(id)}" alt=""><span><span class="echo-send">发往</span>${targets[id].name}</span>
        </button>`).join('')}
      </div>
      <button type="button" class="echo-date-toggle" aria-pressed="false">A 用当前模拟时刻</button>
    </div>
    <div class="echo-sky">
      ${lane('A')}${lane('B')}
    </div>
    <div class="echo-timer">
      <div class="echo-time-row">
        <label for="echo-time">发出后 <b class="echo-dial"></b></label>
        <span class="echo-limit"></span>
      </div>
      <input id="echo-time" type="range" min="0" step="any" aria-label="两组共同经过的时间">
      <div class="echo-actions">
        <button type="button" class="optics-play"></button>
        <button type="button" class="echo-reset">归零</button>
        <button type="button" class="echo-compare"></button>
      </div>
      <p>A、B 是两次发信。拖动秒表，看信号走到了哪儿。<span>两组中心距等比例，天体大小为示意。</span></p>
    </div>
  </div>
  <details class="optics-note">
    <summary>真空光程估算 · 假定立即回信，不实际发送</summary>
    <p>取两个发射时刻（UTC）天体中心的几何距离，冻结位置，用距离除以真空光速 299,792.458 千米/秒。回信立即沿原路返回，往返时间是单程的两倍。比较不改变图鉴日期。</p>
    <p>未计入地面站、天体移动、遮挡、大气、设备处理或中继延迟。轨道数据采用图鉴共用的 Astronomy Engine 2.1.19，当前时刻可选范围为 1900 至 2100 年。这不是实际通信预测。</p>
    <p><a href="https://physics.nist.gov/cuu/Constants/Value/c.html" target="_blank" rel="noreferrer">NIST 光速</a> ·
    <a href="https://science.nasa.gov/mars/mars-relay-network/" target="_blank" rel="noreferrer">NASA 火星中继网</a> ·
    <a href="https://ssd.jpl.nasa.gov/horizons/" target="_blank" rel="noreferrer">JPL Horizons 校核</a> ·
    <a href="https://www.solarsystemscope.com/textures/" target="_blank" rel="noreferrer">Solar System Scope 纹理缩略图</a>（<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>）</p>
  </details>`;

function minutes(seconds) {
  const n = Math.round(seconds);
  return Math.floor(n / 60) + ' 分 ' + String(n % 60).padStart(2, '0') + ' 秒';
}
const lunar = seconds => seconds.toFixed(2) + ' 秒';
const formatUTC = ms => new Date(ms).toISOString().slice(0, 19).replace('T', ' ') + ' UTC';

export function openMarsEcho({ signal, onClose, solar } = {}) {
  if (signal?.aborted) return { dispose() {} };
  const samples = sampleEchoes(solar?.snapshot?.().date);
  const { dialog, events, dispose } = createOpticsDialog({
    id: 'mars-echo', title: '光速回信 · 模拟', eyebrow: 'LIGHT TIME   /   光速实验',
    content: markup, signal, onClose,
  });
  const $ = selector => dialog.querySelector(selector);
  const timer = $('#echo-time'), play = $('.optics-play'), compare = $('.echo-compare');
  const dial = $('.echo-dial'), toggle = $('.echo-date-toggle');
  const lanes = [...dialog.querySelectorAll('.echo-line')].map(element => ({
    element,
    path: element.querySelector('.echo-path'),
    status: element.querySelector('.echo-readout strong'),
    other: element.querySelector('.echo-readout small'),
    stops: [...element.querySelectorAll('[data-stop]')],
  }));
  let target = 'mars', useSimulation = false, elapsed = 0, limit, playing = false;
  const more = addMoreButton($('[data-dismiss]'), events.signal, () => {
    renderPlayback(playing);
    seek(elapsed);
  });
  const speed = () => more() ? targets[target].speed : target === 'mars' ? 240 : 1;
  const format = value => target === 'mars' ? minutes(value) : lunar(value);
  function seek(seconds) {
    elapsed = Math.min(limit, Math.max(0, seconds));
    dialog.dataset.labPlayState = target + ':' + elapsed.toFixed(3);
    timer.value = elapsed;
    timer.setAttribute('aria-valuetext', format(elapsed));
    dial.textContent = format(elapsed);
    for (const { element, path, status, other, entry, stops } of lanes) {
      const route = entry[target];
      const { phase, position, remaining } = signalAt(route, elapsed);
      element.dataset.phase = phase;
      path.style.setProperty('--where', position * 100 + '%');
      const eta = target === 'mars' && remaining < 1 ? '不到 1 秒' : format(remaining);
      status.textContent = more() ? ({
        start: '地球发出信号',
        outbound: '去程 · 再过 ' + eta + ' 抵达',
        arrived: targets[target].name + ' 收到，立即回信',
        returning: '回程 · 再过 ' + eta + ' 返回',
        returned: '地球已收到回信',
      })[phase] : ({
        start: '从地球出发', outbound: '飞向' + targets[target].name + ' →',
        arrived: '到啦！', returning: '← 飞回地球', returned: '✓ 收到回信',
      })[phase];
      for (const button of stops) {
        button.setAttribute('aria-pressed', String(elapsed === route[button.dataset.stop]));
      }
      if (target === 'mars') {
        const done = elapsed >= entry.moon.returned;
        other.textContent = done ? '月球 ' + lunar(entry.moon.returned) + ' 已返回'
          : '月球还需 ' + lunar(entry.moon.returned - elapsed);
      } else {
        other.textContent = '火星去程已走 ' + Math.round(elapsed * 10000 / entry.mars.arrival) / 100 + '%';
      }
    }
  }

  function renderPlayback(active) {
    playing = active;
    if (playing && elapsed >= limit) seek(0);
    play.textContent = (playing ? '暂停' : '播放') + ' · ' + speed() + '×';
  }
  const pause = makePlayback({
    button: play, events, speed,
    advance(dt) { seek(elapsed + dt); return elapsed < limit; },
    render: renderPlayback,
  });

  function configure(seconds) {
    pause();
    toggle.disabled = !samples.simulation;
    toggle.setAttribute('aria-pressed', String(useSimulation));
    toggle.textContent = !samples.simulation ? '模拟时刻超出范围'
      : useSimulation ? 'A 恢复预设日期' : 'A 用当前模拟时刻';
    for (const button of dialog.querySelectorAll('[data-target]')) {
      button.setAttribute('aria-pressed', String(target === button.dataset.target));
    }
    const entries = [useSimulation ? samples.simulation : samples.presets[0], samples.presets[1]];
    const maxKm = Math.max(...entries.map(entry => entry[target].km));
    limit = target === 'mars' ? Math.max(...entries.map(entry => entry.mars.returned)) : 3;
    timer.max = limit;
    compare.textContent = targets[target].shortcut;
    $('.echo-limit').textContent = (target === 'mars' ? '最长往返 ' : '放大前 ') + format(limit);
    lanes.forEach((lane, i) => {
      const { element, path, stops } = lane;
      const entry = lane.entry = entries[i], route = entry[target];
      const stamp = formatUTC(entry.timestamp);
      element.querySelector('time').innerHTML = stamp.slice(0, 10) + '<span>' + stamp.slice(10) + '</span>';
      element.querySelector('.echo-result').textContent = '往返 ' + format(route.returned);
      element.querySelector('.echo-km').textContent = '约 ' + (route.km / 1e4).toLocaleString('zh-CN', {
        maximumFractionDigits: target === 'mars' ? 0 : 1,
      }) + ' 万公里';
      element.querySelector('.echo-target').src = thumbnail(target);
      element.querySelector('.echo-readout img').src = thumbnail(target === 'mars' ? 'moon' : 'mars');
      path.style.width = (100 * route.km / maxKm) + '%';
      stops[0].querySelector('span').textContent = targets[target].name + '收到信号';
      for (const button of stops) {
        button.querySelector('b').textContent = format(route[button.dataset.stop]);
      }
    });
    seek(seconds);
  }
  for (const lane of lanes) {
    for (const button of lane.stops) {
      button.addEventListener('click', () => { pause(); seek(lane.entry[target][button.dataset.stop]); }, events);
    }
  }
  for (const button of dialog.querySelectorAll('[data-target]')) {
    button.addEventListener('click', () => {
      target = button.dataset.target;
      if (more()) configure(targets[target].comparison);
      else {
        configure(0);
        play.click();
      }
    }, events);
  }
  toggle.addEventListener('click', () => { useSimulation = !useSimulation; configure(elapsed); }, events);
  timer.addEventListener('pointerdown', pause, events);
  timer.addEventListener('input', () => { pause(); seek(timer.valueAsNumber); }, events);
  compare.addEventListener('click', () => { pause(); seek(targets[target].comparison); }, events);
  $('.echo-reset').addEventListener('click', () => { pause(); seek(0); }, events);
  configure(targets[target].comparison);
  return {
    dispose,
    snapshot: () => ({
      target, elapsed, limit, playing, useSimulation,
      lanes: lanes.map(({ entry }) => ({
        timestamp: entry.timestamp, ...entry[target], ...signalAt(entry[target], elapsed),
      })),
    }),
  };
}
